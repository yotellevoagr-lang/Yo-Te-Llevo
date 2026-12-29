"use client";

import React, { useId } from "react";
import { cn } from "@/lib/utils";
import type { ValiMood, ValiOutfit } from "@/lib/client-experience-utils";

export interface ValiMascotSvgProps {
  mood?: ValiMood | "giggle" | "error";
  outfit?: ValiOutfit;
  size?: number;
  /** Legacy pixel eye offset (automatically converted to normalized look vector if lookX/lookY omitted) */
  eyeOffset?: { x: number; y: number };
  /** Normalized 2.5D Yeti-style head/face/eye look vector (-1 to +1) */
  lookX?: number;
  lookY?: number;
  /** True wheel rotation angle in degrees (driven by rolling physics!) */
  wheelAngle?: number;
  /** Dynamic body lean in degrees while rolling */
  leanDeg?: number;
  /** Dynamic Pixar squash & stretch */
  squashX?: number;
  squashY?: number;
  /** Speed intensity (0..1) for subtle rolling motion trails */
  speedRatio?: number;
  /** Iconic Yeti privacy pose: articulated arms cover eyes tightly */
  coverEyes?: boolean;
  /** Playful Easter egg: lowers left mitten slightly to peek one eye while covering! */
  peekOneEye?: boolean;
  /** Triggers playful Yeti head-shake on auth error */
  shake?: boolean;
  /** Triggers celebratory hop */
  hop?: boolean;
  className?: string;
  animateFloat?: boolean;
}

function clampVal(v: number, min: number, max: number) {
  return Math.max(min, Math.min(max, v));
}

/**
 * "Vali" 2.0 — Articulated 2.5D Studio Character Rig inspired by Max the Tax Yeti.
 * Features depth-layered head/body parallax, expressive floating eyebrows, glossy dual-catchlight
 * tracking eyes, articulated leather-strap arms & cream mittens (waving, anticipating, celebrating,
 * covering eyes for password privacy, and peeking one eye!), and physics-driven spinning 4-spoke wheels.
 */
