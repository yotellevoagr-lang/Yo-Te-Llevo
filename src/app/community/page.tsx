"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { SiteHeader } from "@/components/site-header";
import { SiteFooter } from "@/components/site-footer";
import { useAuth } from "@/components/auth/auth-provider";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import { Card, CardContent, CardFooter, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Separator } from "@/components/ui/separator";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  Heart,
  MessageCircle,
  Send,
  Gift,
  ThumbsUp,
  Flame,
  PartyPopper,
  Loader2,
  Search,
  CheckCircle2,
  EyeOff,
  UserCircle,
  Lock,
  Sparkles,
  X,
  Pin,
  Bookmark,
  Share2,
  BarChart2,
  Compass,
  ArrowRight,
  Trash2,
} from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import {
  getCommunityPosts,
  toggleReaction,
  addComment,
  getComments,
  getUserReactionsForPosts,
  voteCommunityPoll,
  getUserPollVotesForPosts,
  deleteCommunityPost,
} from "@/lib/community-services";
import {
  claimBenefit,
  deleteBenefit,
  getBenefitById,
  getPassengerBenefits,
} from "@/lib/benefits-services";
import { getDocumentById } from "@/lib/firestore-services";
import {
  getCachedPublicCatalogSync,
  getPublicCatalog,
  hydrateCatalogBenefits,
  hydrateCatalogCommunityPosts,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import type {
  CommunityPost,
  CommunityComment,
  ReactionType,
  Benefit,
  Tour,
} from "@/lib/types";
import {
  POST_CATEGORY_LABELS,
  buildPostWhatsAppText,
  computePollResults,
  resolveCommunityPostDeletePlan,
  sortCommunityPosts,
  type CommunityPostDeleteScope,
} from "@/lib/community-benefits-utils";
import { CouponVisualCard } from "@/components/benefits/coupon-visual-card";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";

type FeedFilter = "all" | "benefits" | "polls" | "saved";

const SAVED_POSTS_STORAGE_KEY = "ytl_saved_community_posts";

const REACTION_FIELD_MAP: Record<ReactionType, "likes" | "loves" | "fires" | "parties"> = {
  like: "likes",
  love: "loves",
  fire: "fires",
  party: "parties",
};

export default function CommunityPage() {
  const { user, userRole, loading: authLoading } = useAuth();
  const { visibility, loaded: visLoaded } = useFeatureVisibility();
  const router = useRouter();
  const { toast } = useToast();

  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [feedFilter, setFeedFilter] = useState<FeedFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [userReactions, setUserReactions] = useState<Record<string, ReactionType | null>>({});
  const [userPollVotes, setUserPollVotes] = useState<Record<string, string | null>>({});
  const [votingPostId, setVotingPostId] = useState<string | null>(null);
  const [savedPostIds, setSavedPostIds] = useState<string[]>([]);
  const [expandedComments, setExpandedComments] = useState<Set<string>>(new Set());
  const [postComments, setPostComments] = useState<Record<string, CommunityComment[]>>({});
  const [loadingComments, setLoadingComments] = useState<Record<string, boolean>>({});
  const [newComments, setNewComments] = useState<Record<string, string>>({});
  const [submittingComment, setSubmittingComment] = useState<string | null>(null);
  const [claimingBenefit, setClaimingBenefit] = useState<string | null>(null);
  const [claimedBenefitIds, setClaimedBenefitIds] = useState<Set<string>>(new Set());
  const [postBenefits, setPostBenefits] = useState<Record<string, Benefit>>({});
  const [postTrips, setPostTrips] = useState<Record<string, Tour>>({});
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [deleteTargetPost, setDeleteTargetPost] = useState<CommunityPost | null>(null);
  const [isDeletingPost, setIsDeletingPost] = useState(false);

  const isAdminPreview = userRole === "admin" && !visibility.communityClients;
  const canViewCommunity = visibility.communityClients || userRole === "admin";

  // Hydrate saved bookmarks strictly inside useEffect (zero SSR/client mismatch)
  useEffect(() => {
    try {
      const raw = localStorage.getItem(SAVED_POSTS_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) setSavedPostIds(parsed);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (!visLoaded) return;
    if (!canViewCommunity) {
      setLoading(false);
      return;
    }

    let active = true;

    const applyCatalogSnapshot = (catalog: NonNullable<ReturnType<typeof getCachedPublicCatalogSync>>) => {
      const publicPosts = sortCommunityPosts(hydrateCatalogCommunityPosts(catalog.communityPosts));
      const benefitsById = new Map(hydrateCatalogBenefits(catalog.benefits).map((b) => [b.id, b]));
      const toursById = new Map(hydrateCatalogTours(catalog.tours).map((t) => [t.id, t]));

      const nextBenefits: Record<string, Benefit> = {};
      const nextTrips: Record<string, Tour> = {};
      for (const post of publicPosts) {
        if (post.benefitId && benefitsById.has(post.benefitId)) {
          nextBenefits[post.id] = benefitsById.get(post.benefitId)!;
        }
        if (post.tripId && toursById.has(post.tripId)) {
          nextTrips[post.id] = toursById.get(post.tripId)!;
        }
      }
      setPosts(publicPosts);
      setPostBenefits((prev) => ({ ...prev, ...nextBenefits }));
      setPostTrips((prev) => ({ ...prev, ...nextTrips }));
      setLoading(false);
    };

    const loadPosts = async () => {
      if (isPublicCatalogConfigured()) {
        const cached = getCachedPublicCatalogSync();
        if (cached && active) {
          applyCatalogSnapshot(cached);
        }
        const catalog = await getPublicCatalog();
        if (!active) return;
        if (catalog) {
          applyCatalogSnapshot(catalog);
        } else {
          setLoading(false);
        }
        return;
      }

      // Fallback when R2 is not configured yet: one-shot Firestore query (zero public onSnapshot)
      try {
        const postVis = user ? "all" : "public";
        const fetched = await getCommunityPosts({ visibility: postVis, status: "active", limitCount: 60 });
        if (!active) return;
        const filteredPosts = sortCommunityPosts(
          user ? fetched : fetched.filter((p) => p.visibility === "public")
        );
        setPosts(filteredPosts);
        setLoading(false);

        filteredPosts.forEach(async (post) => {
          if (post.benefitId) {
            const benefit = await getBenefitById(post.benefitId).catch(() => null);
            if (benefit && active) {
              setPostBenefits((prev) => ({ ...prev, [post.id]: benefit }));
            }
          }
          if (post.tripId) {
            const trip = await getDocumentById<Tour>("tours", post.tripId).catch(() => null);
            if (trip && active) {
              setPostTrips((prev) => ({ ...prev, [post.id]: trip }));
            }
          }
        });
      } catch {
        if (active) setLoading(false);
      }
    };

    loadPosts();
    return () => {
      active = false;
    };
  }, [user, visLoaded, canViewCommunity]);

  useEffect(() => {
    if (user && posts.length > 0) {
      const postIds = posts.map((p) => p.id);
      getUserReactionsForPosts(postIds, user.id).then(setUserReactions);
      const pollPostIds = posts.filter((p) => Boolean(p.poll)).map((p) => p.id);
      if (pollPostIds.length > 0) {
        getUserPollVotesForPosts(pollPostIds, user.id).then(setUserPollVotes);
      }
    }
  }, [user, posts]);

  useEffect(() => {
    if (user) {
      getPassengerBenefits(user.id)
        .then((items) => {
          setClaimedBenefitIds(new Set(items.map((b) => b.benefitId)));
        })
        .catch(() => {});
    } else {
      setClaimedBenefitIds(new Set());
    }
  }, [user]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortCommunityPosts(
      posts.filter((post) => {
        if (feedFilter === "benefits" && !post.benefitId) return false;
        if (feedFilter === "polls" && !post.poll) return false;
        if (feedFilter === "saved" && !savedPostIds.includes(post.id)) return false;
        if (categoryFilter !== "all" && (post.category || "novedad") !== categoryFilter) {
          return false;
        }
        if (!q) return true;
        const benefitTitle = postBenefits[post.id]?.title || "";
        const tripDest = postTrips[post.id]?.destination || "";
        const haystack =
          `${post.title || ""} ${post.content} ${post.createdBy.name} ${benefitTitle} ${tripDest}`.toLowerCase();
        return haystack.includes(q);
      })
    );
  }, [posts, feedFilter, categoryFilter, searchQuery, postBenefits, postTrips, savedPostIds]);

  const handleGoBack = () => {
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
    } else {
      router.push("/");
    }
  };

  const toggleSavePost = (postId: string) => {
    const next = savedPostIds.includes(postId)
      ? savedPostIds.filter((id) => id !== postId)
      : [...savedPostIds, postId];
    setSavedPostIds(next);
    try {
      localStorage.setItem(SAVED_POSTS_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage errors
    }
    toast({
      title: next.includes(postId) ? "Publicación guardada" : "Quitada de guardados",
    });
  };

  const handleSharePost = async (post: CommunityPost) => {
    const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/community` : "";
    try {
      await navigator.clipboard.writeText(buildPostWhatsAppText(post, "YO TE LLEVO", shareUrl));
      toast({
        title: "Enlace y texto copiados",
        description: "Listo para compartir por WhatsApp.",
      });
    } catch {
      toast({ title: "No se pudo copiar", variant: "destructive" });
    }
  };

  const handleAdminDeletePost = async (
    post: CommunityPost,
    scope: CommunityPostDeleteScope = "community_only"
  ) => {
    setIsDeletingPost(true);
    try {
      const plan = resolveCommunityPostDeletePlan({
        benefitId: post.benefitId,
        scope,
      });

      if (plan.deleteLinkedBenefit && plan.targetBenefitId) {
        await deleteBenefit(plan.targetBenefitId);
        try {
          await deleteCommunityPost(post.id);
        } catch {
          // Already removed by cascade
        }
        toast({
          title: "Eliminado de Comunidad y Beneficios",
          description: "Se borró el anuncio de la comunidad y también el beneficio asociado.",
        });
      } else {
        await deleteCommunityPost(post.id);
        toast({
          title: "Eliminado de la Comunidad",
          description: post.benefitId
            ? "Se quitó el anuncio de la comunidad. El beneficio sigue activo en Beneficios."
            : "La publicación fue eliminada.",
        });
      }

      setPosts((prev) => prev.filter((p) => p.id !== post.id));
      setDeleteTargetPost(null);
    } catch (error) {
      console.error("Error deleting community post:", error);
      toast({
        title: "Error",
        description: "No se pudo eliminar la publicación.",
        variant: "destructive",
      });
    } finally {
      setIsDeletingPost(false);
    }
  };

  const handleReaction = async (postId: string, type: ReactionType) => {
    if (!user) {
      toast({
        title: "Iniciá sesión",
        description: "Necesitás iniciar sesión para reaccionar a las publicaciones.",
        variant: "destructive",
      });
      return;
    }

    const previousReaction = userReactions[postId];
    const result = await toggleReaction(
      postId,
      user.id,
      (user as any).fullName || (user as any).name || "Usuario",
      type
    );

    setUserReactions((prev) => ({
      ...prev,
      [postId]: result.type,
    }));

    setPosts((prev) =>
      prev.map((post) => {
        if (post.id !== postId) return post;
        const newSummary = {
          likes: post.reactionSummary.likes || 0,
          loves: post.reactionSummary.loves || 0,
          fires: post.reactionSummary.fires || 0,
          parties: post.reactionSummary.parties || 0,
        };
        if (previousReaction) {
          const prevKey = REACTION_FIELD_MAP[previousReaction];
          newSummary[prevKey] = Math.max(0, newSummary[prevKey] - 1);
        }
        if (result.type) {
          const nextKey = REACTION_FIELD_MAP[result.type];
          newSummary[nextKey] = newSummary[nextKey] + 1;
        }
        return { ...post, reactionSummary: newSummary };
      })
    );
  };

  const handleVotePoll = async (postId: string, optionId: string) => {
    if (!user) {
      toast({
        title: "Iniciá sesión para votar",
        description: "Iniciá sesión con tu cuenta de cliente para participar en la encuesta.",
        variant: "destructive",
      });
      return;
    }

    setVotingPostId(postId);
    try {
      const res = await voteCommunityPoll(postId, user.id, optionId);
      if (res.success && res.poll) {
        setUserPollVotes((prev) => ({ ...prev, [postId]: optionId }));
        setPosts((prev) =>
          prev.map((p) => (p.id === postId ? { ...p, poll: res.poll } : p))
        );
        toast({ title: "¡Voto registrado!" });
      } else {
        toast({
          title: "No se pudo votar",
          description: res.error,
          variant: "destructive",
        });
      }
    } finally {
      setVotingPostId(null);
    }
  };

  const toggleComments = async (postId: string) => {
    const next = new Set(expandedComments);
    if (next.has(postId)) {
      next.delete(postId);
      setExpandedComments(next);
      return;
    }

    next.add(postId);
    setExpandedComments(next);

    if (!postComments[postId]) {
      setLoadingComments((prev) => ({ ...prev, [postId]: true }));
      try {
        const comments = await getComments(postId);
        setPostComments((prev) => ({ ...prev, [postId]: comments }));
      } finally {
        setLoadingComments((prev) => ({ ...prev, [postId]: false }));
      }
    }
  };

  const handleAddComment = async (postId: string) => {
    if (!user) {
      toast({
        title: "Iniciá sesión",
        description: "Necesitás iniciar sesión para comentar.",
        variant: "destructive",
      });
      return;
    }

    const content = newComments[postId]?.trim();
    if (!content) return;

    setSubmittingComment(postId);
    try {
      await addComment(postId, {
        content,
        userId: user.id,
        userName: (user as any).fullName || (user as any).name || "Usuario",
        userRole: userRole === "admin" ? "admin" : userRole === "employee" ? "employee" : "client",
      });

      const comments = await getComments(postId);
      setPostComments((prev) => ({ ...prev, [postId]: comments }));
      setNewComments((prev) => ({ ...prev, [postId]: "" }));

      setPosts((prev) =>
        prev.map((post) =>
          post.id === postId
            ? { ...post, commentCount: (post.commentCount || 0) + 1 }
            : post
        )
      );
    } catch {
      toast({
        title: "Error",
        description: "No se pudo publicar tu comentario.",
        variant: "destructive",
      });
    } finally {
      setSubmittingComment(null);
    }
  };

  const handleClaimBenefit = async (benefitId: string) => {
    if (!user) {
      toast({
        title: "Iniciá sesión",
        description: "Iniciá sesión para reclamar beneficios y guardarlos en tu cuenta.",
        variant: "destructive",
      });
      router.push("/login");
      return;
    }

    setClaimingBenefit(benefitId);
    try {
      const result = await claimBenefit(
        benefitId,
        user.id,
        (user as any).fullName || (user as any).name || "Usuario"
      );

      if (result.success) {
        setClaimedBenefitIds((prev) => new Set(prev).add(benefitId));
        toast({
          title: "¡Beneficio guardado!",
          description: "Ya lo tenés disponible en tu billetera de Mis Beneficios.",
        });
      } else {
        if (result.error?.toLowerCase().includes("reclamado")) {
          setClaimedBenefitIds((prev) => new Set(prev).add(benefitId));
        }
        toast({
          title: "No se pudo reclamar",
          description: result.error,
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error",
        description: "Ocurrió un problema al reclamar el beneficio.",
        variant: "destructive",
      });
    } finally {
      setClaimingBenefit(null);
    }
  };

  if (authLoading || !visLoaded || loading) {
    return (
      <div className="flex flex-col min-h-screen bg-background">
        <SiteHeader />
        <main className="flex-1 flex items-center justify-center py-16">
          <Loader2 className="h-9 w-9 animate-spin text-primary" />
        </main>
        <SiteFooter />
      </div>
    );
  }

  if (!canViewCommunity) {
    return (
      <div className="flex flex-col min-h-screen bg-background">
        <SiteHeader />
        <main className="flex-1 py-16">
          <div className="container max-w-lg">
            <Card className="border-border/80">
              <CardContent className="p-8 text-center space-y-5">
                <div className="mx-auto w-14 h-14 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
                  <Lock className="w-6 h-6" />
                </div>
                <div className="space-y-1.5">
                  <h1 className="text-xl font-bold font-headline">
                    Comunidad no disponible por el momento
                  </h1>
                  <p className="text-sm text-muted-foreground">
                    Estamos preparando nuevas novedades para vos. Mientras tanto podés explorar nuestros próximos viajes.
                  </p>
                </div>
                <div className="flex flex-wrap justify-center gap-2 pt-1">
                  <Button variant="outline" size="sm" onClick={handleGoBack}>
                    <ArrowLeft className="w-4 h-4 mr-1.5" />
                    Volver atrás
                  </Button>
                  <Button asChild size="sm">
                    <Link href="/">Ir al Inicio</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        </main>
        <SiteFooter />
      </div>
    );
  }

  return (
    <div className="flex flex-col min-h-screen bg-muted/20">
      <SiteHeader />

      {/* Lightbox for full-size photos */}
      <Dialog open={!!lightboxImage} onOpenChange={() => setLightboxImage(null)}>
        <DialogContent className="max-w-4xl p-2 bg-black/95 border-border/40">
          <DialogTitle className="sr-only">Vista ampliada de imagen</DialogTitle>
          {lightboxImage && (
            <div className="relative flex items-center justify-center">
              <img
                src={lightboxImage}
                alt="Imagen de la comunidad"
                referrerPolicy="no-referrer"
                className="max-h-[82vh] w-auto rounded-lg object-contain"
              />
              <Button
                variant="secondary"
                size="icon"
                className="absolute top-2 right-2 h-8 w-8 rounded-full"
                onClick={() => setLightboxImage(null)}
                aria-label="Cerrar imagen"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <main className="flex-1 py-8 md:py-12">
        <div className="container max-w-3xl space-y-6">
          {/* Top Navigation Bar with Back Button */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleGoBack}
              className="rounded-xl -ml-2 text-muted-foreground hover:text-foreground"
            >
              <ArrowLeft className="mr-1.5 h-4 w-4" />
              Volver
            </Button>

            <div className="flex flex-wrap items-center gap-2">
              {user && (
                <Button asChild variant="outline" size="sm" className="rounded-xl">
                  <Link href="/profile">
                    <UserCircle className="mr-1.5 h-4 w-4 text-primary" />
                    Mi Perfil
                  </Link>
                </Button>
              )}
              {visibility.benefitsClients && (
                <Button asChild variant="outline" size="sm" className="rounded-xl">
                  <Link href="/profile/benefits">
                    <Gift className="mr-1.5 h-4 w-4 text-primary" />
                    Mis Beneficios
                  </Link>
                </Button>
              )}
            </div>
          </div>

          {/* Admin preview notice when hidden from clients */}
          {isAdminPreview && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-500/40 bg-amber-500/10 text-sm">
              <div className="flex items-center gap-2.5">
                <EyeOff className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
                <span className="text-foreground/90">
                  <strong>Vista previa de administrador:</strong> Comunidad está oculta para los clientes.
                </span>
              </div>
              <Button asChild size="sm" variant="outline" className="shrink-0 h-8">
                <Link href="/admin/dashboard/community">Configurar visibilidad</Link>
              </Button>
            </div>
          )}

          {/* Header Card */}
          <div className="p-6 sm:p-7 rounded-2xl border border-border/80 bg-card space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-primary">Comunidad de Viajeros</p>
                <h1 className="text-2xl sm:text-3xl font-bold font-headline">
                  Novedades, Encuestas y Beneficios
                </h1>
                <p className="text-sm text-muted-foreground max-w-xl">
                  Enterate primero de nuevas salidas, votá los próximos destinos, guardá tus publicaciones favoritas y reclamá cupones exclusivos.
                </p>
              </div>
              <div className="text-xs text-muted-foreground tabular-nums shrink-0">
                <span className="font-semibold text-foreground">{posts.length}</span>{" "}
                {posts.length === 1 ? "publicación" : "publicaciones"}
              </div>
            </div>

            {/* Search, Category & Segmented Tabs */}
            <div className="space-y-3 pt-2 border-t border-border/60">
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Buscar novedades, destinos o promociones..."
                    className="pl-9 h-9 bg-background"
                  />
                </div>
                <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                  <SelectTrigger className="w-full sm:w-[175px] h-9 bg-background text-xs">
                    <SelectValue placeholder="Categoría" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todas las categorías</SelectItem>
                    {Object.entries(POST_CATEGORY_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="inline-flex items-center p-1 rounded-xl bg-muted/60 border border-border/60 overflow-x-auto max-w-full">
                {(
                  [
                    { key: "all", label: "Todo" },
                    { key: "benefits", label: "Con beneficios" },
                    { key: "polls", label: "Encuestas" },
                    {
                      key: "saved",
                      label: `Guardados${savedPostIds.length > 0 ? ` (${savedPostIds.length})` : ""}`,
                    },
                  ] as const
                ).map(({ key, label }) => (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setFeedFilter(key)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap tabular-nums",
                      feedFilter === key
                        ? "bg-background text-foreground shadow-sm"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Feed */}
          {filteredPosts.length === 0 ? (
            <Card className="border-border/80">
              <CardContent className="py-14 text-center space-y-3">
                <MessageCircle className="h-11 w-11 mx-auto text-muted-foreground/40" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {posts.length === 0
                      ? "Aún no hay publicaciones en la comunidad"
                      : "No encontramos publicaciones con este filtro"}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {posts.length === 0
                      ? "Volvé pronto para ver novedades, encuestas y beneficios exclusivos."
                      : "Probá limpiando la búsqueda o cambiando de pestaña."}
                  </p>
                </div>
                {(searchQuery || feedFilter !== "all" || categoryFilter !== "all") && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      setSearchQuery("");
                      setFeedFilter("all");
                      setCategoryFilter("all");
                    }}
                  >
                    Ver todas las publicaciones
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-5">
              {filteredPosts.map((post) => {
                const linkedBenefit = post.benefitId ? postBenefits[post.id] : undefined;
                const linkedTrip = post.tripId ? postTrips[post.id] : undefined;
                const isBenefitClaimed = Boolean(
                  post.benefitId && claimedBenefitIds.has(post.benefitId)
                );
                const isSaved = savedPostIds.includes(post.id);
                const commentsOpen = expandedComments.has(post.id);
                const comments = postComments[post.id] || [];
                const pollResult = post.poll ? computePollResults(post.poll) : null;
                const myVote = userPollVotes[post.id];

                return (
                  <Card
                    key={post.id}
                    className="overflow-hidden border-border/80 bg-card rounded-2xl"
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3 min-w-0">
                          <Avatar className="h-10 w-10 shrink-0">
                            <AvatarFallback className="bg-primary/10 text-primary font-semibold">
                              {post.createdBy.name.charAt(0).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                              <p className="font-semibold text-sm truncate">
                                {post.createdBy.name}
                              </p>
                              <span className="text-xs font-medium text-primary">
                                {POST_CATEGORY_LABELS[post.category || "novedad"]}
                              </span>
                              {post.pinned && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600 dark:text-amber-400">
                                  <Pin className="h-3 w-3" />
                                  Fijada
                                </span>
                              )}
                            </div>
                            <p className="text-xs text-muted-foreground flex items-center gap-1.5 flex-wrap tabular-nums">
                              <span>
                                {post.createdAt &&
                                  format(post.createdAt, "d 'de' MMMM, yyyy", { locale: es })}
                              </span>
                              {post.visibility === "registered" && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>Solo clientes</span>
                                </>
                              )}
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <Button
                            variant="ghost"
                            size="icon"
                            className={cn(
                              "h-8 w-8",
                              isSaved ? "text-primary" : "text-muted-foreground"
                            )}
                            onClick={() => toggleSavePost(post.id)}
                            aria-label={isSaved ? "Quitar de guardados" : "Guardar publicación"}
                          >
                            <Bookmark className={cn("h-4 w-4", isSaved && "fill-current")} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground"
                            onClick={() => handleSharePost(post)}
                            aria-label="Compartir publicación"
                          >
                            <Share2 className="h-4 w-4" />
                          </Button>
                          {userRole === "admin" && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 text-destructive hover:text-destructive"
                              onClick={() => setDeleteTargetPost(post)}
                              aria-label="Eliminar publicación"
                              title="Eliminar anuncio"
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          )}
                        </div>
                      </div>
                    </CardHeader>

                    <CardContent className="pb-4 space-y-4">
                      {post.title && (
                        <h2 className="font-headline font-bold text-lg sm:text-xl leading-snug">
                          {post.title}
                        </h2>
                      )}
                      <p className="text-sm sm:text-[15px] leading-relaxed whitespace-pre-wrap text-foreground/90">
                        {post.content}
                      </p>

                      {post.media && post.media.length > 0 && (
                        <div
                          className={cn(
                            "grid gap-2",
                            post.media.length === 1 ? "grid-cols-1" : "grid-cols-2"
                          )}
                        >
                          {post.media.map((item, idx) => (
                            <div
                              key={idx}
                              className="relative rounded-xl overflow-hidden bg-muted border border-border/60"
                            >
                              {item.type === "image" ? (
                                <button
                                  type="button"
                                  onClick={() => setLightboxImage(item.url)}
                                  className="block w-full text-left group focus:outline-none"
                                >
                                  <img
                                    src={item.url}
                                    alt={post.title || "Foto de la comunidad"}
                                    referrerPolicy="no-referrer"
                                    className={cn(
                                      "w-full object-cover transition-transform duration-300 group-hover:scale-[1.01]",
                                      post.media!.length === 1 ? "max-h-[460px]" : "aspect-[4/3]"
                                    )}
                                  />
                                </button>
                              ) : (
                                <video
                                  src={item.url}
                                  controls
                                  className="w-full max-h-[460px] bg-black"
                                />
                              )}
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Interactive Poll */}
                      {post.poll && pollResult && (
                        <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold flex items-center gap-2">
                              <BarChart2 className="h-4 w-4 text-primary shrink-0" />
                              <span>{post.poll.question}</span>
                            </p>
                            <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                              {pollResult.totalVotes} voto{pollResult.totalVotes === 1 ? "" : "s"}
                              {pollResult.isClosed ? " · Finalizada" : ""}
                            </span>
                          </div>

                          <div className="space-y-2">
                            {pollResult.options.map((opt) => {
                              const isChosen = myVote === opt.id;
                              const showBars = Boolean(myVote) || pollResult.isClosed;
                              return (
                                <button
                                  key={opt.id}
                                  type="button"
                                  disabled={pollResult.isClosed || votingPostId === post.id}
                                  onClick={() => handleVotePoll(post.id, opt.id)}
                                  className={cn(
                                    "relative w-full text-left rounded-lg border px-3 py-2.5 overflow-hidden transition-colors",
                                    isChosen
                                      ? "border-primary bg-primary/[0.06]"
                                      : "border-border/70 bg-background hover:border-primary/40"
                                  )}
                                >
                                  {showBars && (
                                    <div
                                      className={cn(
                                        "absolute inset-y-0 left-0 transition-all duration-300",
                                        isChosen ? "bg-primary/15" : "bg-muted/70"
                                      )}
                                      style={{ width: `${opt.percentage}%` }}
                                    />
                                  )}
                                  <div className="relative flex items-center justify-between gap-3 text-sm">
                                    <span
                                      className={cn(
                                        "flex items-center gap-2",
                                        isChosen && "font-semibold text-primary"
                                      )}
                                    >
                                      {isChosen && <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />}
                                      {opt.label}
                                    </span>
                                    {showBars && (
                                      <span className="text-xs font-semibold tabular-nums shrink-0">
                                        {opt.percentage}%
                                      </span>
                                    )}
                                  </div>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Linked Trip Card */}
                      {post.tripId && linkedTrip && (
                        <div className="rounded-xl p-4 border border-border/80 bg-muted/20 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div className="space-y-1 min-w-0">
                            <div className="flex items-center gap-2 text-xs font-semibold text-primary">
                              <Compass className="h-3.5 w-3.5 shrink-0" />
                              <span>Salida destacada</span>
                              {linkedTrip.date && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="tabular-nums text-muted-foreground font-normal">
                                    {format(new Date(linkedTrip.date), "dd/MM/yyyy", { locale: es })}
                                  </span>
                                </>
                              )}
                            </div>
                            <p className="font-semibold text-base truncate">
                              {linkedTrip.destination}
                            </p>
                            {linkedTrip.price && (
                              <p className="text-sm text-muted-foreground tabular-nums">
                                Desde{" "}
                                <span className="font-semibold text-foreground">
                                  ${Number(linkedTrip.price).toLocaleString("es-AR")}
                                </span>
                              </p>
                            )}
                          </div>
                          <Button asChild size="sm" variant="outline" className="shrink-0">
                            <Link href={`/booking/${linkedTrip.id}`}>
                              Ver viaje y reservar
                              <ArrowRight className="h-3.5 w-3.5 ml-1.5" />
                            </Link>
                          </Button>
                        </div>
                      )}

                      {/* Linked Benefit Card */}
                      {post.benefitId && linkedBenefit && (
                        <CouponVisualCard
                          title={linkedBenefit.title}
                          description={linkedBenefit.description}
                          code={linkedBenefit.code}
                          discountType={linkedBenefit.discountType}
                          discountValue={linkedBenefit.discountValue}
                          category={linkedBenefit.category}
                          validUntil={linkedBenefit.validUntil}
                          terms={linkedBenefit.terms}
                          design={linkedBenefit.design}
                          compact
                          footerActions={
                            isBenefitClaimed ? (
                              <Button
                                asChild
                                size="sm"
                                variant={
                                  linkedBenefit.design?.layoutPreset === "minimal"
                                    ? "outline"
                                    : "secondary"
                                }
                                className="h-8 text-xs shrink-0"
                              >
                                <Link href="/profile/benefits">
                                  <CheckCircle2 className="h-3.5 w-3.5 mr-1.5" />
                                  En tus beneficios
                                </Link>
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant={
                                  linkedBenefit.design?.layoutPreset === "minimal"
                                    ? "default"
                                    : "secondary"
                                }
                                onClick={() => handleClaimBenefit(post.benefitId!)}
                                disabled={claimingBenefit === post.benefitId}
                                className="h-8 text-xs font-semibold shrink-0"
                              >
                                {claimingBenefit === post.benefitId ? (
                                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                ) : (
                                  <>
                                    <Gift className="h-3.5 w-3.5 mr-1.5" />
                                    Reclamar beneficio
                                  </>
                                )}
                              </Button>
                            )
                          }
                        />
                      )}
                    </CardContent>

                    <Separator />

                    <CardFooter className="py-3 flex-col gap-3">
                      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        {/* 4 Reactions */}
                        <div className="flex flex-wrap items-center gap-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className={cn(
                              "gap-1.5 h-8 px-2.5 rounded-lg tabular-nums",
                              userReactions[post.id] === "like"
                                ? "text-primary bg-primary/10 hover:bg-primary/15"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                            onClick={() => handleReaction(post.id, "like")}
                          >
                            <ThumbsUp
                              className={cn(
                                "h-3.5 w-3.5",
                                userReactions[post.id] === "like" && "fill-current"
                              )}
                            />
                            <span className="text-xs font-medium">
                              Me gusta
                              {post.reactionSummary.likes > 0
                                ? ` (${post.reactionSummary.likes})`
                                : ""}
                            </span>
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            className={cn(
                              "gap-1.5 h-8 px-2.5 rounded-lg tabular-nums",
                              userReactions[post.id] === "love"
                                ? "text-rose-600 bg-rose-500/10 hover:bg-rose-500/15"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                            onClick={() => handleReaction(post.id, "love")}
                          >
                            <Heart
                              className={cn(
                                "h-3.5 w-3.5",
                                userReactions[post.id] === "love" && "fill-current"
                              )}
                            />
                            <span className="text-xs font-medium">
                              Me encanta
                              {post.reactionSummary.loves > 0
                                ? ` (${post.reactionSummary.loves})`
                                : ""}
                            </span>
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            className={cn(
                              "gap-1.5 h-8 px-2.5 rounded-lg tabular-nums",
                              userReactions[post.id] === "fire"
                                ? "text-orange-600 bg-orange-500/10 hover:bg-orange-500/15"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                            onClick={() => handleReaction(post.id, "fire")}
                          >
                            <Flame className="h-3.5 w-3.5" />
                            <span className="text-xs font-medium">
                              Planazo
                              {(post.reactionSummary.fires || 0) > 0
                                ? ` (${post.reactionSummary.fires})`
                                : ""}
                            </span>
                          </Button>

                          <Button
                            variant="ghost"
                            size="sm"
                            className={cn(
                              "gap-1.5 h-8 px-2.5 rounded-lg tabular-nums",
                              userReactions[post.id] === "party"
                                ? "text-amber-600 bg-amber-500/10 hover:bg-amber-500/15"
                                : "text-muted-foreground hover:text-foreground"
                            )}
                            onClick={() => handleReaction(post.id, "party")}
                          >
                            <PartyPopper className="h-3.5 w-3.5" />
                            <span className="text-xs font-medium">
                              ¡Vamos!
                              {(post.reactionSummary.parties || 0) > 0
                                ? ` (${post.reactionSummary.parties})`
                                : ""}
                            </span>
                          </Button>
                        </div>

                        <Button
                          variant="ghost"
                          size="sm"
                          className={cn(
                            "gap-1.5 h-8 rounded-lg tabular-nums",
                            commentsOpen
                              ? "text-foreground bg-muted"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                          onClick={() => toggleComments(post.id)}
                        >
                          <MessageCircle className="h-4 w-4" />
                          <span className="text-xs font-medium">
                            {post.commentCount > 0
                              ? `${post.commentCount} comentario${post.commentCount === 1 ? "" : "s"}`
                              : "Comentar"}
                          </span>
                        </Button>
                      </div>

                      {commentsOpen && (
                        <div className="w-full space-y-3 pt-2 border-t border-border/60">
                          {loadingComments[post.id] ? (
                            <div className="flex justify-center py-4">
                              <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                            </div>
                          ) : comments.length > 0 ? (
                            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
                              {comments.map((comment) => {
                                const isOfficial =
                                  comment.userRole === "admin" ||
                                  comment.userRole === "employee";
                                return (
                                  <div key={comment.id} className="flex gap-2.5">
                                    <Avatar className="h-7 w-7 shrink-0 mt-0.5">
                                      <AvatarFallback
                                        className={cn(
                                          "text-[11px] font-semibold",
                                          isOfficial
                                            ? "bg-primary/15 text-primary"
                                            : "bg-muted"
                                        )}
                                      >
                                        {comment.userName.charAt(0).toUpperCase()}
                                      </AvatarFallback>
                                    </Avatar>
                                    <div
                                      className={cn(
                                        "flex-1 rounded-xl px-3 py-2 border",
                                        isOfficial
                                          ? "bg-primary/[0.06] border-primary/25"
                                          : "bg-muted/50 border-border/50"
                                      )}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-1.5 flex-wrap">
                                          <p className="text-xs font-semibold">
                                            {comment.userName}
                                          </p>
                                          {isOfficial && (
                                            <span className="text-[11px] font-semibold text-primary inline-flex items-center gap-0.5">
                                              <Sparkles className="h-3 w-3" />
                                              Equipo Oficial
                                            </span>
                                          )}
                                        </div>
                                        <p className="text-[11px] text-muted-foreground tabular-nums">
                                          {comment.createdAt &&
                                            format(comment.createdAt, "d MMM, HH:mm", {
                                              locale: es,
                                            })}
                                        </p>
                                      </div>
                                      <p className="text-sm mt-0.5 text-foreground/90 whitespace-pre-wrap">
                                        {comment.content}
                                      </p>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <p className="text-xs text-muted-foreground text-center py-2">
                              Sé el primero en comentar esta publicación.
                            </p>
                          )}

                          {post.commentsEnabled === false ? (
                            <p className="text-xs text-center text-muted-foreground py-1.5">
                              Los comentarios están cerrados en esta publicación.
                            </p>
                          ) : user ? (
                            <div className="flex items-end gap-2">
                              <Textarea
                                placeholder="Escribí un comentario... (Enter para enviar)"
                                value={newComments[post.id] || ""}
                                onChange={(e) =>
                                  setNewComments((prev) => ({
                                    ...prev,
                                    [post.id]: e.target.value,
                                  }))
                                }
                                onKeyDown={(e) => {
                                  if (e.key === "Enter" && !e.shiftKey) {
                                    e.preventDefault();
                                    handleAddComment(post.id);
                                  }
                                }}
                                rows={2}
                                className="min-h-[44px] resize-none text-sm bg-background"
                              />
                              <Button
                                size="icon"
                                className="h-10 w-10 shrink-0"
                                onClick={() => handleAddComment(post.id)}
                                disabled={
                                  submittingComment === post.id ||
                                  !newComments[post.id]?.trim()
                                }
                                aria-label="Enviar comentario"
                              >
                                {submittingComment === post.id ? (
                                  <Loader2 className="h-4 w-4 animate-spin" />
                                ) : (
                                  <Send className="h-4 w-4" />
                                )}
                              </Button>
                            </div>
                          ) : (
                            <p className="text-xs text-center text-muted-foreground py-1">
                              <Link
                                href="/login"
                                className="text-primary font-semibold hover:underline"
                              >
                                Iniciá sesión
                              </Link>{" "}
                              para dejar un comentario, votar encuestas o reaccionar.
                            </p>
                          )}
                        </div>
                      )}
                    </CardFooter>
                  </Card>
                );
              })}
            </div>
          )}

          {!user && posts.length > 0 && (
            <div className="p-5 rounded-2xl border border-border/80 bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold">
                  ¿Querés acceder a encuestas, publicaciones y beneficios exclusivos?
                </p>
                <p className="text-xs text-muted-foreground">
                  Iniciá sesión con tu cuenta de cliente para votar, reclamar descuentos y participar.
                </p>
              </div>
              <Button asChild size="sm" className="shrink-0">
                <Link href="/login">Iniciar Sesión</Link>
              </Button>
            </div>
          )}
        </div>
      </main>

      <Dialog
        open={Boolean(deleteTargetPost)}
        onOpenChange={(open) => {
          if (!open && !isDeletingPost) setDeleteTargetPost(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {deleteTargetPost && (() => {
            const targetBenefit = deleteTargetPost.benefitId
              ? postBenefits[deleteTargetPost.id]
              : undefined;
            const hasLinkedBenefit = Boolean(deleteTargetPost.benefitId);
            return (
              <>
                <DialogHeader>
                  <DialogTitle>
                    {hasLinkedBenefit
                      ? "¿Cómo querés borrar este anuncio de beneficio?"
                      : "¿Eliminar publicación?"}
                  </DialogTitle>
                  <DialogDescription>
                    {hasLinkedBenefit ? (
                      <>
                        Esta publicación está vinculada al beneficio{" "}
                        <span className="font-semibold text-foreground">
                          {targetBenefit ? `“${targetBenefit.title}” (${targetBenefit.code})` : "asociado"}
                        </span>
                        . Elegí si querés borrarla solo de la Comunidad o de Comunidad y Beneficios.
                      </>
                    ) : (
                      "Se eliminará permanentemente de la Comunidad junto con sus comentarios y reacciones."
                    )}
                  </DialogDescription>
                </DialogHeader>

                {hasLinkedBenefit ? (
                  <div className="flex flex-col gap-2.5 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isDeletingPost}
                      onClick={() => handleAdminDeletePost(deleteTargetPost, "community_only")}
                      className="w-full justify-start h-auto py-3 px-4 text-left"
                    >
                      {isDeletingPost ? (
                        <Loader2 className="h-4 w-4 mr-2.5 animate-spin shrink-0" />
                      ) : (
                        <Trash2 className="h-4 w-4 mr-2.5 text-amber-600 shrink-0" />
                      )}
                      <div>
                        <p className="font-semibold text-sm">Borrar solo de la Comunidad</p>
                        <p className="text-xs text-muted-foreground font-normal">
                          Quita el anuncio del feed, pero mantiene el cupón disponible en Beneficios.
                        </p>
                      </div>
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={isDeletingPost}
                      onClick={() => handleAdminDeletePost(deleteTargetPost, "community_and_benefit")}
                      className="w-full justify-start h-auto py-3 px-4 text-left"
                    >
                      {isDeletingPost ? (
                        <Loader2 className="h-4 w-4 mr-2.5 animate-spin shrink-0" />
                      ) : (
                        <Trash2 className="h-4 w-4 mr-2.5 shrink-0" />
                      )}
                      <div>
                        <p className="font-semibold text-sm">Borrar de Comunidad y Beneficios</p>
                        <p className="text-xs text-destructive-foreground/85 font-normal">
                          Elimina el anuncio en Comunidad y también borra permanentemente el beneficio.
                        </p>
                      </div>
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      disabled={isDeletingPost}
                      onClick={() => setDeleteTargetPost(null)}
                      className="w-full mt-1"
                    >
                      Cancelar
                    </Button>
                  </div>
                ) : (
                  <DialogFooter className="gap-2 sm:gap-0">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isDeletingPost}
                      onClick={() => setDeleteTargetPost(null)}
                    >
                      Cancelar
                    </Button>
                    <Button
                      type="button"
                      variant="destructive"
                      disabled={isDeletingPost}
                      onClick={() => handleAdminDeletePost(deleteTargetPost, "community_only")}
                    >
                      {isDeletingPost && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                      Eliminar publicación
                    </Button>
                  </DialogFooter>
                )}
              </>
            );
          })()}
        </DialogContent>
      </Dialog>

      <SiteFooter />
    </div>
  );
}
