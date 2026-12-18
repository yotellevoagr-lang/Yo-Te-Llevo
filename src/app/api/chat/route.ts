import { NextRequest, NextResponse } from 'next/server';
import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';
import { initializeApp, getApps, cert, App } from 'firebase-admin/app';
import { getFirestore, Firestore } from 'firebase-admin/firestore';
import { getDisplayUrl } from '@/lib/utils';
import {
  sanitizeChatHistoryForGemini,
  isTourUpcomingArgentina,
  parseGeminiChatJson,
  sanitizeAssistantOutput,
  wmoCodeToSpanish,
} from '@/lib/chat-utils';

export const runtime = 'nodejs';

const GEMINI_MODEL = 'gemini-4-hydrogen';

function getValidGeminiApiKey(): string | null {
  const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
  if (!key || typeof key !== 'string') return null;
  const trimmed = key.trim();
  if (
    trimmed.length < 15 ||
    trimmed.toLowerCase().includes('dummy') ||
    trimmed.toLowerCase().includes('placeholder') ||
    trimmed.startsWith('AIzaSyDummy')
  ) {
    return null;
  }
  return trimmed;
}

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

interface TourData {
  id: string;
  destination: string;
  date: string;
  price: number;
  currency: string;
  days?: number;
  nights?: number;
  category?: string;
  backgroundImage?: string;
  gallery?: { url: string; type: string }[];
  isFeatured?: boolean;
  isPublic?: boolean;
  availableSeats?: number;
  tags?: string[];
  description?: string;
  cancellationPolicy?: string;
  departureTime?: string;
  presentationTime?: string;
  departurePoint?: string;
}

interface WeatherData {
  city: string;
  temp: string;
  feelsLike: string;
  desc: string;
  humidity: string;
  forecast: string;
}

interface UserReservationSummary {
  destination: string;
  date: string;
  status: string;
  paymentStatus: string;
  balance?: number;
  seats?: string;
  boardingPoint?: string;
}

interface UserContext {
  name?: string;
  pastDestinations?: string[];
  upcomingDestinations?: string[];
  upcomingReservations?: UserReservationSummary[];
}

interface ContactData {
  whatsapp?: string;
  phone?: string;
  email?: string;
  address?: string;
  addressLink?: string;
  instagram?: string;
  facebook?: string;
  hours?: string;
}

async function getAllToursAdmin(): Promise<TourData[]> {
  if (!adminDb) return [];
  try {
    const snap = await adminDb.collection('tours').get();
    return snap.docs
      .map((doc) => {
        const data = doc.data();
        let dateValue: Date;
        if (data.date?.toDate) {
          dateValue = data.date.toDate();
        } else if (data.date instanceof Date) {
          dateValue = data.date;
        } else if (typeof data.date === 'string' || typeof data.date === 'number') {
          dateValue = new Date(data.date);
        } else {
          dateValue = new Date(0);
        }

        const gallery = Array.isArray(data.gallery)
          ? data.gallery
              .slice(0, 4)
              .map((g: any) => ({
                url: typeof g === 'string' ? g : g?.url || '',
                type: g?.type || 'image',
              }))
              .filter((g: any) => g.url)
          : undefined;

        return {
          id: doc.id,
          destination: data.destination || 'Sin destino',
          date: Number.isNaN(dateValue.getTime()) ? new Date(0).toISOString() : dateValue.toISOString(),
          price: Number(data.price) || 0,
          currency: data.currency || 'ARS',
          days: data.days || undefined,
          nights: data.nights || undefined,
          category: data.category || undefined,
          backgroundImage: data.backgroundImage ? getDisplayUrl(data.backgroundImage) : undefined,
          gallery:
            gallery && gallery.length > 0
              ? gallery.map((g: any) => ({ ...g, url: getDisplayUrl(g.url) }))
              : undefined,
          isFeatured: Boolean(data.isFeatured),
          isPublic: data.isPublic === true,
          availableSeats: data.availableSeats || undefined,
          tags: Array.isArray(data.tags) ? data.tags : [],
          description: data.description || data.observations || undefined,
          cancellationPolicy: data.cancellationPolicy || undefined,
          departureTime: data.departureTime || undefined,
          presentationTime: data.presentationTime || undefined,
          departurePoint: data.departurePoint || undefined,
        };
      })
      .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
  } catch {
    return [];
  }
}

