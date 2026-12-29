"use client";

import { useState, useEffect, useMemo } from "react";
import { DndContext, useDraggable, type DragEndEvent } from "@dnd-kit/core";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
} from "@/components/ui/alert-dialog";
import { getAllFromCollection_client, saveDocument, deleteDocument } from "@/lib/firestore-services";
import type { ChatbotNode, ActionType } from "@/lib/types";
import { actionDescriptions } from "@/lib/types";
import {
  CHATBOT_STEP_TEMPLATES,
  createLinkedChildStep,
  createNodeFromTemplate,
  findBrokenLinksForNode,
  formatStepDisplayName,
  generateUniqueStepId,
  hydrateEditableNodes,
  updateNodeByClientKey,
  validateNodeForSave,
  type ChatbotStepTemplateId,
  type EditableChatbotNode,
} from "@/lib/chatbot-flow-utils";
import { useToast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  ArrowRight,
  Bot,
  ChevronDown,
  ChevronRight,
  CornerDownRight,
  GripVertical,
  Loader2,
  Map as MapIcon,
  MessageSquare,
  Plus,
  RotateCcw,
  Save,
  Search,
  Sparkles,
  Trash2,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ValiLearnedBrainPanel } from "@/components/admin/vali-learned-brain-panel";

const availableActions = Object.keys(actionDescriptions) as ActionType[];

function DraggableNode({
  node,
  onSelect,
  isSelected,
}: {
  node: EditableChatbotNode;
  onSelect: (clientKey: string) => void;
  isSelected: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform } = useDraggable({
    id: node.clientKey,
  });

  const style: React.CSSProperties = transform
    ? {
        transform: `translate3d(${transform.x}px, ${transform.y}px, 0)`,
        position: "absolute",
        left: node.position?.x || 40,
        top: node.position?.y || 40,
      }
    : {
        position: "absolute",
        left: node.position?.x || 40,
        top: node.position?.y || 40,
      };

  const displayName = formatStepDisplayName(node);

  return (
    <div ref={setNodeRef} style={style} className="z-10">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(node.clientKey)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onSelect(node.clientKey);
          }
        }}
        className={cn(
          "w-60 rounded-lg border bg-card text-left transition-colors cursor-pointer select-none",
          isSelected
            ? "border-primary ring-2 ring-primary/20"
            : "border-border hover:border-primary/50"
        )}
      >
        <div
          className="flex items-center gap-2 px-3 py-2 border-b border-border/70 bg-muted/40 cursor-move rounded-t-lg"
          {...listeners}
          {...attributes}
        >
          <GripVertical className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold truncate text-foreground">{displayName}</p>
            <p className="text-[10px] font-mono text-muted-foreground truncate">
              {node.id || "sin_id"}
            </p>
          </div>
        </div>
        <div className="p-2.5 space-y-1.5">
          <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
            {node.message || "Sin mensaje todavía."}
          </p>
          <p className="text-[11px] text-muted-foreground tabular-nums">
            {node.options.length} {node.options.length === 1 ? "botón" : "botones"}
            {node.isUserInput ? " · Espera texto" : ""}
          </p>
        </div>
      </div>
    </div>
  );
}

