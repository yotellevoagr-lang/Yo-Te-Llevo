"use client";

import { useEffect, useRef } from "react";
import type { BolilleroVisualBall } from "@/lib/raffle-utils";
import { raffleSoundEngine } from "@/lib/raffle-audio-certificate";
import {
  STUDIO_THEME_PRESETS,
  type StudioThemeId,
} from "@/lib/tombola-live-utils";
import { cn } from "@/lib/utils";

export type BolilleroPhase = "idle" | "spinning" | "extracting" | "revealed";

interface RaffleBolilleroCanvasProps {
  balls: BolilleroVisualBall[];
  phase: BolilleroPhase;
  winningTicketNumber?: number | null;
  winningName?: string;
  accentColor?: string;
  studioTheme?: StudioThemeId;
  prizeImageUrl?: string | null;
  countdownSec?: 3 | 2 | 1 | null;
  soundEnabled?: boolean;
  onRollingSample?: (ticketNumber: number, passengerName: string) => void;
  className?: string;
}

interface SimBall {
  ticketNumber: number;
  passengerName: string;
  baseHex: string;
  lightHex: string;
  darkHex: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
}

interface ConfettiParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  w: number;
  h: number;
  color: string;
  rot: number;
  vrot: number;
  life: number;
}

const LOGICAL_W = 680;
const LOGICAL_H = 480;
const DRUM_CX = 340;
const DRUM_CY = 198;
const DRUM_R = 144;

// Curated studio lacquer sphere finishes (rich, photorealistic, never garish neon)
const STUDIO_SPHERE_FINISHES: Array<{
  light: string;
  base: string;
  dark: string;
}> = [
  { light: "#FDE68A", base: "#D97706", dark: "#451A03" }, // Champagne Gold
  { light: "#FBCFE8", base: "#DB2777", dark: "#500724" }, // Deep Rose Ruby
  { light: "#F1F5F9", base: "#94A3B8", dark: "#1E293B" }, // Brushed Pearl Silver
  { light: "#BAE6FD", base: "#0284C7", dark: "#082F49" }, // Sapphire Studio Blue
  { light: "#A7F3D0", base: "#059669", dark: "#022C22" }, // Emerald Lacquer
  { light: "#DDD6FE", base: "#7C3AED", dark: "#2E1065" }, // Royal Amethyst
  { light: "#FED7AA", base: "#EA580C", dark: "#431407" }, // Copper Amber
  { light: "#CBD5E1", base: "#334155", dark: "#020617" }, // Obsidian Gloss
];

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.lineTo(x + w - rr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rr);
  ctx.lineTo(x + w, y + h - rr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rr, y + h);
  ctx.lineTo(x + rr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rr);
  ctx.lineTo(x, y + rr);
  ctx.quadraticCurveTo(x, y, x + rr, y);
  ctx.closePath();
}