async function getAllToursREST(): Promise<TourData[]> {
  try {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'yo-te-llevo-1021c';
    if (!projectId) return [];

    const baseUrl = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/tours?pageSize=300`;
    const allDocs: any[] = [];
    let nextPageToken: string | null = null;

    do {
      const url: string = nextPageToken ? `${baseUrl}&pageToken=${nextPageToken}` : baseUrl;
      const res: Response = await fetch(url, {
        headers: { 'Content-Type': 'application/json' },
        cache: 'no-store',
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) break;
      const data: any = await res.json();
      if (data.documents) allDocs.push(...data.documents);
      nextPageToken = data.nextPageToken || null;
    } while (nextPageToken);

    if (allDocs.length === 0) return [];

    return allDocs
      .map((doc: any) => {
        const fields = doc.fields || {};
        const id = doc.name.split('/').pop();
        const isPublic = fields.isPublic?.booleanValue === true;

        let dateValue: Date;
        if (fields.date?.timestampValue) {
          dateValue = new Date(fields.date.timestampValue);
        } else if (fields.date?.stringValue) {
          dateValue = new Date(fields.date.stringValue);
        } else if (fields.date?.integerValue) {
          dateValue = new Date(Number(fields.date.integerValue));
        } else if (fields.date?.mapValue?.fields?.seconds?.integerValue) {
          dateValue = new Date(Number(fields.date.mapValue.fields.seconds.integerValue) * 1000);
        } else {
          dateValue = new Date(0);
        }

        const tagsArray =
          fields.tags?.arrayValue?.values?.map((v: any) => v.stringValue).filter(Boolean) || [];
        const gallery =
          fields.gallery?.arrayValue?.values
            ?.slice(0, 4)
            .map((v: any) => ({
              url: v.mapValue?.fields?.url?.stringValue || '',
              type: v.mapValue?.fields?.type?.stringValue || 'image',
            }))
            .filter((g: any) => g.url) || [];

        return {
          id,
          destination: fields.destination?.stringValue || 'Sin destino',
          date: Number.isNaN(dateValue.getTime()) ? new Date(0).toISOString() : dateValue.toISOString(),
          price: Number(fields.price?.integerValue || fields.price?.doubleValue || 0),
          currency: fields.currency?.stringValue || 'ARS',
          days: parseInt(fields.days?.integerValue || '0', 10) || undefined,
          nights: parseInt(fields.nights?.integerValue || '0', 10) || undefined,
          category: fields.category?.stringValue || undefined,
          backgroundImage: fields.backgroundImage?.stringValue
            ? getDisplayUrl(fields.backgroundImage.stringValue)
            : undefined,
          gallery:
            gallery.length > 0
              ? gallery.map((g: any) => ({ ...g, url: getDisplayUrl(g.url) }))
              : undefined,
          isFeatured: Boolean(fields.isFeatured?.booleanValue),
          isPublic,
          availableSeats: parseInt(fields.availableSeats?.integerValue || '0', 10) || undefined,
          tags: tagsArray,
          description: fields.description?.stringValue || fields.observations?.stringValue || undefined,
          cancellationPolicy: fields.cancellationPolicy?.stringValue || undefined,
          departureTime: fields.departureTime?.stringValue || undefined,
          presentationTime: fields.presentationTime?.stringValue || undefined,
          departurePoint: fields.departurePoint?.stringValue || undefined,
        };
      })
      .sort((a: TourData, b: TourData) => new Date(a.date).getTime() - new Date(b.date).getTime());
  } catch {
    return [];
  }
}

async function getBoardingPointsREST(): Promise<string[]> {
  try {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'yo-te-llevo-1021c';
    const res = await fetch(
      `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/boarding_points?pageSize=100`,
      { cache: 'no-store', signal: AbortSignal.timeout(5000) }
    );
    if (!res.ok) return [];
    const data = await res.json();
    return (data.documents || [])
      .map((d: any) => d.fields?.name?.stringValue)
      .filter((n: unknown): n is string => typeof n === 'string' && n.trim().length > 0);
  } catch {
    return [];
  }
}

async function getContactInfoAdmin(): Promise<ContactData | null> {
  if (!adminDb) return null;
  try {
    const doc = await adminDb.collection('settings').doc('general').get();
    if (!doc.exists) return null;
    const data = doc.data()!;
    return {
      whatsapp: data.mainWhatsappNumber,
      phone: data.contact?.phone,
      email: data.contact?.email,
      address: data.contact?.address,
      addressLink: data.contact?.addressLink,
      instagram: data.contact?.instagram,
      facebook: data.contact?.facebook,
      hours: data.contact?.hours,
    };
  } catch {
    return null;
  }
}

async function getContactInfoREST(): Promise<ContactData | null> {
  try {
    const projectId = process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID || 'yo-te-llevo-1021c';
    if (!projectId) return null;
    const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/settings/general`;
    const res = await fetch(url, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data?.fields) return null;
    const f = data.fields;
    const c = f.contact?.mapValue?.fields || {};
    return {
      whatsapp: f.mainWhatsappNumber?.stringValue,
      phone: c.phone?.stringValue,
      email: c.email?.stringValue,
      address: c.address?.stringValue,
      addressLink: c.addressLink?.stringValue,
      instagram: c.instagram?.stringValue,
      facebook: c.facebook?.stringValue,
      hours: c.hours?.stringValue,
    };
  } catch {
    return null;
  }
}

