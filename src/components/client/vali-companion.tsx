"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Award,
  Bell,
  BellOff,
  Bot,
  Calendar,
  CalendarDays,
  Check,
  CheckSquare,
  CloudSun,
  Compass,
  Droplets,
  ExternalLink,
  Headphones,
  Heart,
  Instagram,
  Facebook,
  ListChecks,
  Lock,
  Luggage,
  Mail,
  MapPin,
  Map as MapIcon,
  MessageCircle,
  Mic,
  MicOff,
  MousePointer2,
  Pause,
  Phone,
  Pin,
  RotateCcw,
  Send,
  Share2,
  Shirt,
  Sparkles,
  Square,
  Thermometer,
  Ticket,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ValiMascotSvg } from "./vali-mascot-svg";
import { ValiCompactContactCard } from "./vali-compact-contact-card";
import {
  VALI_LETTER_CAUGHT_EVENT,
  VALI_LETTER_HEIST_EVENT,
  type ValiLetterHeistDetail,
} from "./vali-hero-title";
import {
  buildAdvisorWhatsappUrl,
  detectHumanAdvisorIntent,
  isWithinBusinessHoursArgentina,
} from "@/lib/vali-handoff-utils";
import { type ValiMood } from "@/lib/client-experience-utils";
import {
  detectValiInteractiveCommand,
  executeValiFlowNode,
  getDefaultValiMenuOptions,
  getValiRoamingStateForSection,
  resolveValiProgrammedReply,
  type ValiBotUserContext,
  type ValiInteractiveCommandResult,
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
  detectCircularMouseSpin,
  detectPhoneShake,
  getSectionWaypoint,
  getValiDizzyQuip,
  getValiPetQuip,
  getValiWakeUpQuip,
  resolveValiOutfit,
  shouldAutoDockValiMobile,
  stepValiKinematics,
  type PointerAngleSample,
  type ShakeSample,
  type ValiKinematicState,
  type Vec2,
} from "@/lib/vali-physics-utils";
import {
  isValiSoundMuted,
  playValiSound,
  setValiSoundMuted,
} from "@/lib/vali-sound-fx";
import {
  buildLocalPackingChecklist,
  buildValiMemorySummary,
  clearValiTravelerMemory,
  detectWidgetPinIntent,
  extractMemoryPreferencesFromMessage,
  loadValiTravelerMemory,
  saveValiTravelerMemory,
  type ValiItineraryStop,
  type ValiPackingItem,
  type ValiTravelerMemory,
} from "@/lib/vali-stage2-utils";
import {
  HOME_WIDGET_CATALOG,
  HOME_WIDGETS_UPDATED_EVENT,
  loadPinnedHomeWidgets,
  pinHomeWidget,
  type HomeWidgetId,
} from "@/lib/home-widgets-store";
import {
  VALI_PASSPORT_UPDATED_EVENT,
  VALI_STAMPS_CATALOG,
  VALI_WARDROBE_OPTIONS,
  computeValiLevelSummary,
  formatItineraryForShare,
  formatPackingListForShare,
  isWardrobeOptionUnlocked,
  loadValiPassport,
  resolveEffectiveValiOutfit,
  setValiWardrobePreference,
  unlockValiPassportStamp,
  recordValiSecretProgress,
  type ValiPassportState,
  type ValiStampId,
  type ValiWardrobeChoice,
} from "@/lib/vali-passport-utils";
import {
  resolveSeasonalValiOutfit,
  findUpcomingTripWithinDays,
  estimateGroupTripBudget,
} from "@/lib/vali-experience-helpers";
import {
  matchLearnedKnowledge,
  normalizeLearnedBrainSnapshot,
  type ValiLearnedBrainSnapshot,
} from "@/lib/vali-learned-memory";
import {
  resolveValiNeuralBrainReply,
  resolveValiTopicReplyById,
} from "@/lib/vali-neural-brain";
import { ValiInteractiveMapModal } from "./vali-interactive-map-modal";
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
const VALI_SILENT_BUBBLES_KEY = "ytl_vali_silent_bubbles_v1";
const VALI_LIVE_CHAT_STORAGE_KEY = "ytl_vali_live_chat_session_v1";
const IDLE_NAP_MS = 45_000;
const IDLE_HIDE_MS = 32_000;
const HERO_HEIST_DELAY_MS = 15_000;
const RAPID_OUTFIT_WINDOW_MS = 6_000;
const RAPID_OUTFIT_THRESHOLD = 3;

const VALI_ANIMATION_ACTIONS: ReadonlyArray<{
  id: string;
  label: string;
  emoji: string;
  mood: ValiMood;
  bubble: string;
  durationMs?: number;
  special?: "hide" | "heist" | "tornado";
}> = [
  { id: "dance", label: "Bailar", emoji: "💃", mood: "dancing", bubble: "¡A mover las rueditas! ♪ ♫" },
  { id: "backflip", label: "Mortal", emoji: "🤸", mood: "backflip", bubble: "¡Mortal para atrás! 10/10", durationMs: 1100 },
  { id: "moonwalk", label: "Moonwalk", emoji: "🕺", mood: "moonwalk", bubble: "¡Hee-hee! Paso lunar en rueditas" },
  { id: "confetti", label: "Confeti", emoji: "🎉", mood: "confetti", bubble: "¡Fiesta de confeti viajero!" },
  { id: "fly", label: "Volar", emoji: "🦸", mood: "superhero_fly", bubble: "¡A volar rumbo a tus vacaciones!" },
  { id: "juggle", label: "Malabares", emoji: "🤹", mood: "juggling", bubble: "¡Haciendo malabares con tus ganas de viajar!" },
  { id: "karate", label: "Karate", emoji: "🥋", mood: "karate", bubble: "¡HI-YA! Patada al estrés" },
  { id: "guitar", label: "Guitarra", emoji: "🎸", mood: "guitar_solo", bubble: "¡Solo de rock arriba del micro!" },
  { id: "mate", label: "Tomar mate", emoji: "🧉", mood: "mate_sip", bubble: "¡Unos mates con ruta de fondo!" },
  { id: "selfie", label: "Selfie", emoji: "📸", mood: "selfie", bubble: "¡Decí Bariloche! *¡Click!*" },
  { id: "parachute", label: "Paracaídas", emoji: "🪂", mood: "parachute", bubble: "¡Aterrizaje suave en vacaciones!" },
  { id: "rocket", label: "Cohete", emoji: "🚀", mood: "rocket_boost", bubble: "¡3… 2… 1… DESPEGUE!" },
  { id: "meditate", label: "Meditar", emoji: "🧘", mood: "meditate", bubble: "Ommm… modo relax total" },
  { id: "sneeze", label: "Estornudar", emoji: "🤧", mood: "sneeze", bubble: "¡ACHÍS! Polvo de la Ruta 40" },
  { id: "tango", label: "Tango", emoji: "🌹", mood: "tango_spin", bubble: "¡Un firulete de tango porteño!" },
  { id: "surfing", label: "Surf", emoji: "🏄", mood: "surfing", bubble: "¡Surfeando olas en la playa!" },
  { id: "skiing", label: "Esquí", emoji: "⛷️", mood: "skiing", bubble: "¡Bajando por la nieve a full!" },
  { id: "paper_plane", label: "Avioncito", emoji: "✈️", mood: "paper_plane", bubble: "¡Avioncito directo a tus vacaciones!" },
  { id: "map_check", label: "Mapa", emoji: "🗺️", mood: "map_check", bubble: "A ver… por acá queda la aventura" },
  { id: "salute", label: "Capitán", emoji: "🫡", mood: "salute", bubble: "¡A sus órdenes, viajero!" },
  { id: "rofl", label: "Carcajada", emoji: "🤣", mood: "rofl", bubble: "¡JAJAJA no puedo parar de reír!" },
  { id: "yawn", label: "Bostezo", emoji: "🥱", mood: "yawn", bubble: "¡Uaaah! Un siestón en el micro…" },
  { id: "jump_scare", label: "Susto", emoji: "😱", mood: "jump_scare", bubble: "¡Ay! ¡Qué susto me pegaste!" },
  { id: "pout", label: "Puchero", emoji: "😤", mood: "pout", bubble: "¡Hmph! Quiero ir de viaje ya" },
  { id: "applause", label: "Aplausos", emoji: "👏", mood: "applause", bubble: "¡Bravo, bravo! ¡Excelente elección!" },
  { id: "hiccup", label: "Hipo", emoji: "😲", mood: "hiccup", bubble: "¡Hip! Perdón… ¡hip!" },
  { id: "umbrella", label: "Paraguas", emoji: "☂️", mood: "umbrella_rain", bubble: "¡Que llueva, yo tengo paraguas!" },
  { id: "magic", label: "Magia", emoji: "🪄", mood: "magic_trick", bubble: "¡Abracadabra… viaje barato!" },
  { id: "ninja", label: "Ninja", emoji: "🥷", mood: "ninja_poof", bubble: "¡Puf! Modo ninja viajero" },
  { id: "skateboard", label: "Skate", emoji: "🛹", mood: "skateboard", bubble: "¡Ollie sobre la valija!" },
  { id: "bubbles", label: "Burbujas", emoji: "🫧", mood: "bubbles", bubble: "¡Burbujas por todos lados!" },
  { id: "dj_beat", label: "DJ", emoji: "🎧", mood: "dj_beat", bubble: "¡Subí la música del viaje!" },
  { id: "low_battery", label: "Sin pilas", emoji: "🪫", mood: "low_battery", bubble: "Batería al 5%… necesito vacaciones" },
  { id: "paparazzi", label: "Paparazzi", emoji: "📷", mood: "paparazzi", bubble: "¡Foto pal Instagram! *¡Flash!*" },
  { id: "tornado", label: "Tornado", emoji: "🌪️", mood: "tornado", bubble: "¡Tornado de ropa!", special: "tornado" },
  { id: "hide", label: "Esconderse", emoji: "🫣", mood: "hiding", bubble: "¡Me escondo atrás de algo!", special: "hide" },
  { id: "heist", label: "Robar letras", emoji: "🤫", mood: "sneaking", bubble: "¡Shhh! Voy por el título…", special: "heist" },
];

type ValiMotionMode = "follow" | "sections" | "parked";

interface LiveChatSessionState {
  chatId: string;
  sessionToken: string;
  status: "waiting" | "active" | "closed";
  assignedStaffName?: string | null;
  whatsappEscalationUrl?: string | null;
}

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
  isPublic?: boolean;
  isArchived?: boolean;
}

