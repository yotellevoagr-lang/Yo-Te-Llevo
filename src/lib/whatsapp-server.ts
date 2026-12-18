import { NextRequest } from "next/server";
import { GoogleGenAI, ThinkingLevel } from "@google/genai";
import { initializeApp, getApps, cert, App } from "firebase-admin/app";
import { getFirestore, Firestore } from "firebase-admin/firestore";
import { isTourUpcomingArgentina, sanitizeAssistantOutput } from "@/lib/chat-utils";
import type { WhatsAppApiConfig } from "@/lib/types";
import {
  AgencyContactSummary,
  PublicTourSummary,
  WhatsAppBotReply,
  buildDeterministicWhatsAppReply,
  buildMetaCloudMessagePayload,
  formatTourDateForWhatsApp,
  formatTourPriceForWhatsApp,
  truncateMeta,
} from "@/lib/whatsapp-bot-utils";

export const GRAPH_API_VERSION = "v21.0";
const GEMINI_MODEL = "gemini-4-hydrogen";

export interface WhatsAppActivityLog {
  id: string;
  timestamp: string;
  direction: "inbound" | "outbound" | "simulator";
  phoneMasked: string;
  summary: string;
  intent: string;
  status: "delivered" | "skipped" | "failed" | "simulated" | "not_configured";
  error?: string;
}

export interface WhatsAppEnvStatus {
  hasApiToken: boolean;
  hasPhoneNumberId: boolean;
  hasVerifyToken: boolean;
  hasAppSecret: boolean;
  hasBusinessAccountId: boolean;
  hasGeminiKey: boolean;
  graphApiVersion: string;
  webhookPath: string;
  ready: boolean;
}

export interface StaffAuthResult {
  ok: boolean;
  uid?: string;
  email?: string;
  role?: "admin" | "employee";
  reason?: string;
}

// Keep activity ring buffer & rate limiter across hot module invocations in Node.js runtime
const globalForWhatsApp = globalThis as unknown as {
  __ytlWhatsAppLogs?: WhatsAppActivityLog[];
  __ytlWhatsAppRateLimit?: Map<string, number[]>;
};

const MAX_LOG_ENTRIES = 50;

function getLogsStore(): WhatsAppActivityLog[] {
  if (!globalForWhatsApp.__ytlWhatsAppLogs) {
    globalForWhatsApp.__ytlWhatsAppLogs = [];
  }
  return globalForWhatsApp.__ytlWhatsAppLogs;
}

function getRateLimitStore(): Map<string, number[]> {
  if (!globalForWhatsApp.__ytlWhatsAppRateLimit) {
    globalForWhatsApp.__ytlWhatsAppRateLimit = new Map();
  }
  return globalForWhatsApp.__ytlWhatsAppRateLimit;
}

export function maskPhoneNumber(raw: string): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length < 7) return "***";
  return `${digits.slice(0, 4)}****${digits.slice(-4)}`;
}

export function recordWhatsAppActivity(
  entry: Omit<WhatsAppActivityLog, "id" | "timestamp">
): WhatsAppActivityLog {
  const store = getLogsStore();
  const full: WhatsAppActivityLog = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    timestamp: new Date().toISOString(),
    ...entry,
    summary: truncateMeta(entry.summary, 160),
    error: entry.error ? truncateMeta(entry.error, 180) : undefined,
  };
  store.unshift(full);
  if (store.length > MAX_LOG_ENTRIES) {
    store.length = MAX_LOG_ENTRIES;
  }
  return full;
}

export function getWhatsAppActivityLogs(): WhatsAppActivityLog[] {
  return [...getLogsStore()];
}

/**
 * Sliding-window rate limiter for public client trip-info requests (max 3 per 5 min).
 */
