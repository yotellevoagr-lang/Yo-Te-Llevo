"use client";

import { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { auth } from "@/lib/firebase";
import { getDocumentById, saveDocument } from "@/lib/firestore-services";
import {
  applySocialRaffleFilters,
  buildSocialWinnerAnnouncementText,
  DEFAULT_SOCIAL_FILTER_CONFIG,
  normalizeHandle,
  parseSocialComments,
  parseSocialPostUrl,
  runSocialRaffleDraw,
  SAMPLE_INSTAGRAM_COMMENTS_TEXT,
  SOCIAL_PLATFORM_META,
  type SavedSocialPost,
  type SocialComment,
  type SocialDrawResult,
  type SocialPlatform,
  type SocialRaffleFilterConfig,
  type SocialRafflesSettingsDoc,
} from "@/lib/social-raffle-utils";
import type {
  ClientSafeSocialAccount,
  LiveSocialPost,
  SocialOAuthProvider,
} from "@/lib/social-oauth";
import { downloadSocialRaffleCertificatePng } from "@/lib/social-raffle-certificate";
import { raffleSoundEngine } from "@/lib/raffle-audio-certificate";
import type { TombolaNameParticipant } from "@/lib/raffle-utils";
import { ExportMenuButton } from "@/components/admin/export-menu-button";
import {
  downloadPrettyCsv,
  downloadPrettyExcel,
  type ExportSheetConfig,
} from "@/lib/pretty-export";
import { getDisplayUrl, cn } from "@/lib/utils";
import {
  Instagram,
  Facebook,
  Youtube,
  Video,
  Plus,
  ExternalLink,
  Eye,
  Trash2,
  ClipboardPaste,
  Upload,
  Filter,
  Play,
  Trophy,
  Download,
  Copy,
  Check,
  MessageSquare,
  Heart,
  Sparkles,
  Loader2,
  Volume2,
  VolumeX,
  Maximize2,
  Minimize2,
  Search,
  UserPlus,
  Link2,
  Unlink,
  RefreshCw,
  History,
  RotateCcw,
  Dices,
  X,
  Save,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Images,
  Film,
} from "lucide-react";

interface SocialRaffleStudioProps {
  siteLogoUrl?: string | null;
  onSendToTombola?: (participants: TombolaNameParticipant[], title: string) => void;
}

type CountdownSec = 3 | 5 | 10;
type CommentsViewFilter = "eligible" | "excluded" | "all";

interface AuthStatusResponse {
  redirectUri: string;
  envStatus: Record<SocialOAuthProvider, { configured: boolean; missingVars: string[] }>;
  connectedProviders: SocialOAuthProvider[];
  accounts: Record<SocialPlatform, ClientSafeSocialAccount[]>;
}

const EMPTY_AUTH_STATUS: AuthStatusResponse = {
  redirectUri: "",
  envStatus: {
    meta: { configured: false, missingVars: ["META_APP_ID", "META_APP_SECRET"] },
    youtube: { configured: false, missingVars: ["YOUTUBE_CLIENT_ID", "YOUTUBE_CLIENT_SECRET"] },
    tiktok: { configured: false, missingVars: ["TIKTOK_CLIENT_ID", "TIKTOK_CLIENT_SECRET"] },
  },
  connectedProviders: [],
  accounts: {
    instagram: [],
    facebook: [],
    youtube: [],
    tiktok: [],
  },
};

const EMPTY_SETTINGS_DOC: SocialRafflesSettingsDoc = {
  linkedInstagramHandle: "",
  linkedFacebookPage: "",
  linkedTiktokHandle: "",
  posts: [],
  history: [],
};

const MAX_STORED_COMMENTS_CHARS_PER_POST = 28_000;

const NETWORK_CONFIG: Record<
  SocialPlatform,
  {
    label: string;
    provider: SocialOAuthProvider;
    accentClass: string;
    activeBorderClass: string;
    connectHint: string;
    supportsLiveComments: boolean;
  }
> = {
  instagram: {
    label: "Instagram",
    provider: "meta",
    accentClass: "text-pink-600 dark:text-pink-400",
    activeBorderClass: "border-pink-500/70 bg-pink-500/10 text-foreground",
    connectHint:
      "Conectá tu cuenta profesional (Empresa o Creador) vinculada a tu Página de Facebook mediante Meta para listar tus posts/reels y traer comentarios reales.",
    supportsLiveComments: true,
  },
  facebook: {
    label: "Facebook",
    provider: "meta",
    accentClass: "text-blue-600 dark:text-blue-400",
    activeBorderClass: "border-blue-500/70 bg-blue-500/10 text-foreground",
    connectHint:
      "Al conectar con Meta se vinculan automáticamente tus Páginas de Facebook y cuentas de Instagram asociadas, separadas en sus propias pestañas.",
    supportsLiveComments: true,
  },
  youtube: {
    label: "YouTube",
    provider: "youtube",
    accentClass: "text-red-600 dark:text-red-400",
    activeBorderClass: "border-red-500/70 bg-red-500/10 text-foreground",
    connectHint:
      "Conectá tu canal de YouTube para elegir cualquier video subido y cargar automáticamente todos los comentarios de los participantes.",
    supportsLiveComments: true,
  },
  tiktok: {
    label: "TikTok",
    provider: "tiktok",
    accentClass: "text-cyan-600 dark:text-cyan-400",
    activeBorderClass: "border-cyan-500/70 bg-cyan-500/10 text-foreground",
    connectHint:
      "Conectá tu perfil de TikTok para ver tus videos publicados aquí mismo y sortear usando pegado rápido o CSV de comentarios.",
    supportsLiveComments: false,
  },
};

const NETWORK_ORDER: SocialPlatform[] = ["instagram", "facebook", "youtube", "tiktok"];

function NetworkIcon({
  platform,
  className = "w-4 h-4",
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  if (platform === "instagram") return <Instagram className={className} />;
  if (platform === "facebook") return <Facebook className={className} />;
  if (platform === "youtube") return <Youtube className={className} />;
  return <Video className={className} />;
}

function formatDateTimeEs(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-AR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatShortDateEs(iso: string): string {
  try {
    return new Intl.DateTimeFormat("es-AR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

function formatCompactNumber(n?: number): string {
  if (typeof n !== "number" || !Number.isFinite(n)) return "0";
  return new Intl.NumberFormat("es-AR", { notation: "compact" }).format(n);
}

export function SocialRaffleStudio({
  siteLogoUrl,
  onSendToTombola,
}: SocialRaffleStudioProps) {
  const { toast } = useToast();
  const stageRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const timersRef = useRef<number[]>([]);
  const popupRef = useRef<Window | null>(null);
  const popupPollRef = useRef<number | null>(null);

  // Active Social Network Tab
  const [activePlatform, setActivePlatform] = useState<SocialPlatform>("instagram");

  // OAuth Session & Connected Accounts State
  const [authStatus, setAuthStatus] = useState<AuthStatusResponse>(EMPTY_AUTH_STATUS);
  const [authLoading, setAuthLoading] = useState(true);
  const [connectingProvider, setConnectingProvider] = useState<SocialOAuthProvider | null>(null);
  const [disconnectingProvider, setDisconnectingProvider] =
    useState<SocialOAuthProvider | null>(null);
  const [selectedAccountIds, setSelectedAccountIds] = useState<
    Partial<Record<SocialPlatform, string>>
  >({});

  // Live Publications & Live Comments State
  const [livePostsByKey, setLivePostsByKey] = useState<Record<string, LiveSocialPost[]>>({});
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [selectedLivePost, setSelectedLivePost] = useState<LiveSocialPost | null>(null);
  const [liveComments, setLiveComments] = useState<SocialComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentsError, setCommentsError] = useState<string | null>(null);
  const [showManualPanel, setShowManualPanel] = useState(false);
  const [showSetupGuide, setShowSetupGuide] = useState(false);
  const [copiedCallback, setCopiedCallback] = useState(false);

  // Persisted Firestore workspace state (manual saved posts & draw history)
  const [settingsDoc, setSettingsDoc] = useState<SocialRafflesSettingsDoc>(EMPTY_SETTINGS_DOC);
  const [loadingDoc, setLoadingDoc] = useState(true);
  const [savingPost, setSavingPost] = useState(false);

  // Active manual selection & comments
  const [selectedManualPostId, setSelectedManualPostId] = useState<string | null>(null);
  const [rawCommentsText, setRawCommentsText] = useState<string>("");
  const [bonusComments, setBonusComments] = useState<SocialComment[]>([]);
  const [removedCommentIds, setRemovedCommentIds] = useState<Set<string>>(new Set());
  const [prizeTitle, setPrizeTitle] = useState<string>("");

  // Filters
  const [filterConfig, setFilterConfig] = useState<SocialRaffleFilterConfig>(
    DEFAULT_SOCIAL_FILTER_CONFIG
  );
  const [excludedInput, setExcludedInput] = useState<string>("");
  const [commentsSearch, setCommentsSearch] = useState<string>("");
  const [commentsView, setCommentsView] = useState<CommentsViewFilter>("eligible");

  // Live draw stage state
  const [countdownSec, setCountdownSec] = useState<CountdownSec>(5);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [isDrawing, setIsDrawing] = useState(false);
  const [remainingCountdown, setRemainingCountdown] = useState<number>(0);
  const [tickerHandle, setTickerHandle] = useState<string>("");
  const [activeDrawResult, setActiveDrawResult] = useState<SocialDrawResult | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [downloadingCert, setDownloadingCert] = useState<string | null>(null);

  // Modals
  const [addPostOpen, setAddPostOpen] = useState(false);
  const [newPostUrl, setNewPostUrl] = useState("");
  const [newPostTitle, setNewPostTitle] = useState("");
  const [newPostPrize, setNewPostPrize] = useState("");
  const [newPostCaption, setNewPostCaption] = useState("");
  const [newPostThumb, setNewPostThumb] = useState("");
  const [newPostPreviewMeta, setNewPostPreviewMeta] = useState<{
    platform: SocialPlatform;
    canonicalUrl: string;
    embedUrl: string | null;
    postId: string;
    postKind: "post" | "reel" | "video" | "short";
    authorName?: string;
  } | null>(null);
  const [fetchingPreview, setFetchingPreview] = useState(false);

  const [previewPost, setPreviewPost] = useState<SavedSocialPost | null>(null);
  const [bonusDialogOpen, setBonusDialogOpen] = useState(false);
  const [bonusHandleInput, setBonusHandleInput] = useState("");
  const [bonusNoteInput, setBonusNoteInput] = useState("Compartió en historias");
  const [bonusEntriesCount, setBonusEntriesCount] = useState<number>(1);

  const getSocialAdminHeaders = useCallback(async (extra?: Record<string, string>) => {
    const headers: Record<string, string> = { ...(extra || {}) };
    try {
      const idToken = await auth.currentUser?.getIdToken();
      if (idToken) headers.Authorization = `Bearer ${idToken}`;
    } catch {
      // Fall through without auth header
    }
    return headers;
  }, []);

  // Fetch OAuth connection status
  const fetchAuthStatus = useCallback(async () => {
    try {
      const headers = await getSocialAdminHeaders();
      const res = await fetch("/api/social-auth/status", {
        credentials: "include",
        cache: "no-store",
        headers,
      });
      if (!res.ok) return;
      const data = (await res.json()) as AuthStatusResponse;
      setAuthStatus(data);

      // Select first available account per platform if none selected yet
      setSelectedAccountIds((prev) => {
        const next = { ...prev };
        for (const p of NETWORK_ORDER) {
          const list = data.accounts[p] || [];
          if (list.length > 0 && (!next[p] || !list.some((a) => a.id === next[p]))) {
            next[p] = list[0].id;
          } else if (list.length === 0) {
            delete next[p];
          }
        }
        return next;
      });
    } catch (err) {
      console.error("Failed checking social auth status:", err);
    } finally {
      setAuthLoading(false);
    }
  }, []);

  // Load Firestore doc + OAuth status on mount
  useEffect(() => {
    let active = true;
    fetchAuthStatus();

    async function loadDoc() {
      setLoadingDoc(true);
      try {
        const doc = await getDocumentById<SocialRafflesSettingsDoc>(
          "settings",
          "social_raffles"
        );
        if (!active) return;
        if (doc) {
          const normalized: SocialRafflesSettingsDoc = {
            linkedInstagramHandle: doc.linkedInstagramHandle || "",
            linkedFacebookPage: doc.linkedFacebookPage || "",
            linkedTiktokHandle: doc.linkedTiktokHandle || "",
            posts: Array.isArray(doc.posts) ? doc.posts : [],
            history: Array.isArray(doc.history) ? doc.history : [],
          };
          setSettingsDoc(normalized);
          if (normalized.linkedInstagramHandle) {
            setFilterConfig((prev) => ({
              ...prev,
              brandHandle: normalized.linkedInstagramHandle || "",
            }));
          }
        }
      } catch (err) {
        console.error("Error loading social raffles doc:", err);
      } finally {
        if (active) setLoadingDoc(false);
      }
    }
    loadDoc();

    return () => {
      active = false;
    };
  }, [fetchAuthStatus]);

  // OAuth popup postMessage listener (strict origin + source validation)
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (popupRef.current && event.source !== popupRef.current) return;

      const data = event.data as {
        type?: string;
        provider?: SocialOAuthProvider;
        error?: string;
      } | null;

      if (!data || typeof data !== "object") return;

      if (data.type === "OAUTH_AUTH_SUCCESS") {
        if (popupPollRef.current) {
          window.clearInterval(popupPollRef.current);
          popupPollRef.current = null;
        }
        popupRef.current = null;
        setConnectingProvider(null);
        setLivePostsByKey({});
        fetchAuthStatus();
        toast({
          title: "Cuenta vinculada correctamente",
          description:
            data.provider === "meta"
              ? "Se conectaron tus cuentas de Instagram y Facebook. Cargando publicaciones..."
              : "Ya podés seleccionar tus publicaciones y ver los comentarios.",
        });
      } else if (data.type === "OAUTH_AUTH_ERROR") {
        if (popupPollRef.current) {
          window.clearInterval(popupPollRef.current);
          popupPollRef.current = null;
        }
        popupRef.current = null;
        setConnectingProvider(null);
        toast({
          title: "No se pudo conectar la cuenta",
          description: data.error || "Revisá los permisos e intentá nuevamente.",
          variant: "destructive",
        });
      }
    };

    window.addEventListener("message", handleMessage);
    return () => {
      window.removeEventListener("message", handleMessage);
      if (popupPollRef.current) {
        window.clearInterval(popupPollRef.current);
      }
    };
  }, [fetchAuthStatus, toast]);

  // Fullscreen & timers cleanup
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      timersRef.current.forEach((t) => window.clearTimeout(t));
    };
  }, []);

  // Derived active network accounts & selected account
  const platformAccounts = authStatus.accounts[activePlatform] || [];
  const activeAccountId = selectedAccountIds[activePlatform] || platformAccounts[0]?.id || "";
  const activeAccount =
    platformAccounts.find((a) => a.id === activeAccountId) || platformAccounts[0] || null;
  const activeProvider = NETWORK_CONFIG[activePlatform].provider;
  const isProviderConnected = authStatus.connectedProviders.includes(activeProvider);
  const activeEnvStatus = authStatus.envStatus[activeProvider];

  // Auto-update brandHandle filter when an Instagram/YouTube/TikTok account is active
  useEffect(() => {
    if (activeAccount?.username) {
      setFilterConfig((prev) => ({
        ...prev,
        brandHandle: normalizeHandle(activeAccount.username),
      }));
    }
  }, [activeAccount?.username]);

  const activePostsCacheKey = activeAccount ? `${activePlatform}:${activeAccount.id}` : "";
  const currentLivePosts = activePostsCacheKey
    ? livePostsByKey[activePostsCacheKey] || []
    : [];

  // Load live posts for active account
  const loadPostsForAccount = useCallback(
    async (platform: SocialPlatform, accountId: string, force = false) => {
      const key = `${platform}:${accountId}`;
      if (!force && livePostsByKey[key]) return;

      setLoadingPosts(true);
      setPostsError(null);
      try {
        const headers = await getSocialAdminHeaders();
        const res = await fetch(
          `/api/social-auth/posts?platform=${encodeURIComponent(platform)}&accountId=${encodeURIComponent(accountId)}`,
          { credentials: "include", cache: "no-store", headers }
        );
        const data = (await res.json()) as { posts?: LiveSocialPost[]; error?: string };
        if (!res.ok) {
          throw new Error(data.error || "No se pudieron obtener las publicaciones.");
        }
        setLivePostsByKey((prev) => ({ ...prev, [key]: data.posts || [] }));
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Error al cargar publicaciones.";
        setPostsError(msg);
      } finally {
        setLoadingPosts(false);
      }
    },
    [getSocialAdminHeaders, livePostsByKey]
  );

  // Trigger live posts load whenever activePlatform + activeAccount changes
  useEffect(() => {
    if (activeAccount) {
      loadPostsForAccount(activePlatform, activeAccount.id);
    } else {
      setPostsError(null);
    }
  }, [activePlatform, activeAccount?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Fetch live comments for a selected publication
  const fetchCommentsForLivePost = useCallback(
    async (post: LiveSocialPost) => {
      if (!NETWORK_CONFIG[post.platform].supportsLiveComments) {
        setLiveComments([]);
        setCommentsError(
          "TikTok no permite leer comentarios automáticamente desde su API pública. Usá el cuadro de pegado rápido o CSV debajo para esta publicación."
        );
        setShowManualPanel(true);
        return;
      }

      setLoadingComments(true);
      setCommentsError(null);
      try {
        const headers = await getSocialAdminHeaders();
        const res = await fetch(
          `/api/social-auth/comments?platform=${encodeURIComponent(post.platform)}&accountId=${encodeURIComponent(post.accountId)}&postId=${encodeURIComponent(post.id)}`,
          { credentials: "include", cache: "no-store", headers }
        );
        const data = (await res.json()) as { comments?: SocialComment[]; error?: string };
        if (!res.ok) {
          throw new Error(data.error || "No se pudieron cargar los comentarios.");
        }
        const fetched = data.comments || [];
        setLiveComments(fetched);
        toast({
          title: `${fetched.length} comentarios cargados`,
          description: `Listos para filtrar y sortear desde "${post.title}".`,
        });
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Error al cargar comentarios.";
        setCommentsError(msg);
        setLiveComments([]);
        toast({
          title: "No se pudieron obtener los comentarios",
          description: msg,
          variant: "destructive",
        });
      } finally {
        setLoadingComments(false);
      }
    },
    [getSocialAdminHeaders, toast]
  );

  // Select a live publication from the connected account's feed
  const handleSelectLivePost = (post: LiveSocialPost) => {
    setSelectedLivePost(post);
    setSelectedManualPostId(null);
    setRawCommentsText("");
    setBonusComments([]);
    setRemovedCommentIds(new Set());
    setActiveDrawResult(null);
    setPrizeTitle(post.title || `Sorteo en ${NETWORK_CONFIG[post.platform].label}`);
    fetchCommentsForLivePost(post);
  };

  // Start OAuth Popup Flow
  const handleConnectProvider = async (provider: SocialOAuthProvider) => {
    setConnectingProvider(provider);
    try {
      const headers = await getSocialAdminHeaders();
      const res = await fetch(`/api/social-auth/url?provider=${encodeURIComponent(provider)}`, {
        credentials: "include",
        cache: "no-store",
        headers,
      });
      const data = (await res.json()) as {
        url?: string;
        error?: string;
        missingVars?: string[];
      };

      if (!res.ok || !data.url) {
        setConnectingProvider(null);
        setShowSetupGuide(true);
        toast({
          title: "Falta configurar credenciales OAuth",
          description:
            data.error ||
            "Configurá las claves de la red social en Secrets para activar la conexión automática.",
          variant: "destructive",
        });
        return;
      }

      const popup = window.open(
        data.url,
        "social_oauth_popup",
        "width=640,height=740,menubar=no,toolbar=no,location=yes,status=no"
      );

      if (!popup) {
        setConnectingProvider(null);
        toast({
          title: "Ventana emergente bloqueada",
          description:
            "Permití los popups en tu navegador para conectar tu cuenta de redes sociales.",
          variant: "destructive",
        });
        return;
      }

      popupRef.current = popup;
      if (popupPollRef.current) window.clearInterval(popupPollRef.current);
      popupPollRef.current = window.setInterval(() => {
        if (popup.closed) {
          if (popupPollRef.current) {
            window.clearInterval(popupPollRef.current);
            popupPollRef.current = null;
          }
          popupRef.current = null;
          setConnectingProvider(null);
          // Refresh status in case popup closed right after setting cookie
          fetchAuthStatus();
        }
      }, 450);
    } catch (err) {
      setConnectingProvider(null);
      toast({
        title: "Error iniciando conexión",
        description: err instanceof Error ? err.message : "Intentá nuevamente.",
        variant: "destructive",
      });
    }
  };

  // Disconnect provider (POST with Origin validation)
  const handleDisconnectProvider = async (provider: SocialOAuthProvider) => {
    setDisconnectingProvider(provider);
    try {
      const headers = await getSocialAdminHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/social-auth/logout", {
        method: "POST",
        credentials: "include",
        headers,
        body: JSON.stringify({ provider }),
      });
      if (!res.ok) throw new Error("No se pudo desconectar la cuenta.");

      if (
        selectedLivePost &&
        NETWORK_CONFIG[selectedLivePost.platform].provider === provider
      ) {
        setSelectedLivePost(null);
        setLiveComments([]);
      }

      setLivePostsByKey((prev) => {
        const next = { ...prev };
        for (const k of Object.keys(next)) {
          const plat = k.split(":")[0] as SocialPlatform;
          if (NETWORK_CONFIG[plat]?.provider === provider) {
            delete next[k];
          }
        }
        return next;
      });

      await fetchAuthStatus();
      toast({ title: "Cuenta desconectada" });
    } catch {
      toast({ title: "No se pudo desconectar", variant: "destructive" });
    } finally {
      setDisconnectingProvider(null);
    }
  };

  // Persist Firestore doc (manual posts + draw history)
  const persistSettingsDoc = useCallback(async (next: SocialRafflesSettingsDoc) => {
    const compact: SocialRafflesSettingsDoc = {
      ...next,
      posts: next.posts.slice(0, 30).map((p) => ({
        ...p,
        rawCommentsText: p.rawCommentsText
          ? p.rawCommentsText.slice(0, MAX_STORED_COMMENTS_CHARS_PER_POST)
          : "",
      })),
      history: next.history.slice(0, 40),
      updatedAt: new Date().toISOString(),
    };
    setSettingsDoc(compact);
    await saveDocument("settings", compact, "social_raffles");
  }, []);

  // Manual posts filtered by active network
  const manualPostsForPlatform = useMemo(
    () => settingsDoc.posts.filter((p) => p.platform === activePlatform),
    [settingsDoc.posts, activePlatform]
  );

  const selectedManualPost = useMemo(
    () => settingsDoc.posts.find((p) => p.id === selectedManualPostId) || null,
    [settingsDoc.posts, selectedManualPostId]
  );

  const handleSelectManualPost = (post: SavedSocialPost) => {
    setSelectedLivePost(null);
    setLiveComments([]);
    setCommentsError(null);
    setSelectedManualPostId(post.id);
    setRawCommentsText(post.rawCommentsText || "");
    setPrizeTitle(post.prizeTitle || post.title || "");
    setBonusComments([]);
    setRemovedCommentIds(new Set());
    setActiveDrawResult(null);
    setShowManualPanel(true);
  };

  // Switch network tab
  const handleSwitchPlatform = (platform: SocialPlatform) => {
    setActivePlatform(platform);
    setPostsError(null);
    setCommentsError(null);
    if (selectedLivePost && selectedLivePost.platform !== platform) {
      setSelectedLivePost(null);
      setLiveComments([]);
    }
    if (selectedManualPost && selectedManualPost.platform !== platform) {
      setSelectedManualPostId(null);
    }
  };

  // Combine Live API comments + any manually pasted comments + bonus entries
  const allCombinedComments = useMemo(() => {
    const fromPaste = rawCommentsText.trim() ? parseSocialComments(rawCommentsText) : [];
    const merged = [...liveComments, ...fromPaste, ...bonusComments];
    if (removedCommentIds.size === 0) return merged;
    return merged.filter((c) => !removedCommentIds.has(c.id));
  }, [liveComments, rawCommentsText, bonusComments, removedCommentIds]);

  const effectiveFilterConfig = useMemo<SocialRaffleFilterConfig>(() => {
    const excludedUsernames = excludedInput
      .split(/[\n,;]+/)
      .map(normalizeHandle)
      .filter(Boolean);
    return {
      ...filterConfig,
      excludedUsernames,
    };
  }, [filterConfig, excludedInput]);

  const filterResult = useMemo(
    () => applySocialRaffleFilters(allCombinedComments, effectiveFilterConfig),
    [allCombinedComments, effectiveFilterConfig]
  );

  const displayedCommentRows = useMemo(() => {
    const q = commentsSearch.trim().toLowerCase();
    const eligibleRows = filterResult.eligible.map((comment) => ({
      comment,
      status: "eligible" as const,
      reason: "Cumple las reglas",
    }));
    const excludedRows = filterResult.excluded.map((ex) => ({
      comment: ex.comment,
      status: "excluded" as const,
      reason: ex.reason,
    }));

    const base =
      commentsView === "eligible"
        ? eligibleRows
        : commentsView === "excluded"
          ? excludedRows
          : [...eligibleRows, ...excludedRows].sort(
              (a, b) => a.comment.rawIndex - b.comment.rawIndex
            );

    if (!q) return base;
    return base.filter((row) =>
      `${row.comment.displayHandle} ${row.comment.text} ${row.reason}`
        .toLowerCase()
        .includes(q)
    );
  }, [filterResult, commentsView, commentsSearch]);

  // Manual URL post preview & save
  const handleFetchPostPreview = async () => {
    const trimmed = newPostUrl.trim();
    if (!trimmed) {
      toast({ title: "Pegá el enlace de la publicación", variant: "destructive" });
      return;
    }

    const clientParsed = parseSocialPostUrl(trimmed);
    if (!clientParsed) {
      toast({
        title: "Enlace no reconocido",
        description:
          "Usá la URL directa de una publicación, reel o video de Instagram, Facebook, TikTok o YouTube.",
        variant: "destructive",
      });
      return;
    }

    setFetchingPreview(true);
    try {
      const headers = await getSocialAdminHeaders({ "Content-Type": "application/json" });
      const res = await fetch("/api/social-preview", {
        method: "POST",
        headers,
        body: JSON.stringify({ url: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo analizar el enlace.");

      setNewPostPreviewMeta({
        platform: data.platform,
        canonicalUrl: data.canonicalUrl,
        embedUrl: data.embedUrl,
        postId: data.postId,
        postKind: data.postKind,
        authorName: data.authorName || "",
      });
      if (!newPostTitle.trim() && data.title) setNewPostTitle(data.title);
      if (!newPostCaption.trim() && data.caption) setNewPostCaption(data.caption);
      if (data.thumbnailUrl) setNewPostThumb(data.thumbnailUrl);

      toast({ title: "Publicación detectada" });
    } catch {
      setNewPostPreviewMeta({
        platform: clientParsed.platform,
        canonicalUrl: clientParsed.canonicalUrl,
        embedUrl: clientParsed.embedUrl,
        postId: clientParsed.postId,
        postKind: clientParsed.postKind,
      });
      if (!newPostTitle.trim()) {
        setNewPostTitle(
          `Publicación de ${SOCIAL_PLATFORM_META[clientParsed.platform].label} (${clientParsed.postId})`
        );
      }
      toast({ title: "Enlace listo para guardar" });
    } finally {
      setFetchingPreview(false);
    }
  };

  const handleSaveNewPost = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = newPostPreviewMeta || parseSocialPostUrl(newPostUrl);
    if (!parsed) {
      toast({
        title: "Pegá un enlace válido primero",
        description: "Instagram, Facebook, TikTok o YouTube.",
        variant: "destructive",
      });
      return;
    }

    setSavingPost(true);
    try {
      const nowIso = new Date().toISOString();
      const post: SavedSocialPost = {
        id: `sp-${Date.now()}`,
        platform: parsed.platform,
        url: newPostUrl.trim(),
        canonicalUrl: parsed.canonicalUrl,
        embedUrl: parsed.embedUrl,
        postCode: parsed.postId,
        postKind: parsed.postKind,
        title:
          newPostTitle.trim() ||
          `Sorteo en ${SOCIAL_PLATFORM_META[parsed.platform].label}`,
        caption: newPostCaption.trim(),
        authorName: "authorName" in parsed ? parsed.authorName || "" : "",
        thumbnailUrl: newPostThumb.trim(),
        prizeTitle: newPostPrize.trim(),
        rawCommentsText: "",
        commentsCount: 0,
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      await persistSettingsDoc({
        ...settingsDoc,
        posts: [post, ...settingsDoc.posts],
      });
      setActivePlatform(post.platform);
      handleSelectManualPost(post);

      setAddPostOpen(false);
      setNewPostUrl("");
      setNewPostTitle("");
      setNewPostPrize("");
      setNewPostCaption("");
      setNewPostThumb("");
      setNewPostPreviewMeta(null);

      toast({ title: "Publicación agregada manualmente" });
    } catch {
      toast({ title: "No se pudo guardar la publicación", variant: "destructive" });
    } finally {
      setSavingPost(false);
    }
  };

  const handleDeleteManualPost = async (postId: string) => {
    const nextPosts = settingsDoc.posts.filter((p) => p.id !== postId);
    try {
      await persistSettingsDoc({ ...settingsDoc, posts: nextPosts });
      if (selectedManualPostId === postId) {
        setSelectedManualPostId(null);
        setRawCommentsText("");
      }
      toast({ title: "Publicación eliminada" });
    } catch {
      toast({ title: "Error al eliminar publicación", variant: "destructive" });
    }
  };

  const handleSaveCommentsToManualPost = async () => {
    if (!selectedManualPost) return;
    setSavingPost(true);
    try {
      const updatedPosts = settingsDoc.posts.map((p) =>
        p.id === selectedManualPost.id
          ? {
              ...p,
              prizeTitle: prizeTitle.trim() || p.prizeTitle,
              rawCommentsText,
              commentsCount: allCombinedComments.length,
              updatedAt: new Date().toISOString(),
            }
          : p
      );
      await persistSettingsDoc({ ...settingsDoc, posts: updatedPosts });
      toast({
        title: "Comentarios guardados",
        description: `${allCombinedComments.length} comentarios guardados.`,
      });
    } catch {
      toast({ title: "Error al guardar comentarios", variant: "destructive" });
    } finally {
      setSavingPost(false);
    }
  };

  const handleFileImport = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      if (content.trim()) {
        setRawCommentsText((prev) => (prev.trim() ? `${prev}\n${content}` : content));
        setShowManualPanel(true);
        toast({
          title: "Archivo importado",
          description: `Se cargaron comentarios desde ${file.name}.`,
        });
      }
    };
    reader.readAsText(file, "utf-8");
    e.target.value = "";
  };

  const handleAddBonusParticipant = (e: React.FormEvent) => {
    e.preventDefault();
    const handle = normalizeHandle(bonusHandleInput);
    if (!handle) return;
    const count = Math.max(1, Math.min(10, bonusEntriesCount || 1));
    const additions: SocialComment[] = Array.from({ length: count }, (_, idx) => ({
      id: `bonus-${Date.now()}-${idx}-${handle}`,
      username: handle,
      displayHandle: `@${handle}`,
      text: bonusNoteInput.trim() || "Participación extra",
      mentions: [],
      hashtags: [],
      rawIndex: 100000 + bonusComments.length + idx,
      isBonus: true,
    }));
    setBonusComments((prev) => [...prev, ...additions]);
    setBonusHandleInput("");
    setBonusEntriesCount(1);
    setBonusDialogOpen(false);
    toast({
      title: "Participante agregado",
      description: `Se sumó @${handle} (${count} ${count === 1 ? "chance" : "chances"}).`,
    });
  };

  // Run animated countdown + CSPRNG draw
  const handleStartLiveDraw = () => {
    if (filterResult.stats.eligibleUniqueUsers === 0) {
      toast({
        title: "No hay participantes válidos",
        description:
          "Seleccioná una publicación con comentarios o cargá comentarios manualmente.",
        variant: "destructive",
      });
      return;
    }

    timersRef.current.forEach((t) => window.clearTimeout(t));
    timersRef.current = [];

    const activePostId = selectedLivePost?.id || selectedManualPost?.id || "quick-draw";
    const activePostTitle =
      selectedLivePost?.title ||
      selectedManualPost?.title ||
      prizeTitle.trim() ||
      `Sorteo en ${NETWORK_CONFIG[activePlatform].label}`;
    const activePostUrl =
      selectedLivePost?.permalink || selectedManualPost?.canonicalUrl || "";

    const drawResult = runSocialRaffleDraw({
      eligibleComments: filterResult.eligible,
      totalComments: filterResult.stats.totalComments,
      config: effectiveFilterConfig,
      postId: activePostId,
      postTitle: activePostTitle,
      postUrl: activePostUrl,
      platform: activePlatform,
      prizeTitle: prizeTitle.trim() || activePostTitle,
    });

    setIsDrawing(true);
    setActiveDrawResult(null);
    setRemainingCountdown(countdownSec);

    const handlesPool = Array.from(
      new Set(filterResult.eligible.map((c) => c.displayHandle))
    );

    const totalMs = countdownSec * 1000;
    const startTs = performance.now();

    const tickShuffle = () => {
      const elapsed = performance.now() - startTs;
      const remainingMs = totalMs - elapsed;
      if (remainingMs <= 0) {
        setRemainingCountdown(0);
        setTickerHandle(drawResult.winners[0]?.displayHandle || "");
        setIsDrawing(false);
        setActiveDrawResult(drawResult);
        if (soundEnabled) {
          raffleSoundEngine.playWinnerFanfare();
        }

        const updatedPosts = selectedManualPost
          ? settingsDoc.posts.map((p) =>
              p.id === selectedManualPost.id
                ? {
                    ...p,
                    prizeTitle: prizeTitle.trim() || p.prizeTitle,
                    rawCommentsText,
                    commentsCount: allCombinedComments.length,
                    lastDrawCode: drawResult.verificationCode,
                    lastDrawAt: drawResult.drawnAt,
                    updatedAt: drawResult.drawnAt,
                  }
                : p
            )
          : settingsDoc.posts;

        persistSettingsDoc({
          ...settingsDoc,
          posts: updatedPosts,
          history: [drawResult, ...settingsDoc.history],
        }).catch((err) => console.error("Failed saving draw history:", err));

        toast({
          title: "¡Sorteo realizado con éxito!",
          description: `Ganador principal: ${drawResult.winners[0]?.displayHandle || "—"} (${drawResult.verificationCode})`,
        });
        return;
      }

      const secLeft = Math.ceil(remainingMs / 1000);
      setRemainingCountdown(secLeft);
      const randomHandle =
        handlesPool[Math.floor(Math.random() * handlesPool.length)] || "@participante";
      setTickerHandle(randomHandle);
      if (soundEnabled) {
        raffleSoundEngine.playBallTick(0.45 + (elapsed / totalMs) * 0.4);
      }

      const progress = elapsed / totalMs;
      const delay = progress < 0.7 ? 65 : progress < 0.9 ? 120 : 210;
      const timerId = window.setTimeout(tickShuffle, delay);
      timersRef.current.push(timerId);
    };

    tickShuffle();
  };

  const handleToggleFullscreen = async () => {
    const el = stageRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore if iframe restricts fullscreen
    }
  };

  const handleDownloadCertificate = async (
    draw: SocialDrawResult,
    format: "story" | "square"
  ) => {
    const key = `${draw.id}-${format}`;
    setDownloadingCert(key);
    try {
      await downloadSocialRaffleCertificatePng({
        draw,
        format,
        logoUrl: siteLogoUrl ? getDisplayUrl(siteLogoUrl) : null,
      });
      toast({
        title:
          format === "story"
            ? "Certificado Stories descargado (9:16)"
            : "Certificado Post descargado (1:1)",
      });
    } catch {
      toast({ title: "No se pudo generar el certificado", variant: "destructive" });
    } finally {
      setDownloadingCert(null);
    }
  };

  const handleCopyAnnouncement = async (draw: SocialDrawResult) => {
    const text = buildSocialWinnerAnnouncementText(draw);
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(draw.id);
      toast({ title: "Texto de ganadores copiado" });
      setTimeout(() => setCopiedId(null), 2200);
    } catch {
      toast({ title: "No se pudo copiar el texto", variant: "destructive" });
    }
  };

  const handleDeleteHistoryItem = async (drawId: string) => {
    try {
      await persistSettingsDoc({
        ...settingsDoc,
        history: settingsDoc.history.filter((h) => h.id !== drawId),
      });
      if (activeDrawResult?.id === drawId) setActiveDrawResult(null);
      toast({ title: "Registro eliminado del historial" });
    } catch {
      toast({ title: "Error al eliminar", variant: "destructive" });
    }
  };

  const handleSendEligibleToTombola = () => {
    if (!onSendToTombola || filterResult.eligible.length === 0) return;
    const counts = new Map<string, number>();
    for (const c of filterResult.eligible) {
      counts.set(c.displayHandle, (counts.get(c.displayHandle) || 0) + 1);
    }
    const participants: TombolaNameParticipant[] = Array.from(counts.entries()).map(
      ([handle, weight], idx) => ({
        id: `social-${idx}-${handle}`,
        name: handle,
        weight,
      })
    );
    const title =
      prizeTitle.trim() ||
      selectedLivePost?.title ||
      selectedManualPost?.title ||
      `Sorteo ${NETWORK_CONFIG[activePlatform].label}`;

    onSendToTombola(participants, title);
  };

  const buildParticipantsExportSheet = (): ExportSheetConfig<Record<string, unknown>> => ({
    name: `Participantes ${NETWORK_CONFIG[activePlatform].label}`,
    title:
      prizeTitle.trim() ||
      selectedLivePost?.title ||
      selectedManualPost?.title ||
      "Participantes Sorteo en Redes",
    subtitle: `${filterResult.stats.eligibleComments} válidos · ${filterResult.stats.totalComments} totales`,
    columns: [
      { key: "idx", header: "#", align: "center", minWidth: 6 },
      { key: "handle", header: "Usuario", minWidth: 22 },
      { key: "status", header: "Estado", minWidth: 14 },
      { key: "comment", header: "Comentario", minWidth: 40, wrap: true },
      { key: "mentions", header: "Menciones", minWidth: 24 },
      { key: "hashtags", header: "Hashtags", minWidth: 18 },
      { key: "reason", header: "Observación", minWidth: 24 },
    ],
    rows: [
      ...filterResult.eligible.map((c, idx) => ({
        idx: idx + 1,
        handle: c.displayHandle,
        status: "Participa",
        comment: c.text,
        mentions: c.mentions.map((m) => `@${m}`).join(", "),
        hashtags: c.hashtags.map((h) => `#${h}`).join(", "),
        reason: c.isBonus ? "Participación extra" : "OK",
      })),
      ...filterResult.excluded.map((ex, idx) => ({
        idx: filterResult.eligible.length + idx + 1,
        handle: ex.comment.displayHandle,
        status: "Excluido",
        comment: ex.comment.text,
        mentions: ex.comment.mentions.map((m) => `@${m}`).join(", "),
        hashtags: ex.comment.hashtags.map((h) => `#${h}`).join(", "),
        reason: ex.reason,
      })),
    ],
  });

  const handleCopyCallbackUrl = async () => {
    const uri =
      authStatus.redirectUri ||
      (typeof window !== "undefined"
        ? `${window.location.origin}/auth/social-callback`
        : "");
    if (!uri) return;
    try {
      await navigator.clipboard.writeText(uri);
      setCopiedCallback(true);
      toast({ title: "URL de callback copiada" });
      setTimeout(() => setCopiedCallback(false), 2000);
    } catch {
      // Ignore clipboard failure
    }
  };

  if (loadingDoc && authLoading) {
    return (
      <div className="flex items-center justify-center py-16 text-sm text-muted-foreground gap-2">
        <Loader2 className="w-4 h-4 animate-spin text-primary" />
        Cargando estudio de Sorteos en Redes...
      </div>
    );
  }

  const activeNetMeta = NETWORK_CONFIG[activePlatform];
  const displayCallbackUrl =
    authStatus.redirectUri ||
    (typeof window !== "undefined"
      ? `${window.location.origin}/auth/social-callback`
      : "/auth/social-callback");

  return (
    <div className="space-y-6">
      {/* NETWORK DIVISION TABS — Instagram | Facebook | YouTube | TikTok */}
      <section className="rounded-2xl border border-border bg-card p-5 space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-xl font-headline font-bold text-foreground">
              Sorteo en Redes Sociales
            </h2>
            <p className="text-sm text-muted-foreground">
              Elegí una red social para conectar tu cuenta, ver tus publicaciones en vivo y cargar los comentarios de los participantes.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="rounded-xl gap-1.5 self-start md:self-center shrink-0"
            onClick={() => setAddPostOpen(true)}
          >
            <Plus className="w-4 h-4" />
            Agregar enlace manual
          </Button>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {NETWORK_ORDER.map((platform) => {
            const meta = NETWORK_CONFIG[platform];
            const accounts = authStatus.accounts[platform] || [];
            const isActive = activePlatform === platform;
            const isConnected = accounts.length > 0;
            const manualCount = settingsDoc.posts.filter((p) => p.platform === platform).length;

            return (
              <button
                key={platform}
                type="button"
                onClick={() => handleSwitchPlatform(platform)}
                className={cn(
                  "rounded-xl border p-3.5 text-left transition-all flex items-center gap-3",
                  isActive
                    ? meta.activeBorderClass
                    : "border-border bg-background/60 hover:border-foreground/30 text-foreground"
                )}
              >
                <div
                  className={cn(
                    "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 bg-muted/70",
                    meta.accentClass
                  )}
                >
                  <NetworkIcon platform={platform} className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold leading-tight truncate">
                    {meta.label}
                  </div>
                  <div className="text-xs text-muted-foreground truncate mt-0.5">
                    {isConnected ? (
                      <span className="text-emerald-600 dark:text-emerald-400 font-medium">
                        {accounts.length === 1
                          ? `@${accounts[0].username}`
                          : `${accounts.length} cuentas conectadas`}
                      </span>
                    ) : manualCount > 0 ? (
                      <span>{manualCount} guardadas</span>
                    ) : (
                      <span>Sin conectar</span>
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* CONNECTED ACCOUNT BAR OR CONNECT CTA FOR ACTIVE NETWORK */}
      <section className="rounded-2xl border border-border bg-card p-5 space-y-5">
        {activeAccount ? (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border/70">
            <div className="flex items-center gap-3.5 min-w-0">
              {activeAccount.avatarUrl ? (
                <img
                  src={activeAccount.avatarUrl}
                  alt={activeAccount.name}
                  referrerPolicy="no-referrer"
                  className="w-12 h-12 rounded-full object-cover border border-border shrink-0"
                />
              ) : (
                <div
                  className={cn(
                    "w-12 h-12 rounded-full bg-muted flex items-center justify-center shrink-0",
                    activeNetMeta.accentClass
                  )}
                >
                  <NetworkIcon platform={activePlatform} className="w-6 h-6" />
                </div>
              )}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-foreground truncate">
                    {activeAccount.name}
                  </span>
                  <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
                </div>
                <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span className="font-medium text-foreground/80">
                    @{activeAccount.username}
                  </span>
                  {typeof activeAccount.followersCount === "number" && (
                    <span className="tabular-nums">
                      {formatCompactNumber(activeAccount.followersCount)} seguidores
                    </span>
                  )}
                  {typeof activeAccount.postsCount === "number" && (
                    <span className="tabular-nums">
                      {formatCompactNumber(activeAccount.postsCount)} publicaciones
                    </span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {platformAccounts.length > 1 && (
                <Select
                  value={activeAccount.id}
                  onValueChange={(nextId) => {
                    setSelectedAccountIds((prev) => ({
                      ...prev,
                      [activePlatform]: nextId,
                    }));
                    setSelectedLivePost(null);
                    setLiveComments([]);
                  }}
                >
                  <SelectTrigger className="h-9 w-[210px] rounded-xl text-xs">
                    <SelectValue placeholder="Cambiar cuenta" />
                  </SelectTrigger>
                  <SelectContent>
                    {platformAccounts.map((acc) => (
                      <SelectItem key={acc.id} value={acc.id} className="text-xs">
                        {acc.name} (@{acc.username})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}

              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-xl gap-1.5"
                disabled={loadingPosts}
                onClick={() => loadPostsForAccount(activePlatform, activeAccount.id, true)}
              >
                <RefreshCw className={cn("w-3.5 h-3.5", loadingPosts && "animate-spin")} />
                Actualizar publicaciones
              </Button>

              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="rounded-xl gap-1.5 text-muted-foreground hover:text-destructive"
                disabled={disconnectingProvider === activeProvider}
                onClick={() => handleDisconnectProvider(activeProvider)}
              >
                {disconnectingProvider === activeProvider ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Unlink className="w-3.5 h-3.5" />
                )}
                Desconectar
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-border/70">
            <div className="flex items-start gap-3.5 max-w-2xl">
              <div
                className={cn(
                  "w-11 h-11 rounded-xl bg-muted/80 flex items-center justify-center shrink-0 mt-0.5",
                  activeNetMeta.accentClass
                )}
              >
                <NetworkIcon platform={activePlatform} className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-foreground">
                  {isProviderConnected
                    ? `Meta conectado, sin cuenta de ${activeNetMeta.label} detectada`
                    : `Conectar cuenta de ${activeNetMeta.label}`}
                </h3>
                <p className="text-xs sm:text-sm text-muted-foreground leading-relaxed">
                  {isProviderConnected && activePlatform === "instagram"
                    ? "Tu cuenta de Meta está conectada, pero ninguna de tus Páginas de Facebook tiene un Instagram Empresa/Creador vinculado. Vinculalo desde la configuración de tu Página en Meta y volvé a conectar."
                    : activeNetMeta.connectHint}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <Button
                type="button"
                size="sm"
                className="rounded-xl font-semibold gap-2"
                disabled={connectingProvider === activeProvider}
                onClick={() => handleConnectProvider(activeProvider)}
              >
                {connectingProvider === activeProvider ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Link2 className="w-4 h-4" />
                )}
                {isProviderConnected
                  ? `Reconectar ${activeNetMeta.label}`
                  : `Conectar ${activeNetMeta.label}`}
              </Button>

              {!activeEnvStatus.configured && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="rounded-xl gap-1.5 text-xs"
                  onClick={() => setShowSetupGuide((prev) => !prev)}
                >
                  Configuración API
                  {showSetupGuide ? (
                    <ChevronUp className="w-3.5 h-3.5" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5" />
                  )}
                </Button>
              )}
            </div>
          </div>
        )}

        {/* OAuth Setup Guide when server env vars are missing */}
        {!activeAccount && !activeEnvStatus.configured && showSetupGuide && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-semibold text-amber-700 dark:text-amber-300">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                Para activar la conexión oficial de {activeNetMeta.label}, agregá estas credenciales en Secrets:
              </span>
            </div>
            <div className="font-mono text-foreground bg-background/80 border border-border rounded-lg px-3 py-2">
              {activeEnvStatus.missingVars.join("  ·  ")}
            </div>
            <div className="space-y-1">
              <div className="text-muted-foreground">
                Redirect URI / Callback URL a registrar en la consola de desarrolladores:
              </div>
              <div className="flex items-center gap-2">
                <code className="flex-1 truncate font-mono text-[11px] bg-background/80 border border-border rounded-lg px-3 py-1.5 text-foreground">
                  {displayCallbackUrl}
                </code>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 rounded-lg gap-1 text-xs shrink-0"
                  onClick={handleCopyCallbackUrl}
                >
                  {copiedCallback ? (
                    <Check className="w-3.5 h-3.5 text-emerald-500" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copiar
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* STEP 1: LIVE PUBLICATIONS GRID FROM CONNECTED ACCOUNT */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                1. Publicaciones de {activeNetMeta.label}
                {currentLivePosts.length > 0 && (
                  <span className="text-muted-foreground font-normal ml-1.5 tabular-nums">
                    ({currentLivePosts.length} recientes)
                  </span>
                )}
              </h3>
              <p className="text-xs text-muted-foreground">
                {activeAccount
                  ? "Hacé clic en una publicación para cargar automáticamente todos los comentarios de los participantes."
                  : "Cuando conectes tu cuenta aparecerán aquí todas tus publicaciones listas para seleccionar."}
              </p>
            </div>
          </div>

          {postsError && (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-xs text-destructive flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{postsError}</span>
            </div>
          )}

          {loadingPosts ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {Array.from({ length: 4 }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl border border-border bg-muted/30 overflow-hidden animate-pulse"
                >
                  <div className="h-40 bg-muted" />
                  <div className="p-3.5 space-y-2">
                    <div className="h-3.5 bg-muted rounded w-3/4" />
                    <div className="h-3 bg-muted rounded w-1/2" />
                  </div>
                </div>
              ))}
            </div>
          ) : activeAccount && currentLivePosts.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5">
              {currentLivePosts.map((post) => {
                const isSelected = selectedLivePost?.id === post.id;
                return (
                  <div
                    key={post.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleSelectLivePost(post)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleSelectLivePost(post);
                      }
                    }}
                    className={cn(
                      "group rounded-2xl border bg-background overflow-hidden transition-all cursor-pointer flex flex-col text-left",
                      isSelected
                        ? "border-primary ring-2 ring-primary/25"
                        : "border-border hover:border-foreground/35"
                    )}
                  >
                    <div className="relative h-44 w-full bg-muted overflow-hidden shrink-0">
                      {post.thumbnailUrl ? (
                        <img
                          src={post.thumbnailUrl}
                          alt={post.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                        />
                      ) : (
                        <div className="w-full h-full bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 flex flex-col items-center justify-center p-4 text-center">
                          <NetworkIcon
                            platform={post.platform}
                            className="w-7 h-7 text-white/60 mb-1.5"
                          />
                          <span className="text-xs text-white/70 line-clamp-2">
                            {post.title}
                          </span>
                        </div>
                      )}

                      <div className="absolute inset-x-0 bottom-0 h-16 bg-gradient-to-t from-black/85 via-black/40 to-transparent" />

                      {/* Media type indicator */}
                      <div className="absolute top-2.5 right-2.5 text-white/90 drop-shadow">
                        {post.mediaType === "VIDEO" || post.mediaType === "REEL" ? (
                          <Film className="w-4 h-4" />
                        ) : post.mediaType === "CAROUSEL_ALBUM" ? (
                          <Images className="w-4 h-4" />
                        ) : null}
                      </div>

                      {/* Likes & Comments overlay */}
                      <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-xs text-white font-semibold tabular-nums">
                        <div className="flex items-center gap-3">
                          <span className="inline-flex items-center gap-1">
                            <Heart className="w-3.5 h-3.5 fill-white/90" />
                            {formatCompactNumber(post.likesCount)}
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <MessageSquare className="w-3.5 h-3.5 fill-white/90" />
                            {formatCompactNumber(post.commentsCount)}
                          </span>
                        </div>
                        <span className="text-[11px] font-normal text-white/80">
                          {formatShortDateEs(post.createdAt)}
                        </span>
                      </div>
                    </div>

                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
                      <div className="space-y-1">
                        <div className="text-sm font-semibold text-foreground line-clamp-2 leading-snug">
                          {post.title}
                        </div>
                        {post.caption && post.caption !== post.title && (
                          <p className="text-xs text-muted-foreground line-clamp-2">
                            {post.caption}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center justify-between pt-2 border-t border-border/60 text-xs">
                        <span
                          className={cn(
                            "font-semibold",
                            isSelected ? "text-primary" : "text-muted-foreground"
                          )}
                        >
                          {isSelected ? "Seleccionada · Ver comentarios" : "Elegir publicación"}
                        </span>
                        {post.permalink && (
                          <a
                            href={post.permalink}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="p-1 text-muted-foreground hover:text-foreground transition-colors"
                            title="Ver publicación original"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : activeAccount ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/20 p-6 text-center text-xs text-muted-foreground">
              No se encontraron publicaciones recientes en esta cuenta de {activeNetMeta.label}.
            </div>
          ) : null}

          {/* Manually Saved Posts for this Network (if any) */}
          {manualPostsForPlatform.length > 0 && (
            <div className="pt-2 space-y-2.5">
              <div className="text-xs font-semibold text-muted-foreground">
                Publicaciones guardadas manualmente en {activeNetMeta.label} ({manualPostsForPlatform.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
                {manualPostsForPlatform.map((post) => {
                  const isSelected = selectedManualPostId === post.id;
                  return (
                    <div
                      key={post.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => handleSelectManualPost(post)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          handleSelectManualPost(post);
                        }
                      }}
                      className={cn(
                        "rounded-xl border bg-background p-3 flex items-center gap-3 cursor-pointer transition-all text-left",
                        isSelected
                          ? "border-primary ring-2 ring-primary/20"
                          : "border-border hover:border-foreground/30"
                      )}
                    >
                      {post.thumbnailUrl ? (
                        <img
                          src={post.thumbnailUrl}
                          alt={post.title}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg object-cover shrink-0"
                        />
                      ) : (
                        <div className="w-12 h-12 rounded-lg bg-muted flex items-center justify-center shrink-0">
                          <NetworkIcon platform={post.platform} className="w-5 h-5 text-muted-foreground" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold text-foreground truncate">
                          {post.title}
                        </div>
                        <div className="text-[11px] text-muted-foreground truncate">
                          {post.commentsCount} comentarios guardados
                        </div>
                      </div>
                      <div
                        className="flex items-center gap-0.5 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground"
                          onClick={() => setPreviewPost(post)}
                          title="Vista previa"
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => handleDeleteManualPost(post.id)}
                          title="Eliminar"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* STEP 2 & 3: SELECTED PUBLICATION PARTICIPANT COMMENTS + APPSORTEOS RULES */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_360px] gap-6 items-start">
        {/* Left Column: Active Post Comments & Manual Fallback */}
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-primary" />
                  2. Comentarios de los participantes
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {selectedLivePost
                    ? `Mostrando comentarios cargados desde la publicación seleccionada en ${activeNetMeta.label}.`
                    : "Seleccioná una publicación arriba para traer comentarios reales, o cargalos manualmente abajo."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                {selectedLivePost && activeNetMeta.supportsLiveComments && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs rounded-lg gap-1.5"
                    disabled={loadingComments}
                    onClick={() => fetchCommentsForLivePost(selectedLivePost)}
                  >
                    <RefreshCw className={cn("w-3.5 h-3.5", loadingComments && "animate-spin")} />
                    Recargar
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs rounded-lg gap-1"
                  onClick={() => setBonusDialogOpen(true)}
                >
                  <UserPlus className="w-3.5 h-3.5" />
                  Bonus
                </Button>
                <ExportMenuButton
                  onExportExcel={() =>
                    downloadPrettyExcel(`participantes-${activePlatform}`, [
                      buildParticipantsExportSheet(),
                    ])
                  }
                  onExportCsv={() =>
                    downloadPrettyCsv(
                      `participantes-${activePlatform}`,
                      buildParticipantsExportSheet()
                    )
                  }
                  disabled={allCombinedComments.length === 0}
                  className="h-8 rounded-lg text-xs"
                />
              </div>
            </div>

            {/* Active Live Publication Summary Strip */}
            {selectedLivePost && (
              <div className="rounded-xl border border-primary/25 bg-primary/5 p-3 flex items-center gap-3">
                {selectedLivePost.thumbnailUrl ? (
                  <img
                    src={selectedLivePost.thumbnailUrl}
                    alt={selectedLivePost.title}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-12 h-12 rounded-lg bg-muted flex items-center justify-center shrink-0">
                    <NetworkIcon platform={selectedLivePost.platform} className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-foreground truncate">
                    {selectedLivePost.title}
                  </div>
                  <div className="text-[11px] text-muted-foreground tabular-nums">
                    {activeNetMeta.label} · {formatShortDateEs(selectedLivePost.createdAt)} ·{" "}
                    {selectedLivePost.commentsCount} comentarios en la red
                  </div>
                </div>
                {selectedLivePost.permalink && (
                  <Button asChild variant="ghost" size="sm" className="h-8 text-xs gap-1 shrink-0">
                    <a
                      href={selectedLivePost.permalink}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Ver post
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </Button>
                )}
              </div>
            )}

            {/* Prize title input */}
            <div className="space-y-1.5">
              <Label htmlFor="social-prize-title" className="text-xs">
                Nombre del premio / título del sorteo (aparece en el certificado)
              </Label>
              <Input
                id="social-prize-title"
                value={prizeTitle}
                onChange={(e) => setPrizeTitle(e.target.value)}
                placeholder={`Ej: Viaje para 2 a Cataratas · Sorteo ${activeNetMeta.label}`}
                className="rounded-xl h-9 text-sm"
              />
            </div>

            {/* Loading / Error State for Live Comments */}
            {loadingComments && (
              <div className="rounded-xl border border-border bg-muted/20 py-8 flex flex-col items-center justify-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="w-5 h-5 animate-spin text-primary" />
                <span>Leyendo comentarios reales desde {activeNetMeta.label}...</span>
              </div>
            )}

            {commentsError && (
              <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-xs text-amber-700 dark:text-amber-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{commentsError}</span>
              </div>
            )}

            {/* Stats summary line */}
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
              <div>
                <span className="font-semibold text-foreground">
                  {filterResult.stats.totalComments}
                </span>{" "}
                comentarios ·{" "}
                <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                  {filterResult.stats.eligibleComments} participan
                </span>{" "}
                ({filterResult.stats.eligibleUniqueUsers} cuentas únicas)
                {filterResult.excluded.length > 0 && (
                  <>
                    {" "}
                    ·{" "}
                    <span className="text-amber-600 dark:text-amber-400">
                      {filterResult.excluded.length} excluidos
                    </span>
                  </>
                )}
              </div>

              <button
                type="button"
                onClick={() => setShowManualPanel((prev) => !prev)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                {showManualPanel
                  ? "Ocultar carga manual"
                  : "Cargar / pegar comentarios manualmente"}
              </button>
            </div>

            {/* Collapsible Manual Paste / CSV Import Fallback */}
            {(showManualPanel || (!activeAccount && allCombinedComments.length === 0)) && (
              <div className="rounded-xl border border-border bg-muted/20 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-foreground">
                    Carga manual (copiar y pegar o archivo CSV/TXT)
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".txt,.csv,.tsv"
                      className="hidden"
                      onChange={handleFileImport}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs rounded-lg gap-1"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      <Upload className="w-3 h-3" />
                      CSV/TXT
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-7 text-xs rounded-lg gap-1"
                      onClick={() => {
                        setRawCommentsText(SAMPLE_INSTAGRAM_COMMENTS_TEXT);
                        if (!prizeTitle.trim()) {
                          setPrizeTitle("Viaje para 2 personas a Cataratas");
                        }
                      }}
                    >
                      <Sparkles className="w-3 h-3" />
                      Ejemplo
                    </Button>
                    {selectedManualPost && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs rounded-lg gap-1"
                        disabled={savingPost}
                        onClick={handleSaveCommentsToManualPost}
                      >
                        <Save className="w-3 h-3" />
                        Guardar
                      </Button>
                    )}
                    {rawCommentsText.trim() && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs rounded-lg text-muted-foreground hover:text-destructive"
                        onClick={() => setRawCommentsText("")}
                      >
                        Limpiar
                      </Button>
                    )}
                  </div>
                </div>
                <Textarea
                  value={rawCommentsText}
                  onChange={(e) => {
                    setRawCommentsText(e.target.value);
                    setRemovedCommentIds(new Set());
                  }}
                  placeholder={`Pegá comentarios copiados desde ${activeNetMeta.label} o una línea por usuario:\n\n@maria_viajes: ¡Quiero participar! @lucas_ok @sofia.m #yotelleveo`}
                  className="min-h-[120px] rounded-xl font-mono text-xs bg-background resize-y"
                />
              </div>
            )}
          </div>

          {/* LIVE PARTICIPANT COMMENTS TABLE */}
          {allCombinedComments.length > 0 && (
            <div className="rounded-2xl border border-border bg-card overflow-hidden">
              <div className="p-3.5 border-b border-border flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="inline-flex items-center rounded-lg bg-muted p-0.5 gap-0.5 self-start">
                  {(
                    [
                      {
                        id: "eligible",
                        label: `Participan (${filterResult.eligible.length})`,
                      },
                      {
                        id: "excluded",
                        label: `Excluidos (${filterResult.excluded.length})`,
                      },
                      {
                        id: "all",
                        label: `Todos (${allCombinedComments.length})`,
                      },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setCommentsView(tab.id)}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-xs font-medium transition-colors tabular-nums",
                        commentsView === tab.id
                          ? "bg-background text-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="relative w-full sm:w-56">
                  <Search className="w-3.5 h-3.5 text-muted-foreground absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <Input
                    value={commentsSearch}
                    onChange={(e) => setCommentsSearch(e.target.value)}
                    placeholder="Buscar usuario o comentario..."
                    className="pl-8 h-8 text-xs rounded-lg"
                  />
                </div>
              </div>

              <ScrollArea className="max-h-[380px]">
                <table className="w-full text-xs">
                  <thead>
                    <tr className="border-b border-border bg-muted/30 text-muted-foreground">
                      <th className="text-left font-medium py-2.5 px-3.5">Participante</th>
                      <th className="text-left font-medium py-2.5 px-3">Comentario</th>
                      <th className="text-left font-medium py-2.5 px-3 hidden md:table-cell">
                        Menciones / Tags
                      </th>
                      <th className="text-left font-medium py-2.5 px-3">Estado</th>
                      <th className="w-10 py-2.5 px-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/60">
                    {displayedCommentRows.slice(0, 250).map((row) => (
                      <tr
                        key={row.comment.id}
                        className="hover:bg-muted/25 transition-colors align-top"
                      >
                        <td className="py-2.5 px-3.5 font-semibold text-foreground whitespace-nowrap">
                          {row.comment.displayHandle}
                          {row.comment.isBonus && (
                            <span className="block text-[10px] font-normal text-primary">
                              Bonus
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-foreground/90 max-w-[290px]">
                          <p className="line-clamp-2 leading-snug">
                            {row.comment.text || "—"}
                          </p>
                        </td>
                        <td className="py-2.5 px-3 hidden md:table-cell text-muted-foreground">
                          {row.comment.mentions.length > 0 && (
                            <div className="text-foreground/80">
                              {row.comment.mentions.map((m) => `@${m}`).join(" ")}
                            </div>
                          )}
                          {row.comment.hashtags.length > 0 && (
                            <div className="text-[11px]">
                              {row.comment.hashtags.map((h) => `#${h}`).join(" ")}
                            </div>
                          )}
                          {row.comment.mentions.length === 0 &&
                            row.comment.hashtags.length === 0 &&
                            "—"}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <span
                            className={cn(
                              "font-medium",
                              row.status === "eligible"
                                ? "text-emerald-600 dark:text-emerald-400"
                                : "text-amber-600 dark:text-amber-400"
                            )}
                          >
                            {row.status === "eligible" ? "Participa" : row.reason}
                          </span>
                        </td>
                        <td className="py-2 px-2 text-right">
                          <button
                            type="button"
                            onClick={() =>
                              setRemovedCommentIds((prev) => {
                                const next = new Set(prev);
                                next.add(row.comment.id);
                                return next;
                              })
                            }
                            className="p-1 text-muted-foreground hover:text-destructive transition-colors"
                            title="Quitar comentario"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {displayedCommentRows.length > 250 && (
                  <p className="text-[11px] text-muted-foreground text-center py-2.5 border-t border-border/60">
                    Mostrando primeros 250 de {displayedCommentRows.length} comentarios (todos participan en el sorteo).
                  </p>
                )}
              </ScrollArea>
            </div>
          )}
        </div>

        {/* Right Column: AppSorteos Rules & Filters Panel */}
        <aside className="rounded-2xl border border-border bg-card p-5 space-y-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground flex items-center gap-2">
              <Filter className="w-4 h-4 text-primary" />
              3. Reglas del Sorteo
            </h3>
            <button
              type="button"
              onClick={() => {
                setFilterConfig({
                  ...DEFAULT_SOCIAL_FILTER_CONFIG,
                  brandHandle: activeAccount?.username
                    ? normalizeHandle(activeAccount.username)
                    : "",
                });
                setExcludedInput("");
              }}
              className="text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Restablecer
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="social-winners-count" className="text-xs">
                Ganadores
              </Label>
              <Input
                id="social-winners-count"
                type="number"
                min={1}
                max={20}
                value={filterConfig.winnersCount}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setFilterConfig((prev) => ({
                    ...prev,
                    winnersCount: Number.isFinite(v) ? Math.max(1, Math.min(20, v)) : 1,
                  }));
                }}
                className="rounded-xl h-9 tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="social-alternates-count" className="text-xs">
                Suplentes
              </Label>
              <Input
                id="social-alternates-count"
                type="number"
                min={0}
                max={20}
                value={filterConfig.alternatesCount}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setFilterConfig((prev) => ({
                    ...prev,
                    alternatesCount: Number.isFinite(v) ? Math.max(0, Math.min(20, v)) : 0,
                  }));
                }}
                className="rounded-xl h-9 tabular-nums"
              />
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 py-2 border-y border-border/70">
            <div className="space-y-0.5">
              <Label htmlFor="social-dedup" className="text-xs font-medium">
                Filtrar usuarios duplicados
              </Label>
              <p className="text-[11px] text-muted-foreground">
                1 oportunidad por cuenta aunque comente varias veces.
              </p>
            </div>
            <Switch
              id="social-dedup"
              checked={filterConfig.deduplicateUsers}
              onCheckedChange={(checked) =>
                setFilterConfig((prev) => ({ ...prev, deduplicateUsers: checked }))
              }
            />
          </div>

          {!filterConfig.deduplicateUsers && (
            <div className="space-y-1.5">
              <Label htmlFor="social-max-per-user" className="text-xs">
                Máx. comentarios por usuario (0 = sin límite)
              </Label>
              <Input
                id="social-max-per-user"
                type="number"
                min={0}
                max={50}
                value={filterConfig.maxEntriesPerUser}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setFilterConfig((prev) => ({
                    ...prev,
                    maxEntriesPerUser: Number.isFinite(v) ? Math.max(0, v) : 0,
                  }));
                }}
                className="rounded-xl h-9 tabular-nums"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label className="text-xs">Mínimo de amigos etiquetados (@menciones)</Label>
            <div className="grid grid-cols-6 gap-1 rounded-xl bg-muted p-1">
              {[0, 1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() =>
                    setFilterConfig((prev) => ({ ...prev, minMentions: n }))
                  }
                  className={cn(
                    "py-1.5 rounded-lg text-xs font-semibold tabular-nums transition-colors",
                    filterConfig.minMentions === n
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground"
                  )}
                >
                  {n === 0 ? "0" : `${n}+`}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="social-keyword" className="text-xs">
              Palabra clave o #hashtag obligatorio
            </Label>
            <Input
              id="social-keyword"
              value={filterConfig.requiredKeyword}
              onChange={(e) =>
                setFilterConfig((prev) => ({
                  ...prev,
                  requiredKeyword: e.target.value,
                }))
              }
              placeholder="Ej: #yotelleveo o quiero viajar"
              className="rounded-xl h-9 text-sm"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="social-excluded" className="text-xs">
              Excluir cuentas (separadas por coma)
            </Label>
            <Input
              id="social-excluded"
              value={excludedInput}
              onChange={(e) => setExcludedInput(e.target.value)}
              placeholder="Ej: @mi_agencia, @cuenta_spam"
              className="rounded-xl h-9 text-sm"
            />
          </div>

          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="space-y-1">
              <span className="text-xs font-medium text-foreground block">
                Cuenta regresiva
              </span>
              <div className="inline-flex items-center rounded-lg bg-muted p-0.5 gap-0.5">
                {([3, 5, 10] as const).map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setCountdownSec(sec)}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-xs font-semibold tabular-nums transition-colors",
                      countdownSec === sec
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              className="rounded-xl gap-1.5 mt-4"
              onClick={() => setSoundEnabled((prev) => !prev)}
            >
              {soundEnabled ? (
                <>
                  <Volume2 className="w-3.5 h-3.5 text-primary" />
                  Sonido
                </>
              ) : (
                <>
                  <VolumeX className="w-3.5 h-3.5 text-muted-foreground" />
                  Silencio
                </>
              )}
            </Button>
          </div>

          <div className="space-y-2 pt-2 border-t border-border/70">
            <Button
              type="button"
              size="lg"
              className="w-full rounded-xl font-semibold gap-2"
              disabled={isDrawing || filterResult.stats.eligibleUniqueUsers === 0}
              onClick={handleStartLiveDraw}
            >
              {isDrawing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Play className="w-4 h-4" />
              )}
              {isDrawing ? "Sorteando en vivo..." : "Iniciar Sorteo Certificado"}
            </Button>

            {onSendToTombola && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full rounded-xl gap-1.5 text-xs"
                disabled={filterResult.stats.eligibleUniqueUsers === 0}
                onClick={handleSendEligibleToTombola}
              >
                <Dices className="w-3.5 h-3.5 text-primary" />
                Enviar {filterResult.stats.eligibleUniqueUsers} participantes a la Tómbola 3D
              </Button>
            )}
          </div>
        </aside>
      </div>

      {/* STEP 4: LIVE BROADCAST DRAW STAGE & CERTIFICATE */}
      <section
        ref={stageRef}
        className={cn(
          "rounded-2xl border border-slate-800 bg-slate-950 text-white overflow-hidden",
          isFullscreen && "p-8 flex flex-col justify-center min-h-screen"
        )}
      >
        <div className="px-5 py-3.5 border-b border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {siteLogoUrl && (
              <img
                src={getDisplayUrl(siteLogoUrl)}
                alt="Logo"
                className="w-8 h-8 rounded-full object-cover border border-white/20 shrink-0"
              />
            )}
            <div className="min-w-0">
              <div className="text-xs text-rose-400 font-semibold">
                Sorteo en {activeNetMeta.label}
                {activeAccount ? ` · @${activeAccount.username}` : ""}
              </div>
              <div className="text-sm font-bold truncate">
                {prizeTitle.trim() ||
                  selectedLivePost?.title ||
                  selectedManualPost?.title ||
                  "Escenario listo para sortear"}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className="text-xs text-slate-400 tabular-nums hidden sm:inline">
              {filterResult.stats.eligibleUniqueUsers} participantes · {filterConfig.winnersCount}{" "}
              {filterConfig.winnersCount === 1 ? "ganador" : "ganadores"}
            </span>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-slate-300 hover:text-white hover:bg-white/10"
              onClick={handleToggleFullscreen}
              title="Pantalla completa (ideal para grabar Stories o Instagram Live)"
            >
              {isFullscreen ? (
                <Minimize2 className="w-4 h-4" />
              ) : (
                <Maximize2 className="w-4 h-4" />
              )}
            </Button>
          </div>
        </div>

        <div className="p-6 sm:p-10 text-center space-y-6">
          {isDrawing ? (
            <div className="py-8 space-y-6">
              <div className="mx-auto w-24 h-24 rounded-full border-4 border-rose-500/80 bg-rose-500/15 flex items-center justify-center">
                <span className="text-5xl font-black tabular-nums text-white">
                  {remainingCountdown}
                </span>
              </div>
              <div className="space-y-2">
                <p className="text-xs uppercase tracking-widest text-rose-400 font-semibold">
                  Mezclando comentarios válidos
                </p>
                <div className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white truncate max-w-xl mx-auto">
                  {tickerHandle || "@..."}
                </div>
              </div>
            </div>
          ) : activeDrawResult ? (
            <div className="space-y-6 max-w-3xl mx-auto">
              <div className="space-y-1.5">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-amber-400 uppercase tracking-wider">
                  <Trophy className="w-4 h-4" />
                  <span>
                    {activeDrawResult.winners.length === 1
                      ? "¡Ganador Oficial!"
                      : "¡Ganadores Oficiales!"}
                  </span>
                </div>
                <h3 className="text-2xl sm:text-3xl font-headline font-bold text-white">
                  {activeDrawResult.prizeTitle}
                </h3>
                <p className="text-xs text-slate-400 font-mono">
                  Verificación {activeDrawResult.verificationCode} ·{" "}
                  {formatDateTimeEs(activeDrawResult.drawnAt)} ·{" "}
                  {activeDrawResult.uniqueEligibleUsers} participantes válidos
                </p>
              </div>

              <div className="grid grid-cols-1 gap-3 text-left">
                {activeDrawResult.winners.map((w) => (
                  <div
                    key={w.commentId}
                    className={cn(
                      "rounded-2xl border p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3",
                      w.position === 1
                        ? "border-rose-500/70 bg-rose-500/15"
                        : "border-white/15 bg-white/5"
                    )}
                  >
                    <div className="flex items-start gap-3.5 min-w-0">
                      <div
                        className={cn(
                          "w-10 h-10 rounded-full font-extrabold text-sm flex items-center justify-center shrink-0 tabular-nums",
                          w.position === 1
                            ? "bg-amber-400 text-slate-950"
                            : "bg-slate-200 text-slate-950"
                        )}
                      >
                        {w.position}°
                      </div>
                      <div className="min-w-0 space-y-1">
                        <div className="text-xl sm:text-2xl font-extrabold text-white break-all">
                          {w.displayHandle}
                        </div>
                        {w.commentText && (
                          <p className="text-sm text-slate-300 leading-snug">
                            &ldquo;{w.commentText}&rdquo;
                          </p>
                        )}
                        {w.mentions.length > 0 && (
                          <p className="text-xs text-rose-300">
                            Etiquetó a: {w.mentions.map((m) => `@${m}`).join(", ")}
                          </p>
                        )}
                      </div>
                    </div>

                    <Button
                      asChild
                      variant="ghost"
                      size="sm"
                      className="text-xs text-slate-200 hover:text-white hover:bg-white/10 shrink-0 self-start sm:self-center gap-1"
                    >
                      <a
                        href={`${SOCIAL_PLATFORM_META[activeDrawResult.platform].profileBaseUrl}${w.username}`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        Ver perfil
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    </Button>
                  </div>
                ))}
              </div>

              {activeDrawResult.alternates.length > 0 && (
                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4 text-left space-y-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                    Suplentes en orden de prioridad
                  </div>
                  <div className="flex flex-wrap gap-x-5 gap-y-1.5 text-sm text-slate-200">
                    {activeDrawResult.alternates.map((a) => (
                      <span key={a.commentId} className="tabular-nums">
                        <strong className="text-slate-400">{a.position}°</strong>{" "}
                        {a.displayHandle}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-2">
                <Button
                  type="button"
                  size="sm"
                  className="rounded-xl bg-rose-600 hover:bg-rose-500 text-white gap-1.5"
                  disabled={downloadingCert === `${activeDrawResult.id}-story`}
                  onClick={() => handleDownloadCertificate(activeDrawResult, "story")}
                >
                  <Download className="w-3.5 h-3.5" />
                  Certificado Stories (9:16)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="rounded-xl gap-1.5"
                  disabled={downloadingCert === `${activeDrawResult.id}-square`}
                  onClick={() => handleDownloadCertificate(activeDrawResult, "square")}
                >
                  <Download className="w-3.5 h-3.5" />
                  Certificado Post (1:1)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="rounded-xl border-white/20 bg-white/5 text-white hover:bg-white/15 hover:text-white gap-1.5"
                  onClick={() => handleCopyAnnouncement(activeDrawResult)}
                >
                  {copiedId === activeDrawResult.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  Copiar texto de ganadores
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="rounded-xl text-slate-300 hover:text-white hover:bg-white/10 gap-1.5"
                  onClick={handleStartLiveDraw}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  Volver a sortear
                </Button>
              </div>
            </div>
          ) : (
            <div className="py-8 space-y-4 max-w-lg mx-auto">
              <div className="mx-auto w-14 h-14 rounded-2xl bg-white/10 text-rose-400 flex items-center justify-center">
                <Trophy className="w-7 h-7" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-headline font-bold text-white">
                  Escenario listo para sortear en vivo
                </h3>
                <p className="text-xs sm:text-sm text-slate-400">
                  Usá Pantalla Completa para grabar la cuenta regresiva en Stories o transmitir el sorteo en vivo.
                </p>
              </div>
              <Button
                type="button"
                size="lg"
                className="rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-semibold gap-2"
                disabled={filterResult.stats.eligibleUniqueUsers === 0}
                onClick={handleStartLiveDraw}
              >
                <Play className="w-4 h-4" />
                Iniciar Sorteo ({filterResult.stats.eligibleUniqueUsers} participantes)
              </Button>
            </div>
          )}
        </div>
      </section>

      {/* STEP 5: DRAW HISTORY */}
      {settingsDoc.history.length > 0 && (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <History className="w-4 h-4 text-primary" />
            <h3 className="text-sm font-semibold text-foreground">
              Historial de Sorteos en Redes ({settingsDoc.history.length})
            </h3>
          </div>

          <div className="rounded-2xl border border-border bg-card overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-xs sm:text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/30 text-xs text-muted-foreground">
                    <th className="text-left font-medium py-3 px-4">Fecha / Código</th>
                    <th className="text-left font-medium py-3 px-3">Red / Premio</th>
                    <th className="text-left font-medium py-3 px-3">Ganadores</th>
                    <th className="text-right font-medium py-3 px-4">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {settingsDoc.history.map((item) => (
                    <tr key={item.id} className="hover:bg-muted/25 transition-colors">
                      <td className="py-3 px-4 whitespace-nowrap">
                        <div className="font-mono text-xs font-semibold text-foreground">
                          {item.verificationCode}
                        </div>
                        <div className="text-xs text-muted-foreground tabular-nums">
                          {formatDateTimeEs(item.drawnAt)}
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-medium text-foreground">
                          {item.prizeTitle || item.postTitle}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {SOCIAL_PLATFORM_META[item.platform].label} ·{" "}
                          {item.uniqueEligibleUsers} participantes válidos
                        </div>
                      </td>
                      <td className="py-3 px-3">
                        <div className="font-semibold text-foreground">
                          {item.winners.map((w) => w.displayHandle).join(", ")}
                        </div>
                        {item.alternates.length > 0 && (
                          <div className="text-xs text-muted-foreground">
                            Suplentes: {item.alternates.map((a) => a.displayHandle).join(", ")}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Descargar certificado Stories (9:16)"
                            onClick={() => handleDownloadCertificate(item, "story")}
                          >
                            <Download className="w-4 h-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Copiar anuncio"
                            onClick={() => handleCopyAnnouncement(item)}
                          >
                            {copiedId === item.id ? (
                              <Check className="w-4 h-4 text-emerald-600" />
                            ) : (
                              <Copy className="w-4 h-4" />
                            )}
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            title="Eliminar del historial"
                            onClick={() => handleDeleteHistoryItem(item.id)}
                          >
                            <Trash2 className="w-4 h-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>
      )}

      {/* ADD MANUAL PUBLICATION DIALOG */}
      <Dialog open={addPostOpen} onOpenChange={setAddPostOpen}>
        <DialogContent className="max-w-lg rounded-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="font-headline">
              Agregar publicación por enlace
            </DialogTitle>
            <DialogDescription>
              Alternativa manual: pegá el enlace de un post, reel o video para guardarlo en su pestaña de red social.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSaveNewPost} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="new-post-url">Enlace de la publicación *</Label>
              <div className="flex gap-2">
                <Input
                  id="new-post-url"
                  value={newPostUrl}
                  onChange={(e) => setNewPostUrl(e.target.value)}
                  placeholder="https://www.instagram.com/p/..."
                  className="rounded-xl flex-1"
                  required
                />
                <Button
                  type="button"
                  variant="secondary"
                  className="rounded-xl shrink-0"
                  disabled={fetchingPreview || !newPostUrl.trim()}
                  onClick={handleFetchPostPreview}
                >
                  {fetchingPreview ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    "Detectar"
                  )}
                </Button>
              </div>
            </div>

            {newPostPreviewMeta && (
              <div className="rounded-xl border border-border bg-muted/30 p-3 flex items-center gap-3">
                {newPostThumb ? (
                  <img
                    src={newPostThumb}
                    alt="Vista previa"
                    referrerPolicy="no-referrer"
                    className="w-14 h-14 rounded-lg object-cover shrink-0"
                  />
                ) : (
                  <div className="w-14 h-14 rounded-lg bg-slate-900 text-white flex items-center justify-center shrink-0">
                    <NetworkIcon platform={newPostPreviewMeta.platform} className="w-5 h-5" />
                  </div>
                )}
                <div className="min-w-0 text-xs space-y-0.5">
                  <div className="font-semibold text-foreground">
                    {SOCIAL_PLATFORM_META[newPostPreviewMeta.platform].label} ·{" "}
                    {newPostPreviewMeta.postKind.toUpperCase()}
                  </div>
                  <div className="text-muted-foreground truncate">
                    {newPostPreviewMeta.canonicalUrl}
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="new-post-title">Título interno *</Label>
              <Input
                id="new-post-title"
                value={newPostTitle}
                onChange={(e) => setNewPostTitle(e.target.value)}
                placeholder="Ej: Sorteo Día del Amigo — Cataratas"
                className="rounded-xl"
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-post-prize">Premio a sortear</Label>
              <Input
                id="new-post-prize"
                value={newPostPrize}
                onChange={(e) => setNewPostPrize(e.target.value)}
                placeholder="Ej: Viaje para 2 personas con hotel incluido"
                className="rounded-xl"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="new-post-caption">Notas (opcional)</Label>
              <Textarea
                id="new-post-caption"
                value={newPostCaption}
                onChange={(e) => setNewPostCaption(e.target.value)}
                placeholder="Consignas o fecha de cierre..."
                className="rounded-xl min-h-[70px]"
              />
            </div>

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={() => setAddPostOpen(false)}
              >
                Cancelar
              </Button>
              <Button
                type="submit"
                className="rounded-xl"
                disabled={savingPost || !newPostUrl.trim()}
              >
                {savingPost && <Loader2 className="w-4 h-4 animate-spin mr-1.5" />}
                Guardar publicación
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* EMBEDDED PREVIEW DIALOG FOR MANUAL POSTS */}
      <Dialog
        open={Boolean(previewPost)}
        onOpenChange={(open) => {
          if (!open) setPreviewPost(null);
        }}
      >
        <DialogContent className="max-w-xl rounded-2xl max-h-[90vh] overflow-y-auto">
          {previewPost && (
            <>
              <DialogHeader>
                <DialogTitle className="font-headline flex items-center gap-2">
                  <Eye className="w-4 h-4 text-primary" />
                  {previewPost.title}
                </DialogTitle>
                <DialogDescription>
                  {SOCIAL_PLATFORM_META[previewPost.platform].label} · Vista previa
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4">
                {previewPost.embedUrl ? (
                  <div className="w-full rounded-xl overflow-hidden border border-border bg-muted/30">
                    <iframe
                      src={previewPost.embedUrl}
                      title={previewPost.title}
                      className="w-full h-[500px] border-0 bg-white"
                      allow="encrypted-media; picture-in-picture"
                      loading="lazy"
                    />
                  </div>
                ) : previewPost.thumbnailUrl ? (
                  <img
                    src={previewPost.thumbnailUrl}
                    alt={previewPost.title}
                    referrerPolicy="no-referrer"
                    className="w-full max-h-[400px] object-cover rounded-xl border border-border"
                  />
                ) : null}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-border">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    className="rounded-xl"
                    onClick={() => {
                      handleSelectManualPost(previewPost);
                      setPreviewPost(null);
                    }}
                  >
                    Seleccionar para sortear
                  </Button>
                  <Button asChild variant="outline" size="sm" className="rounded-xl gap-1.5">
                    <a
                      href={previewPost.canonicalUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Abrir original
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </Button>
                </div>
              </div>
            </>
          )}
        </DialogContent>
      </Dialog>

      {/* BONUS PARTICIPANT DIALOG */}
      <Dialog open={bonusDialogOpen} onOpenChange={setBonusDialogOpen}>
        <DialogContent className="max-w-sm rounded-2xl">
          <DialogHeader>
            <DialogTitle className="font-headline">
              Sumar participante extra / bonus
            </DialogTitle>
            <DialogDescription>
              Agregá chances extra para quienes compartieron en historias o participaron desde otra red.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={handleAddBonusParticipant} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="bonus-handle">Usuario (@handle) *</Label>
              <Input
                id="bonus-handle"
                value={bonusHandleInput}
                onChange={(e) => setBonusHandleInput(e.target.value)}
                placeholder="Ej: @camila.viajes"
                className="rounded-xl"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bonus-chances">Chances extra</Label>
              <Input
                id="bonus-chances"
                type="number"
                min={1}
                max={10}
                value={bonusEntriesCount}
                onChange={(e) => {
                  const v = parseInt(e.target.value, 10);
                  setBonusEntriesCount(Number.isFinite(v) ? Math.max(1, Math.min(10, v)) : 1);
                }}
                className="rounded-xl tabular-nums"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="bonus-note">Motivo</Label>
              <Input
                id="bonus-note"
                value={bonusNoteInput}
                onChange={(e) => setBonusNoteInput(e.target.value)}
                className="rounded-xl"
              />
            </div>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                className="rounded-xl"
                onClick={() => setBonusDialogOpen(false)}
              >
                Cancelar
              </Button>
              <Button type="submit" className="rounded-xl">
                Sumar
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
