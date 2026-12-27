import type { BolilleroVisualBall, TombolaDrawMode } from "./raffle-utils";
import type { BolilleroPhase } from "@/components/raffles/raffle-bolillero-canvas";

export type LiveBroadcastStatus = "live" | "ended";
export type StudioThemeId =
  | "gala_gold"
  | "tv_blue"
  | "sunset_travel"
  | "brand_studio";

export interface StudioThemePreset {
  id: StudioThemeId;
  label: string;
  shortDesc: string;
  bgTop: string;
  bgMid: string;
  bgBottom: string;
  beamLeft: string;
  beamRight: string;
  glowIdle: string;
  glowSpin: string;
  swatchHex: string;
}

export const STUDIO_THEME_PRESETS: Record<StudioThemeId, StudioThemePreset> = {
  gala_gold: {
    id: "gala_gold",
    label: "Gala Dorada",
    shortDesc: "Negro nocturno y reflectores dorados",
    bgTop: "#060812",
    bgMid: "#11101C",
    bgBottom: "#05060C",
    beamLeft: "rgba(251, 191, 36, 0.16)",
    beamRight: "rgba(245, 158, 11, 0.14)",
    glowIdle: "rgba(251, 191, 36, 0.14)",
    glowSpin: "rgba(245, 158, 11, 0.24)",
    swatchHex: "#F59E0B",
  },
  tv_blue: {
    id: "tv_blue",
    label: "Estudio TV Azul",
    shortDesc: "Zafiro televisivo y haces fríos",
    bgTop: "#040A1A",
    bgMid: "#0B1B3A",
    bgBottom: "#030712",
    beamLeft: "rgba(56, 189, 248, 0.18)",
    beamRight: "rgba(99, 102, 241, 0.16)",
    glowIdle: "rgba(56, 189, 248, 0.14)",
    glowSpin: "rgba(59, 130, 246, 0.26)",
    swatchHex: "#38BDF8",
  },
  sunset_travel: {
    id: "sunset_travel",
    label: "Atardecer Viajes",
    shortDesc: "Horizonte cálido con fondo del premio",
    bgTop: "#0F0B1E",
    bgMid: "#241328",
    bgBottom: "#0A0712",
    beamLeft: "rgba(251, 113, 133, 0.18)",
    beamRight: "rgba(251, 146, 60, 0.16)",
    glowIdle: "rgba(251, 146, 60, 0.14)",
    glowSpin: "rgba(244, 63, 94, 0.24)",
    swatchHex: "#FB7185",
  },
  brand_studio: {
    id: "brand_studio",
    label: "Color de Marca",
    shortDesc: "Estudio grafito teñido con tu acento",
    bgTop: "#08090F",
    bgMid: "#161422",
    bgBottom: "#05060B",
    beamLeft: "rgba(233, 82, 137, 0.18)",
    beamRight: "rgba(236, 72, 153, 0.15)",
    glowIdle: "rgba(233, 82, 137, 0.14)",
    glowSpin: "rgba(233, 82, 137, 0.26)",
    swatchHex: "#E95289",
  },
};

export interface LiveBroadcastWinner {
  order: number;
  mode: TombolaDrawMode;
  ticketNumber?: number | null;
  participantName: string;
  prizeLabel?: string;
  verificationHash?: string;
  drawnAtIso: string;
}

export interface LiveBroadcastState {
  status: LiveBroadcastStatus;
  streamId: string;
  title: string;
  subtitle: string;
  drawMode: TombolaDrawMode;
  studioTheme?: StudioThemeId;
  accentColor: string;
  phase: BolilleroPhase;
  spinId: string;
  spinDurationSec: number;
  spinStartedAtMs: number;
  targetTicket: number | null;
  targetName: string;
  targetSubtitle: string;
  totalTickets: number;
  totalParticipants: number;
  announcement: string;
  siteLogoUrl: string;
  prizeImageUrl?: string;
  sampleBalls: BolilleroVisualBall[];
  winners: LiveBroadcastWinner[];
  startedAtIso: string;
  updatedAtIso: string;
  endedAtIso?: string;
}