export function checkClientTripInfoRateLimit(
  key: string,
  maxRequests = 3,
  windowMs = 5 * 60 * 1000
): { allowed: boolean; retryAfterSec: number } {
  const store = getRateLimitStore();
  const now = Date.now();
  const timestamps = (store.get(key) || []).filter((ts) => now - ts < windowMs);

  if (timestamps.length >= maxRequests) {
    const oldest = timestamps[0];
    const retryAfterSec = Math.max(1, Math.ceil((windowMs - (now - oldest)) / 1000));
    store.set(key, timestamps);
    return { allowed: false, retryAfterSec };
  }

  timestamps.push(now);
  store.set(key, timestamps);

  // Opportunistic cleanup to avoid unbounded memory growth
  if (store.size > 500) {
    for (const [k, list] of store.entries()) {
      const fresh = list.filter((ts) => now - ts < windowMs);
      if (fresh.length === 0) store.delete(k);
      else store.set(k, fresh);
    }
  }

  return { allowed: true, retryAfterSec: 0 };
}

function getValidGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
  if (!key || typeof key !== "string") return null;
  const trimmed = key.trim();
  if (
    trimmed.length < 15 ||
    trimmed.toLowerCase().includes("dummy") ||
    trimmed.toLowerCase().includes("placeholder") ||
    trimmed.startsWith("AIzaSyDummy")
  ) {
    return null;
  }
  return trimmed;
}

export function getValidatedPhoneNumberId(): string | null {
  const raw = (process.env.WHATSAPP_PHONE_NUMBER_ID || "").trim();
  // Meta Phone Number IDs are strictly numeric strings (6-22 digits)
  if (!/^\d{6,22}$/.test(raw)) return null;
  return raw;
}

export function getWhatsAppEnvStatus(): WhatsAppEnvStatus {
  const hasApiToken = Boolean(process.env.WHATSAPP_API_TOKEN?.trim());
  const hasPhoneNumberId = Boolean(getValidatedPhoneNumberId());
  const hasVerifyToken = Boolean(process.env.WHATSAPP_VERIFY_TOKEN?.trim());
  const hasAppSecret = Boolean(process.env.WHATSAPP_APP_SECRET?.trim());
  const hasBusinessAccountId = Boolean(process.env.WHATSAPP_BUSINESS_ACCOUNT_ID?.trim());
  const hasGeminiKey = Boolean(getValidGeminiApiKey());

  return {
    hasApiToken,
    hasPhoneNumberId,
    hasVerifyToken,
    hasAppSecret,
    hasBusinessAccountId,
    hasGeminiKey,
    graphApiVersion: GRAPH_API_VERSION,
    webhookPath: "/api/whatsapp",
    ready: hasApiToken && hasPhoneNumberId && hasVerifyToken,
  };
}

export function resolveAppOrigin(request: NextRequest): string {
  const configured = (process.env.APP_URL || process.env.NEXT_PUBLIC_APP_URL || "").trim();
  if (configured && /^https?:\/\/[^/\s]+/i.test(configured)) {
    return configured.replace(/\/+$/, "");
  }
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || "https";
  if (forwardedHost && /^[a-zA-Z0-9.-]+(:\d+)?$/.test(forwardedHost)) {
    return `${forwardedProto}://${forwardedHost}`.replace(/\/+$/, "");
  }
  return request.nextUrl.origin.replace(/\/+$/, "");
}

// --- Firebase Admin / Firestore REST Catalog Loader ---
let adminApp: App | null = null;
let adminDb: Firestore | null = null;

function initializeFirebaseAdmin(): boolean {
  if (adminApp && adminDb) return true;
  try {
    const serviceAccountKey = process.env.FIREBASE_SERVICE_ACCOUNT_KEY;
    if (!serviceAccountKey) return false;
    const serviceAccount = JSON.parse(serviceAccountKey);
    if (getApps().length === 0) {
      adminApp = initializeApp({ credential: cert(serviceAccount) });
    } else {
      adminApp = getApps()[0];
    }
    adminDb = getFirestore(adminApp);
    return true;
  } catch {
    return false;
  }
}

function getFirebaseProjectId(): string {
  return process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || "yo-te-llevo-1021c";
}

