"use client";

/**
 * Lightweight Web Audio API micro-sound synthesizer for Vali 2.0.
 * Zero external audio files, zero network calls, 100% opt-out via mute toggle,
 * and gracefully silent if the browser blocks AudioContext prior to user gesture.
 */

const VALI_SOUND_MUTED_KEY = "ytl_vali_sound_muted_v1";

export type ValiSoundKind = "open" | "giggle" | "dizzy" | "wake" | "hop" | "snap";

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === "undefined") return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedCtx) {
    try {
      sharedCtx = new AudioCtx();
    } catch {
      return null;
    }
  }
  if (sharedCtx.state === "suspended") {
    sharedCtx.resume().catch(() => {});
  }
  return sharedCtx;
}

export function isValiSoundMuted(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(VALI_SOUND_MUTED_KEY) === "1";
  } catch {
    return false;
  }
}

export function setValiSoundMuted(muted: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (muted) {
      localStorage.setItem(VALI_SOUND_MUTED_KEY, "1");
    } else {
      localStorage.removeItem(VALI_SOUND_MUTED_KEY);
    }
  } catch {
    // Ignore storage quota errors
  }
}

function playTone(
  ctx: AudioContext,
  opts: {
    startFreq: number;
    endFreq: number;
    durationSec: number;
    delaySec?: number;
    type?: OscillatorType;
    gainPeak?: number;
  }
) {
  const now = ctx.currentTime + (opts.delaySec ?? 0);
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = opts.type ?? "sine";
  osc.frequency.setValueAtTime(opts.startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(
    Math.max(40, opts.endFreq),
    now + opts.durationSec
  );

  const peak = opts.gainPeak ?? 0.045;
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(peak, now + Math.min(0.025, opts.durationSec * 0.25));
  gain.gain.exponentialRampToValueAtTime(0.0001, now + opts.durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + opts.durationSec + 0.02);
}

export function playValiSound(kind: ValiSoundKind): void {
  if (typeof window === "undefined") return;
  if (isValiSoundMuted()) return;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;

  const ctx = getAudioContext();
  if (!ctx || ctx.state !== "running") return;

  try {
    switch (kind) {
      case "open":
        // Friendly warm ascending pop
        playTone(ctx, { startFreq: 420, endFreq: 680, durationSec: 0.11, type: "sine", gainPeak: 0.04 });
        playTone(ctx, { startFreq: 680, endFreq: 880, durationSec: 0.09, delaySec: 0.06, type: "triangle", gainPeak: 0.03 });
        break;
      case "giggle":
        // Playful double-chirp giggle
        playTone(ctx, { startFreq: 560, endFreq: 840, durationSec: 0.08, type: "sine", gainPeak: 0.042 });
        playTone(ctx, { startFreq: 640, endFreq: 980, durationSec: 0.09, delaySec: 0.09, type: "sine", gainPeak: 0.042 });
        playTone(ctx, { startFreq: 760, endFreq: 1120, durationSec: 0.1, delaySec: 0.18, type: "triangle", gainPeak: 0.032 });
        break;
      case "dizzy":
        // Cartoonish descending wobble
        playTone(ctx, { startFreq: 720, endFreq: 340, durationSec: 0.16, type: "sine", gainPeak: 0.038 });
        playTone(ctx, { startFreq: 580, endFreq: 280, durationSec: 0.18, delaySec: 0.12, type: "triangle", gainPeak: 0.032 });
        break;
      case "wake":
        // Gentle startled chime
        playTone(ctx, { startFreq: 390, endFreq: 620, durationSec: 0.14, type: "sine", gainPeak: 0.035 });
        break;
      case "hop":
        // Tiny cushioned luggage bounce
        playTone(ctx, { startFreq: 310, endFreq: 520, durationSec: 0.075, type: "sine", gainPeak: 0.028 });
        break;
      case "snap":
        // Soft luggage clasp click
        playTone(ctx, { startFreq: 900, endFreq: 440, durationSec: 0.045, type: "triangle", gainPeak: 0.03 });
        break;
    }
  } catch {
    // Ignore audio scheduling errors
  }
}