export const ValiMascotSvg = React.memo(function ValiMascotSvg({
  mood = "waving",
  outfit = "default",
  size = 76,
  eyeOffset,
  lookX,
  lookY,
  wheelAngle = 0,
  leanDeg = 0,
  squashX = 1,
  squashY = 1,
  speedRatio = 0,
  coverEyes = false,
  peekOneEye = false,
  shake = false,
  hop = false,
  className,
  animateFloat = true,
}: ValiMascotSvgProps) {
  const uid = useId().replace(/:/g, "");
  const bodyGradId = `valiBody_${uid}`;
  const rimGradId = `valiRim_${uid}`;
  const glossId = `valiGloss_${uid}`;
  const leatherId = `valiLeather_${uid}`;
  const handleChromeId = `valiChrome_${uid}`;
  const brassId = `valiBrass_${uid}`;
  const facePlateId = `valiFacePlate_${uid}`;

  // Resolve normalized -1..+1 look vector
  const nx = clampVal(
    lookX !== undefined ? lookX : eyeOffset ? eyeOffset.x / 2.2 : 0,
    -1,
    1
  );
  const ny = clampVal(
    lookY !== undefined ? lookY : eyeOffset ? eyeOffset.y / 1.8 : 0,
    -1,
    1
  );

  const isPrivacy = coverEyes || mood === "privacy";
  const isDizzy = !isPrivacy && mood === "dizzy";
  const isSleeping = !isPrivacy && mood === "sleeping";
  const isRelieved = !isPrivacy && mood === "relieved";
  const isPeeking = !isPrivacy && mood === "peeking";
  const isGiggle = !isPrivacy && mood === "giggle";
  const isError = !isPrivacy && mood === "error";
  const isDancing = !isPrivacy && !isSleeping && mood === "dancing";
  const isThinking = !isPrivacy && !isSleeping && mood === "thinking";
  const isLove = !isPrivacy && !isSleeping && mood === "love";
  const isSpinning = !isPrivacy && !isSleeping && mood === "spin";
  const isTornado = !isPrivacy && !isSleeping && mood === "tornado";
  const isHiding = !isPrivacy && !isSleeping && mood === "hiding";
  const isSneaking = !isPrivacy && !isSleeping && mood === "sneaking";
  const isSurprised = !isPrivacy && !isSleeping && mood === "surprised";
  const isLaughing = !isPrivacy && !isSleeping && mood === "laughing";
  const isProud = !isPrivacy && !isSleeping && mood === "proud";
  const isShy = !isPrivacy && !isSleeping && mood === "shy";
  const isShivering = !isPrivacy && !isSleeping && mood === "shivering";
  const isGrabbing = !isPrivacy && !isSleeping && mood === "grabbing";
  const isBackflip = !isPrivacy && !isSleeping && mood === "backflip";
  const isMoonwalk = !isPrivacy && !isSleeping && mood === "moonwalk";
  const isConfetti = !isPrivacy && !isSleeping && mood === "confetti";
  const isFlying = !isPrivacy && !isSleeping && mood === "superhero_fly";
  const isJuggling = !isPrivacy && !isSleeping && mood === "juggling";
  const isKarate = !isPrivacy && !isSleeping && mood === "karate";
  const isGuitar = !isPrivacy && !isSleeping && mood === "guitar_solo";
  const isMate = !isPrivacy && !isSleeping && mood === "mate_sip";
  const isSelfie = !isPrivacy && !isSleeping && mood === "selfie";
  const isParachute = !isPrivacy && !isSleeping && mood === "parachute";
  const isRocket = !isPrivacy && !isSleeping && mood === "rocket_boost";
  const isMeditate = !isPrivacy && !isSleeping && mood === "meditate";
  const isSneeze = !isPrivacy && !isSleeping && mood === "sneeze";
  const isTango = !isPrivacy && !isSleeping && mood === "tango_spin";
  const isSurfing = !isPrivacy && !isSleeping && mood === "surfing";
  const isSkiing = !isPrivacy && !isSleeping && mood === "skiing";
  const isPaperPlane = !isPrivacy && !isSleeping && mood === "paper_plane";
  const isMapCheck = !isPrivacy && !isSleeping && mood === "map_check";
  const isSalute = !isPrivacy && !isSleeping && mood === "salute";
  const isRofl = !isPrivacy && !isSleeping && mood === "rofl";
  const isYawn = !isPrivacy && !isSleeping && mood === "yawn";
  const isJumpScare = !isPrivacy && !isSleeping && mood === "jump_scare";
  const isPout = !isPrivacy && !isSleeping && mood === "pout";
  const isApplause = !isPrivacy && !isSleeping && mood === "applause";
  const isHiccup = !isPrivacy && !isSleeping && mood === "hiccup";
  const isUmbrella = !isPrivacy && !isSleeping && mood === "umbrella_rain";
  const isMagic = !isPrivacy && !isSleeping && mood === "magic_trick";
  const isNinja = !isPrivacy && !isSleeping && mood === "ninja_poof";
  const isSkateboard = !isPrivacy && !isSleeping && mood === "skateboard";
  const isBubbles = !isPrivacy && !isSleeping && mood === "bubbles";
  const isDj = !isPrivacy && !isSleeping && mood === "dj_beat";
  const isLowBattery = !isPrivacy && !isSleeping && mood === "low_battery";
  const isPaparazzi = !isPrivacy && !isSleeping && mood === "paparazzi";
  const isCelebrating =
    !isPrivacy &&
    !isDizzy &&
    !isSleeping &&
    (mood === "celebrating" ||
      mood === "excited" ||
      isGiggle ||
      isDancing ||
      isLove ||
      isSpinning ||
      isLaughing ||
      isProud ||
      isConfetti ||
      isGuitar ||
      isSelfie ||
      isApplause ||
      isRofl ||
      isDj ||
      isMagic);
  const isWaving = !isPrivacy && !isDizzy && !isSleeping && mood === "waving";
  const isRolling = !isPrivacy && !isSleeping && (mood === "rolling" || speedRatio > 0.22);

  // 2.5D Parallax offsets (Yeti head-turn illusion!)
  const backShiftX = isSleeping ? 0 : -nx * 2.8;
  const backShiftY = isSleeping ? 1.5 : -ny * 1.4;
  const bodyShiftX = isSleeping ? 0 : nx * 1.8;
  const bodyTilt = isSleeping ? -3 : isThinking ? -6 : isShy ? 4 : isHiding ? -5 : clampVal(nx * 4.5 + leanDeg, -18, 18);
  const faceShiftX = isSleeping ? 0 : (isPrivacy ? (peekOneEye ? 1.5 : -2.8) : isThinking ? -2.2 : isSneaking ? 4.2 : isHiding ? 3.5 : nx * 6.8);
  const faceShiftY = isSleeping ? 2.6 : (isPrivacy ? -1.2 : isThinking ? -2.4 : isSurprised ? -2.2 : ny * 4.4);
  const pupilX = clampVal(isPrivacy && peekOneEye ? 1.4 : isThinking ? -2.2 : isSneaking ? 3.2 : isHiding ? 2.8 : nx * 3.8, -4.0, 4.0);
  const pupilY = clampVal(isPrivacy && peekOneEye ? 0.8 : isThinking ? -2.4 : isShy ? 1.6 : ny * 2.9, -3.1, 3.1);

  const leftArmPose = isPrivacy
    ? peekOneEye
      ? "translate(15px, -8px) rotate(-14deg)"
      : "translate(26px, -23px) rotate(-20deg)"
    : isSurprised
      ? "translate(-6px, -28px) rotate(52deg)"
      : isDancing || isTornado
        ? "translate(-5px, -25px) rotate(48deg)"
        : isCelebrating
          ? "translate(-3px, -22px) rotate(36deg)"
          : isThinking || isShy
            ? "translate(12px, -12px) rotate(-18deg)"
            : isPeeking || isHiding
              ? "translate(11px, -6px) rotate(-14deg)"
              : `translate(${nx * 1.2}px, ${isRolling ? -2 : 0}px) rotate(${clampVal(-leanDeg * 0.8, -14, 14)}deg)`;

  const rightArmPose = isPrivacy
    ? "translate(-26px, -23px) rotate(20deg)"
    : isSurprised
      ? "translate(6px, -28px) rotate(-52deg)"
      : isDancing || isTornado
        ? "translate(5px, -25px) rotate(-48deg)"
        : isCelebrating
          ? "translate(3px, -22px) rotate(-36deg)"
          : isWaving
            ? "translate(4px, -20px) rotate(-42deg)"
            : isPeeking || isHiding
              ? "translate(-11px, -6px) rotate(14deg)"
              : `translate(${nx * 1.2}px, ${isRolling ? -2 : 0}px) rotate(${clampVal(-leanDeg * 0.8, -14, 14)}deg)`;

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 140 144"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role="img"
      aria-label={
        isPrivacy
          ? "Vali tapándose los ojos para respetar tu privacidad"
          : "Vali, la valija viajera de YO TE LLEVO"
      }
      data-vali-mood={isPrivacy ? (peekOneEye ? "privacy-peek" : "privacy") : mood}
      data-vali-outfit={outfit}
      className={cn(
        "select-none overflow-visible",
        isSpinning && "ytl-vali-spin",
        isTornado && "ytl-vali-tornado",
        isBackflip && "ytl-vali-backflip",
        className
      )}
      style={
        !isSpinning && !isTornado && !isBackflip && !isSleeping && !isRolling
          ? {
              transform: `perspective(260px) rotateY(${clampVal(nx * 12, -14, 14)}deg) rotateX(${clampVal(-ny * 8, -10, 10)}deg)`,
              transition: "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)",
              transformStyle: "preserve-3d",
            }
          : { transformStyle: "preserve-3d" }
      }
    >
      <defs>
        <linearGradient id={bodyGradId} x1="26" y1="34" x2="114" y2="122" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="color-mix(in srgb, hsl(var(--primary)) 92%, #ffffff)" />
          <stop offset="52%" stopColor="hsl(var(--primary))" />
          <stop offset="100%" stopColor="color-mix(in srgb, hsl(var(--primary)) 68%, #1e1b4b)" />
        </linearGradient>
        <linearGradient id={rimGradId} x1="24" y1="36" x2="116" y2="118" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="rgba(255,255,255,0.65)" />
          <stop offset="50%" stopColor="rgba(255,255,255,0.16)" />
          <stop offset="100%" stopColor="rgba(15,23,42,0.35)" />
        </linearGradient>
        <linearGradient id={glossId} x1="34" y1="36" x2="88" y2="76" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.44" />
          <stop offset="65%" stopColor="#ffffff" stopOpacity="0.08" />
          <stop offset="100%" stopColor="#ffffff" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={leatherId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#d97706" />
          <stop offset="48%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
        <linearGradient id={handleChromeId} x1="48" y1="10" x2="92" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0%" stopColor="#e2e8f0" />
          <stop offset="45%" stopColor="#64748b" />
          <stop offset="100%" stopColor="#1e293b" />
        </linearGradient>
        <linearGradient id={brassId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="60%" stopColor="#f59e0b" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <radialGradient id={facePlateId} cx="50%" cy="42%" r="55%">
          <stop offset="0%" stopColor="rgba(255,255,255,0.16)" />
          <stop offset="100%" stopColor="rgba(255,255,255,0)" />
        </radialGradient>
      </defs>

      {/* Soft grounded contact shadow */}
      <ellipse
        cx="70"
        cy="134"
        rx={clampVal(34 * squashX, 24, 42)}
        ry="5.5"
        fill="rgba(15, 23, 42, 0.24)"
        className={animateFloat && !isRolling ? "ytl-vali-shadow" : undefined}
      />

      {/* Dynamic rolling dust/wind & sparkle trails when moving fast */}
      {isRolling && (
        <g opacity={clampVal(0.35 + speedRatio * 0.65, 0.4, 0.95)} className="ytl-vali-dust">
          <circle cx={leanDeg >= 0 ? 18 : 122} cy="126" r="3.4" fill="hsl(var(--primary) / 0.35)" />
          <circle cx={leanDeg >= 0 ? 10 : 130} cy="121" r="2.2" fill="hsl(var(--primary) / 0.25)" />
          <path
            d={leanDeg >= 0 ? "M7 104H20M11 112H22" : "M120 104H133M118 112H129"}
            stroke="hsl(var(--primary))"
            strokeWidth="2.4"
            strokeLinecap="round"
            opacity="0.6"
          />
          {speedRatio > 0.28 && (
            <path
              d={
                leanDeg >= 0
                  ? "M13 88L14.6 91.6L18.2 93.2L14.6 94.8L13 98.4L11.4 94.8L7.8 93.2L11.4 91.6L13 88Z"
                  : "M127 88L128.6 91.6L132.2 93.2L128.6 94.8L127 98.4L125.4 94.8L121.8 93.2L125.4 91.6L127 88Z"
              }
              fill="#fbbf24"
              opacity="0.88"
            />
          )}
        </g>
      )}

      {/* Main Articulated Rig Group (float + sleep + dizzy + dance + think + love + spin + shake + hop + physics lean + squash/stretch) */}
      <g
        className={cn(
          animateFloat &&
            !isRolling &&
            !isSleeping &&
            !isDizzy &&
            !isDancing &&
            !isThinking &&
            !isLove &&
            !isSpinning &&
            !isTornado &&
            !isHiding &&
            !isSneaking &&
            !isSurprised &&
            !isLaughing &&
            !isProud &&
            !isShivering &&
            !isGrabbing &&
            !isBackflip &&
            !isMoonwalk &&
            !isConfetti &&
            !isFlying &&
            !isJuggling &&
            !isKarate &&
            !isGuitar &&
            !isMate &&
            !isSelfie &&
            !isParachute &&
            !isRocket &&
            !isMeditate &&
            !isSneeze &&
            "ytl-vali-float",
          isSleeping && "ytl-vali-sleep",
          isDizzy && "ytl-vali-dizzy",
          isDancing && "ytl-vali-dance",
          isThinking && "ytl-vali-think",
          isLove && "ytl-vali-love",
          isHiding && "ytl-vali-hiding",
          isSneaking && "ytl-vali-sneak",
          isSurprised && "ytl-vali-surprised",
          isLaughing && "ytl-vali-laugh",
          isProud && "ytl-vali-proud",
          isShivering && "ytl-vali-shiver",
          isGrabbing && "ytl-vali-grab",
          isMoonwalk && "ytl-vali-moonwalk",
          isConfetti && "ytl-vali-dance",
          isFlying && "ytl-vali-fly",
          isJuggling && "ytl-vali-juggle",
          isKarate && "ytl-vali-karate",
          isGuitar && "ytl-vali-guitar",
          isMate && "ytl-vali-mate",
          isSelfie && "ytl-vali-selfie",
          isParachute && "ytl-vali-parachute",
          isRocket && "ytl-vali-rocket",
          isMeditate && "ytl-vali-meditate",
          isSneeze && "ytl-vali-sneeze",
          isTango && "ytl-vali-tango",
          isSurfing && "ytl-vali-surfing",
          isSkiing && "ytl-vali-skiing",
          isPaperPlane && "ytl-vali-paper-plane",
          isMapCheck && "ytl-vali-map-check",
          isSalute && "ytl-vali-salute",
          isRofl && "ytl-vali-rofl",
          isYawn && "ytl-vali-yawn",
          isJumpScare && "ytl-vali-jump-scare",
          isPout && "ytl-vali-pout",
          isApplause && "ytl-vali-applause",
          isHiccup && "ytl-vali-hiccup",
          isUmbrella && "ytl-vali-umbrella",
          isMagic && "ytl-vali-magic",
          isNinja && "ytl-vali-ninja",
          isSkateboard && "ytl-vali-skateboard",
          isBubbles && "ytl-vali-bubbles",
          isDj && "ytl-vali-dj",
          isLowBattery && "ytl-vali-low-battery",
          isPaparazzi && "ytl-vali-paparazzi",
          shake && "ytl-vali-shake",
          hop && "ytl-vali-hop"
        )}
        style={{ transformOrigin: "70px 104px" }}
      >
        <g
          style={{
            transform: `translate(${bodyShiftX}px, 0px) rotate(${bodyTilt}deg) scale(${squashX}, ${squashY})`,
            transformOrigin: "70px 124px",
            transition: isRolling ? "none" : "transform 180ms cubic-bezier(0.22, 1, 0.36, 1)",
          }}
        >
          {/* BACK DEPTH LAYER: Brushed-Chrome Telescopic Handle + Boarding Pass Tag */}
          <g
            style={{
              transform: `translate(${backShiftX}px, ${backShiftY}px)`,
              transition: isRolling ? "none" : "transform 160ms ease-out",
            }}
          >
            {/* Inner chrome rail shadow */}
            <path
              d="M52 38V19C52 15.1 55.1 12 59 12H81C84.9 12 88 15.1 88 19V38"
              stroke={`url(#${handleChromeId})`}
              strokeWidth="6.2"
              strokeLinecap="round"
            />
            <path
              d="M53 35V19C53 16.2 55.2 14 58 14H82"
              stroke="rgba(255,255,255,0.45)"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
            {/* Sculpted ergonomic handle grip */}
            <rect x="55" y="9" width="30" height="8.5" rx="4.25" fill="#0f172a" />
            <rect x="59" y="11.2" width="22" height="2.4" rx="1.2" fill="#64748b" />

            {/* Waving yellow luggage boarding tag */}
            <g className="ytl-vali-tag" style={{ transformOrigin: "88px 25px" }}>
              <line x1="88" y1="24" x2="104" y2="18" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" />
              <g transform="translate(101 10) rotate(14)">
                <rect width="23" height="14" rx="4" fill="#fef3c7" stroke="#d97706" strokeWidth="1.6" />
                <circle cx="5" cy="7" r="1.8" fill="#d97706" />
                <path d="M10 5.2H19M10 8.8H16.5" stroke="#b45309" strokeWidth="1.6" strokeLinecap="round" />
              </g>
            </g>
          </g>

          {/* SPINNING 360° CASTER WHEELS (Real spoke rotation driven by wheelAngle!) */}
          <g>
            {/* Left wheel fork */}
            <rect x="42" y="114" width="11" height="7" rx="3" fill="#334155" />
            <g transform={`translate(47.5 123) rotate(${wheelAngle})`}>
              <circle cx="0" cy="0" r="7.5" fill="#0f172a" stroke="#334155" strokeWidth="1.6" />
              <line x1="-4.5" y1="0" x2="4.5" y2="0" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="0" y1="-4.5" x2="0" y2="4.5" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
              <circle cx="0" cy="0" r="2.2" fill="#e2e8f0" />
            </g>

            {/* Right wheel fork */}
            <rect x="87" y="114" width="11" height="7" rx="3" fill="#334155" />
            <g transform={`translate(92.5 123) rotate(${wheelAngle})`}>
              <circle cx="0" cy="0" r="7.5" fill="#0f172a" stroke="#334155" strokeWidth="1.6" />
              <line x1="-4.5" y1="0" x2="4.5" y2="0" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
              <line x1="0" y1="-4.5" x2="0" y2="4.5" stroke="#94a3b8" strokeWidth="1.6" strokeLinecap="round" />
              <circle cx="0" cy="0" r="2.2" fill="#e2e8f0" />
            </g>
          </g>

          {/* 3D EXTRUDED SIDE BEVEL (shows real suitcase thickness as Vali turns!) */}
          <rect
            x={clampVal(25 - nx * 4.5, 19, 31)}
            y={clampVal(35 - ny * 2.5, 32, 39)}
            width="90"
            height="84"
            rx="22"
            fill="color-mix(in srgb, hsl(var(--primary)) 52%, #0f172a)"
            opacity="0.92"
          />

          {/* MAIN VOLUMETRIC HARDSHELL SUITCASE BODY */}
          <rect
            x="25"
            y="35"
            width="90"
            height="84"
            rx="22"
            fill={`url(#${bodyGradId})`}
            stroke={`url(#${rimGradId})`}
            strokeWidth="2.4"
          />

          {/* Subtle molded suitcase ribs for 3D sculptural depth */}
          <rect x="46" y="42" width="3.5" height="70" rx="1.75" fill="rgba(255,255,255,0.09)" />
          <rect x="90.5" y="42" width="3.5" height="70" rx="1.75" fill="rgba(255,255,255,0.09)" />

          {/* Glossy curved top highlight */}
          <path
            d="M46 37H94C104.5 37 113 45.5 113 56V62C88 70 52 67 27 55V56C27 45.5 35.5 37 46 37Z"
            fill={`url(#${glossId})`}
          />

          {/* Dynamic sliding specular light streak tracking cursor/pose */}
          <ellipse
            cx={clampVal(52 + nx * 16, 36, 78)}
            cy={clampVal(49 + ny * 6, 42, 58)}
            rx="16"
            ry="6.5"
            fill="rgba(255,255,255,0.22)"
            transform={`rotate(-14 ${clampVal(52 + nx * 16, 36, 78)} ${clampVal(49 + ny * 6, 42, 58)})`}
          />

          {/* Bottom ambient grounding shadow inside shell */}
          <path
            d="M27 98C27 109.5 36.2 118 47.5 118H92.5C103.8 118 113 109.5 113 98V101C113 111 104 118.5 93 118.5H47C36 118.5 27 111 27 101V98Z"
            fill="rgba(15,23,42,0.22)"
          />

          {/* Reinforced stitched corner bumpers */}
          <path d="M25 54C25 43.5 33.5 35 44 35H46V46C46 50.4 42.4 54 38 54H25Z" fill="#78350f" fillOpacity="0.48" />
          <path d="M115 54C115 43.5 106.5 35 96 35H94V46C94 50.4 97.6 54 102 54H115Z" fill="#78350f" fillOpacity="0.48" />

          {/* Vertical Stitched Caramel Leather Straps + Specular Brass Buckles */}
          <g style={{ transform: `translateX(${nx * 1.4}px)`, transition: isRolling ? "none" : "transform 160ms ease-out" }}>
            <rect x="35.5" y="35" width="7.5" height="84" fill={`url(#${leatherId})`} fillOpacity="0.95" />
            <rect x="97" y="35" width="7.5" height="84" fill={`url(#${leatherId})`} fillOpacity="0.95" />
            {/* Tiny leather stitching */}
            <line x1="39.25" y1="38" x2="39.25" y2="116" stroke="#fde68a" strokeWidth="0.9" strokeDasharray="3 3.5" opacity="0.65" />
            <line x1="100.75" y1="38" x2="100.75" y2="116" stroke="#fde68a" strokeWidth="0.9" strokeDasharray="3 3.5" opacity="0.65" />
            {/* Brass buckles */}
            <rect x="33.5" y="51" width="11.5" height="7.5" rx="2.5" fill={`url(#${brassId})`} stroke="#92400e" strokeWidth="1.3" />
            <rect x="95" y="51" width="11.5" height="7.5" rx="2.5" fill={`url(#${brassId})`} stroke="#92400e" strokeWidth="1.3" />
          </g>

          {/* Dimensional Travel Stickers */}
          <g transform="translate(27 89) rotate(-11)">
            <circle cx="10" cy="10" r="9.5" fill="#fef08a" stroke="#ffffff" strokeWidth="1.7" />
            <path d="M4.8 13L9 7.4L12.3 11.4L14.4 9L16.5 13H4.8Z" fill="#0d9488" />
            <circle cx="14" cy="5.8" r="1.9" fill="#f97316" />
          </g>
          <g transform="translate(95 92) rotate(13)">
            <rect x="0" y="0" width="18" height="13.5" rx="3.5" fill="#e0f2fe" stroke="#ffffff" strokeWidth="1.6" />
            <path d="M3.2 9.4C5.4 7.2 7.8 7.2 10 9.4C12.2 7.2 14.2 7.2 15.6 8.3" stroke="#0284c7" strokeWidth="1.7" strokeLinecap="round" />
            <circle cx="6.2" cy="4.6" r="1.6" fill="#f59e0b" />
          </g>

          {/* 2.5D YETI-STYLE EXPRESSIVE FACE LAYER (Parallax head-turn toward cursor or typed text!) */}
          <g
            style={{
              transform: `translate(${faceShiftX}px, ${faceShiftY}px)`,
              transition: isRolling ? "none" : "transform 130ms cubic-bezier(0.22, 1, 0.36, 1)",
            }}
          >
            {/* Soft face plate glow */}
            <ellipse cx="70" cy="76" rx="28" ry="22" fill={`url(#${facePlateId})`} />

            {/* Rosy Cheeks */}
            <ellipse
              cx="49"
              cy="84.5"
              rx={isPrivacy || isGiggle ? 6.2 : 4.8}
              ry={isPrivacy || isGiggle ? 3.5 : 2.6}
              fill={isPrivacy || isGiggle ? "#fb7185" : "#fda4af"}
              fillOpacity={isPrivacy || isGiggle ? 0.92 : 0.68}
            />
            <ellipse
              cx="91"
              cy="84.5"
              rx={isPrivacy || isGiggle ? 6.2 : 4.8}
              ry={isPrivacy || isGiggle ? 3.5 : 2.6}
              fill={isPrivacy || isGiggle ? "#fb7185" : "#fda4af"}
              fillOpacity={isPrivacy || isGiggle ? 0.92 : 0.68}
            />

            {/* Expressive Articulated Eyebrows */}
            {!isPrivacy && (
              <g>
                {isError ? (
                  <>
                    <path d="M49 62.5L60 65.5" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
                    <path d="M91 62.5L80 65.5" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" />
                  </>
                ) : isPeeking || mood === "curious" ? (
                  <>
                    <path d="M49 61.5C52 58.5 57.5 58.5 60.5 60.5" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
                    <path d="M79.5 62.5C82.5 61 88 61.5 91 63" stroke="#ffffff" strokeWidth="2.8" strokeLinecap="round" />
                  </>
                ) : isCelebrating ? (
                  <>
                    <path d="M49 59.5C52.5 56 57.5 56 61 59.5" stroke="#ffffff" strokeWidth="2.9" strokeLinecap="round" />
                    <path d="M79 59.5C82.5 56 87.5 56 91 59.5" stroke="#ffffff" strokeWidth="2.9" strokeLinecap="round" />
                  </>
                ) : (
                  <>
                    <path d="M50 61.5C53 59.2 57.5 59.2 60.5 61.2" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.92" />
                    <path d="M79.5 61.2C82.5 59.2 87 59.2 90 61.5" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.92" />
                  </>
                )}
              </g>
            )}

            {/* Glossy Pixar/Yeti Eyes */}
            {isSleeping ? (
              <g>
                <path d="M49 74.5C52.5 79 59.5 79 63 74.5" stroke="#ffffff" strokeWidth="3.3" strokeLinecap="round" />
                <path d="M77 74.5C80.5 79 87.5 79 91 74.5" stroke="#ffffff" strokeWidth="3.3" strokeLinecap="round" />
              </g>
            ) : isDizzy ? (
              <g>
                <circle cx="56" cy="73.5" r="8.2" fill="#ffffff" />
                <path
                  d="M56 73.5 C57.5 72 58.5 74 56.8 75.5 C54.2 77 52.2 74.2 53.8 71.5 C56 68.5 60.4 70 60.6 73.8"
                  stroke="#0f172a"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  fill="none"
                />
                <circle cx="84" cy="73.5" r="8.2" fill="#ffffff" />
                <path
                  d="M84 73.5 C85.5 72 86.5 74 84.8 75.5 C82.2 77 80.2 74.2 81.8 71.5 C84 68.5 88.4 70 88.6 73.8"
                  stroke="#0f172a"
                  strokeWidth="2.1"
                  strokeLinecap="round"
                  fill="none"
                />
              </g>
            ) : isRelieved || isGiggle ? (
              <g>
                <path d="M49 74C52.5 68 59.5 68 63 74" stroke="#ffffff" strokeWidth="3.6" strokeLinecap="round" />
                <path d="M77 74C80.5 68 87.5 68 91 74" stroke="#ffffff" strokeWidth="3.6" strokeLinecap="round" />
              </g>
            ) : (
              <g className={isPrivacy ? undefined : "ytl-vali-eyes"} style={{ transformOrigin: "70px 73px" }}>
                {/* Left Eye */}
                <circle cx="56" cy="73.5" r="8.2" fill="#ffffff" />
                <circle cx={56 + pupilX * 0.72} cy={73.5 + pupilY * 0.72} r="4.9" fill="#1e293b" />
                <circle cx={56 + pupilX} cy={73.5 + pupilY} r="3.4" fill="#020617" />
                <circle cx={54 + pupilX * 0.55} cy={71 + pupilY * 0.55} r="1.9" fill="#ffffff" />
                <circle cx={58.2 + pupilX * 0.45} cy={75.8 + pupilY * 0.45} r="0.95" fill="#ffffff" opacity="0.85" />

                {/* Right Eye */}
                <circle cx="84" cy="73.5" r="8.2" fill="#ffffff" />
                <circle cx={84 + pupilX * 0.72} cy={73.5 + pupilY * 0.72} r="4.9" fill="#1e293b" />
                <circle cx={84 + pupilX} cy={73.5 + pupilY} r="3.4" fill="#020617" />
                <circle cx={82 + pupilX * 0.55} cy={71 + pupilY * 0.55} r="1.9" fill="#ffffff" />
                <circle cx={86.2 + pupilX * 0.45} cy={75.8 + pupilY * 0.45} r="0.95" fill="#ffffff" opacity="0.85" />

                {/* Playful squinting upper eyelids when password field focused while masked */}
                {isPeeking && (
                  <>
                    <path d="M47.5 68.5Q56 66 64.5 69" stroke="#0f172a" strokeWidth="2.8" strokeLinecap="round" />
                    <path d="M75.5 69Q84 66 92.5 68.5" stroke="#0f172a" strokeWidth="2.8" strokeLinecap="round" />
                  </>
                )}
              </g>
            )}

            {/* Beach Outfit Sunglasses (layered cleanly over eyes unless sleeping or privacy) */}
            {outfit === "beach" && !isPrivacy && !isSleeping && !isDizzy && (
              <g opacity="0.96">
                <rect x="44.5" y="66.5" width="22.5" height="14.2" rx="6" fill="#0f172a" fillOpacity="0.86" stroke="#fbbf24" strokeWidth="2" />
                <rect x="73" y="66.5" width="22.5" height="14.2" rx="6" fill="#0f172a" fillOpacity="0.86" stroke="#fbbf24" strokeWidth="2" />
                <path d="M67 72.5H73" stroke="#fbbf24" strokeWidth="2.2" strokeLinecap="round" />
                <path d="M49 70.5L54 76.5" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
                <path d="M77.5 70.5L82.5 76.5" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" opacity="0.65" />
              </g>
            )}

            {/* Expressive Mouth */}
            {isSleeping ? (
              <ellipse cx="70" cy="87.5" rx="3.2" ry="2.4" fill="#0f172a" stroke="#ffffff" strokeWidth="1.8" />
            ) : isDizzy ? (
              <path
                d="M61 88C63.5 85 66.5 90.5 70 87.5C73.5 84.5 76.5 90 79 87"
                stroke="#ffffff"
                strokeWidth="2.9"
                strokeLinecap="round"
                fill="none"
              />
            ) : isPrivacy ? (
              <ellipse
                cx="70"
                cy="88.5"
                rx={peekOneEye ? 4.2 : 3.6}
                ry={peekOneEye ? 3.2 : 4.5}
                fill="#0f172a"
                stroke="#ffffff"
                strokeWidth="2"
              />
            ) : isError ? (
              <path
                d="M61 90C64 87 67 91 70 88.5C73 86 76 90 79 88"
                stroke="#ffffff"
                strokeWidth="3"
                strokeLinecap="round"
                fill="none"
              />
            ) : isCelebrating || isRelieved ? (
              <g>
                <path
                  d="M59.5 84.5C62 93.5 78 93.5 80.5 84.5Z"
                  fill="#0f172a"
                  stroke="#ffffff"
                  strokeWidth="2.2"
                  strokeLinejoin="round"
                />
                {/* Cute pink tongue inside joyful grin */}
                <path
                  d="M65.5 90.2C67.5 87.6 72.5 87.6 74.5 90.2C72.5 92.1 67.5 92.1 65.5 90.2Z"
                  fill="#fb7185"
                />
              </g>
            ) : isPeeking || mood === "curious" ? (
              <path
                d="M62.5 87.5C66.5 90 73.5 89 77 85"
                stroke="#ffffff"
                strokeWidth="3.1"
                strokeLinecap="round"
              />
            ) : (
              <path
                d="M61 85.5C64.2 91.5 75.8 91.5 79 85.5"
                stroke="#ffffff"
                strokeWidth="3.2"
                strokeLinecap="round"
              />
            )}
          </g>

          {/* ARTICULATED LEATHER-STRAP ARMS & CREAM MITTENS (Yeti-style living hands!) */}
          {/* Left Arm + Mitten */}
          <g
            style={{
              transform: leftArmPose,
              transformOrigin: "26px 84px",
              transition: "transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1)",
            }}
          >
            <path
              d="M26 83C19 86 17 95 22 100"
              stroke="#b45309"
              strokeWidth="7.2"
              strokeLinecap="round"
            />
            <g transform="translate(13 91) rotate(-14)">
              <rect
                x="0"
                y="0"
                width="19"
                height="15"
                rx="7.5"
                fill="#fef3c7"
                stroke="#b45309"
                strokeWidth="2.2"
              />
              <path d="M5.5 4.2V10.5M9.5 3.6V11M13.5 4.4V10.5" stroke="#d97706" strokeWidth="1.5" strokeLinecap="round" />
            </g>
          </g>

          {/* Right Arm + Mitten */}
          <g
            className={isWaving ? "ytl-vali-wave-arm" : undefined}
            style={{
              transform: rightArmPose,
              transformOrigin: "114px 84px",
              transition: "transform 340ms cubic-bezier(0.34, 1.56, 0.64, 1)",
            }}
          >
            <path
              d="M114 83C121 86 123 95 118 100"
              stroke="#b45309"
              strokeWidth="7.2"
              strokeLinecap="round"
            />
            <g transform="translate(108 91) rotate(14)">
              <rect
                x="0"
                y="0"
                width="19"
                height="15"
                rx="7.5"
                fill="#fef3c7"
                stroke="#b45309"
                strokeWidth="2.2"
              />
              <path d="M5.5 4.4V10.5M9.5 3.6V11M13.5 4.2V10.5" stroke="#d97706" strokeWidth="1.5" strokeLinecap="round" />
            </g>
          </g>

          {/* CONTEXTUAL OUTFITS & ACCESSORIES (Vali 3.0 — every traje clearly rendered!) */}
          {!isPrivacy && outfit === "classic" && (
            <g>
              {/* Classic red & gold bow tie */}
              <g transform="translate(52 94)">
                <polygon points="0,2 14,9 0,16" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.3" strokeLinejoin="round" />
                <polygon points="36,2 22,9 36,16" fill="#dc2626" stroke="#7f1d1d" strokeWidth="1.3" strokeLinejoin="round" />
                <circle cx="18" cy="9" r="4.2" fill="#fbbf24" stroke="#92400e" strokeWidth="1.3" />
              </g>
              {/* Vintage leather luggage badge */}
              <g transform="translate(97 29) rotate(12)">
                <rect x="0" y="0" width="18" height="12" rx="3" fill="#fef3c7" stroke="#92400e" strokeWidth="1.5" />
                <text x="9" y="8.8" textAnchor="middle" fontSize="6.5" fontWeight="800" fill="#92400e">VIP</text>
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "explorer" && (
            <g>
              {/* Safari / explorer wide-brim hat */}
              <g transform="translate(26 15) rotate(-5)">
                <ellipse cx="44" cy="24" rx="38" ry="6.5" fill="#a16207" stroke="#713f12" strokeWidth="1.6" />
                <path d="M18 24C20 11 30 6 44 6C58 6 68 11 70 24Z" fill="#ca8a04" stroke="#713f12" strokeWidth="1.6" />
                <path d="M19 20H69" stroke="#78350f" strokeWidth="4" strokeLinecap="round" />
              </g>
              {/* Brass compass badge on front strap */}
              <g transform="translate(99 48)">
                <circle cx="9" cy="9" r="8.5" fill="#fef9c3" stroke="#92400e" strokeWidth="1.8" />
                <polygon points="9,2.5 11.5,9 9,15.5 6.5,9" fill="#dc2626" />
                <circle cx="9" cy="9" r="1.5" fill="#0f172a" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "beach" && (
            <g>
              {/* Straw sun-hat rim */}
              <g transform="translate(27 17) rotate(-6)">
                <ellipse cx="43" cy="22" rx="36" ry="6" fill="#fde68a" stroke="#d97706" strokeWidth="1.5" />
                <path d="M21 22C23 11 32 7 43 7C54 7 63 11 65 22Z" fill="#fcd34d" stroke="#d97706" strokeWidth="1.5" />
                <path d="M22 19H64" stroke="#f43f5e" strokeWidth="3.5" strokeLinecap="round" />
              </g>
              {/* Tropical hibiscus flower */}
              <g transform="translate(23 28) rotate(-14)">
                <circle cx="9" cy="9" r="4.8" fill="#fb7185" />
                <circle cx="15.5" cy="9" r="4.8" fill="#f43f5e" />
                <circle cx="12.2" cy="4.2" r="4.6" fill="#fda4af" />
                <circle cx="12.2" cy="13.8" r="4.6" fill="#fb7185" />
                <circle cx="12.2" cy="9" r="2.7" fill="#fef08a" />
              </g>
            </g>
          )}

          {!isPrivacy && (outfit === "mountain" || outfit === "winter") && (
            <g>
              {/* Cozy striped knit beanie perched on suitcase top */}
              <g transform="translate(36 16) rotate(-6)">
                <path d="M5 24C7 10 18 4 30 4C42 4 53 10 55 24Z" fill={outfit === "winter" ? "#1d4ed8" : "#0f766e"} stroke={outfit === "winter" ? "#1e3a8a" : "#134e4a"} strokeWidth="1.8" />
                <path d="M8 17C16 14 44 14 52 17" stroke={outfit === "winter" ? "#bae6fd" : "#fef08a"} strokeWidth="3.2" strokeLinecap="round" />
                <rect x="3" y="21" width="54" height="7" rx="3.5" fill={outfit === "winter" ? "#1e40af" : "#115e59"} stroke={outfit === "winter" ? "#1e3a8a" : "#134e4a"} strokeWidth="1.5" />
                <circle cx="30" cy="3" r="5" fill={outfit === "winter" ? "#ffffff" : "#fef08a"} stroke={outfit === "winter" ? "#60a5fa" : "#d97706"} strokeWidth="1.4" />
              </g>
              {/* Warm woven scarf below chin */}
              <path d="M40 100C54 106 86 106 100 100" stroke={outfit === "winter" ? "#2563eb" : "#0d9488"} strokeWidth="7.5" strokeLinecap="round" />
              <path d="M46 102C58 106 82 106 94 102" stroke={outfit === "winter" ? "#e0f2fe" : "#fef08a"} strokeWidth="2" strokeDasharray="4 4" strokeLinecap="round" />
              <rect x="82" y="101" width="9" height="16" rx="3.5" fill={outfit === "winter" ? "#1d4ed8" : "#0f766e"} stroke={outfit === "winter" ? "#1e3a8a" : "#134e4a"} strokeWidth="1.3" />
              {outfit === "winter" && (
                <g fill="#bae6fd" opacity="0.95" className="ytl-vali-snow">
                  <text x="14" y="54" fontSize="12">❄</text>
                  <text x="118" y="38" fontSize="11">❄</text>
                  <text x="20" y="32" fontSize="9">✦</text>
                </g>
              )}
            </g>
          )}

          {!isPrivacy && outfit === "party" && (
            <g>
              {/* Festive party hat on top-left */}
              <g transform="translate(27 8) rotate(-18)">
                <path d="M16 3L3 30H29L16 3Z" fill="#f59e0b" stroke="#b45309" strokeWidth="1.7" strokeLinejoin="round" />
                <path d="M10 16L24 21M7 24L27 27" stroke="#ec4899" strokeWidth="2.8" strokeLinecap="round" />
                <circle cx="16" cy="2.5" r="4" fill="#ec4899" />
              </g>
              {/* Twinkling animated confetti accents */}
              <g className="ytl-vali-confetti">
                <circle cx="122" cy="28" r="2.6" fill="#38bdf8" />
                <rect x="115" y="17" width="5" height="3" rx="1" fill="#fbbf24" transform="rotate(24 115 17)" />
                <circle cx="18" cy="48" r="2.4" fill="#a855f7" />
                <rect x="108" y="52" width="5" height="3" rx="1" fill="#22c55e" transform="rotate(-18 108 52)" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "gaucho" && (
            <g>
              {/* Classic Argentine boina gaucha */}
              <g transform="translate(32 16) rotate(-7)">
                <ellipse cx="38" cy="20" rx="31" ry="10.5" fill="#7c2d12" stroke="#431407" strokeWidth="1.7" />
                <rect x="12" y="21" width="50" height="5.5" rx="2.75" fill="#431407" />
                <circle cx="38" cy="9" r="3" fill="#431407" />
              </g>
              {/* Celeste y blanco neckerchief */}
              <path d="M40 99C54 107 86 107 100 99L88 112C76 116 64 116 52 112Z" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.4" />
              <path d="M46 103C58 109 82 109 94 103" stroke="#ffffff" strokeWidth="2.8" fill="none" />
              {/* Tiny mate & bombilla with rising animated steam */}
              <g transform="translate(106 86) rotate(8)">
                <g className="ytl-vali-steam" stroke="rgba(255,255,255,0.85)" strokeWidth="1.6" strokeLinecap="round" fill="none">
                  <path d="M5 -2C3 -6 7 -8 5 -12" />
                  <path d="M10 -1C8 -5 12 -7 10 -11" />
                </g>
                <ellipse cx="9" cy="11" rx="7.5" ry="8" fill="#78350f" stroke="#451a03" strokeWidth="1.5" />
                <rect x="3" y="2.5" width="12" height="3.2" rx="1.5" fill="#d4d4d8" />
                <line x1="11" y1="3" x2="16" y2="-6" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "pilot" && (
            <g>
              {/* Captain / pilot peaked cap with golden wings */}
              <g transform="translate(31 12)">
                <path d="M8 24C10 9 22 4 39 4C56 4 68 9 70 24Z" fill="#0f172a" stroke="#1e293b" strokeWidth="1.8" />
                <rect x="8" y="21" width="62" height="6" rx="2" fill="#1e293b" />
                <path d="M4 25C20 31 58 31 74 25C68 32 10 32 4 25Z" fill="#020617" />
                {/* Golden wings badge */}
                <path d="M26 14L39 17L52 14L49 18L39 19L29 18Z" fill="#fbbf24" />
                <circle cx="39" cy="15" r="3.4" fill="#fef08a" stroke="#b45309" strokeWidth="1.2" />
              </g>
              {/* Navy captain tie */}
              <polygon points="70,99 65,105 68,118 72,118 75,105" fill="#0f172a" stroke="#fbbf24" strokeWidth="1" />
            </g>
          )}

          {!isPrivacy && outfit === "argentina" && (
            <g>
              {/* Celeste y blanco headband */}
              <rect x="29" y="34" width="82" height="9.5" rx="4.5" fill="#38bdf8" stroke="#0284c7" strokeWidth="1.3" />
              <rect x="29" y="37" width="82" height="3.5" fill="#ffffff" />
              {/* Albiceleste jersey stripes across lower shell */}
              <g opacity="0.95">
                <rect x="33" y="96" width="74" height="19" rx="7" fill="#ffffff" stroke="#0284c7" strokeWidth="1.3" />
                <rect x="44" y="96" width="10" height="19" fill="#38bdf8" />
                <rect x="65" y="96" width="10" height="19" fill="#38bdf8" />
                <rect x="86" y="96" width="10" height="19" fill="#38bdf8" />
              </g>
              {/* Golden Sun of May badge */}
              <circle cx="70" cy="105.5" r="4.5" fill="#fbbf24" stroke="#b45309" strokeWidth="1.1" />
              {/* 3 champion stars on top */}
              <g fill="#fbbf24" fontSize="9.5" fontWeight="900">
                <text x="58" y="29">★</text>
                <text x="66.5" y="26">★</text>
                <text x="75" y="29">★</text>
              </g>
              {/* Mini soccer ball side accent */}
              <g transform="translate(106 88)">
                <circle cx="8" cy="8" r="7.5" fill="#ffffff" stroke="#0f172a" strokeWidth="1.4" />
                <polygon points="8,4 11,6.5 9.8,10.5 6.2,10.5 5,6.5" fill="#0f172a" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "spa" && (
            <g>
              {/* Fluffy white wrapped spa towel turban */}
              <g transform="translate(30 13)">
                <ellipse cx="40" cy="18" rx="34" ry="12" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.6" />
                <path d="M12 20C22 10 58 10 68 20" stroke="#e2e8f0" strokeWidth="2.5" fill="none" />
                <ellipse cx="40" cy="9" rx="14" ry="7.5" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.4" />
              </g>
              {/* Thermal steam wisps */}
              <g className="ytl-vali-steam" stroke="#67e8f9" strokeWidth="2" strokeLinecap="round" fill="none">
                <path d="M18 68C14 60 22 54 18 46" />
                <path d="M120 64C116 56 124 50 120 42" />
              </g>
              {/* Mint green spa cucumber slices badge */}
              <g transform="translate(101 82)">
                <circle cx="8" cy="8" r="7" fill="#86efac" stroke="#16a34a" strokeWidth="1.5" />
                <circle cx="8" cy="8" r="3" fill="#dcfce7" />
              </g>
              {/* Cozy teal neck towel */}
              <path d="M40 100C54 106 86 106 100 100" stroke="#5eead4" strokeWidth="7" strokeLinecap="round" />
            </g>
          )}

          {!isPrivacy && outfit === "festive" && (
            <g>
              {/* Red Santa hat with white fur trim & bouncing pom-pom */}
              <g transform="translate(27 8) rotate(-10)">
                <path d="M10 27C18 8 44 2 62 12C54 18 48 24 44 27Z" fill="#dc2626" stroke="#991b1b" strokeWidth="1.6" />
                <rect x="6" y="24" width="54" height="8" rx="4" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.4" />
                <circle cx="64" cy="14" r="5.5" fill="#ffffff" stroke="#e2e8f0" strokeWidth="1.3" />
              </g>
              {/* Colorful twinkling string lights */}
              <g className="ytl-vali-confetti">
                <path d="M28 43Q50 49 70 43Q90 49 112 43" stroke="#15803d" strokeWidth="1.6" fill="none" />
                <circle cx="38" cy="46" r="2.8" fill="#facc15" />
                <circle cx="56" cy="47" r="2.8" fill="#38bdf8" />
                <circle cx="84" cy="47" r="2.8" fill="#f43f5e" />
                <circle cx="102" cy="46" r="2.8" fill="#a855f7" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "diver" && (
            <g>
              {/* Cyan scuba mask over eyes (when not privacy/sleeping) */}
              {!isSleeping && !isDizzy && (
                <g>
                  <rect x="42" y="64" width="56" height="19" rx="9.5" fill="#38bdf8" fillOpacity="0.28" stroke="#0284c7" strokeWidth="2.8" />
                  <path d="M49 69L58 76" stroke="#ffffff" strokeWidth="2.2" strokeLinecap="round" opacity="0.7" />
                </g>
              )}
              {/* Yellow snorkel tube */}
              <path d="M100 76H114V38C114 34 117 32 120 32" stroke="#facc15" strokeWidth="5.2" strokeLinecap="round" fill="none" />
              <rect x="115" y="27" width="8" height="7" rx="2" fill="#f97316" />
              {/* Rising underwater bubbles */}
              <g className="ytl-vali-bubble" fill="#e0f2fe" stroke="#38bdf8" strokeWidth="1.2">
                <circle cx="121" cy="20" r="3.2" />
                <circle cx="115" cy="12" r="2.2" />
                <circle cx="126" cy="10" r="1.8" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "chef" && (
            <g>
              {/* Tall pleated white Bariloche chocolatier toque hat */}
              <g transform="translate(32 4)">
                <circle cx="22" cy="16" r="12" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
                <circle cx="38" cy="11" r="13" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
                <circle cx="54" cy="16" r="12" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.5" />
                <rect x="15" y="22" width="46" height="13" rx="3" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />
                <line x1="25" y1="24" x2="25" y2="33" stroke="#e2e8f0" strokeWidth="1.4" />
                <line x1="38" y1="24" x2="38" y2="33" stroke="#e2e8f0" strokeWidth="1.4" />
                <line x1="51" y1="24" x2="51" y2="33" stroke="#e2e8f0" strokeWidth="1.4" />
              </g>
              {/* Mini Bariloche chocolate bar accessory */}
              <g transform="translate(103 82) rotate(12)">
                <rect x="0" y="0" width="16" height="20" rx="2.5" fill="#78350f" stroke="#451a03" strokeWidth="1.4" />
                <rect x="2" y="2" width="5" height="5" rx="0.8" fill="#92400e" />
                <rect x="9" y="2" width="5" height="5" rx="0.8" fill="#92400e" />
                <rect x="0" y="10" width="16" height="10" rx="1.5" fill="#ec4899" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "admin" && (
            <g>
              {/* Admin golden star emblem + brass magnifying glass */}
              <g transform="translate(100 28)">
                <circle cx="10" cy="10" r="9.5" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.7" />
                <path d="M10 4.5L11.6 8.1L15.5 8.5L12.5 11L13.4 14.8L10 12.8L6.6 14.8L7.5 11L4.5 8.5L8.4 8.1L10 4.5Z" fill="#fbbf24" />
              </g>
              <g transform="translate(6 68) rotate(-18)">
                <circle cx="9" cy="9" r="7" fill="#e0f2fe" fillOpacity="0.88" stroke="#d97706" strokeWidth="2.4" />
                <line x1="14.2" y1="14.2" x2="20" y2="20" stroke="#92400e" strokeWidth="3.2" strokeLinecap="round" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "employee" && (
            <g>
              {/* Staff coordinator lanyard & ID badge */}
              <path d="M54 98L70 110L86 98" stroke="#0284c7" strokeWidth="2.6" strokeLinecap="round" fill="none" />
              <rect x="61.5" y="105" width="17" height="12" rx="2.5" fill="#f8fafc" stroke="#0284c7" strokeWidth="1.6" />
              <rect x="64" y="108" width="12" height="2.4" rx="1" fill="#0284c7" />
              <rect x="64" y="112" width="8" height="2" rx="1" fill="#94a3b8" />
            </g>
          )}

          {!isPrivacy && outfit === "community" && (
            <g transform="translate(96 29) rotate(10)">
              <circle cx="11" cy="11" r="10" fill="#fff1f2" stroke="#f43f5e" strokeWidth="1.8" />
              <path
                d="M11 15.8C11 15.8 6.2 12.6 6.2 9.4C6.2 7.8 7.4 6.6 8.9 6.6C9.9 6.6 10.6 7.1 11 7.8C11.4 7.1 12.1 6.6 13.1 6.6C14.6 6.6 15.8 7.8 15.8 9.4C15.8 12.6 11 15.8 11 15.8Z"
                fill="#f43f5e"
              />
            </g>
          )}

          {!isPrivacy && outfit === "vote" && (
            <g transform="translate(106 54) rotate(-14)">
              <path d="M3 10L16 4V18L3 12V10Z" fill="#fbbf24" stroke="#b45309" strokeWidth="1.6" strokeLinejoin="round" />
              <rect x="1" y="9" width="4" height="4" rx="1" fill="#0f172a" />
              <path d="M19 8L23 6M19 11H24M19 14L23 16" stroke="#f59e0b" strokeWidth="1.8" strokeLinecap="round" />
            </g>
          )}

          {/* 15 NEW UNLOCKABLE OUTFITS + MASHUP REVOLTIJO */}
          {!isPrivacy && outfit === "tango" && (
            <g>
              {/* Classic Buenos Aires black fedora with crimson band & rose */}
              <ellipse cx="70" cy="36" rx="34" ry="7" fill="#0f172a" stroke="#1e293b" strokeWidth="1.4" />
              <path d="M48 35Q50 18 70 18Q90 18 92 35Z" fill="#1e293b" stroke="#0f172a" strokeWidth="1.4" />
              <rect x="49" y="29" width="42" height="5" rx="1" fill="#dc2626" />
              <circle cx="96" cy="40" r="5" fill="#e11d48" />
              <path d="M96 45L101 50" stroke="#15803d" strokeWidth="2.2" strokeLinecap="round" />
            </g>
          )}

          {!isPrivacy && outfit === "astronaut" && (
            <g>
              {/* Glossy transparent space helmet dome + antenna */}
              <circle cx="70" cy="70" r="46" fill="#e0f2fe" fillOpacity="0.16" stroke="#cbd5e1" strokeWidth="3.5" />
              <path d="M36 52A38 38 0 0 1 56 34" stroke="#ffffff" strokeWidth="3" strokeLinecap="round" opacity="0.65" />
              <line x1="104" y1="34" x2="112" y2="18" stroke="#94a3b8" strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="113" cy="16" r="3.4" fill="#ef4444" />
              <rect x="52" y="106" width="36" height="8" rx="4" fill="#e2e8f0" stroke="#94a3b8" strokeWidth="1.4" />
            </g>
          )}

          {!isPrivacy && outfit === "pirate" && (
            <g>
              {/* Tricorne pirate hat with skull emblem + eye patch */}
              <path d="M30 40Q70 4 110 40Q92 33 70 36Q48 33 30 40Z" fill="#0f172a" stroke="#f59e0b" strokeWidth="1.5" />
              <circle cx="70" cy="24" r="5" fill="#f8fafc" />
              <circle cx="68.3" cy="23.5" r="1" fill="#0f172a" />
              <circle cx="71.7" cy="23.5" r="1" fill="#0f172a" />
              <line x1="40" y1="62" x2="96" y2="78" stroke="#0f172a" strokeWidth="2" />
              <circle cx="56" cy="69" r="7.2" fill="#0f172a" stroke="#334155" strokeWidth="1.2" />
            </g>
          )}

          {!isPrivacy && outfit === "superhero" && (
            <g>
              {/* Hero mask + flowing crimson cape + star crest */}
              <path d="M26 52L10 108L34 102Z" fill="#dc2626" stroke="#991b1b" strokeWidth="1.4" />
              <path d="M114 52L130 108L106 102Z" fill="#dc2626" stroke="#991b1b" strokeWidth="1.4" />
              <path d="M40 62Q70 56 100 62Q98 76 84 76Q75 76 70 69Q65 76 56 76Q42 76 40 62Z" fill="#dc2626" fillOpacity="0.88" stroke="#7f1d1d" strokeWidth="1.4" />
              <circle cx="70" cy="108" r="7" fill="#fbbf24" stroke="#b45309" strokeWidth="1.5" />
              <path d="M70 103.5L71.4 107L75 107L72 109.2L73 112.5L70 110.5L67 112.5L68 109.2L65 107L68.6 107Z" fill="#dc2626" />
            </g>
          )}

          {!isPrivacy && outfit === "rockstar" && (
            <g>
              {/* Spiky magenta mohawk/visor + electric star sunglasses + mini guitar */}
              <path d="M48 36L56 14L66 30L74 12L84 30L92 18L94 36Z" fill="#ec4899" stroke="#9d174d" strokeWidth="1.4" strokeLinejoin="round" />
              <polygon points="54,60 64,66 56,76 46,72" fill="#0f172a" stroke="#facc15" strokeWidth="1.8" />
              <polygon points="86,60 94,72 84,76 76,66" fill="#0f172a" stroke="#facc15" strokeWidth="1.8" />
              <g transform="translate(106 72) rotate(24)">
                <rect x="4" y="-12" width="3" height="22" fill="#475569" />
                <ellipse cx="5.5" cy="16" rx="7" ry="10" fill="#ef4444" stroke="#7f1d1d" strokeWidth="1.4" />
                <circle cx="5.5" cy="16" r="2.2" fill="#fef08a" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "detective" && (
            <g>
              {/* Classic plaid deerstalker cap + golden magnifying glass */}
              <ellipse cx="70" cy="36" rx="34" ry="7" fill="#78350f" stroke="#451a03" strokeWidth="1.4" />
              <path d="M44 35Q70 10 96 35Z" fill="#b45309" stroke="#451a03" strokeWidth="1.4" />
              <path d="M56 18V35M70 12V35M84 18V35" stroke="#451a03" strokeWidth="1.2" opacity="0.45" />
              <g transform="translate(102 68) rotate(14)">
                <circle cx="9" cy="9" r="8" fill="#bae6fd" fillOpacity="0.82" stroke="#d97706" strokeWidth="2.6" />
                <line x1="15" y1="15" x2="22" y2="23" stroke="#78350f" strokeWidth="3.5" strokeLinecap="round" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "ninja" && (
            <g>
              {/* Sleek indigo headband with flying tails & silver crest plate */}
              <rect x="26" y="42" width="88" height="11" rx="5.5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.4" />
              <rect x="54" y="43.5" width="32" height="8" rx="2" fill="#cbd5e1" stroke="#475569" strokeWidth="1.2" />
              <path d="M27 46Q12 40 6 50Q14 54 27 50Z" fill="#dc2626" />
              <path d="M27 50Q10 58 8 68Q18 66 28 53Z" fill="#b91c1c" />
            </g>
          )}

          {!isPrivacy && outfit === "royalty" && (
            <g>
              {/* Golden jewel crown + royal velvet trim */}
              <path d="M42 36L46 14L60 27L70 8L80 27L94 14L98 36Z" fill="#fbbf24" stroke="#b45309" strokeWidth="1.8" strokeLinejoin="round" />
              <circle cx="70" cy="24" r="3.4" fill="#e11d48" />
              <circle cx="53" cy="28" r="2.4" fill="#38bdf8" />
              <circle cx="87" cy="28" r="2.4" fill="#38bdf8" />
              <rect x="42" y="33" width="56" height="6" rx="2" fill="#f59e0b" stroke="#b45309" strokeWidth="1.2" />
            </g>
          )}

          {!isPrivacy && outfit === "camping" && (
            <g>
              {/* Forest scout hat + warm cozy bandana + marshmallow stick */}
              <ellipse cx="70" cy="36" rx="34" ry="7" fill="#166534" stroke="#14532d" strokeWidth="1.4" />
              <path d="M46 35Q70 12 94 35Z" fill="#22c55e" stroke="#14532d" strokeWidth="1.4" />
              <rect x="48" y="30" width="44" height="4.5" rx="2" fill="#facc15" />
              <path d="M44 102Q70 116 96 102L70 120Z" fill="#ea580c" stroke="#9a3412" strokeWidth="1.4" />
              <line x1="108" y1="88" x2="124" y2="54" stroke="#78350f" strokeWidth="2.4" strokeLinecap="round" />
              <rect x="119" y="47" width="9" height="9" rx="3" fill="#fef3c7" stroke="#d97706" strokeWidth="1.2" />
            </g>
          )}

          {!isPrivacy && outfit === "viking" && (
            <g>
              {/* Steel Viking helmet with proud curved ivory horns */}
              <path d="M36 40Q70 12 104 40Z" fill="#64748b" stroke="#334155" strokeWidth="1.8" />
              <rect x="34" y="36" width="72" height="7" rx="3.5" fill="#94a3b8" stroke="#334155" strokeWidth="1.4" />
              <path d="M40 32Q22 24 22 8Q34 14 44 26Z" fill="#fef3c7" stroke="#b45309" strokeWidth="1.5" />
              <path d="M100 32Q118 24 118 8Q106 14 96 26Z" fill="#fef3c7" stroke="#b45309" strokeWidth="1.5" />
            </g>
          )}

          {!isPrivacy && outfit === "wizard" && (
            <g>
              {/* Starry violet wizard hat + glowing magic wand */}
              <ellipse cx="70" cy="36" rx="38" ry="8" fill="#5b21b6" stroke="#3b0764" strokeWidth="1.5" />
              <path d="M44 35L74 2L96 35Z" fill="#7c3aed" stroke="#3b0764" strokeWidth="1.5" strokeLinejoin="round" />
              <circle cx="64" cy="24" r="2.8" fill="#fde047" />
              <circle cx="80" cy="29" r="2" fill="#fde047" />
              <line x1="108" y1="88" x2="124" y2="56" stroke="#4c1d95" strokeWidth="2.8" strokeLinecap="round" />
              <path d="M124 47L126 52L131 53L127 56L128 61L124 58L120 61L121 56L117 53L122 52Z" fill="#fde047" stroke="#d97706" strokeWidth="0.9" />
            </g>
          )}

          {!isPrivacy && outfit === "gamer" && (
            <g>
              {/* Neon cyan/pink gaming headset with glowing mic */}
              <path d="M26 70A44 42 0 0 1 114 70" stroke="#0f172a" strokeWidth="6" fill="none" strokeLinecap="round" />
              <path d="M30 66A40 38 0 0 1 110 66" stroke="#22d3ee" strokeWidth="2" fill="none" strokeLinecap="round" />
              <rect x="19" y="60" width="12" height="24" rx="6" fill="#0f172a" stroke="#ec4899" strokeWidth="2" />
              <rect x="109" y="60" width="12" height="24" rx="6" fill="#0f172a" stroke="#22d3ee" strokeWidth="2" />
              <path d="M114 82Q106 94 94 90" stroke="#334155" strokeWidth="2.4" fill="none" strokeLinecap="round" />
              <circle cx="93" cy="90" r="2.6" fill="#22d3ee" />
            </g>
          )}

          {!isPrivacy && outfit === "soccer" && (
            <g>
              {/* Classic soccer captain headband + black/white mini football */}
              <rect x="28" y="42" width="84" height="8" rx="4" fill="#16a34a" stroke="#14532d" strokeWidth="1.4" />
              <g transform="translate(106 92)">
                <circle cx="10" cy="10" r="9.5" fill="#ffffff" stroke="#0f172a" strokeWidth="1.6" />
                <polygon points="10,4.5 14,7.5 12.5,12 7.5,12 6,7.5" fill="#0f172a" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "artist" && (
            <g>
              {/* Parisian red beret + colorful painter palette */}
              <ellipse cx="70" cy="30" rx="30" ry="12" fill="#e11d48" stroke="#9f1239" strokeWidth="1.6" transform="rotate(-6 70 30)" />
              <rect x="66" y="15" width="6" height="6" rx="2" fill="#9f1239" />
              <g transform="translate(100 80) rotate(10)">
                <ellipse cx="12" cy="12" rx="12" ry="9" fill="#fde68a" stroke="#b45309" strokeWidth="1.4" />
                <circle cx="7" cy="9" r="2.2" fill="#ef4444" />
                <circle cx="12" cy="7" r="2.2" fill="#3b82f6" />
                <circle cx="17" cy="10" r="2.2" fill="#22c55e" />
                <circle cx="9" cy="15" r="2" fill="#a855f7" />
              </g>
            </g>
          )}

          {!isPrivacy && outfit === "cowboy" && (
            <g>
              {/* Classic western leather cowboy hat + golden sheriff star */}
              <path d="M22 36Q46 44 70 38Q94 44 118 36Q108 26 92 31Q88 12 70 16Q52 12 48 31Q32 26 22 36Z" fill="#92400e" stroke="#451a03" strokeWidth="1.6" strokeLinejoin="round" />
              <path d="M48 31Q70 35 92 31" stroke="#fbbf24" strokeWidth="2.8" fill="none" />
              <path d="M70 100L72 104.5L77 105L73.2 108L74.5 113L70 110.2L65.5 113L66.8 108L63 105L68 104.5Z" fill="#fbbf24" stroke="#b45309" strokeWidth="1.1" />
            </g>
          )}

          {!isPrivacy && outfit === "mashup" && (
            <g>
              {/* Hilarious Tornado Clothes Mashup! Crown + Pirate patch + Beach shades + Winter scarf + Party confetti */}
              <path d="M46 34L49 16L62 27L70 10L78 27L91 16L94 34Z" fill="#fbbf24" stroke="#b45309" strokeWidth="1.6" transform="rotate(-12 70 28)" />
              <rect x="44" y="64" width="22" height="12" rx="4" fill="#0f172a" stroke="#ec4899" strokeWidth="1.6" />
              <circle cx="84" cy="70" r="8" fill="#38bdf8" fillOpacity="0.65" stroke="#0284c7" strokeWidth="2" />
              <line x1="66" y1="69" x2="76" y2="69" stroke="#0f172a" strokeWidth="2" />
              <path d="M36 98Q70 110 104 98V106Q70 118 36 106Z" fill="#dc2626" stroke="#991b1b" strokeWidth="1.2" />
              <path d="M52 102L58 109M70 104L76 111M88 101L94 108" stroke="#fef08a" strokeWidth="2.4" />
              <circle cx="96" cy="40" r="4.5" fill="#ec4899" />
            </g>
          )}

          {/* TORNADO FLYING CLOTHES SWIRL */}
          {isTornado && (
            <g className="ytl-vali-tornado-item" pointerEvents="none">
              <ellipse cx="70" cy="68" rx="52" ry="12" stroke="#e2e8f0" strokeWidth="3" strokeDasharray="16 8" opacity="0.85" />
              <ellipse cx="70" cy="42" rx="40" ry="9" stroke="hsl(var(--primary))" strokeWidth="2.5" strokeDasharray="12 6" opacity="0.75" />
              <text x="16" y="48" fontSize="16">👒</text>
              <text x="110" y="54" fontSize="15">🕶️</text>
              <text x="22" y="96" fontSize="14">🧣</text>
              <text x="108" y="92" fontSize="15">👑</text>
            </g>
          )}

          {/* NEW EMOTION OVERLAYS */}
          {isSurprised && (
            <g className="ytl-pop-in" fill="#f59e0b" fontWeight="900">
              <text x="108" y="28" fontSize="24" stroke="#78350f" strokeWidth="0.6">!</text>
              <text x="16" y="34" fontSize="16" fill="#ef4444">!</text>
            </g>
          )}

          {isLaughing && (
            <g fill="#38bdf8" className="ytl-vali-note">
              <path d="M36 74Q30 78 32 84Q38 82 36 74Z" />
              <path d="M104 74Q110 78 108 84Q102 82 104 74Z" />
              <text x="104" y="28" fontSize="13" fill="#ec4899" fontWeight="800">JA</text>
            </g>
          )}

          {isShy && (
            <g fill="#fb7185" opacity="0.58">
              <ellipse cx="47" cy="83" rx="7" ry="4" />
              <ellipse cx="93" cy="83" rx="7" ry="4" />
            </g>
          )}

          {isProud && (
            <g className="ytl-vali-spark" fill="#fbbf24">
              <path d="M22 22L24 27L29 29L24 31L22 36L20 31L15 29L20 27Z" />
              <path d="M118 22L120 27L125 29L120 31L118 36L116 31L111 29L116 27Z" />
            </g>
          )}

          {isShivering && (
            <g stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" opacity="0.75">
              <path d="M14 58L18 66L14 74" fill="none" />
              <path d="M126 58L122 66L126 74" fill="none" />
            </g>
          )}

          {isSneaking && (
            <g className="ytl-vali-spark" fill="#f59e0b" fontSize="14" fontWeight="800">
              <text x="106" y="32">🤫</text>
            </g>
          )}

          {/* 14 NEW STUDIO ANIMATION PROPS & OVERLAYS */}
          {isGrabbing && (
            <g className="ytl-vali-spark" pointerEvents="none">
              <circle cx="98" cy="18" r="10" fill="#fef08a" opacity="0.7" />
              <path d="M90 22 Q98 6 106 16" stroke="#1e293b" strokeWidth="3.5" strokeLinecap="round" fill="none" />
              <circle cx="106" cy="16" r="5" fill="#fff7ed" stroke="#1e293b" strokeWidth="1.6" />
              <text x="112" y="16" fontSize="12">✨</text>
            </g>
          )}

          {isConfetti && (
            <g pointerEvents="none">
              <rect className="ytl-vali-confetti" x="14" y="14" width="6" height="10" rx="1.5" fill="#ec4899" transform="rotate(-18 17 19)" />
              <rect className="ytl-vali-confetti" x="118" y="18" width="6" height="9" rx="1.5" fill="#38bdf8" style={{ animationDelay: "0.2s" }} transform="rotate(22 121 22)" />
              <circle className="ytl-vali-confetti" cx="36" cy="8" r="4" fill="#fbbf24" style={{ animationDelay: "0.35s" }} />
              <circle className="ytl-vali-confetti" cx="104" cy="10" r="3.5" fill="#4ade80" style={{ animationDelay: "0.5s" }} />
              <rect className="ytl-vali-confetti" x="8" y="54" width="7" height="5" rx="1" fill="#a855f7" style={{ animationDelay: "0.15s" }} />
              <rect className="ytl-vali-confetti" x="122" y="52" width="7" height="5" rx="1" fill="#fb7185" style={{ animationDelay: "0.4s" }} />
            </g>
          )}

          {isFlying && (
            <g pointerEvents="none" opacity="0.85">
              <path d="M10 112 L34 102" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" />
              <path d="M18 126 L54 112" stroke="#bae6fd" strokeWidth="2.5" strokeLinecap="round" />
              <path d="M98 118 L128 106" stroke="#fbbf24" strokeWidth="2.5" strokeLinecap="round" />
              <text x="12" y="28" fontSize="14">⭐</text>
              <text x="116" y="34" fontSize="12">💨</text>
            </g>
          )}

          {isJuggling && (
            <g pointerEvents="none">
              <circle className="ytl-vali-juggle-ball" cx="70" cy="24" r="6" fill="#ec4899" stroke="#ffffff" strokeWidth="1.2" />
              <circle className="ytl-vali-juggle-ball" cx="70" cy="24" r="6" fill="#38bdf8" stroke="#ffffff" strokeWidth="1.2" style={{ animationDelay: "-0.36s" }} />
              <circle className="ytl-vali-juggle-ball" cx="70" cy="24" r="6" fill="#fbbf24" stroke="#ffffff" strokeWidth="1.2" style={{ animationDelay: "-0.72s" }} />
            </g>
          )}

          {isKarate && (
            <g pointerEvents="none">
              <path d="M31 53 Q70 46 109 53 L108 60 Q70 54 32 60 Z" fill="#ef4444" stroke="#991b1b" strokeWidth="1.2" />
              <path d="M107 55 L124 47 L119 56 L126 62 Z" fill="#ef4444" />
              <path d="M116 74 Q130 82 118 96" stroke="#f97316" strokeWidth="2.5" strokeLinecap="round" fill="none" />
              <text x="8" y="34" fontSize="12" fontWeight="900" fill="#ef4444">HI-YA!</text>
            </g>
          )}

          {isGuitar && (
            <g pointerEvents="none">
              <g transform="translate(26 78) rotate(-28)">
                <rect x="0" y="6" width="24" height="16" rx="7" fill="#ef4444" stroke="#1e293b" strokeWidth="1.5" />
                <circle cx="11" cy="14" r="3" fill="#fef08a" />
                <rect x="22" y="11" width="38" height="5" rx="2" fill="#f59e0b" stroke="#1e293b" strokeWidth="1.2" />
                <rect x="57" y="9" width="10" height="9" rx="2" fill="#1e293b" />
              </g>
              <text className="ytl-vali-note" x="108" y="28" fontSize="16" fill="#ef4444">🎸</text>
              <text className="ytl-vali-note" x="12" y="32" fontSize="16" fill="#a855f7" style={{ animationDelay: "0.3s" }}>⚡</text>
            </g>
          )}

          {isMate && (
            <g pointerEvents="none">
              <g transform="translate(96 72)">
                <path d="M4 10 C2 20 6 29 14 29 C22 29 26 20 24 10 Z" fill="#78350f" stroke="#451a03" strokeWidth="1.5" />
                <ellipse cx="14" cy="10" rx="10" ry="3.5" fill="#d97706" stroke="#451a03" strokeWidth="1.2" />
                <ellipse cx="14" cy="10" rx="7" ry="2" fill="#65a30d" />
                <line x1="16" y1="9" x2="25" y2="-6" stroke="#cbd5e1" strokeWidth="2.8" strokeLinecap="round" />
                <circle cx="25" cy="-6" r="1.8" fill="#94a3b8" />
                <path className="ytl-vali-steam" d="M10 3 Q8 -2 11 -7" stroke="#ffffff" strokeWidth="1.6" strokeLinecap="round" fill="none" />
                <path className="ytl-vali-steam" d="M16 2 Q19 -3 16 -8" stroke="#e2e8f0" strokeWidth="1.5" strokeLinecap="round" fill="none" style={{ animationDelay: "0.6s" }} />
              </g>
            </g>
          )}

          {isSelfie && (
            <g pointerEvents="none">
              <g transform="translate(98 58) rotate(-12)">
                <rect x="0" y="5" width="24" height="17" rx="4" fill="#1e293b" stroke="#f8fafc" strokeWidth="1.4" />
                <circle cx="12" cy="13.5" r="5" fill="#38bdf8" stroke="#f8fafc" strokeWidth="1.4" />
                <rect x="6" y="2" width="7" height="4" rx="1" fill="#475569" />
              </g>
              <g className="ytl-vali-flash">
                <path d="M110 30 L114 42 L126 46 L114 50 L110 62 L106 50 L94 46 L106 42 Z" fill="#fef08a" stroke="#f59e0b" strokeWidth="1.2" />
              </g>
            </g>
          )}

          {isParachute && (
            <g pointerEvents="none">
              <path d="M16 26 Q70 -20 124 26 Z" fill="#ec4899" stroke="#ffffff" strokeWidth="1.8" />
              <path d="M36 24 Q70 -14 104 24" fill="#38bdf8" />
              <path d="M54 24 Q70 -10 86 24" fill="#fbbf24" />
              <line x1="20" y1="26" x2="46" y2="54" stroke="#475569" strokeWidth="1.3" />
              <line x1="48" y1="25" x2="58" y2="52" stroke="#475569" strokeWidth="1.3" />
              <line x1="92" y1="25" x2="82" y2="52" stroke="#475569" strokeWidth="1.3" />
              <line x1="120" y1="26" x2="94" y2="54" stroke="#475569" strokeWidth="1.3" />
            </g>
          )}

          {isRocket && (
            <g pointerEvents="none">
              <path d="M40 124 L46 144 L52 124 Z" fill="#f97316" />
              <path d="M43 124 L46 136 L49 124 Z" fill="#fef08a" />
              <path d="M88 124 L94 144 L100 124 Z" fill="#f97316" />
              <path d="M91 124 L94 136 L97 124 Z" fill="#fef08a" />
              <circle className="ytl-vali-bubble" cx="38" cy="138" r="5" fill="#e2e8f0" opacity="0.8" />
              <circle className="ytl-vali-bubble" cx="102" cy="138" r="5" fill="#e2e8f0" opacity="0.8" style={{ animationDelay: "0.3s" }} />
            </g>
          )}

          {isMeditate && (
            <g pointerEvents="none" opacity="0.72">
              <ellipse cx="70" cy="76" rx="54" ry="50" stroke="#a855f7" strokeWidth="1.8" strokeDasharray="6 6" fill="none" />
              <ellipse cx="70" cy="76" rx="62" ry="57" stroke="#38bdf8" strokeWidth="1.2" strokeDasharray="4 8" fill="none" />
              <text x="14" y="26" fontSize="14">✨</text>
              <text x="114" y="26" fontSize="14">🧘</text>
            </g>
          )}

          {isSneeze && (
            <g pointerEvents="none">
              <path d="M96 86 Q116 78 124 88 Q112 96 98 92 Z" fill="#ffffff" stroke="#cbd5e1" strokeWidth="1.4" />
              <path d="M104 78 L120 70" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M108 86 L128 84" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
              <path d="M106 94 L124 100" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
              <text x="8" y="34" fontSize="11" fontWeight="900" fill="#0284c7">ACHÍS!</text>
            </g>
          )}

          {/* DANCING FLOATING MUSICAL NOTES */}
          {isDancing && (
            <g className="ytl-vali-note" fill="#ec4899" fontWeight="800">
              <text x="12" y="34" fontSize="16">♪</text>
              <text x="116" y="30" fontSize="14" fill="#8b5cf6">♫</text>
              <text x="122" y="58" fontSize="12" fill="#f59e0b">♪</text>
            </g>
          )}

          {/* THINKING BUBBLE DOTS */}
          {isThinking && (
            <g>
              <circle cx="108" cy="28" r="3" fill="#ffffff" stroke="hsl(var(--primary))" strokeWidth="1.4" />
              <circle cx="116" cy="21" r="4" fill="#ffffff" stroke="hsl(var(--primary))" strokeWidth="1.4" />
              <rect x="108" y="3" width="28" height="15" rx="7.5" fill="#ffffff" stroke="hsl(var(--primary))" strokeWidth="1.5" />
              <circle cx="115" cy="10.5" r="1.9" fill="hsl(var(--primary))" />
              <circle cx="122" cy="10.5" r="1.9" fill="hsl(var(--primary))" opacity="0.7" />
              <circle cx="129" cy="10.5" r="1.9" fill="hsl(var(--primary))" opacity="0.45" />
            </g>
          )}

          {/* LOVE FLOATING HEARTS */}
          {isLove && (
            <g className="ytl-vali-heart" fill="#f43f5e">
              <text x="12" y="32" fontSize="16">♥</text>
              <text x="116" y="28" fontSize="18" fill="#ec4899">♥</text>
              <text x="100" y="16" fontSize="12" fill="#fb7185">♥</text>
            </g>
          )}

          {/* DIZZY ORBITING STARS */}
          {isDizzy && (
            <g className="ytl-vali-spark">
              <path d="M34 22L35.8 25.8L39.6 27.6L35.8 29.4L34 33.2L32.2 29.4L28.4 27.6L32.2 25.8L34 22Z" fill="#fbbf24" />
              <path d="M106 20L107.6 23.4L111 25L107.6 26.6L106 30L104.4 26.6L101 25L104.4 23.4L106 20Z" fill="#f59e0b" />
              <ellipse cx="70" cy="24" rx="30" ry="6" stroke="#fbbf24" strokeWidth="1.6" strokeDasharray="5 5" opacity="0.7" />
            </g>
          )}

          {/* SLEEPING FLOATING Zzz BUBBLES */}
          {isSleeping && (
            <g className="ytl-vali-zzz" fill="#ffffff" stroke="hsl(var(--primary))" strokeWidth="0.7" fontWeight="800">
              <text x="95" y="34" fontSize="11">Z</text>
              <text x="106" y="23" fontSize="14">z</text>
              <text x="116" y="12" fontSize="10">z</text>
            </g>
          )}

          {/* PRIVACY GOLDEN PADLOCK BADGE */}
          {isPrivacy && (
            <g transform="translate(10 22)" className="ytl-pop-in">
              <circle cx="11" cy="11" r="11" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.8" />
              <path
                d="M7.8 10.5V8.6C7.8 6.8 9.2 5.4 11 5.4C12.8 5.4 14.2 6.8 14.2 8.6V10.5"
                stroke="#fbbf24"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
              <rect x="6.7" y="10.2" width="8.6" height="6.4" rx="1.8" fill="#fbbf24" />
            </g>
          )}

          {/* CELEBRATORY / GIGGLE SPARKLES */}
          {!isPrivacy && !isSleeping && !isDizzy && (isCelebrating || isWaving || isRelieved) && (
            <g className="ytl-vali-spark">
              <path
                d="M16 26L18 31.2L23.2 33.2L18 35.2L16 40.4L14 35.2L8.8 33.2L14 31.2L16 26Z"
                fill="#fbbf24"
              />
              <circle cx="124" cy="44" r="2.8" fill="#fde047" />
              {isGiggle && (
                <path
                  d="M120 20L121.5 24L125.5 25.5L121.5 27L120 31L118.5 27L114.5 25.5L118.5 24L120 20Z"
                  fill="#f43f5e"
                />
              )}
            </g>
          )}

          {/* 20 NEW STUDIO ANIMATION PROPS */}
          {isTango && (
            <g transform="translate(96 58)">
              <path d="M0 10 L14 2" stroke="#16a34a" strokeWidth="2.5" strokeLinecap="round" />
              <circle cx="15" cy="1" r="6" fill="#e11d48" />
              <circle cx="13" cy="-1" r="2.2" fill="#fda4af" />
            </g>
          )}
          {isSurfing && (
            <g>
              <ellipse cx="70" cy="128" rx="46" ry="7" fill="#06b6d4" stroke="#0e7490" strokeWidth="2" />
              <path d="M26 128 Q48 122 70 128 Q92 122 114 128" stroke="#ecfeff" strokeWidth="2" fill="none" />
              <path d="M14 134 Q30 126 46 134 Q62 126 78 134 Q94 126 110 134 Q120 129 128 134" stroke="#38bdf8" strokeWidth="3" strokeLinecap="round" fill="none" />
            </g>
          )}
          {isSkiing && (
            <g>
              <rect x="40" y="56" width="60" height="16" rx="8" fill="#0ea5e9" opacity="0.82" stroke="#0f172a" strokeWidth="2" />
              <line x1="20" y1="126" x2="54" y2="128" stroke="#f43f5e" strokeWidth="4" strokeLinecap="round" />
              <line x1="86" y1="128" x2="120" y2="126" stroke="#f43f5e" strokeWidth="4" strokeLinecap="round" />
              <circle cx="18" cy="112" r="3" fill="#e0f2fe" />
              <circle cx="122" cy="108" r="3.5" fill="#ffffff" />
            </g>
          )}
          {isPaperPlane && (
            <g transform="translate(96 14) rotate(-14)">
              <polygon points="0,12 28,0 14,22 10,14" fill="#f8fafc" stroke="#475569" strokeWidth="1.5" strokeLinejoin="round" />
              <path d="M-24 22 Q-8 14 2 12" stroke="#94a3b8" strokeWidth="1.8" strokeDasharray="3 3" fill="none" />
            </g>
          )}
          {isMapCheck && (
            <g transform="translate(36 86)">
              <polygon points="0,6 22,0 44,6 66,0 66,30 44,36 22,30 0,36" fill="#fef3c7" stroke="#92400e" strokeWidth="2" strokeLinejoin="round" />
              <path d="M22 0 V30 M44 6 V36" stroke="#d97706" strokeWidth="1.5" />
              <path d="M12 18 Q30 10 52 22" stroke="#ef4444" strokeWidth="2" strokeDasharray="3 2" fill="none" />
              <circle cx="52" cy="22" r="2.8" fill="#ef4444" />
            </g>
          )}
          {isSalute && (
            <g transform="translate(106 20)" className="ytl-vali-spark">
              <path d="M0 10 L4 0 L8 10 L18 10 L10 16 L13 26 L4 20 L-5 26 L-2 16 L-10 10 Z" fill="#fbbf24" transform="scale(0.65)" />
            </g>
          )}
          {isRofl && (
            <g fill="#38bdf8">
              <ellipse cx="32" cy="70" rx="5" ry="3" transform="rotate(-24 32 70)" />
              <ellipse cx="108" cy="70" rx="5" ry="3" transform="rotate(24 108 70)" />
              <text x="14" y="34" fontSize="13" fontWeight="900" fill="#f43f5e">HA</text>
              <text x="104" y="28" fontSize="13" fontWeight="900" fill="#fbbf24">JA</text>
            </g>
          )}
          {isYawn && (
            <g>
              <ellipse cx="70" cy="84" rx="10" ry="12" fill="#9f1239" stroke="#0f172a" strokeWidth="2" />
              <text x="104" y="30" fontSize="14" fontWeight="700" fill="#94a3b8">z</text>
              <text x="114" y="20" fontSize="11" fontWeight="700" fill="#cbd5e1">z</text>
            </g>
          )}
          {isJumpScare && (
            <g fill="#ef4444" fontWeight="900" fontSize="22">
              <text x="58" y="22">!?</text>
            </g>
          )}
          {isPout && (
            <g fill="#fb7185" opacity="0.72">
              <circle cx="42" cy="80" r="8" />
              <circle cx="98" cy="80" r="8" />
              <path d="M58 84 Q70 78 82 84" stroke="#881337" strokeWidth="2.5" strokeLinecap="round" fill="none" />
            </g>
          )}
          {isApplause && (
            <g className="ytl-vali-spark" fill="#fbbf24">
              <path d="M22 36L24 41L29 43L24 45L22 50L20 45L15 43L20 41Z" />
              <path d="M118 34L120 39L125 41L120 43L118 48L116 43L111 41L116 39Z" />
              <path d="M70 8L72 13L77 15L72 17L70 22L68 17L63 15L68 13Z" />
            </g>
          )}
          {isHiccup && (
            <g>
              <rect x="92" y="18" width="38" height="20" rx="8" fill="#ffffff" stroke="#f43f5e" strokeWidth="2" />
              <text x="100" y="32" fontSize="10" fontWeight="800" fill="#e11d48">¡HIP!</text>
            </g>
          )}
          {isUmbrella && (
            <g>
              <path d="M70 10 C38 10 20 26 18 40 Q31 34 44 40 Q57 34 70 40 Q83 34 96 40 Q109 34 122 40 C120 26 102 10 70 10 Z" fill="#ec4899" stroke="#831843" strokeWidth="2" />
              <line x1="70" y1="10" x2="70" y2="54" stroke="#831843" strokeWidth="3" strokeLinecap="round" />
              <line x1="22" y1="54" x2="18" y2="66" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="118" y1="52" x2="114" y2="64" stroke="#38bdf8" strokeWidth="2.2" strokeLinecap="round" />
              <line x1="126" y1="74" x2="122" y2="86" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" />
            </g>
          )}
          {isMagic && (
            <g>
              <line x1="98" y1="86" x2="122" y2="42" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" />
              <line x1="116" y1="53" x2="122" y2="42" stroke="#f8fafc" strokeWidth="4" strokeLinecap="round" />
              <path d="M122 24L124.5 31L131.5 33.5L124.5 36L122 43L119.5 36L112.5 33.5L119.5 31Z" fill="#fde047" />
              <circle cx="24" cy="36" r="4" fill="#c084fc" opacity="0.8" />
              <circle cx="106" cy="24" r="3" fill="#38bdf8" opacity="0.9" />
            </g>
          )}
          {isNinja && (
            <g>
              <circle cx="26" cy="96" r="14" fill="#cbd5e1" opacity="0.72" />
              <circle cx="114" cy="94" r="12" fill="#e2e8f0" opacity="0.68" />
              <rect x="34" y="48" width="72" height="10" rx="5" fill="#1e293b" />
              <path d="M104 52 L126 44 L120 56 Z" fill="#ef4444" />
            </g>
          )}
          {isSkateboard && (
            <g>
              <rect x="24" y="122" width="92" height="9" rx="4.5" fill="#7c3aed" stroke="#4c1d95" strokeWidth="1.8" />
              <circle cx="42" cy="134" r="5" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.5" />
              <circle cx="98" cy="134" r="5" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.5" />
            </g>
          )}
          {isBubbles && (
            <g fill="none" strokeWidth="1.8">
              <circle cx="24" cy="40" r="8" stroke="#38bdf8" fill="#e0f2fe" fillOpacity="0.45" />
              <circle cx="116" cy="30" r="10" stroke="#c084fc" fill="#f3e8ff" fillOpacity="0.45" />
              <circle cx="104" cy="14" r="5" stroke="#f472b6" fill="#fce7f3" fillOpacity="0.5" />
              <circle cx="18" cy="20" r="4" stroke="#2dd4bf" fill="#ccfbf1" fillOpacity="0.5" />
            </g>
          )}
          {isDj && (
            <g>
              <path d="M32 62 C32 28 108 28 108 62" stroke="#1e293b" strokeWidth="6" fill="none" strokeLinecap="round" />
              <rect x="22" y="54" width="14" height="24" rx="7" fill="#ec4899" stroke="#1e293b" strokeWidth="2" />
              <rect x="104" y="54" width="14" height="24" rx="7" fill="#ec4899" stroke="#1e293b" strokeWidth="2" />
              <text x="114" y="28" fontSize="15" fontWeight="800" fill="#8b5cf6">♫</text>
              <text x="12" y="32" fontSize="14" fontWeight="800" fill="#06b6d4">♪</text>
            </g>
          )}
          {isLowBattery && (
            <g transform="translate(52 14)">
              <rect x="0" y="0" width="32" height="16" rx="3" fill="#0f172a" stroke="#475569" strokeWidth="2" />
              <rect x="32" y="5" width="4" height="6" rx="1" fill="#475569" />
              <rect x="3" y="3" width="6" height="10" rx="1" fill="#ef4444" />
            </g>
          )}
          {isPaparazzi && (
            <g transform="translate(92 64)">
              <rect x="0" y="4" width="30" height="20" rx="5" fill="#1e293b" stroke="#0f172a" strokeWidth="1.5" />
              <circle cx="15" cy="14" r="6" fill="#38bdf8" stroke="#e2e8f0" strokeWidth="1.8" />
              <polygon points="26,-8 30,2 40,4 30,8 28,18 22,8 12,6 22,2" fill="#fef08a" opacity="0.95" />
            </g>
          )}
        </g>
      </g>
    </svg>
  );
});