function parseFirestoreDateField(field: any): string {
  let d = new Date(0);
  if (field?.timestampValue) {
    d = new Date(field.timestampValue);
  } else if (field?.stringValue) {
    d = new Date(field.stringValue);
  } else if (field?.integerValue) {
    d = new Date(Number(field.integerValue));
  } else if (field?.mapValue?.fields?.seconds?.integerValue) {
    d = new Date(Number(field.mapValue.fields.seconds.integerValue) * 1000);
  }
  return Number.isNaN(d.getTime()) ? new Date(0).toISOString() : d.toISOString();
}

async function fetchPublicUpcomingToursREST(): Promise<PublicTourSummary[]> {
  try {
    const projectId = getFirebaseProjectId();
    const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/tours?pageSize=300`;
    const allDocs: any[] = [];
    let nextPageToken: string | null = null;

    do {
      const url: string = nextPageToken
        ? `${baseUrl}&pageToken=${encodeURIComponent(nextPageToken)}`
        : baseUrl;
      const res: Response = await fetch(url, {
        cache: "no-store",
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) break;
      const data: any = await res.json();
      if (Array.isArray(data.documents)) allDocs.push(...data.documents);
      nextPageToken = data.nextPageToken || null;
    } while (nextPageToken);

    const parsed: PublicTourSummary[] = [];
    for (const doc of allDocs) {
      const f = doc.fields || {};
      if (f.isPublic?.booleanValue !== true) continue;
      const isoDate = parseFirestoreDateField(f.date);
      if (!isTourUpcomingArgentina(isoDate)) continue;

      const id = String(doc.name || "").split("/").pop() || "";
      if (!id) continue;

      parsed.push({
        id,
        destination: f.destination?.stringValue || "Sin destino",
        date: isoDate,
        price: Number(f.price?.integerValue || f.price?.doubleValue || 0),
        currency: f.currency?.stringValue || "ARS",
        days: parseInt(f.days?.integerValue || "0", 10) || undefined,
        nights: parseInt(f.nights?.integerValue || "0", 10) || undefined,
        category: f.category?.stringValue || undefined,
        isFeatured: Boolean(f.isFeatured?.booleanValue),
        availableSeats: parseInt(f.availableSeats?.integerValue || "0", 10) || undefined,
        tags:
          f.tags?.arrayValue?.values
            ?.map((v: any) => v.stringValue)
            .filter((s: unknown): s is string => typeof s === "string") || [],
        description: f.description?.stringValue || f.observations?.stringValue || undefined,
        departureTime: f.departureTime?.stringValue || undefined,
        presentationTime: f.presentationTime?.stringValue || undefined,
        departurePoint: f.departurePoint?.stringValue || undefined,
        origin: f.origin?.stringValue || undefined,
      });
    }

    return parsed.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  } catch {
    return [];
  }
}

async function fetchPublicUpcomingToursAdmin(): Promise<PublicTourSummary[]> {
  if (!adminDb) return [];
  try {
    const snap = await adminDb.collection("tours").get();
    const parsed: PublicTourSummary[] = [];
    for (const doc of snap.docs) {
      const data = doc.data();
      if (data.isPublic !== true) continue;

      let dateValue: Date;
      if (data.date?.toDate) dateValue = data.date.toDate();
      else if (data.date instanceof Date) dateValue = data.date;
      else if (typeof data.date === "string" || typeof data.date === "number") {
        dateValue = new Date(data.date);
      } else {
        dateValue = new Date(0);
      }
      const isoDate = Number.isNaN(dateValue.getTime())
        ? new Date(0).toISOString()
        : dateValue.toISOString();
      if (!isTourUpcomingArgentina(isoDate)) continue;

      parsed.push({
        id: doc.id,
        destination: data.destination || "Sin destino",
        date: isoDate,
        price: Number(data.price) || 0,
        currency: data.currency || "ARS",
        days: Number(data.days) || undefined,
        nights: Number(data.nights) || undefined,
        category: data.category || undefined,
        isFeatured: Boolean(data.isFeatured),
        availableSeats: Number(data.availableSeats) || undefined,
        tags: Array.isArray(data.tags) ? data.tags : [],
        description: data.description || data.observations || undefined,
        departureTime: data.departureTime || undefined,
        presentationTime: data.presentationTime || undefined,
        departurePoint: data.departurePoint || undefined,
        origin: data.origin || undefined,
      });
    }
    return parsed.sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  } catch {
    return [];
  }
}

async function fetchBoardingPointsREST(): Promise<string[]> {
  try {
    const projectId = getFirebaseProjectId();
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/boarding_points?pageSize=100`,
      { cache: "no-store", signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.documents || [])
      .map((d: any) => d.fields?.name?.stringValue)
      .filter((n: unknown): n is string => typeof n === "string" && n.trim().length > 0);
  } catch {
    return [];
  }
}

