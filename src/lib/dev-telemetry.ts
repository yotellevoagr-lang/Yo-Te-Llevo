export type FirestoreOpKind =
  | "network_read"
  | "cache_hit_ram"
  | "cache_hit_ls"
  | "cache_hit_vault"
  | "aggregate_read"
  | "write"
  | "delete"
  | "listener_attach"
  | "listener_push"
  | "listener_detach"
  | "error";

export interface FirestoreTelemetryEvent {
  id: string;
  ts: number;
  kind: FirestoreOpKind;
  collection: string;
  docId?: string;
  source: string;
  route: string;
  docCount: number;
  billedReads: number;
  billedWrites: number;
  durationMs: number;
  forceRefresh?: boolean;
  callerHint?: string;
  errorMessage?: string;
}

export type RuntimeIssueSeverity = "error" | "warning" | "network" | "slow";

export type RuntimeIssueCategory =
  | "js_exception"
  | "promise_rejection"
  | "console_error"
  | "console_warn"
  | "http_error"
  | "firestore_error"
  | "slow_op"
  | "pwa_sw";

export interface RuntimeIssueEvent {
  id: string;
  ts: number;
  severity: RuntimeIssueSeverity;
  category: RuntimeIssueCategory;
  message: string;
  source?: string;
  stack?: string;
  route: string;
  statusCode?: number;
  durationMs?: number;
}

export interface ActiveListenerInfo {
  id: string;
  collection: string;
  source: string;
  route: string;
  attachedAt: number;
  pushCount: number;
  totalDocsPushed: number;
  lastPushAt: number | null;
}

export interface CollectionReadBreakdown {
  collection: string;
  billedReads: number;
  billedWrites: number;
  networkCalls: number;
  cacheHits: number;
  savedReadsEstimate: number;
  forceRefreshCalls: number;
  avgDurationMs: number;
  errors: number;
  lastTs: number;
}

export interface RouteReadBreakdown {
  route: string;
  billedReads: number;
  billedWrites: number;
  networkCalls: number;
  cacheHits: number;
  issues: number;
}

export interface SourceReadBreakdown {
  source: string;
  collection: string;
  billedReads: number;
  networkCalls: number;
  cacheHits: number;
  forceRefreshCalls: number;
  avgDurationMs: number;
}

export interface DiagnosticFinding {
  id: string;
  severity: "critical" | "warning" | "info";
  title: string;
  detail: string;
  recommendation: string;
}

export interface TelemetrySummary {
  sparkDailyReadLimit: number;
  sparkDailyWriteLimit: number;
  billedReadsToday: number;
  billedReadsSession: number;
  billedReadsLastHour: number;
  readsPerMinuteRecent: number;
  projectedDailyReads: number;
  quotaReadPercent: number;
  billedWritesToday: number;
  billedWritesSession: number;
  cacheHitsTotal: number;
  networkReadsTotal: number;
  cacheHitRatioPercent: number;
  estimatedReadsSavedByCache: number;
  totalErrors: number;
  totalWarnings: number;
  totalNetworkErrors: number;
  totalSlowOps: number;
  byCollection: CollectionReadBreakdown[];
  byRoute: RouteReadBreakdown[];
  bySource: SourceReadBreakdown[];
  findings: DiagnosticFinding[];
}

export const SPARK_DAILY_READ_LIMIT = 50_000;
export const SPARK_DAILY_WRITE_LIMIT = 20_000;
export const MAX_FIRESTORE_EVENTS = 600;
export const MAX_RUNTIME_ISSUES = 300;
export const SLOW_OP_THRESHOLD_MS = 1500;

const STORAGE_KEY = "ytl_dev_telemetry_v1";
const SESSION_START_TS = Date.now();

let firestoreEvents: FirestoreTelemetryEvent[] = [];
let runtimeIssues: RuntimeIssueEvent[] = [];
const activeListeners = new Map<string, ActiveListenerInfo>();
const subscribers = new Set<() => void>();
let hydrated = false;
let persistTimer: ReturnType<typeof setTimeout> | null = null;
let eventSeq = 0;

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function getCurrentRoute(): string {
  if (!isBrowser()) return "/server";
  try {
    return window.location.pathname || "/";
  } catch {
    return "/";
  }
}

/**
 * Extracts a concise caller hint (function/component file) from an Error stack
 * while ignoring internal telemetry and firestore-services wrapper frames.
 */
