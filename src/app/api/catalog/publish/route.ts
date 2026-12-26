import { createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { firebaseConfig } from "@/lib/firebase";
import {
  buildPublicCatalogSnapshot,
  DEFAULT_R2_CATALOG_KEY,
  parseFirestoreRestDocument,
  PUBLIC_CATALOG_CACHE_CONTROL,
} from "@/lib/public-catalog-schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ADMIN_VERIFY_CACHE_TTL_MS = 3 * 60_000;
const FIRESTORE_FETCH_TIMEOUT_MS = 10_000;

const globalAdminCache = globalThis as typeof globalThis & {
  __ytlCatalogVerifiedAdminCache?: Map<string, { uid: string; email: string; expiresAt: number }>;
};

function getVerifiedAdminCache() {
  if (!globalAdminCache.__ytlCatalogVerifiedAdminCache) {
    globalAdminCache.__ytlCatalogVerifiedAdminCache = new Map();
  }
  return globalAdminCache.__ytlCatalogVerifiedAdminCache;
}

function extractBearerToken(req: NextRequest): string | null {
  const authHeader = req.headers.get("authorization") || "";
  if (!authHeader.toLowerCase().startsWith("bearer ")) return null;
  const token = authHeader.slice(7).trim();
  return token.length > 20 ? token : null;
}

interface VerifiedAdminCaller {
  uid: string;
  email: string;
  idToken: string;
}

/**
 * Verifies the caller's Firebase Auth ID token via Identity Toolkit and confirms
 * the caller has a valid Admin document at `/admin/{uid}` in Firestore.
 */
async function verifyAdminCaller(req: NextRequest): Promise<VerifiedAdminCaller | null> {
  const idToken = extractBearerToken(req);
  if (!idToken) return null;

  const tokenHash = createHash("sha256").update(idToken).digest("hex");
  const cache = getVerifiedAdminCache();
  const cached = cache.get(tokenHash);
  if (cached && cached.expiresAt > Date.now()) {
    return { uid: cached.uid, email: cached.email, idToken };
  }

  const apiKey = firebaseConfig.apiKey;
  const projectId = firebaseConfig.projectId || "yo-te-llevo-1021c";
  if (!apiKey || !projectId) return null;

  try {
    const lookupRes = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
        cache: "no-store",
        signal: AbortSignal.timeout(6000),
      }
    );
    if (!lookupRes.ok) return null;
    const lookupJson = await lookupRes.json();
    const user = Array.isArray(lookupJson?.users) ? lookupJson.users[0] : null;
    const uid = typeof user?.localId === "string" ? user.localId : "";
    const email = typeof user?.email === "string" ? user.email : "";
    if (!uid) return null;

    const adminDocUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/admin/${encodeURIComponent(uid)}`;
    const adminRes = await fetch(adminDocUrl, {
      headers: { Authorization: `Bearer ${idToken}` },
      cache: "no-store",
      signal: AbortSignal.timeout(6000),
    });
    if (!adminRes.ok) return null;

    if (cache.size >= 40) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey) cache.delete(oldestKey);
    }
    cache.set(tokenHash, { uid, email, expiresAt: Date.now() + ADMIN_VERIFY_CACHE_TTL_MS });
    return { uid, email, idToken };
  } catch {
    return null;
  }
}

function getR2ServerConfig() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() || "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || "";
  const catalogKey = (process.env.R2_CATALOG_KEY?.trim() || DEFAULT_R2_CATALOG_KEY).replace(/^\/+/, "");

  const missing: string[] = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!bucketName) missing.push("R2_BUCKET_NAME");

  return {
    configured: missing.length === 0,
    missing,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    catalogKey,
  };
}

async function fetchFirestoreCollectionREST(
  projectId: string,
  collectionName: string,
  idToken: string
): Promise<Record<string, any>[]> {
  const baseUrl = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${encodeURIComponent(collectionName)}?pageSize=300`;
  const allDocs: Record<string, any>[] = [];
  let nextPageToken: string | null = null;
  let guard = 0;

  try {
    do {
      guard += 1;
      const url = nextPageToken ? `${baseUrl}&pageToken=${encodeURIComponent(nextPageToken)}` : baseUrl;
      const res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        cache: "no-store",
        signal: AbortSignal.timeout(FIRESTORE_FETCH_TIMEOUT_MS),
      });
      if (!res.ok) break;
      const data = await res.json();
      if (Array.isArray(data?.documents)) {
        for (const rawDoc of data.documents) {
          const parsed = parseFirestoreRestDocument(rawDoc);
          if (parsed) allDocs.push(parsed);
        }
      }
      nextPageToken = typeof data?.nextPageToken === "string" ? data.nextPageToken : null;
    } while (nextPageToken && guard < 15);
  } catch {
    // Best-effort per collection; return whatever was fetched
  }

  return allDocs;
}