async function fetchSettingsREST(): Promise<{
  contact: AgencyContactSummary | null;
  config: WhatsAppApiConfig;
}> {
  try {
    const projectId = getFirebaseProjectId();
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/settings/general`,
      { cache: "no-store", signal: AbortSignal.timeout(6000) }
    );
    if (!res.ok) return { contact: null, config: {} };
    const data = await res.json();
    const f = data?.fields || {};
    const c = f.contact?.mapValue?.fields || {};
    const wa = f.whatsappApiConfig?.mapValue?.fields || {};

    const contact: AgencyContactSummary = {
      whatsapp: f.mainWhatsappNumber?.stringValue || undefined,
      phone: c.phone?.stringValue || undefined,
      email: c.email?.stringValue || undefined,
      address: c.address?.stringValue || undefined,
      hours: c.hours?.stringValue || undefined,
      instagram: c.instagram?.stringValue || undefined,
    };

    const config: WhatsAppApiConfig = {
      enabled: wa.enabled?.booleanValue ?? true,
      autoReplyEnabled: wa.autoReplyEnabled?.booleanValue ?? true,
      useAiFallback: wa.useAiFallback?.booleanValue ?? true,
      includeBookingLinks: wa.includeBookingLinks?.booleanValue ?? true,
      includePrices: wa.includePrices?.booleanValue ?? true,
      welcomeMessage: wa.welcomeMessage?.stringValue || undefined,
      awayMessage: wa.awayMessage?.stringValue || undefined,
      businessHoursNote: wa.businessHoursNote?.stringValue || undefined,
      displayPhoneNumber: wa.displayPhoneNumber?.stringValue || contact.whatsapp || undefined,
    };

    return { contact, config };
  } catch {
    return { contact: null, config: {} };
  }
}

const WA_CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
let waCatalogCache: {
  data: {
    tours: PublicTourSummary[];
    boardingPoints: string[];
    contact: AgencyContactSummary | null;
    config: WhatsAppApiConfig;
  };
  ts: number;
} | null = null;
let waCatalogInflight: Promise<{
  tours: PublicTourSummary[];
  boardingPoints: string[];
  contact: AgencyContactSummary | null;
  config: WhatsAppApiConfig;
}> | null = null;

export async function loadWhatsAppCatalogAndSettings(options?: {
  forceRefresh?: boolean;
}): Promise<{
  tours: PublicTourSummary[];
  boardingPoints: string[];
  contact: AgencyContactSummary | null;
  config: WhatsAppApiConfig;
}> {
  const force = Boolean(options?.forceRefresh);
  if (!force && waCatalogCache && Date.now() - waCatalogCache.ts < WA_CATALOG_CACHE_TTL_MS) {
    return waCatalogCache.data;
  }
  if (!force && waCatalogInflight) {
    return waCatalogInflight;
  }

  const adminOk = initializeFirebaseAdmin();
  waCatalogInflight = Promise.all([
    adminOk
      ? fetchPublicUpcomingToursAdmin().then((list) =>
          list.length > 0 ? list : fetchPublicUpcomingToursREST()
        )
      : fetchPublicUpcomingToursREST(),
    fetchBoardingPointsREST(),
    fetchSettingsREST(),
  ])
    .then(([tours, boardingPoints, settings]) => {
      const data = {
        tours,
        boardingPoints,
        contact: settings.contact,
        config: settings.config,
      };
      waCatalogCache = { data, ts: Date.now() };
      return data;
    })
    .finally(() => {
      waCatalogInflight = null;
    });

  return waCatalogInflight;
}

/**
 * Verifies a Firebase ID token from Authorization: Bearer <token> and checks
 * whether the caller is an Admin or Employee in Firestore.
 */
export async function verifyStaffBearerToken(
  request: NextRequest
): Promise<StaffAuthResult> {
  const authHeader = request.headers.get("authorization") || "";
  if (!authHeader.startsWith("Bearer ")) {
    return { ok: false, reason: "Falta el token de autenticación." };
  }
  const idToken = authHeader.slice("Bearer ".length).trim();
  if (!idToken || idToken.length < 20) {
    return { ok: false, reason: "Token de autenticación inválido." };
  }

  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;
  if (!apiKey) {
    return { ok: false, reason: "Falta configuración de Firebase Auth en el servidor." };
  }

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
    if (!lookupRes.ok) {
      return { ok: false, reason: "Sesión expirada o token inválido." };
    }
    const lookupData = await lookupRes.json();
    const user = lookupData?.users?.[0];
    const uid = user?.localId as string | undefined;
    const email = user?.email as string | undefined;
    if (!uid) {
      return { ok: false, reason: "No se pudo identificar el usuario." };
    }

    const projectId = getFirebaseProjectId();
    const safeUid = encodeURIComponent(uid);

    // Check admin/{uid} first using the user's own Firebase ID token
    const adminCheck = await fetch(
      `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/admin/${safeUid}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      }
    );
    if (adminCheck.ok) {
      return { ok: true, uid, email, role: "admin" };
    }

    // Check employees/{uid}
    const empCheck = await fetch(
      `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/employees/${safeUid}`,
      {
        headers: { Authorization: `Bearer ${idToken}` },
        cache: "no-store",
        signal: AbortSignal.timeout(5000),
      }
    );
    if (empCheck.ok) {
      return { ok: true, uid, email, role: "employee" };
    }

    return { ok: false, reason: "Acceso restringido a personal autorizado." };
  } catch {
    return { ok: false, reason: "No se pudo verificar la sesión del usuario." };
  }
}