export function extractCallerHint(stack?: string): string | undefined {
  if (!stack) return undefined;
  const lines = stack.split("\n").slice(1);
  for (const raw of lines) {
    const line = raw.trim();
    if (
      !line ||
      line.includes("dev-telemetry") ||
      line.includes("extractCallerHint") ||
      line.includes("recordFirestoreOp") ||
      line.includes("startCollectionNetworkFetch") ||
      line.includes("startDocNetworkFetch") ||
      line.includes("node_modules") ||
      line.includes("webpack-internal") && line.includes("firestore-services")
    ) {
      continue;
    }
    // Extract concise function or file hint
    const match = line.match(/at\s+([^\s(]+)\s*\(?([^)]*)\)?/);
    if (match) {
      const fnName = match[1];
      const loc = match[2] || "";
      const filePart = loc.split("/").pop()?.replace(/\?.*$/, "") || "";
      if (filePart && !filePart.includes("firestore-services")) {
        return fnName && fnName !== "Object.eval" && fnName !== "eval"
          ? `${fnName} (${filePart})`
          : filePart;
      }
      if (fnName && !fnName.includes("firestore")) {
        return fnName;
      }
    }
  }
  return undefined;
}

export function calculateBilledReads(kind: FirestoreOpKind, docCount: number): number {
  const safeCount = Math.max(0, Math.floor(Number.isFinite(docCount) ? docCount : 0));
  switch (kind) {
    case "network_read":
      // Firestore charges minimum 1 read even when a query or getDoc returns 0 docs
      return Math.max(1, safeCount);
    case "aggregate_read":
      return Math.max(1, safeCount);
    case "listener_push":
      return safeCount;
    default:
      return 0;
  }
}

export function calculateBilledWrites(kind: FirestoreOpKind): number {
  return kind === "write" || kind === "delete" ? 1 : 0;
}

function hydrateIfNeeded(): void {
  if (hydrated || !isBrowser()) return;
  hydrated = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed?.firestoreEvents)) {
      firestoreEvents = parsed.firestoreEvents.slice(-MAX_FIRESTORE_EVENTS);
    }
    if (Array.isArray(parsed?.runtimeIssues)) {
      runtimeIssues = parsed.runtimeIssues.slice(-MAX_RUNTIME_ISSUES);
    }
  } catch {
    // Ignore malformed telemetry storage
  }
}

function schedulePersist(): void {
  if (!isBrowser()) return;
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    try {
      const payload = JSON.stringify({
        firestoreEvents: firestoreEvents.slice(-MAX_FIRESTORE_EVENTS),
        runtimeIssues: runtimeIssues.slice(-MAX_RUNTIME_ISSUES),
      });
      // Keep telemetry storage compact (< 180 KB) so it never competes with app cache
      if (payload.length <= 180_000) {
        localStorage.setItem(STORAGE_KEY, payload);
      } else {
        const trimmed = JSON.stringify({
          firestoreEvents: firestoreEvents.slice(-220),
          runtimeIssues: runtimeIssues.slice(-120),
        });
        localStorage.setItem(STORAGE_KEY, trimmed);
      }
    } catch {
      // Ignore quota errors
    }
  }, 1500);
}

function notifySubscribers(): void {
  subscribers.forEach((cb) => {
    try {
      cb();
    } catch {}
  });
}

export function subscribeDevTelemetry(listener: () => void): () => void {
  hydrateIfNeeded();
  subscribers.add(listener);
  return () => {
    subscribers.delete(listener);
  };
}

