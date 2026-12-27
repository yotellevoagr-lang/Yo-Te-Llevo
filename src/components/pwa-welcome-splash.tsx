"use client";

import { useEffect, useState, useCallback, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/auth/auth-provider";
import { ValiMascotSvg } from "@/components/client/vali-mascot-svg";
import { detectIsStandalone } from "@/hooks/use-pwa-install";
import { getCachedPublicCatalogSync } from "@/lib/public-catalog-client";
import { getPwaWelcomeMessage, resolveValiOutfit } from "@/lib/vali-physics-utils";
import { playValiSound } from "@/lib/vali-sound-fx";
import { getDisplayUrl } from "@/lib/utils";
import type { ValiMood } from "@/lib/client-experience-utils";
import { ArrowRight, Compass, Hand } from "lucide-react";

const BASE_DURATION_MS = 7000;
let hasShownSplashThisBoot = false;

const SPLASH_VALI_REPLIES = [
  "¡Jaja, qué lindo saludarte! Ya tengo las rueditas listas para tu próximo viaje.",
  "¡Holaaa! Tocame en cualquier momento para pedirme un viaje, cuotas, clima o cambiarme de traje.",
  "¡Chocá esos cinco! Vamos a buscar tu próxima escapada con Yo Te Llevo.",
];

const LOCAL_SPLASH_LOGO = "/icons/icon-192x192.png";

function readInitialCachedLogoUrl(): string | null {
  if (typeof window === "undefined") return null;
  try {
    const cat = getCachedPublicCatalogSync();
    if (cat?.settings?.general?.logoUrl) {
      return cat.settings.general.logoUrl;
    }
    const raw = localStorage.getItem("ytl_general_settings");
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed?.logoUrl) return String(parsed.logoUrl);
    }
  } catch {
    // ignore storage restrictions
  }
  return null;
}

/**
 * Interactive PWA Welcome Splash:
 * - Respects the admin's uploaded logo (uses uploaded logoUrl from R2/Firestore, then /api/pwa/icon?size=192,
 *   then bundled /icons/icon-192x192.png, framed cleanly on a dark brand badge).
 * - Stays visible ~5.8s so Vali can genuinely greet and interact with the user right on the logo screen.
 * - Tapping Vali or "¡Hola Vali!" triggers a playful hop + giggle reply and extends the splash comfortably.
 */