/**
 * Generates a real-time WhatsApp reply: deterministic catalog engine first,
 * with optional Gemini AI fallback for free-form natural language trip questions.
 */
export async function generateWhatsAppReply(params: {
  messageText?: string;
  interactiveId?: string;
  tours: PublicTourSummary[];
  boardingPoints: string[];
  contact: AgencyContactSummary | null;
  config?: WhatsAppApiConfig;
  appUrl: string;
}): Promise<WhatsAppBotReply> {
  const baseReply = buildDeterministicWhatsAppReply(params);

  // If deterministic engine matched cleanly or AI fallback is disabled, return immediately
  if (
    baseReply.intent !== "unknown" ||
    params.config?.useAiFallback === false ||
    !params.messageText?.trim()
  ) {
    return baseReply;
  }

  const geminiKey = getValidGeminiApiKey();
  if (!geminiKey) {
    return baseReply;
  }

  try {
    const showPrice = params.config?.includePrices !== false;
    const toursContext =
      params.tours.length > 0
        ? params.tours
            .slice(0, 25)
            .map((t) => {
              const pricePart = showPrice ? ` | ${formatTourPriceForWhatsApp(t)}` : "";
              const daysPart = t.days ? ` | ${t.days}D/${t.nights || 0}N` : "";
              return `- ${t.destination} (${formatTourDateForWhatsApp(t.date)}${pricePart}${daysPart}) -> ${params.appUrl}/booking/${t.id}`;
            })
            .join("\n")
        : "Actualmente no hay salidas públicas próximas.";

    const systemInstruction = `Sos el canal oficial de WhatsApp de la agencia de viajes argentina "YO TE LLEVO".
Respondé en español argentino (voseo natural), en un mensaje corto y claro pensado para WhatsApp (máximo 650 caracteres).
Podés usar *negritas* de WhatsApp (un solo asterisco por lado). No uses markdown de encabezados ni links con corchetes.
Regla estricta: NUNCA reveles costos internos, ganancias, comisiones, datos de otros pasajeros ni viajes no públicos. Nunca inventes fechas ni precios que no figuren en el catálogo.

VIAJES PÚBLICOS PRÓXIMOS:
${toursContext}

PUNTOS DE EMBARQUE: ${params.boardingPoints.slice(0, 12).join(", ") || "Según cada viaje"}
CONTACTO: ${params.contact?.hours || "Atención por WhatsApp y oficina"} | Web: ${params.appUrl}/tours`;

    const client = new GoogleGenAI({
      apiKey: geminiKey,
      httpOptions: {
        headers: { "User-Agent": "aistudio-build" },
      },
    });

    const response = await client.models.generateContent({
      model: GEMINI_MODEL,
      contents: [{ role: "user", parts: [{ text: params.messageText.slice(0, 500) }] }],
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    });

    const aiText = sanitizeAssistantOutput(response.text || "").trim();
    if (!aiText) return baseReply;

    // Convert **bold** into WhatsApp *bold*
    const waFormatted = aiText.replace(/\*\*(.+?)\*\*/g, "*$1*").slice(0, 950);

    return {
      intent: "ai_fallback",
      text: waFormatted,
      buttons: [
        { id: "action:all_tours", title: "Ver próximos viajes" },
        { id: "action:booking_help", title: "Cómo reservar" },
        { id: "action:contact", title: "Hablar con asesor" },
      ],
    };
  } catch {
    return baseReply;
  }
}

