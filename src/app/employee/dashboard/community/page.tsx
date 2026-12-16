"use client";

import { useState, useEffect, useRef, useMemo } from "react";
import Link from "next/link";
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
  Video,
  Eye,
  EyeOff,
  MessageCircle,
  Loader2,
  Upload,
  X,
  Lock,
  ArrowLeft,
  Search,
  Pin,
  PinOff,
  BarChart2,
  Share2,
  Send,
} from "lucide-react";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { useAuth } from "@/components/auth/auth-provider";
import { useFeatureVisibility } from "@/hooks/use-feature-visibility";
import {
  getCommunityPosts,
  createCommunityPost,
  updateCommunityPost,
  deleteCommunityPost,
  togglePinCommunityPost,
  getComments,
  addComment,
  deleteComment,
} from "@/lib/community-services";
import { getAllBenefits } from "@/lib/benefits-services";
import { getAllFromCollection_client } from "@/lib/firestore-services";
import { uploadFileToStorage } from "@/lib/storage-service";
import type {
  Benefit,
  CommunityComment,
  CommunityPost,
  CommunityPostCategory,
  Tour,
} from "@/lib/types";
import {
  POST_CATEGORY_LABELS,
  buildPostWhatsAppText,
  computePollResults,
  getTotalPostReactions,
  sortCommunityPosts,
} from "@/lib/community-benefits-utils";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