async function fetchFirestoreDocumentREST(
  projectId: string,
  collectionName: string,
  docId: string,
  idToken: string
): Promise<Record<string, any> | null> {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents/${encodeURIComponent(collectionName)}/${encodeURIComponent(docId)}`;
  try {
    const res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(FIRESTORE_FETCH_TIMEOUT_MS),
    });
    if (!res.ok) return null;
    const rawDoc = await res.json();
    return parseFirestoreRestDocument(rawDoc);
  } catch {
    return null;
  }
}

/**
 * GET /api/catalog/publish
 * Protected admin status check (does not reveal any secrets).
 */
export async function GET(req: NextRequest) {
  const caller = await verifyAdminCaller(req);
  if (!caller) {
    return NextResponse.json(
      { error: "Acceso restringido a administradores autenticados." },
      { status: 401 }
    );
  }

  const r2 = getR2ServerConfig();
  const publicUrl =
    process.env.CF_PUBLIC_CATALOG_URL?.trim() ||
    process.env.NEXT_PUBLIC_CF_PUBLIC_CATALOG_URL?.trim() ||
    "";

  return NextResponse.json({
    ok: true,
    r2Configured: r2.configured,
    missingEnvVars: r2.missing,
    publicUrlConfigured: Boolean(publicUrl),
    catalogKey: r2.catalogKey,
  });
}

/**
 * POST /api/catalog/publish
 * Admin-only server action that reads ONLY public Firestore collections/docs,
 * strips all private/internal fields, generates `catalogo.json`, and uploads it to Cloudflare R2
 * with `Cache-Control: public, max-age=60, s-maxage=300`.
 */
export async function POST(req: NextRequest) {
  const caller = await verifyAdminCaller(req);
  if (!caller) {
    return NextResponse.json(
      { error: "Acceso denegado. Solo administradores autenticados pueden publicar el catálogo." },
      { status: 401 }
    );
  }

  const r2 = getR2ServerConfig();
  if (!r2.configured) {
    return NextResponse.json(
      {
        ok: false,
        r2Configured: false,
        missingEnvVars: r2.missing,
        error: `Cloudflare R2 todavía no está configurado en el servidor (faltan: ${r2.missing.join(", ")}).`,
      },
      { status: 503 }
    );
  }

  const projectId = firebaseConfig.projectId || "yo-te-llevo-1021c";

  try {
    // Strictly read ONLY public collections & public settings documents.
    // Private collections (reservations, passengers, employees, sellers, admin, receipts, arca_invoices, etc.)
    // are NEVER queried by this endpoint.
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
      fetchFirestoreCollectionREST(projectId, "tours", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "flyers", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "boarding_points", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "pensions", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "room_types", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "chatbot_flows", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "community_posts", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "benefits", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "raffles", caller.idToken),
      fetchFirestoreCollectionREST(projectId, "notifications", caller.idToken),
      fetchFirestoreDocumentREST(projectId, "settings", "general", caller.idToken),
      fetchFirestoreDocumentREST(projectId, "settings", "layouts", caller.idToken),
      fetchFirestoreDocumentREST(projectId, "settings", "geo", caller.idToken),
      fetchFirestoreDocumentREST(projectId, "settings", "raffle_points", caller.idToken),
      fetchFirestoreDocumentREST(projectId, "settings", "tombola_live", caller.idToken),
    ]);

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
      generalSettings,
      layoutsSettings,
      geoSettings,
      travelPointsConfig,
      tombolaLive,
    });

    const jsonBody = JSON.stringify(snapshot);
    const sizeBytes = Buffer.byteLength(jsonBody, "utf8");

    const s3 = new S3Client({
      region: "auto",
      endpoint: `https://${r2.accountId}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: r2.accessKeyId,
        secretAccessKey: r2.secretAccessKey,
      },
    });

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
    console.error("[CatalogPublish] Failed to publish public catalog to Cloudflare R2:", err?.message || err);
    return NextResponse.json(
      {
        ok: false,
        error: "No se pudo subir catalogo.json a Cloudflare R2. Verificá credenciales y permisos del bucket.",
      },
      { status: 500 }
    );
  }
}
