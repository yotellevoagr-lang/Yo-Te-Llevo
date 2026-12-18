"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Plus,
  Trash2,
  Edit,
  Eye,
  EyeOff,
  MessageCircle,
  Heart,
  ThumbsUp,
  Flame,
  PartyPopper,
  Loader2,
  Upload,
  X,
  Search,
  LayoutGrid,
  List,
  Gift,
  Video,
  Sparkles,
  Pin,
  PinOff,
  Archive,
  ArchiveRestore,
  BarChart2,
  Compass,
  Share2,
  CopyPlus,
  FileSpreadsheet,
  Send,
  Lock,
  Unlock,
} from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { useAuth } from "@/components/auth/auth-provider";
import {
  getCommunityPosts,
  createCommunityPost,
  updateCommunityPost,
  deleteCommunityPost,
  togglePinCommunityPost,
  toggleArchiveCommunityPost,
  getComments,
  addComment,
  deleteComment,
} from "@/lib/community-services";
import { uploadFileToStorage } from "@/lib/storage-service";
import { deleteBenefit, getAllBenefits } from "@/lib/benefits-services";
import { getAllFromCollection_client } from "@/lib/firestore-services";
import type {
  CommunityPost,
  CommunityPostCategory,
  CommunityComment,
  Benefit,
  Tour,
} from "@/lib/types";
import {
  POST_CATEGORY_LABELS,
  buildPostWhatsAppText,
  computePollResults,
  getTotalPostReactions,
  resolveCommunityPostDeletePlan,
  sortCommunityPosts,
  type CommunityPostDeleteScope,
} from "@/lib/community-benefits-utils";
import { downloadPrettyExcel } from "@/lib/pretty-export";
import { useToast } from "@/hooks/use-toast";
import { AudienceVisibilityBar } from "@/components/admin/audience-visibility-bar";
import { cn } from "@/lib/utils";

type PostFilter = "all" | "pinned" | "with_benefit" | "polls" | "archived";

