import type {
  AdminModuleVisibilityConfig,
  GeneralSettings,
  Reservation,
  Tour,
  WhatsAppTemplatesConfig,
} from "./types";
import { toSafeDate } from "./ticket-checkin-utils";

export type WhatsAppTemplateKey = keyof Required<WhatsAppTemplatesConfig>;

export interface WhatsAppTemplateMeta {
  key: WhatsAppTemplateKey;
  label: string;
  description: string;
}

export const WHATSAPP_TEMPLATE_META: WhatsAppTemplateMeta[] = [
  {
    key: "bookingConfirmation",
    label: "Confirmación de reserva",
    description: "Mensaje inicial al registrar o confirmar el lugar del pasajero.",
  },
  {
    key: "paymentReminder",
    label: "Recordatorio de pago / saldo",
    description: "Aviso cordial cuando queda una seña o cuota pendiente.",
  },
  {
    key: "departureNotice",
    label: "Aviso de salida (horario y embarque)",
    description: "Recordatorio previo al viaje con parada, horario y butaca.",
  },
  {
    key: "postTripThanks",
    label: "Agradecimiento post-viaje",
    description: "Saludo al regresar para fidelizar y pedir comentarios.",
  },
];

export const WHATSAPP_TEMPLATE_VARIABLES = [
  { token: "{nombre}", label: "Nombre" },
  { token: "{destino}", label: "Destino" },
  { token: "{fecha}", label: "Fecha" },
  { token: "{hora}", label: "Hora salida" },
  { token: "{asiento}", label: "Asiento" },
  { token: "{embarque}", label: "Embarque" },
  { token: "{saldo}", label: "Saldo" },
  { token: "{total}", label: "Total" },
] as const;

export const DEFAULT_WHATSAPP_TEMPLATES: Required<WhatsAppTemplatesConfig> = {
  bookingConfirmation:
    "Hola {nombre}! Tu reserva para *{destino}* ({fecha}) fue registrada correctamente. Butaca asignada: {asiento}. Embarque: {embarque}. Total: {total}. ¡Gracias por elegir YO TE LLEVO!",
  paymentReminder:
    "Hola {nombre}! Te recordamos que tu reserva para *{destino}* ({fecha}) tiene un saldo pendiente de *{saldo}*. Avisanos cuando realices el pago para registrarlo. ¡Muchas gracias!",
  departureNotice:
    "Hola {nombre}! Ya falta muy poco para viajar a *{destino}* el {fecha}. Te esperamos en *{embarque}* (salida {hora}). Tu butaca es la *{asiento}*. ¡No olvides llevar tu DNI!",
  postTripThanks:
    "Hola {nombre}! Esperamos que hayas disfrutado muchísimo del viaje a *{destino}*. ¡Gracias por viajar con YO TE LLEVO! Si tenés comentarios o fotos para compartir, nos encantaría leerte.",
};

export function resolveWhatsAppTemplates(
  raw?: WhatsAppTemplatesConfig | null
): Required<WhatsAppTemplatesConfig> {
  return {
    bookingConfirmation:
      raw?.bookingConfirmation?.trim() || DEFAULT_WHATSAPP_TEMPLATES.bookingConfirmation,
    paymentReminder:
      raw?.paymentReminder?.trim() || DEFAULT_WHATSAPP_TEMPLATES.paymentReminder,
    departureNotice:
      raw?.departureNotice?.trim() || DEFAULT_WHATSAPP_TEMPLATES.departureNotice,
    postTripThanks:
      raw?.postTripThanks?.trim() || DEFAULT_WHATSAPP_TEMPLATES.postTripThanks,
  };
}

export interface WhatsAppTemplateVariables {
  nombre?: string;
  destino?: string;
  fecha?: string;
  hora?: string;
  asiento?: string;
  embarque?: string;
  saldo?: string;
  total?: string;
}