export function RaffleBolilleroCanvas({
  balls,
  phase,
  winningTicketNumber,
  accentColor = "#E95289",
  studioTheme = "gala_gold",
  prizeImageUrl = null,
  countdownSec = null,
  soundEnabled = true,
  onRollingSample,
  className,
}: RaffleBolilleroCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const simBallsRef = useRef<SimBall[]>([]);
  const confettiRef = useRef<ConfettiParticle[]>([]);
  const drumAngleRef = useRef(0);
  const angularVelRef = useRef(0.28);
  const extractProgressRef = useRef(0);
  const revealGlowRef = useRef(0);
  const prevPhaseRef = useRef<BolilleroPhase>(phase);
  const lastSampleTsRef = useRef(0);

  const phaseRef = useRef(phase);
  const winningRef = useRef(winningTicketNumber ?? null);
  const soundRef = useRef(soundEnabled);
  const accentRef = useRef(accentColor);
  const themeRef = useRef<StudioThemeId>(studioTheme);
  const countdownRef = useRef<3 | 2 | 1 | null>(countdownSec);
  const countdownChangedAtRef = useRef<number>(0);
  const prizeImgRef = useRef<HTMLImageElement | null>(null);
  const onSampleRef = useRef(onRollingSample);

  phaseRef.current = phase;
  winningRef.current = winningTicketNumber ?? null;
  soundRef.current = soundEnabled;
  accentRef.current = accentColor;
  themeRef.current = studioTheme;
  if (countdownRef.current !== countdownSec) {
    countdownRef.current = countdownSec;
    countdownChangedAtRef.current =
      typeof performance !== "undefined" ? performance.now() : Date.now();
  }
  onSampleRef.current = onRollingSample;

  useEffect(() => {
    const cleanUrl = (prizeImageUrl || "").trim();
    if (!cleanUrl) {
      prizeImgRef.current = null;
      return;
    }
    let active = true;
    const img = new Image();
    if (!cleanUrl.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      if (active) prizeImgRef.current = img;
    };
    img.onerror = () => {
      if (active) prizeImgRef.current = null;
    };
    img.src = cleanUrl;
    return () => {
      active = false;
    };
  }, [prizeImageUrl]);

  // Initialize clean, well-spaced, numberless 3D spheres inside the drum
  useEffect(() => {
    const source =
      balls.length > 0
        ? balls
        : Array.from({ length: 24 }, (_, i) => ({
            ticketNumber: i + 1,
            passengerName: `Participante ${i + 1}`,
            color: "#E95289",
          }));

    const visualCount = Math.min(38, Math.max(12, source.length));
    const radius = visualCount > 30 ? 13.5 : visualCount > 20 ? 15 : 16.5;

    // Pack spheres neatly into bottom bowl arcs so they start cleanly without overlap
    const next: SimBall[] = [];
    for (let i = 0; i < visualCount; i++) {
      const item = source[i % source.length];
      const finish = STUDIO_SPHERE_FINISHES[i % STUDIO_SPHERE_FINISHES.length];
      const row = Math.floor(i / 7);
      const col = i % 7;
      const spreadX = (col - 3) * (radius * 2.08) + ((row % 2) * radius * 0.9);
      const startY = DRUM_CY + DRUM_R - radius - 16 - row * (radius * 1.88);
      const startX = DRUM_CX + spreadX;

      // Clamp gently inside drum
      const dx = startX - DRUM_CX;
      const dy = startY - DRUM_CY;
      const dist = Math.hypot(dx, dy);
      const maxD = DRUM_R - radius - 8;
      const fx = dist > maxD && dist > 0.001 ? DRUM_CX + (dx / dist) * maxD : startX;
      const fy = dist > maxD && dist > 0.001 ? DRUM_CY + (dy / dist) * maxD : startY;

      next.push({
        ticketNumber: item.ticketNumber,
        passengerName: item.passengerName,
        baseHex: finish.base,
        lightHex: finish.light,
        darkHex: finish.dark,
        x: fx,
        y: fy,
        vx: (Math.random() - 0.5) * 28,
        vy: (Math.random() - 0.5) * 18,
        r: radius,
      });
    }

    simBallsRef.current = next;
  }, [balls]);

  // Audio feedback and confetti burst on phase transitions
  useEffect(() => {
    const prev = prevPhaseRef.current;
    prevPhaseRef.current = phase;

    if (phase === "extracting" && prev !== "extracting") {
      extractProgressRef.current = 0;
      if (soundRef.current) {
        raffleSoundEngine.playExtractionChime();
      }
    }

    if (phase === "revealed" && prev !== "revealed") {
      extractProgressRef.current = 1;
      revealGlowRef.current = 1;
      if (soundRef.current) {
        raffleSoundEngine.playWinnerFanfare();
      }
      const colors = ["#FDE68A", "#F59E0B", "#FFFFFF", "#F472B6", "#38BDF8", "#34D399"];
      const burst: ConfettiParticle[] = [];
      for (let i = 0; i < 64; i++) {
        const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.25;
        const speed = 150 + Math.random() * 270;
        burst.push({
          x: DRUM_CX,
          y: 404,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed - 70,
          w: 5 + Math.random() * 5,
          h: 3 + Math.random() * 3.5,
          color: colors[i % colors.length],
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 9,
          life: 1,
        });
      }
      confettiRef.current = burst;
    }

    if (phase === "idle" || phase === "spinning") {
      extractProgressRef.current = 0;
      revealGlowRef.current = 0;
    }
  }, [phase]);

  // HiDPI Render + Sub-stepped Rigid-Body Physics Loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(LOGICAL_W * dpr);
    canvas.height = Math.round(LOGICAL_H * dpr);

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let lastTs = performance.now();

    const stepPhysics = (dt: number, nowTs: number) => {
      const currentPhase = phaseRef.current;
      const list = simBallsRef.current;

      const targetOmega =
        currentPhase === "spinning"
          ? 6.2
          : currentPhase === "extracting"
          ? 1.5
          : currentPhase === "revealed"
          ? 0.16
          : 0.28;

      angularVelRef.current += (targetOmega - angularVelRef.current) * Math.min(1, dt * 4.2);
      drumAngleRef.current += angularVelRef.current * dt;

      const subSteps = 3;
      const subDt = dt / subSteps;
      const gravity = currentPhase === "spinning" ? 410 : 660;
      const damping = currentPhase === "spinning" ? 0.996 : 0.965;
      const paddleCount = 4;

      for (let s = 0; s < subSteps; s++) {
        for (let i = 0; i < list.length; i++) {
          const b = list[i];
          b.vy += gravity * subDt;

          if (currentPhase === "spinning") {
            const dx = b.x - DRUM_CX;
            const dy = b.y - DRUM_CY;
            const dist = Math.hypot(dx, dy) || 1;
            const tangX = -dy / dist;
            const tangY = dx / dist;
            b.vx += tangX * 480 * subDt + (Math.random() - 0.5) * 240 * subDt;
            b.vy += tangY * 480 * subDt + (Math.random() - 0.5) * 240 * subDt;
          }

          b.vx *= Math.pow(damping, 1 / subSteps);
          b.vy *= Math.pow(damping, 1 / subSteps);
          b.x += b.vx * subDt;
          b.y += b.vy * subDt;

          // Curved brass agitator paddles
          for (let p = 0; p < paddleCount; p++) {
            const pAngle = drumAngleRef.current + (p * Math.PI * 2) / paddleCount;
            const px = DRUM_CX + Math.cos(pAngle) * (DRUM_R - 22);
            const py = DRUM_CY + Math.sin(pAngle) * (DRUM_R - 22);
            const dpx = b.x - px;
            const dpy = b.y - py;
            const pDist = Math.hypot(dpx, dpy);
            const minPDist = b.r + 10;
            if (pDist < minPDist && pDist > 0.001) {
              const nx = dpx / pDist;
              const ny = dpy / pDist;
              b.x = px + nx * minPDist;
              b.y = py + ny * minPDist;
              const paddleSpeed = angularVelRef.current * (DRUM_R - 22);
              const pvx = -Math.sin(pAngle) * paddleSpeed;
              const pvy = Math.cos(pAngle) * paddleSpeed;
              b.vx = b.vx * 0.45 + pvx * 0.85 + nx * 70;
              b.vy = b.vy * 0.45 + pvy * 0.85 + ny * 70;
              if (
                s === 0 &&
                currentPhase === "spinning" &&
                soundRef.current &&
                Math.random() < 0.2
              ) {
                raffleSoundEngine.playBallTick(0.6);
              }
            }
          }

          // Glass sphere boundary constraint
          const dx = b.x - DRUM_CX;
          const dy = b.y - DRUM_CY;
          const dist = Math.hypot(dx, dy);
          const maxDist = DRUM_R - b.r - 5;
          if (dist > maxDist && dist > 0.001) {
            const nx = dx / dist;
            const ny = dy / dist;
            b.x = DRUM_CX + nx * maxDist;
            b.y = DRUM_CY + ny * maxDist;

            const vn = b.vx * nx + b.vy * ny;
            if (vn > 0) {
              const restitution = currentPhase === "spinning" ? 0.8 : 0.35;
              b.vx -= (1 + restitution) * vn * nx;
              b.vy -= (1 + restitution) * vn * ny;
              const rimSpeed = angularVelRef.current * DRUM_R * 0.12;
              b.vx += -ny * rimSpeed;
              b.vy += nx * rimSpeed;
              if (
                s === 0 &&
                currentPhase === "spinning" &&
                soundRef.current &&
                vn > 150 &&
                Math.random() < 0.2
              ) {
                raffleSoundEngine.playBallTick(Math.min(1, vn / 380));
              }
            }
          }
        }

        // Pairwise elastic collisions (clean separation, zero overlap)
        for (let i = 0; i < list.length; i++) {
          for (let j = i + 1; j < list.length; j++) {
            const a = list[i];
            const b = list[j];
            const dx = b.x - a.x;
            const dy = b.y - a.y;
            const dist = Math.hypot(dx, dy);
            const minDist = a.r + b.r + 0.6;
            if (dist < minDist && dist > 0.001) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = (minDist - dist) * 0.5;
              a.x -= nx * overlap;
              a.y -= ny * overlap;
              b.x += nx * overlap;
              b.y += ny * overlap;

              const rvx = b.vx - a.vx;
              const rvy = b.vy - a.vy;
              const velAlongNormal = rvx * nx + rvy * ny;
              if (velAlongNormal < 0) {
                const e = currentPhase === "spinning" ? 0.78 : 0.32;
                const impulse = (-(1 + e) * velAlongNormal) * 0.5;
                a.vx -= impulse * nx;
                a.vy -= impulse * ny;
                b.vx += impulse * nx;
                b.vy += impulse * ny;
              }
            }
          }
        }
      }

      // Emit rolling sample ticker updates while spinning
      if (
        currentPhase === "spinning" &&
        balls.length > 0 &&
        nowTs - lastSampleTsRef.current > 85
      ) {
        lastSampleTsRef.current = nowTs;
        const sample = balls[Math.floor(Math.random() * balls.length)];
        onSampleRef.current?.(sample.ticketNumber, sample.passengerName);
      }

      if (currentPhase === "extracting") {
        extractProgressRef.current = Math.min(1, extractProgressRef.current + dt * 1.08);
      }

      if (currentPhase === "revealed") {
        revealGlowRef.current = Math.min(1, revealGlowRef.current + dt * 2.5);
      }

      if (confettiRef.current.length > 0) {
        for (const c of confettiRef.current) {
          c.vy += 420 * dt;
          c.vx *= 0.992;
          c.x += c.vx * dt;
          c.y += c.vy * dt;
          c.rot += c.vrot * dt;
          c.life -= dt * 0.42;
        }
        confettiRef.current = confettiRef.current.filter((c) => c.life > 0);
      }
    };

    // Pure photorealistic 3D studio sphere — NO numbers or text drawn on balls
    const drawStudioSphere = (
      x: number,
      y: number,
      r: number,
      lightHex: string,
      baseHex: string,
      darkHex: string,
      isMasterGold = false
    ) => {
      // Soft contact shadow
      ctx.beginPath();
      ctx.arc(x + r * 0.1, y + r * 0.16, r * 0.98, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.32)";
      ctx.fill();

      // Main 3D spherical body gradient
      const sphereGrad = ctx.createRadialGradient(
        x - r * 0.34,
        y - r * 0.36,
        r * 0.08,
        x,
        y,
        r
      );
      if (isMasterGold) {
        sphereGrad.addColorStop(0, "#FFFBEB");
        sphereGrad.addColorStop(0.22, "#FDE68A");
        sphereGrad.addColorStop(0.58, "#F59E0B");
        sphereGrad.addColorStop(0.88, "#B45309");
        sphereGrad.addColorStop(1, "#451A03");
      } else {
        sphereGrad.addColorStop(0, lightHex);
        sphereGrad.addColorStop(0.32, baseHex);
        sphereGrad.addColorStop(0.84, darkHex);
        sphereGrad.addColorStop(1, "#020617");
      }

      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = sphereGrad;
      ctx.fill();

      // Subtle warm bounce rim reflection on lower-right edge
      const rimGrad = ctx.createRadialGradient(
        x + r * 0.42,
        y + r * 0.45,
        r * 0.05,
        x,
        y,
        r
      );
      rimGrad.addColorStop(0, isMasterGold ? "rgba(254, 243, 199, 0.45)" : "rgba(255, 255, 255, 0.16)");
      rimGrad.addColorStop(0.6, "rgba(255, 255, 255, 0)");
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fillStyle = rimGrad;
      ctx.fill();

      // Crisp softbox specular catchlight (top-left ellipse)
      ctx.save();
      ctx.translate(x - r * 0.34, y - r * 0.34);
      ctx.rotate(-Math.PI / 4);
      ctx.beginPath();
      ctx.ellipse(0, 0, r * 0.28, r * 0.15, 0, 0, Math.PI * 2);
      ctx.fillStyle = isMasterGold ? "rgba(255, 255, 255, 0.85)" : "rgba(255, 255, 255, 0.58)";
      ctx.fill();
      ctx.restore();

      // Delicate golden ring sheen on Master Winning Sphere (pure geometric emblem, zero text)
      if (isMasterGold) {
        ctx.beginPath();
        ctx.arc(x, y, r * 0.96, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(254, 243, 199, 0.72)";
        ctx.lineWidth = 1.8;
        ctx.stroke();

        // Subtle inner champagne halo ring
        ctx.beginPath();
        ctx.arc(x, y, r * 0.58, 0, Math.PI * 2);
        ctx.strokeStyle = "rgba(255, 251, 235, 0.35)";
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    };

    const renderFrame = (timeMs: number) => {
      const currentPhase = phaseRef.current;
      const theme =
        STUDIO_THEME_PRESETS[themeRef.current] || STUDIO_THEME_PRESETS.gala_gold;

      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

      // 1. Broadcast Studio Backdrop (Theme-Driven) & Optional Blurred Prize Backdrop
      const studioBg = ctx.createLinearGradient(0, 0, 0, LOGICAL_H);
      studioBg.addColorStop(0, theme.bgTop);
      studioBg.addColorStop(0.65, theme.bgMid);
      studioBg.addColorStop(1, theme.bgBottom);
      ctx.fillStyle = studioBg;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Soft ambient prize photo tint (especially lush in sunset_travel theme)
      const pImg = prizeImgRef.current;
      if (pImg && pImg.naturalWidth > 0 && pImg.naturalHeight > 0) {
        try {
          ctx.save();
          ctx.globalAlpha = theme.id === "sunset_travel" ? 0.24 : 0.12;
          const imgRatio = pImg.naturalWidth / pImg.naturalHeight;
          const dstRatio = LOGICAL_W / LOGICAL_H;
          let dw = LOGICAL_W;
          let dh = LOGICAL_H;
          let dx = 0;
          let dy = 0;
          if (imgRatio > dstRatio) {
            dw = LOGICAL_H * imgRatio;
            dx = (LOGICAL_W - dw) / 2;
          } else {
            dh = LOGICAL_W / imgRatio;
            dy = (LOGICAL_H - dh) / 2;
          }
          ctx.drawImage(pImg, dx, dy, dw, dh);
          ctx.restore();

          // Measured dark contrast scrim so spheres & gold highlights stay crystal clear
          const scrim = ctx.createRadialGradient(
            DRUM_CX,
            DRUM_CY,
            60,
            DRUM_CX,
            DRUM_CY,
            LOGICAL_W * 0.72
          );
          scrim.addColorStop(0, "rgba(4, 7, 16, 0.45)");
          scrim.addColorStop(1, "rgba(4, 7, 16, 0.88)");
          ctx.fillStyle = scrim;
          ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
        } catch {
          // Ignore cross-origin draw failure
        }
      }

      // Animated Dual Volumetric Studio Spotlights
      const beamSweep =
        currentPhase === "spinning"
          ? Math.sin(timeMs * 0.0042) * 0.24
          : currentPhase === "extracting" || currentPhase === "revealed"
          ? 0.02
          : Math.sin(timeMs * 0.0009) * 0.09;

      const drawSpotlightBeam = (originX: number, targetX: number, color: string) => {
        ctx.save();
        const beamGrad = ctx.createLinearGradient(originX, -10, targetX, LOGICAL_H);
        beamGrad.addColorStop(
          0,
          currentPhase === "revealed" ? "rgba(251, 191, 36, 0.24)" : color
        );
        beamGrad.addColorStop(0.65, "rgba(255, 255, 255, 0.03)");
        beamGrad.addColorStop(1, "rgba(0, 0, 0, 0)");
        ctx.fillStyle = beamGrad;
        ctx.beginPath();
        ctx.moveTo(originX - 24, -10);
        ctx.lineTo(originX + 24, -10);
        ctx.lineTo(targetX + 145, LOGICAL_H);
        ctx.lineTo(targetX - 145, LOGICAL_H);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      };

      drawSpotlightBeam(
        110,
        DRUM_CX + beamSweep * 240,
        theme.beamLeft
      );
      drawSpotlightBeam(
        LOGICAL_W - 110,
        DRUM_CX - beamSweep * 240,
        theme.beamRight
      );

      // Overhead studio key light
      const keyLight = ctx.createRadialGradient(
        DRUM_CX,
        DRUM_CY - 30,
        20,
        DRUM_CX,
        DRUM_CY,
        350
      );
      keyLight.addColorStop(
        0,
        currentPhase === "revealed"
          ? "rgba(245, 158, 11, 0.24)"
          : currentPhase === "spinning"
          ? theme.glowSpin
          : theme.glowIdle
      );
      keyLight.addColorStop(0.65, "rgba(15, 23, 42, 0.1)");
      keyLight.addColorStop(1, "rgba(2, 6, 23, 0)");
      ctx.fillStyle = keyLight;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

      // Subtle cinematic camera push-in toward pedestal during extraction & reveal
      const zoomFactor =
        currentPhase === "revealed"
          ? 1.05
          : currentPhase === "extracting"
          ? 1 + 0.05 * (1 - Math.pow(1 - extractProgressRef.current, 3))
          : 1;
      if (zoomFactor > 1.001) {
        ctx.translate(DRUM_CX, 285);
        ctx.scale(zoomFactor, zoomFactor);
        ctx.translate(-DRUM_CX, -285);
      }

      // Subtle glossy studio floor horizon & ground shadow
      ctx.beginPath();
      ctx.ellipse(DRUM_CX, 442, 235, 22, 0, 0, Math.PI * 2);
      ctx.fillStyle = "rgba(0, 0, 0, 0.65)";
      ctx.fill();

      // 2. Architectural Titanium & Champagne-Brass Twin Stanchion Stand
      const drawStanchion = (side: -1 | 1) => {
        const topX = DRUM_CX + side * (DRUM_R + 22);
        const topY = DRUM_CY;
        const botX = DRUM_CX + side * (DRUM_R + 54);
        const botY = 434;

        // Back shadow strut
        ctx.strokeStyle = "#0F172A";
        ctx.lineWidth = 14;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(botX, botY);
        ctx.stroke();

        // Brushed titanium front strut
        const strutGrad = ctx.createLinearGradient(topX - 8, topY, botX + 8, botY);
        strutGrad.addColorStop(0, "#64748B");
        strutGrad.addColorStop(0.5, "#334155");
        strutGrad.addColorStop(1, "#1E293B");
        ctx.strokeStyle = strutGrad;
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(topX, topY);
        ctx.lineTo(botX, botY);
        ctx.stroke();

        // Brass axle bearing housing
        ctx.beginPath();
        ctx.arc(topX, topY, 15, 0, Math.PI * 2);
        const hubGrad = ctx.createRadialGradient(topX - 4, topY - 4, 2, topX, topY, 15);
        hubGrad.addColorStop(0, "#FEF3C7");
        hubGrad.addColorStop(0.45, "#D97706");
        hubGrad.addColorStop(1, "#78350F");
        ctx.fillStyle = hubGrad;
        ctx.fill();

        // Axle connecting pin into drum
        ctx.strokeStyle = "#B45309";
        ctx.lineWidth = 6;
        ctx.beginPath();
        ctx.moveTo(topX - side * 12, topY);
        ctx.lineTo(DRUM_CX + side * (DRUM_R + 2), topY);
        ctx.stroke();
      };

      drawStanchion(-1);
      drawStanchion(1);

      // Weighted brushed-metal studio base plinth
      const plinthGrad = ctx.createLinearGradient(120, 426, 560, 448);
      plinthGrad.addColorStop(0, "#0F172A");
      plinthGrad.addColorStop(0.22, "#334155");
      plinthGrad.addColorStop(0.5, "#475569");
      plinthGrad.addColorStop(0.78, "#334155");
      plinthGrad.addColorStop(1, "#0F172A");
      drawRoundedRectPath(ctx, 126, 428, 428, 18, 9);
      ctx.fillStyle = plinthGrad;
      ctx.fill();
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 1;
      ctx.stroke();

      // Subtle champagne-gold trim line across plinth
      drawRoundedRectPath(ctx, 164, 434, 352, 2.5, 1.25);
      ctx.fillStyle = "rgba(251, 191, 36, 0.45)";
      ctx.fill();

      // 3. Crystal Glass Extraction Tube & Brass Iris Collar
      const tubeX = DRUM_CX - 26;
      const tubeY = DRUM_CY + DRUM_R - 6;
      const tubeW = 52;
      const tubeH = 62;

      const tubeGrad = ctx.createLinearGradient(tubeX, tubeY, tubeX + tubeW, tubeY);
      tubeGrad.addColorStop(0, "rgba(148, 163, 184, 0.18)");
      tubeGrad.addColorStop(0.28, "rgba(255, 255, 255, 0.16)");
      tubeGrad.addColorStop(0.55, "rgba(15, 23, 42, 0.72)");
      tubeGrad.addColorStop(1, "rgba(148, 163, 184, 0.15)");
      drawRoundedRectPath(ctx, tubeX, tubeY, tubeW, tubeH, 10);
      ctx.fillStyle = tubeGrad;
      ctx.fill();
      ctx.strokeStyle =
        currentPhase === "extracting" || currentPhase === "revealed"
          ? "rgba(251, 191, 36, 0.65)"
          : "rgba(255, 255, 255, 0.18)";
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Brass collar at bottom of sphere
      drawRoundedRectPath(ctx, DRUM_CX - 34, DRUM_CY + DRUM_R - 10, 68, 14, 6);
      const collarGrad = ctx.createLinearGradient(DRUM_CX - 34, 0, DRUM_CX + 34, 0);
      collarGrad.addColorStop(0, "#78350F");
      collarGrad.addColorStop(0.35, "#FDE68A");
      collarGrad.addColorStop(0.65, "#D97706");
      collarGrad.addColorStop(1, "#78350F");
      ctx.fillStyle = collarGrad;
      ctx.fill();

      // 4. Crystal Glass Sphere Interior
      ctx.beginPath();
      ctx.arc(DRUM_CX, DRUM_CY, DRUM_R, 0, Math.PI * 2);
      const interiorGrad = ctx.createRadialGradient(
        DRUM_CX - 46,
        DRUM_CY - 48,
        18,
        DRUM_CX,
        DRUM_CY,
        DRUM_R
      );
      interiorGrad.addColorStop(0, "rgba(30, 41, 59, 0.52)");
      interiorGrad.addColorStop(0.65, "rgba(15, 23, 42, 0.84)");
      interiorGrad.addColorStop(1, "rgba(2, 6, 23, 0.96)");
      ctx.fillStyle = interiorGrad;
      ctx.fill();

      // Clip interior elements to crystal sphere
      ctx.save();
      ctx.beginPath();
      ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 3, 0, Math.PI * 2);
      ctx.clip();

      // Subtle architectural latitude rings inside the back of the glass cage
      ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(DRUM_CX, DRUM_CY, DRUM_R - 12, (DRUM_R - 12) * 0.34, drumAngleRef.current * 0.25, 0, Math.PI * 2);
      ctx.stroke();

      // Rotating precision brushed-gold mixing paddles
      for (let p = 0; p < 4; p++) {
        const a = drumAngleRef.current + (p * Math.PI * 2) / 4;
        const innerR = DRUM_R - 42;
        const outerR = DRUM_R - 6;
        const x1 = DRUM_CX + Math.cos(a) * innerR;
        const y1 = DRUM_CY + Math.sin(a) * innerR;
        const x2 = DRUM_CX + Math.cos(a) * outerR;
        const y2 = DRUM_CY + Math.sin(a) * outerR;

        ctx.strokeStyle = "rgba(245, 158, 11, 0.45)";
        ctx.lineWidth = 6;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        // Paddle tip highlight
        ctx.beginPath();
        ctx.arc(x1, y1, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(254, 243, 199, 0.6)";
        ctx.fill();
      }

      // Draw all pure numberless 3D lacquer spheres
      const list = simBallsRef.current;
      for (const b of list) {
        drawStudioSphere(b.x, b.y, b.r, b.lightHex, b.baseHex, b.darkHex, false);
      }

      // Inner crystal glass vignette for realistic curvature depth
      const innerShadow = ctx.createRadialGradient(
        DRUM_CX,
        DRUM_CY,
        DRUM_R * 0.72,
        DRUM_CX,
        DRUM_CY,
        DRUM_R
      );
      innerShadow.addColorStop(0, "rgba(0, 0, 0, 0)");
      innerShadow.addColorStop(1, "rgba(2, 6, 23, 0.55)");
      ctx.fillStyle = innerShadow;
      ctx.fillRect(DRUM_CX - DRUM_R, DRUM_CY - DRUM_R, DRUM_R * 2, DRUM_R * 2);

      // Front curved glass specular reflection sweep
      ctx.beginPath();
      ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 12, -Math.PI * 0.78, -Math.PI * 0.34);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.24)";
      ctx.lineWidth = 6;
      ctx.lineCap = "round";
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 22, -Math.PI * 0.72, -Math.PI * 0.52);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.14)";
      ctx.lineWidth = 3;
      ctx.stroke();

      // Secondary lower glass bounce glint
      ctx.beginPath();
      ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 14, Math.PI * 0.18, Math.PI * 0.34);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
      ctx.lineWidth = 3;
      ctx.stroke();

      ctx.restore();

      // 5. Dual-Ring Precision Metallic Bezel
      ctx.beginPath();
      ctx.arc(DRUM_CX, DRUM_CY, DRUM_R + 2, 0, Math.PI * 2);
      const bezelGrad = ctx.createLinearGradient(
        DRUM_CX - DRUM_R,
        DRUM_CY - DRUM_R,
        DRUM_CX + DRUM_R,
        DRUM_CY + DRUM_R
      );
      if (currentPhase === "revealed") {
        bezelGrad.addColorStop(0, "#FEF3C7");
        bezelGrad.addColorStop(0.5, "#F59E0B");
        bezelGrad.addColorStop(1, "#92400E");
      } else if (currentPhase === "spinning") {
        bezelGrad.addColorStop(0, "#F8FAFC");
        bezelGrad.addColorStop(0.5, accentRef.current);
        bezelGrad.addColorStop(1, "#334155");
      } else {
        bezelGrad.addColorStop(0, "#CBD5E1");
        bezelGrad.addColorStop(0.45, "#64748B");
        bezelGrad.addColorStop(1, "#1E293B");
      }
      ctx.strokeStyle = bezelGrad;
      ctx.lineWidth = 6.5;
      ctx.stroke();

      // Subtle inner brass hairline trim
      ctx.beginPath();
      ctx.arc(DRUM_CX, DRUM_CY, DRUM_R - 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = "rgba(251, 191, 36, 0.35)";
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // 6. Velvet Presentation Cradle & Spotlight Pedestal
      const cradleY = 418;
      // Pedestal cup
      ctx.beginPath();
      ctx.ellipse(DRUM_CX, cradleY + 8, 52, 11, 0, 0, Math.PI * 2);
      ctx.fillStyle = "#1E293B";
      ctx.fill();
      ctx.strokeStyle =
        currentPhase === "revealed"
          ? "rgba(251, 191, 36, 0.7)"
          : "rgba(148, 163, 184, 0.28)";
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Soft spotlight beam when winning sphere is extracted/revealed
      if (currentPhase === "extracting" || currentPhase === "revealed") {
        const t = currentPhase === "revealed" ? 1 : extractProgressRef.current;
        const ease = 1 - Math.pow(1 - t, 3);
        const startY = DRUM_CY + DRUM_R + 4;
        const endY = 398;
        const ballY = startY + (endY - startY) * ease;
        const pulse = currentPhase === "revealed" ? Math.sin(timeMs * 0.004) * 1.2 : 0;
        const ballR = 16 + 13 * ease;

        // Warm broadcast aura behind the golden winning sphere
        const halo = ctx.createRadialGradient(
          DRUM_CX,
          ballY,
          4,
          DRUM_CX,
          ballY,
          ballR * 2.5 + pulse * 3
        );
        halo.addColorStop(0, "rgba(251, 191, 36, 0.58)");
        halo.addColorStop(0.5, "rgba(245, 158, 11, 0.18)");
        halo.addColorStop(1, "rgba(245, 158, 11, 0)");
        ctx.fillStyle = halo;
        ctx.beginPath();
        ctx.arc(DRUM_CX, ballY, ballR * 2.5 + pulse * 3, 0, Math.PI * 2);
        ctx.fill();

        // Master Gold Sphere — pure luxury 3D sphere, zero cramped numbers
        drawStudioSphere(DRUM_CX, ballY, ballR, "#FEF3C7", "#F59E0B", "#78350F", true);
      }

      // 7. Celebratory Confetti Particles
      for (const c of confettiRef.current) {
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.globalAlpha = Math.max(0, Math.min(1, c.life));
        ctx.fillStyle = c.color;
        ctx.fillRect(-c.w / 2, -c.h / 2, c.w, c.h);
        ctx.restore();
      }

      // 8. Dramatic Broadcast 3-2-1 Countdown Overlay during final 3 seconds
      const cd = countdownRef.current;
      if (currentPhase === "spinning" && cd !== null) {
        const elapsedSinceTick = Math.min(
          1,
          Math.max(0, (timeMs - countdownChangedAtRef.current) / 900)
        );
        const popScale = 1.18 - elapsedSinceTick * 0.22;
        const ringR = 54 + elapsedSinceTick * 38;
        const ringAlpha = Math.max(0, 0.72 * (1 - elapsedSinceTick));

        ctx.save();
        ctx.translate(DRUM_CX, DRUM_CY);

        // Expanding golden tension ring
        ctx.beginPath();
        ctx.arc(0, 0, ringR, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(251, 191, 36, ${ringAlpha.toFixed(2)})`;
        ctx.lineWidth = 3.5;
        ctx.stroke();

        // Frosted dark lens disc for 4.5:1+ contrast over spinning spheres
        ctx.beginPath();
        ctx.arc(0, 0, 52, 0, Math.PI * 2);
        ctx.fillStyle = "rgba(5, 9, 20, 0.74)";
        ctx.fill();
        ctx.strokeStyle = "rgba(251, 191, 36, 0.8)";
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.scale(popScale, popScale);
        ctx.fillStyle = "#FEF3C7";
        ctx.font = "900 62px ui-monospace, SFMono-Regular, system-ui, sans-serif";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(String(cd), 0, 3);
        ctx.restore();
      }

      ctx.restore();
    };

    const tick = (now: number) => {
      const dt = Math.min(0.035, Math.max(0.004, (now - lastTs) / 1000));
      lastTs = now;
      if (!prefersReducedMotion) {
        stepPhysics(dt, now);
      }
      renderFrame(now);
      rafId = window.requestAnimationFrame(tick);
    };

    renderFrame(performance.now());
    if (!prefersReducedMotion) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [balls]);

  return (
    <div
      data-testid="bolillero-stage"
      className={cn(
        "relative w-full overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl",
        className
      )}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-auto block aspect-[680/480]"
        aria-label="Bolillero físico profesional de sorteos"
      />
    </div>
  );
}
