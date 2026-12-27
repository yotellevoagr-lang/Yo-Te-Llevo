"use client";

import React, { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from "@/components/ui/sheet";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  Bot,
  User,
  Send,
  RotateCcw,
  MessageCircle,
  Calendar,
  MapPin,
  Eye,
  Ticket,
  Phone,
  Mail,
  Instagram,
  Facebook,
  Map as MapIcon,
  ExternalLink,
  Cloud,
  Thermometer,
  Droplets,
  ArrowLeftRight,
  Star,
  Clock,
  RefreshCw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useRouter } from "next/navigation";
import { format } from "date-fns";
import { es } from "date-fns/locale";
import { useAuth } from "@/components/auth/auth-provider";
import { getAllFromCollection_client, getDocumentById, getReservationsForPassenger } from "@/lib/firestore-services";
import {
  getPublicCatalog,
  hydrateCatalogTours,
  isPublicCatalogConfigured,
} from "@/lib/public-catalog-client";
import type { Reservation, Tour, BoardingPoint } from "@/lib/types";

const WhatsAppIcon = ({ className }: { className?: string }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className}>
    <path d="M17.472 14.382c-.297-.149-.88-.436-1.017-.486-.137-.05-.282-.075-.427.05-.145.122-.458.583-.563.708-.104.122-.208.147-.386.022-.178-.122-1.072-.368-2.04-1.25-.76-.695-1.27-1.558-1.417-1.823-.145-.265-.015-.422.104-.563.102-.125.232-.208.335-.308.102-.1.153-.175.231-.285.078-.11.038-.213-.015-.335-.053-.125-.478-1.153-.655-1.578-.172-.423-.348-.368-.478-.368h-.137c-.137 0-.358.05-.535.25-.178.2-.655.633-.655 1.538 0 .903.67 1.785.764 1.908.096.123 1.303 2.083 3.25 2.873.432.178.765.285 1.026.368.423.137.804.113.972.05.19-.075.583-.242.667-.478.083-.23.083-.448.058-.478-.025-.03-.149-.075-.323-.15z" />
    <path d="M12.002 2.002c-5.522 0-9.998 4.476-9.998 9.998 0 1.758.455 3.42 1.258 4.896L2 22l5.244-1.378c1.42.758 3.036 1.18 4.756 1.18 5.522 0 9.998-4.476 9.998-9.998s-4.476-9.998-9.998-9.998zm0 18.156c-1.603 0-3.14-.38-4.502-1.078l-.322-.192-3.35 1.042 1.058-3.264-.213-.342c-.75-1.205-1.153-2.61-1.153-4.088 0-4.524 3.67-8.198 8.198-8.198 4.524 0 8.198 3.674 8.198 8.198s-3.674 8.198-8.198 8.198z" />
  </svg>
);

interface TourData {
  id: string;
  destination: string;
  date: string;
  price: number;
  currency: string;
  days?: number;
  nights?: number;
  backgroundImage?: string;
  gallery?: { url: string; type: string }[];
  isFeatured?: boolean;
  availableSeats?: number;
  tags?: string[];
  description?: string;
  cancellationPolicy?: string;
  departureTime?: string;
  departurePoint?: string;
}

interface WeatherData {
  city: string;
  temp: string;
  feelsLike: string;
  desc: string;
  humidity: string;
  forecast: string;
}

interface LinkData {
  text: string;
  url: string;
  icon?: string;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  tours?: TourData[];
  links?: LinkData[];
  media?: { type: "image" | "video"; url: string };
  weather?: WeatherData;
  isComparison?: boolean;
  isError?: boolean;
  retryPrompt?: string;
}

function openExternalSafe(url: string) {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noopener noreferrer";
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
}

/**
 * Safely renders lightweight inline markdown (**bold**) and line breaks without dangerouslySetInnerHTML.
 */