export const TOMBOLA_LIVE_DOC_ID = "tombola_live";
export const MAX_LIVE_SAMPLE_BALLS = 38;
export const MAX_LIVE_WINNERS = 30;
export const MAX_ANNOUNCEMENT_LEN = 180;

const VALID_THEMES = new Set<StudioThemeId>([
  "gala_gold",
  "tv_blue",
  "sunset_travel",
  "brand_studio",
]);

export function sanitizeStudioTheme(theme: unknown): StudioThemeId {
  if (typeof theme === "string" && VALID_THEMES.has(theme as StudioThemeId)) {
    return theme as StudioThemeId;
  }
  return "gala_gold";
}

/**
 * Computes dramatic 3-2-1 countdown seconds during the final 3 seconds before
 * ball extraction so both Admin Stage, Public Spectators, and Social Streams
 * show the exact same synchronized countdown.
 */
export function computeSpinCountdown(
  phase: BolilleroPhase,
  spinStartedAtMs: number,
  spinDurationSec: number,
  nowMs = Date.now()
): 3 | 2 | 1 | null {
  if (phase !== "spinning" || !spinStartedAtMs) return null;
  const totalMs = Math.max(2500, (spinDurationSec || 7) * 1000);
  const extractMs = 1150;
  const spinMs = Math.max(1500, totalMs - extractMs);
  const remainingMs = spinStartedAtMs + spinMs - nowMs;
  if (remainingMs <= 0 || remainingMs > 3000) return null;
  const sec = Math.ceil(remainingMs / 1000);
  if (sec === 3 || sec === 2 || sec === 1) return sec;
  return null;
}

export function createLiveStreamId(nowMs = Date.now()): string {
  const suffix = Math.random().toString(36).slice(2, 7).toUpperCase();
  return `LIVE-${nowMs.toString(36).toUpperCase()}-${suffix}`;
}

/**
 * Computes the effective local bolillero phase for a spectator joining or watching
 * a live broadcast based on the authoritative spin timestamps, so late joiners or
 * slightly delayed clients stay visually synchronized without replaying stale spins.
 */
export function resolveSpectatorPhase(
  state: Pick<
    LiveBroadcastState,
    "phase" | "spinStartedAtMs" | "spinDurationSec"
  >,
  nowMs = Date.now()
): BolilleroPhase {
  if (state.phase === "idle" || state.phase === "revealed") {
    return state.phase;
  }

  const totalMs = Math.max(2500, (state.spinDurationSec || 7) * 1000);
  const extractMs = 1150;
  const spinMs = Math.max(1500, totalMs - extractMs);
  const elapsed = nowMs - (state.spinStartedAtMs || 0);

  if (state.phase === "spinning") {
    if (elapsed >= totalMs + 1500) return "revealed";
    if (elapsed >= spinMs) return "extracting";
    return "spinning";
  }

  if (state.phase === "extracting") {
    if (elapsed >= totalMs + 1500) return "revealed";
    return "extracting";
  }

  return state.phase;
}

/**
 * Sanitizes and bounds the LiveBroadcastState payload so the Firestore document
 * stays compact (< 8 KiB) for fast real-time snapshots and low quota usage.
 */