function LiveChatPreview({
  nodes,
  activeNode,
  onSelectByClientKey,
}: {
  nodes: EditableChatbotNode[];
  activeNode: EditableChatbotNode | null;
  onSelectByClientKey: (clientKey: string) => void;
}) {
  const [simClientKey, setSimClientKey] = useState<string | null>(
    activeNode?.clientKey ?? null
  );
  const [history, setHistory] = useState<
    { sender: "bot" | "user"; text: string; actionLabel?: string }[]
  >([]);

  const startFromNode = (node: EditableChatbotNode | null) => {
    if (!node) {
      setSimClientKey(null);
      setHistory([]);
      return;
    }
    setSimClientKey(node.clientKey);
    setHistory([
      {
        sender: "bot",
        text: node.message || "(Este paso todavía no tiene mensaje escrito)",
      },
    ]);
  };

  useEffect(() => {
    if (activeNode && simClientKey === null) {
      startFromNode(activeNode);
    }
  }, [activeNode, simClientKey]);

  const currentSimNode =
    nodes.find((n) => n.clientKey === simClientKey) || activeNode || null;

  const handleOptionTap = (opt: ChatbotNode["options"][number]) => {
    const nextNode = nodes.find((n) => n.id.trim() === (opt.next || "").trim());
    const actionLabel =
      opt.action && actionDescriptions[opt.action]
        ? actionDescriptions[opt.action].label
        : undefined;

    setHistory((prev) => [
      ...prev,
      { sender: "user", text: opt.text || "(Botón sin texto)" },
      nextNode
        ? {
            sender: "bot",
            text:
              nextNode.message ||
              `(El paso "${formatStepDisplayName(nextNode)}" todavía no tiene mensaje)`,
            actionLabel,
          }
        : {
            sender: "bot",
            text: opt.next
              ? `Aviso: todavía no existe el paso "${opt.next}". Podés crearlo desde el editor.`
              : "Este botón todavía no tiene un paso siguiente conectado.",
            actionLabel,
          },
    ]);

    if (nextNode) {
      setSimClientKey(nextNode.clientKey);
      onSelectByClientKey(nextNode.clientKey);
    }
  };

  const inicioNode = nodes.find((n) => n.id === "inicio") || nodes[0] || null;

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-border/70">
        <div className="text-xs text-muted-foreground">
          Paso actual:{" "}
          <span className="font-semibold text-foreground">
            {currentSimNode ? formatStepDisplayName(currentSimNode) : "Ninguno"}
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          {activeNode && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="h-7 px-2.5 text-xs whitespace-nowrap"
              onClick={() => startFromNode(activeNode)}
            >
              Probar paso elegido
            </Button>
          )}
          {inicioNode && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs gap-1 whitespace-nowrap"
              onClick={() => startFromNode(inicioNode)}
            >
              <RotateCcw className="h-3 w-3" />
              Desde inicio
            </Button>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto py-4 space-y-3 min-h-[260px]">
        {history.length === 0 ? (
          <p className="text-xs text-muted-foreground text-center py-8">
            Seleccioná un paso a la izquierda para probar cómo lo ve el cliente.
          </p>
        ) : (
          history.map((msg, idx) => (
            <div
              key={idx}
              className={cn(
                "flex flex-col max-w-[88%] gap-1",
                msg.sender === "user" ? "ml-auto items-end" : "mr-auto items-start"
              )}
            >
              <div
                className={cn(
                  "rounded-xl px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap",
                  msg.sender === "user"
                    ? "bg-primary text-primary-foreground"
                    : "bg-muted text-foreground border border-border/70"
                )}
              >
                {msg.text}
              </div>
              {msg.actionLabel && (
                <span className="text-[11px] text-muted-foreground px-1">
                  Acción automática: {msg.actionLabel}
                </span>
              )}
            </div>
          ))
        )}
      </div>

      {currentSimNode && (
        <div className="pt-3 border-t border-border/70 space-y-2">
          {currentSimNode.isUserInput && (
            <p className="text-xs text-muted-foreground">
              En este paso el cliente escribiría su respuesta en el chat.
            </p>
          )}
          {currentSimNode.options.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {currentSimNode.options.map((opt, idx) => (
                <Button
                  key={idx}
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-8 text-xs whitespace-nowrap"
                  onClick={() => handleOptionTap(opt)}
                >
                  {opt.text || `Opción ${idx + 1}`}
                </Button>
              ))}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">
              Este paso no tiene botones todavía. Agregá uno en el editor central.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

export default function ChatbotEditorPage() {
  const [nodes, setNodes] = useState<EditableChatbotNode[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingKey, setIsSavingKey] = useState<string | null>(null);
  const [selectedClientKey, setSelectedClientKey] = useState<string | null>(null);
  const [dirtyKeys, setDirtyKeys] = useState<Set<string>>(new Set());
  const [searchQuery, setSearchQuery] = useState("");
  const [rightPanelTab, setRightPanelTab] = useState<"preview" | "map">("preview");
  const [showAdvancedId, setShowAdvancedId] = useState(false);

  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [draftTemplate, setDraftTemplate] = useState<ChatbotStepTemplateId>("menu_options");
  const [draftTitle, setDraftTitle] = useState("");
  const [draftConnectFromKey, setDraftConnectFromKey] = useState<string>("none");
  const [draftButtonLabel, setDraftButtonLabel] = useState("");
  const [nodePendingDelete, setNodePendingDelete] = useState<EditableChatbotNode | null>(null);

  const { toast } = useToast();

  const fetchNodes = async (preserveId?: string) => {
    setIsLoading(true);
    try {
      const nodesData = await getAllFromCollection_client<ChatbotNode>("chatbot_flows");
      const hydrated = hydrateEditableNodes(nodesData);
      setNodes(hydrated);
      setDirtyKeys(new Set());

      if (preserveId) {
        const match = hydrated.find((n) => n.id === preserveId);
        if (match) {
          setSelectedClientKey(match.clientKey);
          return;
        }
      }
      setSelectedClientKey((prev) => {
        if (prev && hydrated.some((n) => n.clientKey === prev)) return prev;
        return hydrated[0]?.clientKey ?? null;
      });
    } catch (error) {
      console.error(error);
      toast({
        title: "No se pudieron cargar los pasos",
        description: "Intentá recargar la sección en unos segundos.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchNodes();
  }, []);

  const markDirty = (clientKey: string) => {
    setDirtyKeys((prev) => {
      if (prev.has(clientKey)) return prev;
      const next = new Set(prev);
      next.add(clientKey);
      return next;
    });
  };

  const selectedNode = useMemo(
    () => nodes.find((n) => n.clientKey === selectedClientKey) || null,
    [nodes, selectedClientKey]
  );

  const filteredNodes = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return nodes;
    return nodes.filter((node) => {
      const display = formatStepDisplayName(node).toLowerCase();
      return (
        display.includes(q) ||
        (node.id || "").toLowerCase().includes(q) ||
        (node.message || "").toLowerCase().includes(q)
      );
    });
  }, [nodes, searchQuery]);

  const handleFieldChange = <K extends keyof EditableChatbotNode>(
    clientKey: string,
    field: K,
    value: EditableChatbotNode[K]
  ) => {
    setNodes((prev) => updateNodeByClientKey(prev, clientKey, field, value));
    markDirty(clientKey);
  };

  const handleTitleChange = (node: EditableChatbotNode, nextTitle: string) => {
    setNodes((prev) =>
      prev.map((n) => {
        if (n.clientKey !== node.clientKey) return n;
        const shouldAutoSyncId = n.persistedId === null && !showAdvancedId;
        if (shouldAutoSyncId) {
          const otherIds = prev
            .filter((o) => o.clientKey !== node.clientKey)
            .map((o) => o.id);
          const nextId = nextTitle.trim()
            ? generateUniqueStepId(nextTitle, otherIds)
            : "";
          return { ...n, title: nextTitle, id: nextId };
        }
        return { ...n, title: nextTitle };
      })
    );
    markDirty(node.clientKey);
  };

  const handleOptionChange = (
    clientKey: string,
    optionIndex: number,
    field: "text" | "next" | "action",
    value: any
  ) => {
    setNodes((prev) =>
      prev.map((n) => {
        if (n.clientKey !== clientKey) return n;
        const nextOptions = [...n.options];
        nextOptions[optionIndex] = { ...nextOptions[optionIndex], [field]: value };
        return { ...n, options: nextOptions };
      })
    );
    markDirty(clientKey);
  };

  const handleAddOption = (clientKey: string) => {
    const fallbackNext = nodes.some((n) => n.id === "inicio")
      ? "inicio"
      : nodes[0]?.id || "";
    setNodes((prev) =>
      prev.map((n) =>
        n.clientKey === clientKey
          ? {
              ...n,
              options: [...n.options, { text: "Nueva opción", next: fallbackNext }],
            }
          : n
      )
    );
    markDirty(clientKey);
  };

  const handleRemoveOption = (clientKey: string, optionIndex: number) => {
    setNodes((prev) =>
      prev.map((n) =>
        n.clientKey === clientKey
          ? { ...n, options: n.options.filter((_, idx) => idx !== optionIndex) }
          : n
      )
    );
    markDirty(clientKey);
  };

  const handleCreateLinkedStepFromOption = (
    parentClientKey: string,
    optionIndex: number
  ) => {
    const res = createLinkedChildStep({
      nodes,
      parentClientKey,
      optionIndex,
      templateId: "info_reply",
    });
    if (!res) return;

    setNodes(res.nodes);
    markDirty(parentClientKey);
    markDirty(res.createdNode.clientKey);
    setSelectedClientKey(res.createdNode.clientKey);
    setShowAdvancedId(false);
    toast({
      title: "Paso conectado creado",
      description: `Se creó "${formatStepDisplayName(res.createdNode)}" y se conectó automáticamente. Escribí el mensaje y tocá Guardar.`,
    });
  };

  const handleCreateMissingTargetStep = (missingId: string) => {
    const created = createNodeFromTemplate({
      templateId: "info_reply",
      customTitle: missingId.replace(/[_-]+/g, " "),
      existingNodes: nodes,
      nearPosition: selectedNode?.position,
    });
    created.id = missingId;
    setNodes((prev) => [...prev, created]);
    markDirty(created.clientKey);
    setSelectedClientKey(created.clientKey);
    toast({
      title: `Paso "${missingId}" creado`,
      description: "Completá el mensaje del bot y guardá los cambios.",
    });
  };

  const openGuidedCreateDialog = () => {
    setDraftTemplate("menu_options");
    setDraftTitle("");
    setDraftConnectFromKey(selectedNode?.clientKey || "none");
    setDraftButtonLabel("");
    setIsCreateDialogOpen(true);
  };

  const handleConfirmGuidedCreate = () => {
    const parentNode =
      draftConnectFromKey !== "none"
        ? nodes.find((n) => n.clientKey === draftConnectFromKey)
        : undefined;

    const created = createNodeFromTemplate({
      templateId: draftTemplate,
      customTitle: draftTitle,
      existingNodes: nodes,
      nearPosition: parentNode?.position,
    });

    const nextNodes = parentNode
      ? nodes.map((n) =>
          n.clientKey === parentNode.clientKey
            ? {
                ...n,
                options: [
                  ...n.options,
                  {
                    text:
                      draftButtonLabel.trim() ||
                      draftTitle.trim() ||
                      formatStepDisplayName(created),
                    next: created.id,
                  },
                ],
              }
            : n
        )
      : nodes;

    setNodes([...nextNodes, created]);
    markDirty(created.clientKey);
    if (parentNode) {
      markDirty(parentNode.clientKey);
    }
    setSelectedClientKey(created.clientKey);
    setShowAdvancedId(false);
    setIsCreateDialogOpen(false);

    toast({
      title: "Nuevo paso listo para editar",
      description: parentNode
        ? `También agregamos el botón en "${formatStepDisplayName(parentNode)}" (recordá guardar ambos pasos).`
        : "Editá el mensaje y los botones, y luego tocá Guardar paso.",
    });
  };

  const handleSaveNode = async (node: EditableChatbotNode) => {
    const validation = validateNodeForSave(node, nodes);
    if (!validation.valid) {
      toast({
        title: "Revisá este paso antes de guardar",
        description: validation.error,
        variant: "destructive",
      });
      return;
    }

    const normalizedId = validation.normalizedId;
    setIsSavingKey(node.clientKey);

    try {
      const dataToSave: Omit<ChatbotNode, "id"> & { title?: string } = {
        message: node.message || "",
        options: (node.options || []).map((opt) => ({
          text: opt.text || "",
          next: (opt.next || "").trim(),
          ...(opt.action ? { action: opt.action } : {}),
          ...(opt.actionContext !== undefined ? { actionContext: opt.actionContext } : {}),
          ...(opt.requiresAuth !== undefined ? { requiresAuth: opt.requiresAuth } : {}),
          ...(opt.isExternalLink !== undefined ? { isExternalLink: opt.isExternalLink } : {}),
        })),
        isUserInput: Boolean(node.isUserInput),
        ...(node.action ? { action: node.action } : {}),
        ...(node.position ? { position: node.position } : {}),
        ...(node.title?.trim() ? { title: node.title.trim() } : {}),
      };

      if (node.persistedId && node.persistedId !== normalizedId) {
        await deleteDocument("chatbot_flows", node.persistedId);
      }

      await saveDocument("chatbot_flows", dataToSave, normalizedId);

      setNodes((prev) =>
        prev.map((n) =>
          n.clientKey === node.clientKey
            ? { ...n, id: normalizedId, persistedId: normalizedId }
            : n
        )
      );
      setDirtyKeys((prev) => {
        const next = new Set(prev);
        next.delete(node.clientKey);
        return next;
      });

      toast({
        title: "Paso guardado",
        description: `"${formatStepDisplayName({ id: normalizedId, title: node.title })}" se actualizó correctamente.`,
      });
    } catch (error) {
      console.error(error);
      toast({
        title: "Error al guardar",
        description: "No se pudo guardar el paso. Intentá nuevamente.",
        variant: "destructive",
      });
    } finally {
      setIsSavingKey(null);
    }
  };

  const handleConfirmDeleteNode = async () => {
    if (!nodePendingDelete) return;
    const target = nodePendingDelete;
    setNodePendingDelete(null);

    try {
      if (target.persistedId) {
        await deleteDocument("chatbot_flows", target.persistedId);
      }

      const remaining = nodes.filter((n) => n.clientKey !== target.clientKey);
      setNodes(remaining);
      setDirtyKeys((prev) => {
        const next = new Set(prev);
        next.delete(target.clientKey);
        return next;
      });
      if (selectedClientKey === target.clientKey) {
        setSelectedClientKey(remaining[0]?.clientKey ?? null);
      }

      toast({
        title: "Paso eliminado",
        description: `Se eliminó "${formatStepDisplayName(target)}".`,
      });
    } catch (error) {
      console.error(error);
      toast({
        title: "Error al eliminar",
        description: "No se pudo eliminar el paso en este momento.",
        variant: "destructive",
      });
    }
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, delta } = event;
    const activeKey = String(active.id);
    setNodes((prev) =>
      prev.map((node) => {
        if (node.clientKey !== activeKey) return node;
        return {
          ...node,
          position: {
            x: Math.max(12, (node.position?.x || 40) + delta.x),
            y: Math.max(12, (node.position?.y || 40) + delta.y),
          },
        };
      })
    );
    markDirty(activeKey);
  };

  const selectedBrokenLinks = useMemo(
    () => (selectedNode ? findBrokenLinksForNode(selectedNode, nodes) : []),
    [selectedNode, nodes]
  );

  const nodeMapById = useMemo(
    () => new Map(nodes.map((n) => [n.id.trim(), n])),
    [nodes]
  );

  const previewAutoSlug = useMemo(() => {
    const tpl =
      CHATBOT_STEP_TEMPLATES.find((t) => t.id === draftTemplate) ||
      CHATBOT_STEP_TEMPLATES[0];
    return generateUniqueStepId(
      draftTitle.trim() || tpl.defaultTitle,
      nodes.map((n) => n.id)
    );
  }, [draftTitle, draftTemplate, nodes]);

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl sm:text-2xl font-bold tracking-tight flex items-center gap-2">
            <Bot className="h-5 w-5 text-primary shrink-0" />
            Editor del Chatbot
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Elegí un paso para editar lo que responde el bot, conectá botones sin memorizar códigos y probalo en vivo.
          </p>
        </div>
        <Button
          type="button"
          onClick={openGuidedCreateDialog}
          className="whitespace-nowrap shrink-0 self-start sm:self-center"
        >
          <Plus className="mr-2 h-4 w-4" />
          Nuevo paso guiado
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-24 text-sm text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin mr-2.5 text-primary" />
          Cargando pasos del chatbot...
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          <Card className="lg:col-span-3 border-border">
            <CardHeader className="p-4 pb-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm font-semibold">
                  Pasos ({nodes.length})
                </CardTitle>
                {dirtyKeys.size > 0 && (
                  <span className="text-[11px] font-medium text-amber-600 dark:text-amber-400 tabular-nums">
                    {dirtyKeys.size} sin guardar
                  </span>
                )}
              </div>
              <div className="relative">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Buscar paso..."
                  className="h-8 pl-8 text-xs"
                />
              </div>
            </CardHeader>
            <CardContent className="p-2 pt-0 max-h-[540px] overflow-y-auto space-y-1">
              {filteredNodes.length === 0 ? (
                <div className="py-8 px-3 text-center space-y-2">
                  <p className="text-xs text-muted-foreground">
                    {nodes.length === 0
                      ? "Todavía no hay pasos creados."
                      : "Ningún paso coincide con tu búsqueda."}
                  </p>
                  {nodes.length === 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={openGuidedCreateDialog}
                    >
                      <Plus className="mr-1.5 h-3.5 w-3.5" />
                      Crear primer paso
                    </Button>
                  )}
                </div>
              ) : (
                filteredNodes.map((node) => {
                  const isSelected = node.clientKey === selectedClientKey;
                  const isDirty = dirtyKeys.has(node.clientKey);
                  const brokenCount = findBrokenLinksForNode(node, nodes).length;
                  const displayName = formatStepDisplayName(node);
                  const hasEmptyId = !node.id.trim();

                  return (
                    <button
                      key={node.clientKey}
                      type="button"
                      onClick={() => {
                        setSelectedClientKey(node.clientKey);
                        setShowAdvancedId(false);
                      }}
                      className={cn(
                        "w-full text-left rounded-lg px-3 py-2.5 border transition-colors",
                        isSelected
                          ? "border-primary bg-primary/5"
                          : "border-transparent hover:bg-muted/60"
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={cn(
                            "text-sm font-medium truncate",
                            hasEmptyId
                              ? "text-amber-700 dark:text-amber-400 italic"
                              : "text-foreground"
                          )}
                        >
                          {displayName}
                        </span>
                        {node.id === "inicio" && (
                          <span className="text-[11px] font-medium text-primary shrink-0">
                            Principal
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-muted-foreground truncate mt-0.5">
                        {node.message || "Sin mensaje escrito"}
                      </p>
                      <div className="flex items-center gap-1.5 mt-1 text-[11px] text-muted-foreground tabular-nums">
                        <span>
                          {node.options.length}{" "}
                          {node.options.length === 1 ? "botón" : "botones"}
                        </span>
                        {isDirty && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-600 dark:text-amber-400 font-medium">
                              Sin guardar
                            </span>
                          </>
                        )}
                        {brokenCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-destructive font-medium">
                              {brokenCount} sin conectar
                            </span>
                          </>
                        )}
                      </div>
                    </button>
                  );
                })
              )}
            </CardContent>
          </Card>

          <Card className="lg:col-span-5 border-border">
            {!selectedNode ? (
              <CardContent className="py-16 text-center space-y-3">
                <p className="text-sm font-medium text-foreground">
                  Elegí un paso de la lista o creá uno nuevo
                </p>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Cada paso es una respuesta del bot con los botones que puede tocar el cliente para seguir la conversación.
                </p>
                <Button type="button" onClick={openGuidedCreateDialog}>
                  <Plus className="mr-2 h-4 w-4" />
                  Nuevo paso guiado
                </Button>
              </CardContent>
            ) : (
              <>
                <CardHeader className="p-4 sm:p-5 pb-3 border-b border-border/70">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <CardTitle className="text-base font-semibold truncate">
                        {formatStepDisplayName(selectedNode)}
                      </CardTitle>
                      <CardDescription className="text-xs mt-0.5 flex flex-wrap items-center gap-1.5">
                        <span>
                          {selectedNode.persistedId
                            ? "Paso guardado"
                            : "Borrador nuevo (tocá Guardar para publicarlo)"}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono">
                          ID: {selectedNode.id.trim() || "sin completar"}
                        </span>
                      </CardDescription>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 text-xs text-destructive hover:text-destructive hover:bg-destructive/10 whitespace-nowrap shrink-0"
                      onClick={() => setNodePendingDelete(selectedNode)}
                    >
                      <Trash2 className="mr-1.5 h-3.5 w-3.5" />
                      Eliminar
                    </Button>
                  </div>
                </CardHeader>

                <CardContent className="p-4 sm:p-5 space-y-5">
                  <div className="space-y-1.5">
                    <Label htmlFor={`title-${selectedNode.clientKey}`}>
                      1. Nombre del paso
                    </Label>
                    <Input
                      id={`title-${selectedNode.clientKey}`}
                      value={
                        selectedNode.title !== undefined
                          ? selectedNode.title
                          : formatStepDisplayName(selectedNode)
                      }
                      onChange={(e) => handleTitleChange(selectedNode, e.target.value)}
                      placeholder="Ej: Medios de pago, Horarios de atención..."
                    />
                    <p className="text-xs text-muted-foreground">
                      Usá un nombre claro para encontrarlo rápido. Si borrás el título no se cierra ni se traba: podés volver a escribir o eliminarlo.
                    </p>
                  </div>

                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => setShowAdvancedId((v) => !v)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                    >
                      {showAdvancedId ? (
                        <ChevronDown className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5" />
                      )}
                      Identificador técnico (ID):{" "}
                      <span className="font-mono text-foreground">
                        {selectedNode.id.trim() || "vacío"}
                      </span>
                    </button>

                    {(showAdvancedId || !selectedNode.id.trim()) && (
                      <div className="space-y-1.5 pl-4 border-l border-border">
                        <Label
                          htmlFor={`id-${selectedNode.clientKey}`}
                          className="text-xs"
                        >
                          ID interno del paso (sin espacios ni barras)
                        </Label>
                        <Input
                          id={`id-${selectedNode.clientKey}`}
                          value={selectedNode.id}
                          onChange={(e) =>
                            handleFieldChange(
                              selectedNode.clientKey,
                              "id",
                              e.target.value
                            )
                          }
                          placeholder="ej: medios_de_pago"
                          className="h-8 font-mono text-xs"
                        />
                        {!selectedNode.id.trim() && (
                          <p className="text-xs text-amber-700 dark:text-amber-400">
                            El identificador está vacío. Escribí un nombre arriba o un ID acá para poder guardar.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor={`msg-${selectedNode.clientKey}`}>
                      2. Mensaje que responde el bot
                    </Label>
                    <Textarea
                      id={`msg-${selectedNode.clientKey}`}
                      rows={4}
                      value={selectedNode.message}
                      onChange={(e) =>
                        handleFieldChange(
                          selectedNode.clientKey,
                          "message",
                          e.target.value
                        )
                      }
                      placeholder="Escribí exactamente lo que va a leer el cliente..."
                    />
                  </div>

                  <div className="flex items-start justify-between gap-3 rounded-lg border border-border/80 bg-muted/30 p-3">
                    <div className="space-y-0.5">
                      <Label
                        htmlFor={`input-${selectedNode.clientKey}`}
                        className="text-sm font-medium cursor-pointer"
                      >
                        Esperar respuesta escrita del cliente
                      </Label>
                      <p className="text-xs text-muted-foreground">
                        Activalo si en este paso el cliente debe escribir un texto (por ejemplo, su DNI o un destino).
                      </p>
                    </div>
                    <Switch
                      id={`input-${selectedNode.clientKey}`}
                      checked={Boolean(selectedNode.isUserInput)}
                      onCheckedChange={(checked) =>
                        handleFieldChange(
                          selectedNode.clientKey,
                          "isUserInput",
                          checked
                        )
                      }
                    />
                  </div>

                  {selectedBrokenLinks.length > 0 && (
                    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-3 space-y-2 text-xs">
                      <div className="flex items-center gap-2 font-medium text-amber-900 dark:text-amber-200">
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                        Hay {selectedBrokenLinks.length}{" "}
                        {selectedBrokenLinks.length === 1
                          ? "botón apuntando a un paso que no existe"
                          : "botones apuntando a pasos que no existen"}
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {selectedBrokenLinks.map((broken) => (
                          <Button
                            key={`${broken.optionIndex}-${broken.targetId}`}
                            type="button"
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs bg-background"
                            onClick={() =>
                              handleCreateMissingTargetStep(broken.targetId)
                            }
                          >
                            <Plus className="mr-1 h-3 w-3" />
                            Crear paso &ldquo;{broken.targetId}&rdquo;
                          </Button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="space-y-3 pt-1">
                    <div className="flex items-center justify-between">
                      <div>
                        <h4 className="text-sm font-semibold">
                          3. Botones que verá el cliente ({selectedNode.options.length})
                        </h4>
                        <p className="text-xs text-muted-foreground">
                          Elegí a qué paso lleva cada botón o creá uno nuevo conectado en 1 clic.
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        className="h-8 text-xs whitespace-nowrap shrink-0"
                        onClick={() => handleAddOption(selectedNode.clientKey)}
                      >
                        <Plus className="mr-1.5 h-3.5 w-3.5" />
                        Agregar botón
                      </Button>
                    </div>

                    {selectedNode.options.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        Todavía no agregaste botones en este paso.
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {selectedNode.options.map((opt, index) => {
                          const targetExists = nodes.some(
                            (n) => n.id.trim() === (opt.next || "").trim()
                          );
                          const currentSelectVal =
                            opt.next && targetExists ? opt.next : "__custom__";

                          return (
                            <div
                              key={index}
                              className="rounded-lg border border-border/80 bg-muted/20 p-3 space-y-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-semibold text-muted-foreground tabular-nums">
                                  Botón #{index + 1}
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-7 px-2 text-xs text-destructive hover:text-destructive hover:bg-destructive/10"
                                  onClick={() =>
                                    handleRemoveOption(
                                      selectedNode.clientKey,
                                      index
                                    )
                                  }
                                >
                                  <Trash2 className="h-3.5 w-3.5 mr-1" />
                                  Quitar
                                </Button>
                              </div>

                              <div className="space-y-1">
                                <Label className="text-xs">Texto del botón</Label>
                                <Input
                                  value={opt.text}
                                  onChange={(e) =>
                                    handleOptionChange(
                                      selectedNode.clientKey,
                                      index,
                                      "text",
                                      e.target.value
                                    )
                                  }
                                  placeholder="Ej: Ver medios de pago"
                                  className="h-8 text-sm bg-background"
                                />
                              </div>

                              <div className="space-y-1.5">
                                <Label className="text-xs">
                                  ¿A qué paso lleva al tocarlo?
                                </Label>
                                <div className="flex flex-col sm:flex-row gap-2">
                                  <Select
                                    value={currentSelectVal}
                                    onValueChange={(val) => {
                                      if (val === "__custom__") return;
                                      handleOptionChange(
                                        selectedNode.clientKey,
                                        index,
                                        "next",
                                        val
                                      );
                                    }}
                                  >
                                    <SelectTrigger className="h-8 text-xs bg-background flex-1">
                                      <SelectValue placeholder="Elegí un paso existente..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                      {nodes
                                        .filter((n) => n.id.trim().length > 0)
                                        .map((n) => (
                                          <SelectItem key={n.clientKey} value={n.id}>
                                            {formatStepDisplayName(n)} ({n.id})
                                          </SelectItem>
                                        ))}
                                      {!targetExists && opt.next && (
                                        <SelectItem value="__custom__">
                                          Sin crear aún: {opt.next}
                                        </SelectItem>
                                      )}
                                    </SelectContent>
                                  </Select>

                                  <Button
                                    type="button"
                                    variant="secondary"
                                    size="sm"
                                    className="h-8 px-2.5 text-xs gap-1 whitespace-nowrap shrink-0"
                                    onClick={() =>
                                      handleCreateLinkedStepFromOption(
                                        selectedNode.clientKey,
                                        index
                                      )
                                    }
                                    title="Crea un paso nuevo y conecta este botón automáticamente"
                                  >
                                    <CornerDownRight className="h-3.5 w-3.5 text-primary" />
                                    Crear paso conectado
                                  </Button>
                                </div>
                              </div>

                              <div className="space-y-1">
                                <Label className="text-xs">
                                  Acción automática (Opcional)
                                </Label>
                                <Select
                                  value={opt.action || "none"}
                                  onValueChange={(value) =>
                                    handleOptionChange(
                                      selectedNode.clientKey,
                                      index,
                                      "action",
                                      value === "none" ? undefined : value
                                    )
                                  }
                                >
                                  <SelectTrigger className="h-8 text-xs bg-background">
                                    <SelectValue placeholder="Ninguna (solo mostrar el siguiente mensaje)" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    <SelectItem value="none">
                                      Ninguna (solo mostrar el siguiente paso)
                                    </SelectItem>
                                    {availableActions.map((act) => (
                                      <SelectItem key={act} value={act}>
                                        {actionDescriptions[act].label}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                                {opt.action && actionDescriptions[opt.action] && (
                                  <p className="text-[11px] text-muted-foreground">
                                    {actionDescriptions[opt.action].description}
                                  </p>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-4 border-t border-border/70">
                    <span className="text-xs text-muted-foreground">
                      {dirtyKeys.has(selectedNode.clientKey)
                        ? "Tenés cambios sin guardar en este paso."
                        : "Todos los cambios de este paso están guardados."}
                    </span>
                    <Button
                      type="button"
                      onClick={() => handleSaveNode(selectedNode)}
                      disabled={isSavingKey === selectedNode.clientKey}
                      className="whitespace-nowrap shrink-0"
                    >
                      {isSavingKey === selectedNode.clientKey ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Save className="mr-2 h-4 w-4" />
                      )}
                      Guardar paso
                    </Button>
                  </div>
                </CardContent>
              </>
            )}
          </Card>

          <Card className="lg:col-span-4 border-border">
            <CardHeader className="p-4 pb-3 border-b border-border/70">
              <div className="flex items-center justify-between gap-2">
                <div className="inline-flex items-center rounded-lg border border-border bg-muted/40 p-0.5">
                  <button
                    type="button"
                    onClick={() => setRightPanelTab("preview")}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors",
                      rightPanelTab === "preview"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <MessageSquare className="h-3.5 w-3.5" />
                    Probar en vivo
                  </button>
                  <button
                    type="button"
                    onClick={() => setRightPanelTab("map")}
                    className={cn(
                      "inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors",
                      rightPanelTab === "map"
                        ? "bg-background text-foreground shadow-xs"
                        : "text-muted-foreground hover:text-foreground"
                    )}
                  >
                    <MapIcon className="h-3.5 w-3.5" />
                    Mapa visual
                  </button>
                </div>
              </div>
            </CardHeader>

            <CardContent className="p-4">
              {rightPanelTab === "preview" ? (
                <LiveChatPreview
                  nodes={nodes}
                  activeNode={selectedNode}
                  onSelectByClientKey={(key) => setSelectedClientKey(key)}
                />
              ) : (
                <div className="space-y-2">
                  <p className="text-xs text-muted-foreground">
                    Arrastrá las tarjetas para ordenar el mapa o hacé clic en cualquiera para editarla.
                  </p>
                  <DndContext onDragEnd={handleDragEnd}>
                    <div className="w-full h-[480px] bg-muted/30 border border-border/70 rounded-lg relative overflow-auto">
                      <div className="relative min-w-[900px] min-h-[600px]">
                        <svg className="absolute inset-0 w-full h-full pointer-events-none">
                          <defs>
                            <marker
                              id="chatbot-arrow"
                              viewBox="0 0 10 10"
                              refX="8"
                              refY="5"
                              markerWidth="6"
                              markerHeight="6"
                              orient="auto-start-reverse"
                            >
                              <path d="M 0 0 L 10 5 L 0 10 z" fill="hsl(var(--primary))" />
                            </marker>
                          </defs>
                          {nodes.map((node) => {
                            const startPos = node.position;
                            if (!startPos) return null;

                            return node.options.map((opt, index) => {
                              const endNode = nodeMapById.get((opt.next || "").trim());
                              const endPos = endNode?.position;
                              if (!endPos) return null;

                              return (
                                <line
                                  key={`${node.clientKey}-${opt.next}-${index}`}
                                  x1={startPos.x + 120}
                                  y1={startPos.y + 44}
                                  x2={endPos.x + 120}
                                  y2={endPos.y + 44}
                                  stroke="hsl(var(--primary) / 0.45)"
                                  strokeWidth="2"
                                  markerEnd="url(#chatbot-arrow)"
                                />
                              );
                            });
                          })}
                        </svg>

                        {nodes.map((node) => (
                          <DraggableNode
                            key={node.clientKey}
                            node={node}
                            onSelect={(key) => setSelectedClientKey(key)}
                            isSelected={selectedClientKey === node.clientKey}
                          />
                        ))}
                      </div>
                    </div>
                  </DndContext>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Dialog open={isCreateDialogOpen} onOpenChange={setIsCreateDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-4 w-4 text-primary" />
              Crear nuevo paso del chatbot
            </DialogTitle>
            <DialogDescription>
              Elegí una plantilla, poné un nombre simple y (si querés) conectalo automáticamente desde un paso existente.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label>1. ¿Qué tipo de paso querés crear?</Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {CHATBOT_STEP_TEMPLATES.map((tpl) => {
                  const active = draftTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setDraftTemplate(tpl.id)}
                      className={cn(
                        "text-left rounded-lg border p-3 transition-colors",
                        active
                          ? "border-primary bg-primary/5"
                          : "border-border hover:border-primary/40 hover:bg-muted/40"
                      )}
                    >
                      <p className="text-sm font-semibold text-foreground">
                        {tpl.label}
                      </p>
                      <p className="text-xs text-muted-foreground mt-0.5 leading-snug">
                        {tpl.shortDesc}
                      </p>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="guided-step-title">2. Nombre del paso</Label>
              <Input
                id="guided-step-title"
                value={draftTitle}
                onChange={(e) => setDraftTitle(e.target.value)}
                placeholder="Ej: Medios de pago, Horarios, Puntos de embarque..."
              />
              <p className="text-xs text-muted-foreground">
                Identificador automático:{" "}
                <span className="font-mono text-foreground">{previewAutoSlug}</span>
              </p>
            </div>

            {nodes.length > 0 && (
              <div className="space-y-2 rounded-lg border border-border/80 bg-muted/30 p-3">
                <Label htmlFor="guided-connect-from" className="text-xs font-semibold">
                  3. Conectar automáticamente desde otro paso (opcional)
                </Label>
                <Select
                  value={draftConnectFromKey}
                  onValueChange={setDraftConnectFromKey}
                >
                  <SelectTrigger id="guided-connect-from" className="h-8 text-xs bg-background">
                    <SelectValue placeholder="No conectar todavía" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">No conectar todavía (lo conecto después)</SelectItem>
                    {nodes
                      .filter((n) => n.id.trim().length > 0)
                      .map((n) => (
                        <SelectItem key={n.clientKey} value={n.clientKey}>
                          Agregar botón dentro de: {formatStepDisplayName(n)}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>

                {draftConnectFromKey !== "none" && (
                  <div className="space-y-1 pt-1">
                    <Label htmlFor="guided-btn-label" className="text-xs">
                      Texto del botón que verá el cliente
                    </Label>
                    <Input
                      id="guided-btn-label"
                      value={draftButtonLabel}
                      onChange={(e) => setDraftButtonLabel(e.target.value)}
                      placeholder={
                        draftTitle.trim()
                          ? `Ej: ${draftTitle.trim()}`
                          : "Ej: Ver medios de pago"
                      }
                      className="h-8 text-xs bg-background"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setIsCreateDialogOpen(false)}
            >
              Cancelar
            </Button>
            <Button type="button" onClick={handleConfirmGuidedCreate}>
              Crear paso
              <ArrowRight className="ml-1.5 h-4 w-4" />
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={Boolean(nodePendingDelete)}
        onOpenChange={(open) => {
          if (!open) setNodePendingDelete(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Eliminar este paso del chatbot?</AlertDialogTitle>
            <AlertDialogDescription>
              Vas a eliminar{" "}
              <strong className="text-foreground">
                {nodePendingDelete ? formatStepDisplayName(nodePendingDelete) : ""}
              </strong>
              . Esta acción no se puede deshacer.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleConfirmDeleteNode}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Sí, eliminar paso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <div className="pt-2">
        <ValiLearnedBrainPanel />
      </div>
    </div>
  );
}
