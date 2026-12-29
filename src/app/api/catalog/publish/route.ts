import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand, CopyObjectCommand, HeadObjectCommand } from "@aws-sdk/client-s3";
import { firebaseConfig } from "@/lib/firebase";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";
import { requireAdminCaller } from "@/lib/server-auth";
import { checkServerRateLimit } from "@/lib/server-rate-limit";
import { writeServerSecurityLog } from "@/lib/server-security-utils";
import {
  buildPublicCatalogSnapshot,
  DEFAULT_R2_CATALOG_KEY,
  parseFirestoreRestDocument,
  PUBLIC_CATALOG_CACHE_CONTROL,
  validatePublicCatalogSnapshot,
} from "@/lib/public-catalog-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FIRESTORE_FETCH_TIMEOUT_MS = 12_000;
const MAX_REST_PAGES = 50; // 50 * 300 = 15,000 docs safety bound (aborts if more pages remain)

const globalCatalogState = globalThis as typeof globalThis & {
  __ytlCatalogPublishInFlight?: boolean;
  __ytlCatalogS3Client?: { fingerprint: string; client: S3Client };
};

function getR2ServerConfig() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() || "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || "";
  const rawKey = (process.env.R2_CATALOG_KEY?.trim() || DEFAULT_R2_CATALOG_KEY).replace(/^\/+/, "");
  const catalogKey =
    rawKey && !rawKey.includes("..") && /^[a-zA-Z0-9._/-]{1,120}$/.test(rawKey)
      ? rawKey
      : DEFAULT_R2_CATALOG_KEY;

  const missing: string[] = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!bucketName) missing.push("R2_BUCKET_NAME");

  const validAccountId = /^[a-f0-9]{16,64}$/i.test(accountId);

  return {
    configured: missing.length === 0 && validAccountId,
    missing: !validAccountId && accountId ? [...missing, "R2_ACCOUNT_ID (formato inválido)"] : missing,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    catalogKey,
  };
}

function getOrCreateR2Client(r2: ReturnType<typeof getR2ServerConfig>): S3Client {
  const fingerprint = `${r2.accountId}:${r2.accessKeyId}:${r2.bucketName}`;
  if (globalCatalogState.__ytlCatalogS3Client?.fingerprint === fingerprint) {
    return globalCatalogState.__ytlCatalogS3Client.client;
  }
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${r2.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: r2.accessKeyId,
      secretAccessKey: r2.secretAccessKey,
    },
  });
  globalCatalogState.__ytlCatalogS3Client = { fingerprint, client };
  return client;
}

/**
 * Fail-closed Firestore collection reader:
 * - Uses Firebase Admin SDK when configured (reads full collection without REST pagination truncation).
 * - Falls back to authenticated Firestore REST API with strict error throwing on ANY non-2xx HTTP status,
 *   timeout, network error, or unfinished pagination (NEVER returns partial data silently!).
 */
