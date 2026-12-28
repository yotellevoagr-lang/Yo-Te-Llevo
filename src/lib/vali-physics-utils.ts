export interface Vec2 {
  x: number;
  y: number;
}

export interface ValiKinematicState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  wheelAngle: number;
  leanDeg: number;
  squashX: number;
  squashY: number;
  lookX: number;
  lookY: number;
  isMoving: boolean;
  facingDir: 1 | -1;
}

export interface ValiStepInput {
  state: ValiKinematicState;
  target: Vec2;
  lookTarget: Vec2;
  bounds: { width: number; height: number; marginX?: number; marginTop?: number; marginBottom?: number };
  dtSec: number;
  /** If true, Vali stays parked in place while her 2.5D face & eyes still smoothly track lookTarget */
  parked?: boolean;
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

export function lerp(current: number, target: number, factor: number): number {
  return current + (target - current) * clamp(factor, 0, 1);
}

/**
 * Computes a respectful companion follow position near the user's cursor so Vali
 * rolls alongside the pointer without ever blocking the element being clicked.
 */
export function computeRespectfulFollowTarget(input: {
  pointer: Vec2;
  current: Vec2;
  viewport: { width: number; height: number };
  safeOffset?: number;
}): Vec2 {
  const { pointer, current, viewport, safeOffset = 112 } = input;
  const marginX = 56;
  const marginTop = 98;
  const marginBottom = 78;

  // If pointer is already very close to Vali (user is moving in to click/pet Vali), hold position gently!
  const distToPointer = Math.hypot(pointer.x - current.x, pointer.y - current.y);
  if (distToPointer < safeOffset * 0.88) {
    return {
      x: clamp(current.x, marginX, Math.max(marginX, viewport.width - marginX)),
      y: clamp(current.y, marginTop, Math.max(marginTop, viewport.height - marginBottom)),
    };
  }

  // Prefer sitting slightly down-left of the cursor, flipping horizontally/vertically near edges
  const preferLeft = pointer.x > viewport.width * 0.24;
  const offsetX = preferLeft ? -safeOffset : safeOffset;
  const preferBelow = pointer.y < viewport.height * 0.72;
  const offsetY = preferBelow ? safeOffset * 0.62 : -safeOffset * 0.62;

  return {
    x: clamp(pointer.x + offsetX, marginX, Math.max(marginX, viewport.width - marginX)),
    y: clamp(pointer.y + offsetY, marginTop, Math.max(marginTop, viewport.height - marginBottom)),
  };
}

/**
 * Computes scenic edge waypoints when Vali patrols sections autonomously (mobile or idle patrol).
 */
export function getSectionWaypoint(
  section: string,
  viewport: { width: number; height: number }
): Vec2 {
  const w = Math.max(320, viewport.width);
  const h = Math.max(480, viewport.height);
  const isCompact = w < 640;

  if (isCompact) {
    return { x: 52, y: h - 68 };
  }

  switch (section) {
    case 'hero':
      return { x: 76, y: h - 84 };
    case 'categories':
      return { x: 88, y: clamp(h * 0.68, 180, h - 110) };
    case 'featured':
      return { x: clamp(w * 0.14, 96, 220), y: h - 92 };
    case 'mood':
      return { x: 80, y: clamp(h * 0.56, 170, h - 130) };
    case 'about':
      return { x: 108, y: h - 88 };
    default:
      return { x: 76, y: h - 84 };
  }
}

/**
 * Advances Vali's spring-damped rolling physics, spoke wheel rotation,
 * velocity lean, squash-and-stretch, and 2.5D Yeti-style face/eye look vector.
 */
export function stepValiKinematics(input: ValiStepInput): ValiKinematicState {
  const { state, target, lookTarget, bounds, parked = false } = input;
  const dt = clamp(input.dtSec, 0.004, 0.05);

  const marginX = bounds.marginX ?? 48;
  const marginTop = bounds.marginTop ?? 92;
  const marginBottom = bounds.marginBottom ?? 68;

  let nextX = state.x;
  let nextY = state.y;
  let vx = state.vx;
  let vy = state.vy;

  if (!parked) {
    const clampedTargetX = clamp(target.x, marginX, Math.max(marginX, bounds.width - marginX));
    const clampedTargetY = clamp(target.y, marginTop, Math.max(marginTop, bounds.height - marginBottom));

    const dx = clampedTargetX - state.x;
    const dy = clampedTargetY - state.y;

    // Smooth critically-damped spring feel (snappy start, cushioned arrival)
    const stiffness = 14.5;
    const damping = 7.4;

    const ax = dx * stiffness - vx * damping;
    const ay = dy * stiffness - vy * damping;

    vx = clamp(vx + ax * dt, -680, 680);
    vy = clamp(vy + ay * dt, -520, 520);

    // Dead-zone settle to avoid sub-pixel jitter
    if (Math.hypot(dx, dy) < 1.2 && Math.hypot(vx, vy) < 8) {
      vx = 0;
      vy = 0;
      nextX = clampedTargetX;
      nextY = clampedTargetY;
    } else {
      nextX = clamp(state.x + vx * dt, marginX, Math.max(marginX, bounds.width - marginX));
      nextY = clamp(state.y + vy * dt, marginTop, Math.max(marginTop, bounds.height - marginBottom));
    }
  } else {
    vx = 0;
    vy = 0;
  }

  const speed = Math.hypot(vx, vy);
  const isMoving = speed > 16;

  // True rolling wheel physics: angle rotates strictly proportional to horizontal & path displacement
  const wheelRadiusPx = 9;
  const signedTravel = vx !== 0 ? vx * dt : (vy * dt) * 0.45;
  const wheelDeltaDeg = (signedTravel / wheelRadiusPx) * (180 / Math.PI);
  const wheelAngle = (state.wheelAngle + wheelDeltaDeg) % 360;

  // Dynamic tilt leans smoothly into horizontal motion
  const targetLean = isMoving ? clamp(vx * 0.032, -14, 14) : 0;
  const leanDeg = lerp(state.leanDeg, targetLean, Math.min(1, dt * 12));

  // Subtle Pixar squash-and-stretch proportional to speed
  const stretchFactor = clamp(speed / 950, 0, 0.09);
  const targetSquashX = 1 + stretchFactor;
  const targetSquashY = 1 - stretchFactor * 0.85;
  const squashX = lerp(state.squashX, targetSquashX, Math.min(1, dt * 10));
  const squashY = lerp(state.squashY, targetSquashY, Math.min(1, dt * 10));

  // 2.5D Yeti-style normalized look vector (-1..1) from Vali's center to cursor/focus
  const lookDx = lookTarget.x - nextX;
  const lookDy = lookTarget.y - nextY;
  const rawLookX = clamp(lookDx / 220, -1, 1);
  const rawLookY = clamp(lookDy / 220, -1, 1);

  const lookX = lerp(state.lookX, rawLookX, Math.min(1, dt * 14));
  const lookY = lerp(state.lookY, rawLookY, Math.min(1, dt * 14));

  const facingDir: 1 | -1 =
    Math.abs(vx) > 22 ? (vx >= 0 ? 1 : -1) : lookX >= -0.05 ? 1 : -1;

  return {
    x: nextX,
    y: nextY,
    vx,
    vy,
    wheelAngle,
    leanDeg,
    squashX,
    squashY,
    lookX,
    lookY,
    isMoving,
    facingDir,
  };
}

/**
 * Converts text-input character count into a normalized 2.5D Yeti head/eye look vector
 * so Vali literally reads left-to-right across the form field as you type!
 */
export function computeTypingLookVector(inputLength: number, maxChars = 26): Vec2 {
  const ratio = clamp(inputLength / Math.max(1, maxChars), 0, 1);
  return {
    x: -0.82 + ratio * 1.64,
    y: 0.52,
  };
}

const PETTING_QUIPS = [
  '¡Jaja, me hacés cosquillas en las rueditas!',
  '¡Ey! ¡Cuidado que se abre el cierre y salen los recuerdos!',
  '¡Boop! ¿A dónde nos escapamos hoy?',
  '¡Uy, qué buena onda! Ya estoy lista para subir al micro.',
  '¡Rueditas cargadas al 100%! Tocame si querés chatear.',
  '¡Che, qué lindo mimo! Si me pedís "bailá" te tiro un pasito.',
  '¡Epa! Me tenés lista para Bariloche, Cataratas o Brasil.',
  '¡Jaja! Decime "ponete el traje gaucho" y te cebo un mate.',
  '¡Ayyyy! Así dan ganas de armar la valija todos los días.',
  '¡Chocá esos cinco! Hoy es un gran día para planear un viaje.',
];

export function getValiPetQuip(petCount: number): string {
  return PETTING_QUIPS[Math.abs(petCount) % PETTING_QUIPS.length];
}

/**
 * Computes smooth vertical glide offset and proportional wheel rotation angle
 * for Vali's sticky side stage as the user scrolls down Login / Register forms.
 */
export function computeAuthScrollStageOffset(input: {
  scrollY: number;
  maxScroll: number;
  maxOffsetPx?: number;
}): { progress: number; translateY: number; wheelAngle: number } {
  const maxOffset = input.maxOffsetPx ?? 48;
  if (input.maxScroll < 24) {
    return { progress: 0, translateY: 0, wheelAngle: 0 };
  }
  const progress = clamp(input.scrollY / input.maxScroll, 0, 1);
  // Glides smoothly downward (0 -> +maxOffset) as the user scrolls down the form
  const translateY = progress * maxOffset;
  // True rolling wheel spin proportional to page scroll distance
  const wheelAngle = (input.scrollY * 0.55) % 360;
  return { progress, translateY, wheelAngle };
}

/**
 * Computes live completion count and percentage across the 6 required registration fields.
 */
export function computeRegisterFormProgress(fields: {
  username: string;
  firstName: string;
  lastName: string;
  dni: string;
  email: string;
  passwordValid: boolean;
}): { completed: number; total: number; percent: number } {
  const checks = [
    fields.username.trim().length >= 3,
    fields.firstName.trim().length >= 2,
    fields.lastName.trim().length >= 2,
    fields.dni.replace(/\D/g, "").length >= 6,
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(fields.email.trim()),
    fields.passwordValid,
  ];
  const completed = checks.filter(Boolean).length;
  const total = checks.length;
  return {
    completed,
    total,
    percent: Math.round((completed / total) * 100),
  };
}

export type ValiOutfitKind =
  | "default"
  | "beach"
  | "mountain"
  | "party"
  | "admin"
  | "employee"
  | "community"
  | "vote";

/**
 * Resolves Vali's contextual outfit & accessories based on current route, query params,
 * active page section, and staff/client panel context.
 */
export function resolveValiOutfit(input: {
  pathname?: string | null;
  search?: string | null;
  activeSection?: string | null;
  panelContext?: "client" | "admin" | "employee";
}): ValiOutfitKind {
  if (input.panelContext === "admin") return "admin";
  if (input.panelContext === "employee") return "employee";

  const path = (input.pathname || "/").toLowerCase();
  const query = (input.search || "").toLowerCase();
  const section = (input.activeSection || "").toLowerCase();

  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/employee")) return "employee";
  if (path.startsWith("/raffles")) return "party";
  if (path.startsWith("/community")) return "community";
  if (path.startsWith("/vote-zone")) return "vote";

  if (
    query.includes("internacional") ||
    query.includes("playa") ||
    query.includes("brasil") ||
    query.includes("caribe")
  ) {
    return "beach";
  }

  if (
    query.includes("nacional") ||
    query.includes("montana") ||
    query.includes("miniturismo") ||
    query.includes("bariloche")
  ) {
    return "mountain";
  }

  if (section === "mood") return "beach";
  if (section === "categories") return "mountain";

  return "default";
}

export interface PointerAngleSample {
  angleRad: number;
  timeMs: number;
}

/**
 * Detects rapid circular mouse movement around Vali (easter egg -> dizzy state).
 * Triggers when cumulative unwrapped angular sweep reaches >= 1.85 full turns within windowMs.
 */
export function detectCircularMouseSpin(
  samples: PointerAngleSample[],
  nowMs: number,
  windowMs = 1800,
  requiredTurns = 1.85
): boolean {
  const recent = samples.filter((s) => nowMs - s.timeMs <= windowMs);
  if (recent.length < 8) return false;

  let totalAngle = 0;
  for (let i = 1; i < recent.length; i++) {
    let delta = recent[i].angleRad - recent[i - 1].angleRad;
    // Unwrap [-PI, PI]
    while (delta > Math.PI) delta -= Math.PI * 2;
    while (delta < -Math.PI) delta += Math.PI * 2;
    totalAngle += delta;
  }

  return Math.abs(totalAngle) >= requiredTurns * Math.PI * 2;
}

/**
 * Determines whether Vali should auto-tuck into a sleek edge pocket tab on mobile
 * so she never covers buttons, text, or active form inputs.
 */
export function shouldAutoDockValiMobile(input: {
  viewportWidth: number;
  scrollSpeedPxPerSec: number;
  isInputFocused: boolean;
  isChatOpen: boolean;
}): boolean {
  if (input.isChatOpen) return false;
  if (input.viewportWidth >= 768) return false;
  if (input.isInputFocused) return true;
  return Math.abs(input.scrollSpeedPxPerSec) >= 240;
}

const DIZZY_QUIPS = [
  "¡Ay, paré un segundo que me mareé las rueditas!",
  "¡Jaja, basta de dar vueltas que se me mezcla el equipaje!",
  "¡Whoa! Parezco valija en cinta de aeropuerto turbo.",
  "¡Epaaa! Me quedé mirando estrellitas como en Bariloche de noche.",
  "¡Parááá que todavía no salimos a la ruta y ya me mareé!",
];

const WAKE_UP_QUIPS = [
  "¡Mmm! ¿Ya salimos? ¡Me había pegado una siestita viajera!",
  "¡Uy, acá estoy! Rueditas despiertas y listas para ayudarte.",
  "¡Bostezo cortito! ¿Vemos destinos juntos?",
  "¡Presente! Soñé que nos íbamos todos a la playa en micro.",
  "¡Despierta y con el mate listo! ¿En qué viaje te doy una mano?",
];

export function getValiDizzyQuip(count: number): string {
  return DIZZY_QUIPS[Math.abs(count) % DIZZY_QUIPS.length];
}

export function getValiWakeUpQuip(count: number): string {
  return WAKE_UP_QUIPS[Math.abs(count) % WAKE_UP_QUIPS.length];
}

/**
 * Generates a warm, time-of-day aware Spanish welcome message from Vali for the PWA splash screen.
 */
export function getPwaWelcomeMessage(hour: number, userName?: string | null): {
  greeting: string;
  subtitle: string;
} {
  const firstName = userName?.trim().split(/\s+/)[0] || "";
  const suffix = firstName ? `, ${firstName}` : "";

  if (hour >= 5 && hour < 12) {
    return {
      greeting: `¡Buen día${suffix}! Soy Vali`,
      subtitle: "Tu app de Yo Te Llevo está lista. ¿Arrancamos a planear tu próxima escapada?",
    };
  }
  if (hour >= 12 && hour < 20) {
    return {
      greeting: `¡Hola${suffix}! Qué lindo verte por acá`,
      subtitle: "Soy Vali y ya tengo tus salidas, pases y clima listos para vos.",
    };
  }
  return {
    greeting: `¡Buenas noches${suffix}! Soy Vali`,
    subtitle: "Siempre lista para tu próximo viaje con Yo Te Llevo.",
  };
}

/**
 * Breaks a future target date into days, hours, and minutes for the Mobile Countdown Widget.
 */
export function formatCountdownParts(
  targetDate: Date | string | number,
  now: Date = new Date()
): { days: number; hours: number; minutes: number; isToday: boolean; isPast: boolean } {
  const target = targetDate instanceof Date ? targetDate : new Date(targetDate);
  if (Number.isNaN(target.getTime())) {
    return { days: 0, hours: 0, minutes: 0, isToday: false, isPast: true };
  }
  const diffMs = target.getTime() - now.getTime();
  if (diffMs <= 0) {
    const sameDay =
      target.getFullYear() === now.getFullYear() &&
      target.getMonth() === now.getMonth() &&
      target.getDate() === now.getDate();
    return { days: 0, hours: 0, minutes: 0, isToday: sameDay, isPast: !sameDay };
  }
  const totalMinutes = Math.floor(diffMs / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  return {
    days,
    hours,
    minutes,
    isToday: days === 0,
    isPast: false,
  };
}

/**
 * Pure calculator for the Mobile Vali Express Quote & Installment Widget.
 */
export function calculateQuickInstallmentQuote(input: {
  price: number;
  passengers: number;
  depositPercent?: number;
  installments: number;
}): {
  unitPrice: number;
  passengers: number;
  subtotal: number;
  depositPercent: number;
  depositAmount: number;
  remainingAmount: number;
  installments: number;
  installmentAmount: number;
  perPersonInstallment: number;
} {
  const unitPrice = Math.max(0, Number(input.price) || 0);
  const passengers = clamp(Math.round(Number(input.passengers) || 1), 1, 12);
  const depositPercent = clamp(Math.round(Number(input.depositPercent ?? 30)), 0, 100);
  const installments = clamp(Math.round(Number(input.installments) || 1), 1, 12);

  const subtotal = Math.round(unitPrice * passengers);
  const depositAmount = Math.round((subtotal * depositPercent) / 100);
  const remainingAmount = Math.max(0, subtotal - depositAmount);
  const installmentAmount =
    installments === 1 ? subtotal : Math.round(remainingAmount / installments);
  const perPersonInstallment = Math.round(installmentAmount / passengers);

  return {
    unitPrice,
    passengers,
    subtotal,
    depositPercent,
    depositAmount,
    remainingAmount,
    installments,
    installmentAmount,
    perPersonInstallment,
  };
}

export interface SeasonalValiContext {
  holidayLabel: string | null;
  autoOutfitHint: 'festive' | 'argentina' | null;
  greetingHint: string | null;
}

/**
 * Returns subtle Argentine seasonal / holiday & time-of-day hints for Vali greetings.
 */
export function resolveSeasonalValiContext(now: Date = new Date()): SeasonalValiContext {
  const month = now.getMonth() + 1; // 1..12
  const day = now.getDate();
  const hour = now.getHours();

  if ((month === 12 && day >= 20) || (month === 1 && day <= 2)) {
    return {
      holidayLabel: 'Fiestas',
      autoOutfitHint: 'festive',
      greetingHint: '¡Felices Fiestas! Ojalá el próximo año venga cargado de viajes inolvidables.',
    };
  }
  if (month === 5 && day === 25) {
    return {
      holidayLabel: '25 de Mayo',
      autoOutfitHint: 'argentina',
      greetingHint: '¡Feliz 25 de Mayo! Nada más lindo que celebrar recorriendo nuestra Argentina.',
    };
  }
  if (month === 7 && day === 9) {
    return {
      holidayLabel: '9 de Julio',
      autoOutfitHint: 'argentina',
      greetingHint: '¡Feliz Día de la Independencia! Hoy Vali festeja con la celeste y blanca.',
    };
  }
  if (month === 7 && day === 20) {
    return {
      holidayLabel: 'Día del Amigo',
      autoOutfitHint: null,
      greetingHint: '¡Feliz Día del Amigo! ¿Armamos una escapada en grupo?',
    };
  }
  if (hour >= 0 && hour < 5) {
    return {
      holidayLabel: null,
      autoOutfitHint: null,
      greetingHint: '¿Planeando escapadas de madrugada? ¡El mejor insomnio del mundo!',
    };
  }
  return { holidayLabel: null, autoOutfitHint: null, greetingHint: null };
}

export interface ShakeSample {
  x: number;
  y: number;
  z: number;
  timeMs: number;
}

/**
 * Detects a rapid phone shake from accelerometer samples (Manhattan delta within window).
 * Mirrors the desktop circular-mouse dizzy Easter egg on mobile devices.
 */
export function detectPhoneShake(
  samples: ShakeSample[],
  nowMs: number,
  options?: { windowMs?: number; deltaThreshold?: number; minHits?: number }
): boolean {
  const windowMs = options?.windowMs ?? 650;
  const deltaThreshold = options?.deltaThreshold ?? 24;
  const minHits = options?.minHits ?? 2;

  const recent = samples.filter(
    (s) => s.timeMs >= nowMs - windowMs && s.timeMs <= nowMs
  );
  if (recent.length < 3) return false;

  let hits = 0;
  for (let i = 1; i < recent.length; i++) {
    const prev = recent[i - 1];
    const curr = recent[i];
    const delta =
      Math.abs(curr.x - prev.x) +
      Math.abs(curr.y - prev.y) +
      Math.abs(curr.z - prev.z);
    if (delta >= deltaThreshold) {
      hits += 1;
      if (hits >= minHits) return true;
    }
  }
  return false;
}