function FormattedMessageText({ text }: { text: string }) {
  const lines = text.split("\n");
  return (
    <div className="space-y-1.5 break-words">
      {lines.map((line, lineIdx) => {
        if (!line.trim()) {
          return <div key={lineIdx} className="h-1" />;
        }
        const segments = line.split(/(\*\*[^*]+\*\*)/g);
        return (
          <p key={lineIdx} className="leading-relaxed">
            {segments.map((seg, segIdx) => {
              if (seg.startsWith("**") && seg.endsWith("**") && seg.length > 4) {
                return (
                  <strong key={segIdx} className="font-semibold">
                    {seg.slice(2, -2)}
                  </strong>
                );
              }
              return <React.Fragment key={segIdx}>{seg}</React.Fragment>;
            })}
          </p>
        );
      })}
    </div>
  );
}

const getLinkIcon = (icon?: string) => {
  switch (icon) {
    case "whatsapp":
      return <WhatsAppIcon className="h-4 w-4" />;
    case "phone":
      return <Phone className="h-4 w-4" />;
    case "email":
      return <Mail className="h-4 w-4" />;
    case "instagram":
      return <Instagram className="h-4 w-4" />;
    case "facebook":
      return <Facebook className="h-4 w-4" />;
    case "map":
      return <MapIcon className="h-4 w-4" />;
    default:
      return <ExternalLink className="h-4 w-4" />;
  }
};

const WELCOME_MESSAGE =
  "¡Hola! Soy el asistente virtual de **YO TE LLEVO**.\n\nPuedo ayudarte a buscar destinos, comparar salidas, revisar el clima, encontrar opciones según tu presupuesto o consultar el estado de tus reservas. ¿Qué te gustaría saber?";

