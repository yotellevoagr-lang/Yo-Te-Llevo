"use client";

import React, { useEffect, useRef, useState } from "react";
import { Eye, ShieldCheck, AlertCircle, CheckCircle2 } from "lucide-react";
import { ValiMascotSvg } from "./vali-mascot-svg";
import {
  getValiAuthReaction,
  type ValiAuthField,
} from "@/lib/vali-bot-utils";
import {
  clamp,
  computeAuthScrollStageOffset,
  computeTypingLookVector,
  getValiPetQuip,
} from "@/lib/vali-physics-utils";
import { cn } from "@/lib/utils";

export interface ValiAuthStatusPulse {
  type: "error" | "success";
  seq: number;
}

interface ValiAuthBuddyProps {
  tab: "login" | "register";
  activeField: ValiAuthField;
  showPassword: boolean;
  justHidPassword: boolean;
  inputLength: number;
  privacyCycle: number;
  statusPulse?: ValiAuthStatusPulse | null;
  /**
   * "sidebar" — Large sticky side-stage on desktop that glides & spins wheels with page scroll.
   * "compact" — Slim sticky horizontal dock for mobile (< lg) so Vali stays visible over long forms.
   */
  variant?: "sidebar" | "compact";
}

const PEEK_QUIPS = [
  "¡Eh! ¡Solo espiaba si ya terminaste, te juro que no leí nada!",
  "¡Ups, me descubriste! Ya me tapo los dos ojos otra vez, palabra de valija.",
  "¡Prometo que vi borroso! Volviendo al modo privacidad total...",
];

const FIELD_Y_BIAS: Record<ValiAuthField, number> = {
  idle: 0,
  username: -0.32,
  name: -0.14,
  dni: 0.08,
  email: 0.28,
  identifier: -0.08,
  password: 0.42,
  error: 0,
  success: -0.1,
};