export function PwaWelcomeSplash() {
  const { user, logoUrl } = useAuth();
  const pathname = usePathname() || "/";
  const router = useRouter();

  const [visible, setVisible] = useState(false);
  const [closing, setClosing] = useState(false);
  const [cachedLogo, setCachedLogo] = useState<string | null>(null);
  const [logoTier, setLogoTier] = useState<0 | 1 | 2>(0);
  const [valiMood, setValiMood] = useState<ValiMood | "giggle">("waving");
  const [valiHop, setValiHop] = useState(true);
  const [replyIdx, setReplyIdx] = useState(-1);
  const [paused, setPaused] = useState(false);
  const [welcomeMsg, setWelcomeMsg] = useState<{ greeting: string; subtitle: string }>(
    () => getPwaWelcomeMessage(12)
  );

  const timerRef = useRef<number | null>(null);
  const startedRef = useRef(false);

  const dismiss = useCallback(() => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setClosing(true);
    window.setTimeout(() => {
      setVisible(false);
      setClosing(false);
    }, 320);
  }, []);

  const scheduleAutoDismiss = useCallback(
    (ms: number) => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => {
        dismiss();
      }, ms);
    },
    [dismiss]
  );

  useEffect(() => {
    if (typeof window === "undefined" || startedRef.current) return;

    const params = new URLSearchParams(window.location.search);
    const forcePreview = params.get("pwa_splash") === "1";
    const fromPwaLaunch = params.get("source") === "pwa" || params.get("source") === "twa";
    const isStandalone = detectIsStandalone();

    if (!forcePreview && !isStandalone && !fromPwaLaunch) return;
    if (!forcePreview && hasShownSplashThisBoot) return;

    hasShownSplashThisBoot = true;
    startedRef.current = true;
    setCachedLogo(readInitialCachedLogoUrl());
    setWelcomeMsg(getPwaWelcomeMessage(new Date().getHours(), null));
    setVisible(true);

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)"
    ).matches;
    const duration = reducedMotion ? 4000 : BASE_DURATION_MS;

    const armTimer = () => scheduleAutoDismiss(duration);
    if (document.readyState === "complete") {
      armTimer();
    } else {
      window.addEventListener("load", armTimer, { once: true });
    }

    return () => {
      window.removeEventListener("load", armTimer);
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, [scheduleAutoDismiss]);

  useEffect(() => {
    if (!visible || !user) return;
    const firstName =
      (user as { name?: string; displayName?: string } | null)?.name?.trim().split(/\s+/)[0] ||
      (user as { displayName?: string } | null)?.displayName?.trim().split(/\s+/)[0] ||
      null;
    if (firstName) {
      setWelcomeMsg(getPwaWelcomeMessage(new Date().getHours(), firstName));
    }
  }, [visible, user]);

  // Reset image failure tier if uploaded logoUrl arrives from AuthProvider
  useEffect(() => {
    if (logoUrl) {
      setLogoTier(0);
    }
  }, [logoUrl]);

  const handleGreetVali = () => {
    const next = (replyIdx + 1) % SPLASH_VALI_REPLIES.length;
    setReplyIdx(next);
    setPaused(true);
    setValiMood(next % 2 === 0 ? "giggle" : "celebrating");
    setValiHop(false);
    window.requestAnimationFrame(() => setValiHop(true));
    playValiSound("giggle");
    // Give the user plenty of time after interacting with Vali
    scheduleAutoDismiss(6500);
  };

  const handleGoToTours = () => {
    dismiss();
    router.push("/tours");
  };

  if (!visible) return null;

  const outfit = resolveValiOutfit({ pathname });
  const resolvedRawLogo = logoUrl || cachedLogo;
  const primaryLogoSrc = resolvedRawLogo
    ? getDisplayUrl(resolvedRawLogo)
    : "/api/pwa/icon?size=192";
  const displayLogoSrc =
    logoTier === 0
      ? primaryLogoSrc
      : logoTier === 1
        ? LOCAL_SPLASH_LOGO
        : null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Bienvenida Yo Te Llevo"
      className={`fixed inset-0 z-[120] flex flex-col items-center justify-center px-6 bg-gradient-to-b from-[#FAF5F0] via-[#FFF9F7] to-[#FCE9F0] dark:from-[#161318] dark:via-[#1D1620] dark:to-[#251520] transition-opacity duration-300 ${
        closing ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      <div className="w-full max-w-sm flex flex-col items-center text-center space-y-5">
        {/* Agency Uploaded Logo — Dark seamless frame matching the official brand logo */}
        <div className="flex flex-col items-center gap-3">
          <div className="w-[96px] h-[96px] rounded-[26px] bg-black shadow-xl ring-2 ring-primary/25 flex items-center justify-center overflow-hidden">
            {displayLogoSrc ? (
              <img
                src={displayLogoSrc}
                alt="Logo YO TE LLEVO"
                width={96}
                height={96}
                loading="eager"
                decoding="async"
                onError={() =>
                  setLogoTier((prev) => {
                    if (prev === 0 && primaryLogoSrc !== LOCAL_SPLASH_LOGO) return 1;
                    return 2;
                  })
                }
                className="w-full h-full object-contain"
              />
            ) : (
              <div className="w-full h-full rounded-2xl bg-primary text-primary-foreground font-headline text-2xl flex items-center justify-center">
                YTL
              </div>
            )}
          </div>
          <span className="font-headline text-2xl tracking-tight text-foreground">
            YO TE LLEVO
          </span>
        </div>

        {/* Interactive Vali Welcome Card right on the launch screen */}
        <div className="w-full rounded-3xl bg-white/95 dark:bg-card/95 border border-primary/20 shadow-xl px-5 py-5 flex flex-col items-center gap-3.5">
          <button
            type="button"
            onClick={handleGreetVali}
            aria-label="Saludar a Vali"
            className="group relative focus:outline-none cursor-pointer"
          >
            <div className={valiHop ? "ytl-vali-hop" : ""}>
              <ValiMascotSvg
                size={108}
                mood={valiMood}
                outfit={outfit}
                hop={valiHop}
              />
            </div>
            <span className="sr-only">Tocá a Vali para saludar</span>
          </button>

          <div className="space-y-1.5">
            <h2 className="font-headline text-xl text-foreground leading-snug">
              {welcomeMsg.greeting}
            </h2>
            <p className="text-sm text-muted-foreground leading-relaxed">
              {replyIdx >= 0 ? SPLASH_VALI_REPLIES[replyIdx] : welcomeMsg.subtitle}
            </p>
          </div>

          {/* Interactive Actions right during the splash */}
          <div className="w-full grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={handleGreetVali}
              className="min-h-[44px] px-3 rounded-2xl bg-primary/10 text-primary hover:bg-primary/15 text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Hand className="w-4 h-4 shrink-0" />
              <span>¡Hola Vali!</span>
            </button>
            <button
              type="button"
              onClick={handleGoToTours}
              className="min-h-[44px] px-3 rounded-2xl border border-border bg-background hover:bg-muted text-foreground text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
            >
              <Compass className="w-4 h-4 shrink-0 text-primary" />
              <span>Ver salidas</span>
            </button>
          </div>
        </div>

        <button
          type="button"
          onClick={dismiss}
          className="inline-flex items-center justify-center gap-2 min-h-[46px] w-full max-w-[240px] px-6 rounded-2xl bg-primary text-primary-foreground text-sm font-semibold shadow-md hover:opacity-95 active:scale-95 transition-all"
        >
          <span>Entrar al inicio</span>
          <ArrowRight className="w-4 h-4" />
        </button>

        {!paused && (
          <p className="text-[11px] text-muted-foreground/80">
            Tocá a Vali para saludar o entrá cuando quieras
          </p>
        )}
      </div>
    </div>
  );
}