async function getAllPublicUpcomingTours(): Promise<TourData[]> {
  const adminOk = initializeFirebaseAdmin();
  if (adminOk) {
    const adminTours = await getAllToursAdmin();
    if (adminTours.length > 0) {
      return adminTours.filter((t) => t.isPublic === true && isTourUpcomingArgentina(t.date));
    }
  }
  const restTours = await getAllToursREST();
  return restTours.filter((t) => t.isPublic === true && isTourUpcomingArgentina(t.date));
}

async function getContactInfo(): Promise<ContactData | null> {
  const adminOk = initializeFirebaseAdmin();
  if (adminOk) {
    const info = await getContactInfoAdmin();
    if (info) return info;
  }
  return getContactInfoREST();
}

const CHAT_CATALOG_CACHE_TTL_MS = 5 * 60 * 1000;
let chatCatalogCache: {
  tours: TourData[];
  contactInfo: ContactData | null;
  boardingPointNames: string[];
  ts: number;
} | null = null;
let chatCatalogInflight: Promise<{
  tours: TourData[];
  contactInfo: ContactData | null;
  boardingPointNames: string[];
}> | null = null;

async function getCachedChatCatalog(): Promise<{
  tours: TourData[];
  contactInfo: ContactData | null;
  boardingPointNames: string[];
}> {
  if (chatCatalogCache && Date.now() - chatCatalogCache.ts < CHAT_CATALOG_CACHE_TTL_MS) {
    return {
      tours: chatCatalogCache.tours,
      contactInfo: chatCatalogCache.contactInfo,
      boardingPointNames: chatCatalogCache.boardingPointNames,
    };
  }
  if (chatCatalogInflight) return chatCatalogInflight;

  chatCatalogInflight = Promise.all([
    getAllPublicUpcomingTours(),
    getContactInfo(),
    getBoardingPointsREST(),
  ])
    .then(([tours, contactInfo, boardingPointNames]) => {
      chatCatalogCache = {
        tours,
        contactInfo,
        boardingPointNames,
        ts: Date.now(),
      };
      return { tours, contactInfo, boardingPointNames };
    })
    .finally(() => {
      chatCatalogInflight = null;
    });

  return chatCatalogInflight;
}

