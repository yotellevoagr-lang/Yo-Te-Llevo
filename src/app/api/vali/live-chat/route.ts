import crypto from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { getFirebaseAdminDb } from '@/lib/firebase-admin';
import { requireStaffCaller } from '@/lib/server-auth';
import { checkServerRateLimit, getTrustedClientIp } from '@/lib/server-rate-limit';
import { isTourUpcomingArgentina } from '@/lib/chat-utils';
import {
  buildAdvisorWhatsappUrl,
  generateValiStaffReplySuggestions,
  isWithinBusinessHoursArgentina,
  type LiveChatPublicTour,
} from '@/lib/vali-handoff-utils';

export const runtime = 'nodejs';

const COLLECTION = 'vali_live_chats';
const MAX_MESSAGE_LEN = 1000;
const MAX_CONTEXT_MESSAGES = 6;
const MAX_STORED_MESSAGES = 80;
const CACHE_TTL_MS = 10 * 60 * 1000;

export interface LiveChatStoredMessage {
  id: string;
  sender: 'client' | 'staff' | 'system';
  senderName: string;
  text: string;
  createdAt: string;
}

interface LiveChatDoc {
  status: 'waiting' | 'active' | 'closed';
  sessionTokenHash: string;
  clientName: string;
  clientEmail?: string | null;
  clientPath?: string;
  assignedStaffUid?: string | null;
  assignedStaffName?: string | null;
  assignedStaffRole?: 'admin' | 'employee' | null;
  unreadForStaff: number;
  lastMessagePreview: string;
  whatsappEscalationUrl?: string | null;
  messages: LiveChatStoredMessage[];
  createdAt: string;
  updatedAt: string;
}

interface CachedAgencyMeta {
  ts: number;
  hours: string;
  agencyWhatsapp: string;
  publicTours: LiveChatPublicTour[];
  toursLoaded: boolean;
}

let agencyMetaCache: CachedAgencyMeta | null = null;

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function tokensMatch(providedToken: string, storedHash: string): boolean {
  if (!providedToken || !storedHash || providedToken.length < 16) return false;
  const computed = hashToken(providedToken);
  try {
    const a = Buffer.from(computed, 'hex');
    const b = Buffer.from(storedHash, 'hex');
    if (a.length !== b.length) return false;
    return crypto.timingSafeEqual(a, b);
  } catch {
    return false;
  }
}

function sanitizeText(raw: unknown, maxLen = MAX_MESSAGE_LEN): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\r\n/g, '\n').trim().slice(0, maxLen);
}

function parseIsoDate(val: unknown): string {
  if (val && typeof (val as any).toDate === 'function') {
    const d = (val as any).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : '';
  }
  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? '' : val.toISOString();
  }
  if (typeof val === 'string' || typeof val === 'number') {
    const d = new Date(val);
    return Number.isNaN(d.getTime()) ? '' : d.toISOString();
  }
  return '';
}

function normalizeUpcomingPublicTours(rawDocs: any[]): LiveChatPublicTour[] {
  return rawDocs
    .map((item) => {
      const d = item || {};
      const isoDate = parseIsoDate(d.date);
      return {
        id: String(d.id || ''),
        destination: String(d.destination || ''),
        date: isoDate,
        price: Number(d.price) || 0,
        currency: String(d.currency || 'ARS'),
        days: typeof d.days === 'number' ? d.days : undefined,
        nights: typeof d.nights === 'number' ? d.nights : undefined,
        isPublic: d.isPublic === true,
        isArchived: d.isArchived === true,
      };
    })
    .filter(
      (t) =>
        t.id &&
        t.destination &&
        t.isPublic === true &&
        !t.isArchived &&
        t.date &&
        isTourUpcomingArgentina(t.date)
    )
    .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime())
    .slice(0, 30)
    .map(({ id, destination, date, price, currency, days, nights }) => ({
      id,
      destination,
      date,
      price,
      currency,
      days,
      nights,
    }));
}