interface ValiChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  mode?: "ai" | "bot" | "human";
  senderTag?: string;
  isSystemNotice?: boolean;
  tours?: ChatTourSummary[];
  links?: ValiLinkItem[];
  weather?: WeatherData | null;
  isComparison?: boolean;
  showContactCard?: boolean;
  isOutOfHours?: boolean;
  hoursLabel?: string | null;
  quickOptions?: ValiQuickOption[];
  packingList?: ValiPackingItem[];
  itinerary?: ValiItineraryStop[];
  pinWidgetId?: HomeWidgetId | null;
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
  const { user, firebaseUser, userRole, logoUrl } = useAuth();
  const isAuthenticated = Boolean(user || firebaseUser);
  const isAdminUser = userRole === "admin";
  const unlockOptions = useMemo(
    () => ({ isAuthenticated, isAdmin: isAdminUser }),
    [isAuthenticated, isAdminUser]
  );
  const authStateRef = useRef({ isAuthenticated, isAdminUser });
  useEffect(() => {
    authStateRef.current = { isAuthenticated, isAdminUser };
  }, [isAuthenticated, isAdminUser]);

  const [mounted, setMounted] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [motionMode, setMotionMode] = useState<ValiMotionMode>("follow");

  // Section awareness & playful Vali 2.0 micro-interactions
  const [activeSection, setActiveSection] = useState<string>("hero");
  const [speechText, setSpeechText] = useState<string | null>(null);
  const [bubblePlacement, setBubblePlacement] = useState<{
    vertical: "top" | "bottom";
    horizontal: "left" | "center" | "right";
  }>({ vertical: "top", horizontal: "center" });
  const [isHopping, setIsHopping] = useState(false);
  const [isGiggling, setIsGiggling] = useState(false);
  const [isDizzy, setIsDizzy] = useState(false);
  const [isSleeping, setIsSleeping] = useState(false);
  const [isCtaExcited, setIsCtaExcited] = useState(false);
  const [isHiding, setIsHiding] = useState(false);
  const [hideSide, setHideSide] = useState<"right" | "left" | "top" | "screen-left">("screen-left");
  const [hidePhase, setHidePhase] = useState<"idle" | "entering" | "hidden">("idle");
  const [hideBubbleText, setHideBubbleText] = useState<string | null>(null);
  const [hidePortalState, setHidePortalState] = useState<{
    host: HTMLElement;
    target: HTMLElement;
    side: "right" | "left" | "top";
    left: number;
    top: number;
    style: "peek" | "full";
  } | null>(null);
  const [heistActive, setHeistActive] = useState(false);
  const [isTornado, setIsTornado] = useState(false);
  const [isSurprised, setIsSurprised] = useState(false);
  const [isMobileDocked, setIsMobileDocked] = useState(false);
  const [hasMousePointer, setHasMousePointer] = useState(false);
  const [soundMuted, setSoundMuted] = useState(false);
  const [silentBubbles, setSilentBubbles] = useState(false);
  const [urlSearch, setUrlSearch] = useState("");
  const [petCount, setPetCount] = useState(0);
  const dizzyCountRef = useRef(0);
  const wakeCountRef = useRef(0);
  const spinSamplesRef = useRef<PointerAngleSample[]>([]);
  const shakeSamplesRef = useRef<ShakeSample[]>([]);
  const lastActivityRef = useRef<number>(Date.now());
  const isSleepingRef = useRef<boolean>(false);
  const isDizzyRef = useRef<boolean>(false);
  const isHidingRef = useRef<boolean>(false);
  const hidePhaseRef = useRef<"idle" | "entering" | "hidden">("idle");
  const hideEnterTimerRef = useRef<number | null>(null);
  const hideRelocateTimerRef = useRef<number | null>(null);
  const hideScrollDebounceRef = useRef<number | null>(null);
  const savedHideStylesRef = useRef<{
    host: HTMLElement;
    hostPosition: string;
    target: HTMLElement;
    targetPosition: string;
    targetZIndex: string;
  } | null>(null);
  const hideSpotRef = useRef<{
    x: number;
    y: number;
    side: "right" | "left" | "top" | "screen-left";
    el: HTMLElement | null;
  } | null>(null);
  const heistActiveRef = useRef<boolean>(false);
  const heistHoldingAllRef = useRef<boolean>(false);
  const heistTargetPosRef = useRef<Vec2 | null>(null);
  const heistSessionDoneRef = useRef<boolean>(false);
  const lastAutoAnimIdRef = useRef<string | null>(null);
  const autoAnimTimerRef = useRef<number | null>(null);
  const isInputFocusedRef = useRef<boolean>(false);
  const outfitChangeTimesRef = useRef<number[]>([]);
  const bubbleTimerRef = useRef<number | null>(null);
  const hopTimerRef = useRef<number | null>(null);
  const giggleTimerRef = useRef<number | null>(null);
  const dizzyTimerRef = useRef<number | null>(null);
  const ctaTimerRef = useRef<number | null>(null);
  const mobileDockTimerRef = useRef<number | null>(null);
  const clickTimerRef = useRef<number | null>(null);
  const tornadoTimerRef = useRef<number | null>(null);
  const spinTimerRef = useRef<number | null>(null);
  const surprisedTimerRef = useRef<number | null>(null);
  const specialAnimTimerRef = useRef<number | null>(null);
  const grabResetTimerRef = useRef<number | null>(null);
  const idleHideTimerRef = useRef<number | null>(null);
  const heistStartTimerRef = useRef<number | null>(null);
  const heistIntervalRef = useRef<number | null>(null);
  const heistReturnTimerRef = useRef<number | null>(null);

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
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [tripAvailabilityMap, setTripAvailabilityMap] = useState<
    Record<string, { occupiedCount: number; capacity: number; available: number }>
  >({});
  const [learnedBrain, setLearnedBrain] = useState<ValiLearnedBrainSnapshot | null>(null);
  const learnedLoadedRef = useRef(false);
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
  // Stage 2: Persistent traveler memory, interactive checklists, widget pins & voice input
  const [travelerMemory, setTravelerMemory] = useState<ValiTravelerMemory>({});
  const [checkedPackItems, setCheckedPackItems] = useState<Record<string, boolean>>({});
  const [pinnedInChat, setPinnedInChat] = useState<Record<string, boolean>>({});
  const [voiceSupported, setVoiceSupported] = useState(false);
  const [isListening, setIsListening] = useState(false);
  const [ttsEnabled, setTtsEnabled] = useState(false);
  const lastSpokenIdRef = useRef<string | null>(null);
  const speechRecRef = useRef<any>(null);
  // Stage 3: Pasaporte Vali (stamps, XP levels, custom live wardrobe & shareable travel plans)
  const [drawerTab, setDrawerTab] = useState<"chat" | "passport">("chat");
  const [passportState, setPassportState] = useState<ValiPassportState>({
    unlockedStamps: [],
    wardrobeChoice: "auto",
  });
  const [recentUnlockTitle, setRecentUnlockTitle] = useState<string | null>(null);
  const [sharedNoticeId, setSharedNoticeId] = useState<string | null>(null);
  const unlockToastTimerRef = useRef<number | null>(null);
  const scrollEndRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const dataLoadedRef = useRef(false);
  const staffDataLoadedRef = useRef(false);
  const lastPanelRef = useRef<string | null>(null);
  const [liveChatSession, setLiveChatSession] = useState<LiveChatSessionState | null>(null);
  const seenLiveMsgIdsRef = useRef<Set<string>>(new Set());

  // Restore active live advisor chat session if the user reloads during an active handoff
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(VALI_LIVE_CHAT_STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as LiveChatSessionState;
      if (parsed?.chatId && parsed?.sessionToken && parsed.status !== "closed") {
        setLiveChatSession(parsed);
      }
    } catch {
      // ignore storage errors
    }
  }, []);

  // Persist live advisor session changes
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      if (liveChatSession && liveChatSession.status !== "closed") {
        window.sessionStorage.setItem(
          VALI_LIVE_CHAT_STORAGE_KEY,
          JSON.stringify(liveChatSession)
        );
      } else {
        window.sessionStorage.removeItem(VALI_LIVE_CHAT_STORAGE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  }, [liveChatSession]);

  // Poll live human advisor replies when a client handoff session is waiting/active
  useEffect(() => {
    if (!liveChatSession || liveChatSession.status === "closed") return;
    let cancelled = false;

    const poll = async () => {
      try {
        const res = await fetch(
          `/api/vali/live-chat?mode=client&chatId=${encodeURIComponent(liveChatSession.chatId)}`,
          {
            headers: { "x-vali-session-token": liveChatSession.sessionToken },
            cache: "no-store",
          }
        );
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        if (cancelled || !data?.ok || !data?.chat) return;

        const remoteStatus = data.chat.status as LiveChatSessionState["status"];
        const remoteStaffName = data.chat.assignedStaffName || null;
        const remoteMsgs = Array.isArray(data.chat.messages) ? data.chat.messages : [];

        setLiveChatSession((prev) =>
          prev && prev.chatId === liveChatSession.chatId
            ? {
                ...prev,
                status: remoteStatus,
                assignedStaffName: remoteStaffName,
                whatsappEscalationUrl:
                  data.chat.whatsappEscalationUrl || prev.whatsappEscalationUrl,
              }
            : prev
        );

        const freshMessages: ValiChatMessage[] = [];
        for (const m of remoteMsgs) {
          if (!m?.id || seenLiveMsgIdsRef.current.has(m.id)) continue;
          seenLiveMsgIdsRef.current.add(m.id);
          if (m.sender === "staff") {
            freshMessages.push({
              id: `live-${m.id}`,
              role: "assistant",
              content: String(m.text || ""),
              mode: "human",
              senderTag: `${m.senderName || "Asesor"} · YO TE LLEVO`,
            });
          } else if (m.sender === "system" && !String(m.id).startsWith("ctx-")) {
            freshMessages.push({
              id: `live-${m.id}`,
              role: "assistant",
              content: String(m.text || ""),
              mode: "human",
              isSystemNotice: true,
            });
          }
        }

        if (freshMessages.length > 0) {
          setMessages((prev) => [...prev, ...freshMessages]);
          playValiSound("snap");
          setActiveMood("celebrating");
        }
      } catch {
        // silent poll retry
      }
    };

    const isHidden = () => typeof document !== "undefined" && document.hidden;
    if (!isHidden()) poll();
    const interval = window.setInterval(() => {
      if (isHidden()) return;
      poll();
    }, 4500);
    const onVisibility = () => {
      if (!isHidden()) poll();
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [liveChatSession?.chatId, liveChatSession?.sessionToken, liveChatSession?.status]);

  useEffect(() => {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    if (!ttsEnabled || !isOpen) {
      window.speechSynthesis.cancel();
      return;
    }
    const lastMsg = messages[messages.length - 1];
    if (!lastMsg || lastMsg.role !== "assistant" || lastMsg.id === lastSpokenIdRef.current) return;
    lastSpokenIdRef.current = lastMsg.id;
    const cleanText = lastMsg.content
      .replace(/\*\*|\*/g, "")
      .replace(/[#_`]/g, "")
      .replace(/[•→]/g, ", ")
      .slice(0, 380);
    if (!cleanText.trim()) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = "es-AR";
      utter.rate = 1.04;
      window.speechSynthesis.speak(utter);
    } catch {
      // ignore speech synthesis restrictions
    }
  }, [messages, ttsEnabled, isOpen]);

  const memoryChips = useMemo(
    () => buildValiMemorySummary(travelerMemory),
    [travelerMemory]
  );
  const passportSummary = useMemo(
    () => computeValiLevelSummary(passportState),
    [passportState]
  );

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

  const autoOutfit = useMemo(() => {
    const routeOutfit = resolveValiOutfit({
      pathname,
      search: urlSearch,
      activeSection,
      panelContext,
    });
    if (
      !isStaffPanel &&
      routeOutfit !== "community" &&
      routeOutfit !== "vote" &&
      routeOutfit !== "admin" &&
      routeOutfit !== "employee"
    ) {
      const seasonal = resolveSeasonalValiOutfit();
      if (seasonal) return seasonal.outfit;
    }
    return routeOutfit;
  }, [pathname, urlSearch, activeSection, panelContext, isStaffPanel]);

  const currentOutfit = useMemo(
    () =>
      resolveEffectiveValiOutfit({
        autoOutfit,
        wardrobeChoice: passportState.wardrobeChoice,
        xp: passportSummary.xp,
        isStaffPanel,
        isAuthenticated,
        isAdmin: isAdminUser,
      }),
    [autoOutfit, passportState.wardrobeChoice, passportSummary.xp, isStaffPanel, isAuthenticated, isAdminUser]
  );

  const showBubble = useCallback(
    (text: string, durationMs = 4200, opts?: { force?: boolean }) => {
      if (silentBubbles && !opts?.force) return;
      if (typeof window !== "undefined") {
        const vw = window.innerWidth;
        const pos = kinematicRef.current;
        const vertical: "top" | "bottom" = pos.y < 155 ? "bottom" : "top";
        const horizontal: "left" | "center" | "right" =
          pos.x < 145 ? "left" : pos.x > vw - 145 ? "right" : "center";
        setBubblePlacement({ vertical, horizontal });
      }
      setSpeechText(text);
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      bubbleTimerRef.current = window.setTimeout(() => setSpeechText(null), durationMs);
    },
    [silentBubbles]
  );

  const triggerHop = useCallback((withSound = false) => {
    setIsHopping(true);
    if (withSound) playValiSound("hop");
    if (hopTimerRef.current) window.clearTimeout(hopTimerRef.current);
    hopTimerRef.current = window.setTimeout(() => setIsHopping(false), 620);
  }, []);

  const grantPassportStamp = useCallback(
    (stampId: ValiStampId) => {
      if (isStaffPanel || (!isAuthenticated && !isAdminUser)) return;
      const { state, newlyUnlocked } = unlockValiPassportStamp(stampId);
      setPassportState(state);
      if (newlyUnlocked) {
        setRecentUnlockTitle(`Sello desbloqueado: ${newlyUnlocked.title} (+${newlyUnlocked.xp} XP)`);
        playValiSound("giggle");
        if (unlockToastTimerRef.current) window.clearTimeout(unlockToastTimerRef.current);
        unlockToastTimerRef.current = window.setTimeout(() => setRecentUnlockTitle(null), 4200);
      }
    },
    [isStaffPanel, isAuthenticated, isAdminUser]
  );

  const triggerSurprised = useCallback((durationMs = 1050, afterMood: ValiMood = "celebrating") => {
    setIsSurprised(true);
    setActiveMood("surprised");
    if (surprisedTimerRef.current) window.clearTimeout(surprisedTimerRef.current);
    surprisedTimerRef.current = window.setTimeout(() => {
      setIsSurprised(false);
      setActiveMood((prev) => (prev === "surprised" ? afterMood : prev));
    }, durationMs);
  }, []);

  const triggerTornadoMashup = useCallback(() => {
    outfitChangeTimesRef.current = [];
    setIsTornado(true);
    setActiveMood("tornado");
    triggerHop(false);
    playValiSound("dizzy");
    showBubble("🌪️ ¡Tornado de ropa! ¡Me cambié demasiado rápido!", 2600, { force: true });
    if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
    if (tornadoTimerRef.current) window.clearTimeout(tornadoTimerRef.current);
    tornadoTimerRef.current = window.setTimeout(() => {
      const next = setValiWardrobePreference("mashup", unlockOptions);
      setPassportState(next);
      setIsTornado(false);
      setActiveMood("laughing");
      playValiSound("giggle");
      showBubble("¡Uy! Quedé hecha un revoltijo 😂", 3600, { force: true });
      spinTimerRef.current = window.setTimeout(() => {
        setActiveMood((prev) => (prev === "laughing" ? "celebrating" : prev));
      }, 2200);
    }, 1450);
  }, [unlockOptions, triggerHop, showBubble]);

  const applyOutfitWithTornadoCheck = useCallback(
    (choice: ValiWardrobeChoice, opts?: { silentBubble?: boolean }): boolean => {
      if (!isWardrobeOptionUnlocked(choice, passportSummary.xp, unlockOptions)) {
        return false;
      }
      const now = Date.now();
      const recent = outfitChangeTimesRef.current.filter(
        (ts) => now - ts <= RAPID_OUTFIT_WINDOW_MS
      );
      recent.push(now);
      outfitChangeTimesRef.current = recent;

      if (recent.length >= RAPID_OUTFIT_THRESHOLD && choice !== "mashup") {
        triggerTornadoMashup();
        return true;
      }

      const next = setValiWardrobePreference(choice, unlockOptions);
      setPassportState(next);
      setActiveMood("spin");
      triggerHop(false);
      playValiSound("snap");
      if (!opts?.silentBubble) {
        const label = VALI_WARDROBE_OPTIONS.find((o) => o.id === choice)?.label || choice;
        showBubble(`¡Look ${label} activado!`, 3200, { force: true });
      }
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      spinTimerRef.current = window.setTimeout(() => {
        setActiveMood((prev) => (prev === "spin" ? "celebrating" : prev));
      }, 750);
      return true;
    },
    [passportSummary.xp, unlockOptions, triggerTornadoMashup, triggerHop, showBubble]
  );

  const triggerSpecialAnimation = useCallback(
    (mood: ValiMood, bubbleText?: string, durationMs = 2800, bubbleDurationMs?: number) => {
      if (specialAnimTimerRef.current) window.clearTimeout(specialAnimTimerRef.current);
      setActiveMood(mood);
      triggerHop(false);
      playValiSound(mood === "sneeze" || mood === "karate" ? "dizzy" : "giggle");
      if (bubbleText) {
        showBubble(bubbleText, bubbleDurationMs ?? Math.max(5800, durationMs), { force: true });
      }
      specialAnimTimerRef.current = window.setTimeout(() => {
        setActiveMood((prev) => (prev === mood ? "celebrating" : prev));
      }, durationMs);
    },
    [triggerHop, showBubble]
  );

  const triggerDizzy = useCallback(() => {
    if (isDizzyRef.current) return;
    isDizzyRef.current = true;
    setIsDizzy(true);
    dizzyCountRef.current += 1;
    playValiSound("dizzy");
    showBubble(getValiDizzyQuip(dizzyCountRef.current), 3400, { force: true });
    if (dizzyTimerRef.current) window.clearTimeout(dizzyTimerRef.current);
    dizzyTimerRef.current = window.setTimeout(() => {
      isDizzyRef.current = false;
      setIsDizzy(false);
    }, 3200);
  }, [showBubble]);

  // Detect whether a real mouse / fine pointer is connected (also detects Bluetooth/USB mouse on phones)
  useEffect(() => {
    if (typeof window === "undefined") return;
    const fineMq = window.matchMedia?.("(any-pointer: fine)");
    const primaryFineMq = window.matchMedia?.("(pointer: fine)");
    const checkPointer = () => {
      const hasFine = Boolean(fineMq?.matches || primaryFineMq?.matches);
      setHasMousePointer(hasFine);
    };
    checkPointer();
    fineMq?.addEventListener?.("change", checkPointer);
    primaryFineMq?.addEventListener?.("change", checkPointer);
    const onMouseSeen = (e: PointerEvent) => {
      if (e.pointerType === "mouse") {
        setHasMousePointer(true);
      }
    };
    window.addEventListener("pointerdown", onMouseSeen, { passive: true });
    return () => {
      fineMq?.removeEventListener?.("change", checkPointer);
      primaryFineMq?.removeEventListener?.("change", checkPointer);
      window.removeEventListener("pointerdown", onMouseSeen);
    };
  }, []);

  // Automatically leave "follow" mode if no mouse/fine pointer is available
  useEffect(() => {
    if (mounted && !hasMousePointer && motionMode === "follow") {
      setMotionMode("sections");
    }
  }, [mounted, hasMousePointer, motionMode]);

  // Spontaneous random studio animations every 18–26s in ALL modes (follow, sections, parked; PC & mobile)
  useEffect(() => {
    if (
      !mounted ||
      !shouldRender ||
      isStaffPanel ||
      isOpen ||
      isMinimized ||
      isHiding ||
      heistActive ||
      isSleeping ||
      isDizzy ||
      isTornado
    ) {
      return;
    }
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const pool = VALI_ANIMATION_ACTIONS.filter((a) => !a.special);
    if (pool.length === 0) return;

    let cancelled = false;
    const scheduleNext = () => {
      const delayMs = 18_000 + Math.floor(Math.random() * 8_000);
      autoAnimTimerRef.current = window.setTimeout(() => {
        if (cancelled) return;
        if (typeof document !== "undefined" && document.hidden) {
          scheduleNext();
          return;
        }
        if (
          !isHidingRef.current &&
          !heistActiveRef.current &&
          !isSleepingRef.current &&
          !isDizzyRef.current
        ) {
          const filtered = pool.filter((a) => a.id !== lastAutoAnimIdRef.current);
          const choices = filtered.length > 0 ? filtered : pool;
          const pick = choices[Math.floor(Math.random() * choices.length)];
          lastAutoAnimIdRef.current = pick.id;
          triggerSpecialAnimation(
            pick.mood,
            silentBubbles ? undefined : pick.bubble,
            pick.durationMs ?? 2600,
            5800
          );
        }
        scheduleNext();
      }, delayMs);
    };

    scheduleNext();
    return () => {
      cancelled = true;
      if (autoAnimTimerRef.current) {
        window.clearTimeout(autoAnimTimerRef.current);
        autoAnimTimerRef.current = null;
      }
    };
  }, [
    mounted,
    shouldRender,
    isStaffPanel,
    isOpen,
    isMinimized,
    isHiding,
    heistActive,
    isSleeping,
    isDizzy,
    isTornado,
    silentBubbles,
    triggerSpecialAnimation,
  ]);

  // Mobile accelerometer shake detection -> Vali gets dizzy just like circular mouse spin on PC
  useEffect(() => {
    if (!mounted || !shouldRender || isMinimized || isOpen) return;
    if (typeof window === "undefined" || !("DeviceMotionEvent" in window)) return;

    const onDeviceMotion = (e: DeviceMotionEvent) => {
      if (typeof document !== "undefined" && document.hidden) return;
      if (isDizzyRef.current) return;
      const acc = e.accelerationIncludingGravity ?? e.acceleration;
      if (!acc || acc.x === null || acc.y === null || acc.z === null) return;
      const nowPerf = performance.now();
      const samples = shakeSamplesRef.current;
      samples.push({ x: acc.x, y: acc.y, z: acc.z, timeMs: nowPerf });
      if (samples.length > 24) samples.splice(0, samples.length - 24);
      if (detectPhoneShake(samples, nowPerf)) {
        shakeSamplesRef.current = [];
        lastActivityRef.current = Date.now();
        if (isSleepingRef.current) {
          isSleepingRef.current = false;
          setIsSleeping(false);
        }
        triggerDizzy();
      }
    };

    window.addEventListener("devicemotion", onDeviceMotion, { passive: true });
    return () => window.removeEventListener("devicemotion", onDeviceMotion);
  }, [mounted, shouldRender, isMinimized, isOpen, triggerDizzy]);

  const detachHideHost = useCallback(() => {
    const saved = savedHideStylesRef.current;
    if (saved) {
      try {
        saved.host.style.position = saved.hostPosition;
        saved.target.style.position = saved.targetPosition;
        saved.target.style.zIndex = saved.targetZIndex;
      } catch {
        // Ignore detached DOM nodes
      }
      savedHideStylesRef.current = null;
    }
    setHidePortalState(null);
  }, []);

  const attachHideHost = useCallback(
    (
      target: HTMLElement,
      side: "right" | "left" | "top",
      style: "peek" | "full"
    ) => {
      const host = target.parentElement;
      if (!host) return false;

      if (savedHideStylesRef.current) {
        const prev = savedHideStylesRef.current;
        if (prev.target !== target || prev.host !== host) {
          detachHideHost();
        }
      }

      if (!savedHideStylesRef.current) {
        savedHideStylesRef.current = {
          host,
          hostPosition: host.style.position,
          target,
          targetPosition: target.style.position,
          targetZIndex: target.style.zIndex,
        };
      }

      try {
        if (window.getComputedStyle(host).position === "static") {
          host.style.position = "relative";
        }
        if (window.getComputedStyle(target).position === "static") {
          target.style.position = "relative";
        }
        target.style.zIndex = "2";
      } catch {
        detachHideHost();
        return false;
      }

      const left =
        side === "right"
          ? target.offsetLeft + Math.max(0, target.offsetWidth - 54)
          : side === "left"
            ? target.offsetLeft - 24
            : target.offsetLeft + Math.max(20, target.offsetWidth * 0.65 - 40);
      const top =
        side === "top"
          ? target.offsetTop - 22
          : target.offsetTop + Math.min(Math.max(12, target.offsetHeight * 0.42), 92);

      setHidePortalState({ host, target, side, left, top, style });
      return true;
    },
    [detachHideHost]
  );

  const pickHideSide = useCallback((rect: DOMRect): "right" | "left" | "top" => {
    const vw = window.innerWidth;
    if (rect.right + 46 < vw) return "right";
    if (rect.left - 46 > 0) return "left";
    return "top";
  }, []);

  const computeHideSpotFromRect = useCallback(
    (
      rect: DOMRect,
      preferredSide?: "right" | "left" | "top"
    ): { x: number; y: number; side: "right" | "left" | "top" | "screen-left" } => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const clampX = (v: number) => Math.max(36, Math.min(vw - 36, v));
      const clampY = (v: number) => Math.max(88, Math.min(vh - 88, v));
      const side = preferredSide || pickHideSide(rect);
      if (side === "right") {
        return {
          x: clampX(rect.right - 14),
          y: clampY(rect.top + Math.min(rect.height * 0.45, 96)),
          side: "right",
        };
      }
      if (side === "left") {
        return {
          x: clampX(rect.left + 14),
          y: clampY(rect.top + Math.min(rect.height * 0.45, 96)),
          side: "left",
        };
      }
      return {
        x: clampX(rect.left + rect.width * 0.65),
        y: clampY(rect.top + 8),
        side: "top",
      };
    },
    [pickHideSide]
  );

  const pickHideTarget = useCallback(
    (excludeEl?: HTMLElement | null): {
      x: number;
      y: number;
      side: "right" | "left" | "top" | "screen-left";
      el: HTMLElement | null;
    } => {
      if (typeof document === "undefined" || typeof window === "undefined") {
        return { x: 46, y: 520, side: "screen-left", el: null };
      }
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const visibleCandidates: HTMLElement[] = [];
      const anyCandidates: HTMLElement[] = [];
      const seen = new Set<HTMLElement>();

      const isSafeHost = (el: HTMLElement): boolean => {
        const host = el.parentElement;
        if (!host) return false;
        try {
          const style = window.getComputedStyle(host);
          const ov = style.overflow;
          const ovX = style.overflowX;
          const ovY = style.overflowY;
          if (
            ov === "hidden" ||
            ov === "clip" ||
            ovX === "hidden" ||
            ovX === "clip" ||
            ovY === "hidden" ||
            ovY === "clip"
          ) {
            return false;
          }
        } catch {
          return false;
        }
        return true;
      };

      const pushAll = (selector: string) => {
        document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
          if (seen.has(el) || el.closest("[data-vali-actor='true']")) return;
          if (el.closest("[data-vali-hide-portal='true']")) return;
          if (!isSafeHost(el)) return;
          const r = el.getBoundingClientRect();
          if (r.width < 160 || r.height < 72) return;
          seen.add(el);
          anyCandidates.push(el);
          if (r.bottom >= 80 && r.top <= vh - 80 && r.right >= 40 && r.left <= vw - 40) {
            visibleCandidates.push(el);
          }
        });
      };

      pushAll("[data-vali-hide-target='true']");
      pushAll("form");
      pushAll("article");
      pushAll("[data-vali-section] .rounded-2xl");

      const pickFrom = (list: HTMLElement[]): HTMLElement | null => {
        if (list.length === 0) return null;
        const filtered = excludeEl ? list.filter((c) => c !== excludeEl) : list;
        const pool = filtered.length > 0 ? filtered : list;
        return pool[Math.floor(Math.random() * pool.length)];
      };

      const el = pickFrom(visibleCandidates) || pickFrom(anyCandidates);
      if (!el) {
        return {
          x: 34,
          y: Math.max(120, vh - (vw < 768 ? 140 : 110)),
          side: "screen-left",
          el: null,
        };
      }
      const rect = el.getBoundingClientRect();
      const side = pickHideSide(rect);
      const pos = computeHideSpotFromRect(rect, side);
      return { ...pos, side, el };
    },
    [computeHideSpotFromRect, pickHideSide]
  );

  const rollFullHidePhrase = useCallback(() => {
    const phrases = [
      "🤫 Acá sí que no me va a encontrar nadie...",
      "🫣 Shhh... estoy 100% invisible acá atrás",
      "🤭 Seguro pasa de largo y ni me ve...",
      "🙈 Escondite nivel experto desbloqueado",
      "🤫 Si no me muevo, nadie se da cuenta...",
    ];
    return phrases[Math.floor(Math.random() * phrases.length)];
  }, []);

  const applyHiddenAtTarget = useCallback(
    (
      spot: {
        x: number;
        y: number;
        side: "right" | "left" | "top" | "screen-left";
        el: HTMLElement | null;
      },
      preferStyle?: "peek" | "full"
    ) => {
      hideSpotRef.current = spot;
      setHideSide(spot.side);
      const style: "peek" | "full" =
        preferStyle || (Math.random() < 0.35 ? "full" : "peek");

      if (spot.el && spot.side !== "screen-left" && document.contains(spot.el)) {
        const ok = attachHideHost(spot.el, spot.side, style);
        if (ok) {
          setHideBubbleText(style === "full" ? rollFullHidePhrase() : null);
          hidePhaseRef.current = "hidden";
          setHidePhase("hidden");
          return;
        }
      }
      detachHideHost();
      setHideBubbleText(style === "full" ? rollFullHidePhrase() : null);
      hidePhaseRef.current = "hidden";
      setHidePhase("hidden");
    },
    [attachHideHost, detachHideHost, rollFullHidePhrase]
  );

  const startHiding = useCallback(() => {
    setIsOpen(false);
    if (hideEnterTimerRef.current) window.clearTimeout(hideEnterTimerRef.current);
    const spot = pickHideTarget(hideSpotRef.current?.el ?? null);
    hideSpotRef.current = spot;
    setHideSide(spot.side);
    setIsHiding(true);
    isHidingRef.current = true;
    hidePhaseRef.current = "entering";
    setHidePhase("entering");
    setActiveMood("hiding");
    showBubble("🤫 Me voy a esconder atrás de esto…", 1800);

    // First hide ONLY: visibly zip behind the first card (~560ms), then portal cleanly behind it
    hideEnterTimerRef.current = window.setTimeout(() => {
      hideEnterTimerRef.current = null;
      if (!isHidingRef.current) return;
      applyHiddenAtTarget(spot);
    }, 560);
  }, [pickHideTarget, applyHiddenAtTarget, showBubble]);

  // Silent relocation while hidden: zero travel across screen, pixel-locked during fast scroll
  useEffect(() => {
    if (!isHiding || hidePhase !== "hidden") return;

    const relocateSilently = () => {
      if (!isHidingRef.current || hidePhaseRef.current !== "hidden") return;
      if (typeof document !== "undefined" && document.hidden) return;
      const nextSpot = pickHideTarget(hideSpotRef.current?.el ?? null);
      applyHiddenAtTarget(nextSpot);
    };

    const schedulePeriodic = () => {
      if (hideRelocateTimerRef.current) window.clearTimeout(hideRelocateTimerRef.current);
      const delayMs = 15000 + Math.floor(Math.random() * 7000);
      hideRelocateTimerRef.current = window.setTimeout(() => {
        relocateSilently();
        schedulePeriodic();
      }, delayMs);
    };

    schedulePeriodic();

    const handleScrollStop = () => {
      if (hideScrollDebounceRef.current) window.clearTimeout(hideScrollDebounceRef.current);
      hideScrollDebounceRef.current = window.setTimeout(() => {
        hideScrollDebounceRef.current = null;
        if (!isHidingRef.current || hidePhaseRef.current !== "hidden") return;
        const currentEl = hideSpotRef.current?.el;
        const vh = window.innerHeight;
        if (currentEl && document.contains(currentEl)) {
          const r = currentEl.getBoundingClientRect();
          if (r.bottom >= 70 && r.top <= vh - 70) {
            return; // Still in view — stay pixel-locked behind this card
          }
        }
        relocateSilently();
        schedulePeriodic();
      }, 420);
    };

    const handleResize = () => {
      if (!isHidingRef.current || hidePhaseRef.current !== "hidden") return;
      const current = hideSpotRef.current;
      if (current?.el && document.contains(current.el) && current.side !== "screen-left") {
        attachHideHost(
          current.el,
          current.side,
          hidePortalState?.style || "peek"
        );
      }
    };

    window.addEventListener("scroll", handleScrollStop, { passive: true });
    window.addEventListener("resize", handleResize, { passive: true });
    return () => {
      if (hideRelocateTimerRef.current) {
        window.clearTimeout(hideRelocateTimerRef.current);
        hideRelocateTimerRef.current = null;
      }
      if (hideScrollDebounceRef.current) {
        window.clearTimeout(hideScrollDebounceRef.current);
        hideScrollDebounceRef.current = null;
      }
      window.removeEventListener("scroll", handleScrollStop);
      window.removeEventListener("resize", handleResize);
    };
  }, [isHiding, hidePhase, hidePortalState?.style, pickHideTarget, applyHiddenAtTarget, attachHideHost]);

  const recallFromHiding = useCallback(
    (openChat = false) => {
      if (idleHideTimerRef.current) window.clearTimeout(idleHideTimerRef.current);
      if (hideEnterTimerRef.current) {
        window.clearTimeout(hideEnterTimerRef.current);
        hideEnterTimerRef.current = null;
      }
      if (hideRelocateTimerRef.current) {
        window.clearTimeout(hideRelocateTimerRef.current);
        hideRelocateTimerRef.current = null;
      }
      if (hideScrollDebounceRef.current) {
        window.clearTimeout(hideScrollDebounceRef.current);
        hideScrollDebounceRef.current = null;
      }

      // Pop out right from the exact card where Vali was hiding
      const hidingTarget = hideSpotRef.current?.el;
      if (hidingTarget && document.contains(hidingTarget)) {
        const rect = hidingTarget.getBoundingClientRect();
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const popX = Math.max(54, Math.min(vw - 54, rect.right > vw - 60 ? rect.left + 20 : rect.right + 10));
        const popY = Math.max(96, Math.min(vh - 96, rect.top + Math.min(Math.max(24, rect.height * 0.45), 96)));
        kinematicRef.current = {
          ...kinematicRef.current,
          x: popX,
          y: popY,
          vx: 0,
          vy: 0,
        };
        if (actorRef.current) {
          actorRef.current.style.transform = `translate3d(${Math.round(popX - 44)}px, ${Math.round(popY - 46)}px, 0)`;
        }
      }

      detachHideHost();
      hideSpotRef.current = null;
      hidePhaseRef.current = "idle";
      setHidePhase("idle");
      setHideBubbleText(null);
      setHideSide("screen-left");
      setIsHiding(false);
      isHidingRef.current = false;
      lastActivityRef.current = Date.now();
      triggerSurprised(1200, "celebrating");
      triggerHop(false);
      playValiSound("wake");
      showBubble("¡Me encontraste! 😄 ¿En qué te ayudo?", 3400, { force: true });
      grantPassportStamp("hide-seeker");
      const hideSecret = recordValiSecretProgress("hideFound");
      if (hideSecret.newlyUnlocked) {
        setPassportState(loadValiPassport());
        setActiveMood("confetti");
        showBubble(
          `🏆 ¡Logro secreto desbloqueado: ${hideSecret.newlyUnlocked.title} (+${hideSecret.newlyUnlocked.xp} XP)!`,
          5200,
          { force: true }
        );
      }
      if (openChat) {
        setIsOpen(true);
      }
    },
    [detachHideHost, triggerSurprised, triggerHop, showBubble, grantPassportStamp]
  );

  const dispatchHeist = useCallback((detail: ValiLetterHeistDetail) => {
    if (typeof window === "undefined") return;
    window.dispatchEvent(new CustomEvent(VALI_LETTER_HEIST_EVENT, { detail }));
  }, []);

  const catchLetterHeist = useCallback(
    (caughtByUser = true) => {
      if (heistIntervalRef.current) {
        window.clearInterval(heistIntervalRef.current);
        heistIntervalRef.current = null;
      }
      if (grabResetTimerRef.current) {
        window.clearTimeout(grabResetTimerRef.current);
        grabResetTimerRef.current = null;
      }
      heistHoldingAllRef.current = false;
      heistTargetPosRef.current = null;
      setHeistActive(false);
      heistActiveRef.current = false;
      dispatchHeist({ active: false, stolenCount: 0, returning: true });
      triggerSurprised(1200, "celebrating");
      triggerHop(false);
      playValiSound("giggle");
      showBubble(
        caughtByUser
          ? "¡Uy, me descubriste! 😳 ¡Ahí te devuelvo todas tus letras!"
          : "¡Ahí van todas tus letras de vuelta! 😄",
        3800,
        { force: true }
      );
      if (caughtByUser) {
        grantPassportStamp("letter-catcher");
        const letterSecret = recordValiSecretProgress("lettersRecovered");
        if (letterSecret.newlyUnlocked) {
          setPassportState(loadValiPassport());
          setActiveMood("confetti");
          showBubble(
            `🏆 ¡Logro secreto desbloqueado: ${letterSecret.newlyUnlocked.title} (+${letterSecret.newlyUnlocked.xp} XP)!`,
            5200,
            { force: true }
          );
        }
      }
      if (heistReturnTimerRef.current) window.clearTimeout(heistReturnTimerRef.current);
      heistReturnTimerRef.current = window.setTimeout(() => {
        dispatchHeist({ active: false, stolenCount: 0, returning: false });
      }, 1100);
    },
    [dispatchHeist, triggerSurprised, triggerHop, showBubble, grantPassportStamp]
  );

  const startLetterHeist = useCallback((opts?: { scrollToTitle?: boolean }) => {
    if (pathname !== "/" || isStaffPanel || heistActiveRef.current) return;
    if (heistIntervalRef.current) window.clearInterval(heistIntervalRef.current);
    const titleEl = document.querySelector<HTMLElement>('h1[data-vali-hero-title="true"]');
    const totalLetters = Math.max(1, Number(titleEl?.dataset.valiHeroTotal || 28));

    setIsOpen(false);
    setIsMobileDocked(false);
    setIsSleeping(false);
    isSleepingRef.current = false;
    detachHideHost();
    setIsHiding(false);
    isHidingRef.current = false;
    hidePhaseRef.current = "idle";
    setHidePhase("idle");
    setHideBubbleText(null);
    hideSpotRef.current = null;
    heistHoldingAllRef.current = false;
    setHeistActive(true);
    heistActiveRef.current = true;
    heistSessionDoneRef.current = true;
    setActiveMood("sneaking");

    if (opts?.scrollToTitle && titleEl) {
      const tr = titleEl.getBoundingClientRect();
      if (tr.top < 40 || tr.bottom > window.innerHeight - 60) {
        titleEl.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }

    let stolen = 0;
    const quips = [
      "🤫 Nadie me ve…",
      "Me guardo esta letrita…",
      "Shhh… ni un ruido…",
      "Otra más para mi valija…",
      "¡Ya casi me llevo toda la frase!",
    ];

    const clampTarget = (x: number, y: number): Vec2 => ({
      x: Math.max(30, Math.min(window.innerWidth - 30, x)),
      y: Math.max(58, Math.min(window.innerHeight - 72, y)),
    });

    const aimAtLetter = (order: number) => {
      const letterEl = document.querySelector<HTMLElement>(
        `[data-vali-hero-letter-idx="${order}"]`
      );
      if (letterEl) {
        const rect = letterEl.getBoundingClientRect();
        if (rect.width > 0 && rect.bottom > 0 && rect.top < window.innerHeight) {
          heistTargetPosRef.current = clampTarget(
            rect.left + rect.width * 0.5,
            rect.bottom + 20
          );
          return;
        }
      }
      if (titleEl) {
        const tRect = titleEl.getBoundingClientRect();
        if (tRect.width > 0 && tRect.bottom > 0 && tRect.top < window.innerHeight) {
          heistTargetPosRef.current = clampTarget(
            tRect.left + tRect.width * 0.5,
            tRect.bottom + 22
          );
        }
      }
    };

    // Mount letter spans first so we can measure each letter's exact viewport coordinates
    dispatchHeist({
      active: true,
      stolenCount: 0,
      returning: false,
      targetIdx: totalLetters - 1,
    });
    showBubble(quips[0], 3200, { force: true });

    // Immediately roll toward the first letter on the very next frame (visible on mobile & desktop!)
    window.requestAnimationFrame(() => {
      if (heistActiveRef.current && !heistHoldingAllRef.current) {
        aimAtLetter(totalLetters - 1);
      }
    });

    heistIntervalRef.current = window.setInterval(() => {
      const targetOrder = totalLetters - 1 - stolen;
      if (targetOrder < 0) {
        if (heistIntervalRef.current) {
          window.clearInterval(heistIntervalRef.current);
          heistIntervalRef.current = null;
        }
        heistHoldingAllRef.current = true;
        heistTargetPosRef.current = null;
        setActiveMood("laughing");
        dispatchHeist({
          active: true,
          stolenCount: totalLetters,
          returning: false,
          targetIdx: null,
        });
        showBubble("🤭 ¡Me guardé TODAS las letras! Tocame si las querés de vuelta…", 6500, { force: true });
        return;
      }

      aimAtLetter(targetOrder);
      stolen += 1;
      const nextTarget = totalLetters - 1 - stolen;
      setActiveMood("grabbing");
      dispatchHeist({
        active: true,
        stolenCount: stolen,
        returning: false,
        targetIdx: nextTarget >= 0 ? nextTarget : null,
      });
      if (grabResetTimerRef.current) window.clearTimeout(grabResetTimerRef.current);
      grabResetTimerRef.current = window.setTimeout(() => {
        if (heistActiveRef.current && !heistHoldingAllRef.current) {
          setActiveMood("sneaking");
          if (nextTarget >= 0) aimAtLetter(nextTarget);
        }
      }, 520);
      if (stolen % 5 === 0) {
        showBubble(quips[Math.floor(stolen / 5) % quips.length], 3600, { force: true });
      }
    }, 1350);
  }, [pathname, isStaffPanel, dispatchHeist, showBubble]);

  // Listen for Hero Title clicks when the user catches Vali stealing letters
  useEffect(() => {
    const onCaught = () => catchLetterHeist(true);
    window.addEventListener(VALI_LETTER_CAUGHT_EVENT, onCaught);
    return () => window.removeEventListener(VALI_LETTER_CAUGHT_EVENT, onCaught);
  }, [catchLetterHeist]);

  // Reset letter heist if navigating away from `/`
  useEffect(() => {
    if (pathname !== "/" && heistActiveRef.current) {
      if (heistIntervalRef.current) {
        window.clearInterval(heistIntervalRef.current);
        heistIntervalRef.current = null;
      }
      if (grabResetTimerRef.current) {
        window.clearTimeout(grabResetTimerRef.current);
        grabResetTimerRef.current = null;
      }
      heistHoldingAllRef.current = false;
      heistTargetPosRef.current = null;
      setHeistActive(false);
      heistActiveRef.current = false;
      dispatchHeist({ active: false, stolenCount: 0, returning: false });
    }
  }, [pathname, dispatchHeist]);

  // Auto-trigger Home Hero stealth letter heist once per session after lingering on `/`
  useEffect(() => {
    if (
      !mounted ||
      !shouldRender ||
      isStaffPanel ||
      pathname !== "/" ||
      activeSection !== "hero" ||
      isOpen ||
      isHiding ||
      isSleeping ||
      isMinimized ||
      heistSessionDoneRef.current
    ) {
      return;
    }
    if (heistStartTimerRef.current) window.clearTimeout(heistStartTimerRef.current);
    heistStartTimerRef.current = window.setTimeout(() => {
      startLetterHeist();
    }, HERO_HEIST_DELAY_MS);
    return () => {
      if (heistStartTimerRef.current) {
        window.clearTimeout(heistStartTimerRef.current);
        heistStartTimerRef.current = null;
      }
    };
  }, [mounted, shouldRender, isStaffPanel, pathname, activeSection, isOpen, isHiding, isSleeping, isMinimized, startLetterHeist]);

  // Gentle auto-hide on client pages after ~32s idle
  useEffect(() => {
    if (
      !mounted ||
      !shouldRender ||
      isStaffPanel ||
      isOpen ||
      isSleeping ||
      heistActive ||
      isMinimized ||
      isHiding ||
      isTornado
    ) {
      return;
    }
    if (idleHideTimerRef.current) window.clearTimeout(idleHideTimerRef.current);
    idleHideTimerRef.current = window.setTimeout(() => {
      if (!heistActiveRef.current && !isHidingRef.current && !isSleepingRef.current) {
        startHiding();
      }
    }, IDLE_HIDE_MS);
    return () => {
      if (idleHideTimerRef.current) {
        window.clearTimeout(idleHideTimerRef.current);
        idleHideTimerRef.current = null;
      }
    };
  }, [mounted, shouldRender, isStaffPanel, isOpen, isSleeping, heistActive, isMinimized, isHiding, isTornado, activeSection, startHiding]);

  // Sync URL query params for contextual outfit switching (e.g. ?category=internacional -> beach)
  useEffect(() => {
    if (typeof window === "undefined") return;
    setUrlSearch(window.location.search || "");
  }, [pathname]);

  // Hydrate initial position & panel-appropriate motion/comfort preferences
  useEffect(() => {
    setMounted(true);
    const w = window.innerWidth;
    const h = window.innerHeight;
    const initialPos =
      w < 768 && !isStaffPanel
        ? { x: 46, y: h - 122 }
        : getSectionWaypoint("hero", { width: w, height: h });
    kinematicRef.current = {
      ...kinematicRef.current,
      x: initialPos.x,
      y: initialPos.y,
    };
    pointerRef.current = { x: w * 0.5, y: h * 0.45 };

    try {
      if (localStorage.getItem(VALI_MINIMIZED_KEY) === "1") setIsMinimized(true);
      if (localStorage.getItem(VALI_SILENT_BUBBLES_KEY) === "1") setSilentBubbles(true);
      setSoundMuted(isValiSoundMuted());
      setTravelerMemory(loadValiTravelerMemory());
      setPassportState(loadValiPassport());
      const speechCtor =
        (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      setVoiceSupported(Boolean(speechCtor));
    } catch {}

    const syncPassport = () => setPassportState(loadValiPassport());
    const syncWidgetsUnlock = () => {
      if (
        !isStaffPanel &&
        (authStateRef.current.isAuthenticated || authStateRef.current.isAdminUser) &&
        loadPinnedHomeWidgets().length > 0
      ) {
        const res = unlockValiPassportStamp("widget-collector");
        setPassportState(res.state);
      }
    };
    window.addEventListener(VALI_PASSPORT_UPDATED_EVENT, syncPassport);
    window.addEventListener(HOME_WIDGETS_UPDATED_EVENT, syncWidgetsUnlock);
    return () => {
      window.removeEventListener(VALI_PASSPORT_UPDATED_EVENT, syncPassport);
      window.removeEventListener(HOME_WIDGETS_UPDATED_EVENT, syncWidgetsUnlock);
    };
  }, [isStaffPanel]);

  useEffect(() => {
    return () => {
      try {
        speechRecRef.current?.stop?.();
      } catch {}
    };
  }, []);

  // Sync motion mode whenever switching between client and staff panels (staff defaults to calm parked corner!)
  useEffect(() => {
    if (!mounted) return;
    const w = window.innerWidth;
    const hasFinePointer = Boolean(
      window.matchMedia?.("(any-pointer: fine)").matches ||
        window.matchMedia?.("(pointer: fine)").matches
    );
    try {
      if (isStaffPanel) {
        const savedStaff = localStorage.getItem(VALI_STAFF_MODE_KEY) as ValiMotionMode | null;
        if (
          savedStaff === "sections" ||
          savedStaff === "parked" ||
          (savedStaff === "follow" && hasFinePointer)
        ) {
          setMotionMode(savedStaff);
        } else {
          setMotionMode("parked");
        }
      } else {
        const savedClient = localStorage.getItem(VALI_MODE_KEY) as ValiMotionMode | null;
        if (
          savedClient === "sections" ||
          savedClient === "parked" ||
          (savedClient === "follow" && hasFinePointer)
        ) {
          setMotionMode(savedClient);
        } else if (!hasFinePointer || w < 768) {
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

  // Track mouse pointer globally for cursor-following, 2.5D Yeti look tracking, Dizzy Easter Egg & Idle Nap wake
  useEffect(() => {
    if (!mounted || !shouldRender || isMinimized) return;

    const wakeIfSleeping = () => {
      lastActivityRef.current = Date.now();
      if (isSleepingRef.current) {
        isSleepingRef.current = false;
        setIsSleeping(false);
        wakeCountRef.current += 1;
        triggerHop(false);
        playValiSound("wake");
        showBubble(getValiWakeUpQuip(wakeCountRef.current), 3600);
      }
    };

    const onPointerMove = (e: PointerEvent) => {
      wakeIfSleeping();
      if (e.pointerType === "touch") return;
      if (e.pointerType === "mouse") {
        setHasMousePointer((prev) => (prev ? prev : true));
      }
      pointerRef.current = { x: e.clientX, y: e.clientY };
      const nowPerf = performance.now();
      lastPointerMoveRef.current = nowPerf;
      hasPointerMovedRef.current = true;

      // Dizzy spin detector when user rapidly orbits cursor around Vali
      if (!isOpen && !isDizzyRef.current) {
        const dx = e.clientX - kinematicRef.current.x;
        const dy = e.clientY - kinematicRef.current.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= 22 && dist <= 185) {
          const angleRad = Math.atan2(dy, dx);
          const samples = spinSamplesRef.current;
          samples.push({ angleRad, timeMs: nowPerf });
          if (samples.length > 48) samples.splice(0, samples.length - 48);
          if (detectCircularMouseSpin(samples, nowPerf)) {
            spinSamplesRef.current = [];
            triggerDizzy();
          }
        }
      }
    };

    const onMouseOver = (e: MouseEvent) => {
      if (isOpen || isStaffPanel) return;
      const target = e.target as HTMLElement | null;
      const bookingCta = target?.closest?.('a[href^="/booking"], [data-vali-cta="true"]');
      if (bookingCta) {
        setIsCtaExcited(true);
        if (ctaTimerRef.current) window.clearTimeout(ctaTimerRef.current);
        ctaTimerRef.current = window.setTimeout(() => setIsCtaExcited(false), 1400);
      }
    };

    // Idle nap check every 5s (falls asleep after 45s of no activity)
    const napInterval = window.setInterval(() => {
      if (isOpen || isDizzyRef.current || isSleepingRef.current) return;
      if (Date.now() - lastActivityRef.current >= IDLE_NAP_MS) {
        isSleepingRef.current = true;
        setIsSleeping(true);
        setSpeechText(null);
      }
    }, 5000);

    // Smart Mobile Pocket Dock: auto-tuck on fast scroll or active form input
    let lastScrollY = window.scrollY;
    let lastScrollTime = performance.now();

    const onScroll = () => {
      wakeIfSleeping();
      const now = performance.now();
      const dt = Math.max(16, now - lastScrollTime);
      const speedPxPerSec = ((window.scrollY - lastScrollY) / dt) * 1000;
      lastScrollY = window.scrollY;
      lastScrollTime = now;

      const shouldDock = shouldAutoDockValiMobile({
        viewportWidth: window.innerWidth,
        scrollSpeedPxPerSec: speedPxPerSec,
        isInputFocused: isInputFocusedRef.current,
        isChatOpen: isOpen,
      });

      if (shouldDock) {
        setIsMobileDocked(true);
        if (mobileDockTimerRef.current) window.clearTimeout(mobileDockTimerRef.current);
        mobileDockTimerRef.current = window.setTimeout(() => {
          if (!isInputFocusedRef.current) setIsMobileDocked(false);
        }, 900);
      }
    };

    const onFocusIn = (e: FocusEvent) => {
      wakeIfSleeping();
      const el = e.target as HTMLElement | null;
      if (!el) return;
      const tag = el.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") {
        isInputFocusedRef.current = true;
        if (
          shouldAutoDockValiMobile({
            viewportWidth: window.innerWidth,
            scrollSpeedPxPerSec: 0,
            isInputFocused: true,
            isChatOpen: isOpen,
          })
        ) {
          setIsMobileDocked(true);
        }
      }
    };

    const onFocusOut = () => {
      isInputFocusedRef.current = false;
      if (mobileDockTimerRef.current) window.clearTimeout(mobileDockTimerRef.current);
      mobileDockTimerRef.current = window.setTimeout(() => {
        setIsMobileDocked(false);
      }, 280);
    };

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    window.addEventListener("pointerdown", wakeIfSleeping, { passive: true });
    window.addEventListener("keydown", wakeIfSleeping, { passive: true });
    window.addEventListener("mouseover", onMouseOver, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("focusin", onFocusIn, { passive: true });
    window.addEventListener("focusout", onFocusOut, { passive: true });

    return () => {
      window.clearInterval(napInterval);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerdown", wakeIfSleeping);
      window.removeEventListener("keydown", wakeIfSleeping);
      window.removeEventListener("mouseover", onMouseOver);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("focusout", onFocusOut);
    };
  }, [mounted, shouldRender, isMinimized, isOpen, isStaffPanel, showBubble, triggerHop, triggerDizzy]);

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
    let lastIdleTick = 0;
    let lastSidebarCheck = 0;
    let staffSidebarRight = 0;
    let lastTx = Number.NaN;
    let lastTy = Number.NaN;
    let stopped = false;

    const tick = (now: number) => {
      if (stopped || (typeof document !== "undefined" && document.hidden)) {
        rafId = 0;
        return;
      }

      const current = kinematicRef.current;
      const msSincePointerMove = now - lastPointerMoveRef.current;
      const isIdle =
        !current.isMoving &&
        !heistActiveRef.current &&
        !isHidingRef.current &&
        msSincePointerMove > 1500;

      if (isIdle && now - lastIdleTick < 180) {
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      if (isIdle) {
        lastIdleTick = now;
      }

      const dtSec = Math.min(0.05, Math.max(0.004, (now - lastTime) / 1000));
      lastTime = now;

      const w = window.innerWidth;
      const h = window.innerHeight;
      const isCompact = w < 768;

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
      const mobileBottomMargin = isCompact && !isStaffPanel ? 124 : 76;
      let target: Vec2;
      let parked = prefersReduced || motionMode === "parked";

      if (heistActiveRef.current && heistTargetPosRef.current) {
        // Physically roll up to each letter of the Hero title to grab it!
        target = heistTargetPosRef.current;
        parked = false;
      } else if (isHidingRef.current && hideSpotRef.current) {
        // Physically tuck behind the chosen form/card/element edge (works on desktop & mobile!)
        target = { x: hideSpotRef.current.x, y: hideSpotRef.current.y };
        parked = false;
      } else if (isOpen) {
        // When chatting, smoothly park Vali at bottom-left corner above mobile bottom nav
        target = { x: isCompact ? 50 : 74, y: h - mobileBottomMargin };
        parked = false;
      } else if (isCompact && !isStaffPanel && !(motionMode === "follow" && hasMousePointer)) {
        // On mobile client screens without a mouse, park neatly above the mobile bottom app bar
        target = { x: 46, y: h - mobileBottomMargin };
        parked = Math.hypot(target.x - current.x, target.y - current.y) < 6;
      } else if (parked) {
        target = { x: staffDockX, y: h - 78 };
        if (Math.hypot(target.x - current.x, target.y - current.y) > 8 && !prefersReduced) {
          parked = false;
        }
      } else if (motionMode === "follow" && hasMousePointer && hasPointerMovedRef.current) {
        if (msSincePointerMove < 6500) {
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
        bounds: heistActiveRef.current
          ? {
              width: w,
              height: h,
              marginX: 28,
              marginTop: 52,
              marginBottom: 64,
            }
          : {
              width: w,
              height: h,
              marginX: isCompact ? 42 : 58,
              marginTop: 96,
              marginBottom: isCompact && !isStaffPanel ? 114 : 72,
            },
        dtSec,
        parked,
      });

      kinematicRef.current = nextState;

      // Direct GPU transform on container only when position changed (zero redundant style writes)
      if (actorRef.current) {
        const tx = Math.round(nextState.x - 44);
        const ty = Math.round(nextState.y - 46);
        if (tx !== lastTx || ty !== lastTy) {
          lastTx = tx;
          lastTy = ty;
          actorRef.current.style.transform = `translate3d(${tx}px, ${ty}px, 0)`;
        }
      }

      // Sync SVG character rig state at ~12.5fps with wider deadbands to slash React re-renders
      if (now - lastRigSync > 80) {
        lastRigSync = now;
        const speedRatio = Math.min(1, Math.hypot(nextState.vx, nextState.vy) / 380);
        setRigVisual((prev) => {
          const changed =
            Math.abs(prev.lookX - nextState.lookX) > 0.045 ||
            Math.abs(prev.lookY - nextState.lookY) > 0.045 ||
            Math.abs(prev.wheelAngle - nextState.wheelAngle) > 5 ||
            Math.abs(prev.leanDeg - nextState.leanDeg) > 0.6 ||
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

    const handleVisibilityChange = () => {
      if (typeof document === "undefined") return;
      if (document.hidden) {
        if (rafId) {
          window.cancelAnimationFrame(rafId);
          rafId = 0;
        }
      } else if (!stopped && !rafId) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    if (typeof document === "undefined" || !document.hidden) {
      rafId = window.requestAnimationFrame(tick);
    }

    return () => {
      stopped = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [mounted, shouldRender, isMinimized, isOpen, motionMode, activeSection, isStaffPanel, hasMousePointer]);

  // Cleanup timers
  useEffect(() => {
    return () => {
      if (bubbleTimerRef.current) window.clearTimeout(bubbleTimerRef.current);
      if (hopTimerRef.current) window.clearTimeout(hopTimerRef.current);
      if (giggleTimerRef.current) window.clearTimeout(giggleTimerRef.current);
      if (dizzyTimerRef.current) window.clearTimeout(dizzyTimerRef.current);
      if (ctaTimerRef.current) window.clearTimeout(ctaTimerRef.current);
      if (mobileDockTimerRef.current) window.clearTimeout(mobileDockTimerRef.current);
      if (clickTimerRef.current) window.clearTimeout(clickTimerRef.current);
      if (tornadoTimerRef.current) window.clearTimeout(tornadoTimerRef.current);
      if (spinTimerRef.current) window.clearTimeout(spinTimerRef.current);
      if (surprisedTimerRef.current) window.clearTimeout(surprisedTimerRef.current);
      if (specialAnimTimerRef.current) window.clearTimeout(specialAnimTimerRef.current);
      if (grabResetTimerRef.current) window.clearTimeout(grabResetTimerRef.current);
      if (idleHideTimerRef.current) window.clearTimeout(idleHideTimerRef.current);
      if (hideEnterTimerRef.current) window.clearTimeout(hideEnterTimerRef.current);
      if (hideRelocateTimerRef.current) window.clearTimeout(hideRelocateTimerRef.current);
      if (hideScrollDebounceRef.current) window.clearTimeout(hideScrollDebounceRef.current);
      if (savedHideStylesRef.current) {
        try {
          const s = savedHideStylesRef.current;
          s.host.style.position = s.hostPosition;
          s.target.style.position = s.targetPosition;
          s.target.style.zIndex = s.targetZIndex;
        } catch {}
        savedHideStylesRef.current = null;
      }
      if (heistStartTimerRef.current) window.clearTimeout(heistStartTimerRef.current);
      if (heistIntervalRef.current) window.clearInterval(heistIntervalRef.current);
      if (heistReturnTimerRef.current) window.clearTimeout(heistReturnTimerRef.current);
      if (autoAnimTimerRef.current) window.clearTimeout(autoAnimTimerRef.current);
    };
  }, []);

  // If user navigates to another page while Vali is hiding, detach stale host and silently re-hide on the new page
  useEffect(() => {
    if (!isHidingRef.current || hidePhaseRef.current !== "hidden") return;
    detachHideHost();
    const timer = window.setTimeout(() => {
      if (!isHidingRef.current) return;
      const nextSpot = pickHideTarget(null);
      applyHiddenAtTarget(nextSpot);
    }, 260);
    return () => window.clearTimeout(timer);
  }, [pathname, detachHideHost, pickHideTarget, applyHiddenAtTarget]);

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
        .filter(
          (t) =>
            t.isPublic === true &&
            !(t as { isArchived?: boolean }).isArchived &&
            t.date instanceof Date &&
            !isNaN(t.date.getTime()) &&
            t.date >= today
        )
        .sort((a, b) => new Date(a.date).getTime() - new Date(b.date).getTime());
    };

    const cachedTours = getCachedCollectionSync<Tour>("tours");
    if (cachedTours && cachedTours.length > 0 && tours.length === 0) {
      setTours(filterUpcoming(cachedTours));
    }

    if (isStaffPanel) {
      if (!staffDataLoadedRef.current) {
        staffDataLoadedRef.current = true;
        const cachedRes = getCachedCollectionSync<Reservation>("reservations");
        const cachedPax = getCachedCollectionSync<Passenger>("passengers");
        const cachedFly = getCachedCollectionSync<Flyer>("flyers");

        const loadStaffSnapshot = async () => {
          const r2Catalog = isPublicCatalogConfigured() ? await getPublicCatalog().catch(() => null) : null;
          const [allTours, allReservations, allPassengers, allFlyers, fetchedSettings] = await Promise.all([
            r2Catalog
              ? Promise.resolve(hydrateCatalogTours(r2Catalog.tours))
              : getAllFromCollection_client<Tour>("tours").catch(() => cachedTours || ([] as Tour[])),
            cachedRes
              ? Promise.resolve(cachedRes)
              : getAllFromCollection_client<Reservation>("reservations").catch(() => [] as Reservation[]),
            cachedPax
              ? Promise.resolve(cachedPax)
              : getAllFromCollection_client<Passenger>("passengers").catch(() => [] as Passenger[]),
            r2Catalog && Array.isArray(r2Catalog.flyers)
              ? Promise.resolve(r2Catalog.flyers as unknown as Flyer[])
              : cachedFly
                ? Promise.resolve(cachedFly)
                : getAllFromCollection_client<Flyer>("flyers").catch(() => [] as Flyer[]),
            r2Catalog?.settings?.general
              ? Promise.resolve(r2Catalog.settings.general)
              : getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
          ]);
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
        };
        loadStaffSnapshot();
      } else if (messages.length === 0) {
        setMessages([createWelcomeMessage(flows)]);
      }
      return;
    }

    if (!learnedLoadedRef.current) {
      learnedLoadedRef.current = true;
      const LS_KEY = "ytl_vali_learned_cache_v1";
      const LS_TS_KEY = "ytl_vali_learned_ts_v1";
      let usedFreshCache = false;
      try {
        const cachedRaw = localStorage.getItem(LS_KEY);
        const cachedTs = Number(localStorage.getItem(LS_TS_KEY) || "0");
        if (cachedRaw) {
          setLearnedBrain(normalizeLearnedBrainSnapshot(JSON.parse(cachedRaw)));
          if (Date.now() - cachedTs < 10 * 60_000) usedFreshCache = true;
        }
      } catch {}
      if (!usedFreshCache) {
        fetch("/api/vali/learned")
          .then((r) => (r.ok ? r.json() : null))
          .then((data) => {
            if (data?.ok && data?.brain) {
              const normalized = normalizeLearnedBrainSnapshot(data.brain);
              setLearnedBrain(normalized);
              try {
                const json = JSON.stringify(normalized);
                if (json.length < 3_400_000) {
                  localStorage.setItem(LS_KEY, json);
                  localStorage.setItem(LS_TS_KEY, String(Date.now()));
                }
              } catch {}
            }
          })
          .catch(() => {});
      }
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
          if (catalog?.tripAvailability) {
            setTripAvailabilityMap(catalog.tripAvailability);
          }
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

          // Vali #3 — Personalized pre-trip greeting (within 7 days, once per session per trip)
          const soonTrip = findUpcomingTripWithinDays(resList, tours, 7);
          if (soonTrip && typeof window !== "undefined") {
            const greetKey = `ytl_vali_pretrip_greeted_${soonTrip.tour.id}`;
            if (!sessionStorage.getItem(greetKey)) {
              try {
                sessionStorage.setItem(greetKey, "1");
              } catch {}
              const firstName = (baseCtx.name || "").trim().split(/\s+/)[0] || "viajero";
              const daysLabel =
                soonTrip.daysUntil === 0
                  ? "¡hoy es el gran día!"
                  : soonTrip.daysUntil === 1
                    ? "falta ¡1 solo día!"
                    : `faltan ${soonTrip.daysUntil} días`;
              const greetingMsg = `¡Hola ${firstName}! ${daysLabel.charAt(0).toUpperCase() + daysLabel.slice(1)} para tu viaje a **${soonTrip.destination}** 🧳 ¿Repasamos la valija juntos?`;
              setActiveMood("excited");
              showBubble(
                `¡Hola ${firstName}! ${soonTrip.daysUntil === 0 ? "¡Hoy viajás" : soonTrip.daysUntil === 1 ? "¡Mañana viajás" : `Faltan ${soonTrip.daysUntil} días para`} ${soonTrip.destination} 🧳`,
                6500,
                { force: true }
              );
              setMessages((prev) => [
                ...prev,
                {
                  id: `vali-pretrip-${soonTrip.tour.id}`,
                  role: "assistant",
                  content: greetingMsg,
                  mode: "bot",
                  links: [
                    {
                      text: "🧳 Abrir Checklist de Viaje",
                      url: `/prepare-trip?dest=${encodeURIComponent(soonTrip.destination)}`,
                    },
                  ],
                },
              ]);
            }
          }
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

  const handleInteractiveCommand = useCallback(
    (
      cmd: ValiInteractiveCommandResult,
      originalQuery: string,
      opts?: { echoUser?: boolean }
    ) => {
      setSurpriseSeed((s) => s + 1);
      setLastMode("bot");

      const baseMessages: ValiChatMessage[] = opts?.echoUser
        ? [{ id: `user-${Date.now()}`, role: "user", content: originalQuery }]
        : [];

      if (cmd.type === "outfit" && cmd.outfit) {
        const allowed = isWardrobeOptionUnlocked(cmd.outfit, passportSummary.xp, unlockOptions);
        if (!allowed) {
          setActiveMood("shy");
          playValiSound("snap");
          const lockedReply = !isAuthenticated
            ? "Ese traje es exclusivo para usuarios con cuenta 🔒. Tenés **5 trajes gratis** para usar ahora; iniciá sesión para desbloquear **+20 trajes y sellos exclusivos**."
            : "Todavía te faltan XP para desbloquear ese traje ✨. ¡Chateá, hacé el **Quiz Viajero**, armá tu valija o encontrame escondida para sumar XP!";
          setMessages((prev) => [
            ...prev,
            ...baseMessages,
            {
              id: `vali-cmd-lock-${Date.now() + 1}`,
              role: "assistant",
              content: lockedReply,
              mode: "bot",
              links: !isAuthenticated
                ? [{ text: "Iniciar sesión", url: "/login", icon: "map" }]
                : undefined,
              quickOptions: [
                { id: "cmd_free_beach", label: "Playera (gratis)", query: "ponete el traje playero" },
                { id: "cmd_free_winter", label: "Invierno (gratis)", query: "ponete el traje de invierno" },
                { id: "cmd_free_arg", label: "Selección (gratis)", query: "ponete el traje de argentina" },
              ],
            },
          ]);
          return;
        }
        applyOutfitWithTornadoCheck(cmd.outfit);
        setMessages((prev) => [
          ...prev,
          ...baseMessages,
          {
            id: `vali-cmd-${Date.now() + 1}`,
            role: "assistant",
            content: cmd.reply,
            mode: "bot",
            quickOptions: cmd.quickOptions,
          },
        ]);
        return;
      }

      if (cmd.type === "tornado") {
        triggerTornadoMashup();
        setMessages((prev) => [
          ...prev,
          ...baseMessages,
          {
            id: `vali-cmd-${Date.now() + 1}`,
            role: "assistant",
            content: cmd.reply,
            mode: "bot",
            quickOptions: cmd.quickOptions,
          },
        ]);
        return;
      }

      if (cmd.type === "hide") {
        setMessages((prev) => [
          ...prev,
          ...baseMessages,
          {
            id: `vali-cmd-${Date.now() + 1}`,
            role: "assistant",
            content: cmd.reply,
            mode: "bot",
            quickOptions: cmd.quickOptions,
          },
        ]);
        startHiding();
        return;
      }

      if (cmd.type === "heist") {
        if (pathname === "/" && !isStaffPanel) {
          setMessages((prev) => [
            ...prev,
            ...baseMessages,
            {
              id: `vali-cmd-${Date.now() + 1}`,
              role: "assistant",
              content: cmd.reply,
              mode: "bot",
            },
          ]);
          startLetterHeist({ scrollToTitle: true });
        } else {
          setActiveMood("sneaking");
          setMessages((prev) => [
            ...prev,
            ...baseMessages,
            {
              id: `vali-cmd-${Date.now() + 1}`,
              role: "assistant",
              content: "🤫 Ese truco lo hago en el **Inicio** con el título gigante. ¡Volvé a la página principal y mirame en acción!",
              mode: "bot",
              links: [{ text: "Ir al Inicio", url: "/", icon: "map" }],
            },
          ]);
        }
        return;
      }

      if (/(chiste|broma|humor|reir)/i.test(originalQuery)) {
        grantPassportStamp("joke-lover");
      }

      if (cmd.type === "animation") {
        triggerSpecialAnimation(cmd.mood, undefined, cmd.mood === "backflip" ? 1100 : 2800);
      } else {
        setActiveMood(cmd.mood);
        triggerHop(false);
        playValiSound("giggle");
      }
      setMessages((prev) => [
        ...prev,
        ...baseMessages,
        {
          id: `vali-cmd-${Date.now() + 1}`,
          role: "assistant",
          content: cmd.reply,
          mode: "bot",
          quickOptions: cmd.quickOptions,
        },
      ]);
    },
    [
      passportSummary.xp,
      unlockOptions,
      isAuthenticated,
      applyOutfitWithTornadoCheck,
      triggerTornadoMashup,
      startHiding,
      pathname,
      isStaffPanel,
      startLetterHeist,
      grantPassportStamp,
      triggerSpecialAnimation,
      triggerHop,
    ]
  );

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

      if (query.trim().toLowerCase().startsWith("quiz_result:")) {
        grantPassportStamp("quiz-master");
      }

      const interactiveCmd = detectValiInteractiveCommand(query, surpriseSeed + 1);
      if (interactiveCmd) {
        handleInteractiveCommand(interactiveCmd, query);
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

      const wantsPacking = /(valija|llevar|equipaje|checklist|armar\s+la\s+valija)/i.test(query);
      const detectedPinWidget = detectWidgetPinIntent(query);

      if (wantsPacking && !opts?.flowOption) {
        const localPack = buildLocalPackingChecklist(query);
        setActiveMood("excited");
        setLastMode("bot");
        setMessages((prev) => [
          ...prev,
          {
            id: `vali-pack-${Date.now()}`,
            role: "assistant",
            content:
              "¡Anotado! Te armé una checklist interactiva para que vayas tildando todo antes de subir al micro:",
            mode: "bot",
            packingList: localPack,
            pinWidgetId: detectedPinWidget,
          },
        ]);
        return;
      }

      if (detectedPinWidget && !opts?.flowOption) {
        const widgetMeta = HOME_WIDGET_CATALOG.find((w) => w.id === detectedPinWidget);
        setActiveMood("celebrating");
        setLastMode("bot");
        setMessages((prev) => [
          ...prev,
          {
            id: `vali-pin-${Date.now()}`,
            role: "assistant",
            content: `¡Excelente idea! Podés fijar el widget **${widgetMeta?.title || "especial"}** en tu pantalla de Inicio con un solo toque:`,
            mode: "bot",
            pinWidgetId: detectedPinWidget,
          },
        ]);
        return;
      }

      if (botReply.message.includes("¡Me ganaste!")) {
        const rpsSecret = recordValiSecretProgress("rpsWins");
        if (rpsSecret.newlyUnlocked) {
          setPassportState(loadValiPassport());
          setActiveMood("confetti");
          showBubble(
            `🏆 ¡Logro secreto desbloqueado: ${rpsSecret.newlyUnlocked.title} (+${rpsSecret.newlyUnlocked.xp} XP)!`,
            5200,
            { force: true }
          );
        }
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
          showContactCard: botReply.showContactCard,
          quickOptions: botReply.quickOptions,
          pinWidgetId: detectedPinWidget,
        },
      ]);
    },
    [flows, grantPassportStamp, handleInteractiveCommand, panelContext, pathname, settings, showBubble, staffSnapshot, surpriseSeed, tours, user, userContext]
  );

  const handleCloseLiveChat = async () => {
    const active = liveChatSession;
    setLiveChatSession(null);
    seenLiveMsgIdsRef.current.clear();
    if (active && active.status !== "closed") {
      fetch("/api/vali/live-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "client_close",
          chatId: active.chatId,
          sessionToken: active.sessionToken,
        }),
      }).catch(() => {});
    }
    setMessages((prev) => [
      ...prev,
      {
        id: `vali-back-${Date.now()}`,
        role: "assistant",
        content: "¡Listo! Volvimos a chatear conmigo. ¿En qué más te puedo ayudar?",
        mode: "bot",
        quickOptions: getDefaultValiMenuOptions(flows),
      },
    ]);
  };

  const handleStartHumanHandoff = async (text: string) => {
    setInputValue("");
    const userMsg: ValiChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);

    const hoursStatus = isWithinBusinessHoursArgentina(settings?.contact?.hours);
    const agencyPhone =
      settings?.whatsappApiConfig?.displayPhoneNumber ||
      settings?.mainWhatsappNumber ||
      settings?.contact?.phone ||
      "";
    const waUrl = buildAdvisorWhatsappUrl(agencyPhone, text);

    // Outside business hours → compact contact & expandable social cards right inside chat
    if (!hoursStatus.isOpen) {
      setActiveMood("helpful");
      setLastMode("bot");
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-ooh-${Date.now()}`,
          role: "assistant",
          content: `En este momento estamos **fuera de horario laboral** (${hoursStatus.hoursLabel}). ¡Pero no te quedés con la duda! Acá tenés nuestros canales directos y redes — podés tocar cualquiera para abrirlo o expandirlo acá mismo:`,
          mode: "bot",
          showContactCard: true,
          isOutOfHours: true,
          hoursLabel: hoursStatus.hoursLabel,
        },
      ]);
      return;
    }

    // Within business hours → notify online staff (admin/employee) + offer WhatsApp escalation
    setIsThinking(true);
    setActiveMood("excited");
    try {
      const clientName =
        (user as any)?.name || userContext?.name || "Visitante web";
      const res = await fetch("/api/vali/live-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "start",
          message: text,
          clientName,
          clientEmail: (user as any)?.email || null,
          clientPath: pathname || "/",
          contextMessages: messages
            .filter((m) => m.id !== "vali-welcome" && !m.isSystemNotice)
            .slice(-6)
            .map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.ok && data?.chatId && data?.sessionToken) {
        setLiveChatSession({
          chatId: data.chatId,
          sessionToken: data.sessionToken,
          status: "waiting",
          whatsappEscalationUrl: data.whatsappEscalationUrl || waUrl,
        });
        setLastMode("bot");
        setMessages((prev) => [
          ...prev,
          {
            id: `vali-handoff-${Date.now()}`,
            role: "assistant",
            content:
              "¡Ya le avisé a nuestro equipo! **Un asesor conectado de YO TE LLEVO** se va a sumar a este mismo chat en instantes. Mientras tanto, si preferís escribirnos directo por WhatsApp también podés hacerlo acá abajo:",
            mode: "human",
            senderTag: "Conexión con asesor",
            links: (data.whatsappEscalationUrl || waUrl)
              ? [
                  {
                    text: "Seguir por WhatsApp",
                    url: data.whatsappEscalationUrl || waUrl!,
                    icon: "whatsapp",
                  },
                ]
              : undefined,
          },
        ]);
        playValiSound("giggle");
        return;
      }

      // Graceful fallback if live chat backend isn't available
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-handoff-fb-${Date.now()}`,
          role: "assistant",
          content:
            "Estamos en horario de atención, pero ahora mismo la conexión en vivo no está disponible. Escribinos directo por **WhatsApp** o cualquiera de nuestros canales así un asesor te atiende enseguida:",
          mode: "bot",
          showContactCard: true,
          hoursLabel: hoursStatus.hoursLabel,
        },
      ]);
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          id: `vali-handoff-err-${Date.now()}`,
          role: "assistant",
          content:
            "No pudimos conectarte en vivo en este instante. Podés escribirnos directo por **WhatsApp** o nuestras redes acá abajo:",
          mode: "bot",
          showContactCard: true,
          hoursLabel: hoursStatus.hoursLabel,
        },
      ]);
    } finally {
      setIsThinking(false);
    }
  };

  const handleQuickOption = (option: ValiQuickOption) => {
    if (isThinking) return;
    const label = option.label;
    if (
      !isStaffPanel &&
      (option.id === "builtin_contact" || detectHumanAdvisorIntent(option.query || label))
    ) {
      handleStartHumanHandoff(option.query || label);
      return;
    }
    setMessages((prev) => [
      ...prev,
      { id: `user-${Date.now()}`, role: "user", content: label },
    ]);
    appendProgrammedReply(option.query || label, { flowOption: option });
  };

  const handleSendMessage = async (rawText?: string) => {
    const text = (rawText ?? inputValue).trim();
    if (!text || isThinking) return;

    // 1. If a client live-advisor session is already active/waiting, route directly to staff
    if (!isStaffPanel && liveChatSession && liveChatSession.status !== "closed") {
      setInputValue("");
      setMessages((prev) => [
        ...prev,
        { id: `user-${Date.now()}`, role: "user", content: text },
      ]);
      try {
        const res = await fetch("/api/vali/live-chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: "client_message",
            chatId: liveChatSession.chatId,
            sessionToken: liveChatSession.sessionToken,
            message: text,
          }),
        });
        const data = await res.json().catch(() => null);
        if (res.ok && data?.ok && data?.message?.id) {
          seenLiveMsgIdsRef.current.add(data.message.id);
        }
      } catch {
        // silent retry on next message
      }
      return;
    }

    // 2. Universal human advisor intent detection for client chat
    if (!isStaffPanel && detectHumanAdvisorIntent(text)) {
      await handleStartHumanHandoff(text);
      return;
    }

    // 2b. Web #3 — Exclusive Interactive Destination Map opened from Vali's chat
    if (
      !isStaffPanel &&
      /\b(abr[ií]\s+(el\s+)?mapa|ver\s+(el\s+)?mapa|mapa\s+interactivo|mapa\s+de\s+destinos|mostr[aá]me\s+(el\s+)?mapa)\b/i.test(
        text
      )
    ) {
      setInputValue("");
      setActiveMood("map_check");
      setMapModalOpen(true);
      setMessages((prev) => [
        ...prev,
        { id: `user-${Date.now()}`, role: "user", content: text },
        {
          id: `vali-map-${Date.now()}`,
          role: "assistant",
          content:
            "🗺️ ¡Abriendo el **Mapa Interactivo**! Tocá un destino o pedime que lo mueva y te muestro fechas, precios y ahorro semanal.",
          mode: "bot",
        },
      ]);
      return;
    }

    // 2c. Vali #4 — Instant Group Budget Estimator (zero server calls / zero Firestore reads)
    if (!isStaffPanel) {
      const budget = estimateGroupTripBudget(text, tours);
      if (budget) {
        setInputValue("");
        setActiveMood("celebrating");
        setLastMode("bot");
        grantPassportStamp("smart-planner");
        const tourSummary: ChatTourSummary = {
          id: budget.tour.id,
          destination: budget.tour.destination,
          date: budget.tour.date,
          price: budget.tour.price,
          currency: budget.tour.currency,
          days: budget.tour.days,
          nights: budget.tour.nights,
          backgroundImage: budget.tour.backgroundImage,
          category: budget.tour.category,
          isPublic: budget.tour.isPublic,
        };
        setMessages((prev) => [
          ...prev,
          { id: `user-${Date.now()}`, role: "user", content: text },
          {
            id: `vali-budget-${Date.now()}`,
            role: "assistant",
            content: budget.summaryText,
            mode: "bot",
            tours: [tourSummary],
            links: [
              {
                text: `Reservar ${budget.tour.destination}`,
                url: `/booking/${budget.tour.id}`,
              },
            ],
          },
        ]);
        return;
      }
    }

    const directCommand = detectValiInteractiveCommand(text, surpriseSeed + 1);
    if (directCommand) {
      setInputValue("");
      handleInteractiveCommand(directCommand, text, { echoUser: true });
      return;
    }

    // 2d. Local Learned Brain (R2, 0 Gemini calls) + 3-level Confidence Evaluation
    if (!isStaffPanel) {
      const learnedMatch = matchLearnedKnowledge(text, learnedBrain);
      if (learnedMatch) {
        setInputValue("");
        setLastMode("bot");
        if (learnedMatch.type === "synonym") {
          const topicReply = resolveValiTopicReplyById(learnedMatch.intentId, surpriseSeed + 1);
          if (topicReply) {
            setActiveMood(topicReply.mood);
            setMessages((prev) => [
              ...prev,
              { id: `user-${Date.now()}`, role: "user", content: text },
              {
                id: `vali-learned-${Date.now()}`,
                role: "assistant",
                content: topicReply.message,
                mode: "bot",
              },
            ]);
            return;
          }
        } else {
          setActiveMood("helpful");
          setMessages((prev) => [
            ...prev,
            { id: `user-${Date.now()}`, role: "user", content: text },
            {
              id: `vali-learned-${Date.now()}`,
              role: "assistant",
              content: learnedMatch.answer,
              mode: "bot",
            },
          ]);
          return;
        }
      }

      const neuralReply = resolveValiNeuralBrainReply({
        query: text,
        tours,
        seed: surpriseSeed + 1,
      });
      if (
        neuralReply.confidenceLevel === "high" ||
        (neuralReply.confidenceLevel === "medium" && neuralReply.needsClarification)
      ) {
        setInputValue("");
        setSurpriseSeed((s) => s + 1);
        setLastMode("bot");
        setActiveMood(neuralReply.mood);
        if (neuralReply.message.includes("¡Me ganaste!")) {
          const rpsSecret = recordValiSecretProgress("rpsWins");
          if (rpsSecret.newlyUnlocked) {
            setPassportState(loadValiPassport());
            setActiveMood("confetti");
            showBubble(
              `🏆 ¡Logro secreto desbloqueado: ${rpsSecret.newlyUnlocked.title} (+${rpsSecret.newlyUnlocked.xp} XP)!`,
              5200,
              { force: true }
            );
          }
        }
        const tourCards: ChatTourSummary[] | undefined = neuralReply.tours?.map((t) => ({
          id: t.id,
          destination: t.destination,
          date: t.date,
          price: t.price,
          currency: t.currency,
          days: t.days,
          nights: t.nights,
          backgroundImage: t.backgroundImage,
          category: t.category,
          isPublic: t.isPublic,
        }));
        setMessages((prev) => [
          ...prev,
          { id: `user-${Date.now()}`, role: "user", content: text },
          {
            id: `vali-neural-${Date.now()}`,
            role: "assistant",
            content: neuralReply.message,
            mode: "bot",
            tours: tourCards,
            quickOptions: neuralReply.quickOptions?.map((opt) => ({
              id: opt.id,
              label: opt.label,
              query: opt.query,
            })),
          },
        ]);
        return;
      }
    }

    let nextMemory = travelerMemory;
    if (!isStaffPanel) {
      nextMemory = extractMemoryPreferencesFromMessage(text, travelerMemory);
      if (nextMemory !== travelerMemory) {
        setTravelerMemory(nextMemory);
        saveValiTravelerMemory(nextMemory);
      }
    }

    setInputValue("");
    const userMsg: ValiChatMessage = {
      id: `user-${Date.now()}`,
      role: "user",
      content: text,
    };

    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setIsThinking(true);
    setActiveMood("thinking");

    try {
      const apiMessages = nextHistory
        .filter((m) => m.id !== "vali-welcome")
        .slice(-10)
        .map((m) => ({
          role: m.role,
          content: m.content,
        }));

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (firebaseUser) {
        try {
          const idToken = await firebaseUser.getIdToken();
          if (idToken) headers.Authorization = `Bearer ${idToken}`;
        } catch {
          // Proceed as guest if token unavailable
        }
      }

      const res = await fetch("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: apiMessages,
          userContext: userContext || undefined,
          travelerMemory: !isStaffPanel ? nextMemory : undefined,
          panelContext,
          currentPath: pathname || "/",
          staffSnapshot: isStaffPanel && staffSnapshot ? staffSnapshot : undefined,
        }),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success && data?.message) {
        const localPackingFallback =
          !isStaffPanel &&
          (!Array.isArray(data.packingList) || data.packingList.length === 0) &&
          /(valija|llevar|equipaje|checklist)/i.test(text)
            ? buildLocalPackingChecklist(text)
            : undefined;
        const resolvedPinWidget: HomeWidgetId | null =
          !isStaffPanel
            ? (data.pinWidgetId as HomeWidgetId | null) || detectWidgetPinIntent(text)
            : null;

        setLastMode("ai");
        setActiveMood(data.tours?.length || data.packingList?.length ? "celebrating" : "excited");
        setMessages((prev) => [
          ...prev,
          {
            id: `vali-ai-${Date.now()}`,
            role: "assistant",
            content: data.message,
            mode: "ai",
            tours:
              !isStaffPanel && Array.isArray(data.tours)
                ? data.tours.filter(
                    (t: ChatTourSummary) => t.isPublic !== false && !t.isArchived
                  )
                : undefined,
            links: Array.isArray(data.links) ? data.links : undefined,
            weather: data.weather || null,
            isComparison: Boolean(data.isComparison),
            showContactCard: !isStaffPanel && Boolean(data.showContactCard),
            quickOptions: staffSectionContext ? staffSectionContext.quickOptions.slice(0, 3) : undefined,
            packingList:
              !isStaffPanel && Array.isArray(data.packingList) && data.packingList.length > 0
                ? data.packingList
                : localPackingFallback,
            itinerary:
              !isStaffPanel && Array.isArray(data.itinerary) && data.itinerary.length > 0
                ? data.itinerary
                : undefined,
            pinWidgetId: resolvedPinWidget,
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

  const handleToggleVoice = () => {
    if (typeof window === "undefined") return;
    if (isListening) {
      try {
        speechRecRef.current?.stop?.();
      } catch {}
      setIsListening(false);
      return;
    }
    const SpeechCtor =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechCtor) return;
    try {
      const rec = new SpeechCtor();
      rec.lang = "es-AR";
      rec.interimResults = false;
      rec.maxAlternatives = 1;
      rec.onresult = (event: any) => {
        const transcript = event?.results?.[0]?.[0]?.transcript;
        if (typeof transcript === "string" && transcript.trim()) {
          setInputValue(transcript.trim());
          playValiSound("snap");
        }
        setIsListening(false);
      };
      rec.onerror = () => setIsListening(false);
      rec.onend = () => setIsListening(false);
      speechRecRef.current = rec;
      setIsListening(true);
      playValiSound("hop");
      rec.start();
    } catch {
      setIsListening(false);
    }
  };

  const handleClearMemory = () => {
    clearValiTravelerMemory();
    setTravelerMemory({});
    playValiSound("snap");
  };

  const handleSelectWardrobe = (choice: ValiWardrobeChoice) => {
    applyOutfitWithTornadoCheck(choice);
  };

  const handleSharePlan = async (noticeId: string, shareText: string, title: string) => {
    try {
      if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
        await navigator.share({ title, text: shareText });
      } else if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareText);
      }
      setSharedNoticeId(noticeId);
      grantPassportStamp("smart-planner");
      playValiSound("snap");
      window.setTimeout(() => {
        setSharedNoticeId((prev) => (prev === noticeId ? null : prev));
      }, 2600);
    } catch {
      // user cancelled native share sheet
    }
  };

  const handleTogglePackItem = (msgId: string, itemId: string) => {
    const key = `${msgId}:${itemId}`;
    setCheckedPackItems((prev) => ({
      ...prev,
      [key]: !prev[key],
    }));
    grantPassportStamp("packing-pro");
    playValiSound("snap");
  };

  const handlePinWidgetFromChat = (msgId: string, widgetId: HomeWidgetId) => {
    pinHomeWidget(widgetId);
    setPinnedInChat((prev) => ({ ...prev, [`${msgId}:${widgetId}`]: true }));
    grantPassportStamp("widget-collector");
    playValiSound("giggle");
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
      const next: ValiMotionMode = hasMousePointer
        ? prev === "follow"
          ? "sections"
          : prev === "sections"
            ? "parked"
            : "follow"
        : prev === "sections"
          ? "parked"
          : "sections";
      try {
        localStorage.setItem(isStaffPanel ? VALI_STAFF_MODE_KEY : VALI_MODE_KEY, next);
      } catch {}
      const label =
        next === "follow"
          ? "¡Genial! Ahora te sigo con el cursor."
          : next === "sections"
            ? "¡Listo! Paseo suave por las secciones."
            : "¡Estacionada! Igual te animo y te sigo mirando.";
      showBubble(label, 3400);
      triggerHop();
      return next;
    });
  };

  const toggleSoundMute = () => {
    setSoundMuted((prev) => {
      const next = !prev;
      setValiSoundMuted(next);
      if (!next) playValiSound("snap");
      return next;
    });
  };

  const toggleSilentBubbles = () => {
    setSilentBubbles((prev) => {
      const next = !prev;
      try {
        if (next) localStorage.setItem(VALI_SILENT_BUBBLES_KEY, "1");
        else localStorage.removeItem(VALI_SILENT_BUBBLES_KEY);
      } catch {}
      if (next) setSpeechText(null);
      playValiSound("snap");
      return next;
    });
  };

  const handlePetVali = () => {
    const next = petCount + 1;
    setPetCount(next);
    setIsGiggling(true);
    setIsSleeping(false);
    isSleepingRef.current = false;
    triggerHop(false);
    playValiSound("giggle");
    const quip =
      panelContext === "admin" || panelContext === "employee"
        ? getValiStaffPetQuip(panelContext, next)
        : getValiPetQuip(next);
    showBubble(quip, 3200, { force: true });
    if (next >= 3 && !isStaffPanel) {
      grantPassportStamp("vali-bestie");
    }
    if (giggleTimerRef.current) window.clearTimeout(giggleTimerRef.current);
    giggleTimerRef.current = window.setTimeout(() => setIsGiggling(false), 1800);
  };

  const handleActorClick = () => {
    if (heistActiveRef.current) {
      catchLetterHeist(true);
      return;
    }
    if (isHidingRef.current) {
      recallFromHiding(true);
      return;
    }
    if (isMobileDocked) {
      setIsMobileDocked(false);
      playValiSound("snap");
      return;
    }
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
      setIsSleeping(false);
      isSleepingRef.current = false;
      setIsOpen((prev) => {
        if (!prev) {
          playValiSound("open");
          grantPassportStamp("first-chat");
        }
        return !prev;
      });
      triggerHop(false);
    }, 220);
  };

  if (!mounted || !shouldRender) return null;

  if (isMinimized) {
    return (
      <div className={cn("fixed left-3 sm:left-4 z-50 no-print", isStaffPanel ? "bottom-4" : "bottom-[76px] md:bottom-4")}>
        <button
          type="button"
          onClick={handleRestore}
          aria-label={panelIdentity.minimizedAriaLabel}
          title={`Abrir a ${panelIdentity.tagLabel}`}
          className="group inline-flex items-center gap-2 rounded-full bg-card/95 backdrop-blur-md border border-border/80 px-3 py-2 text-xs font-semibold text-foreground shadow-lg hover:border-primary/50 hover:text-primary transition-all duration-200 hover:-translate-y-0.5 min-h-[44px]"
        >
          <ValiMascotSvg size={28} mood="waving" outfit={currentOutfit} animateFloat={false} />
          <span className="hidden sm:inline">{panelIdentity.tagLabel}</span>
        </button>
      </div>
    );
  }

  const isTransientActorMood =
    activeMood === "tornado" ||
    activeMood === "surprised" ||
    activeMood === "laughing" ||
    activeMood === "spin" ||
    activeMood === "grabbing" ||
    activeMood === "backflip" ||
    activeMood === "moonwalk" ||
    activeMood === "confetti" ||
    activeMood === "superhero_fly" ||
    activeMood === "juggling" ||
    activeMood === "karate" ||
    activeMood === "guitar_solo" ||
    activeMood === "mate_sip" ||
    activeMood === "selfie" ||
    activeMood === "parachute" ||
    activeMood === "rocket_boost" ||
    activeMood === "meditate" ||
    activeMood === "sneeze" ||
    activeMood === "tango_spin" ||
    activeMood === "surfing" ||
    activeMood === "skiing" ||
    activeMood === "paper_plane" ||
    activeMood === "map_check" ||
    activeMood === "salute" ||
    activeMood === "rofl" ||
    activeMood === "yawn" ||
    activeMood === "jump_scare" ||
    activeMood === "pout" ||
    activeMood === "applause" ||
    activeMood === "hiccup" ||
    activeMood === "umbrella_rain" ||
    activeMood === "magic_trick" ||
    activeMood === "ninja_poof" ||
    activeMood === "skateboard" ||
    activeMood === "bubbles" ||
    activeMood === "dj_beat" ||
    activeMood === "low_battery" ||
    activeMood === "paparazzi" ||
    activeMood === "dancing";

  const currentMood = isTornado
    ? "tornado"
    : isHiding && !isOpen
      ? "hiding"
      : heistActive && !isOpen
        ? activeMood === "grabbing" || activeMood === "laughing"
          ? activeMood
          : "sneaking"
        : isSurprised
          ? "surprised"
          : isDizzy
            ? "dizzy"
            : isGiggling
              ? "giggle"
              : isTransientActorMood
                ? activeMood
                : isSleeping && !isOpen
                  ? "sleeping"
                  : isCtaExcited && !isOpen
                    ? "excited"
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
      {/* Unified Vali AI + Programmed Travel Bot Drawer (anchored cleanly above Vali & mobile bottom bar) */}
      {isOpen && (
        <div
          className={cn(
            "fixed left-4 sm:left-5 z-[70] no-print",
            isStaffPanel ? "bottom-[106px] sm:bottom-[112px]" : "bottom-[152px] md:bottom-[112px]"
          )}
        >
          <div
            role="dialog"
            aria-label={panelIdentity.title}
            className="w-[calc(100vw-2rem)] sm:w-[392px] max-h-[min(540px,68vh)] sm:max-h-[min(560px,74vh)] rounded-2xl border border-border bg-card shadow-2xl flex flex-col overflow-hidden ytl-pop-in"
          >
            {/* Header */}
            <div className="flex items-center justify-between gap-2 px-4 py-3 border-b border-border/70 bg-primary/10 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-11 w-11 rounded-xl bg-background/80 border border-primary/20 flex items-center justify-center shrink-0">
                  <ValiMascotSvg
                    size={42}
                    mood={isThinking ? "curious" : activeMood}
                    outfit={currentOutfit}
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

              <div className="flex items-center gap-0.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setTtsEnabled((v) => !v)}
                  title={ttsEnabled ? "Desactivar voz de Vali (lectura en voz alta)" : "Activar voz de Vali (leer respuestas)"}
                  aria-label={ttsEnabled ? "Desactivar voz de Vali" : "Activar voz de Vali"}
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors"
                >
                  <MessageCircle
                    className={cn("w-3.5 h-3.5", ttsEnabled ? "text-primary fill-primary/20" : "")}
                  />
                </button>
                <button
                  type="button"
                  onClick={toggleSoundMute}
                  title={soundMuted ? "Activar sonidos suaves de Vali" : "Silenciar sonidos de Vali"}
                  aria-label={soundMuted ? "Activar sonidos de Vali" : "Silenciar sonidos de Vali"}
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors"
                >
                  {soundMuted ? (
                    <VolumeX className="w-3.5 h-3.5" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-primary" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={toggleSilentBubbles}
                  title={silentBubbles ? "Activar globos de diálogo" : "Silenciar globos automáticos"}
                  aria-label={silentBubbles ? "Activar globos de diálogo" : "Silenciar globos automáticos"}
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors"
                >
                  {silentBubbles ? (
                    <BellOff className="w-3.5 h-3.5" />
                  ) : (
                    <Bell className="w-3.5 h-3.5 text-primary" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={cycleMotionMode}
                  title={`Modo movimiento: ${motionModeLabel} (tocá para cambiar)`}
                  aria-label={`Cambiar modo de movimiento de Vali (${motionModeLabel})`}
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-background/80 transition-colors"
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

            {/* Stage 3: Chat / Trajes & Pasaporte Tab Switcher (available for clients & staff!) */}
            <div className="flex items-center justify-between gap-2 px-3 py-1.5 border-b border-border/70 bg-card shrink-0">
              <div className="inline-flex rounded-xl bg-muted/70 p-0.5">
                <button
                  type="button"
                  onClick={() => setDrawerTab("chat")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-[11px] font-semibold transition-colors",
                    drawerTab === "chat"
                      ? "bg-background text-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  Chat
                </button>
                <button
                  type="button"
                  data-vali-passport-tab="true"
                  onClick={() => setDrawerTab("passport")}
                  className={cn(
                    "px-3 py-1 rounded-lg text-[11px] font-semibold inline-flex items-center gap-1 transition-colors",
                    drawerTab === "passport"
                      ? "bg-background text-primary shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  <Shirt className="w-3 h-3" />
                  <span>
                    {isStaffPanel
                      ? "Trajes de Vali"
                      : `Trajes y Pasaporte (${passportSummary.unlockedCount}/${passportSummary.totalStamps})`}
                  </span>
                </button>
              </div>
              {!isStaffPanel && (
                <span className="text-[10px] font-semibold text-muted-foreground truncate">
                  Nv. {passportSummary.level} · {passportSummary.xp} XP
                </span>
              )}
            </div>

            {/* Stage 3: Newly unlocked stamp notification banner */}
            {recentUnlockTitle && (
              <div className="flex items-center gap-2 px-3.5 py-2 bg-primary/15 border-b border-primary/25 text-[11px] font-semibold text-primary shrink-0">
                <Award className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{recentUnlockTitle}</span>
              </div>
            )}

            {/* Stage 2: Vali Persistent Traveler Memory Bar */}
            {!isStaffPanel && drawerTab === "chat" && memoryChips.length > 0 && (
              <div
                data-vali-memory-bar="true"
                className="flex items-center justify-between gap-2 px-3.5 py-2 border-b border-border/60 bg-muted/40 shrink-0"
              >
                <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary shrink-0">
                    Memoria:
                  </span>
                  {memoryChips.map((chip) => (
                    <span
                      key={chip}
                      className="text-[10px] font-medium text-foreground/85 bg-background border border-border/70 rounded-md px-1.5 py-0.5 truncate max-w-[140px]"
                    >
                      {chip}
                    </span>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={handleClearMemory}
                  title="Borrar memoria de preferencias"
                  aria-label="Borrar memoria de Vali"
                  className="inline-flex items-center gap-1 text-[10px] font-semibold text-muted-foreground hover:text-destructive shrink-0 transition-colors"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Olvidar</span>
                </button>
              </div>
            )}

            {/* Stage 3: Pasaporte Vali & Guardarropa View (Trajes also accessible for staff!) */}
            {drawerTab === "passport" ? (
              <div
                data-vali-passport-view="true"
                className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3.5 bg-background/40"
              >
                {/* Guest limitation banner */}
                {!isAuthenticated && !isAdminUser && !isStaffPanel && (
                  <div
                    data-vali-guest-banner="true"
                    className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/10 p-2.5 text-[11px] text-foreground"
                  >
                    <div className="min-w-0 leading-snug">
                      <span className="font-bold">Tenés 5 trajes gratis.</span>{" "}
                      Iniciá sesión para desbloquear +20 trajes y sellos exclusivos.
                    </div>
                    <Link
                      href="/login"
                      onClick={() => setIsOpen(false)}
                      className="shrink-0 rounded-lg bg-primary px-2.5 py-1.5 text-[10px] font-bold text-primary-foreground hover:brightness-110 transition-all"
                    >
                      Iniciar sesión
                    </Link>
                  </div>
                )}

                {/* Level & XP Progress */}
                <div className="rounded-xl border border-primary/25 bg-card p-3 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
                        <ValiMascotSvg size={36} mood="celebrating" outfit={currentOutfit} animateFloat={false} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                          Nivel {passportSummary.level}
                        </p>
                        <p className="text-sm font-headline font-bold text-foreground truncate">
                          {passportSummary.title}
                        </p>
                      </div>
                    </div>
                    <span className="text-xs font-bold text-primary tabular-nums shrink-0">
                      {passportSummary.xp} XP
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-muted overflow-hidden">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-500"
                      style={{ width: `${passportSummary.progressPct}%` }}
                    />
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {passportSummary.nextLevelXp
                      ? `Te faltan ${Math.max(0, passportSummary.nextLevelXp - passportSummary.xp)} XP para el próximo nivel y desbloquear nuevos looks de Vali.`
                      : "¡Alcanzaste el nivel máximo! Todos los looks de Vali están desbloqueados."}
                  </p>
                </div>

                {/* Collectible Travel Stamps */}
                <div className="space-y-2">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                    Sellos del Pasaporte ({passportSummary.unlockedCount}/{passportSummary.totalStamps})
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {VALI_STAMPS_CATALOG.map((stamp) => {
                      const unlocked = passportState.unlockedStamps.includes(stamp.id);
                      const StampIcon =
                        stamp.icon === "luggage"
                          ? Luggage
                          : stamp.icon === "pin"
                            ? Pin
                            : stamp.icon === "compass"
                              ? Compass
                              : stamp.icon === "heart"
                                ? Heart
                                : stamp.icon === "share"
                                  ? Share2
                                  : Sparkles;
                      return (
                        <div
                          key={stamp.id}
                          data-vali-stamp={stamp.id}
                          data-unlocked={unlocked ? "true" : "false"}
                          className={cn(
                            "rounded-xl border p-2.5 space-y-1 transition-all",
                            unlocked
                              ? "border-primary/40 bg-primary/8 shadow-sm"
                              : "border-border/70 bg-card/60 opacity-65"
                          )}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <StampIcon
                              className={cn(
                                "w-3.5 h-3.5",
                                unlocked ? "text-primary" : "text-muted-foreground"
                              )}
                            />
                            <span className="text-[10px] font-bold tabular-nums text-primary">
                              {unlocked ? "✓ " : ""}+{stamp.xp} XP
                            </span>
                          </div>
                          <p className="text-[11px] font-bold text-foreground leading-tight">
                            {stamp.title}
                          </p>
                          <p className="text-[10px] text-muted-foreground leading-snug">
                            {stamp.description}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Vali Wardrobe Picker with Live Preview */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Trajes y Guardarropa de Vali
                    </p>
                    <span className="text-[10px] font-semibold text-primary text-right">
                      {isAdminUser
                        ? "Admin · Todos desbloqueados 👑"
                        : !isAuthenticated
                          ? "5 trajes gratis · Iniciá sesión para +20"
                          : `Desbloqueados: ${
                              VALI_WARDROBE_OPTIONS.filter((o) =>
                                isWardrobeOptionUnlocked(o.id, passportSummary.xp, unlockOptions)
                              ).length
                            }/${VALI_WARDROBE_OPTIONS.length}`}
                    </span>
                  </div>
                  <div className="flex items-center justify-center rounded-2xl border border-primary/25 bg-gradient-to-b from-primary/5 to-primary/10 py-3">
                    <ValiMascotSvg
                      size={104}
                      mood={isTornado ? "tornado" : activeMood}
                      outfit={currentOutfit}
                      hop={isHopping}
                    />
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {VALI_WARDROBE_OPTIONS.map((opt) => {
                      const canUse = isWardrobeOptionUnlocked(
                        opt.id,
                        passportSummary.xp,
                        unlockOptions
                      );
                      const selected = passportState.wardrobeChoice === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          disabled={!canUse}
                          data-vali-wardrobe={opt.id}
                          onClick={() => handleSelectWardrobe(opt.id)}
                          className={cn(
                            "rounded-xl border px-2 py-2 text-[11px] font-semibold flex flex-col items-center justify-center gap-0.5 transition-all",
                            selected
                              ? "border-primary bg-primary text-primary-foreground shadow-sm scale-[1.02]"
                              : canUse
                                ? "border-border/80 bg-card text-foreground hover:border-primary/50"
                                : "border-border/50 bg-muted/50 text-muted-foreground cursor-not-allowed opacity-70"
                          )}
                        >
                          <span className="truncate max-w-full">{opt.label}</span>
                          {!canUse && (
                            <span className="inline-flex items-center gap-0.5 text-[9px] opacity-85">
                              <Lock className="w-2.5 h-2.5" />{" "}
                              {!isAuthenticated ? "Con cuenta" : `${opt.minXp} XP`}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 1-Tap Animation Studio Panel */}
                <div className="space-y-2 pt-1 border-t border-border/60">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">
                      Animaciones de Vali
                    </p>
                    <span className="text-[10px] font-semibold text-primary">
                      {VALI_ANIMATION_ACTIONS.length} trucos
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {VALI_ANIMATION_ACTIONS.map((anim) => (
                      <button
                        key={anim.id}
                        type="button"
                        data-vali-anim={anim.id}
                        onClick={() => {
                          if (anim.special === "hide") {
                            startHiding();
                          } else if (anim.special === "tornado") {
                            triggerTornadoMashup();
                          } else if (anim.special === "heist") {
                            if (pathname === "/" && !isStaffPanel) {
                              startLetterHeist({ scrollToTitle: true });
                            } else {
                              showBubble("¡Volvé al Inicio para verme robar las letras! 🤫", 3000, { force: true });
                            }
                          } else {
                            triggerSpecialAnimation(anim.mood, anim.bubble, anim.durationMs ?? 2800);
                          }
                        }}
                        className="rounded-xl border border-border/80 bg-card hover:border-primary/60 hover:bg-primary/5 px-2 py-2 text-[11px] font-semibold text-foreground flex flex-col items-center justify-center gap-0.5 transition-all active:scale-95"
                      >
                        <span className="text-sm leading-none">{anim.emoji}</span>
                        <span className="truncate max-w-full">{anim.label}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <>
            {/* Live Human Advisor Status Banner */}
            {!isStaffPanel && liveChatSession && liveChatSession.status !== "closed" && (
              <div
                data-vali-live-banner="1"
                className="px-3 py-2 border-b border-emerald-500/30 bg-emerald-500/10 flex items-center justify-between gap-2 shrink-0"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                  <p className="text-[11px] font-semibold text-emerald-800 dark:text-emerald-200 truncate">
                    {liveChatSession.status === "active" && liveChatSession.assignedStaffName
                      ? `${liveChatSession.assignedStaffName} está atendiendo tu chat`
                      : "Esperando un asesor de YO TE LLEVO..."}
                  </p>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {liveChatSession.whatsappEscalationUrl && (
                    <a
                      href={liveChatSession.whatsappEscalationUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-card px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/15"
                    >
                      <MessageCircle className="w-2.5 h-2.5" />
                      <span>WhatsApp</span>
                    </a>
                  )}
                  <button
                    type="button"
                    onClick={handleCloseLiveChat}
                    className="inline-flex items-center gap-1 rounded-md border border-border/80 bg-card px-2 py-0.5 text-[10px] font-semibold text-foreground hover:border-primary/50"
                  >
                    <span>Volver con Vali</span>
                  </button>
                </div>
              </div>
            )}

            {/* Messages Stream */}
            <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3.5 space-y-3.5 bg-background/40">
              {/* Stage 3: Pre-Departure Trip Readiness Card for logged-in passengers */}
              {!isStaffPanel && userContext?.upcomingReservations && userContext.upcomingReservations.length > 0 && (
                <div className="rounded-xl border border-primary/30 bg-primary/8 p-3 space-y-2 shadow-sm">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-primary">
                        Tu próximo viaje confirmado
                      </p>
                      <p className="text-xs font-headline font-bold text-foreground truncate">
                        {userContext.upcomingReservations[0].destination} · {userContext.upcomingReservations[0].date}
                      </p>
                    </div>
                    <Ticket className="w-4 h-4 text-primary shrink-0" />
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() =>
                        handleSendMessage(
                          `Armame la valija para mi viaje a ${userContext.upcomingReservations![0].destination}`
                        )
                      }
                      className="flex-1 py-1.5 px-2.5 rounded-lg bg-primary text-primary-foreground text-[11px] font-semibold inline-flex items-center justify-center gap-1"
                    >
                      <ListChecks className="w-3 h-3" />
                      <span>Armar valija</span>
                    </button>
                    <Link
                      href="/profile/my-trips"
                      onClick={() => setIsOpen(false)}
                      className="flex-1 py-1.5 px-2.5 rounded-lg border border-border bg-card text-foreground text-[11px] font-semibold inline-flex items-center justify-center gap-1 hover:border-primary/50"
                    >
                      <Ticket className="w-3 h-3 text-primary" />
                      <span>Mi Pase QR</span>
                    </Link>
                  </div>
                </div>
              )}
              {messages.map((msg) => (
                <div
                  key={msg.id}
                  className={cn(
                    "flex flex-col gap-2",
                    msg.isSystemNotice
                      ? "items-center"
                      : msg.role === "user"
                        ? "items-end"
                        : "items-start"
                  )}
                >
                  {msg.isSystemNotice ? (
                    <span className="inline-block rounded-full bg-muted px-3 py-1 text-[10px] font-medium text-muted-foreground text-center">
                      {msg.content}
                    </span>
                  ) : (
                    <div className={cn("flex flex-col gap-0.5 max-w-[90%]", msg.role === "user" ? "items-end" : "items-start")}>
                      {msg.senderTag && (
                        <span
                          className={cn(
                            "inline-flex items-center gap-1 px-1.5 text-[10px] font-semibold",
                            msg.mode === "human"
                              ? "text-emerald-700 dark:text-emerald-300"
                              : "text-muted-foreground"
                          )}
                        >
                          <Headphones className="w-2.5 h-2.5 shrink-0" />
                          <span>{msg.senderTag}</span>
                        </span>
                      )}
                      <div
                        className={cn(
                          "w-full rounded-2xl px-3.5 py-2.5 text-xs sm:text-[13px] leading-relaxed shadow-sm",
                          msg.role === "user"
                            ? "bg-primary text-primary-foreground rounded-br-sm"
                            : msg.mode === "human"
                              ? "bg-emerald-500/10 border border-emerald-500/35 text-foreground rounded-bl-sm"
                              : "bg-card border border-border/80 text-foreground/90 rounded-bl-sm"
                        )}
                      >
                        {renderFormattedText(msg.content)}
                      </div>
                    </div>
                  )}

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

                  {/* Stage 2: Interactive Packing Checklist */}
                  {msg.packingList && msg.packingList.length > 0 && (
                    <div
                      data-vali-packing-list="true"
                      className="w-full max-w-[96%] rounded-xl border border-border/80 bg-card p-3 space-y-2 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-1.5">
                        <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                          <ListChecks className="w-3.5 h-3.5 text-primary" />
                          Checklist de valija
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-[11px] font-semibold text-primary tabular-nums">
                            {
                              msg.packingList.filter(
                                (item) => checkedPackItems[`${msg.id}:${item.id}`]
                              ).length
                            }
                            /{msg.packingList.length}
                          </span>
                          <button
                            type="button"
                            data-vali-share-plan={`pack-${msg.id}`}
                            onClick={() =>
                              handleSharePlan(
                                `pack-${msg.id}`,
                                formatPackingListForShare(
                                  msg.packingList!,
                                  checkedPackItems,
                                  msg.id
                                ),
                                "Checklist de valija · YO TE LLEVO"
                              )
                            }
                            className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
                          >
                            {sharedNoticeId === `pack-${msg.id}` ? (
                              <>
                                <Check className="w-3 h-3" />
                                <span>¡Copiado!</span>
                              </>
                            ) : (
                              <>
                                <Share2 className="w-3 h-3" />
                                <span>Compartir</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                      <div className="space-y-1">
                        {msg.packingList.map((item) => {
                          const isChecked = Boolean(checkedPackItems[`${msg.id}:${item.id}`]);
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => handleTogglePackItem(msg.id, item.id)}
                              className="w-full flex items-center gap-2 text-left rounded-lg px-2 py-1.5 text-xs hover:bg-muted/60 transition-colors"
                            >
                              {isChecked ? (
                                <CheckSquare className="w-4 h-4 text-primary shrink-0" />
                              ) : (
                                <Square className="w-4 h-4 text-muted-foreground shrink-0" />
                              )}
                              <span
                                className={cn(
                                  "flex-1 leading-snug",
                                  isChecked
                                    ? "line-through text-muted-foreground"
                                    : "text-foreground"
                                )}
                              >
                                {item.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Stage 2 & 3: Structured Mini-Itinerary with 1-Tap Share */}
                  {msg.itinerary && msg.itinerary.length > 0 && (
                    <div
                      data-vali-itinerary="true"
                      className="w-full max-w-[96%] rounded-xl border border-border/80 bg-card p-3 space-y-2 shadow-sm"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-border/60 pb-1.5">
                        <div className="flex items-center gap-1.5 text-xs font-bold text-foreground">
                          <CalendarDays className="w-3.5 h-3.5 text-primary" />
                          <span>Mini-itinerario sugerido</span>
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            handleSharePlan(
                              `itin-${msg.id}`,
                              formatItineraryForShare(msg.itinerary!),
                              "Mini-itinerario · YO TE LLEVO"
                            )
                          }
                          className="inline-flex items-center gap-1 text-[10px] font-semibold text-primary hover:underline"
                        >
                          {sharedNoticeId === `itin-${msg.id}` ? (
                            <>
                              <Check className="w-3 h-3" />
                              <span>¡Copiado!</span>
                            </>
                          ) : (
                            <>
                              <Share2 className="w-3 h-3" />
                              <span>Compartir</span>
                            </>
                          )}
                        </button>
                      </div>
                      <div className="space-y-2">
                        {msg.itinerary.map((stop, sIdx) => (
                          <div
                            key={`${stop.day}-${sIdx}`}
                            className="border-l-2 border-primary/50 pl-2.5 space-y-0.5"
                          >
                            <p className="text-[11px] font-bold text-primary">
                              {stop.day} · {stop.title}
                            </p>
                            <p className="text-[11px] text-muted-foreground leading-snug">
                              {stop.detail}
                            </p>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Stage 2: 1-Tap Pin Widget to Home Screen */}
                  {msg.pinWidgetId && !isStaffPanel && (() => {
                    const widgetMeta = HOME_WIDGET_CATALOG.find((w) => w.id === msg.pinWidgetId);
                    const isPinnedDone = Boolean(pinnedInChat[`${msg.id}:${msg.pinWidgetId}`]);
                    return (
                      <button
                        type="button"
                        data-vali-pin-widget={msg.pinWidgetId}
                        onClick={() => handlePinWidgetFromChat(msg.id, msg.pinWidgetId!)}
                        className={cn(
                          "inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition-all shadow-sm",
                          isPinnedDone
                            ? "bg-emerald-500/15 border-emerald-500/40 text-emerald-700 dark:text-emerald-300"
                            : "bg-primary/10 border-primary/35 text-primary hover:bg-primary hover:text-primary-foreground"
                        )}
                      >
                        {isPinnedDone ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Widget {widgetMeta?.title || ""} fijado en el Inicio</span>
                          </>
                        ) : (
                          <>
                            <Pin className="w-3.5 h-3.5" />
                            <span>Fijar widget {widgetMeta?.title || ""} en Inicio</span>
                          </>
                        )}
                      </button>
                    );
                  })()}

                  {/* Tour Comparison or Rich Public Tour Cards */}
                  {msg.tours && (() => {
                    const visiblePublicTours = msg.tours.filter(
                      (t) => t.isPublic !== false && !t.isArchived
                    );
                    if (visiblePublicTours.length === 0) return null;
                    return (
                      <div className="w-full max-w-[96%] space-y-2" data-vali-public-tours="1">
                        {msg.isComparison && visiblePublicTours.length >= 2 ? (
                          <div className="grid grid-cols-2 gap-2">
                            {visiblePublicTours.slice(0, 2).map((tour) => {
                              const imgSrc = tour.backgroundImage
                                ? getDisplayUrl(tour.backgroundImage)
                                : "/api/assets/travel/hero-horizon.jpg";
                              return (
                                <Link
                                  key={tour.id}
                                  href={`/booking/${tour.id}`}
                                  onClick={() => setIsOpen(false)}
                                  className="group overflow-hidden rounded-xl border border-border/80 bg-card hover:border-primary/50 transition-all flex flex-col shadow-sm"
                                >
                                  <div className="relative h-16 w-full bg-muted overflow-hidden">
                                    <Image
                                      src={imgSrc}
                                      alt={tour.destination}
                                      fill
                                      sizes="140px"
                                      className="object-cover group-hover:scale-105 transition-transform"
                                    />
                                    {tour.days && tour.nights ? (
                                      <span className="absolute bottom-1 left-1 rounded bg-slate-950/75 px-1.5 py-0.5 text-[9px] font-semibold text-white">
                                        {tour.days}d/{tour.nights}n
                                      </span>
                                    ) : null}
                                  </div>
                                  <div className="p-2 flex flex-col justify-between gap-1 flex-1">
                                    <p className="text-[11px] font-headline font-bold text-foreground leading-snug line-clamp-2 group-hover:text-primary">
                                      {tour.destination}
                                    </p>
                                    <p className="text-[10px] text-muted-foreground">
                                      {new Date(tour.date).toLocaleDateString("es-AR", {
                                        day: "numeric",
                                        month: "short",
                                      })}
                                    </p>
                                    <p className="text-xs font-bold text-primary tabular-nums">
                                      {tour.currency === "USD" ? "U$S" : "$"}
                                      {Number(tour.price || 0).toLocaleString("es-AR")}
                                    </p>
                                  </div>
                                </Link>
                              );
                            })}
                          </div>
                        ) : (
                          visiblePublicTours.slice(0, 3).map((tour) => {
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
                                <div className="relative w-16 h-16 rounded-lg overflow-hidden shrink-0 bg-muted">
                                  <Image
                                    src={imgSrc}
                                    alt={tour.destination}
                                    fill
                                    sizes="64px"
                                    className="object-cover group-hover:scale-105 transition-transform"
                                  />
                                  {tour.days && tour.nights ? (
                                    <span className="absolute bottom-0.5 inset-x-0.5 text-center rounded bg-slate-950/75 px-1 py-px text-[9px] font-semibold text-white">
                                      {tour.days}d/{tour.nights}n
                                    </span>
                                  ) : null}
                                </div>
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <p className="text-xs font-headline font-bold text-foreground truncate group-hover:text-primary transition-colors">
                                      {tour.destination}
                                    </p>
                                  </div>
                                  <p className="text-[10px] text-muted-foreground flex items-center gap-1">
                                    <Calendar className="w-3 h-3 shrink-0" />
                                    {new Date(tour.date).toLocaleDateString("es-AR", {
                                      day: "numeric",
                                      month: "short",
                                      year: "numeric",
                                    })}
                                    {tour.category ? ` · ${tour.category}` : ""}
                                  </p>
                                  <div className="flex items-center justify-between gap-2 pt-0.5">
                                    <p className="text-xs font-bold text-primary tabular-nums">
                                      {tour.currency === "USD" ? "U$S" : "$"}
                                      {Number(tour.price || 0).toLocaleString("es-AR")}
                                    </p>
                                    <span className="inline-flex items-center gap-0.5 rounded-md bg-primary/10 px-1.5 py-0.5 text-[10px] font-semibold text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
                                      Reservar
                                      <ArrowRight className="w-2.5 h-2.5" />
                                    </span>
                                  </div>
                                </div>
                              </Link>
                            );
                          })
                        )}
                      </div>
                    );
                  })()}

                  {/* Compact Expandable Contact & Social Card (out-of-hours or on contact requests) */}
                  {!isStaffPanel && msg.showContactCard && (
                    <ValiCompactContactCard
                      settings={settings}
                      logoUrl={logoUrl}
                      isOutOfHours={msg.isOutOfHours}
                      hoursLabel={msg.hoursLabel}
                      onNavigate={() => setIsOpen(false)}
                    />
                  )}

                  {/* Direct Links / WhatsApp / Contact */}
                  {msg.links && msg.links.length > 0 && !msg.showContactCard && (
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
              {isStaffPanel ? (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => setDrawerTab("passport")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary hover:text-primary-foreground text-[10px] font-semibold text-primary transition-colors"
                  >
                    <Shirt className="w-3 h-3" />
                    <span>Trajes</span>
                  </button>
                  {panelContext === "admin" ? (
                    <>
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSendMessage("Dame el resumen operativo de hoy")}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                      >
                        <Sparkles className="w-3 h-3 text-primary" />
                        <span>Resumen hoy</span>
                      </button>
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSendMessage("Dame un mensaje profesional para recordar un pago por WhatsApp")}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                      >
                        <MessageCircle className="w-3 h-3 text-primary" />
                        <span>Cobro WA</span>
                      </button>
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSendMessage("Dame un resumen de los viajes próximos")}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                      >
                        <Calendar className="w-3 h-3 text-primary" />
                        <span>Salidas</span>
                      </button>
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSendMessage("Dame el checklist completo antes de la salida del micro")}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                      >
                        <ListChecks className="w-3 h-3 text-primary" />
                        <span>Checklist</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSendMessage("Cotizar para 2 personas")}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                      >
                        <Sparkles className="w-3 h-3 text-primary" />
                        <span>Cotizar cliente</span>
                      </button>
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSendMessage("¿Cuáles son las próximas salidas disponibles?")}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                      >
                        <Calendar className="w-3 h-3 text-primary" />
                        <span>Salidas</span>
                      </button>
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSendMessage("Respuestas rápidas para objeciones de clientes")}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                      >
                        <MessageCircle className="w-3 h-3 text-primary" />
                        <span>Objeciones</span>
                      </button>
                      <button
                        type="button"
                        disabled={isThinking}
                        onClick={() => handleSendMessage("¿Qué reservas están pendientes de seña?")}
                        className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                      >
                        <ListChecks className="w-3 h-3 text-primary" />
                        <span>Señas</span>
                      </button>
                    </>
                  )}
                </div>
              ) : (
                <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => {
                      setActiveMood("map_check");
                      setMapModalOpen(true);
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-sky-500/40 bg-sky-500/10 hover:bg-sky-600 hover:text-white text-[10px] font-semibold text-sky-700 dark:text-sky-300 transition-colors"
                  >
                    <MapIcon className="w-3 h-3" />
                    <span>Mapa</span>
                  </button>
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => setDrawerTab("passport")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-primary/40 bg-primary/10 hover:bg-primary hover:text-primary-foreground text-[10px] font-semibold text-primary transition-colors"
                  >
                    <Shirt className="w-3 h-3" />
                    <span>Trajes</span>
                  </button>
                  <button
                    type="button"
                    disabled={isThinking || (liveChatSession?.status === "waiting" || liveChatSession?.status === "active")}
                    onClick={() => handleSendMessage("Quiero hablar con un asesor")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-600 hover:text-white text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 transition-colors disabled:opacity-50"
                  >
                    <Headphones className="w-3 h-3" />
                    <span>Asesor</span>
                  </button>
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => handleSendMessage("quiz viajero")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                  >
                    <Compass className="w-3 h-3 text-primary" />
                    <span>Quiz</span>
                  </button>
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => handleSendMessage("somos 2 para nuestro próximo viaje")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                  >
                    <Calendar className="w-3 h-3 text-primary" />
                    <span>Cotizar</span>
                  </button>
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => handleSendMessage("bailá")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                  >
                    <Sparkles className="w-3 h-3 text-primary" />
                    <span>Bailar</span>
                  </button>
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => handleSendMessage("Armame la valija para mi próximo viaje")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                  >
                    <ListChecks className="w-3 h-3 text-primary" />
                    <span>Valija</span>
                  </button>
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => handleSendMessage("contame un chiste")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                  >
                    <Heart className="w-3 h-3 text-primary" />
                    <span>Chiste</span>
                  </button>
                  <button
                    type="button"
                    disabled={isThinking}
                    onClick={() => handleSendMessage("dame un dato viajero")}
                    className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-border/80 bg-background hover:border-primary/50 hover:text-primary text-[10px] font-semibold text-muted-foreground transition-colors"
                  >
                    <Sparkles className="w-3 h-3 text-primary" />
                    <span>Dato</span>
                  </button>
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder={
                    isListening
                      ? "Escuchando tu voz..."
                      : !isStaffPanel && liveChatSession && liveChatSession.status !== "closed"
                        ? "Escribile al asesor de YO TE LLEVO..."
                        : panelIdentity.inputPlaceholder
                  }
                  disabled={isThinking}
                  className="flex-1 h-9 px-3 rounded-xl border border-input bg-background text-xs sm:text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                />
                {voiceSupported && (
                  <Button
                    type="button"
                    size="icon"
                    variant={isListening ? "destructive" : "outline"}
                    onClick={handleToggleVoice}
                    disabled={isThinking}
                    aria-label={isListening ? "Detener dictado de voz" : "Hablar con Vali por voz"}
                    title={isListening ? "Detener micrófono" : "Hablar por voz"}
                    className="h-9 w-9 rounded-xl shrink-0"
                  >
                    {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  </Button>
                )}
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
              </>
            )}
          </div>
        </div>
      )}

      {/* Super-easy 1-tap recall button when Vali hides (PC & mobile) */}
      {isHiding && !isOpen && (
        <button
          type="button"
          data-vali-recall="true"
          onClick={() => recallFromHiding(true)}
          aria-label="Llamar a Vali"
          className={cn(
            "fixed left-3 z-[60] no-print inline-flex items-center gap-2 rounded-full bg-primary text-primary-foreground px-4 py-2.5 text-xs font-bold shadow-xl border border-primary-foreground/20 hover:brightness-110 active:scale-95 transition-all min-h-[44px] ytl-pop-in",
            isStaffPanel ? "bottom-5" : "bottom-[76px] md:bottom-5"
          )}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>Llamar a Vali</span>
        </button>
      )}

      {/* FREE-STANDING LIVING VALI CHARACTER STAGE (60fps Rolling + Cursor-Following + 2.5D Yeti Rig + Mobile Smart Pocket Dock) */}
      <div className="pointer-events-none fixed inset-0 z-[45] overflow-hidden no-print">
        <div
          ref={actorRef}
          data-vali-actor="true"
          data-vali-motion={motionMode}
          data-vali-outfit={currentOutfit}
          data-vali-docked={isMobileDocked ? "true" : "false"}
          data-vali-hiding={isHiding ? "true" : "false"}
          data-vali-hide-side={isHiding ? hideSide : undefined}
          data-vali-hide-phase={hidePhase}
          style={{
            transform: `translate3d(${Math.round(kinematicRef.current.x - 44)}px, ${Math.round(kinematicRef.current.y - 46)}px, 0)`,
            willChange: "transform",
          }}
          className={cn(
            "pointer-events-none absolute top-0 left-0 flex flex-col items-center",
            isHiding && hidePhase === "hidden" && !isOpen && "opacity-0 pointer-events-none"
          )}
        >
          {/* Floating Speech Bubble anchored absolutely so Vali NEVER shifts position when speaking */}
          {!isOpen && !isMobileDocked && !isHiding && speechText && (
            <div
              role="status"
              data-vali-bubble-v={bubblePlacement.vertical}
              data-vali-bubble-h={bubblePlacement.horizontal}
              className={cn(
                "pointer-events-auto absolute z-10 w-max max-w-[220px] rounded-2xl border border-border/80 bg-card/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-foreground shadow-xl ytl-pop-in",
                bubblePlacement.vertical === "top"
                  ? "bottom-full mb-2 rounded-bl-sm"
                  : "top-full mt-2 rounded-tl-sm",
                bubblePlacement.horizontal === "left"
                  ? "left-0"
                  : bubblePlacement.horizontal === "right"
                    ? "right-0"
                    : "left-1/2 -translate-x-1/2"
              )}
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

          {/* Free-standing Interactive Vali Character (real behind-card portal replaces old clip-path hacks) */}
          <div
            className={cn(
              "pointer-events-auto group relative flex flex-col items-center transition-all duration-300 ease-out",
              isMobileDocked && "-translate-x-9 scale-75 opacity-80",
              isHiding && hidePhase === "entering" && "scale-90 opacity-90",
              isHiding && hidePhase === "hidden" && "pointer-events-none"
            )}
          >
            <button
              type="button"
              onClick={handleActorClick}
              aria-expanded={isOpen}
              aria-label={panelIdentity.ariaLabel}
              title={
                isHiding
                  ? "Tocá para llamar a Vali"
                  : heistActive
                    ? "¡Atrapaste a Vali! Tocá para recuperar las letras"
                    : "Clic para chatear · Doble clic para hacerle cosquillas a Vali"
              }
              className="relative flex items-center justify-center rounded-full p-1 transition-transform duration-200 hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary min-w-[44px] min-h-[44px]"
            >
              <ValiMascotSvg
                size={isStaffPanel ? 72 : 80}
                mood={currentMood}
                outfit={currentOutfit}
                lookX={rigVisual.lookX}
                lookY={rigVisual.lookY}
                wheelAngle={rigVisual.wheelAngle}
                leanDeg={rigVisual.leanDeg}
                squashX={rigVisual.squashX}
                squashY={rigVisual.squashY}
                speedRatio={rigVisual.speedRatio}
                hop={isHopping}
                animateFloat={!rigVisual.isMoving}
                className="drop-shadow-[0_10px_14px_rgba(15,23,42,0.28)] max-md:w-[64px] max-md:h-[64px]"
              />
            </button>

            {/* Sleek tiny floating tag beneath Vali's wheels (hidden when chat drawer is open, hiding, or mobile-docked) */}
            {!isOpen && !isMobileDocked && !isHiding && (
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

      {/* REAL BEHIND-THE-CARD PORTAL: pixel-locked to the hiding target at z-index 1 (target sits at z-index 2) */}
      {isHiding &&
        hidePhase === "hidden" &&
        !isOpen &&
        hidePortalState &&
        typeof document !== "undefined" &&
        document.contains(hidePortalState.host) &&
        createPortal(
          <>
            <div
              data-vali-hide-portal="true"
              data-vali-hide-style={hidePortalState.style}
              style={{
                position: "absolute",
                left: `${Math.round(hidePortalState.left)}px`,
                top: `${Math.round(hidePortalState.top)}px`,
                zIndex: 1,
                pointerEvents: "none",
              }}
            >
              {hidePortalState.style === "peek" ? (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    recallFromHiding(false);
                  }}
                  aria-label="Encontraste a Vali escondida"
                  title="¡Me encontraste! Tocá para sacarme de acá"
                  className={cn(
                    "pointer-events-auto cursor-pointer focus:outline-none select-none",
                    hidePortalState.side === "right" && "ytl-vali-peek-right",
                    hidePortalState.side === "left" && "ytl-vali-peek-left",
                    hidePortalState.side === "top" && "ytl-vali-peek-top"
                  )}
                >
                  <ValiMascotSvg
                    size={isStaffPanel ? 68 : 76}
                    mood="hiding"
                    outfit={currentOutfit}
                    lookX={hidePortalState.side === "left" ? -0.45 : hidePortalState.side === "right" ? 0.45 : 0}
                    lookY={hidePortalState.side === "top" ? -0.25 : 0}
                    animateFloat={false}
                    className="drop-shadow-[0_6px_10px_rgba(15,23,42,0.28)]"
                  />
                </button>
              ) : (
                <div className="ytl-vali-hidden-full" aria-hidden="true">
                  <ValiMascotSvg size={68} mood="hiding" outfit={currentOutfit} animateFloat={false} />
                </div>
              )}
            </div>

            {hidePortalState.style === "full" && hideBubbleText && (
              <button
                type="button"
                data-vali-hide-bubble="true"
                onClick={(e) => {
                  e.stopPropagation();
                  recallFromHiding(false);
                }}
                style={{
                  position: "absolute",
                  left: `${Math.round(
                    hidePortalState.side === "right"
                      ? hidePortalState.target.offsetLeft + Math.max(24, hidePortalState.target.offsetWidth - 190)
                      : hidePortalState.target.offsetLeft + 16
                  )}px`,
                  top: `${Math.max(4, Math.round(hidePortalState.target.offsetTop - 38))}px`,
                  zIndex: 4,
                }}
                className="pointer-events-auto max-w-[230px] rounded-2xl border border-border/90 bg-card/95 backdrop-blur-md px-3.5 py-2 text-xs font-medium text-foreground shadow-xl hover:scale-105 hover:border-primary/60 transition-all text-left ytl-pop-in"
                title="Tocá para descubrir a Vali"
              >
                <p className="leading-snug">{hideBubbleText}</p>
              </button>
            )}
          </>,
          hidePortalState.host
        )}

      {!isStaffPanel && (
        <ValiInteractiveMapModal
          open={mapModalOpen}
          onClose={() => setMapModalOpen(false)}
          tours={tours}
          availabilityMap={tripAvailabilityMap}
          outfit={currentOutfit}
        />
      )}
    </>
  );
}