export function recordFirestoreOp(input: {
  kind: FirestoreOpKind;
  collection: string;
  docId?: string;
  source: string;
  docCount?: number;
  durationMs?: number;
  forceRefresh?: boolean;
  route?: string;
  callerHint?: string;
  errorMessage?: string;
}): FirestoreTelemetryEvent {
  hydrateIfNeeded();
  const docCount = Math.max(0, Math.floor(input.docCount ?? 0));
  const durationMs = Math.max(0, Math.round(input.durationMs ?? 0));
  const route = input.route || getCurrentRoute();

  let callerHint = input.callerHint;
  if (!callerHint && (input.kind === "network_read" || input.kind === "write" || input.kind === "error")) {
    try {
      callerHint = extractCallerHint(new Error().stack);
    } catch {}
  }

  const evt: FirestoreTelemetryEvent = {
    id: `fs_${Date.now()}_${++eventSeq}`,
    ts: Date.now(),
    kind: input.kind,
    collection: input.collection || "unknown",
    docId: input.docId,
    source: input.source || "unknown",
    route,
    docCount,
    billedReads: calculateBilledReads(input.kind, docCount),
    billedWrites: calculateBilledWrites(input.kind),
    durationMs,
    forceRefresh: Boolean(input.forceRefresh),
    callerHint,
    errorMessage: input.errorMessage,
  };

  firestoreEvents = [...firestoreEvents.slice(-(MAX_FIRESTORE_EVENTS - 1)), evt];

  // Auto-flag Firestore errors & slow network reads in the Issues feed
  if (input.kind === "error" && input.errorMessage) {
    recordRuntimeIssue({
      severity: "error",
      category: "firestore_error",
      message: `[Firestore ${input.collection}${input.docId ? "/" + input.docId : ""}] ${input.errorMessage}`,
      source: input.source,
      route,
      durationMs,
    });
  } else if (
    (input.kind === "network_read" || input.kind === "write") &&
    durationMs >= SLOW_OP_THRESHOLD_MS
  ) {
    recordRuntimeIssue({
      severity: "slow",
      category: "slow_op",
      message: `Operación Firestore lenta (${durationMs}ms) en ${input.collection}${input.docId ? "/" + input.docId : ""} (${docCount} docs)`,
      source: input.source,
      route,
      durationMs,
    });
  }

  schedulePersist();
  notifySubscribers();
  return evt;
}

export function recordRuntimeIssue(input: {
  severity: RuntimeIssueSeverity;
  category: RuntimeIssueCategory;
  message: string;
  source?: string;
  stack?: string;
  route?: string;
  statusCode?: number;
  durationMs?: number;
}): RuntimeIssueEvent {
  hydrateIfNeeded();
  const cleanMessage = String(input.message || "Error sin detalle").slice(0, 600);
  const issue: RuntimeIssueEvent = {
    id: `err_${Date.now()}_${++eventSeq}`,
    ts: Date.now(),
    severity: input.severity,
    category: input.category,
    message: cleanMessage,
    source: input.source?.slice(0, 200),
    stack: input.stack?.slice(0, 1200),
    route: input.route || getCurrentRoute(),
    statusCode: input.statusCode,
    durationMs: input.durationMs,
  };

  runtimeIssues = [...runtimeIssues.slice(-(MAX_RUNTIME_ISSUES - 1)), issue];
  schedulePersist();
  notifySubscribers();
  return issue;
}

export function trackActiveListener(
  collection: string,
  source: string
): {
  recordPush: (docCount: number) => void;
  detach: () => void;
} {
  const id = `lst_${Date.now()}_${++eventSeq}`;
  const route = getCurrentRoute();
  const info: ActiveListenerInfo = {
    id,
    collection,
    source,
    route,
    attachedAt: Date.now(),
    pushCount: 0,
    totalDocsPushed: 0,
    lastPushAt: null,
  };
  activeListeners.set(id, info);
  recordFirestoreOp({
    kind: "listener_attach",
    collection,
    source,
    route,
    docCount: 0,
  });

  return {
    recordPush(docCount: number) {
      const current = activeListeners.get(id);
      if (current) {
        current.pushCount += 1;
        current.totalDocsPushed += Math.max(0, docCount);
        current.lastPushAt = Date.now();
      }
      recordFirestoreOp({
        kind: "listener_push",
        collection,
        source,
        route,
        docCount,
      });
    },
    detach() {
      if (activeListeners.has(id)) {
        activeListeners.delete(id);
        recordFirestoreOp({
          kind: "listener_detach",
          collection,
          source,
          route,
          docCount: 0,
        });
      }
    },
  };
}

export function getTelemetrySnapshot(): {
  firestoreEvents: FirestoreTelemetryEvent[];
  runtimeIssues: RuntimeIssueEvent[];
  activeListeners: ActiveListenerInfo[];
  sessionStartedAt: number;
} {
  hydrateIfNeeded();
  return {
    firestoreEvents: [...firestoreEvents],
    runtimeIssues: [...runtimeIssues],
    activeListeners: Array.from(activeListeners.values()),
    sessionStartedAt: SESSION_START_TS,
  };
}