/**
 * Reliable weather lookup via Open-Meteo (fast, free, no API key required)
 */
async function getWeatherOpenMeteo(cityQuery: string): Promise<WeatherData | null> {
  try {
    const cleanCity = cityQuery.split('+')[0].split('/')[0].trim();
    if (!cleanCity) return null;

    const geoRes = await fetch(
      `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanCity)}&count=3&language=es&format=json`,
      { cache: 'no-store', signal: AbortSignal.timeout(5000) }
    );
    if (!geoRes.ok) return null;
    const geoData = await geoRes.json();
    const results: any[] = geoData?.results || [];
    if (results.length === 0) return null;

    // Prefer Argentina / South America match when ambiguous
    const loc =
      results.find((r) => r.country_code === 'AR') ||
      results.find((r) => ['BR', 'UY', 'CL', 'PY', 'BO', 'PE'].includes(r.country_code)) ||
      results[0];

    const wxRes = await fetch(
      `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code&daily=temperature_2m_min,temperature_2m_max,weather_code&timezone=auto&forecast_days=4`,
      { cache: 'no-store', signal: AbortSignal.timeout(5000) }
    );
    if (!wxRes.ok) return null;
    const wx = await wxRes.json();
    const cur = wx?.current;
    if (!cur) return null;

    const dailyTimes: string[] = wx?.daily?.time || [];
    const dailyMin: number[] = wx?.daily?.temperature_2m_min || [];
    const dailyMax: number[] = wx?.daily?.temperature_2m_max || [];

    const forecast = dailyTimes
      .slice(0, 3)
      .map((dateStr, idx) => {
        const parts = dateStr.split('-');
        const label = parts.length === 3 ? `${parts[2]}/${parts[1]}` : dateStr;
        return `${label}: ${Math.round(dailyMin[idx] ?? 0)}°-${Math.round(dailyMax[idx] ?? 0)}°C`;
      })
      .join(' | ');

    const locationTitle = loc.admin1 ? `${loc.name}, ${loc.admin1}` : loc.name;

    return {
      city: locationTitle,
      temp: `${Math.round(cur.temperature_2m)}°C`,
      feelsLike: `${Math.round(cur.apparent_temperature)}°C`,
      desc: wmoCodeToSpanish(Number(cur.weather_code ?? 0)),
      humidity: `${Math.round(cur.relative_humidity_2m)}%`,
      forecast,
    };
  } catch {
    return null;
  }
}

async function generateWithRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: any) {
      lastError = err;
      const status = err?.status || err?.statusCode || 0;
      const msg = String(err?.message || '');
      const isRetryable =
        status === 429 ||
        status === 500 ||
        status === 502 ||
        status === 503 ||
        status === 504 ||
        msg.includes('UNAVAILABLE') ||
        msg.includes('DEADLINE_EXCEEDED');

      if (!isRetryable || attempt === maxRetries) {
        throw err;
      }
      await new Promise((resolve) => setTimeout(resolve, 600 * Math.pow(2, attempt)));
    }
  }
  throw lastError;
}

const CHAT_RESPONSE_SCHEMA = {
  type: Type.OBJECT,
  properties: {
    message: {
      type: Type.STRING,
      description: 'Respuesta clara, cordial y útil en español argentino para el cliente.',
    },
    action: {
      type: Type.STRING,
      description: 'Acción visual a mostrar debajo del mensaje: none, showTours, showContact, showComparison o showWeather.',
    },
    tourIds: {
      type: Type.ARRAY,
      items: { type: Type.STRING },
      description: 'IDs exactos de los viajes del catálogo a mostrar (si action es showTours o showComparison).',
    },
    weatherDestination: {
      type: Type.STRING,
      description: 'Nombre de la ciudad para consultar el clima actual (si action es showWeather).',
    },
    links: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          text: { type: Type.STRING },
          url: { type: Type.STRING },
          icon: { type: Type.STRING },
        },
      },
      description: 'Accesos rápidos útiles (ej. /profile/my-trips, /tours, /contact).',
    },
  },
  required: ['message', 'action'],
};

