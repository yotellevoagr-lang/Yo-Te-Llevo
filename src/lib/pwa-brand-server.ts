import crypto from "crypto";
import { getFirebaseAdminDb } from "@/lib/firebase-admin";

export interface PwaBrandSnapshot {
  logoUrl: string | null;
  logoVersion: string;
  agencyName: string;
  nextDeparture: {
    id: string;
    destination: string;
    dateIso: string;
    price: number;
    currency: string;
  } | null;
}

const CACHE_TTL_MS = 15 * 60 * 1000;
let cachedSnapshot: { data: PwaBrandSnapshot; ts: number } | null = null;
let inflight: Promise<PwaBrandSnapshot> | null = null;

function hashVersion(input: string | null): string {
  if (!input) return "default";
  return crypto.createHash("sha1").update(input).digest("hex").slice(0, 10);
}

function resolveAbsoluteLogoUrl(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^data:image\/[a-zA-Z0-9+.-]+;base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

async function fetchFromR2(): Promise<PwaBrandSnapshot | null> {
  const catalogUrl =
    process.env.CF_PUBLIC_CATALOG_URL?.trim() ||
    process.env.NEXT_PUBLIC_CF_PUBLIC_CATALOG_URL?.trim();
  if (!catalogUrl || !/^https?:\/\//i.test(catalogUrl)) return null;

  try {
    const res = await fetch(catalogUrl, {
      next: { revalidate: 900 },
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, any>;
    const rawLogo = json?.settings?.general?.logoUrl;
    const logoUrl = resolveAbsoluteLogoUrl(rawLogo);

    const now = Date.now();
    const upcomingTours = Array.isArray(json?.tours)
      ? json.tours
          .filter((t: any) => Boolean(t && t.isPublic === true && !t.isArchived && t.destination && t.date))
          .map((t: any) => ({
            id: String(t.id || ""),
            destination: String(t.destination),
            dateIso: String(t.date),
            ts: new Date(t.date).getTime(),
            price: Number(t.price) || 0,
            currency: String(t.currency || "ARS"),
          }))
          .filter((t: any) => !Number.isNaN(t.ts) && t.ts >= now - 86_400_000)
          .sort((a: any, b: any) => a.ts - b.ts)
      : [];

    const first = upcomingTours[0] || null;
    return {
      logoUrl,
      logoVersion: hashVersion(logoUrl),
      agencyName: "YO TE LLEVO",
      nextDeparture: first
        ? {
            id: first.id,
            destination: first.destination,
            dateIso: first.dateIso,
            price: first.price,
            currency: first.currency,
          }
        : null,
    };
  } catch {
    return null;
  }
}

async function fetchLogoFromFirestoreAdmin(): Promise<string | null> {
  try {
    const db = getFirebaseAdminDb();
    if (!db) return null;
    const snap = await db.collection("settings").doc("general").get();
    if (!snap.exists) return null;
    const rawLogo = snap.data()?.logoUrl;
    return resolveAbsoluteLogoUrl(rawLogo);
  } catch {
    return null;
  }
}

async function fetchLogoFromFirestoreRest(): Promise<string | null> {
  try {
    const projectId =
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "yo-te-llevo-1021c";
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/settings/general`;
    const res = await fetch(url, {
      cache: "no-store",
      signal: AbortSignal.timeout(4500),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const rawLogo = data?.fields?.logoUrl?.stringValue;
    return resolveAbsoluteLogoUrl(rawLogo);
  } catch {
    return null;
  }
}

export async function getPwaBrandSnapshot(): Promise<PwaBrandSnapshot> {
  if (cachedSnapshot && Date.now() - cachedSnapshot.ts < CACHE_TTL_MS) {
    return cachedSnapshot.data;
  }
  if (inflight) return inflight;

  inflight = (async () => {
    const fromR2 = await fetchFromR2();
    if (fromR2 && fromR2.logoUrl) {
      cachedSnapshot = { data: fromR2, ts: Date.now() };
      return fromR2;
    }

    const adminLogo = await fetchLogoFromFirestoreAdmin();
    const firestoreLogo = adminLogo || (await fetchLogoFromFirestoreRest());
    const finalLogo = firestoreLogo || fromR2?.logoUrl || null;
    const result: PwaBrandSnapshot = {
      logoUrl: finalLogo,
      logoVersion: hashVersion(finalLogo),
      agencyName: "YO TE LLEVO",
      nextDeparture: fromR2?.nextDeparture || null,
    };
    cachedSnapshot = { data: result, ts: Date.now() };
    return result;
  })().finally(() => {
    inflight = null;
  });

  return inflight;
}