async function fetchFirestoreCollectionComplete(
  projectId: string,
  collectionName: string,
  idToken: string
): Promise<Record<string, any>[]> {
  const adminDb = getFirebaseAdminDb();
  if (adminDb) {
    const snap = await adminDb.collection(collectionName).get();
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() || {}) }));
  }

  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${encodeURIComponent(collectionName)}?pageSize=300`;
  const allDocs: Record<string, any>[] = [];
  let nextPageToken: string | null = null;
  let pageCount = 0;

  do {
    pageCount += 1;
    if (pageCount > MAX_REST_PAGES) {
      throw new Error(
        `Lectura incompleta en '${collectionName}': se superó el límite de paginación (${MAX_REST_PAGES} páginas). Publicación cancelada para proteger el catálogo.`
      );
    }
    const url: string = nextPageToken
      ? `${baseUrl}&pageToken=${encodeURIComponent(nextPageToken)}`
      : baseUrl;
    const res: Response = await fetch(url, {
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(FIRESTORE_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) {
      throw new Error(
        `Error HTTP ${res.status} leyendo la colección '${collectionName}' (página ${pageCount}). Publicación cancelada.`
      );
    }
    const data: { documents?: any[]; nextPageToken?: string } = await res.json();
    if (Array.isArray(data?.documents)) {
      for (const rawDoc of data.documents) {
        const parsed = parseFirestoreRestDocument(rawDoc);
        if (parsed) allDocs.push(parsed);
      }
    }
    nextPageToken = typeof data?.nextPageToken === "string" && data.nextPageToken.length > 0
      ? data.nextPageToken
      : null;
  } while (nextPageToken);

  return allDocs;
}

/**
 * Fail-closed Firestore document reader:
 * - Distinguishes genuine `404 Not Found` (returns `null` when optional) from any error (throws!).
 * - Throws if `required: true` and the document is missing or unreadable.
 */
async function fetchFirestoreDocumentComplete(
  projectId: string,
  collectionName: string,
  docId: string,
  idToken: string,
  options?: { required?: boolean }
): Promise<Record<string, any> | null> {
  const adminDb = getFirebaseAdminDb();
  if (adminDb) {
    const snap = await adminDb.collection(collectionName).doc(docId).get();
    if (!snap.exists) {
      if (options?.required) {
        throw new Error(`Documento esencial '${collectionName}/${docId}' no encontrado.`);
      }
      return null;
    }
    return { id: snap.id, ...(snap.data() || {}) };
  }

  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${idToken}`,
      "Content-Type": "application/json",
    },
    cache: "no-store",
    signal: AbortSignal.timeout(FIRESTORE_FETCH_TIMEOUT_MS),
  });

  if (res.status === 404) {
    if (options?.required) {
      throw new Error(`Documento esencial '${collectionName}/${docId}' no encontrado (404).`);
    }
    return null;
  }

  if (!res.ok) {
    throw new Error(
      `Error HTTP ${res.status} leyendo '${collectionName}/${docId}'. Publicación cancelada.`
    );
  }

  const rawDoc = await res.json();
  return parseFirestoreRestDocument(rawDoc);
}

/**
 * Preserves the last valid published snapshot in `<catalogKey>.prev.json` (best-effort)
 * before overwriting the live key so rollback is always possible.
 */
async function backupLastValidCatalogInR2(
  s3: S3Client,
  bucketName: string,
  catalogKey: string
): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucketName, Key: catalogKey }));
    const backupKey = catalogKey.endsWith(".json")
      ? catalogKey.replace(/\.json$/, ".prev.json")
      : `${catalogKey}.prev`;
    await s3.send(
      new CopyObjectCommand({
        Bucket: bucketName,
        CopySource: `${encodeURIComponent(bucketName)}/${catalogKey.split("/").map(encodeURIComponent).join("/")}`,
        Key: backupKey,
        ContentType: "application/json; charset=utf-8",
        MetadataDirective: "COPY",
      })
    );
    return true;
  } catch {
    // First-ever publish or backup copy unsupported; non-fatal because we already validated the new snapshot
    return false;
  }
}

/**
 * GET /api/catalog/publish
 * Protected admin status check (does not reveal any secrets).
 */