export default function AdminCommunityPage() {
  const { user } = useAuth();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [filterMode, setFilterMode] = useState<PostFilter>("all");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<CommunityPost | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  // Comments moderation + Official Staff Reply
  const [commentsPost, setCommentsPost] = useState<CommunityPost | null>(null);
  const [commentsList, setCommentsList] = useState<CommunityComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const [staffReply, setStaffReply] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  // Post deletion modal (supports "solo comunidad" vs "comunidad y beneficios")
  const [deleteTargetPost, setDeleteTargetPost] = useState<CommunityPost | null>(null);
  const [isDeletingPost, setIsDeletingPost] = useState(false);

  const { toast } = useToast();

  const [formData, setFormData] = useState({
    title: "",
    content: "",
    category: "novedad" as CommunityPostCategory,
    pinned: false,
    commentsEnabled: true,
    visibility: "public" as "public" | "registered",
    benefitId: "",
    tripId: "",
    hasPoll: false,
    pollQuestion: "",
    pollOptions: ["", ""],
    media: [] as { url: string; type: "image" | "video" }[],
  });
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [mediaPreviews, setMediaPreviews] = useState<{ url: string; type: "image" | "video" }[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [postsData, benefitsData, toursData] = await Promise.all([
        getCommunityPosts({ status: "all", visibility: "all", limitCount: 100 }),
        getAllBenefits(),
        getAllFromCollection_client<Tour>("tours"),
      ]);
      setPosts(sortCommunityPosts(postsData));
      setBenefits(benefitsData);
      setTours(toursData);
    } catch (error) {
      console.error("Error loading data:", error);
      toast({
        title: "Error",
        description: "No se pudieron cargar las publicaciones de comunidad.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const benefitsById = useMemo(
    () => new Map(benefits.map((b) => [b.id, b])),
    [benefits]
  );

  const toursById = useMemo(
    () => new Map(tours.map((t) => [t.id, t])),
    [tours]
  );

  const kpis = useMemo(() => {
    const activePosts = posts.filter((p) => p.status !== "archived");
    const totalReactions = activePosts.reduce(
      (sum, p) => sum + getTotalPostReactions(p.reactionSummary),
      0
    );
    const totalComments = activePosts.reduce((sum, p) => sum + (p.commentCount || 0), 0);
    const pollsAndBenefits = activePosts.filter((p) => Boolean(p.benefitId || p.poll)).length;
    return {
      totalPosts: activePosts.length,
      totalReactions,
      totalComments,
      pollsAndBenefits,
    };
  }, [posts]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortCommunityPosts(
      posts.filter((post) => {
        if (filterMode === "archived") {
          if (post.status !== "archived") return false;
        } else {
          if (post.status === "archived") return false;
          if (filterMode === "pinned" && !post.pinned) return false;
          if (filterMode === "with_benefit" && !post.benefitId) return false;
          if (filterMode === "polls" && !post.poll) return false;
        }
        if (categoryFilter !== "all" && (post.category || "novedad") !== categoryFilter) {
          return false;
        }
        if (!q) return true;
        const benefitTitle = post.benefitId ? benefitsById.get(post.benefitId)?.title || "" : "";
        const tripDest = post.tripId ? toursById.get(post.tripId)?.destination || "" : "";
        const haystack =
          `${post.title || ""} ${post.content} ${post.createdBy.name} ${benefitTitle} ${tripDest}`.toLowerCase();
        return haystack.includes(q);
      })
    );
  }, [posts, filterMode, categoryFilter, searchQuery, benefitsById, toursById]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const validFiles = files.filter(
      (file) => file.type.startsWith("image/") || file.type.startsWith("video/")
    );
    setMediaFiles((prev) => [...prev, ...validFiles]);

    validFiles.forEach((file) => {
      const isVideo = file.type.startsWith("video/");
      const reader = new FileReader();
      reader.onload = (ev) => {
        setMediaPreviews((prev) => [
          ...prev,
          { url: ev.target?.result as string, type: isVideo ? "video" : "image" },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeNewMedia = (index: number) => {
    setMediaFiles((prev) => prev.filter((_, i) => i !== index));
    setMediaPreviews((prev) => prev.filter((_, i) => i !== index));
  };

  const removeExistingMedia = (index: number) => {
    setFormData((prev) => ({
      ...prev,
      media: prev.media.filter((_, i) => i !== index),
    }));
  };

  const openCreateDialog = () => {
    setEditingPost(null);
    setFormData({
      title: "",
      content: "",
      category: "novedad",
      pinned: false,
      commentsEnabled: true,
      visibility: "public",
      benefitId: "",
      tripId: "",
      hasPoll: false,
      pollQuestion: "",
      pollOptions: ["", ""],
      media: [],
    });
    setMediaFiles([]);
    setMediaPreviews([]);
    setIsDialogOpen(true);
  };

  const openEditDialog = (post: CommunityPost) => {
    setEditingPost(post);
    setFormData({
      title: post.title || "",
      content: post.content,
      category: post.category || "novedad",
      pinned: Boolean(post.pinned),
      commentsEnabled: post.commentsEnabled !== false,
      visibility: post.visibility,
      benefitId: post.benefitId || "",
      tripId: post.tripId || "",
      hasPoll: Boolean(post.poll),
      pollQuestion: post.poll?.question || "",
      pollOptions: post.poll?.options?.map((o) => o.label) || ["", ""],
      media: post.media || [],
    });
    setMediaFiles([]);
    setMediaPreviews([]);
    setIsDialogOpen(true);
  };

  const openDuplicateDialog = (post: CommunityPost) => {
    setEditingPost(null);
    setFormData({
      title: post.title ? `${post.title} (Copia)` : "",
      content: post.content,
      category: post.category || "novedad",
      pinned: false,
      commentsEnabled: post.commentsEnabled !== false,
      visibility: post.visibility,
      benefitId: post.benefitId || "",
      tripId: post.tripId || "",
      hasPoll: Boolean(post.poll),
      pollQuestion: post.poll?.question || "",
      pollOptions: post.poll?.options?.map((o) => o.label) || ["", ""],
      media: post.media || [],
    });
    setMediaFiles([]);
    setMediaPreviews([]);
    setIsDialogOpen(true);
  };

  const openCommentsDialog = async (post: CommunityPost) => {
    setCommentsPost(post);
    setStaffReply("");
    setLoadingComments(true);
    try {
      const list = await getComments(post.id);
      setCommentsList(list);
    } catch {
      setCommentsList([]);
      toast({
        title: "Error",
        description: "No se pudieron cargar los comentarios.",
        variant: "destructive",
      });
    } finally {
      setLoadingComments(false);
    }
  };

  const handleStaffReply = async () => {
    if (!commentsPost || !staffReply.trim()) return;
    setSendingReply(true);
    try {
      const actorName = (user as any)?.fullName || (user as any)?.name || "Equipo Yo Te Llevo";
      await addComment(commentsPost.id, {
        content: staffReply.trim(),
        userId: user?.id || "admin",
        userName: actorName,
        userRole: "admin",
      });
      const updated = await getComments(commentsPost.id);
      setCommentsList(updated);
      setStaffReply("");
      setPosts((prev) =>
        prev.map((p) =>
          p.id === commentsPost.id ? { ...p, commentCount: (p.commentCount || 0) + 1 } : p
        )
      );
      toast({ title: "Respuesta oficial publicada" });
    } catch {
      toast({
        title: "Error",
        description: "No se pudo enviar la respuesta.",
        variant: "destructive",
      });
    } finally {
      setSendingReply(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!commentsPost) return;
    setDeletingCommentId(commentId);
    try {
      await deleteComment(commentsPost.id, commentId);
      setCommentsList((prev) => prev.filter((c) => c.id !== commentId));
      setPosts((prev) =>
        prev.map((p) =>
          p.id === commentsPost.id
            ? { ...p, commentCount: Math.max(0, (p.commentCount || 1) - 1) }
            : p
        )
      );
      toast({ title: "Comentario eliminado" });
    } catch {
      toast({
        title: "Error",
        description: "No se pudo eliminar el comentario.",
        variant: "destructive",
      });
    } finally {
      setDeletingCommentId(null);
    }
  };

  const handleTogglePin = async (post: CommunityPost) => {
    const next = !post.pinned;
    try {
      await togglePinCommunityPost(post.id, next);
      setPosts((prev) =>
        sortCommunityPosts(prev.map((p) => (p.id === post.id ? { ...p, pinned: next } : p)))
      );
      toast({ title: next ? "Publicación fijada arriba" : "Publicación desfijada" });
    } catch {
      toast({ title: "Error al fijar", variant: "destructive" });
    }
  };

  const handleToggleArchive = async (post: CommunityPost) => {
    const archive = post.status !== "archived";
    try {
      await toggleArchiveCommunityPost(post.id, archive);
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, status: archive ? "archived" : "active" } : p))
      );
      toast({ title: archive ? "Publicación archivada" : "Publicación restaurada" });
    } catch {
      toast({ title: "Error al archivar", variant: "destructive" });
    }
  };

  const handleToggleCommentsLock = async (post: CommunityPost) => {
    const nextEnabled = post.commentsEnabled === false;
    try {
      await updateCommunityPost(post.id, { commentsEnabled: nextEnabled });
      setPosts((prev) =>
        prev.map((p) => (p.id === post.id ? { ...p, commentsEnabled: nextEnabled } : p))
      );
      toast({ title: nextEnabled ? "Comentarios habilitados" : "Comentarios cerrados" });
    } catch {
      toast({ title: "Error al actualizar comentarios", variant: "destructive" });
    }
  };

  const handleShareWhatsApp = async (post: CommunityPost) => {
    const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/community` : "";
    const text = buildPostWhatsAppText(post, "YO TE LLEVO", shareUrl);
    try {
      await navigator.clipboard.writeText(text);
      toast({
        title: "Texto copiado para WhatsApp",
        description: "Listo para difundir en tus canales.",
      });
    } catch {
      toast({ title: "No se pudo copiar", variant: "destructive" });
    }
  };

  const handleExportExcel = () => {
    downloadPrettyExcel(`comunidad-${format(new Date(), "yyyy-MM-dd")}`, [
      {
        name: "Comunidad",
        title: "Publicaciones e Interacciones de Comunidad",
        subtitle: `Mostrando ${filteredPosts.length} publicaciones`,
        kpis: [
          { label: "Activas", value: String(kpis.totalPosts), tone: "info" },
          { label: "Reacciones", value: String(kpis.totalReactions), tone: "success" },
          { label: "Comentarios", value: String(kpis.totalComments), tone: "neutral" },
          { label: "Encuestas/Cupones", value: String(kpis.pollsAndBenefits), tone: "warning" },
        ],
        columns: [
          { key: "title", header: "Título", minWidth: 26 },
          { key: "category", header: "Categoría", minWidth: 16 },
          { key: "author", header: "Autor", minWidth: 18 },
          { key: "visibility", header: "Audiencia", minWidth: 14 },
          { key: "reactions", header: "Reacciones", align: "right", format: "integer", minWidth: 12 },
          { key: "comments", header: "Comentarios", align: "right", format: "integer", minWidth: 12 },
          { key: "pollVotes", header: "Votos Encuesta", align: "right", format: "integer", minWidth: 14 },
          { key: "createdAt", header: "Fecha", format: "date", minWidth: 14 },
        ],
        rows: filteredPosts.map((p) => ({
          title: p.title || p.content.slice(0, 50),
          category: POST_CATEGORY_LABELS[p.category || "novedad"],
          author: p.createdBy.name,
          visibility: p.visibility === "public" ? "Público" : "Solo clientes",
          reactions: getTotalPostReactions(p.reactionSummary),
          comments: p.commentCount || 0,
          pollVotes: p.poll ? computePollResults(p.poll).totalVotes : 0,
          createdAt: p.createdAt ? format(p.createdAt, "dd/MM/yyyy") : "—",
        })),
      },
    ]);
    toast({ title: "Excel exportado correctamente" });
  };

  const handleSubmit = async () => {
    if (!formData.content.trim()) {
      toast({
        title: "Falta contenido",
        description: "Escribí el texto de la publicación.",
        variant: "destructive",
      });
      return;
    }

    const cleanPollOptions = formData.pollOptions.map((o) => o.trim()).filter(Boolean);
    if (formData.hasPoll && (!formData.pollQuestion.trim() || cleanPollOptions.length < 2)) {
      toast({
        title: "Encuesta incompleta",
        description: "Escribí la pregunta y al menos 2 opciones válidas.",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    try {
      const uploadedMedia: { url: string; type: "image" | "video" }[] = [...formData.media];

      for (const file of mediaFiles) {
        const isVideo = file.type.startsWith("video/");
        const url = await uploadFileToStorage(file, `community/${Date.now()}_${file.name}`);
        uploadedMedia.push({ url, type: isVideo ? "video" : "image" });
      }

      const pollPayload = formData.hasPoll
        ? {
            question: formData.pollQuestion.trim(),
            options: cleanPollOptions.map((label, idx) => {
              const existing = editingPost?.poll?.options?.[idx];
              return {
                id: existing?.id || `opt_${idx + 1}`,
                label,
                votes: existing && existing.label === label ? existing.votes : 0,
              };
            }),
            totalVotes: editingPost?.poll
              ? editingPost.poll.options.reduce((s, o) => s + (o.votes || 0), 0)
              : 0,
          }
        : null;

      if (editingPost) {
        await updateCommunityPost(editingPost.id, {
          title: formData.title || undefined,
          content: formData.content,
          category: formData.category,
          pinned: formData.pinned,
          commentsEnabled: formData.commentsEnabled,
          visibility: formData.visibility,
          benefitId: formData.benefitId || undefined,
          tripId: formData.tripId || undefined,
          poll: pollPayload,
          media: uploadedMedia.length > 0 ? uploadedMedia : undefined,
        });
        toast({ title: "Publicación actualizada" });
      } else {
        await createCommunityPost({
          title: formData.title || undefined,
          content: formData.content,
          category: formData.category,
          pinned: formData.pinned,
          commentsEnabled: formData.commentsEnabled,
          visibility: formData.visibility,
          benefitId: formData.benefitId || undefined,
          tripId: formData.tripId || undefined,
          poll: pollPayload,
          media: uploadedMedia.length > 0 ? uploadedMedia : undefined,
          status: "active",
          createdBy: {
            uid: user?.id || "",
            role: "admin",
            name: (user as any)?.fullName || (user as any)?.name || "Administrador",
          },
        });
        toast({ title: "Publicación creada" });
      }

      setIsDialogOpen(false);
      await loadData();
    } catch (error) {
      console.error("Error saving post:", error);
      toast({
        title: "Error",
        description: "No se pudo guardar la publicación.",
        variant: "destructive",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (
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
        // Delete the benefit (cascades to all community posts linked to it) + ensure this post is deleted
        await deleteBenefit(plan.targetBenefitId);
        try {
          await deleteCommunityPost(post.id);
        } catch {
          // Already removed by cascade
        }
        toast({
          title: "Eliminado de Comunidad y Beneficios",
          description: "Se eliminó el anuncio en la comunidad y también el beneficio asociado.",
        });
      } else {
        await deleteCommunityPost(post.id);
        toast({
          title: "Eliminado de la Comunidad",
          description: post.benefitId
            ? "Se quitó el anuncio de la comunidad. El beneficio sigue activo en la sección Beneficios."
            : "La publicación fue eliminada permanentemente.",
        });
      }

      setDeleteTargetPost(null);
      await loadData();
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

  const previewBenefit = formData.benefitId ? benefitsById.get(formData.benefitId) : undefined;
  const previewTrip = formData.tripId ? toursById.get(formData.tripId) : undefined;
  const allPreviewMedia = [...formData.media, ...mediaPreviews];

  if (loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-headline">Comunidad</h1>
          <p className="text-sm text-muted-foreground">
            Publicá novedades, encuestas interactivas, salidas vinculadas, beneficios y respondé como equipo oficial.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={handleExportExcel}>
            <FileSpreadsheet className="h-4 w-4 mr-1.5" />
            Exportar Excel
          </Button>
          <Button size="sm" onClick={openCreateDialog}>
            <Plus className="h-4 w-4 mr-1.5" />
            Nueva Publicación
          </Button>
        </div>
      </div>

      {/* Audience Visibility Controls (Clients + Employees) */}
      <AudienceVisibilityBar feature="community" />

      {/* Compact KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Publicaciones activas</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{kpis.totalPosts}</p>
          </CardContent>
        </Card>
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Reacciones totales</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{kpis.totalReactions}</p>
          </CardContent>
        </Card>
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Comentarios</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{kpis.totalComments}</p>
          </CardContent>
        </Card>
        <Card className="border-border/80">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Encuestas y cupones</p>
            <p className="text-2xl font-bold tabular-nums mt-1">{kpis.pollsAndBenefits}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filter & View Bar */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5 flex-1">
          <div className="relative flex-1 max-w-sm">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar publicación, destino o cupón..."
              className="pl-9 h-9 bg-card"
            />
          </div>

          <Select value={categoryFilter} onValueChange={setCategoryFilter}>
            <SelectTrigger className="w-full sm:w-[175px] h-9 bg-card text-xs">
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

          <div className="inline-flex items-center p-1 rounded-lg bg-muted/60 border border-border/60 overflow-x-auto">
            {(
              [
                { key: "all", label: "Activas" },
                { key: "pinned", label: "Fijadas" },
                { key: "with_benefit", label: "Con cupón" },
                { key: "polls", label: "Encuestas" },
                { key: "archived", label: "Archivadas" },
              ] as const
            ).map(({ key, label }) => (
              <button
                key={key}
                type="button"
                onClick={() => setFilterMode(key)}
                className={cn(
                  "px-3 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap",
                  filterMode === key
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="inline-flex items-center p-1 rounded-lg bg-muted/60 border border-border/60 self-start xl:self-auto">
          <button
            type="button"
            onClick={() => setViewMode("cards")}
            className={cn(
              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium",
              viewMode === "cards"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            Tarjetas
          </button>
          <button
            type="button"
            onClick={() => setViewMode("table")}
            className={cn(
              "inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-xs font-medium",
              viewMode === "table"
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground"
            )}
          >
            <List className="h-3.5 w-3.5" />
            Tabla
          </button>
        </div>
      </div>

      {/* Posts Content */}
      {filteredPosts.length === 0 ? (
        <Card className="border-border/80">
          <CardContent className="py-14 text-center space-y-3">
            <MessageCircle className="h-11 w-11 mx-auto text-muted-foreground/40" />
            <div className="space-y-1">
              <p className="font-semibold">
                {posts.length === 0
                  ? "Todavía no creaste publicaciones"
                  : "No hay publicaciones que coincidan con este filtro"}
              </p>
              <p className="text-sm text-muted-foreground">
                Compartí novedades, encuestas de destinos, salidas o cupones con tus clientes.
              </p>
            </div>
            {posts.length === 0 && (
              <Button size="sm" onClick={openCreateDialog}>
                <Plus className="h-4 w-4 mr-1.5" />
                Crear primera publicación
              </Button>
            )}
          </CardContent>
        </Card>
      ) : viewMode === "cards" ? (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPosts.map((post) => {
            const linkedBenefit = post.benefitId ? benefitsById.get(post.benefitId) : undefined;
            const linkedTrip = post.tripId ? toursById.get(post.tripId) : undefined;
            const firstMedia = post.media?.[0];
            const pollSummary = post.poll ? computePollResults(post.poll) : null;

            return (
              <Card
                key={post.id}
                className="border-border/80 overflow-hidden flex flex-col justify-between"
              >
                <div>
                  {firstMedia && (
                    <div className="relative aspect-[16/9] bg-muted border-b border-border/60 overflow-hidden">
                      {firstMedia.type === "image" ? (
                        <img
                          src={firstMedia.url}
                          alt={post.title || "Media"}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-muted-foreground bg-muted">
                          <Video className="h-8 w-8" />
                        </div>
                      )}
                      {post.media && post.media.length > 1 && (
                        <span className="absolute bottom-2 right-2 px-2 py-0.5 rounded bg-black/70 text-white text-[11px] font-medium tabular-nums">
                          +{post.media.length - 1} más
                        </span>
                      )}
                    </div>
                  )}

                  <CardContent className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                      <div className="flex items-center gap-1.5 truncate">
                        {post.pinned && <Pin className="h-3 w-3 text-primary shrink-0" />}
                        <span className="font-semibold text-primary shrink-0">
                          {POST_CATEGORY_LABELS[post.category || "novedad"]}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{post.createdBy.name}</span>
                      </div>
                      <span className="inline-flex items-center gap-1 shrink-0">
                        {post.visibility === "public" ? (
                          <>
                            <Eye className="h-3 w-3 text-emerald-600" />
                            Público
                          </>
                        ) : (
                          <>
                            <EyeOff className="h-3 w-3 text-amber-600" />
                            Clientes
                          </>
                        )}
                      </span>
                    </div>

                    <div className="space-y-1">
                      {post.title && (
                        <h3 className="font-semibold text-base line-clamp-1">{post.title}</h3>
                      )}
                      <p className="text-sm text-muted-foreground line-clamp-3 whitespace-pre-wrap">
                        {post.content}
                      </p>
                    </div>

                    {pollSummary && post.poll && (
                      <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1 font-medium text-foreground truncate">
                            <BarChart2 className="h-3.5 w-3.5 text-primary shrink-0" />
                            {post.poll.question}
                          </span>
                          <span className="text-muted-foreground tabular-nums shrink-0">
                            {pollSummary.totalVotes} voto{pollSummary.totalVotes === 1 ? "" : "s"}
                          </span>
                        </div>
                      </div>
                    )}

                    {linkedTrip && (
                      <div className="px-3 py-2 rounded-lg bg-muted/40 border border-border/60 flex items-center gap-2 text-xs">
                        <Compass className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span className="font-medium truncate">{linkedTrip.destination}</span>
                        {linkedTrip.price && (
                          <span className="ml-auto font-semibold tabular-nums shrink-0">
                            ${Number(linkedTrip.price).toLocaleString("es-AR")}
                          </span>
                        )}
                      </div>
                    )}

                    {linkedBenefit && (
                      <div className="px-3 py-2 rounded-lg bg-primary/[0.06] border border-primary/20 flex items-center gap-2 text-xs">
                        <Gift className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span className="font-medium truncate">{linkedBenefit.title}</span>
                        <span className="font-mono text-muted-foreground ml-auto shrink-0">
                          {linkedBenefit.code}
                        </span>
                      </div>
                    )}
                  </CardContent>
                </div>

                <div className="px-4 py-3 border-t border-border/60 flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2.5 text-muted-foreground tabular-nums">
                    <span className="inline-flex items-center gap-1" title="Me gusta">
                      <ThumbsUp className="h-3.5 w-3.5" />
                      {post.reactionSummary.likes}
                    </span>
                    <span className="inline-flex items-center gap-1" title="Me encanta">
                      <Heart className="h-3.5 w-3.5 text-rose-500" />
                      {post.reactionSummary.loves}
                    </span>
                    {(post.reactionSummary.fires || 0) > 0 && (
                      <span className="inline-flex items-center gap-1" title="¡Qué planazo!">
                        <Flame className="h-3.5 w-3.5 text-orange-500" />
                        {post.reactionSummary.fires}
                      </span>
                    )}
                    {(post.reactionSummary.parties || 0) > 0 && (
                      <span className="inline-flex items-center gap-1" title="¡Vamos!">
                        <PartyPopper className="h-3.5 w-3.5 text-amber-500" />
                        {post.reactionSummary.parties}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={() => openCommentsDialog(post)}
                      className="inline-flex items-center gap-1 hover:text-primary transition-colors font-medium"
                    >
                      <MessageCircle className="h-3.5 w-3.5" />
                      {post.commentCount}
                    </button>
                  </div>

                  <div className="flex items-center gap-0.5">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => handleTogglePin(post)}
                      title={post.pinned ? "Desfijar" : "Fijar arriba"}
                      aria-label={post.pinned ? "Desfijar publicación" : "Fijar publicación"}
                    >
                      {post.pinned ? (
                        <PinOff className="h-3.5 w-3.5 text-primary" />
                      ) : (
                        <Pin className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => handleToggleCommentsLock(post)}
                      title={post.commentsEnabled === false ? "Habilitar comentarios" : "Cerrar comentarios"}
                      aria-label="Alternar comentarios"
                    >
                      {post.commentsEnabled === false ? (
                        <Lock className="h-3.5 w-3.5 text-amber-600" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => handleShareWhatsApp(post)}
                      title="Copiar para WhatsApp"
                      aria-label="Copiar para WhatsApp"
                    >
                      <Share2 className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => openDuplicateDialog(post)}
                      title="Duplicar"
                      aria-label="Duplicar publicación"
                    >
                      <CopyPlus className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => handleToggleArchive(post)}
                      title={post.status === "archived" ? "Restaurar" : "Archivar"}
                      aria-label={post.status === "archived" ? "Restaurar publicación" : "Archivar publicación"}
                    >
                      {post.status === "archived" ? (
                        <ArchiveRestore className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Archive className="h-3.5 w-3.5" />
                      )}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7"
                      onClick={() => openEditDialog(post)}
                      aria-label="Editar publicación"
                    >
                      <Edit className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive hover:text-destructive"
                      onClick={() => setDeleteTargetPost(post)}
                      aria-label="Eliminar publicación"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      ) : (
        <Card className="border-border/80">
          <CardContent className="p-0 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Publicación</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Extras</TableHead>
                  <TableHead>Interacción</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPosts.map((post) => {
                  const linkedBenefit = post.benefitId
                    ? benefitsById.get(post.benefitId)
                    : undefined;
                  const linkedTrip = post.tripId ? toursById.get(post.tripId) : undefined;
                  return (
                    <TableRow key={post.id}>
                      <TableCell className="max-w-[300px]">
                        <div className="flex items-center gap-1.5">
                          {post.pinned && <Pin className="h-3 w-3 text-primary shrink-0" />}
                          <p className="font-medium truncate">{post.title || "Sin título"}</p>
                        </div>
                        <p className="text-xs text-muted-foreground truncate">{post.content}</p>
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {POST_CATEGORY_LABELS[post.category || "novedad"]}
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {[
                          linkedBenefit ? `Cupón ${linkedBenefit.code}` : "",
                          linkedTrip ? linkedTrip.destination : "",
                          post.poll ? `Encuesta (${computePollResults(post.poll).totalVotes})` : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </TableCell>
                      <TableCell className="tabular-nums text-xs">
                        <div className="flex items-center gap-3">
                          <span>{getTotalPostReactions(post.reactionSummary)} reac.</span>
                          <button
                            type="button"
                            onClick={() => openCommentsDialog(post)}
                            className="inline-flex items-center gap-1 text-primary hover:underline"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                            {post.commentCount}
                          </button>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                        {post.createdAt && format(post.createdAt, "dd/MM/yyyy", { locale: es })}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex items-center gap-0.5">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => handleTogglePin(post)}
                            aria-label="Fijar"
                          >
                            <Pin className={cn("h-4 w-4", post.pinned && "text-primary")} />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => openEditDialog(post)}
                            aria-label="Editar"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive"
                            onClick={() => setDeleteTargetPost(post)}
                            aria-label="Eliminar"
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {/* Delete Post Dialog (with Benefit Cascade Choice) */}
      <Dialog
        open={Boolean(deleteTargetPost)}
        onOpenChange={(open) => {
          if (!open && !isDeletingPost) setDeleteTargetPost(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          {deleteTargetPost && (() => {
            const targetBenefit = deleteTargetPost.benefitId
              ? benefitsById.get(deleteTargetPost.benefitId)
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
                        . Elegí si querés quitarla solo de la Comunidad o borrarla de Comunidad y Beneficios.
                      </>
                    ) : (
                      "Se eliminará permanentemente junto con sus comentarios, votos y reacciones."
                    )}
                  </DialogDescription>
                </DialogHeader>

                {hasLinkedBenefit ? (
                  <div className="flex flex-col gap-2.5 pt-2">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={isDeletingPost}
                      onClick={() => handleDelete(deleteTargetPost, "community_only")}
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
                      onClick={() => handleDelete(deleteTargetPost, "community_and_benefit")}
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
                      onClick={() => handleDelete(deleteTargetPost, "community_only")}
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

      {/* Create / Edit Post Dialog with Polls, Linked Trip, Linked Benefit & Live Preview */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-4xl max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingPost ? "Editar Publicación" : "Nueva Publicación"}
            </DialogTitle>
            <DialogDescription>
              Redactá el anuncio, sumá una encuesta o vinculá un viaje y beneficio.
            </DialogDescription>
          </DialogHeader>

          <div className="grid md:grid-cols-2 gap-6 py-2">
            {/* Form Column */}
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Categoría</Label>
                  <Select
                    value={formData.category}
                    onValueChange={(v) =>
                      setFormData((prev) => ({
                        ...prev,
                        category: v as CommunityPostCategory,
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(POST_CATEGORY_LABELS).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Audiencia del post</Label>
                  <Select
                    value={formData.visibility}
                    onValueChange={(v) =>
                      setFormData((prev) => ({
                        ...prev,
                        visibility: v as "public" | "registered",
                      }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="public">Público (todos)</SelectItem>
                      <SelectItem value="registered">Solo clientes con cuenta</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="post-title">Título (opcional)</Label>
                <Input
                  id="post-title"
                  value={formData.title}
                  onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                  placeholder="Ej: ¡Nueva salida a Bariloche!"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="post-content">Contenido *</Label>
                <Textarea
                  id="post-content"
                  value={formData.content}
                  onChange={(e) => setFormData((prev) => ({ ...prev, content: e.target.value }))}
                  placeholder="Contá la novedad, promoción o fechas importantes..."
                  rows={4}
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label>Vincular viaje</Label>
                  <Select
                    value={formData.tripId || "none"}
                    onValueChange={(v) =>
                      setFormData((prev) => ({ ...prev, tripId: v === "none" ? "" : v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Sin viaje" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Ninguno</SelectItem>
                      {tours.slice(0, 60).map((tour) => (
                        <SelectItem key={tour.id} value={tour.id}>
                          {tour.destination}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label>Vincular beneficio</Label>
                  <Select
                    value={formData.benefitId || "none"}
                    onValueChange={(v) =>
                      setFormData((prev) => ({ ...prev, benefitId: v === "none" ? "" : v }))
                    }
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Sin beneficio" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Ninguno</SelectItem>
                      {benefits
                        .filter((b) => b.status === "active")
                        .map((benefit) => (
                          <SelectItem key={benefit.id} value={benefit.id}>
                            {benefit.title} ({benefit.code})
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Interactive Poll Builder */}
              <div className="rounded-lg border border-border/70 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BarChart2 className="h-4 w-4 text-primary" />
                    <span className="text-sm font-medium">Encuesta interactiva</span>
                  </div>
                  <Switch
                    checked={formData.hasPoll}
                    onCheckedChange={(v) =>
                      setFormData((p) => ({
                        ...p,
                        hasPoll: v,
                        category: v ? "encuesta" : p.category,
                      }))
                    }
                  />
                </div>

                {formData.hasPoll && (
                  <div className="space-y-2.5 pt-1">
                    <Input
                      value={formData.pollQuestion}
                      onChange={(e) =>
                        setFormData((p) => ({ ...p, pollQuestion: e.target.value }))
                      }
                      placeholder="Ej: ¿Qué destino preferís para el próximo feriado?"
                      className="h-8 text-xs"
                    />
                    <div className="space-y-1.5">
                      {formData.pollOptions.map((opt, idx) => (
                        <div key={idx} className="flex items-center gap-1.5">
                          <Input
                            value={opt}
                            onChange={(e) =>
                              setFormData((p) => ({
                                ...p,
                                pollOptions: p.pollOptions.map((o, i) =>
                                  i === idx ? e.target.value : o
                                ),
                              }))
                            }
                            placeholder={`Opción ${idx + 1}`}
                            className="h-8 text-xs"
                          />
                          {formData.pollOptions.length > 2 && (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className="h-8 w-8 shrink-0"
                              onClick={() =>
                                setFormData((p) => ({
                                  ...p,
                                  pollOptions: p.pollOptions.filter((_, i) => i !== idx),
                                }))
                              }
                            >
                              <X className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>
                    {formData.pollOptions.length < 6 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() =>
                          setFormData((p) => ({ ...p, pollOptions: [...p.pollOptions, ""] }))
                        }
                      >
                        <Plus className="h-3 w-3 mr-1" />
                        Agregar opción
                      </Button>
                    )}
                  </div>
                )}
              </div>

              {/* Pin & Comments toggles */}
              <div className="grid grid-cols-2 gap-3">
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                  <Label className="text-xs cursor-pointer">Fijar arriba</Label>
                  <Switch
                    checked={formData.pinned}
                    onCheckedChange={(v) => setFormData((p) => ({ ...p, pinned: v }))}
                  />
                </div>
                <div className="flex items-center justify-between rounded-lg border border-border/70 px-3 py-2">
                  <Label className="text-xs cursor-pointer">Comentarios</Label>
                  <Switch
                    checked={formData.commentsEnabled}
                    onCheckedChange={(v) => setFormData((p) => ({ ...p, commentsEnabled: v }))}
                  />
                </div>
              </div>

              {/* Media uploader */}
              <div className="space-y-2">
                <Label>Fotos o videos</Label>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleFileChange}
                  accept="image/*,video/*"
                  multiple
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                  className="w-full"
                >
                  <Upload className="h-4 w-4 mr-2" />
                  Subir imágenes o videos
                </Button>

                {allPreviewMedia.length > 0 && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {formData.media.map((item, idx) => (
                      <div key={`ex-${idx}`} className="relative group rounded-lg overflow-hidden border">
                        {item.type === "image" ? (
                          <img
                            src={item.url}
                            alt=""
                            referrerPolicy="no-referrer"
                            className="w-full h-20 object-cover"
                          />
                        ) : (
                          <div className="w-full h-20 bg-muted flex items-center justify-center">
                            <Video className="h-5 w-5 text-muted-foreground" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => removeExistingMedia(idx)}
                          className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-0.5"
                          aria-label="Quitar archivo"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                    {mediaPreviews.map((item, idx) => (
                      <div key={`new-${idx}`} className="relative group rounded-lg overflow-hidden border">
                        {item.type === "image" ? (
                          <img src={item.url} alt="" className="w-full h-20 object-cover" />
                        ) : (
                          <div className="w-full h-20 bg-muted flex items-center justify-center">
                            <Video className="h-5 w-5 text-muted-foreground" />
                          </div>
                        )}
                        <button
                          type="button"
                          onClick={() => removeNewMedia(idx)}
                          className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-0.5"
                          aria-label="Quitar vista previa"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Live Client Preview Column */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Sparkles className="h-3.5 w-3.5 text-primary" />
                Vista previa para clientes
              </p>
              <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-3">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <div className="flex items-center gap-1.5">
                    {formData.pinned && <Pin className="h-3 w-3 text-primary" />}
                    <span className="font-semibold text-foreground">
                      {(user as any)?.fullName || (user as any)?.name || "Administrador"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="text-primary font-medium">
                      {POST_CATEGORY_LABELS[formData.category]}
                    </span>
                  </div>
                  <span>{formData.visibility === "public" ? "Público" : "Solo clientes"}</span>
                </div>

                {formData.title && (
                  <p className="font-bold text-base leading-snug">{formData.title}</p>
                )}
                <p className="text-sm whitespace-pre-wrap text-foreground/85 min-h-[44px]">
                  {formData.content || "Tu publicación aparecerá acá mientras escribís..."}
                </p>

                {allPreviewMedia[0] && allPreviewMedia[0].type === "image" && (
                  <img
                    src={allPreviewMedia[0].url}
                    alt="Preview"
                    referrerPolicy="no-referrer"
                    className="w-full h-36 object-cover rounded-lg border"
                  />
                )}

                {formData.hasPoll && (
                  <div className="rounded-lg border border-border/70 bg-background p-3 space-y-2">
                    <p className="text-xs font-semibold">
                      {formData.pollQuestion || "Pregunta de tu encuesta"}
                    </p>
                    <div className="space-y-1.5">
                      {formData.pollOptions.map((opt, idx) => (
                        <div
                          key={idx}
                          className="px-2.5 py-1.5 rounded-md border border-border/60 text-xs text-muted-foreground"
                        >
                          {opt || `Opción ${idx + 1}`}
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {previewTrip && (
                  <div className="rounded-lg p-3 border border-border/80 bg-background flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-primary">Viaje vinculado</p>
                      <p className="text-xs font-semibold truncate">{previewTrip.destination}</p>
                    </div>
                    <span className="text-xs font-semibold text-primary shrink-0">
                      Ver viaje
                    </span>
                  </div>
                )}

                {previewBenefit && (
                  <div className="rounded-lg p-3 border border-primary/25 bg-primary/[0.06] flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-primary truncate">
                        {previewBenefit.title}
                      </p>
                      <p className="text-[11px] text-muted-foreground tabular-nums">
                        {previewBenefit.discountType === "percentage"
                          ? `${previewBenefit.discountValue}% de descuento`
                          : `$${previewBenefit.discountValue.toLocaleString("es-AR")} de descuento`}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold text-primary shrink-0">
                      Reclamar
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSubmit} disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Guardando...
                </>
              ) : editingPost ? (
                "Guardar Cambios"
              ) : (
                "Publicar"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Comments Moderation & Official Staff Reply Dialog */}
      <Dialog open={!!commentsPost} onOpenChange={() => setCommentsPost(null)}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Comentarios y Respuesta Oficial</DialogTitle>
            <DialogDescription className="truncate">
              {commentsPost?.title || commentsPost?.content}
            </DialogDescription>
          </DialogHeader>

          {loadingComments ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
            </div>
          ) : commentsList.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">
              Esta publicación todavía no tiene comentarios.
            </p>
          ) : (
            <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
              {commentsList.map((comment) => {
                const isOfficial =
                  comment.userRole === "admin" || comment.userRole === "employee";
                return (
                  <div
                    key={comment.id}
                    className={cn(
                      "p-3 rounded-lg border flex items-start justify-between gap-3",
                      isOfficial
                        ? "border-primary/30 bg-primary/[0.05]"
                        : "border-border/70 bg-muted/20"
                    )}
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 text-xs flex-wrap">
                        <span className="font-semibold">{comment.userName}</span>
                        {isOfficial && (
                          <span className="text-[11px] font-semibold text-primary">
                            Equipo Oficial
                          </span>
                        )}
                        <span className="text-muted-foreground tabular-nums">
                          {comment.createdAt &&
                            format(comment.createdAt, "dd/MM/yyyy HH:mm", { locale: es })}
                        </span>
                      </div>
                      <p className="text-sm whitespace-pre-wrap">{comment.content}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive shrink-0"
                      disabled={deletingCommentId === comment.id}
                      onClick={() => handleDeleteComment(comment.id)}
                      aria-label="Eliminar comentario"
                    >
                      {deletingCommentId === comment.id ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Trash2 className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {/* Official Staff Reply Box */}
          <div className="pt-3 border-t border-border/60 space-y-2">
            <Label className="text-xs">Responder como Equipo Oficial</Label>
            <div className="flex items-end gap-2">
              <Textarea
                value={staffReply}
                onChange={(e) => setStaffReply(e.target.value)}
                placeholder="Escribí una respuesta visible para todos los clientes..."
                rows={2}
                className="text-sm resize-none"
              />
              <Button
                size="icon"
                className="h-10 w-10 shrink-0"
                disabled={sendingReply || !staffReply.trim()}
                onClick={handleStaffReply}
                aria-label="Enviar respuesta oficial"
              >
                {sendingReply ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