export default function EmployeeCommunityPage() {
  const { user, userRole } = useAuth();
  const { visibility, loaded: visLoaded } = useFeatureVisibility();
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [benefits, setBenefits] = useState<Benefit[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<string>("all");

  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<CommunityPost | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const [commentsPost, setCommentsPost] = useState<CommunityPost | null>(null);
  const [commentsList, setCommentsList] = useState<CommunityComment[]>([]);
  const [loadingComments, setLoadingComments] = useState(false);
  const [staffReply, setStaffReply] = useState("");
  const [sendingReply, setSendingReply] = useState(false);

  const { toast } = useToast();

  const [formData, setFormData] = useState({
    title: "",
    content: "",
    category: "novedad" as CommunityPostCategory,
    pinned: false,
    commentsEnabled: true,
    visibility: "public" as "public" | "registered",
    tripId: "",
    benefitId: "",
    hasPoll: false,
    pollQuestion: "",
    pollOptions: ["", ""],
    media: [] as { url: string; type: "image" | "video" }[],
  });
  const [mediaFiles, setMediaFiles] = useState<File[]>([]);
  const [mediaPreviews, setMediaPreviews] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isCommunityAllowed = visibility.communityEmployees || userRole === "admin";

  useEffect(() => {
    if (visLoaded && isCommunityAllowed) {
      loadData();
    } else if (visLoaded) {
      setLoading(false);
    }
  }, [visLoaded, isCommunityAllowed]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [postsData, toursData, benefitsData] = await Promise.all([
        getCommunityPosts({ status: "active", visibility: "all", limitCount: 80 }),
        getAllFromCollection_client<Tour>("tours").catch(() => [] as Tour[]),
        getAllBenefits().catch(() => [] as Benefit[]),
      ]);
      setPosts(sortCommunityPosts(postsData));
      setTours(toursData);
      setBenefits(benefitsData);
    } catch (error) {
      console.error("Error loading data:", error);
      toast({
        title: "Error",
        description: "No se pudieron cargar las publicaciones.",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const toursById = useMemo(() => new Map(tours.map((t) => [t.id, t])), [tours]);
  const benefitsById = useMemo(() => new Map(benefits.map((b) => [b.id, b])), [benefits]);

  const filteredPosts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return sortCommunityPosts(
      posts.filter((p) => {
        if (categoryFilter !== "all" && (p.category || "novedad") !== categoryFilter) return false;
        if (!q) return true;
        return `${p.title || ""} ${p.content} ${p.createdBy.name}`.toLowerCase().includes(q);
      })
    );
  }, [posts, searchQuery, categoryFilter]);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const newFiles = files.filter(
      (file) => file.type.startsWith("image/") || file.type.startsWith("video/")
    );
    setMediaFiles((prev) => [...prev, ...newFiles]);

    newFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (ev) => {
        setMediaPreviews((prev) => [...prev, ev.target?.result as string]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeMedia = (index: number) => {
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
      tripId: "",
      benefitId: "",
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
      tripId: post.tripId || "",
      benefitId: post.benefitId || "",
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
    } finally {
      setLoadingComments(false);
    }
  };

  const handleStaffReply = async () => {
    if (!commentsPost || !staffReply.trim()) return;
    setSendingReply(true);
    try {
      const actorName = (user as any)?.name || (user as any)?.fullName || "Equipo Yo Te Llevo";
      await addComment(commentsPost.id, {
        content: staffReply.trim(),
        userId: user?.id || "employee",
        userName: actorName,
        userRole: "employee",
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
      toast({ title: "No se pudo responder", variant: "destructive" });
    } finally {
      setSendingReply(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!commentsPost) return;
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
      toast({ title: "Error al eliminar", variant: "destructive" });
    }
  };

  const handleTogglePin = async (post: CommunityPost) => {
    const next = !post.pinned;
    try {
      await togglePinCommunityPost(post.id, next);
      setPosts((prev) =>
        sortCommunityPosts(prev.map((p) => (p.id === post.id ? { ...p, pinned: next } : p)))
      );
      toast({ title: next ? "Publicación fijada" : "Publicación desfijada" });
    } catch {
      toast({ title: "Error al fijar", variant: "destructive" });
    }
  };

  const handleShareWhatsApp = async (post: CommunityPost) => {
    const shareUrl = typeof window !== "undefined" ? `${window.location.origin}/community` : "";
    try {
      await navigator.clipboard.writeText(buildPostWhatsAppText(post, "YO TE LLEVO", shareUrl));
      toast({ title: "Texto copiado para WhatsApp" });
    } catch {
      toast({ title: "No se pudo copiar", variant: "destructive" });
    }
  };

  const handleSave = async () => {
    if (!formData.content.trim()) {
      toast({
        title: "Error",
        description: "El contenido es requerido.",
        variant: "destructive",
      });
      return;
    }

    const cleanOptions = formData.pollOptions.map((o) => o.trim()).filter(Boolean);
    if (formData.hasPoll && (!formData.pollQuestion.trim() || cleanOptions.length < 2)) {
      toast({
        title: "Encuesta incompleta",
        description: "Agregá una pregunta y al menos 2 opciones.",
        variant: "destructive",
      });
      return;
    }

    setIsSaving(true);
    try {
      const uploadedMedia = [...formData.media];

      for (const file of mediaFiles) {
        const url = await uploadFileToStorage(file, `community/${Date.now()}_${file.name}`);
        uploadedMedia.push({
          url,
          type: file.type.startsWith("video/") ? "video" : "image",
        });
      }

      const pollPayload = formData.hasPoll
        ? {
            question: formData.pollQuestion.trim(),
            options: cleanOptions.map((label, idx) => {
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
          tripId: formData.tripId || undefined,
          benefitId: formData.benefitId || undefined,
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
          tripId: formData.tripId || undefined,
          benefitId: formData.benefitId || undefined,
          poll: pollPayload,
          media: uploadedMedia.length > 0 ? uploadedMedia : undefined,
          status: "active",
          createdBy: {
            uid: user?.id || "",
            role: "employee",
            name: (user as any)?.name || (user as any)?.fullName || "Empleado",
          },
        });
        toast({ title: "Publicación creada" });
      }

      setIsDialogOpen(false);
      loadData();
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

  const handleDelete = async (postId: string) => {
    try {
      await deleteCommunityPost(postId);
      toast({ title: "Publicación eliminada" });
      loadData();
    } catch {
      toast({
        title: "Error",
        description: "No se pudo eliminar la publicación.",
        variant: "destructive",
      });
    }
  };

  if (!visLoaded || loading) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!isCommunityAllowed) {
    return (
      <Card className="max-w-lg mx-auto my-12 border-border/80">
        <CardContent className="p-8 text-center space-y-4">
          <div className="mx-auto w-12 h-12 rounded-2xl bg-muted flex items-center justify-center text-muted-foreground">
            <Lock className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-semibold">Sección deshabilitada para empleados</h2>
            <p className="text-sm text-muted-foreground">
              El administrador desactivó temporalmente el acceso a Comunidad para el equipo.
            </p>
          </div>
          <Button asChild variant="outline" size="sm">
            <Link href="/employee/dashboard">
              <ArrowLeft className="w-4 h-4 mr-1.5" />
              Volver al panel
            </Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold font-headline">Comunidad</h1>
          <p className="text-sm text-muted-foreground">
            Publicá novedades, encuestas, viajes vinculados y respondé consultas de los viajeros.
          </p>
        </div>
        <Button size="sm" onClick={openCreateDialog} className="shrink-0">
          <Plus className="h-4 w-4 mr-1.5" />
          Nueva Publicación
        </Button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Buscar publicación..."
            className="pl-9 h-9 bg-card"
          />
        </div>
        <Select value={categoryFilter} onValueChange={setCategoryFilter}>
          <SelectTrigger className="w-full sm:w-[180px] h-9 bg-card text-xs">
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

      <Card className="border-border/80">
        <CardContent className="p-0 overflow-x-auto">
          {filteredPosts.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground space-y-2">
              <MessageCircle className="h-10 w-10 mx-auto opacity-40" />
              <p className="text-sm">No hay publicaciones para mostrar.</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Contenido</TableHead>
                  <TableHead>Categoría</TableHead>
                  <TableHead>Audiencia</TableHead>
                  <TableHead>Interacción</TableHead>
                  <TableHead>Fecha</TableHead>
                  <TableHead className="text-right">Acciones</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredPosts.map((post) => {
                  const linkedTrip = post.tripId ? toursById.get(post.tripId) : undefined;
                  const linkedBenefit = post.benefitId
                    ? benefitsById.get(post.benefitId)
                    : undefined;
                  return (
                    <TableRow key={post.id}>
                      <TableCell className="max-w-[300px]">
                        <div className="flex items-center gap-1.5">
                          {post.pinned && <Pin className="h-3.5 w-3.5 text-primary shrink-0" />}
                          <p className="font-medium truncate">{post.title || "Sin título"}</p>
                        </div>
                        <p className="text-xs text-muted-foreground line-clamp-1">
                          {post.content}
                        </p>
                        {(linkedTrip || linkedBenefit || post.poll) && (
                          <p className="text-[11px] text-primary mt-0.5 truncate">
                            {[
                              linkedTrip ? `Viaje: ${linkedTrip.destination}` : "",
                              linkedBenefit ? `Cupón: ${linkedBenefit.code}` : "",
                              post.poll
                                ? `Encuesta (${computePollResults(post.poll).totalVotes} votos)`
                                : "",
                            ]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {POST_CATEGORY_LABELS[post.category || "novedad"]}
                      </TableCell>
                      <TableCell className="text-xs whitespace-nowrap">
                        {post.visibility === "public" ? (
                          <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                            <Eye className="h-3.5 w-3.5" /> Público
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400">
                            <EyeOff className="h-3.5 w-3.5" /> Clientes
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-xs tabular-nums whitespace-nowrap">
                        <div className="flex items-center gap-3">
                          <span>{getTotalPostReactions(post.reactionSummary)} reac.</span>
                          <button
                            type="button"
                            onClick={() => openCommentsDialog(post)}
                            className="inline-flex items-center gap-1 text-primary hover:underline font-medium"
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
                            title={post.pinned ? "Desfijar" : "Fijar"}
                            aria-label="Fijar publicación"
                          >
                            {post.pinned ? (
                              <PinOff className="h-4 w-4 text-primary" />
                            ) : (
                              <Pin className="h-4 w-4" />
                            )}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => handleShareWhatsApp(post)}
                            title="Copiar para WhatsApp"
                            aria-label="Compartir en WhatsApp"
                          >
                            <Share2 className="h-4 w-4" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            onClick={() => openEditDialog(post)}
                            aria-label="Editar publicación"
                          >
                            <Edit className="h-4 w-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 text-destructive"
                                aria-label="Eliminar publicación"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>¿Eliminar publicación?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Esta acción no se puede deshacer.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancelar</AlertDialogCancel>
                                <AlertDialogAction onClick={() => handleDelete(post.id)}>
                                  Eliminar
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Create / Edit Post Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingPost ? "Editar Publicación" : "Nueva Publicación"}
            </DialogTitle>
            <DialogDescription>
              Creá contenido, encuestas o novedades para los clientes.
            </DialogDescription>
          </DialogHeader>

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
                <Label>Audiencia</Label>
                <Select
                  value={formData.visibility}
                  onValueChange={(value: "public" | "registered") =>
                    setFormData((prev) => ({ ...prev, visibility: value }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="public">Público (todos)</SelectItem>
                    <SelectItem value="registered">Solo clientes registrados</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label>Título (opcional)</Label>
              <Input
                value={formData.title}
                onChange={(e) => setFormData((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="Título de la publicación"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Contenido *</Label>
              <Textarea
                value={formData.content}
                onChange={(e) => setFormData((prev) => ({ ...prev, content: e.target.value }))}
                placeholder="Escribí tu mensaje..."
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
                    {tours.slice(0, 50).map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.destination}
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
                      .map((b) => (
                        <SelectItem key={b.id} value={b.id}>
                          {b.title} ({b.code})
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            {/* Poll Builder */}
            <div className="rounded-lg border border-border/70 p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-sm font-medium inline-flex items-center gap-2">
                  <BarChart2 className="h-4 w-4 text-primary" />
                  Encuesta interactiva
                </span>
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
                <div className="space-y-2">
                  <Input
                    value={formData.pollQuestion}
                    onChange={(e) =>
                      setFormData((p) => ({ ...p, pollQuestion: e.target.value }))
                    }
                    placeholder="Pregunta de la encuesta..."
                    className="h-8 text-xs"
                  />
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
                          className="h-8 w-8"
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

            <div className="space-y-2">
              <Label>Multimedia</Label>
              <div className="flex flex-wrap gap-2">
                {formData.media.map((item, index) => (
                  <div
                    key={`existing-${index}`}
                    className="relative w-24 h-24 rounded-lg overflow-hidden border"
                  >
                    {item.type === "image" ? (
                      <img
                        src={item.url}
                        alt=""
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full bg-muted flex items-center justify-center">
                        <Video className="h-5 w-5 text-muted-foreground" />
                      </div>
                    )}
                    <Button
                      type="button"
                      size="icon"
                      variant="destructive"
                      className="absolute top-1 right-1 h-6 w-6"
                      onClick={() => removeExistingMedia(index)}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
                {mediaPreviews.map((preview, index) => (
                  <div
                    key={`new-${index}`}
                    className="relative w-24 h-24 rounded-lg overflow-hidden border"
                  >
                    {mediaFiles[index]?.type.startsWith("video/") ? (
                      <video src={preview} className="w-full h-full object-cover" />
                    ) : (
                      <img src={preview} alt="" className="w-full h-full object-cover" />
                    )}
                    <Button
                      type="button"
                      size="icon"
                      variant="destructive"
                      className="absolute top-1 right-1 h-6 w-6"
                      onClick={() => removeMedia(index)}
                    >
                      <X className="h-3 w-3" />
                    </Button>
                  </div>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  className="w-24 h-24"
                  onClick={() => fileInputRef.current?.click()}
                  aria-label="Subir foto o video"
                >
                  <Upload className="h-6 w-6" />
                </Button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*,video/*"
                  multiple
                  className="hidden"
                  onChange={handleFileChange}
                />
              </div>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setIsDialogOpen(false)}>
              Cancelar
            </Button>
            <Button onClick={handleSave} disabled={isSaving}>
              {isSaving ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Guardando...
                </>
              ) : editingPost ? (
                "Actualizar"
              ) : (
                "Publicar"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Comments & Official Reply Dialog */}
      <Dialog open={!!commentsPost} onOpenChange={() => setCommentsPost(null)}>
        <DialogContent className="max-w-lg max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Comentarios y Respuesta del Equipo</DialogTitle>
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
              Sin comentarios aún.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-72 overflow-y-auto pr-1">
              {commentsList.map((c) => {
                const isOfficial = c.userRole === "admin" || c.userRole === "employee";
                return (
                  <div
                    key={c.id}
                    className={cn(
                      "p-3 rounded-lg border flex items-start justify-between gap-2",
                      isOfficial
                        ? "border-primary/30 bg-primary/[0.05]"
                        : "border-border/70 bg-muted/20"
                    )}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-semibold">{c.userName}</span>
                        {isOfficial && (
                          <span className="text-[11px] font-semibold text-primary">
                            Equipo Oficial
                          </span>
                        )}
                      </div>
                      <p className="text-sm mt-0.5 whitespace-pre-wrap">{c.content}</p>
                    </div>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-7 w-7 text-destructive shrink-0"
                      onClick={() => handleDeleteComment(c.id)}
                      aria-label="Eliminar comentario"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-3 border-t border-border/60 space-y-2">
            <Label className="text-xs">Responder como Equipo Oficial</Label>
            <div className="flex items-end gap-2">
              <Textarea
                value={staffReply}
                onChange={(e) => setStaffReply(e.target.value)}
                placeholder="Escribí una respuesta oficial..."
                rows={2}
                className="text-sm resize-none"
              />
              <Button
                size="icon"
                className="h-10 w-10 shrink-0"
                disabled={sendingReply || !staffReply.trim()}
                onClick={handleStaffReply}
                aria-label="Enviar respuesta"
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