async function getAgencyMeta(includeTours: boolean): Promise<CachedAgencyMeta> {
  const cacheFresh = agencyMetaCache && Date.now() - agencyMetaCache.ts < CACHE_TTL_MS;
  if (cacheFresh && (!includeTours || agencyMetaCache!.toursLoaded)) {
    return agencyMetaCache!;
  }

  let hours = cacheFresh ? agencyMetaCache!.hours : '';
  let agencyWhatsapp = cacheFresh ? agencyMetaCache!.agencyWhatsapp : '';
  let publicTours: LiveChatPublicTour[] = cacheFresh && agencyMetaCache!.toursLoaded
    ? agencyMetaCache!.publicTours
    : [];
  let toursLoaded = Boolean(cacheFresh && agencyMetaCache!.toursLoaded);

  const adminDb = getFirebaseAdminDb();
  let r2Loaded = false;

  if (!cacheFresh) {
    const r2CatalogUrl = (
      process.env.CF_PUBLIC_CATALOG_URL ||
      process.env.NEXT_PUBLIC_CF_PUBLIC_CATALOG_URL ||
      ''
    ).trim();

    if (r2CatalogUrl && /^https?:\/\//i.test(r2CatalogUrl)) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 4000);
      try {
        const res = await fetch(r2CatalogUrl, {
          signal: controller.signal,
          next: { revalidate: 300 },
        });
        if (res.ok) {
          const catalog = await res.json();
          r2Loaded = true;
          if (typeof catalog?.settings?.general?.contact?.hours === 'string') {
            hours = catalog.settings.general.contact.hours;
          }
          if (catalog?.settings?.general) {
            const g = catalog.settings.general;
            agencyWhatsapp = String(
              g.whatsappApiConfig?.displayPhoneNumber ||
                g.mainWhatsappNumber ||
                g.contact?.phone ||
                ''
            );
          }
          if (includeTours && Array.isArray(catalog?.tours)) {
            publicTours = normalizeUpcomingPublicTours(catalog.tours);
            toursLoaded = true;
          }
        }
      } catch {
        // fallback to Firestore below
      } finally {
        clearTimeout(timeout);
      }
    }
  }

  if (!cacheFresh && !r2Loaded && adminDb) {
    try {
      const settingsSnap = await adminDb.collection('settings').doc('general').get();
      if (settingsSnap.exists) {
        const data = settingsSnap.data() || {};
        hours = typeof data.contact?.hours === 'string' ? data.contact.hours : '';
        agencyWhatsapp = String(
          data.whatsappApiConfig?.displayPhoneNumber ||
            data.mainWhatsappNumber ||
            data.contact?.phone ||
            ''
        );
      }
    } catch {
      // fall through with defaults
    }
  }

  if (includeTours && !toursLoaded && adminDb) {
    try {
      const toursSnap = await adminDb.collection('tours').get();
      publicTours = normalizeUpcomingPublicTours(
        toursSnap.docs.map((doc) => ({ id: doc.id, ...(doc.data() || {}) }))
      );
      toursLoaded = true;
    } catch {
      publicTours = [];
      toursLoaded = true;
    }
  }

  agencyMetaCache = { ts: Date.now(), hours, agencyWhatsapp, publicTours, toursLoaded };
  return agencyMetaCache;
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const mode = searchParams.get('mode') || 'staff';
  const adminDb = getFirebaseAdminDb();

  if (mode === 'client') {
    const ip = getTrustedClientIp(request);
    const rl = checkServerRateLimit({
      key: `vali_lc_cget:${ip}`,
      maxRequests: 60,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: 'Demasiadas consultas seguidas. Esperá un momento.' },
        { status: 429 }
      );
    }

    const chatId = sanitizeText(searchParams.get('chatId'), 120);
    const sessionToken = sanitizeText(request.headers.get('x-vali-session-token'), 128);
    if (!chatId || !sessionToken) {
      return NextResponse.json({ ok: false, error: 'Faltan credenciales de la sesión.' }, { status: 400 });
    }
    if (!adminDb) {
      return NextResponse.json({ ok: false, unavailable: true, error: 'Servicio temporalmente no disponible.' }, { status: 503 });
    }

    try {
      const snap = await adminDb.collection(COLLECTION).doc(chatId).get();
      if (!snap.exists) {
        return NextResponse.json({ ok: false, error: 'Conversación no encontrada.' }, { status: 404 });
      }
      const data = snap.data() as LiveChatDoc;
      if (!tokensMatch(sessionToken, data.sessionTokenHash)) {
        return NextResponse.json({ ok: false, error: 'Sesión inválida.' }, { status: 403 });
      }
      return NextResponse.json({
        ok: true,
        chat: {
          id: snap.id,
          status: data.status,
          assignedStaffName: data.assignedStaffName || null,
          messages: Array.isArray(data.messages) ? data.messages : [],
          whatsappEscalationUrl: data.whatsappEscalationUrl || null,
          updatedAt: data.updatedAt,
        },
      });
    } catch {
      return NextResponse.json({ ok: false, error: 'Error al leer el chat.' }, { status: 500 });
    }
  }

  // Staff inbox mode — requires active admin or employee Firebase ID token
  const authResult = await requireStaffCaller(request);
  if (!authResult.ok) {
    return NextResponse.json({ ok: false, error: authResult.error }, { status: authResult.status });
  }

  if (!adminDb) {
    return NextResponse.json({
      ok: true,
      unavailable: true,
      waitingCount: 0,
      activeCount: 0,
      chats: [],
      suggestedReplies: [],
      agencyWhatsapp: '',
    });
  }

  try {
    const selectedChatId = sanitizeText(searchParams.get('chatId'), 120);
    const snap = await adminDb
      .collection(COLLECTION)
      .orderBy('updatedAt', 'desc')
      .limit(25)
      .get();

    const chats = snap.docs.map((doc) => {
      const d = doc.data() as LiveChatDoc;
      return {
        id: doc.id,
        status: d.status,
        clientName: d.clientName || 'Visitante',
        clientPath: d.clientPath || '/',
        assignedStaffUid: d.assignedStaffUid || null,
        assignedStaffName: d.assignedStaffName || null,
        assignedStaffRole: d.assignedStaffRole || null,
        unreadForStaff: Number(d.unreadForStaff || 0),
        lastMessagePreview: d.lastMessagePreview || '',
        whatsappEscalationUrl: d.whatsappEscalationUrl || null,
        messages: Array.isArray(d.messages) ? d.messages : [],
        createdAt: d.createdAt,
        updatedAt: d.updatedAt,
      };
    });

    const waitingCount = chats.filter((c) => c.status === 'waiting').length;
    const activeCount = chats.filter((c) => c.status === 'active').length;

    const targetChat =
      (selectedChatId ? chats.find((c) => c.id === selectedChatId) : null) ||
      chats.find((c) => c.status === 'waiting') ||
      chats.find((c) => c.status === 'active') ||
      null;

    const meta = await getAgencyMeta(Boolean(targetChat));

    const suggestedReplies = targetChat
      ? generateValiStaffReplySuggestions({
          clientName: targetChat.clientName,
          messages: targetChat.messages,
          publicTours: meta.publicTours,
          agencyWhatsapp: meta.agencyWhatsapp,
        })
      : [];

    return NextResponse.json({
      ok: true,
      waitingCount,
      activeCount,
      chats,
      suggestedReplies,
      agencyWhatsapp: meta.agencyWhatsapp,
    });
  } catch (err: any) {
    console.error('[Vali Live Chat GET error]:', err?.message || err);
    return NextResponse.json({ ok: false, error: 'Error al cargar los chats en vivo.' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  let body: Record<string, any> = {};
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false, error: 'JSON inválido.' }, { status: 400 });
  }

  const action = sanitizeText(body.action, 40);
  const adminDb = getFirebaseAdminDb();

  // 1. Client starts a live handoff session
  if (action === 'start') {
    const ip = getTrustedClientIp(request);
    const rl = checkServerRateLimit({
      key: `vali_lc_start:${ip}`,
      maxRequests: 10,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: 'Ya iniciaste varias solicitudes recién. Esperá un minuto.' },
        { status: 429 }
      );
    }

    const meta = await getAgencyMeta(false);
    const businessHours = isWithinBusinessHoursArgentina(meta.hours);
    const initialText = sanitizeText(body.message) || 'Quiero hablar con un asesor de YO TE LLEVO.';
    const clientName = sanitizeText(body.clientName, 80) || 'Visitante';
    const clientPath = sanitizeText(body.clientPath, 120) || '/';
    const whatsappEscalationUrl = buildAdvisorWhatsappUrl(meta.agencyWhatsapp, initialText);

    if (!adminDb) {
      return NextResponse.json(
        {
          ok: false,
          unavailable: true,
          businessHours,
          whatsappEscalationUrl,
          error: 'El chat en vivo no está disponible en este momento.',
        },
        { status: 503 }
      );
    }

    try {
      const nowIso = new Date().toISOString();
      const sessionToken = crypto.randomBytes(24).toString('hex');
      const messages: LiveChatStoredMessage[] = [];

      if (Array.isArray(body.contextMessages)) {
        const recent = body.contextMessages.slice(-MAX_CONTEXT_MESSAGES);
        for (let i = 0; i < recent.length; i++) {
          const m = recent[i];
          const text = sanitizeText(m?.content || m?.text, 500);
          if (!text) continue;
          const sender = m?.role === 'user' ? 'client' : 'system';
          messages.push({
            id: `ctx-${Date.now()}-${i}`,
            sender,
            senderName: sender === 'client' ? clientName : 'Resumen previo de Vali',
            text,
            createdAt: nowIso,
          });
        }
      }

      messages.push({
        id: `msg-${Date.now()}-start`,
        sender: 'client',
        senderName: clientName,
        text: initialText,
        createdAt: nowIso,
      });

      const docData: LiveChatDoc = {
        status: 'waiting',
        sessionTokenHash: hashToken(sessionToken),
        clientName,
        clientEmail: sanitizeText(body.clientEmail, 120) || null,
        clientPath,
        assignedStaffUid: null,
        assignedStaffName: null,
        assignedStaffRole: null,
        unreadForStaff: 1,
        lastMessagePreview: initialText.slice(0, 140),
        whatsappEscalationUrl,
        messages,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const ref = await adminDb.collection(COLLECTION).add(docData);
      return NextResponse.json({
        ok: true,
        chatId: ref.id,
        sessionToken,
        status: 'waiting',
        businessHours,
        whatsappEscalationUrl,
      });
    } catch (err: any) {
      console.error('[Vali Live Chat start error]:', err?.message || err);
      return NextResponse.json(
        {
          ok: false,
          unavailable: true,
          businessHours,
          whatsappEscalationUrl,
          error: 'No se pudo iniciar la conexión con el asesor.',
        },
        { status: 500 }
      );
    }
  }

  // 2. Client sends a message or closes their own live session
  if (action === 'client_message' || action === 'client_close') {
    const ip = getTrustedClientIp(request);
    const rl = checkServerRateLimit({
      key: `vali_lc_cmsg:${ip}`,
      maxRequests: 30,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: 'Estás enviando mensajes muy rápido. Esperá unos segundos.' },
        { status: 429 }
      );
    }

    const chatId = sanitizeText(body.chatId, 120);
    const sessionToken = sanitizeText(body.sessionToken, 128);
    if (!chatId || !sessionToken) {
      return NextResponse.json({ ok: false, error: 'Faltan datos de sesión.' }, { status: 400 });
    }
    if (!adminDb) {
      return NextResponse.json({ ok: false, error: 'Servicio no disponible.' }, { status: 503 });
    }

    try {
      const ref = adminDb.collection(COLLECTION).doc(chatId);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ ok: false, error: 'Chat no encontrado.' }, { status: 404 });
      }
      const data = snap.data() as LiveChatDoc;
      if (!tokensMatch(sessionToken, data.sessionTokenHash)) {
        return NextResponse.json({ ok: false, error: 'Sesión inválida.' }, { status: 403 });
      }

      const nowIso = new Date().toISOString();
      const existing = Array.isArray(data.messages) ? [...data.messages] : [];

      if (action === 'client_close') {
        existing.push({
          id: `sys-${Date.now()}`,
          sender: 'system',
          senderName: 'Vali',
          text: 'El cliente volvió a conversar con Vali.',
          createdAt: nowIso,
        });
        await ref.update({
          status: 'closed',
          unreadForStaff: 0,
          messages: existing.slice(-MAX_STORED_MESSAGES),
          updatedAt: nowIso,
        });
        return NextResponse.json({ ok: true, status: 'closed' });
      }

      const text = sanitizeText(body.message);
      if (!text) {
        return NextResponse.json({ ok: false, error: 'El mensaje no puede estar vacío.' }, { status: 400 });
      }
      const newMsg: LiveChatStoredMessage = {
        id: `cli-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'client',
        senderName: data.clientName || 'Visitante',
        text,
        createdAt: nowIso,
      };
      existing.push(newMsg);

      const nextStatus = data.status === 'closed' ? 'waiting' : data.status;
      await ref.update({
        status: nextStatus,
        unreadForStaff: Number(data.unreadForStaff || 0) + 1,
        lastMessagePreview: text.slice(0, 140),
        messages: existing.slice(-MAX_STORED_MESSAGES),
        updatedAt: nowIso,
      });

      return NextResponse.json({ ok: true, status: nextStatus, message: newMsg });
    } catch {
      return NextResponse.json({ ok: false, error: 'No se pudo enviar el mensaje.' }, { status: 500 });
    }
  }

  // 3. Staff actions (claim, reply, close) — require active Admin or Employee auth
  if (action === 'staff_claim' || action === 'staff_reply' || action === 'staff_close') {
    const authResult = await requireStaffCaller(request);
    if (!authResult.ok) {
      return NextResponse.json({ ok: false, error: authResult.error }, { status: authResult.status });
    }
    if (!adminDb) {
      return NextResponse.json({ ok: false, error: 'Base de datos no disponible.' }, { status: 503 });
    }

    const chatId = sanitizeText(body.chatId, 120);
    if (!chatId) {
      return NextResponse.json({ ok: false, error: 'Falta el ID del chat.' }, { status: 400 });
    }

    try {
      const ref = adminDb.collection(COLLECTION).doc(chatId);
      const snap = await ref.get();
      if (!snap.exists) {
        return NextResponse.json({ ok: false, error: 'Chat no encontrado.' }, { status: 404 });
      }
      const data = snap.data() as LiveChatDoc;
      const existing = Array.isArray(data.messages) ? [...data.messages] : [];
      const nowIso = new Date().toISOString();
      const staffName =
        (authResult.user.name || '').trim() ||
        (authResult.user.role === 'admin' ? 'Administrador' : 'Asesor');

      if (action === 'staff_claim') {
        const alreadyClaimed =
          data.status === 'active' && data.assignedStaffUid === authResult.user.uid;
        if (!alreadyClaimed) {
          existing.push({
            id: `sys-claim-${Date.now()}`,
            sender: 'system',
            senderName: 'Vali',
            text: `${staffName} (Asesor de YO TE LLEVO) se sumó al chat.`,
            createdAt: nowIso,
          });
        }
        await ref.update({
          status: 'active',
          assignedStaffUid: authResult.user.uid,
          assignedStaffName: staffName,
          assignedStaffRole: authResult.user.role,
          unreadForStaff: 0,
          messages: existing.slice(-MAX_STORED_MESSAGES),
          updatedAt: nowIso,
        });
        return NextResponse.json({
          ok: true,
          status: 'active',
          assignedStaffName: staffName,
        });
      }

      if (action === 'staff_close') {
        existing.push({
          id: `sys-close-${Date.now()}`,
          sender: 'system',
          senderName: 'Vali',
          text: `${staffName} finalizó la atención personalizada. ¡Podés seguir charlando con Vali cuando quieras!`,
          createdAt: nowIso,
        });
        await ref.update({
          status: 'closed',
          unreadForStaff: 0,
          messages: existing.slice(-MAX_STORED_MESSAGES),
          updatedAt: nowIso,
        });
        return NextResponse.json({ ok: true, status: 'closed' });
      }

      // staff_reply
      const text = sanitizeText(body.message);
      if (!text) {
        return NextResponse.json({ ok: false, error: 'Escribí un mensaje antes de enviar.' }, { status: 400 });
      }
      if (data.status === 'waiting') {
        existing.push({
          id: `sys-join-${Date.now()}`,
          sender: 'system',
          senderName: 'Vali',
          text: `${staffName} (Asesor de YO TE LLEVO) se sumó al chat.`,
          createdAt: nowIso,
        });
      }
      const replyMsg: LiveChatStoredMessage = {
        id: `stf-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        sender: 'staff',
        senderName: staffName,
        text,
        createdAt: nowIso,
      };
      existing.push(replyMsg);

      await ref.update({
        status: 'active',
        assignedStaffUid: data.assignedStaffUid || authResult.user.uid,
        assignedStaffName: data.assignedStaffName || staffName,
        assignedStaffRole: data.assignedStaffRole || authResult.user.role,
        unreadForStaff: 0,
        lastMessagePreview: `Vos: ${text.slice(0, 120)}`,
        messages: existing.slice(-MAX_STORED_MESSAGES),
        updatedAt: nowIso,
      });

      return NextResponse.json({ ok: true, status: 'active', message: replyMsg });
    } catch (err: any) {
      console.error('[Vali Live Chat staff action error]:', err?.message || err);
      return NextResponse.json({ ok: false, error: 'Error al procesar la acción.' }, { status: 500 });
    }
  }

  return NextResponse.json({ ok: false, error: 'Acción inválida.' }, { status: 400 });
}
