"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  ExternalLink,
  Headphones,
  Loader2,
  MessageCircle,
  RefreshCw,
  Send,
  Sparkles,
  UserCheck,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/components/auth/auth-provider";
import { cn } from "@/lib/utils";

interface LiveChatMessage {
  id: string;
  sender: "client" | "staff" | "system";
  senderName: string;
  text: string;
  createdAt: string;
}

interface LiveChatThread {
  id: string;
  status: "waiting" | "active" | "closed";
  clientName: string;
  clientPath: string;
  assignedStaffUid: string | null;
  assignedStaffName: string | null;
  assignedStaffRole: "admin" | "employee" | null;
  unreadForStaff: number;
  lastMessagePreview: string;
  whatsappEscalationUrl: string | null;
  messages: LiveChatMessage[];
  createdAt: string;
  updatedAt: string;
}

function formatShortTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleTimeString("es-AR", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "America/Argentina/Buenos_Aires",
  });
}

interface ValiLiveChatInboxProps {
  role: "admin" | "employee";
}

export function ValiLiveChatInbox({ role }: ValiLiveChatInboxProps) {
  const { firebaseUser } = useAuth();
  const { toast } = useToast();

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [chats, setChats] = useState<LiveChatThread[]>([]);
  const [waitingCount, setWaitingCount] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [suggestedReplies, setSuggestedReplies] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [unavailable, setUnavailable] = useState(false);

  const knownWaitingIdsRef = useRef<Set<string>>(new Set());
  const firstPollDoneRef = useRef(false);
  const endRef = useRef<HTMLDivElement | null>(null);

  const selectedChat = chats.find((c) => c.id === selectedId) || null;

  const getAuthHeaders = useCallback(async (): Promise<Record<string, string> | null> => {
    if (!firebaseUser) return null;
    try {
      const token = await firebaseUser.getIdToken();
      if (!token) return null;
      return {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      };
    } catch {
      return null;
    }
  }, [firebaseUser]);

  const fetchInbox = useCallback(
    async (opts?: { silent?: boolean; targetChatId?: string | null }) => {
      const headers = await getAuthHeaders();
      if (!headers) return;
      if (!opts?.silent) setLoading(true);
      try {
        const chatQuery = opts?.targetChatId
          ? `&chatId=${encodeURIComponent(opts.targetChatId)}`
          : selectedId
            ? `&chatId=${encodeURIComponent(selectedId)}`
            : "";
        const res = await fetch(`/api/vali/live-chat?mode=staff${chatQuery}`, {
          headers,
          cache: "no-store",
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) return;

        setUnavailable(Boolean(data.unavailable));
        const list: LiveChatThread[] = Array.isArray(data.chats) ? data.chats : [];
        setChats(list);
        setWaitingCount(Number(data.waitingCount || 0));
        setSuggestedReplies(Array.isArray(data.suggestedReplies) ? data.suggestedReplies : []);

        // Auto-select first waiting/active thread if none selected
        setSelectedId((prev) => {
          if (prev && list.some((c) => c.id === prev)) return prev;
          return (
            list.find((c) => c.status === "waiting")?.id ||
            list.find((c) => c.status === "active")?.id ||
            list[0]?.id ||
            null
          );
        });

        // Alert online staff when a brand-new client requests a human advisor
        const waitingNow = list.filter((c) => c.status === "waiting");
        if (firstPollDoneRef.current) {
          const brandNew = waitingNow.find((c) => !knownWaitingIdsRef.current.has(c.id));
          if (brandNew) {
            toast({
              title: "Cliente esperando en Vali",
              description: `${brandNew.clientName}: "${brandNew.lastMessagePreview || "Quiere hablar con un asesor"}"`,
            });
          }
        }
        knownWaitingIdsRef.current = new Set(waitingNow.map((c) => c.id));
        firstPollDoneRef.current = true;
      } catch {
        // silent network hiccup
      } finally {
        if (!opts?.silent) setLoading(false);
      }
    },
    [getAuthHeaders, selectedId, toast]
  );

  // Background polling (5s when open, 25s when closed; paused when tab is hidden)
  useEffect(() => {
    if (!firebaseUser) return;
    const isHidden = () => typeof document !== "undefined" && document.hidden;
    if (!isHidden()) fetchInbox({ silent: true });
    const intervalMs = open ? 5000 : 25000;
    const id = window.setInterval(() => {
      if (isHidden()) return;
      fetchInbox({ silent: true });
    }, intervalMs);
    const onVisibility = () => {
      if (!isHidden()) fetchInbox({ silent: true });
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [firebaseUser, open, fetchInbox]);

  useEffect(() => {
    if (open && selectedChat) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [open, selectedChat?.id, selectedChat?.messages.length]);

  const handleSelectThread = (chatId: string) => {
    setSelectedId(chatId);
    fetchInbox({ silent: true, targetChatId: chatId });
  };

  const handleStaffAction = async (
    action: "staff_claim" | "staff_reply" | "staff_close",
    message?: string
  ) => {
    if (!selectedChat || sending) return;
    const headers = await getAuthHeaders();
    if (!headers) return;

    setSending(true);
    try {
      const res = await fetch("/api/vali/live-chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          action,
          chatId: selectedChat.id,
          message,
        }),
      });
      const data = await res.json().catch(() => null);
      if (res.ok && data?.ok) {
        if (action === "staff_reply") setDraft("");
        await fetchInbox({ silent: true, targetChatId: selectedChat.id });
      } else {
        toast({
          title: "No se pudo completar",
          description: data?.error || "Intentá nuevamente en unos segundos.",
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Error de conexión",
        description: "No pudimos comunicarnos con el servidor.",
        variant: "destructive",
      });
    } finally {
      setSending(false);
    }
  };

  const handleSendReply = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    handleStaffAction("staff_reply", clean);
  };

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="icon"
        onClick={() => {
          setOpen(true);
          fetchInbox({ silent: false });
        }}
        className={cn(
          "relative h-9 w-9 rounded-lg border-border/80 bg-background hover:bg-muted shrink-0",
          waitingCount > 0 && "border-emerald-500/60 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
        )}
        title={
          waitingCount > 0
            ? `${waitingCount} cliente${waitingCount === 1 ? "" : "s"} esperando asesor en Vali`
            : "Chats en vivo de Vali"
        }
        aria-label="Abrir chats en vivo de Vali"
        data-vali-live-inbox={role}
      >
        <Headphones className="h-4 w-4" />
        {waitingCount > 0 && (
          <span className="absolute -top-1.5 -right-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-600 px-1 text-[10px] font-bold text-white shadow animate-pulse">
            {waitingCount > 9 ? "9+" : waitingCount}
          </span>
        )}
      </Button>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl w-[95vw] h-[82vh] max-h-[680px] p-0 gap-0 flex flex-col overflow-hidden">
          <DialogHeader className="px-4 py-3 border-b border-border/70 bg-card shrink-0 flex flex-row items-center justify-between space-y-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="h-8 w-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                <Headphones className="h-4 w-4" />
              </div>
              <div className="min-w-0">
                <DialogTitle className="text-sm sm:text-base font-bold truncate">
                  Atención en vivo · Chat de Vali
                </DialogTitle>
                <p className="text-[11px] text-muted-foreground truncate">
                  {waitingCount > 0
                    ? `${waitingCount} ${waitingCount === 1 ? "consulta en espera" : "consultas en espera"} · Vali te sugiere respuestas en tiempo real`
                    : "Respondé a los clientes que piden asesor desde el chat de Vali"}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1.5 pr-6">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={() => fetchInbox({ silent: false })}
                disabled={loading}
                title="Actualizar chats"
              >
                <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
              </Button>
            </div>
          </DialogHeader>

          {unavailable ? (
            <div className="flex-1 flex flex-col items-center justify-center p-6 text-center space-y-2">
              <Headphones className="h-8 w-8 text-muted-foreground opacity-60" />
              <p className="text-sm font-semibold">Chat en vivo no disponible en este entorno</p>
              <p className="text-xs text-muted-foreground max-w-sm">
                Verificá que Firebase Admin esté habilitado en el servidor. Mientras tanto, los clientes siguen viendo el botón directo de WhatsApp.
              </p>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col md:flex-row">
              {/* Left thread list */}
              <aside className="md:w-72 border-b md:border-b-0 md:border-r border-border/70 bg-muted/20 overflow-y-auto max-h-44 md:max-h-none shrink-0">
                {chats.length === 0 ? (
                  <div className="p-6 text-center text-xs text-muted-foreground space-y-1">
                    <MessageCircle className="h-6 w-6 mx-auto opacity-45" />
                    <p>No hay conversaciones derivadas todavía.</p>
                    <p className="text-[11px]">Cuando un cliente pida hablar con un asesor en Vali, va a aparecer acá.</p>
                  </div>
                ) : (
                  <div className="divide-y divide-border/50">
                    {chats.map((chat) => {
                      const active = chat.id === selectedId;
                      return (
                        <button
                          key={chat.id}
                          type="button"
                          onClick={() => handleSelectThread(chat.id)}
                          className={cn(
                            "w-full text-left px-3 py-2.5 transition-colors hover:bg-muted/60 space-y-1",
                            active && "bg-primary/10 border-l-2 border-l-primary"
                          )}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-foreground truncate">
                              {chat.clientName}
                            </span>
                            <span className="text-[10px] text-muted-foreground shrink-0">
                              {formatShortTime(chat.updatedAt)}
                            </span>
                          </div>
                          <p className="text-[11px] text-muted-foreground line-clamp-1">
                            {chat.lastMessagePreview || "Solicitó asesor"}
                          </p>
                          <div className="flex items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex items-center rounded-full px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide",
                                chat.status === "waiting"
                                  ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                  : chat.status === "active"
                                    ? "bg-blue-500/15 text-blue-700 dark:text-blue-300"
                                    : "bg-muted text-muted-foreground"
                              )}
                            >
                              {chat.status === "waiting"
                                ? "En espera"
                                : chat.status === "active"
                                  ? "Activa"
                                  : "Cerrada"}
                            </span>
                            {chat.assignedStaffName && (
                              <span className="text-[10px] text-muted-foreground truncate">
                                · {chat.assignedStaffName}
                              </span>
                            )}
                            {chat.unreadForStaff > 0 && (
                              <span className="ml-auto rounded-full bg-emerald-600 px-1.5 text-[9px] font-bold text-white">
                                {chat.unreadForStaff}
                              </span>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </aside>

              {/* Right active conversation */}
              <div className="flex-1 min-h-0 flex flex-col bg-background">
                {!selectedChat ? (
                  <div className="flex-1 flex items-center justify-center p-6 text-xs text-muted-foreground">
                    Elegí una conversación para responderle al cliente.
                  </div>
                ) : (
                  <>
                    {/* Thread header */}
                    <div className="px-3.5 py-2 border-b border-border/70 bg-card flex flex-wrap items-center justify-between gap-2 shrink-0">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-foreground truncate">
                          {selectedChat.clientName}
                        </p>
                        <p className="text-[10px] text-muted-foreground truncate">
                          Página: {selectedChat.clientPath || "/"}
                          {selectedChat.assignedStaffName
                            ? ` · Atiende: ${selectedChat.assignedStaffName}`
                            : " · Sin asignar"}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {selectedChat.whatsappEscalationUrl && (
                          <a
                            href={selectedChat.whatsappEscalationUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 h-7 px-2.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-semibold hover:bg-emerald-500/20"
                          >
                            <MessageCircle className="h-3 w-3" />
                            <span>WhatsApp</span>
                            <ExternalLink className="h-2.5 w-2.5 opacity-75" />
                          </a>
                        )}
                        {selectedChat.status === "waiting" && (
                          <Button
                            type="button"
                            size="sm"
                            className="h-7 px-2.5 text-[11px] bg-emerald-600 hover:bg-emerald-700 text-white"
                            disabled={sending}
                            onClick={() => handleStaffAction("staff_claim")}
                          >
                            <UserCheck className="h-3 w-3 mr-1" />
                            Atender chat
                          </Button>
                        )}
                        {selectedChat.status !== "closed" && (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-7 px-2 text-[11px]"
                            disabled={sending}
                            onClick={() => handleStaffAction("staff_close")}
                          >
                            <X className="h-3 w-3 mr-1" />
                            Finalizar
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Messages */}
                    <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
                      {selectedChat.messages.map((m) => {
                        if (m.sender === "system") {
                          return (
                            <div key={m.id} className="text-center">
                              <span className="inline-block rounded-full bg-muted px-2.5 py-0.5 text-[10px] text-muted-foreground">
                                {m.text}
                              </span>
                            </div>
                          );
                        }
                        const isStaff = m.sender === "staff";
                        return (
                          <div
                            key={m.id}
                            className={cn(
                              "flex flex-col max-w-[82%] space-y-0.5",
                              isStaff ? "ml-auto items-end" : "mr-auto items-start"
                            )}
                          >
                            <span className="text-[10px] text-muted-foreground px-1">
                              {m.senderName} · {formatShortTime(m.createdAt)}
                            </span>
                            <div
                              className={cn(
                                "rounded-2xl px-3 py-2 text-xs leading-relaxed whitespace-pre-wrap",
                                isStaff
                                  ? "bg-primary text-primary-foreground rounded-tr-sm"
                                  : "bg-card border border-border/80 text-foreground rounded-tl-sm"
                              )}
                            >
                              {m.text}
                            </div>
                          </div>
                        );
                      })}
                      <div ref={endRef} />
                    </div>

                    {/* Vali Suggested Replies */}
                    {suggestedReplies.length > 0 && selectedChat.status !== "closed" && (
                      <div className="px-3 py-2 border-t border-border/60 bg-primary/5 space-y-1.5 shrink-0">
                        <p className="text-[10px] font-bold text-primary flex items-center gap-1">
                          <Sparkles className="h-3 w-3" />
                          <span>Sugerencias de Vali (tocá para cargar o editá antes de enviar)</span>
                        </p>
                        <div className="flex flex-col gap-1 max-h-24 overflow-y-auto">
                          {suggestedReplies.map((suggestion, idx) => (
                            <button
                              key={idx}
                              type="button"
                              onClick={() => setDraft(suggestion)}
                              className="text-left rounded-lg border border-primary/25 bg-card hover:border-primary/60 hover:bg-primary/5 px-2.5 py-1.5 text-[11px] text-foreground leading-snug transition-colors"
                            >
                              {suggestion}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Reply composer */}
                    {selectedChat.status === "closed" ? (
                      <div className="px-3.5 py-2.5 border-t border-border/70 bg-muted/30 flex items-center justify-center gap-1.5 text-[11px] text-muted-foreground shrink-0">
                        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                        <span>Conversación finalizada.</span>
                      </div>
                    ) : (
                      <form
                        onSubmit={handleSendReply}
                        className="p-2.5 border-t border-border/70 bg-card flex items-center gap-2 shrink-0"
                      >
                        <input
                          type="text"
                          value={draft}
                          onChange={(e) => setDraft(e.target.value)}
                          placeholder="Escribile tu respuesta al cliente..."
                          disabled={sending}
                          className="flex-1 h-9 px-3 rounded-xl border border-input bg-background text-xs text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
                        />
                        <Button
                          type="submit"
                          size="sm"
                          disabled={sending || !draft.trim()}
                          className="h-9 px-3 rounded-xl"
                        >
                          {sending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <>
                              <Send className="h-3.5 w-3.5 mr-1" />
                              Enviar
                            </>
                          )}
                        </Button>
                      </form>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}