export function clearTelemetryData(scope: "all" | "firestore" | "issues" = "all"): void {
  hydrateIfNeeded();
  if (scope === "all" || scope === "firestore") {
    firestoreEvents = [];
  }
  if (scope === "all" || scope === "issues") {
    runtimeIssues = [];
  }
  if (isBrowser()) {
    try {
      if (scope === "all") {
        localStorage.removeItem(STORAGE_KEY);
      } else {
        schedulePersist();
      }
    } catch {}
  }
  notifySubscribers();
}

/**
 * Pure aggregation & automated diagnostic findings engine (unit-tested).
 */
export function computeTelemetrySummary(
  events: FirestoreTelemetryEvent[],
  issues: RuntimeIssueEvent[],
  listeners: ActiveListenerInfo[] = [],
  nowMs: number = Date.now(),
  sessionStartMs: number = SESSION_START_TS
): TelemetrySummary {
  const startOfToday = new Date(nowMs);
  startOfToday.setHours(0, 0, 0, 0);
  const todayStartMs = startOfToday.getTime();
  const oneHourAgoMs = nowMs - 60 * 60_000;
  const fiveMinAgoMs = nowMs - 5 * 60_000;

  let billedReadsToday = 0;
  let billedReadsSession = 0;
  let billedReadsLastHour = 0;
  let billedReadsLast5Min = 0;
  let billedWritesToday = 0;
  let billedWritesSession = 0;
  let cacheHitsTotal = 0;
  let networkReadsTotal = 0;
  let estimatedReadsSavedByCache = 0;

  const colMap = new Map<
    string,
    {
      billedReads: number;
      billedWrites: number;
      networkCalls: number;
      cacheHits: number;
      savedReadsEstimate: number;
      forceRefreshCalls: number;
      durationSum: number;
      durationCount: number;
      errors: number;
      lastTs: number;
    }
  >();

  const routeMap = new Map<string, RouteReadBreakdown>();
  const sourceMap = new Map<
    string,
    {
      source: string;
      collection: string;
      billedReads: number;
      networkCalls: number;
      cacheHits: number;
      forceRefreshCalls: number;
      durationSum: number;
      durationCount: number;
    }
  >();

  for (const ev of events) {
    const isCacheHit =
      ev.kind === "cache_hit_ram" ||
      ev.kind === "cache_hit_ls" ||
      ev.kind === "cache_hit_vault";
    const isNetworkRead =
      ev.kind === "network_read" ||
      ev.kind === "aggregate_read" ||
      ev.kind === "listener_push";

    if (ev.ts >= todayStartMs) {
      billedReadsToday += ev.billedReads;
      billedWritesToday += ev.billedWrites;
    }
    if (ev.ts >= sessionStartMs) {
      billedReadsSession += ev.billedReads;
      billedWritesSession += ev.billedWrites;
    }
    if (ev.ts >= oneHourAgoMs) {
      billedReadsLastHour += ev.billedReads;
    }
    if (ev.ts >= fiveMinAgoMs) {
      billedReadsLast5Min += ev.billedReads;
    }

    if (isCacheHit) {
      cacheHitsTotal += 1;
      estimatedReadsSavedByCache += Math.max(1, ev.docCount);
    }
    if (isNetworkRead) {
      networkReadsTotal += 1;
    }

    // Collection aggregation
    const colEntry = colMap.get(ev.collection) ?? {
      billedReads: 0,
      billedWrites: 0,
      networkCalls: 0,
      cacheHits: 0,
      savedReadsEstimate: 0,
      forceRefreshCalls: 0,
      durationSum: 0,
      durationCount: 0,
      errors: 0,
      lastTs: 0,
    };
    colEntry.billedReads += ev.billedReads;
    colEntry.billedWrites += ev.billedWrites;
    if (isNetworkRead) {
      colEntry.networkCalls += 1;
      colEntry.durationSum += ev.durationMs;
      colEntry.durationCount += 1;
    }
    if (isCacheHit) {
      colEntry.cacheHits += 1;
      colEntry.savedReadsEstimate += Math.max(1, ev.docCount);
    }
    if (ev.forceRefresh) colEntry.forceRefreshCalls += 1;
    if (ev.kind === "error") colEntry.errors += 1;
    if (ev.ts > colEntry.lastTs) colEntry.lastTs = ev.ts;
    colMap.set(ev.collection, colEntry);

    // Route aggregation
    const rKey = ev.route || "/";
    const routeEntry = routeMap.get(rKey) ?? {
      route: rKey,
      billedReads: 0,
      billedWrites: 0,
      networkCalls: 0,
      cacheHits: 0,
      issues: 0,
    };
    routeEntry.billedReads += ev.billedReads;
    routeEntry.billedWrites += ev.billedWrites;
    if (isNetworkRead) routeEntry.networkCalls += 1;
    if (isCacheHit) routeEntry.cacheHits += 1;
    routeMap.set(rKey, routeEntry);

    // Source aggregation
    const sKey = `${ev.source}::${ev.collection}`;
    const srcEntry = sourceMap.get(sKey) ?? {
      source: ev.source,
      collection: ev.collection,
      billedReads: 0,
      networkCalls: 0,
      cacheHits: 0,
      forceRefreshCalls: 0,
      durationSum: 0,
      durationCount: 0,
    };
    srcEntry.billedReads += ev.billedReads;
    if (isNetworkRead) {
      srcEntry.networkCalls += 1;
      srcEntry.durationSum += ev.durationMs;
      srcEntry.durationCount += 1;
    }
    if (isCacheHit) srcEntry.cacheHits += 1;
    if (ev.forceRefresh) srcEntry.forceRefreshCalls += 1;
    sourceMap.set(sKey, srcEntry);
  }

  let totalErrors = 0;
  let totalWarnings = 0;
  let totalNetworkErrors = 0;
  let totalSlowOps = 0;

  for (const iss of issues) {
    if (iss.severity === "error") totalErrors += 1;
    else if (iss.severity === "warning") totalWarnings += 1;
    else if (iss.severity === "network") totalNetworkErrors += 1;
    else if (iss.severity === "slow") totalSlowOps += 1;

    const rKey = iss.route || "/";
    const routeEntry = routeMap.get(rKey) ?? {
      route: rKey,
      billedReads: 0,
      billedWrites: 0,
      networkCalls: 0,
      cacheHits: 0,
      issues: 0,
    };
    routeEntry.issues += 1;
    routeMap.set(rKey, routeEntry);
  }

  const byCollection: CollectionReadBreakdown[] = Array.from(colMap.entries())
    .map(([collection, c]) => ({
      collection,
      billedReads: c.billedReads,
      billedWrites: c.billedWrites,
      networkCalls: c.networkCalls,
      cacheHits: c.cacheHits,
      savedReadsEstimate: c.savedReadsEstimate,
      forceRefreshCalls: c.forceRefreshCalls,
      avgDurationMs: c.durationCount > 0 ? Math.round(c.durationSum / c.durationCount) : 0,
      errors: c.errors,
      lastTs: c.lastTs,
    }))
    .sort((a, b) => b.billedReads - a.billedReads || b.networkCalls - a.networkCalls);

  const byRoute: RouteReadBreakdown[] = Array.from(routeMap.values()).sort(
    (a, b) => b.billedReads - a.billedReads || b.issues - a.issues
  );

  const bySource: SourceReadBreakdown[] = Array.from(sourceMap.values())
    .map((s) => ({
      source: s.source,
      collection: s.collection,
      billedReads: s.billedReads,
      networkCalls: s.networkCalls,
      cacheHits: s.cacheHits,
      forceRefreshCalls: s.forceRefreshCalls,
      avgDurationMs: s.durationCount > 0 ? Math.round(s.durationSum / s.durationCount) : 0,
    }))
    .sort((a, b) => b.billedReads - a.billedReads || b.networkCalls - a.networkCalls);

  const totalReadOps = cacheHitsTotal + networkReadsTotal;
  const cacheHitRatioPercent =
    totalReadOps > 0 ? Math.round((cacheHitsTotal / totalReadOps) * 100) : 100;

  const readsPerMinuteRecent = Math.round((billedReadsLast5Min / 5) * 10) / 10;
  const elapsedHoursToday = Math.max(0.25, (nowMs - todayStartMs) / (60 * 60_000));
  const projectedDailyReads = Math.round((billedReadsToday / elapsedHoursToday) * 24);
  const quotaReadPercent =
    Math.round((billedReadsToday / SPARK_DAILY_READ_LIMIT) * 1000) / 10;

  // Automated diagnostic findings
  const findings: DiagnosticFinding[] = [];

  if (projectedDailyReads > SPARK_DAILY_READ_LIMIT * 0.75) {
    findings.push({
      id: "quota_projection_high",
      severity: projectedDailyReads > SPARK_DAILY_READ_LIMIT ? "critical" : "warning",
      title: "Proyección diaria cerca o por encima del límite Spark",
      detail: `Al ritmo actual se proyectan ${projectedDailyReads.toLocaleString("es-AR")} lecturas/día (límite gratuito: 50.000).`,
      recommendation:
        "Revisá la colección y ruta top en la pestaña de Lecturas para detectar forceRefresh o loops de carga.",
    });
  }

  const hotForceRefresh = byCollection.filter((c) => c.forceRefreshCalls >= 3);
  if (hotForceRefresh.length > 0) {
    findings.push({
      id: "force_refresh_hotspot",
      severity: "warning",
      title: `Se detectaron ${hotForceRefresh.length} colección(es) con forceRefresh repetido`,
      detail: hotForceRefresh
        .map((c) => `${c.collection} (${c.forceRefreshCalls}x)`)
        .join(", "),
      recommendation:
        "Usá forceRefresh solo en acciones manuales de usuario; la caché de 10 min evita lecturas repetidas.",
    });
  }

  if (listeners.length >= 3) {
    findings.push({
      id: "many_active_listeners",
      severity: "warning",
      title: `${listeners.length} listeners onSnapshot activos simultáneamente`,
      detail: listeners.map((l) => `${l.collection} (${l.route})`).join(", "),
      recommendation:
        "Verificá que todos los listeners se desconecten al salir de sus pantallas.",
    });
  }

  const permissionErrors = issues.filter(
    (i) =>
      i.category === "firestore_error" &&
      i.message.toLowerCase().includes("permission-denied")
  );
  if (permissionErrors.length > 0) {
    findings.push({
      id: "permission_denied_detected",
      severity: "critical",
      title: `${permissionErrors.length} error(es) de permisos (permission-denied) en Firestore`,
      detail: permissionErrors[permissionErrors.length - 1].message,
      recommendation:
        "Revisá firestore.rules o si una pantalla consulta colecciones restringidas antes de autenticar.",
    });
  }

  if (totalNetworkErrors > 0) {
    findings.push({
      id: "http_errors_detected",
      severity: "warning",
      title: `${totalNetworkErrors} petición(es) HTTP fallida(s) (4xx/5xx)`,
      detail:
        issues.find((i) => i.severity === "network")?.message ||
        "Revisá la pestaña Problemas.",
      recommendation:
        "Inspeccioná la URL y código de estado en el registro de Problemas.",
    });
  }

  if (totalSlowOps >= 3) {
    findings.push({
      id: "slow_ops_detected",
      severity: "info",
      title: `${totalSlowOps} operaciones lentas (> ${SLOW_OP_THRESHOLD_MS}ms)`,
      detail: "Consultas o respuestas de red que superaron el umbral de latencia.",
      recommendation:
        "Verificá el tamaño de los documentos (imágenes/base64 incrustados) o latencia de red.",
    });
  }

  if (findings.length === 0) {
    findings.push({
      id: "all_healthy",
      severity: "info",
      title: "Sistema operando en parámetros óptimos",
      detail: `Eficiencia de caché ${cacheHitRatioPercent}% · ${billedReadsToday} lecturas hoy · ${totalErrors} errores.`,
      recommendation: "No se detectan anomalías activas en esta sesión.",
    });
  }

  return {
    sparkDailyReadLimit: SPARK_DAILY_READ_LIMIT,
    sparkDailyWriteLimit: SPARK_DAILY_WRITE_LIMIT,
    billedReadsToday,
    billedReadsSession,
    billedReadsLastHour,
    readsPerMinuteRecent,
    projectedDailyReads,
    quotaReadPercent,
    billedWritesToday,
    billedWritesSession,
    cacheHitsTotal,
    networkReadsTotal,
    cacheHitRatioPercent,
    estimatedReadsSavedByCache,
    totalErrors,
    totalWarnings,
    totalNetworkErrors,
    totalSlowOps,
    byCollection,
    byRoute,
    bySource,
    findings,
  };
}
