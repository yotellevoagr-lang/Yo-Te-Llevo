"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Bot,
  Calendar,
  CloudSun,
  Compass,
  Droplets,
  ExternalLink,
  Instagram,
  Facebook,
  Mail,
  MapPin,
  MessageCircle,
  MousePointer2,
  Pause,
  Phone,
  RotateCcw,
  Send,
  Sparkles,
  Thermometer,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ValiMascotSvg } from "./vali-mascot-svg";
import { type ValiMood } from "@/lib/client-experience-utils";
import {
  executeValiFlowNode,
  getDefaultValiMenuOptions,
  getValiRoamingStateForSection,
  resolveValiProgrammedReply,
  type ValiBotUserContext,
  type ValiLinkItem,
  type ValiQuickOption,
} from "@/lib/vali-bot-utils";
import {
  buildStaffOperationalSnapshot,
  buildStaffWelcomeMessage,
  detectValiPanelContext,
  getValiPanelIdentity,
  getValiStaffPetQuip,
  getValiStaffSectionContext,
  resolveValiStaffProgrammedReply,
  shouldRenderValiOnPath,
  type ValiStaffOperationalSnapshot,
} from "@/lib/vali-staff-utils";
import {
  computeRespectfulFollowTarget,
  getSectionWaypoint,
  getValiPetQuip,
  stepValiKinematics,
  type ValiKinematicState,
  type Vec2,
} from "@/lib/vali-physics-utils";
import {
  getAllFromCollection_client,
  getCachedCollectionSync,
  getDocumentById,
  getReservationsForPassenger,
} from "@/lib/firestore-services";
import {
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import { useAuth } from "@/components/auth/auth-provider";
import type { ChatbotNode, Flyer, GeneralSettings, Passenger, Reservation, Tour } from "@/lib/types";
import { cn, getDisplayUrl } from "@/lib/utils";

const VALI_MINIMIZED_KEY = "ytl_vali_minimized_v2";
const VALI_MODE_KEY = "ytl_vali_motion_mode_v2";
const VALI_STAFF_MODE_KEY = "ytl_vali_motion_mode_staff_v1";

type ValiMotionMode = "follow" | "sections" | "parked";

interface WeatherData {
  city: string;
  temp: string;
  feelsLike: string;
  desc: string;
  humidity: string;
  forecast: string;
}

interface ChatTourSummary {
  id: string;
  destination: string;
  date: string | Date;
  price: number;
  currency?: string;
  days?: number;
  nights?: number;
  backgroundImage?: string;
  category?: string;
}

interface ValiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: "ai" | "bot";
  tours?: ChatTourSummary[];
  links?: ValiLinkItem[];
  weather?: WeatherData | null;
  isComparison?: boolean;
  quickOptions?: ValiQuickOption[];
}

function renderFormattedText(text: string): React.ReactNode {
  const lines = (text || "").split("\n");
  return lines.map((line, lineIdx) => {
    const parts = line.split(/(\*\*[^*]+\*\*|\*[^*]+\*)/g);
    const rendered = parts.map((part, idx) => {
      if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
        return (
          <strong key={idx} className="font-semibold text-foreground">
            {part.slice(2, -2)}
          </strong>
        );
      }
      if (part.startsWith("*") && part.endsWith("*") && part.length > 2) {
        return (
          <em key={idx} className="italic opacity-80">
            {part.slice(1, -1)}
          </em>
        );
      }
      return <React.Fragment key={idx}>{part}</React.Fragment>;
    });

    return (
      <React.Fragment key={lineIdx}>
        {rendered}
        {lineIdx < lines.length - 1 && <br />}
      </React.Fragment>
    );
  });
}

function LinkBadgeIcon({ icon }: { icon?: string }) {
  switch (icon) {
    case "whatsapp":
      return <MessageCircle className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />;
    case "phone":
      return <Phone className="w-3.5 h-3.5 text-primary shrink-0" />;
    case "email":
      return <Mail className="w-3.5 h-3.5 text-primary shrink-0" />;
    case "instagram":
      return <Instagram className="w-3.5 h-3.5 text-pink-500 shrink-0" />;
    case "facebook":
      return <Facebook className="w-3.5 h-3.5 text-blue-500 shrink-0" />;
    default:
      return <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />;
  }
}