function parseFirestoreDate(raw: unknown): Date | null {
  if (!raw) return null;
  if (raw instanceof Date) return Number.isNaN(raw.getTime()) ? null : raw;
  if (typeof raw === "object" && raw !== null && "toDate" in raw && typeof (raw as any).toDate === "function") {
    const d = (raw as any).toDate();
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d : null;
  }
  if (typeof raw === "object" && raw !== null && "seconds" in raw) {
    return new Date(Number((raw as any).seconds) * 1000);
  }
  const d = new Date(raw as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
}

export default function AIChatbot() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [whatsappNumber, setWhatsappNumber] = useState<string | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement>(null);
  const router = useRouter();
  const { user, firebaseUser, loading: authLoading } = useAuth();

  const scrollToBottom = () => {
    if (scrollAreaRef.current) {
      const viewport = scrollAreaRef.current.querySelector("div[data-radix-scroll-area-viewport]");
      if (viewport) {
        setTimeout(() => {
          viewport.scrollTop = viewport.scrollHeight;
        }, 80);
      }
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isLoading]);

  useEffect(() => {
    if (isOpen && messages.length === 0) {
      setMessages([{ role: "assistant", content: WELCOME_MESSAGE }]);
    }
  }, [isOpen, messages.length]);

  useEffect(() => {
    try {
      const cachedGeneral = localStorage.getItem("ytl_general_settings");
      if (cachedGeneral) {
        const parsed = JSON.parse(cachedGeneral);
        if (parsed?.mainWhatsappNumber) {
          setWhatsappNumber(String(parsed.mainWhatsappNumber).replace(/\D/g, ""));
          return;
        }
      }
    } catch {
      // ignore
    }
    if (isPublicCatalogConfigured()) {
      getPublicCatalog()
        .then((catalog) => {
          const num = catalog?.settings?.general?.mainWhatsappNumber;
          if (num) {
            setWhatsappNumber(String(num).replace(/\D/g, ""));
          }
        })
        .catch(() => {});
      return;
    }
    getDocumentById<{ mainWhatsappNumber?: string }>("settings", "general")
      .then((d) => {
        if (d?.mainWhatsappNumber) {
          setWhatsappNumber(String(d.mainWhatsappNumber).replace(/\D/g, ""));
        }
      })
      .catch(() => {});
  }, []);

  const buildUserContext = async () => {
    if (authLoading || !user) return undefined;
    const displayName = (user as any).fullName || (user as any).name || (user as any).firstName || undefined;
    try {
      let myRes: Reservation[];
      let allTours: Tour[];
      let allBps: BoardingPoint[];
      if (isPublicCatalogConfigured()) {
        const [resList, catalog] = await Promise.all([
          getReservationsForPassenger(user.id),
          getPublicCatalog(),
        ]);
        myRes = resList;
        allTours = hydrateCatalogTours(catalog?.tours);
        allBps = catalog?.boardingPoints || [];
      } else {
        const [resList, toursList, bpsList] = await Promise.all([
          getReservationsForPassenger(user.id),
          getAllFromCollection_client<Tour>("tours"),
          getAllFromCollection_client<BoardingPoint>("boarding_points"),
        ]);
        myRes = resList;
        allTours = toursList;
        allBps = bpsList;
      }

      const tourMap = new Map<string, Tour>();
      for (const t of allTours) tourMap.set(t.id, t);
      const bpMap = new Map<string, BoardingPoint>();
      for (const bp of allBps) bpMap.set(bp.id, bp);

      const pastDest: string[] = [];
      const upcomingDest: string[] = [];
      const upcomingReservations: Array<{
        destination: string;
        date: string;
        status: string;
        paymentStatus: string;
        balance?: number;
        seats?: string;
        boardingPoint?: string;
      }> = [];

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);

      for (const res of myRes) {
        const tour = tourMap.get(res.tripId);
        if (!tour) continue;
        const dt = parseFirestoreDate(tour.date);
        const dateLabel = dt
          ? dt.toLocaleDateString("es-AR", { day: "2-digit", month: "long", year: "numeric" })
          : "Fecha a confirmar";

        if (dt && dt < todayStart) {
          pastDest.push(tour.destination);
        } else {
          upcomingDest.push(tour.destination);
          const paidSum = (res.installments?.details || []).reduce(
            (sum, d) => sum + (d.isPaid ? d.amount : 0),
            0
          );
          const balance = res.paymentStatus === "Pagado" ? 0 : Math.max(0, (res.finalPrice || 0) - paidSum);
          const seats = [
            ...(res.assignedSeats || []).map((s) => s.seatId),
            ...(res.assignedCabins || []).map((c) => `Cam. ${c.cabinId}`),
          ].join(", ");
          const bp = res.boardingPointId ? bpMap.get(res.boardingPointId)?.name : tour.departurePoint;

          upcomingReservations.push({
            destination: tour.destination,
            date: dateLabel,
            status: res.status,
            paymentStatus: res.paymentStatus,
            balance,
            seats: seats || undefined,
            boardingPoint: bp || undefined,
          });
        }
      }

      return {
        name: displayName,
        pastDestinations: [...new Set(pastDest)],
        upcomingDestinations: [...new Set(upcomingDest)],
        upcomingReservations,
      };
    } catch {
      return { name: displayName };
    }
  };

  const sendMessage = async (overrideInput?: string, isRetry = false) => {
    const text = (overrideInput ?? input).trim();
    if (!text || isLoading) return;
    setInput("");

    const baseMessages = isRetry
      ? messages.filter((m) => !m.isError)
      : [...messages, { role: "user" as const, content: text }];

    setMessages(baseMessages);

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "En este momento estás sin conexión a internet y el asistente requiere conexión para responder.\n\nMientras tanto podés consultar los viajes cargados y retomar apenas vuelvas a tener señal.",
          isError: true,
          retryPrompt: text,
        },
      ]);
      return;
    }

    setIsLoading(true);

    try {
      const userContext = await buildUserContext();

      const headers: Record<string, string> = { "Content-Type": "application/json" };
      if (firebaseUser) {
        try {
          const idToken = await firebaseUser.getIdToken();
          if (idToken) headers.Authorization = `Bearer ${idToken}`;
        } catch {
          // Proceed without auth header
        }
      }

      const response = await fetch("/api/chat", {
        method: "POST",
        headers,
        body: JSON.stringify({
          messages: baseMessages
            .filter((m) => !m.isError)
            .map((m) => ({
              role: m.role === "assistant" ? "model" : "user",
              content: m.content,
            })),
          userContext,
        }),
      });

      const data = await response.json().catch(() => ({}));

      if (response.ok && data.success && data.message) {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content: data.message,
            tours: data.tours || undefined,
            links: data.links || undefined,
            media: data.media || undefined,
            weather: data.weather || undefined,
            isComparison: Boolean(data.isComparison),
          },
        ]);
      } else {
        setMessages((prev) => [
          ...prev,
          {
            role: "assistant",
            content:
              data.error ||
              "No pudimos procesar tu consulta en este momento. Por favor, intentá de nuevo.",
            isError: true,
            retryPrompt: text,
          },
        ]);
      }
    } catch {
      setMessages((prev) => [
        ...prev,
        {
          role: "assistant",
          content:
            "Hubo un problema de conexión al consultar al asistente. Verificá tu señal e intentá nuevamente.",
          isError: true,
          retryPrompt: text,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const resetChat = () => {
    setMessages([{ role: "assistant", content: WELCOME_MESSAGE }]);
  };

  const handleViewTour = (tourId: string) => {
    router.push(`/booking/${tourId}`);
    setIsOpen(false);
  };

  const handleLinkClick = (url: string) => {
    if (url.startsWith("/")) {
      router.push(url);
      setIsOpen(false);
    } else {
      openExternalSafe(url);
    }
  };

  const formatTourDate = (dateStr: string) => {
    try {
      return format(new Date(dateStr), "d 'de' MMMM", { locale: es });
    } catch {
      return dateStr;
    }
  };

  const formatPrice = (price: number, currency: string) =>
    currency === "USD" ? `USD $${price.toLocaleString("es-AR")}` : `$${price.toLocaleString("es-AR")}`;

  const openWhatsApp = () => {
    if (!whatsappNumber) return;
    const lastTours = messages.filter((m) => m.tours?.length).slice(-1)[0]?.tours;
    const tourMsg =
      lastTours?.length === 1 ? ` Me interesa el viaje a ${lastTours[0].destination}.` : "";
    openExternalSafe(
      `https://wa.me/${whatsappNumber}?text=${encodeURIComponent(
        `Hola! Estoy consultando desde el chat de la web.${tourMsg}`
      )}`
    );
  };

  const quickFilters = [
    ...(user
      ? [{ label: "Mis reservas", prompt: "¿Cómo está el estado de mis reservas y próximos viajes?" }]
      : []),
    { label: "Ver viajes", prompt: "Mostrame todos los viajes disponibles" },
    { label: "Más baratos", prompt: "¿Cuál es el viaje más económico disponible?" },
    { label: "Comparar", prompt: "Quiero comparar dos viajes disponibles" },
    { label: "Clima", prompt: "¿Qué clima hace en el destino de nuestra próxima salida?" },
    { label: "Cómo reservar", prompt: "¿Cómo hago para reservar y pagar un viaje?" },
    { label: "Contacto", prompt: "Datos de contacto de la agencia" },
  ];

  const userFirstName = ((user as any)?.fullName || (user as any)?.name || "").split(" ")[0];

  return (
    <>
      {/* Botón flotante del chat */}
      <div className="relative group/chat flex items-center">
        <span
          className={cn(
            "absolute right-16 whitespace-nowrap text-xs font-semibold px-3 py-1.5 rounded-lg shadow-lg",
            "bg-background/95 backdrop-blur-md border border-border text-foreground",
            "opacity-0 group-hover/chat:opacity-100 pointer-events-none",
            "transition-all duration-200 translate-x-2 group-hover/chat:translate-x-0",
            "hidden sm:flex items-center gap-1.5 z-20"
          )}
        >
          <span>Asistente de Viajes</span>
        </span>

        <Button
          onClick={() => setIsOpen(true)}
          size="icon"
          className={cn(
            "relative h-12 w-12 sm:h-14 sm:w-14 rounded-full shadow-lg",
            "bg-primary hover:bg-primary/90 text-primary-foreground",
            "transition-transform duration-200 hover:scale-105 active:scale-95",
            "focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2"
          )}
          aria-label="Abrir asistente virtual de viajes"
        >
          <MessageCircle className="h-6 w-6" />
        </Button>
      </div>

      <Sheet open={isOpen} onOpenChange={setIsOpen}>
        <SheetContent
          side="right"
          className="w-full sm:w-[440px] md:w-[460px] flex flex-col p-0 border-l border-border/80 shadow-2xl bg-background"
        >
          {/* Header */}
          <SheetHeader className="p-4 bg-primary text-primary-foreground shrink-0">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Avatar className="h-10 w-10 bg-white/15 border border-white/20">
                  <AvatarFallback className="bg-transparent text-white font-bold">
                    <Bot className="h-5 w-5 text-white" />
                  </AvatarFallback>
                </Avatar>
                <div>
                  <SheetTitle className="text-white text-base font-bold tracking-tight">
                    Asistente de Viajes
                  </SheetTitle>
                  <SheetDescription className="text-white/80 text-xs font-normal">
                    {userFirstName ? `Hola, ${userFirstName} · ` : ""}Atención al viajero · YO TE LLEVO
                  </SheetDescription>
                </div>
              </div>

              <div className="flex items-center gap-1">
                {whatsappNumber && (
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={openWhatsApp}
                    className="h-8 w-8 text-white hover:bg-white/20 rounded-lg transition-colors"
                    title="Continuar por WhatsApp"
                  >
                    <WhatsAppIcon className="h-4 w-4" />
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={resetChat}
                  className="h-8 w-8 text-white hover:bg-white/20 rounded-lg transition-colors"
                  title="Reiniciar conversación"
                >
                  <RotateCcw className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </SheetHeader>

          {/* Historial de mensajes */}
          <ScrollArea className="flex-1 p-4 bg-muted/20" ref={scrollAreaRef}>
            <div className="space-y-4">
              {messages.map((message, index) => (
                <div key={index} className="space-y-3">
                  <div
                    className={cn(
                      "flex gap-2.5",
                      message.role === "user" ? "flex-row-reverse" : "flex-row"
                    )}
                  >
                    <Avatar
                      className={cn(
                        "h-8 w-8 shrink-0 rounded-full mt-0.5",
                        message.role === "user"
                          ? "bg-secondary text-secondary-foreground"
                          : "bg-primary/10 border border-primary/20 text-primary"
                      )}
                    >
                      <AvatarFallback className="bg-transparent text-xs font-medium">
                        {message.role === "user" ? (
                          <User className="h-4 w-4" />
                        ) : (
                          <Bot className="h-4 w-4 text-primary" />
                        )}
                      </AvatarFallback>
                    </Avatar>

                    <div
                      className={cn(
                        "rounded-2xl px-4 py-3 max-w-[85%] text-sm",
                        message.role === "user"
                          ? "bg-primary text-primary-foreground rounded-tr-sm"
                          : message.isError
                          ? "bg-destructive/10 border border-destructive/30 text-foreground rounded-tl-sm"
                          : "bg-card border border-border/80 text-foreground rounded-tl-sm"
                      )}
                    >
                      <FormattedMessageText text={message.content} />
                      {message.isError && message.retryPrompt && (
                        <div className="mt-2.5 pt-2 border-t border-destructive/20">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-7 text-xs gap-1.5"
                            onClick={() => sendMessage(message.retryPrompt, true)}
                          >
                            <RefreshCw className="h-3 w-3" />
                            Reintentar
                          </Button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Media adjunta */}
                  {message.media && (
                    <div className="ml-10 rounded-xl overflow-hidden border border-border max-w-[300px]">
                      {message.media.type === "video" ? (
                        <video src={message.media.url} controls className="w-full h-auto" />
                      ) : (
                        <img
                          src={message.media.url}
                          alt="Imagen del viaje"
                          referrerPolicy="no-referrer"
                          className="w-full h-auto object-cover"
                        />
                      )}
                    </div>
                  )}

                  {/* Widget del Clima */}
                  {message.weather && (
                    <div className="ml-10 rounded-xl border border-border bg-card p-3.5 space-y-2.5 max-w-[320px]">
                      <div className="flex items-center justify-between text-sm font-semibold">
                        <div className="flex items-center gap-2 text-primary">
                          <Cloud className="h-4 w-4" />
                          <span>Clima en {message.weather.city}</span>
                        </div>
                        <span className="text-xs text-muted-foreground font-normal">
                          {message.weather.desc}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-2 text-xs">
                        <div className="flex items-center gap-2 bg-muted/50 rounded-lg p-2">
                          <Thermometer className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                          <div>
                            <span className="font-bold text-foreground text-sm tabular-nums">
                              {message.weather.temp}
                            </span>
                            <span className="block text-[11px] text-muted-foreground tabular-nums">
                              Sens. {message.weather.feelsLike}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 bg-muted/50 rounded-lg p-2">
                          <Droplets className="h-3.5 w-3.5 text-sky-600 shrink-0" />
                          <div>
                            <span className="font-bold text-foreground text-sm tabular-nums">
                              {message.weather.humidity}
                            </span>
                            <span className="block text-[11px] text-muted-foreground">Humedad</span>
                          </div>
                        </div>
                      </div>
                      {message.weather.forecast && (
                        <div className="text-[11px] text-muted-foreground border-t border-border/60 pt-2 tabular-nums">
                          <span className="font-semibold text-foreground">Próximos días: </span>
                          {message.weather.forecast}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Comparación de viajes */}
                  {message.isComparison && message.tours && message.tours.length >= 2 && (
                    <div className="ml-10 max-w-[360px] space-y-2">
                      <div className="flex items-center gap-1.5 text-xs font-semibold text-primary">
                        <ArrowLeftRight className="h-3.5 w-3.5" /> Comparativa de opciones
                      </div>
                      <div className="grid grid-cols-2 gap-2">
                        {message.tours.slice(0, 2).map((tour) => (
                          <div
                            key={tour.id}
                            className="rounded-xl border border-border/80 bg-card overflow-hidden hover:border-primary/50 transition-colors flex flex-col"
                          >
                            {tour.backgroundImage && (
                              <img
                                src={tour.backgroundImage}
                                alt={tour.destination}
                                referrerPolicy="no-referrer"
                                className="h-20 w-full object-cover"
                              />
                            )}
                            <div className="p-2.5 flex-1 flex flex-col justify-between space-y-2">
                              <div>
                                <p className="font-semibold text-xs leading-tight line-clamp-1">
                                  {tour.destination}
                                </p>
                                <div className="text-[11px] text-muted-foreground space-y-0.5 mt-1">
                                  <div className="flex items-center gap-1">
                                    <Calendar className="h-2.5 w-2.5" />
                                    {formatTourDate(tour.date)}
                                  </div>
                                  {(tour.days || tour.nights) && (
                                    <div className="flex items-center gap-1">
                                      <MapPin className="h-2.5 w-2.5" />
                                      {tour.days}D/{tour.nights}N
                                    </div>
                                  )}
                                </div>
                              </div>

                              <div>
                                <p className="text-xs font-bold text-primary mb-1.5 tabular-nums">
                                  {formatPrice(tour.price, tour.currency)}
                                </p>
                                <Button
                                  size="sm"
                                  className="w-full text-[11px] h-7 px-2 rounded-md"
                                  onClick={() => handleViewTour(tour.id)}
                                >
                                  <Ticket className="h-2.5 w-2.5 mr-1" />
                                  Ver y reservar
                                </Button>
                              </div>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Tarjetas de viajes recomendados */}
                  {!message.isComparison && message.tours && message.tours.length > 0 && (
                    <div className="ml-10 space-y-3">
                      {message.tours.map((tour) => (
                        <div
                          key={tour.id}
                          className="rounded-xl border border-border/80 bg-card overflow-hidden hover:border-primary/40 transition-colors"
                        >
                          {tour.backgroundImage && (
                            <div className="h-28 relative overflow-hidden bg-muted">
                              <img
                                src={tour.backgroundImage}
                                alt={tour.destination}
                                referrerPolicy="no-referrer"
                                className="w-full h-full object-cover"
                              />
                              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent" />
                              <div className="absolute bottom-2 left-3 right-3 flex items-baseline justify-between text-white">
                                <h4 className="font-bold text-sm truncate">{tour.destination}</h4>
                                <span className="text-sm font-bold text-amber-300 shrink-0 ml-2 tabular-nums">
                                  {formatPrice(tour.price, tour.currency)}
                                </span>
                              </div>
                            </div>
                          )}

                          <div className="p-3 space-y-2.5">
                            {!tour.backgroundImage && (
                              <div className="flex items-baseline justify-between">
                                <h4 className="font-bold text-sm text-foreground">{tour.destination}</h4>
                                <span className="text-sm font-bold text-primary tabular-nums">
                                  {formatPrice(tour.price, tour.currency)}
                                </span>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                              <span className="inline-flex items-center gap-1">
                                <Calendar className="h-3 w-3 text-primary/70" />
                                {formatTourDate(tour.date)}
                              </span>
                              {tour.days && tour.nights && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {tour.days}D / {tour.nights}N
                                  </span>
                                </>
                              )}
                              {tour.departureTime && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-1">
                                    <Clock className="h-3 w-3 text-primary/70" />
                                    {tour.departureTime}
                                  </span>
                                </>
                              )}
                              {tour.isFeatured && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="inline-flex items-center gap-0.5 text-amber-600 dark:text-amber-400 font-medium">
                                    <Star className="h-3 w-3 fill-current" /> Destacado
                                  </span>
                                </>
                              )}
                            </div>

                            {tour.description && (
                              <p className="text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                                {tour.description}
                              </p>
                            )}

                            <div className="flex gap-2 pt-1.5 border-t border-border/50">
                              <Button
                                size="sm"
                                variant="outline"
                                className="flex-1 text-xs h-8 rounded-lg"
                                onClick={() => handleViewTour(tour.id)}
                              >
                                <Eye className="h-3 w-3 mr-1.5" /> Ver detalles
                              </Button>
                              <Button
                                size="sm"
                                className="flex-1 text-xs h-8 rounded-lg"
                                onClick={() => handleViewTour(tour.id)}
                              >
                                <Ticket className="h-3 w-3 mr-1.5" /> Reservar
                              </Button>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Links de acción */}
                  {message.links && message.links.length > 0 && (
                    <div className="ml-10 grid grid-cols-2 gap-2 max-w-[320px]">
                      {message.links.map((link, linkIndex) => (
                        <Button
                          key={linkIndex}
                          variant="outline"
                          size="sm"
                          className="text-xs gap-1.5 h-8 justify-start px-2.5 truncate rounded-lg hover:border-primary/50"
                          onClick={() => handleLinkClick(link.url)}
                        >
                          <span className="shrink-0">{getLinkIcon(link.icon)}</span>
                          <span className="truncate">{link.text}</span>
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              ))}

              {/* Indicador de carga */}
              {isLoading && (
                <div className="flex gap-2.5 items-center">
                  <Avatar className="h-8 w-8 shrink-0 bg-primary/10 border border-primary/20 text-primary">
                    <AvatarFallback className="bg-transparent">
                      <Bot className="h-4 w-4 text-primary" />
                    </AvatarFallback>
                  </Avatar>
                  <div className="rounded-2xl rounded-tl-sm px-4 py-2.5 bg-card border border-border/80 flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">Consultando información...</span>
                  </div>
                </div>
              )}

              {/* Sugerencias rápidas al inicio */}
              {messages.length === 1 && !isLoading && (
                <div className="space-y-2 pt-2">
                  <p className="text-xs font-medium text-muted-foreground text-center">
                    Consultas frecuentes
                  </p>
                  <div className="flex flex-wrap gap-1.5 justify-center">
                    {quickFilters.map((f) => (
                      <button
                        key={f.prompt}
                        type="button"
                        onClick={() => sendMessage(f.prompt)}
                        className="text-xs px-3 py-1.5 rounded-lg bg-background border border-border hover:border-primary hover:text-primary transition-colors font-medium whitespace-nowrap"
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </ScrollArea>

          {/* Input */}
          <div className="p-3.5 border-t border-border/70 bg-background shrink-0">
            <form
              onSubmit={(e) => {
                e.preventDefault();
                sendMessage();
              }}
              className="relative flex items-center"
            >
              <Input
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={handleKeyPress}
                placeholder="Preguntá por viajes, presupuestos, clima o tu reserva..."
                disabled={isLoading}
                className="pr-12 pl-4 py-2 h-11 rounded-xl bg-muted/50 border-border focus-visible:ring-2 focus-visible:ring-primary/25 text-sm"
              />
              <Button
                type="submit"
                disabled={!input.trim() || isLoading}
                size="icon"
                className="absolute right-1.5 h-8 w-8 rounded-lg"
                aria-label="Enviar mensaje"
              >
                <Send className="h-4 w-4" />
              </Button>
            </form>
            <div className="flex items-center justify-between pt-2 px-1 text-[11px] text-muted-foreground">
              <span>Respuestas con catálogo y reservas en vivo</span>
              <span>Enter para enviar</span>
            </div>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