export function renderWhatsAppTemplate(
  template: string,
  variables: WhatsAppTemplateVariables
): string {
  const replacements: Record<string, string> = {
    "{nombre}": variables.nombre || "Pasajero/a",
    "{destino}": variables.destino || "tu viaje",
    "{fecha}": variables.fecha || "a confirmar",
    "{hora}": variables.hora || "a confirmar",
    "{asiento}": variables.asiento || "a asignar",
    "{embarque}": variables.embarque || "a confirmar",
    "{saldo}": variables.saldo || "$0",
    "{total}": variables.total || "$0",
  };

  let output = template || "";
  for (const [token, value] of Object.entries(replacements)) {
    output = output.split(token).join(value);
  }
  return output.trim();
}

export function normalizeWhatsAppPhone(phone?: string | null): string | null {
  const digits = (phone || "").replace(/\D/g, "");
  if (digits.length < 8) return null;
  if (digits.startsWith("549")) return digits;
  if (digits.startsWith("54")) return digits;
  if (digits.startsWith("0")) return `549${digits.slice(1)}`;
  if (digits.length === 10) return `549${digits}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalized = normalizeWhatsAppPhone(phone);
  const encoded = encodeURIComponent(message || "");
  if (normalized) {
    return `https://wa.me/${normalized}?text=${encoded}`;
  }
  return `https://wa.me/?text=${encoded}`;
}

// --- Reservation Hold Alert Rules ---

export interface ReservationHoldConfig {
  enabled: boolean;
  holdHours: number;
}

export const DEFAULT_RESERVATION_HOLD_HOURS = 48;

export function resolveReservationHoldConfig(
  settings?: GeneralSettings | null
): ReservationHoldConfig {
  const rawHours = Number(settings?.bookingDefaults?.reservationHoldHours);
  const holdHours =
    Number.isFinite(rawHours) && rawHours > 0 ? Math.round(rawHours) : DEFAULT_RESERVATION_HOLD_HOURS;
  const enabled = settings?.bookingDefaults?.pendingHoldAlertEnabled !== false;
  return { enabled, holdHours };
}

export interface ReservationHoldAlertResult {
  isOverdue: boolean;
  isUnpaidPending: boolean;
  severity: "none" | "warning" | "critical";
  hoursElapsed: number | null;
  unpaidBalance: number;
  label: string;
}

export function computeReservationPaidAndBalance(res: Reservation): {
  paid: number;
  balance: number;
} {
  const finalPrice = Number(res.finalPrice || 0);
  const installmentsPaid = (res.installments?.details || []).reduce(
    (sum, inst) => (inst.isPaid ? sum + Number(inst.amount || 0) : sum),
    0
  );
  const paid = res.paymentStatus === "Pagado" ? Math.max(finalPrice, installmentsPaid) : installmentsPaid;
  const balance = res.paymentStatus === "Pagado" ? 0 : Math.max(0, finalPrice - paid);
  return { paid, balance };
}

export function evaluateReservationHoldAlert(
  res: Reservation & { createdAt?: unknown },
  config: ReservationHoldConfig,
  now: Date = new Date()
): ReservationHoldAlertResult {
  const { paid, balance } = computeReservationPaidAndBalance(res);
  const isUnpaidPending =
    res.status === "Pendiente" && res.paymentStatus !== "Pagado" && balance > 0;

  if (!config.enabled || !isUnpaidPending) {
    return {
      isOverdue: false,
      isUnpaidPending,
      severity: "none",
      hoursElapsed: null,
      unpaidBalance: balance,
      label: "",
    };
  }

  const createdRaw = (res as any).createdAt || res.onlinePayment?.createdAt || null;
  const createdDate = toSafeDate(createdRaw);

  if (createdDate) {
    const diffHours = Math.max(0, Math.floor((now.getTime() - createdDate.getTime()) / (1000 * 60 * 60)));
    if (diffHours >= config.holdHours) {
      return {
        isOverdue: true,
        isUnpaidPending: true,
        severity: "critical",
        hoursElapsed: diffHours,
        unpaidBalance: balance,
        label: `Sin seña hace ${diffHours}h (límite ${config.holdHours}h)`,
      };
    }
    if (diffHours >= Math.floor(config.holdHours * 0.75)) {
      return {
        isOverdue: false,
        isUnpaidPending: true,
        severity: "warning",
        hoursElapsed: diffHours,
        unpaidBalance: balance,
        label: `Por vencer (${diffHours}h / ${config.holdHours}h)`,
      };
    }
    return {
      isOverdue: false,
      isUnpaidPending: true,
      severity: "none",
      hoursElapsed: diffHours,
      unpaidBalance: balance,
      label: "",
    };
  }

  // Legacy reservation without createdAt timestamp: flag softly only when zero money was paid
  if (paid <= 0) {
    return {
      isOverdue: true,
      isUnpaidPending: true,
      severity: "warning",
      hoursElapsed: null,
      unpaidBalance: balance,
      label: "Pendiente sin seña registrada",
    };
  }

  return {
    isOverdue: false,
    isUnpaidPending: true,
    severity: "none",
    hoursElapsed: null,
    unpaidBalance: balance,
    label: "",
  };
}