export function ValiAuthBuddy({
  tab,
  activeField,
  showPassword,
  justHidPassword,
  inputLength,
  privacyCycle,
  statusPulse,
  variant = "sidebar",
}: ValiAuthBuddyProps) {
  const stageRef = useRef<HTMLButtonElement>(null);
  const [pointerLook, setPointerLook] = useState({ x: 0, y: 0 });
  const [scrollGlide, setScrollGlide] = useState({ progress: 0, translateY: 0, wheelAngle: 0 });
  const [peekOneEye, setPeekOneEye] = useState(false);
  const [peekCount, setPeekCount] = useState(0);
  const [giggleActive, setGiggleActive] = useState(false);
  const [petCount, setPetCount] = useState(0);
  const [activeStatus, setActiveStatus] = useState<"error" | "success" | null>(null);

  const peekTimerRef = useRef<number | null>(null);
  const giggleTimerRef = useRef<number | null>(null);
  const statusTimerRef = useRef<number | null>(null);

  // Smooth Max-the-Tax-Yeti cursor tracking relative to Vali's circular medallion
  useEffect(() => {
    let rafId = 0;
    let targetX = 0;
    let targetY = 0;
    let currentX = 0;
    let currentY = 0;
    let running = false;

    const tick = () => {
      currentX += (targetX - currentX) * 0.18;
      currentY += (targetY - currentY) * 0.18;
      setPointerLook({ x: currentX, y: currentY });

      if (Math.abs(targetX - currentX) > 0.008 || Math.abs(targetY - currentY) > 0.008) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        running = false;
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      const el = stageRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      targetX = clamp((e.clientX - cx) / 280, -1, 1);
      targetY = clamp((e.clientY - cy) / 240, -1, 1);

      if (!running) {
        running = true;
        rafId = window.requestAnimationFrame(tick);
      }
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onPointerMove);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Scroll-linked glide + rolling wheel spin on desktop side stage
  useEffect(() => {
    if (variant !== "sidebar") return;

    const updateScroll = () => {
      const maxScroll = Math.max(
        1,
        document.documentElement.scrollHeight - window.innerHeight
      );
      const next = computeAuthScrollStageOffset({
        scrollY: window.scrollY,
        maxScroll,
        maxOffsetPx: 54,
      });
      setScrollGlide(next);
    };

    updateScroll();
    window.addEventListener("scroll", updateScroll, { passive: true });
    window.addEventListener("resize", updateScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", updateScroll);
      window.removeEventListener("resize", updateScroll);
    };
  }, [variant, tab]);

  // Reset one-eye peek whenever password is hidden
  useEffect(() => {
    if (!showPassword) {
      setPeekOneEye(false);
      if (peekTimerRef.current) {
        window.clearTimeout(peekTimerRef.current);
        peekTimerRef.current = null;
      }
    }
  }, [showPassword]);

  // React to auth error (head shake) or success (celebratory hop)
  useEffect(() => {
    if (!statusPulse) return;
    if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    setActiveStatus(statusPulse.type);
    statusTimerRef.current = window.setTimeout(() => {
      setActiveStatus(null);
    }, statusPulse.type === "error" ? 2600 : 2200);
  }, [statusPulse]);

  useEffect(() => {
    return () => {
      if (peekTimerRef.current) window.clearTimeout(peekTimerRef.current);
      if (giggleTimerRef.current) window.clearTimeout(giggleTimerRef.current);
      if (statusTimerRef.current) window.clearTimeout(statusTimerRef.current);
    };
  }, []);

  const reaction = getValiAuthReaction({
    tab,
    activeField,
    showPassword,
    justHidPassword,
    inputLength,
    privacyCycle,
  });

  const isTypingField =
    !reaction.coverEyes &&
    activeField !== "idle" &&
    activeField !== "password";

  const typingLook = isTypingField ? computeTypingLookVector(inputLength) : null;

  // On desktop sidebar (left of form), Vali angles her head rightwards toward the form inputs while reading!
  const lookX = reaction.coverEyes
    ? peekOneEye
      ? 0.42
      : -0.42
    : activeField === "password"
      ? -0.32
      : typingLook
        ? variant === "sidebar"
          ? clamp(0.45 + typingLook.x * 0.45, 0.1, 0.96)
          : typingLook.x
        : pointerLook.x;

  const lookY = reaction.coverEyes
    ? peekOneEye
      ? 0.18
      : -0.2
    : activeField === "password"
      ? -0.22
      : typingLook
        ? variant === "sidebar"
          ? clamp(FIELD_Y_BIAS[activeField] ?? 0.12, -0.5, 0.65)
          : typingLook.y
        : pointerLook.y;

  const triggerPeekEasterEgg = () => {
    if (!reaction.coverEyes) return;
    if (peekTimerRef.current) window.clearTimeout(peekTimerRef.current);
    setPeekOneEye(true);
    setPeekCount((c) => c + 1);
    peekTimerRef.current = window.setTimeout(() => {
      setPeekOneEye(false);
    }, 2400);
  };

  const handleMedallionClick = () => {
    if (reaction.coverEyes) {
      triggerPeekEasterEgg();
      return;
    }
    if (giggleTimerRef.current) window.clearTimeout(giggleTimerRef.current);
    setGiggleActive(true);
    setPetCount((c) => c + 1);
    giggleTimerRef.current = window.setTimeout(() => {
      setGiggleActive(false);
    }, 1700);
  };

  const effectiveMood = reaction.coverEyes
    ? "privacy"
    : activeStatus === "error"
      ? "error"
      : activeStatus === "success"
        ? "celebrating"
        : giggleActive
          ? "giggle"
          : reaction.mood;

  const badgeLabel = reaction.coverEyes
    ? peekOneEye
      ? "Espiando 1%"
      : reaction.badgeLabel
    : activeStatus === "error"
      ? "Revisá tus datos"
      : activeStatus === "success"
        ? "¡A bordo!"
        : giggleActive
          ? "¡Cosquillas!"
          : reaction.badgeLabel;

  const displayMessage = reaction.coverEyes
    ? peekOneEye
      ? PEEK_QUIPS[(peekCount - 1 + PEEK_QUIPS.length) % PEEK_QUIPS.length]
      : reaction.message
    : activeStatus === "error"
      ? "¡Uy! Algo no coincidió en tu pasaporte. Revisá los datos y probamos de nuevo."
      : activeStatus === "success"
        ? "¡Pasaporte aprobado! ¡Abrochate el cinturón que despegamos!"
        : giggleActive
          ? getValiPetQuip(petCount)
          : reaction.message;

  const wheelAngle = (lookX * 32 + scrollGlide.wheelAngle) % 360;

  if (variant === "compact") {
    return (
      <div
        data-vali-auth-privacy={reaction.coverEyes ? "true" : "false"}
        data-vali-auth-mood={effectiveMood}
        data-vali-auth-peek={peekOneEye ? "true" : "false"}
        data-vali-auth-look-x={lookX.toFixed(2)}
        className={cn(
          "flex items-center gap-3 rounded-2xl border px-3 py-2 backdrop-blur-md transition-colors duration-300 shadow-sm",
          reaction.coverEyes
            ? "border-amber-400/60 bg-amber-50/95 dark:bg-amber-950/90"
            : activeStatus === "error"
              ? "border-rose-400/60 bg-rose-50/95 dark:bg-rose-950/90"
              : activeStatus === "success"
                ? "border-emerald-400/60 bg-emerald-50/95 dark:bg-emerald-950/90"
                : "border-border/80 bg-card/95"
        )}
      >
        <button
          ref={stageRef}
          type="button"
          onClick={handleMedallionClick}
          aria-label={
            reaction.coverEyes
              ? "Vali en modo privacidad. Tocá para ver su reacción."
              : "Vali interactiva. Tocá para saludarla."
          }
          className={cn(
            "relative h-12 w-12 shrink-0 rounded-full overflow-hidden border transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary",
            reaction.coverEyes
              ? "border-amber-400 bg-gradient-to-b from-amber-100 to-orange-100 dark:from-amber-900 dark:to-slate-900"
              : "border-primary/30 bg-gradient-to-b from-sky-100 to-indigo-100 dark:from-slate-800 dark:to-slate-950"
          )}
        >
          <div className="flex h-full w-full items-end justify-center pb-0.5">
            <ValiMascotSvg
              size={46}
              mood={effectiveMood}
              lookX={lookX}
              lookY={lookY}
              wheelAngle={wheelAngle}
              coverEyes={reaction.coverEyes}
              peekOneEye={peekOneEye}
              shake={activeStatus === "error"}
              hop={activeStatus === "success" || giggleActive}
              animateFloat={!reaction.coverEyes && activeStatus !== "error"}
            />
          </div>
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold">
            {reaction.coverEyes ? (
              peekOneEye ? (
                <Eye className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300 shrink-0" />
              )
            ) : activeStatus === "error" ? (
              <AlertCircle className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400 shrink-0" />
            ) : activeStatus === "success" ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
            ) : null}
            <span
              className={cn(
                "truncate",
                reaction.coverEyes
                  ? "text-amber-900 dark:text-amber-200"
                  : activeStatus === "error"
                    ? "text-rose-700 dark:text-rose-300"
                    : activeStatus === "success"
                      ? "text-emerald-700 dark:text-emerald-300"
                      : "text-primary"
              )}
            >
              Vali · {badgeLabel}
            </span>
          </div>
          <p
            key={`${effectiveMood}-${peekOneEye}-${privacyCycle}-${petCount}-${tab}-${activeField}`}
            className="text-xs leading-snug text-foreground/90 line-clamp-2"
          >
            {displayMessage}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div
      data-vali-auth-privacy={reaction.coverEyes ? "true" : "false"}
      data-vali-auth-mood={effectiveMood}
      data-vali-auth-peek={peekOneEye ? "true" : "false"}
      data-vali-auth-look-x={lookX.toFixed(2)}
      data-vali-scroll-y={Math.round(scrollGlide.translateY)}
      style={{
        transform: `translate3d(0, ${scrollGlide.translateY.toFixed(1)}px, 0)`,
      }}
      className="relative flex flex-col items-center gap-4 transition-transform duration-150 ease-out will-change-transform"
    >
      {/* Max-the-Tax-Yeti inspired circular interactive sky-horizon stage */}
      <button
        ref={stageRef}
        type="button"
        onClick={handleMedallionClick}
        onMouseEnter={() => {
          if (reaction.coverEyes && !peekOneEye) {
            triggerPeekEasterEgg();
          }
        }}
        aria-label={
          reaction.coverEyes
            ? "Vali en modo privacidad. Tocá para ver su reacción."
            : "Vali interactiva. Tocá para saludarla."
        }
        className={cn(
          "group relative h-36 w-36 xl:h-40 xl:w-40 rounded-full overflow-hidden border-2 transition-all duration-300 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/70 cursor-pointer",
          reaction.coverEyes
            ? "border-amber-300 shadow-2xl shadow-amber-500/25 bg-gradient-to-b from-amber-100 via-amber-50 to-orange-100"
            : activeStatus === "error"
              ? "border-rose-300 shadow-2xl shadow-rose-500/25 bg-gradient-to-b from-rose-100 via-rose-50 to-slate-100"
              : activeStatus === "success"
                ? "border-emerald-300 shadow-2xl shadow-emerald-500/25 bg-gradient-to-b from-emerald-100 via-teal-50 to-sky-100"
                : "border-white/40 hover:border-white/70 shadow-2xl shadow-slate-950/50 bg-gradient-to-b from-sky-100 via-blue-50 to-indigo-100"
        )}
      >
        {/* Subtle scenic horizon hills & drifting cloud inside medallion */}
        <svg
          viewBox="0 0 128 128"
          aria-hidden="true"
          className="absolute inset-0 h-full w-full pointer-events-none"
        >
          <circle
            cx="96"
            cy="28"
            r="13"
            fill={reaction.coverEyes ? "#f59e0b" : "#fbbf24"}
            fillOpacity={reaction.coverEyes ? "0.38" : "0.3"}
          />
          <path
            d="M16 38C16 34.8 18.6 32.5 21.8 32.5C22.9 29.8 25.5 28 28.6 28C32.4 28 35.6 30.8 36 34.4C38.4 34.7 40.2 36.6 40.2 39C40.2 41.5 38.2 43.5 35.6 43.5H20.8C18.1 43.5 16 41.2 16 38Z"
            fill="#ffffff"
            fillOpacity="0.7"
          />
          <path
            d="M-6 104C22 92 106 92 134 104V132H-6V104Z"
            fill="currentColor"
            className={cn(
              "transition-colors duration-300",
              reaction.coverEyes ? "text-amber-300/60" : "text-primary/15"
            )}
          />
        </svg>

        {/* Vali 2.5D Yeti-Rig character centered on the horizon */}
        <div className="relative z-10 flex h-full w-full items-end justify-center pb-1.5 transition-transform duration-200 group-hover:scale-[1.03]">
          <ValiMascotSvg
            size={134}
            mood={effectiveMood}
            lookX={lookX}
            lookY={lookY}
            wheelAngle={wheelAngle}
            leanDeg={lookX * 3.5}
            coverEyes={reaction.coverEyes}
            peekOneEye={peekOneEye}
            shake={activeStatus === "error"}
            hop={activeStatus === "success" || giggleActive}
            animateFloat={!reaction.coverEyes && activeStatus !== "error"}
          />
        </div>
      </button>

      {/* Frosted glass dialogue card over dark editorial backdrop */}
      <div
        className={cn(
          "relative w-full max-w-sm rounded-2xl border px-5 py-3.5 text-center backdrop-blur-md transition-all duration-300",
          reaction.coverEyes
            ? "border-amber-300/50 bg-amber-950/75 text-amber-50 shadow-xl"
            : activeStatus === "error"
              ? "border-rose-300/50 bg-rose-950/75 text-rose-50 shadow-xl"
              : activeStatus === "success"
                ? "border-emerald-300/50 bg-emerald-950/75 text-emerald-50 shadow-xl"
                : "border-white/20 bg-slate-950/65 text-white shadow-xl"
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            "absolute -top-1.5 left-1/2 -translate-x-1/2 h-3 w-3 rotate-45 border-l border-t",
            reaction.coverEyes
              ? "border-amber-300/50 bg-amber-950"
              : activeStatus === "error"
                ? "border-rose-300/50 bg-rose-950"
                : activeStatus === "success"
                  ? "border-emerald-300/50 bg-emerald-950"
                  : "border-white/20 bg-slate-950"
          )}
        />

        <div className="relative z-10 flex flex-col items-center gap-1.5">
          <div className="flex items-center gap-1.5 text-xs font-semibold tracking-wide">
            {reaction.coverEyes ? (
              peekOneEye ? (
                <Eye className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              ) : (
                <ShieldCheck className="w-3.5 h-3.5 text-amber-300 shrink-0" />
              )
            ) : activeStatus === "error" ? (
              <AlertCircle className="w-3.5 h-3.5 text-rose-300 shrink-0" />
            ) : activeStatus === "success" ? (
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-300 shrink-0" />
            ) : null}
            <span
              className={cn(
                reaction.coverEyes
                  ? "text-amber-300"
                  : activeStatus === "error"
                    ? "text-rose-300"
                    : activeStatus === "success"
                      ? "text-emerald-300"
                      : "text-white/80"
              )}
            >
              Vali · {badgeLabel}
            </span>
          </div>

          <p
            key={`${effectiveMood}-${peekOneEye}-${privacyCycle}-${petCount}-${tab}-${activeField}`}
            className="text-sm leading-relaxed text-white/95 font-medium ytl-pop-in"
          >
            {displayMessage}
          </p>

          {reaction.coverEyes && !peekOneEye && (
            <p className="text-[11px] text-amber-200/80">
              Tocá a Vali si dudás de que no esté espiando
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