export async function GET(req: NextRequest) {
  const adminRes = await requireAdminCaller(req);
  if (!adminRes.ok) {
    return NextResponse.json(
      { error: "Acceso restringido a administradores autenticados." },
      { status: adminRes.status }
    );
  }

  const r2 = getR2ServerConfig();
  const publicUrl =
    process.env.CF_PUBLIC_CATALOG_URL?.trim() ||
    process.env.NEXT_PUBLIC_CF_PUBLIC_CATALOG_URL?.trim() ||
    "";

  return NextResponse.json(
    {
      ok: true,
      r2Configured: r2.configured,
      missingEnvVars: r2.missing,
      publicUrlConfigured: Boolean(publicUrl),
      catalogKey: r2.catalogKey,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

/**
 * POST /api/catalog/publish
 * Admin-only server action that reads ONLY public Firestore collections/docs fail-closed,
 * verifies complete pagination & schema integrity, backs up the previous valid version,
 * and uploads `catalogo.json` to Cloudflare R2.
 */
export async function POST(req: NextRequest) {
  const adminRes = await requireAdminCaller(req);
  if (!adminRes.ok) {
    return NextResponse.json(
      { error: "Acceso denegado. Solo administradores autenticados pueden publicar el catálogo." },
      { status: adminRes.status }
    );
  }

  const rate = checkServerRateLimit({
    key: `catalog_publish:${adminRes.user.uid}`,
    maxRequests: 12,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { ok: false, error: `Demasiadas publicaciones seguidas. Esperá ${rate.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  const r2 = getR2ServerConfig();
  if (!r2.configured) {
    return NextResponse.json(
      {
        ok: false,
        r2Configured: false,
        missingEnvVars: r2.missing,
        error: `Cloudflare R2 todavía no está configurado correctamente en el servidor (faltan: ${r2.missing.join(", ")}).`,
      },
      { status: 503 }
    );
  }

  if (globalCatalogState.__ytlCatalogPublishInFlight) {
    return NextResponse.json(
      {
        ok: false,
        error: "Ya hay una publicación del catálogo en curso. Esperá unos segundos y reintentá.",
      },
      { status: 409 }
    );
  }

  globalCatalogState.__ytlCatalogPublishInFlight = true;
  const projectId = firebaseConfig.projectId || "yo-te-llevo-1021c";

  try {
    // Strictly read ONLY public collections & public settings documents — FAIL-CLOSED on any read error!
    const [
      tours,
      flyers,
      boardingPoints,
      pensions,
      roomTypes,
      chatbotFlows,
      communityPosts,
      benefits,
      raffles,
      notifications,
      generalSettings,
      layoutsSettings,
      geoSettings,
      travelPointsConfig,
      tombolaLive,
    ] = await Promise.all([
      fetchFirestoreCollectionComplete(projectId, "tours", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "flyers", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "boarding_points", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "pensions", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "room_types", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "chatbot_flows", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "community_posts", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "benefits", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "raffles", adminRes.user.idToken),
      fetchFirestoreCollectionComplete(projectId, "notifications", adminRes.user.idToken),
      fetchFirestoreDocumentComplete(projectId, "settings", "general", adminRes.user.idToken, {
        required: true,
      }),
      fetchFirestoreDocumentComplete(projectId, "settings", "layouts", adminRes.user.idToken),
      fetchFirestoreDocumentComplete(projectId, "settings", "geo", adminRes.user.idToken),
      fetchFirestoreDocumentComplete(projectId, "settings", "raffle_points", adminRes.user.idToken),
      fetchFirestoreDocumentComplete(projectId, "settings", "tombola_live", adminRes.user.idToken),
    ]);

    // Best-effort aggregate seat availability (ZERO PII) so public pages read urgency badges from R2 with 0 Firestore reads
    let tripAvailability: Record<string, { occupiedCount: number; capacity: number; available: number }> | undefined;
    try {
      const reservations = await fetchFirestoreCollectionComplete(projectId, "reservations", adminRes.user.idToken);
      const occupiedByTrip = new Map<string, number>();
      for (const r of reservations) {
        const tripId = typeof r.tripId === "string" ? r.tripId : "";
        if (!tripId) continue;
        const status = typeof r.status === "string" ? r.status.toLowerCase() : "";
        if (status.includes("cancel") || status.includes("anul")) continue;
        const releasedCount = Array.isArray(r.releasedPassengerIds) ? r.releasedPassengerIds.length : 0;
        const paxCount = Math.max(0, Number(r.paxCount) || 0);
        const net = Math.max(0, paxCount - releasedCount);
        if (net > 0) {
          occupiedByTrip.set(tripId, (occupiedByTrip.get(tripId) || 0) + net);
        }
      }

      const layoutMap = layoutsSettings && typeof layoutsSettings === "object" ? layoutsSettings : {};
      const availabilityMap: Record<string, { occupiedCount: number; capacity: number; available: number }> = {};

      for (const tour of tours) {
        if (!tour || tour.isPublic !== true || tour.isArchived === true || typeof tour.id !== "string") continue;
        let capacity = 0;
        if (Array.isArray(tour.transportUnits) && tour.transportUnits.length > 0) {
          for (const unit of tour.transportUnits) {
            if (!unit || typeof unit !== "object") continue;
            const cat = typeof unit.category === "string" ? unit.category : "vehicles";
            const typeKey = typeof unit.type === "string" ? unit.type : "";
            const cfg = (layoutMap as Record<string, Record<string, any>>)?.[cat]?.[typeKey];
            const unitCap = Number(cfg?.capacity ?? unit.capacity ?? 0);
            capacity += unitCap > 0 ? unitCap : 60;
          }
        }
        if (capacity <= 0) {
          capacity = Number(tour.capacity ?? tour.totalSeats ?? 60) || 60;
        }
        const occupiedCount = occupiedByTrip.get(tour.id) || 0;
        availabilityMap[tour.id] = {
          occupiedCount,
          capacity,
          available: Math.max(0, capacity - occupiedCount),
        };
      }
      if (Object.keys(availabilityMap).length > 0) {
        tripAvailability = availabilityMap;
      }
    } catch {
      // Non-fatal: keep publishing catalog even if reservations aggregate cannot be read
      tripAvailability = undefined;
    }

    const snapshot = buildPublicCatalogSnapshot({
      tours,
      flyers,
      boardingPoints,
      pensions,
      roomTypes,
      chatbotFlows,
      communityPosts,
      benefits,
      raffles,
      notifications,
      tripAvailability,
      generalSettings,
      layoutsSettings,
      geoSettings,
      travelPointsConfig,
      tombolaLive,
    });

    const validation = validatePublicCatalogSnapshot(snapshot, {
      requireGeneralSettings: true,
    });
    if (!validation.ok) {
      await writeServerSecurityLog({
        role: "admin",
        actorId: adminRes.user.uid,
        actorEmail: adminRes.user.email,
        action: "catalog_publish_aborted",
        detail: `Publicación R2 cancelada por validación: ${validation.errors.join("; ")}`,
        severity: "warning",
      });
      return NextResponse.json(
        {
          ok: false,
          aborted: true,
          error: `Publicación cancelada para conservar la última versión válida: ${validation.errors.join(" ")}`,
        },
        { status: 422 }
      );
    }

    const jsonBody = JSON.stringify(snapshot);
    const sizeBytes = Buffer.byteLength(jsonBody, "utf8");
    const s3 = getOrCreateR2Client(r2);

    // Preserve previous valid version before overwriting live catalog
    const backupSaved = await backupLastValidCatalogInR2(s3, r2.bucketName, r2.catalogKey);

    await s3.send(
      new PutObjectCommand({
        Bucket: r2.bucketName,
        Key: r2.catalogKey,
        Body: jsonBody,
        ContentType: "application/json; charset=utf-8",
        CacheControl: PUBLIC_CATALOG_CACHE_CONTROL,
      })
    );

    return NextResponse.json({
      ok: true,
      publishedAt: snapshot.generatedAt,
      key: r2.catalogKey,
      backupSaved,
      sizeBytes,
      cacheControl: PUBLIC_CATALOG_CACHE_CONTROL,
      counts: {
        tours: snapshot.tours.length,
        flyers: snapshot.flyers.length,
        boardingPoints: snapshot.boardingPoints.length,
        communityPosts: snapshot.communityPosts.length,
        benefits: snapshot.benefits.length,
        raffles: snapshot.raffles.length,
        chatbotFlows: snapshot.chatbotFlows.length,
      },
    });
  } catch (err: any) {
    const reason = err instanceof Error ? err.message : String(err);
    console.error("[CatalogPublish] Aborted/Failed to publish public catalog to Cloudflare R2:", reason);
    return NextResponse.json(
      {
        ok: false,
        aborted: true,
        error:
          "La publicación del catálogo fue cancelada por un error al leer Firestore o subir a Cloudflare R2. La última versión válida publicada se conservó intacta.",
      },
      { status: 502 }
    );
  } finally {
    globalCatalogState.__ytlCatalogPublishInFlight = false;
  }
}