// --- Module Visibility & Simplified Hub Navigation ---

export const DEFAULT_MODULE_VISIBILITY: Required<AdminModuleVisibilityConfig> = {
  simplifiedNav: false,
  weather: true,
  flyers: true,
  votes: true,
  community: true,
  benefits: true,
  raffles: true,
  whatsapp: true,
  chatbot: true,
  billing: false,
  receipts: true,
  analytics: true,
  sellers: true,
};

export const SIMPLE_MODE_MODULE_VISIBILITY: Required<AdminModuleVisibilityConfig> = {
  simplifiedNav: false,
  weather: false,
  flyers: true,
  votes: false,
  community: false,
  benefits: false,
  raffles: false,
  whatsapp: true,
  chatbot: false,
  billing: false,
  receipts: true,
  analytics: false,
  sellers: true,
};

export const ALL_MODULES_VISIBILITY: Required<AdminModuleVisibilityConfig> = {
  simplifiedNav: false,
  weather: true,
  flyers: true,
  votes: true,
  community: true,
  benefits: true,
  raffles: true,
  whatsapp: true,
  chatbot: true,
  billing: true,
  receipts: true,
  analytics: true,
  sellers: true,
};

export function resolveModuleVisibility(
  settings?: GeneralSettings | null
): Required<AdminModuleVisibilityConfig> {
  const mv = settings?.moduleVisibility || {};
  const df = settings?.devFeatures || {};
  const graduated = Array.isArray(df.graduatedFlags) ? df.graduatedFlags : [];
  const billingFromDev = df.showBilling === true || graduated.includes("showBilling");
  const groupedSectionsFromDev =
    df.groupedAdminSections === true || graduated.includes("groupedAdminSections");

  return {
    simplifiedNav: groupedSectionsFromDev,
    weather: mv.weather ?? DEFAULT_MODULE_VISIBILITY.weather,
    flyers: mv.flyers ?? DEFAULT_MODULE_VISIBILITY.flyers,
    votes: mv.votes ?? DEFAULT_MODULE_VISIBILITY.votes,
    community:
      mv.community !== undefined
        ? mv.community
        : df.showCommunity !== false,
    benefits:
      mv.benefits !== undefined
        ? mv.benefits
        : df.showBenefits !== false,
    raffles: mv.raffles ?? DEFAULT_MODULE_VISIBILITY.raffles,
    whatsapp: mv.whatsapp ?? DEFAULT_MODULE_VISIBILITY.whatsapp,
    chatbot: mv.chatbot ?? DEFAULT_MODULE_VISIBILITY.chatbot,
    billing: mv.billing !== undefined ? mv.billing : billingFromDev,
    receipts: mv.receipts ?? DEFAULT_MODULE_VISIBILITY.receipts,
    analytics: mv.analytics ?? DEFAULT_MODULE_VISIBILITY.analytics,
    sellers: mv.sellers ?? DEFAULT_MODULE_VISIBILITY.sellers,
  };
}

export type AdminHubId = "finanzas" | "marketing" | "mensajeria";

export interface AdminHubTabItem {
  href: string;
  label: string;
  moduleKey?: keyof Omit<AdminModuleVisibilityConfig, "simplifiedNav">;
}

export interface AdminHubConfig {
  id: AdminHubId;
  label: string;
  tabs: AdminHubTabItem[];
}