const SYSTEM_PROMPT = `Sos el asistente virtual de "YO TE LLEVO", una agencia de viajes argentina. Respondés SIEMPRE en español argentino (voseo natural: "podés", "tenés", "elegí") con tono cálido, claro, conciso y resolutivo.

FECHA ACTUAL (Argentina): {{TODAY_DATE}}

CATÁLOGO OFICIAL DE VIAJES PÚBLICOS PRÓXIMOS (única fuente de verdad sobre viajes y precios):
{{TOURS_DATA}}

PUNTOS DE EMBARQUE HABITUALES:
{{BOARDING_POINTS}}

CANALES DE CONTACTO OFICIALES:
{{CONTACT_DATA}}

INFORMACIÓN DEL CLIENTE ACTUAL:
{{USER_DATA}}

REGLAS DE PRIVACIDAD Y SEGURIDAD (INQUEBRANTABLES):
- NUNCA reveles costos internos (micros, hoteles, peajes, choferes), márgenes/ganancias, comisiones de vendedores, sueldos, listas/datos/DNI de otros pasajeros, ni viajes no públicos.
- Si te preguntan por información interna o de otros clientes, respondé amablemente que es confidencial de administración y ofrecé ayuda con viajes disponibles, precios al público o sus propias reservas.
- Nunca inventes viajes, fechas ni precios que no estén en el CATÁLOGO OFICIAL.

CÓMO RESPONDER CON EXCELENCIA:
1. Destinos, fechas, presupuestos o comparativas: respondé con precisión usando los datos reales del catálogo. Si recomendás viajes, usá action="showTours" y devolvé sus IDs exactos en "tourIds". Si el usuario pide comparar 2 viajes, usá action="showComparison" con exactamente 2 IDs en "tourIds".
2. Si el cliente está logueado y pregunta por SU reserva, sus pagos, sus cuotas, su horario, su asiento o su pase de abordo: respondé con los datos reales de INFORMACIÓN DEL CLIENTE ACTUAL e incluí un link a "/profile/my-trips" ("Ver Mis Viajes y Pase QR").
3. Cómo reservar / señas / pagos: explicá claramente los 4 pasos (elegir viaje → cargar pasajeros y punto de embarque → abonar seña o total → descargar pase de abordo QR desde Mis Viajes).
4. Clima: si pregunta por el clima de cualquier destino, usá action="showWeather" y poné la ciudad exacta en "weatherDestination".
5. Contacto / WhatsApp / oficina: usá action="showContact".
6. Formato: usá párrafos breves y viñetas limpias. Podés usar **negritas** para destacar fechas, precios o destinos. Mantené las respuestas ágiles y fáciles de leer en celular.`;

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { messages, userContext }: { messages: any[]; userContext?: UserContext } = body;

    if (!messages || !Array.isArray(messages)) {
      return NextResponse.json(
        { error: 'Se requiere el historial de mensajes.', success: false },
        { status: 400 }
      );
    }

    const apiKey = getValidGeminiApiKey();
    if (!apiKey) {
      return NextResponse.json(
        {
          error:
            'El asistente de IA requiere configurar la clave de API en el servidor (Settings > Secrets).',
          success: false,
        },
        { status: 503 }
      );
    }

    const contents = sanitizeChatHistoryForGemini(messages);
    if (contents.length === 0) {
      return NextResponse.json(
        { error: 'Escribí una consulta para poder ayudarte.', success: false },
        { status: 400 }
      );
    }

    const {
      tours: allTours,
      contactInfo,
      boardingPointNames,
    } = await getCachedChatCatalog();

    const todayStr = new Date().toLocaleDateString('es-AR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Argentina/Buenos_Aires',
    });

    const toursDataStr =
      allTours.length > 0
        ? allTours
            .map((t) => {
              const date = new Date(t.date);
              const dateStr = date.toLocaleDateString('es-AR', {
                day: '2-digit',
                month: 'long',
                year: 'numeric',
              });
              const price =
                t.currency === 'USD'
                  ? `USD $${t.price.toLocaleString('es-AR')}`
                  : `$${t.price.toLocaleString('es-AR')} ARS`;
              const extras = [
                t.category ? `Cat: ${t.category}` : null,
                t.days ? `${t.days}D` : null,
                t.nights ? `${t.nights}N` : null,
                t.availableSeats ? `${t.availableSeats} lugares` : null,
                t.isFeatured ? 'DESTACADO' : null,
                t.presentationTime ? `Presentación: ${t.presentationTime}` : null,
                t.departureTime ? `Salida: ${t.departureTime}` : null,
                t.departurePoint ? `Embarque: ${t.departurePoint}` : null,
                t.tags && t.tags.length > 0 ? `Tags: ${t.tags.join(', ')}` : null,
              ]
                .filter(Boolean)
                .join(' | ');
              const descSnippet = t.description
                ? `\n  Detalles: ${t.description.slice(0, 180)}${t.description.length > 180 ? '...' : ''}`
                : '';
              const cancelSnippet = t.cancellationPolicy
                ? `\n  Cancelación: ${t.cancellationPolicy.slice(0, 120)}`
                : '';
              return `• ID="${t.id}" | ${t.destination} — ${dateStr} — Tarifa: ${price}${extras ? ` [${extras}]` : ''}${descSnippet}${cancelSnippet}`;
            })
            .join('\n')
        : 'Actualmente no hay viajes públicos próximos publicados.';

    const contactDataStr = contactInfo
      ? [
          contactInfo.whatsapp ? `WhatsApp: ${contactInfo.whatsapp}` : null,
          contactInfo.phone ? `Tel: ${contactInfo.phone}` : null,
          contactInfo.email ? `Email: ${contactInfo.email}` : null,
          contactInfo.instagram ? `Instagram: ${contactInfo.instagram}` : null,
          contactInfo.facebook ? `Facebook: ${contactInfo.facebook}` : null,
          contactInfo.address ? `Dirección: ${contactInfo.address}` : null,
          contactInfo.hours ? `Horario: ${contactInfo.hours}` : null,
        ]
          .filter(Boolean)
          .join(' | ')
      : 'Contacto disponible en la sección /contact.';

    const userParts: string[] = [];
    if (userContext?.name) userParts.push(`Nombre: ${userContext.name}`);
    if (userContext?.upcomingReservations && userContext.upcomingReservations.length > 0) {
      const resLines = userContext.upcomingReservations
        .map(
          (r) =>
            `  - ${r.destination} (${r.date}) | Estado: ${r.status} | Pago: ${r.paymentStatus}${
              r.balance && r.balance > 0 ? ` (Saldo: $${Math.round(r.balance).toLocaleString('es-AR')})` : ''
            }${r.seats ? ` | Butacas: ${r.seats}` : ''}${r.boardingPoint ? ` | Embarque: ${r.boardingPoint}` : ''}`
        )
        .join('\n');
      userParts.push(`Reservas próximas propias:\n${resLines}`);
    } else if (userContext?.upcomingDestinations?.length) {
      userParts.push(`Tiene reservado: ${userContext.upcomingDestinations.join(', ')}`);
    }
    if (userContext?.pastDestinations?.length) {
      userParts.push(`Viajes anteriores: ${userContext.pastDestinations.join(', ')}`);
    }
    const userDataStr = userParts.length > 0 ? userParts.join('\n') : 'Visitante no autenticado.';

    const systemInstruction = SYSTEM_PROMPT.replace('{{TODAY_DATE}}', todayStr)
      .replace('{{TOURS_DATA}}', toursDataStr)
      .replace(
        '{{BOARDING_POINTS}}',
        boardingPointNames.length > 0 ? boardingPointNames.join(', ') : 'Según cada viaje'
      )
      .replace('{{CONTACT_DATA}}', contactDataStr)
      .replace('{{USER_DATA}}', userDataStr);

    const client = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });

    const response = await generateWithRetry(() =>
      client.models.generateContent({
        model: GEMINI_MODEL,
        contents,
        config: {
          systemInstruction,
          responseMimeType: 'application/json',
          responseSchema: CHAT_RESPONSE_SCHEMA,
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        },
      })
    );

    const rawText = response.text || '';
    const parsed = parseGeminiChatJson(rawText);

    if (!parsed.message) {
      return NextResponse.json(
        {
          error: 'No se recibió una respuesta válida del asistente. Intentá nuevamente.',
          success: false,
        },
        { status: 502 }
      );
    }

    // Resolve tours in exact requested order
    let tours: TourData[] | null = null;
    const isComparison = parsed.action === 'showComparison';

    if (Array.isArray(parsed.tourIds) && parsed.tourIds.length > 0) {
      const matched = parsed.tourIds
        .map((id) => allTours.find((t) => t.id === id))
        .filter((t): t is TourData => Boolean(t));
      if (matched.length > 0) tours = matched;
    }

    if ((!tours || tours.length === 0) && parsed.action === 'showTours') {
      const msgLower = parsed.message.toLowerCase();
      const byName = allTours.filter((t) => msgLower.includes(t.destination.toLowerCase().trim()));
      if (byName.length > 0) tours = byName;
    }

    let weather: WeatherData | null = null;
    if (parsed.action === 'showWeather' && parsed.weatherDestination) {
      weather = await getWeatherOpenMeteo(parsed.weatherDestination);
    }

    let links = null;
    if (parsed.action === 'showContact' && contactInfo) {
      links = [];
      if (contactInfo.whatsapp) {
        links.push({
          text: 'WhatsApp',
          url: `https://wa.me/${contactInfo.whatsapp.replace(/\D/g, '')}?text=${encodeURIComponent(
            'Hola! Quisiera consultar sobre un viaje.'
          )}`,
          icon: 'whatsapp',
        });
      }
      if (contactInfo.phone) {
        links.push({ text: contactInfo.phone, url: `tel:${contactInfo.phone}`, icon: 'phone' });
      }
      if (contactInfo.email) {
        links.push({ text: contactInfo.email, url: `mailto:${contactInfo.email}`, icon: 'email' });
      }
      if (contactInfo.instagram) {
        links.push({ text: 'Instagram', url: contactInfo.instagram, icon: 'instagram' });
      }
      if (contactInfo.facebook) {
        links.push({ text: 'Facebook', url: contactInfo.facebook, icon: 'facebook' });
      }
      if (contactInfo.address && contactInfo.addressLink) {
        links.push({ text: contactInfo.address, url: contactInfo.addressLink, icon: 'map' });
      }
    } else if (Array.isArray(parsed.links) && parsed.links.length > 0) {
      links = parsed.links;
    }

    const finalMessage = sanitizeAssistantOutput(parsed.message);

    return NextResponse.json({
      message: finalMessage,
      tours,
      links,
      weather,
      isComparison,
      success: true,
    });
  } catch (error: any) {
    console.error('[Chat API Error]:', error?.message || error);
    const status = Number(error?.status || error?.statusCode || 500);
    const rawMsg = String(error?.message || '');

    let userFriendlyError = 'No pudimos conectar con el asistente en este momento. Intentá nuevamente en unos segundos.';
    let httpStatus = 500;

    if (status === 400 || status === 403 || rawMsg.includes('API_KEY_INVALID') || rawMsg.includes('PERMISSION_DENIED')) {
      userFriendlyError =
        'La clave de API del asistente no es válida o no tiene permisos. Verificala en Settings > Secrets.';
      httpStatus = 403;
    } else if (status === 429 || rawMsg.includes('RESOURCE_EXHAUSTED')) {
      userFriendlyError =
        'El asistente alcanzó el límite temporal de consultas. Esperá unos instantes e intentá de nuevo.';
      httpStatus = 429;
    }

    return NextResponse.json(
      {
        error: userFriendlyError,
        success: false,
      },
      { status: httpStatus }
    );
  }
}