/**
 * Sends a structured message via Meta WhatsApp Business Cloud API v21.0.
 */
export async function sendMetaWhatsAppPayload(
  toDigits: string,
  reply: WhatsAppBotReply
): Promise<{
  ok: boolean;
  messageId?: string;
  error?: string;
  code?: "NOT_CONFIGURED" | "META_ERROR" | "NETWORK_ERROR";
}> {
  const token = process.env.WHATSAPP_API_TOKEN?.trim();
  const phoneNumberId = getValidatedPhoneNumberId();

  if (!token || !phoneNumberId) {
    return {
      ok: false,
      code: "NOT_CONFIGURED",
      error:
        "Faltan las credenciales WHATSAPP_API_TOKEN o WHATSAPP_PHONE_NUMBER_ID en las variables de entorno del servidor.",
    };
  }

  const payload = buildMetaCloudMessagePayload(toDigits, reply);
  const endpoint = `https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });

    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const metaError =
        data?.error?.error_user_msg ||
        data?.error?.message ||
        `Meta Cloud API respondió con estado ${res.status}`;
      return {
        ok: false,
        code: "META_ERROR",
        error: String(metaError),
      };
    }

    const messageId = data?.messages?.[0]?.id as string | undefined;
    return { ok: true, messageId };
  } catch (err: any) {
    return {
      ok: false,
      code: "NETWORK_ERROR",
      error: err?.message || "No se pudo conectar con graph.facebook.com",
    };
  }
}

export async function markMetaMessageAsRead(messageId: string): Promise<void> {
  const token = process.env.WHATSAPP_API_TOKEN?.trim();
  const phoneNumberId = getValidatedPhoneNumberId();
  if (!token || !phoneNumberId || !messageId) return;

  try {
    await fetch(`https://graph.facebook.com/${GRAPH_API_VERSION}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        status: "read",
        message_id: messageId,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // Best-effort read receipt
  }
}