export const ADMIN_HUBS: Record<AdminHubId, AdminHubConfig> = {
  finanzas: {
    id: "finanzas",
    label: "Finanzas y Reportes",
    tabs: [
      { href: "/admin/dashboard/reports", label: "Reportes" },
      { href: "/admin/dashboard/receipts", label: "Recibos", moduleKey: "receipts" },
      { href: "/admin/dashboard/billing", label: "Facturación ARCA", moduleKey: "billing" },
      { href: "/admin/dashboard/analytics", label: "Analítica", moduleKey: "analytics" },
      { href: "/admin/dashboard/sellers", label: "Vendedores", moduleKey: "sellers" },
    ],
  },
  marketing: {
    id: "marketing",
    label: "Marketing y Clientes",
    tabs: [
      { href: "/admin/dashboard/flyers", label: "Flyers", moduleKey: "flyers" },
      { href: "/admin/dashboard/community", label: "Comunidad", moduleKey: "community" },
      { href: "/admin/dashboard/benefits", label: "Beneficios", moduleKey: "benefits" },
      { href: "/admin/dashboard/raffles", label: "Sorteos", moduleKey: "raffles" },
      { href: "/admin/dashboard/votes", label: "Votos por Zona", moduleKey: "votes" },
    ],
  },
  mensajeria: {
    id: "mensajeria",
    label: "Mensajería",
    tabs: [
      { href: "/admin/dashboard/whatsapp", label: "WhatsApp API", moduleKey: "whatsapp" },
      { href: "/admin/dashboard/chatbot", label: "Chatbot", moduleKey: "chatbot" },
    ],
  },
};

export function getVisibleHubTabs(
  hubId: AdminHubId,
  visibility: Required<AdminModuleVisibilityConfig>
): AdminHubTabItem[] {
  return ADMIN_HUBS[hubId].tabs.filter((tab) =>
    tab.moduleKey ? visibility[tab.moduleKey] : true
  );
}

export function getHubForPathname(
  pathname: string,
  visibility: Required<AdminModuleVisibilityConfig>
): { hub: AdminHubConfig; tabs: AdminHubTabItem[] } | null {
  for (const hubId of Object.keys(ADMIN_HUBS) as AdminHubId[]) {
    const hub = ADMIN_HUBS[hubId];
    if (hub.tabs.some((tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`))) {
      const visibleTabs = getVisibleHubTabs(hubId, visibility);
      return { hub, tabs: visibleTabs };
    }
  }
  return null;
}

// --- Trip Financial Profitability Helper (for Trip Hub) ---

export interface TripFinancialSnapshot {
  currency: "ARS" | "USD";
  expectedRevenue: number;
  collectedRevenue: number;
  pendingRevenue: number;
  transportCosts: number;
  hotelCost: number;
  extrasCosts: number;
  totalCosts: number;
  estimatedNetProfit: number;
  collectedMargin: number;
}

export function calculateTripFinancialSnapshot(
  tour: Tour,
  reservations: Reservation[]
): TripFinancialSnapshot {
  const currency: "ARS" | "USD" = tour.currency === "USD" ? "USD" : "ARS";
  let expectedRevenue = 0;
  let collectedRevenue = 0;
  let pendingRevenue = 0;

  for (const res of reservations) {
    if (res.tripId !== tour.id) continue;
    const { paid, balance } = computeReservationPaidAndBalance(res);
    expectedRevenue += Number(res.finalPrice || 0);
    collectedRevenue += paid;
    pendingRevenue += balance;
  }

  const transportCosts = (tour.costs?.transport || [])
    .filter((t) => (t.currency || "ARS") === currency)
    .reduce((sum, t) => sum + Number(t.amount || 0), 0);

  const hotelCost =
    tour.costs?.hotel && (tour.costs.hotel.currency || "ARS") === currency
      ? Number(tour.costs.hotel.amount || 0)
      : 0;

  const extrasCosts = (tour.costs?.extras || [])
    .filter((e) => (e.currency || "ARS") === currency)
    .reduce((sum, e) => sum + Number(e.amount || 0), 0);

  const totalCosts = transportCosts + hotelCost + extrasCosts;

  return {
    currency,
    expectedRevenue,
    collectedRevenue,
    pendingRevenue,
    transportCosts,
    hotelCost,
    extrasCosts,
    totalCosts,
    estimatedNetProfit: expectedRevenue - totalCosts,
    collectedMargin: collectedRevenue - totalCosts,
  };
}