export function ValiCompanion() {
  const pathname = usePathname();
  const { user, userRole } = useAuth();

  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [motionMode, setMotionMode] = useState<ValiMotionMode>("follow");

  // Section awareness & playful reactions
  const [activeSection, setActiveSection] = useState<string>("hero");
  const [speechText, setSpeechText] = useState<string | null>(null);
  const [isHopping, setIsHopping] = useState(false);
  const [isGiggling, setIsGiggling] = useState(false);
  const [petCount, setPetCount] = useState(0);
  const bubbleTimerRef = useRef<number | null>(null);
  const hopTimerRef = useRef<number | null>(null);
  const giggleTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);

  // Physics refs + throttled rig visual state
  const actorRef = useRef<HTMLDivElement | null>(null);
  const pointerRef = useRef<Vec2>({ x: 320, y: 420 });
  const lastPointerMoveRef = useRef<number>(0);
  const hasPointerMovedRef = useRef<boolean>(false);
  const kinematicRef = useRef<ValiKinematicState>({
    x: 80,
    y: 520,
    vx: 0,
    vy: 0,
    wheelAngle: 0,
    leanDeg: 0,
    squashX: 1,
    squashY: 1,
    lookX: 0,
    lookY: 0,
    isMoving: false,
    facingDir: 1,
  });

  const [rigVisual, setRigVisual] = useState({
    lookX: 0,
    lookY: 0,
    wheelAngle: 0,
    leanDeg: 0,
    squashX: 1,
    squashY: 1,
    speedRatio: 0,
    isMoving: false,
  });

  // Unified AI + Programmed Bot data & state
  const [tours, setTours] = useState<Tour[]>([]);
  const [flows, setFlows] = useState<ChatbotNode[]>([]);
  const [settings, setSettings] = useState<GeneralSettings | null>(null);
  const [userContext, setUserContext] = useState<ValiBotUserContext | null>(null);
  const [staffSnapshot, setStaffSnapshot] = useState<ValiStaffOperationalSnapshot | null>(null);
  const [messages, setMessages] = useState<ValiChatMessage[]>([]);
  const [inputValue, setInputValue] = useState("");
  const [isThinking, setIsThinking] = useState(false);
  const [activeMood, setActiveMood] = useState<ValiMood>("waving");
  const [lastMode, setLastMode] = useState<"ai" | "bot" | "hybrid">("hybrid");
  const [surpriseSeed, setSurpriseSeed] = useState(1);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dataLoadedRef = useRef(false);
  const staffDataLoadedRef = useRef(false);
  const lastPanelRef = useRef<string | null>(null);

  const panelContext = useMemo(() => detectValiPanelContext(pathname), [pathname]);
  const isStaffPanel = panelContext !== "client";
  const panelIdentity = useMemo(() => getValiPanelIdentity(panelContext), [panelContext]);

  const shouldRender = useMemo(() => {
    if (!shouldRenderValiOnPath(pathname)) return false;
    if (panelContext === "admin") return userRole === "admin";
    if (panelContext === "employee") return userRole === "employee" || userRole === "admin";
    return true;
  }, [pathname, panelContext, userRole]);

  const staffSectionContext = useMemo(
    () => (isStaffPanel ? getValiStaffSectionContext(panelContext, pathname) : null),
    [isStaffPanel, panelContext, pathname]
  );

  const roamingState = useMemo(() => {
    if (staffSectionContext) {
      return {
        section: staffSectionContext.sectionKey,
        mood: staffSectionContext.mood,
        bubble: staffSectionContext.bubble,
        railPreset: "bottom-left" as const,
        tiltDeg: 0,
      };
    }
    return getValiRoamingStateForSection(activeSection, pathname);
  }, [staffSectionContext, activeSection, pathname]);

  const showBubble = useCallback((text: string, durationMs = 4200) => {
    setSpeechText(text);
    if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
    bubbleTimerRef.current = window.setTimeout(() => setSpeechText(null), durationMs);
  }, []);

  const triggerHop = useCallback(() => {
    setIsHopping(true);
    if (hopTimerRef.current) window.clearTimeout(hopTimerRef.current);
    hopTimerRef.current = window.setTimeout(() => setIsHopping(false), 620);
  }, []);

  // Hydrate initial position & panel-appropriate motion preferences
  useEffect(() => {
    setMounted(true);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const initialPos = getSectionWaypoint("hero", { width: w, height: h });
    kinematicRef.current = {
      ...kinematicRef.current,
      x: initialPos.x,
      y: initialPos.y,
    };
    pointerRef.current = { x: w * 0.5, y: h * 0.45 };

    try {
      if (localStorage.getItem(VALI_MINIMIZED_KEY) === "1") setIsMinimized(true);
    } catch {}
  }, []);

  // Sync motion mode whenever switching between client and staff panels (staff defaults to calm parked corner!)
  useEffect(() => {
    if (!mounted) return;
    const w = window.innerWidth;
    try {
      if (isStaffPanel) {
        const savedStaff = localStorage.getItem(VALI_STAFF_MODE_KEY) as ValiMotionMode | null;
        if (savedStaff === "follow" || savedStaff === "sections" || savedStaff === "parked") {
          setMotionMode(savedStaff);
        } else {
          setMotionMode("parked");
        }
      } else {
        const savedClient = localStorage.getItem(VALI_MODE_KEY) as ValiMotionMode | null;
        if (savedClient === "follow" || savedClient === "sections" || savedClient === "parked") {
          setMotionMode(savedClient);
        } else if (w < 768) {
          setMotionMode("sections");
        } else {
          setMotionMode("follow");
        }
      }
    } catch {}
  }, [mounted, isStaffPanel]);

  // Custom event so any button on the site can summon Vali
  useEffect(() => {
    const openVali = () => {
      setIsMinimized(false);
      setIsOpen(true);
    };
    window.addEventListener("ytl:open-vali", openVali);
    return () => window.removeEventListener("ytl:open-vali", openVali);
  }, []);

  // Track mouse pointer globally for cursor-following & 2.5D Yeti look tracking
  useEffect(() => {
    if (!mounted || !shouldRender || isMinimized) return;
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      pointerRef.current = { x: e.clientX, y: e.clientY };
      lastPointerMoveRef.current = performance.now();
      hasPointerMovedRef.current = true;
    };
    window.addEventListener("pointermove", onPointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", onPointerMove);
  }, [mounted, shouldRender, isMinimized]);

  // Detect active page section on scroll (client pages only)
  useEffect(() => {
    if (!mounted || !shouldRender || isStaffPanel) return;

    const detectSection = () => {
      const nodes = Array.from(document.querySelectorAll<HTMLElement>("[data-vali-section]"));
      if (nodes.length === 0) {
        setActiveSection("default");
        return;
      }
      const focusLine = window.innerHeight * 0.42;
      let bestSection = nodes[0].dataset.valiSection || "hero";
      let bestDistance = Number.POSITIVE_INFINITY;

      for (const el of nodes) {
        const rect = el.getBoundingClientRect();
        if (rect.top <= focusLine && rect.bottom >= focusLine) {
          bestSection = el.dataset.valiSection || bestSection;
          bestDistance = 0;
          break;
        }
        const center = (rect.top + rect.bottom) / 2;
        const dist = Math.abs(center - focusLine);
        if (dist < bestDistance) {
          bestDistance = dist;
          bestSection = el.dataset.valiSection || bestSection;
        }
      }

      setActiveSection((prev) => {
        if (prev === bestSection) return prev;
        const nextMeta = getValiRoamingStateForSection(bestSection, pathname);
        if (!isOpen) {
          showBubble(nextMeta.bubble, 4000);
          triggerHop();
        }
        return bestSection;
      });
    };

    detectSection();
    window.addEventListener("scroll", detectSection, { passive: true });
    return () => window.removeEventListener("scroll", detectSection);
  }, [mounted, shouldRender, isStaffPanel, pathname, isOpen, showBubble, triggerHop]);

  // Brief contextual greeting bubble on route arrival (with subtle hop on staff section transitions)
  useEffect(() => {
    if (!mounted || !shouldRender || isMinimized || isOpen) return;
    const delayMs = isStaffPanel ? 450 : 900;
    const t = window.setTimeout(() => {
      showBubble(roamingState.bubble, isStaffPanel ? 5200 : 4600);
      if (isStaffPanel) triggerHop();
    }, delayMs);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mounted, shouldRender, pathname, isMinimized, isStaffPanel]);

  // 60fps Physics & Steering Animation Loop (GPU translate3d + spinning caster wheels + 2.5D Yeti face!)
  useEffect(() => {
    if (!mounted || !shouldRender || isMinimized) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let rafId = 0;
    let lastTime = performance.now();
    let lastRigSync = 0;
    let lastSidebarCheck = 0;
    let staffSidebarRight = 0;

    const tick = (now: number) => {
      const dtSec = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const isCompact = w < 768;
      const current = kinematicRef.current;

      if (isStaffPanel && !isCompact && now - lastSidebarCheck > 320) {
        lastSidebarCheck = now;
        const sidebarEl = document.querySelector<HTMLElement>('[data-sidebar="sidebar"]');
        if (sidebarEl) {
          const rect = sidebarEl.getBoundingClientRect();
          staffSidebarRight = rect.width > 120 && rect.right > 120 ? rect.right : 0;
        } else {
          staffSidebarRight = 0;
        }
      }

      const staffDockX =
        isStaffPanel && !isCompact && staffSidebarRight > 120
          ? Math.min(w - 110, staffSidebarRight + 54)
          : isCompact
            ? 52
            : 70;

      // Determine target waypoint based on mode & open chat state
      let target: Vec2;
      let parked = prefersReduced || motionMode === "parked";

      if (isOpen) {
        // When chatting, smoothly park Vali at bottom-left corner with comfortable breathing room
        target = { x: isCompact ? 56 : 74, y: h - 76 };
        parked = false;
      } else if (parked) {
        target = { x: staffDockX, y: h - 78 };
        if (Math.hypot(target.x - current.x, target.y - current.y) > 8 && !prefersReduced) {
          parked = false;
        }
      } else if (motionMode === "follow" && !isCompact && hasPointerMovedRef.current) {
        const msSincePointer = now - lastPointerMoveRef.current;
        if (msSincePointer < 6500) {
          target = computeRespectfulFollowTarget({
            pointer: pointerRef.current,
            current: { x: current.x, y: current.y },
            viewport: { width: w, height: h },
            safeOffset: 112,
          });
        } else {
          // Gentle autonomous patrol along section waypoint when cursor is idle
          target = getSectionWaypoint(activeSection, { width: w, height: h });
        }
      } else {
        target = getSectionWaypoint(activeSection, { width: w, height: h });
      }

      const lookTarget = hasPointerMovedRef.current
        ? pointerRef.current
        : { x: w * 0.5, y: h * 0.45 };

      const nextState = stepValiKinematics({
        state: current,
        target,
        lookTarget,
        bounds: {
          width: w,
          height: h,
          marginX: isCompact ? 48 : 58,
          marginTop: 96,
          marginBottom: 72,
        },
        dtSec,
        parked,
      });

      kinematicRef.current = nextState;

      // Direct GPU transform on container -> crisp 60fps with zero layout thrash
      if (actorRef.current) {
        actorRef.current.style.transform = `translate3d(${Math.round(nextState.x - 44)}px, ${Math.round(nextState.y - 46)}px, 0)`;
        actorRef.current.setAttribute("data-vali-x", String(Math.round(nextState.x)));
        actorRef.current.setAttribute("data-vali-y", String(Math.round(nextState.y)));
      }

      // Sync SVG character rig state at ~30fps when moving or looking changes meaningfully
      if (now - lastRigSync > 32) {
        lastRigSync = now;
        const speedRatio = Math.min(1, Math.hypot(nextState.vx, nextState.vy) / 380);
        setRigVisual((prev) => {
          const changed =
            Math.abs(prev.lookX - nextState.lookX) > 0.015 ||
            Math.abs(prev.lookY - nextState.lookY) > 0.015 ||
            Math.abs(prev.wheelAngle - nextState.wheelAngle) > 1.5 ||
            Math.abs(prev.leanDeg - nextState.leanDeg) > 0.25 ||
            prev.isMoving !== nextState.isMoving;
          if (!changed) return prev;
          return {
            lookX: nextState.lookX,
            lookY: nextState.lookY,
            wheelAngle: nextState.wheelAngle,
            leanDeg: nextState.leanDeg,
            squashX: nextState.squashX,
            squashY: nextState.squashY,
            speedRatio,
            isMoving: nextState.isMoving,
          };
        });
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [mounted, shouldRender, isMinimized, isOpen, motionMode, activeSection, isStaffPanel]);

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (hopTimerRef.current) window.clearTimeout(hopTimerRef.current);
      if (giggleTimerRef.current) window.clearTimeout(giggleTimerRef.current);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
    };
  }, []);

  // Build panel-aware welcome message
  const createWelcomeMessage = useCallback(
    (loadedFlows: ChatbotNode[], snapshotOverride?: ValiStaffOperationalSnapshot | null): ValiChatMessage => {
      if (panelContext === "admin" || panelContext === "employee") {
        const staffWelcome = buildStaffWelcomeMessage({
          panel: panelContext,
          pathname,
          userName: (user as any)?.name || null,
          snapshot: snapshotOverride !== undefined ? snapshotOverride : staffSnapshot,
        });
        return {
          id: "vali-welcome",
          role: "assistant",
          content: staffWelcome.content,
          mode: "bot",
          quickOptions: staffWelcome.quickOptions,
        };
      }

      const startNode = loadedFlows.find((n) => n.id.toLowerCase() === "inicio");
      const userName = (user as any)?.name ? `, **${String((user as any).name).split(" ")[0]}**` : "";
      const greeting = startNode?.message
        ? startNode.message
        : `¡Hola${userName}! Soy **Vali**, tu asistente viajera de YO TE LLEVO. Escribime lo que necesites o tocá una opción rápida para empezar:`;

      return {
        id: "vali-welcome",
        role: "assistant",
        content: greeting,
        mode: "bot",
        quickOptions: getDefaultValiMenuOptions(loadedFlows),
      };
    },
    [panelContext, pathname, staffSnapshot, user]
  );

  // Reset welcome conversation cleanly whenever switching panels (client <-> admin <-> employee)
  // or navigating between staff sections while only the welcome message is present
  useEffect(() => {
    if (lastPanelRef.current && lastPanelRef.current !== panelContext) {
      setMessages([createWelcomeMessage(flows)]);
      setLastMode("hybrid");
      setActiveMood("waving");
    } else if (
      isStaffPanel &&
      messages.length === 1 &&
      messages[0]?.id === "vali-welcome"
    ) {
      setMessages([createWelcomeMessage(flows)]);
    }
    lastPanelRef.current = panelContext;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [panelContext, pathname]);

  // Lazily load real tours, admin chatbot flows, settings, and (for staff) live operational snapshot
  useEffect(() => {
    if (!isOpen) return;

    const filterUpcoming = (list: Tour[]) => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      return list
        .map((t) => ({
          ...t,
          date: (t.date as any)?.toDate ? (t.date as any).toDate() : new Date(t.date),
        }))
        .filter((t) => t.isPublic && t.date instanceof Date && !isNaN(t.date.getTime()) && t.date >= today)
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    };

    const cachedTours = getCachedCollectionSync<Tour>("tours");
    if (cachedTours && cachedTours.length > 0 && tours.length === 0) {
      setTours(filterUpcoming(cachedTours));
    }

    if (isStaffPanel) {
      if (!staffDataLoadedRef.current) {
        staffDataLoadedRef.current = true;
        Promise.all([
          getAllFromCollection_client<Tour>("tours").catch(() => cachedTours || ([] as Tour[])),
          getAllFromCollection_client<Reservation>("reservations").catch(
            () => getCachedCollectionSync<Reservation>("reservations") || ([] as Reservation[])
          ),
          getAllFromCollection_client<Passenger>("passengers").catch(
            () => getCachedCollectionSync<Passenger>("passengers") || ([] as Passenger[])
          ),
          getAllFromCollection_client<Flyer>("flyers").catch(
            () => getCachedCollectionSync<Flyer>("flyers") || ([] as Flyer[])
          ),
          getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
        ]).then(([allTours, allReservations, allPassengers, allFlyers, fetchedSettings]) => {
          setTours(filterUpcoming(allTours));
          setSettings(fetchedSettings);
          const snap = buildStaffOperationalSnapshot({
            tours: allTours,
            reservations: allReservations,
            passengersCount: allPassengers.length,
            flyersCount: allFlyers.filter((f) => f.isActive !== false).length,
            settings: fetchedSettings,
          });
          setStaffSnapshot(snap);
          setMessages((prev) =>
            prev.length === 0 || (prev.length === 1 && prev[0]?.id === "vali-welcome")
              ? [createWelcomeMessage(flows, snap)]
              : prev
          );
        });
      } else if (messages.length === 0) {
        setMessages([createWelcomeMessage(flows)]);
      }
      return;
    }

    if (!dataLoadedRef.current) {
      dataLoadedRef.current = true;
      if (isPublicCatalogConfigured()) {
        getPublicCatalog().then((catalog) => {
          const fetchedTours = catalog ? hydrateCatalogTours(catalog.tours) : [];
          const fetchedFlows = catalog?.chatbotFlows || [];
          const fetchedSettings = catalog?.settings?.general ?? null;
          const upcoming = filterUpcoming(fetchedTours);
          setTours(upcoming);
          setFlows(fetchedFlows);
          setSettings(fetchedSettings);
          setMessages((prev) =>
            prev.length === 0 ? [createWelcomeMessage(fetchedFlows)] : prev
          );
        });
      } else {
        Promise.all([
          getAllFromCollection_client<Tour>("tours").catch(() => [] as Tour[]),
          getAllFromCollection_client<ChatbotNode>("chatbot_flows").catch(() => [] as ChatbotNode[]),
          getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
        ]).then(([fetchedTours, fetchedFlows, fetchedSettings]) => {
          const upcoming = filterUpcoming(fetchedTours);
          setTours(upcoming);
          setFlows(fetchedFlows);
          setSettings(fetchedSettings);
          setMessages((prev) =>
            prev.length === 0 ? [createWelcomeMessage(fetchedFlows)] : prev
          );
        });
      }
    } else if (messages.length === 0) {
      setMessages([createWelcomeMessage(flows)]);
    }
  }, [isOpen, isStaffPanel, createWelcomeMessage, flows, messages.length, tours.length]);

  // Load passenger reservations if signed in
  useEffect(() => {
    if (!isOpen || !user?.id) return;
    const baseCtx: ValiBotUserContext = {
      name: (user as any).name || undefined,
    };
    if (userRole === "client" && !isStaffPanel) {
      getReservationsForPassenger(user.id)
        .then((resList: Reservation[]) => {
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          const upcoming = resList
            .map((r) => {
              const matchedTour = tours.find((t) => t.id === r.tripId);
              const dateObj = matchedTour ? new Date(matchedTour.date) : null;
              return { r, matchedTour, dateObj };
            })
            .filter(({ dateObj }) => !dateObj || dateObj >= today)
            .slice(0, 4)
            .map(({ r, matchedTour, dateObj }) => {
              const paid = (r.installments?.details || []).reduce(
                (acc, item) => (item.isPaid ? acc + Number(item.amount || 0) : acc),
                0
              );
              const balance = Math.max(0, Number(r.finalPrice || 0) - paid);
              return {
                destination: matchedTour?.destination || r.tripId || "Tu viaje",
                date: dateObj
                  ? dateObj.toLocaleDateString("es-AR", { day: "2-digit", month: "short", year: "numeric" })
                  : "Próximamente",
                status: r.status || "Confirmada",
                paymentStatus: r.paymentStatus || "Pendiente",
                balance,
                boardingPoint: r.boardingPointId || undefined,
              };
            });
          setUserContext({ ...baseCtx, upcomingReservations: upcoming });
        })
        .catch(() => setUserContext(baseCtx));
    } else {
      setUserContext(baseCtx);
    }
  }, [isOpen, isStaffPanel, user, userRole, tours]);

  useEffect(() => {
    if (isOpen) {
      scrollEndRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isThinking, isOpen]);

  const appendProgrammedReply = useCallback(
    (
      query: string,
      opts?: { aiFallbackNotice?: boolean; flowOption?: ValiQuickOption }
    ) => {
      if (panelContext === "admin" || panelContext === "employee") {
        const staffReply = resolveValiStaffProgrammedReply({
          panel: panelContext,
          pathname,
          query,
          snapshot: staffSnapshot,
          settings,
          userName: (user as any)?.name || null,
          aiFallbackNotice: opts?.aiFallbackNotice ?? false,
        });
        setActiveMood(staffReply.mood);
        setLastMode("bot");
        setMessages((prev) => [
          ...prev,
          {
            id: `vali-staff-${Date.now()}`,
            role: "assistant",
            content: staffReply.message,
            mode: "bot",
            links: staffReply.links,
            quickOptions: staffReply.quickOptions,
          },
        ]);
        return;
      }

      const nextSeed = surpriseSeed + 1;
      setSurpriseSeed(nextSeed);

      let botReply = null;
      if (opts?.flowOption?.nextNodeId || opts?.flowOption?.action) {
        botReply = executeValiFlowNode({
          nodeId: opts.flowOption.nextNodeId || "",
          action: opts.flowOption.action,
          flows,
          tours,
          settings,
          userContext,
        });
      }

      if (!botReply) {
        botReply = resolveValiProgrammedReply({
          query,
          tours,
          flows,
          settings,
          userContext,
          surpriseSeed: nextSeed,
          aiFallbackNotice: opts?.aiFallbackNotice ?? false,
        });
      }

      setActiveMood(botReply.mood);
      setLastMode("bot");
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-bot-${Date.now()}`,
          role: "assistant",
          content: botReply.message,
          mode: "bot",
          tours: botReply.tours,
          links: botReply.links,
          quickOptions: botReply.quickOptions,
        },
      ]);
    },
    [flows, panelContext, pathname, settings, staffSnapshot, surpriseSeed, tours, user, userContext]
  );

  const handleQuickOption = (option: ValiQuickOption) => {
    if (isThinking) return;
    const label = option.label;
    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, role: "user", content: label },
    ]);
    appendProgrammedReply(option.query || label, { flowOption: option });
  };

  const handleSendMessage = async (rawText?: string) => {
    const text = (rawText ?? inputValue).trim();
    if (!text || isThinking) return;

    setInputValue("");
    const userMsg: ValiChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setIsThinking(true);
    setActiveMood("curious");

    try {
      const apiMessages = nextHistory
        .filter((m) => m.id !== "vali-welcome")
        .slice(-10)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: apiMessages,
          userContext: userContext || undefined,
          panelContext,
          currentPath: pathname || "/",
          staffSnapshot: isStaffPanel && staffSnapshot ? staffSnapshot : undefined,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success && data?.message) {
        setLastMode("ai");
        setActiveMood(data.tours?.length ? "celebrating" : "excited");
        setMessages((prev) => [
          ...prev,
          {
            id: `vali-ai-${Date.now()}`,
            role: "assistant",
            content: data.message,
            mode: "ai",
            tours: !isStaffPanel && Array.isArray(data.tours) ? data.tours : undefined,
            links: Array.isArray(data.links) ? data.links : undefined,
            weather: data.weather || null,
            isComparison: Boolean(data.isComparison),
            quickOptions: staffSectionContext ? staffSectionContext.quickOptions.slice(0, 3) : undefined,
          },
        ]);
        return;
      }

      appendProgrammedReply(text, { aiFallbackNotice: true });
    } catch {
      appendProgrammedReply(text, { aiFallbackNotice: true });
    } finally {
      setIsThinking(false);
    }
  };

  const handleResetChat = () => {
    setMessages([createWelcomeMessage(flows)]);
    setActiveMood("waving");
    setLastMode("hybrid");
  };

  const handleMinimize = () => {
    setIsOpen(false);
    setIsMinimized(true);
    try {
      localStorage.setItem(VALI_MINIMIZED_KEY, "1");
    } catch {}
  };

  const handleRestore = () => {
    setIsMinimized(false);
    setIsOpen(true);
    try {
      localStorage.removeItem(VALI_MINIMIZED_KEY);
    } catch {}
  };

  const cycleMotionMode = () => {
    setMotionMode((prev) => {
      const next: ValiMotionMode =
        prev === "follow" ? "sections" : prev === "sections" ? "parked" : "follow";
      try {
        localStorage.setItem(isStaffPanel ? VALI_STAFF_MODE_KEY : VALI_MODE_KEY, next);
      } catch {}
      const label =
        next === "follow"
          ? "¡Genial! Ahora te sigo con el cursor."
          : next === "sections"
            ? "¡Listo! Paseo suave por las secciones."
            : "¡Estacionada! Igual te sigo mirando con mis ojitos.";
      showBubble(label, 3400);
      triggerHop();
      return next;
    });
  };

  const handlePetVali = () => {
    const next = petCount + 1;
    setPetCount(next);
    setIsGiggling(true);
    triggerHop();
    const quip =
      panelContext === "admin" || panelContext === "employee"
        ? getValiStaffPetQuip(panelContext, next)
        : getValiPetQuip(next);
    showBubble(quip, 3200);
    if (giggleTimerRef.current) window.clearTimeout(giggleTimerRef.current);
    giggleTimerRef.current = window.setTimeout(() => setIsGiggling(false), 1800);
  };

  const handleActorClick = () => {
    if (clickTimerRef.current) {
      // Double-click -> tickle / pet Vali!
      window.clearTimeout(clickTimerRef.current);
      clickTimerRef.current = null;
      handlePetVali();
      return;
    }
    clickTimerRef.current = window.setTimeout(() => {
      clickTimerRef.current = null;
      setSpeechText(null);
      setIsOpen((prev) => !prev);
      triggerHop();
    }, 220);
  };

  if (!mounted || !shouldRender) return null;

  if (isMinimized) {
    return (
      <div className="fixed bottom-4 left-4 z-50 no-print">
        <button
          type="button"
          onClick={handleRestore}
          aria-label={panelIdentity.minimizedAriaLabel}
          title={`Abrir a ${panelIdentity.tagLabel}`}
          className="group inline-flex items-center gap-2 rounded-full bg-card/95 backdrop-blur-md border border-border/80 px-3 py-2 text-xs font-semibold text-foreground shadow-lg hover:border-primary/50 hover:text-primary transition-all duration-200 hover:-translate-y-0.5"
        >
          <ValiMascotSvg size={28} mood="waving" animateFloat={false} />
          <span className="hidden sm:inline">{panelIdentity.tagLabel}</span>
        </button>
      </div>
    );
  }

  const currentMood = isGiggling
    ? "giggle"
    : isOpen
      ? isThinking
        ? "curious"
        : activeMood
      : rigVisual.isMoving
        ? "rolling"
        : roamingState.mood;

  const motionModeLabel =
    motionMode === "follow"
      ? "Siguiendo cursor"
      : motionMode === "sections"
        ? "Paseo por secciones"
        : "Estacionada";

  return (
    <>
      {/* Unified Vali AI + Programmed Travel Bot Drawer (anchored cleanly above Vali at bottom-left) */}
      {isOpen && (
        <div className="fixed bottom-[106px] left-4 sm:bottom-[112px] sm:left-5 z-[70] no-print">
          <div
            role="dialog"
            aria-label={panelIdentity.title}
            className="w-[calc(100vw-2rem)] sm:w-[392px] max-h-[min(560px,74vh)] rounded-2xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden ytl-pop-in"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/70 bg-primary/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-background/80 border border-primary/20 flex items-center justify-center shrink-0">
                  <ValiMascotSvg
                    size={42}
                    mood={isThinking ? "curious" : activeMood}
                    lookX={rigVisual.lookX * 0.7}
                    lookY={rigVisual.lookY * 0.7}
                    animateFloat={false}
                  />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-headline font-bold text-foreground leading-tight truncate">
                    {panelIdentity.title}
                  </p>
                  <p className="text-[11px] font-medium text-muted-foreground flex items-center gap-1 truncate mt-0.5">
                    {lastMode === "ai" ? (
                      <>
                        <Sparkles className="w-3 h-3 text-primary shrink-0" />
                        <span>{panelIdentity.subtitleAi}</span>
                      </>
                    ) : (
                      <>
                        <Bot className="w-3 h-3 text-primary shrink-0" />
                        <span>
                          {staffSectionContext
                            ? `${staffSectionContext.sectionTitle} · ${panelIdentity.badgeText}`
                            : panelIdentity.subtitleHybrid}
                        </span>
                      </>
                    )}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={cycleMotionMode}
                  title={`Modo movimiento: ${motionModeLabel} (tocá para cambiar)`}
                  aria-label={`Cambiar modo de movimiento de Vali (${motionModeLabel})`}
                  className="h-7 px-2 rounded-lg inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors"
                >
                  {motionMode === "follow" ? (
                    <MousePointer2 className="w-3.5 h-3.5 text-primary" />
                  ) : motionMode === "sections" ? (
                    <Compass className="w-3.5 h-3.5 text-primary" />
                  ) : (
                    <Pause className="w-3.5 h-3.5" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={handleResetChat}
                  title="Reiniciar conversación"
                  aria-label="Reiniciar conversación"
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setIsOpen(false)}
                  aria-label="Cerrar chat de Vali"
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Messages Stream */}
            <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3.5 bg-background/40">
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "flex flex-col gap-2",
                    msg.role === "user" ? "items-end" : "items-start"
                  )}
                >
                  <div
                    className={cn(
                      "max-w-[90%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-sm",
                      msg.role === "user"
                        ? "bg-primary text-primary-foreground rounded-br-sm"
                        : "bg-card border border-border/80 text-foreground/90 rounded-bl-sm"
                    )}
                  >
                    {renderFormattedText(msg.content)}
                  </div>

                  {/* Live Weather Card */}
                  {msg.weather && (
                    <div className="w-full max-w-[94%] rounded-xl border border-border/80 bg-card p-3 space-y-2 shadow-sm">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                          <CloudSun className="w-4 h-4 text-primary shrink-0" />
                          <span>{msg.weather.city}</span>
                        </div>
                        <span className="text-sm font-bold text-primary tabular-nums">{msg.weather.temp}</span>
                      </div>
                      <p className="text-[11px] text-muted-foreground">{msg.weather.desc}</p>
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted-foreground">
                        <span className="inline-flex items-center gap-1">
                          <Thermometer className="w-3 h-3" /> ST: {msg.weather.feelsLike}
                        </span>
                        <span className="inline-flex items-center gap-1">
                          <Droplets className="w-3 h-3" /> Hum: {msg.weather.humidity}
                        </span>
                      </div>
                      {msg.weather.forecast && (
                        <p className="text-[10px] text-muted-foreground border-t border-border/60 pt-1.5">
                          {msg.weather.forecast}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Tour Comparison or Tour Cards */}
                  {msg.tours && msg.tours.length > 0 && (
                    <div className="w-full max-w-[96%] space-y-2">
                      {msg.isComparison && msg.tours.length >= 2 ? (
                        <div className="grid grid-cols-2 gap-2">
                          {msg.tours.slice(0, 2).map((tour) => (
                            <Link
                              key={tour.id}
                              href={`/booking/${tour.id}`}
                              onClick={() => setIsOpen(false)}
                              className="rounded-xl border border-border/80 bg-card p-2.5 hover:border-primary/50 transition-colors flex flex-col justify-between gap-1.5 shadow-sm"
                            >
                              <p className="text-xs font-headline font-bold text-foreground leading-snug line-clamp-2">
                                {tour.destination}
                              </p>
                              <p className="text-[11px] text-muted-foreground">
                                {new Date(tour.date).toLocaleDateString("es-AR", {
                                  day: "numeric",
                                  month: "short",
                                })}
                              </p>
                              <p className="text-xs font-bold text-primary tabular-nums">
                                {tour.currency === "USD" ? "U$S" : "$"}
                                {Number(tour.price || 0).toLocaleString("es-AR")}
                              </p>
                            </Link>
                          ))}
                        </div>
                      ) : (
                        msg.tours.slice(0, 3).map((tour) => {
                          const imgSrc = tour.backgroundImage
                            ? getDisplayUrl(tour.backgroundImage)
                            : "/api/assets/travel/hero-horizon.jpg";
                          return (
                            <Link
                              key={tour.id}
                              href={`/booking/${tour.id}`}
                              onClick={() => setIsOpen(false)}
                              className="group flex items-center gap-2.5 rounded-xl border border-border/80 bg-card p-2 hover:border-primary/50 hover:shadow-md transition-all"
                            >
                              <div className="relative w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-muted">
                                <Image
                                  src={imgSrc}
                                  alt={tour.destination}
                                  fill
                                  sizes="56px"
                                  className="object-cover group-hover:scale-105 transition-transform"
                                />
                              </div>
                              <div className="min-w-0 flex-1">
                                <p className="text-xs font-headline font-bold text-foreground truncate group-hover:text-primary transition-colors">
                                  {tour.destination}
                                </p>
                                <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
                                  <Calendar className="w-3 h-3 shrink-0" />
                                  {new Date(tour.date).toLocaleDateString("es-AR", {
                                    day: "numeric",
                                    month: "short",
                                    year: "numeric",
                                  })}
                                </p>
                                <p className="text-xs font-bold text-primary tabular-nums mt-0.5">
                                  {tour.currency === "USD" ? "U$S" : "$"}
                                  {Number(tour.price || 0).toLocaleString("es-AR")}
                                </p>
                              </div>
                              <ArrowRight className="w-4 h-4 text-muted-foreground group-hover:text-primary group-hover:translate-x-0.5 transition-all shrink-0 mr-1" />
                            </Link>
                          );
                        })
                      )}
                    </div>
                  )}

                  {/* Direct Links / WhatsApp / Contact */}
                  {msg.links && msg.links.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 max-w-[96%]">
                      {msg.links.map((item, idx) => {
                        const isExternal = item.url.startsWith("http") || item.url.startsWith("mailto:") || item.url.startsWith("tel:");
                        if (isExternal) {
                          return (
                            <a
                              key={`${item.url}-${idx}`}
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border/80 bg-card hover:border-primary/50 hover:text-primary text-[11px] font-semibold text-foreground transition-colors shadow-sm"
                            >
                              <LinkBadgeIcon icon={item.icon} />
                              <span>{item.text}</span>
                              <ExternalLink className="w-3 h-3 opacity-65" />
                            </a>
                          );
                        }
                        return (
                          <Link
                            key={`${item.url}-${idx}`}
                            href={item.url}
                            onClick={() => setIsOpen(false)}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border/80 bg-card hover:border-primary/50 hover:text-primary text-[11px] font-semibold text-foreground transition-colors shadow-sm"
                          >
                            <LinkBadgeIcon icon={item.icon} />
                            <span>{item.text}</span>
                            <ArrowRight className="w-3 h-3 opacity-65" />
                          </Link>
                        );
                      })}
                    </div>
                  )}

                  {/* Interactive Programmed Bot Flow Options */}
                  {msg.quickOptions && msg.quickOptions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 max-w-[96%] pt-0.5">
                      {msg.quickOptions.map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => handleQuickOption(opt)}
                          disabled={isThinking}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-primary/30 bg-primary/10 hover:bg-primary hover:text-primary-foreground text-primary text-[11px] font-semibold transition-all duration-150 disabled:opacity-50"
                        >
                          <span>{opt.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {isThinking && (
                <div className="flex items-center gap-2 text-xs text-muted-foreground px-1">
                  <ValiMascotSvg size={28} mood="rolling" speedRatio={0.8} wheelAngle={rigVisual.wheelAngle} animateFloat={false} />
                  <span>{panelIdentity.thinkingLabel}</span>
                </div>
              )}
              <div ref={scrollEndRef} />
            </div>

            {/* Input Composer */}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSendMessage();
              }}
              className="p-2.5 border-t border-border/70 bg-card shrink-0 space-y-1.5"
            >
              <div className="flex items-center gap-2">
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={panelIdentity.inputPlaceholder}
                  disabled={isThinking}
                  className="flex-1 h-9 px-3 rounded-xl border border-input bg-background text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                <Button
                  type="submit"
                  size="icon"
                  disabled={isThinking || !inputValue.trim()}
                  aria-label="Enviar consulta a Vali"
                  className="h-9 w-9 rounded-xl shrink-0"
                >
                  <Send className="w-4 h-4" />
                </Button>
              </div>
              <div className="flex items-center justify-between px-1">
                <button
                  type="button"
                  onClick={cycleMotionMode}
                  className="text-[10px] font-medium text-muted-foreground hover:text-primary transition-colors inline-flex items-center gap-1"
                >
                  <span>Movimiento: {motionModeLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={handleMinimize}
                  className="text-[10px] font-medium text-muted-foreground hover:text-foreground transition-colors"
                >
                  Minimizar a Vali
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* FREE-STANDING LIVING VALI CHARACTER STAGE (60fps Rolling + Cursor-Following + 2.5D Yeti Rig) */}
      <div className="pointer-events-none fixed inset-0 z-[45] overflow-hidden no-print">
        <div
          ref={actorRef}
          data-vali-actor="true"
          data-vali-motion={motionMode}
          style={{
            transform: `translate3d(${Math.round(kinematicRef.current.x - 44)}px, ${Math.round(kinematicRef.current.y - 46)}px, 0)`,
            willChange: "transform",
          }}
          className="pointer-events-none absolute top-0 left-0 flex flex-col items-center"
        >
          {/* Floating Speech Bubble directly over Vali's head */}
          {!isOpen && speechText && (
            <div
              role="status"
              className="pointer-events-auto relative mb-1.5 max-w-[225px] rounded-2xl rounded-bl-sm border border-border/80 bg-card/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-foreground shadow-xl ytl-pop-in"
            >
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSpeechText(null);
                }}
                aria-label="Cerrar mensaje de Vali"
                className="absolute -top-1.5 -right-1.5 h-5 w-5 rounded-full bg-card border border-border flex items-center justify-center text-muted-foreground hover:text-foreground shadow-sm"
              >
                <X className="w-3 h-3" />
              </button>
              <p className="leading-snug pr-1.5">{speechText}</p>
            </div>
          )}

          {/* Free-standing Interactive Vali Character (click to chat, double-click to tickle!) */}
          <div className="pointer-events-auto group relative flex flex-col items-center">
            <button
              type="button"
              onClick={handleActorClick}
              aria-expanded={isOpen}
              aria-label={panelIdentity.ariaLabel}
              title="Clic para chatear · Doble clic para hacerle cosquillas a Vali"
              className="relative flex items-center justify-center rounded-full p-1 transition-transform duration-200 hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
            >
              <ValiMascotSvg
                size={isStaffPanel ? 74 : 84}
                mood={currentMood}
                lookX={rigVisual.lookX}
                lookY={rigVisual.lookY}
                wheelAngle={rigVisual.wheelAngle}
                leanDeg={rigVisual.leanDeg}
                squashX={rigVisual.squashX}
                squashY={rigVisual.squashY}
                speedRatio={rigVisual.speedRatio}
                hop={isHopping}
                animateFloat={!rigVisual.isMoving}
                className="drop-shadow-[0_10px_14px_rgba(15,23,42,0.28)]"
              />
            </button>

            {/* Sleek tiny floating tag beneath Vali's wheels (hidden when chat drawer is open) */}
            {!isOpen && (
              <div className="mt-0.5 flex items-center gap-1 rounded-full border border-border/80 bg-card/95 backdrop-blur-md px-2 py-0.5 text-[10px] font-bold text-foreground shadow-md transition-all duration-200 opacity-85 group-hover:opacity-100 group-hover:border-primary/50">
                <Sparkles className="w-2.5 h-2.5 text-primary shrink-0" />
                <span>{panelIdentity.tagLabel}</span>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    cycleMotionMode();
                  }}
                  title={`Modo: ${motionModeLabel} — Tocá para cambiar`}
                  aria-label={`Cambiar modo de movimiento (${motionModeLabel})`}
                  className="ml-0.5 pl-1 border-l border-border/70 text-muted-foreground hover:text-primary transition-colors"
                >
                  {motionMode === "follow" ? (
                    <MousePointer2 className="w-2.5 h-2.5" />
                  ) : motionMode === "sections" ? (
                    <Compass className="w-2.5 h-2.5" />
                  ) : (
                    <Pause className="w-2.5 h-2.5" />
                  )}
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