export function sanitizeLiveBroadcastState(
  input: LiveBroadcastState
): LiveBroadcastState {
  const safeBalls: BolilleroVisualBall[] = (input.sampleBalls || [])
    .slice(0, MAX_LIVE_SAMPLE_BALLS)
    .map((b) => ({
      ticketNumber: Number(b.ticketNumber) || 1,
      passengerName: String(b.passengerName || "Participante").slice(0, 60),
      color: typeof b.color === "string" && b.color.trim() ? b.color.trim().slice(0, 32) : "#E95289",
    }));

  const safeWinners: LiveBroadcastWinner[] = (input.winners || [])
    .slice(0, MAX_LIVE_WINNERS)
    .map((w, idx) => ({
      order: Number(w.order) || idx + 1,
      mode: w.mode || "numbers",
      ticketNumber:
        typeof w.ticketNumber === "number" && Number.isFinite(w.ticketNumber)
          ? w.ticketNumber
          : null,
      participantName: String(w.participantName || "Ganador").slice(0, 80),
      prizeLabel: w.prizeLabel ? String(w.prizeLabel).slice(0, 120) : "",
      verificationHash: w.verificationHash
        ? String(w.verificationHash).slice(0, 40)
        : "",
      drawnAtIso: w.drawnAtIso || new Date().toISOString(),
    }));

  const rawLogo = String(input.siteLogoUrl || "").trim();
  let safeLogoUrl = "";
  if (/^https?:\/\//i.test(rawLogo)) {
    safeLogoUrl = rawLogo.slice(0, 1000);
  } else if (/^data:image\/(png|jpeg|jpg|webp|gif);base64,/i.test(rawLogo)) {
    safeLogoUrl = rawLogo.length <= 160_000 ? rawLogo : "";
  }

  const rawPrizeImg = String(input.prizeImageUrl || "").trim();
  const safePrizeImageUrl = /^https?:\/\//i.test(rawPrizeImg)
    ? rawPrizeImg.slice(0, 1000)
    : "";

  return {
    status: input.status === "live" ? "live" : "ended",
    streamId: String(input.streamId || createLiveStreamId()).slice(0, 48),
    title: String(input.title || "Sorteo en Vivo").slice(0, 120),
    subtitle: String(input.subtitle || "").slice(0, 160),
    drawMode: input.drawMode || "numbers",
    studioTheme: sanitizeStudioTheme(input.studioTheme),
    accentColor: String(input.accentColor || "#E95289").slice(0, 24),
    phase: input.phase || "idle",
    spinId: String(input.spinId || "").slice(0, 48),
    spinDurationSec: Math.max(3, Math.min(15, Number(input.spinDurationSec) || 7)),
    spinStartedAtMs: Number(input.spinStartedAtMs) || 0,
    targetTicket:
      typeof input.targetTicket === "number" && Number.isFinite(input.targetTicket)
        ? input.targetTicket
        : null,
    targetName: String(input.targetName || "").slice(0, 100),
    targetSubtitle: String(input.targetSubtitle || "").slice(0, 160),
    totalTickets: Math.max(0, Math.floor(Number(input.totalTickets) || 0)),
    totalParticipants: Math.max(0, Math.floor(Number(input.totalParticipants) || 0)),
    announcement: String(input.announcement || "").trim().slice(0, MAX_ANNOUNCEMENT_LEN),
    siteLogoUrl: safeLogoUrl,
    ...(safePrizeImageUrl ? { prizeImageUrl: safePrizeImageUrl } : {}),
    sampleBalls: safeBalls,
    winners: safeWinners,
    startedAtIso: input.startedAtIso || new Date().toISOString(),
    updatedAtIso: new Date().toISOString(),
    ...(input.endedAtIso ? { endedAtIso: input.endedAtIso } : {}),
  };
}

export function buildLiveBroadcastShareUrl(
  origin: string,
  options?: { clean?: boolean; aspect?: "16:9" | "9:16" }
): string {
  const base = origin.replace(/\/+$/, "");
  const params = new URLSearchParams();
  if (options?.clean) params.set("clean", "1");
  if (options?.aspect) params.set("aspect", options.aspect);
  const qs = params.toString();
  return `${base}/raffles/live${qs ? `?${qs}` : ""}`;
}

export function buildLiveBroadcastWhatsAppText(
  title: string,
  liveUrl: string
): string {
  return [
    `🔴 *¡ESTAMOS SORTEANDO EN VIVO!*`,
    `🏆 ${title || "Sorteo Oficial con Tómbola 3D"}`,
    "",
    `Entrá ahora a ver girar la tómbola en tiempo real y enterate quién gana:`,
    liveUrl,
  ].join("\n");
}
