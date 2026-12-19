export type StaffDashboardScope = "admin" | "employee";

export const ADMIN_DASHBOARD_ROUTES = [
  "/admin/dashboard",
  "/admin/dashboard/trips",
  "/admin/dashboard/reservations",
  "/admin/dashboard/passengers",
  "/admin/dashboard/tickets",
  "/admin/dashboard/receipts",
  "/admin/dashboard/sellers",
  "/admin/dashboard/employees",
  "/admin/dashboard/flyers",
  "/admin/dashboard/calendar",
  "/admin/dashboard/reports",
  "/admin/dashboard/billing",
  "/admin/dashboard/raffles",
  "/admin/dashboard/benefits",
  "/admin/dashboard/community",
  "/admin/dashboard/votes",
  "/admin/dashboard/weather",
  "/admin/dashboard/whatsapp",
  "/admin/dashboard/chatbot",
  "/admin/dashboard/analytics",
  "/admin/dashboard/settings",
] as const;

export const EMPLOYEE_DASHBOARD_ROUTES = [
  "/employee/dashboard",
  "/employee/dashboard/trips",
  "/employee/dashboard/reservations",
  "/employee/dashboard/passengers",
  "/employee/dashboard/flyers",
  "/employee/dashboard/community",
  "/employee/dashboard/benefits",
  "/employee/dashboard/raffles",
  "/employee/dashboard/tickets",
  "/employee/dashboard/receipts",
  "/employee/dashboard/settings",
] as const;

const ADMIN_ROUTE_SET = new Set<string>(ADMIN_DASHBOARD_ROUTES);
const EMPLOYEE_ROUTE_SET = new Set<string>(EMPLOYEE_DASHBOARD_ROUTES);

export function normalizeDashboardPath(rawHref: string): string | null {
  if (!rawHref) return null;
  try {
    const trimmed = rawHref.trim();
    if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("mailto:") || trimmed.startsWith("tel:")) {
      return null;
    }
    const url = new URL(trimmed, "https://yotellevo.local");
    let pathname = url.pathname;
    if (pathname.length > 1 && pathname.endsWith("/")) {
      pathname = pathname.slice(0, -1);
    }
    return pathname;
  } catch {
    return null;
  }
}

export function isSupportedOfflineStaffRoute(
  scope: StaffDashboardScope,
  rawHref: string
): string | null {
  const pathname = normalizeDashboardPath(rawHref);
  if (!pathname) return null;
  if (scope === "admin" && ADMIN_ROUTE_SET.has(pathname)) {
    return pathname;
  }
  if (scope === "employee" && EMPLOYEE_ROUTE_SET.has(pathname)) {
    return pathname;
  }
  return null;
}

export const ONLINE_ONLY_STAFF_ROUTES: Record<string, { title: string; reason: string }> = {
  "/admin/dashboard/billing": {
    title: "Facturación ARCA / AFIP",
    reason: "La emisión y validación de comprobantes fiscales requiere conexión directa con ARCA/AFIP.",
  },
  "/admin/dashboard/whatsapp": {
    title: "WhatsApp y Mensajería",
    reason: "El envío de mensajes y estados de WhatsApp requiere conexión a internet.",
  },
  "/admin/dashboard/weather": {
    title: "Clima en Destinos",
    reason: "El pronóstico meteorológico se consulta en tiempo real desde servicios externos.",
  },
  "/admin/dashboard/analytics": {
    title: "Analítica Web en Vivo",
    reason: "Las métricas de visitas en tiempo real requieren conexión con Firestore.",
  },
  "/admin/dashboard/chatbot": {
    title: "Asistente IA / Chatbot",
    reason: "La configuración y pruebas del asistente con IA requieren conexión.",
  },
  "/admin/dashboard/raffles": {
    title: "Sorteos y Tómbola en Vivo",
    reason: "La transmisión y validación de tickets de sorteos requiere conexión activa.",
  },
  "/admin/dashboard/community": {
    title: "Comunidad",
    reason: "Las publicaciones y comentarios en vivo requieren conexión.",
  },
  "/admin/dashboard/benefits": {
    title: "Beneficios y Canjes",
    reason: "La validación de canjes de beneficios requiere conexión.",
  },
  "/admin/dashboard/votes": {
    title: "Votos por Zona",
    reason: "El mapa de votos en tiempo real requiere conexión.",
  },
  "/employee/dashboard/raffles": {
    title: "Sorteos y Tómbola",
    reason: "La gestión de sorteos requiere conexión activa.",
  },
  "/employee/dashboard/community": {
    title: "Comunidad",
    reason: "Las publicaciones y comentarios en vivo requieren conexión.",
  },
  "/employee/dashboard/benefits": {
    title: "Beneficios",
    reason: "La validación de beneficios requiere conexión.",
  },
};

export function getOnlineOnlyRouteNotice(
  pathname: string
): { title: string; reason: string } | null {
  return ONLINE_ONLY_STAFF_ROUTES[pathname] ?? null;
}

export function getStaffRoutesForScope(scope: StaffDashboardScope): readonly string[] {
  return scope === "admin" ? ADMIN_DASHBOARD_ROUTES : EMPLOYEE_DASHBOARD_ROUTES;
}

export function shouldInterceptOfflineDashboardLink(input: {
  scope: StaffDashboardScope;
  isOnline: boolean;
  href: string | null;
  target?: string | null;
  isModifiedClick?: boolean;
  sameOrigin?: boolean;
}): string | null {
  if (input.isOnline) return null;
  if (input.isModifiedClick) return null;
  if (input.target && input.target !== "_self") return null;
  if (input.sameOrigin === false) return null;
  if (!input.href) return null;

  return isSupportedOfflineStaffRoute(input.scope, input.href);
}

/**
 * Decides whether OfflineDashboardViewport should render Next.js's originally mounted `{children}`
 * or mount the preloaded client component for `offlinePath`.
 *
 * CRITICAL: In Next.js 15/16, `window.history.pushState` synchronously updates `usePathname()`
 * WITHOUT mounting a new page into `{children}`. Comparing `offlinePath` against `usePathname()`
 * causes every offline click to falsely match and get stuck on the old `{children}`.
 * Always compare against `mountedChildrenRoute` (the route Next.js actually rendered online).
 */
export function resolveOfflineViewportTarget(input: {
  offlinePath: string | null;
  mountedChildrenRoute: string;
}): { mode: "children" } | { mode: "offline_component"; route: string } {
  if (!input.offlinePath) {
    return { mode: "children" };
  }
  const normalizedOffline = normalizeDashboardPath(input.offlinePath);
  const normalizedMounted = normalizeDashboardPath(input.mountedChildrenRoute);
  if (!normalizedOffline || normalizedOffline === normalizedMounted) {
    return { mode: "children" };
  }
  return { mode: "offline_component", route: normalizedOffline };
}

