"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import {
  QrCode,
  Download,
  FileDown,
  MapPin,
  Clock,
  Armchair,
  Utensils,
  BedDouble,
  Phone,
  MessageCircle,
  CheckCircle2,
  CreditCard,
  ListChecks,
  Plus,
  Trash2,
  Cloud,
  Thermometer,
  Droplets,
  Loader2,
  Users,
  ShieldCheck,
  Calendar,
} from "lucide-react";
import { toPng } from "html-to-image";
import jsPDF from "jspdf";
import { TravelTicket } from "@/components/admin/travel-ticket";
import { generateDisplayID, cn } from "@/lib/utils";
import { wmoCodeToSpanish } from "@/lib/chat-utils";
import type {
  Tour,
  Reservation,
  Passenger,
  BoardingPoint,
  Pension,
  RoomType,
  Ticket,
  GeneralSettings,
} from "@/lib/types";

export type ClientTripModalTab = "pass" | "boarding" | "payments" | "checklist";

interface ChecklistItem {
  id: string;
  label: string;
  checked: boolean;
  custom?: boolean;
}

interface QuickWeather {
  locationName: string;
  temp: number;
  feelsLike: number;
  humidity: number;
  condition: string;
  days: Array<{ dateLabel: string; min: number; max: number }>;
}

interface ClientTripDetailDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialTab?: ClientTripModalTab;
  reservation: Reservation | null;
  tour: Tour | null;
  passenger: Passenger | null;
  allPassengers: Passenger[];
  boardingPoints: BoardingPoint[];
  pensions: Pension[];
  roomTypes: RoomType[];
  generalSettings: GeneralSettings | null;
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

function getDefaultChecklist(tour: Tour, hasMinors: boolean): ChecklistItem[] {
  const base: ChecklistItem[] = [
    { id: "dni", label: "DNI físico original vigente (obligatorio para subir al micro)", checked: false },
    { id: "pass", label: "Pase de Abordo con código QR descargado en el celular", checked: false },
    { id: "boarding", label: "Confirmar punto de embarque y llegar 30 min antes", checked: false },
    { id: "bag", label: "Equipaje de mano (agua, cargador, abrigo liviano para el micro)", checked: false },
    { id: "meds", label: "Medicación personal y credencial de obra social / cobertura", checked: false },
  ];
  if (hasMinors) {
    base.splice(1, 0, {
      id: "minor_auth",
      label: "Partida de nacimiento / autorización legal para menores de 18 años",
      checked: false,
    });
  }
  if (tour.category === "internacional") {
    base.splice(1, 0, {
      id: "intl_doc",
      label: "Documentación válida para cruce de frontera (DNI tarjeta o Pasaporte)",
      checked: false,
    });
  }
  return base;
}

export function ClientTripDetailDialog({
  open,
  onOpenChange,
  initialTab = "pass",
  reservation,
  tour,
  passenger,
  allPassengers,
  boardingPoints,
  pensions,
  roomTypes,
  generalSettings,
}: ClientTripDetailDialogProps) {
  const { toast } = useToast();
  const [activeTab, setActiveTab] = useState<ClientTripModalTab>(initialTab);
  const [isExporting, setIsExporting] = useState<"pdf" | "png" | null>(null);
  const [checklist, setChecklist] = useState<ChecklistItem[]>([]);
  const [newChecklistLabel, setNewChecklistLabel] = useState("");
  const [weather, setWeather] = useState<QuickWeather | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  const exportTicketRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (open) {
      setActiveTab(initialTab);
    }
  }, [open, initialTab]);

  // Resolve related records
  const groupPassengers = useMemo(() => {
    if (!reservation) return [];
    const ids = reservation.passengerIds || [];
    return ids
      .map((id) => allPassengers.find((p) => p.id === id))
      .filter((p): p is Passenger => Boolean(p));
  }, [reservation, allPassengers]);

  const hasMinors = useMemo(() => {
    const now = new Date();
    return groupPassengers.some((p) => {
      if (!p.dob) return false;
      const dob = (p.dob as any)?.toDate ? (p.dob as any).toDate() : new Date(p.dob as any);
      if (Number.isNaN(dob.getTime())) return false;
      const age = now.getFullYear() - dob.getFullYear();
      return age < 18;
    });
  }, [groupPassengers]);

  // Load / initialize per-trip checklist from localStorage
  useEffect(() => {
    if (!open || !reservation || !tour) return;
    const key = `ytl_client_checklist_${reservation.id}`;
    try {
      const saved = localStorage.getItem(key);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setChecklist(parsed);
          return;
        }
      }
    } catch {
      // ignore storage errors
    }
    setChecklist(getDefaultChecklist(tour, hasMinors));
  }, [open, reservation, tour, hasMinors]);

  const persistChecklist = (next: ChecklistItem[]) => {
    setChecklist(next);
    if (!reservation) return;
    try {
      localStorage.setItem(`ytl_client_checklist_${reservation.id}`, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  // Load live destination weather when Checklist tab opens
  useEffect(() => {
    if (!open || activeTab !== "checklist" || !tour?.destination) return;
    let cancelled = false;
    const fetchWeather = async () => {
      setWeatherLoading(true);
      try {
        const city = tour.destination.split("+")[0].split("/")[0].trim();
        const geoRes = await fetch(
          `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(city)}&count=3&language=es&format=json`
        );
        if (!geoRes.ok) return;
        const geo = await geoRes.json();
        const results: any[] = geo?.results || [];
        if (results.length === 0) return;
        const loc =
          results.find((r) => r.country_code === "AR") ||
          results.find((r) => ["BR", "UY", "CL", "PY"].includes(r.country_code)) ||
          results[0];

        const wxRes = await fetch(
          `https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code&daily=temperature_2m_min,temperature_2m_max&timezone=auto&forecast_days=4`
        );
        if (!wxRes.ok) return;
        const wx = await wxRes.json();
        if (cancelled || !wx?.current) return;

        const times: string[] = wx.daily?.time || [];
        const mins: number[] = wx.daily?.temperature_2m_min || [];
        const maxs: number[] = wx.daily?.temperature_2m_max || [];

        setWeather({
          locationName: loc.admin1 ? `${loc.name}, ${loc.admin1}` : loc.name,
          temp: Math.round(wx.current.temperature_2m),
          feelsLike: Math.round(wx.current.apparent_temperature),
          humidity: Math.round(wx.current.relative_humidity_2m),
          condition: wmoCodeToSpanish(Number(wx.current.weather_code ?? 0)),
          days: times.slice(0, 4).map((d, i) => {
            const p = d.split("-");
            return {
              dateLabel: p.length === 3 ? `${p[2]}/${p[1]}` : d,
              min: Math.round(mins[i] ?? 0),
              max: Math.round(maxs[i] ?? 0),
            };
          }),
        });
      } catch {
        // silent fallback
      } finally {
        if (!cancelled) setWeatherLoading(false);
      }
    };
    fetchWeather();
    return () => {
      cancelled = true;
    };
  }, [open, activeTab, tour?.destination]);

  if (!reservation || !tour) return null;

  const boardingPoint = boardingPoints.find((b) => b.id === reservation.boardingPointId);
  const pension = pensions.find((p) => p.id === reservation.pensionId);
  const roomType = roomTypes.find((r) => r.id === reservation.roomTypeId);

  const unitWithCoord = tour.transportUnits?.find((u) => u.coordinator);
  const coordinatorName = tour.coordinator || unitWithCoord?.coordinator || "";
  const coordinatorPhone =
    tour.coordinatorPhone || unitWithCoord?.coordinatorPhone || generalSettings?.mainWhatsappNumber || "";

  const seatsText =
    [
      ...(reservation.assignedSeats || []).map((s) => s.seatId),
      ...(reservation.assignedCabins || []).map((c) => `Camarote ${c.cabinId}`),
    ].join(", ") || "A confirmar en embarque";

  const tripDate =
    tour.date instanceof Date
      ? tour.date
      : (tour.date as any)?.toDate
      ? (tour.date as any).toDate()
      : new Date(tour.date);
  const now = new Date();
  const startToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startTrip = new Date(tripDate.getFullYear(), tripDate.getMonth(), tripDate.getDate()).getTime();
  const diffDays = Math.round((startTrip - startToday) / (24 * 60 * 60 * 1000));

  const countdownLabel =
    diffDays < 0
      ? "Viaje finalizado"
      : diffDays === 0
      ? "¡Sale hoy!"
      : diffDays === 1
      ? "¡Sale mañana!"
      : `Faltan ${diffDays} días`;

  // Payment breakdown
  const finalPrice = reservation.finalPrice || 0;
  const installmentDetails = reservation.installments?.details || [];
  const paidAmount =
    reservation.paymentStatus === "Pagado"
      ? finalPrice
      : installmentDetails.reduce((acc, inst) => acc + (inst.isPaid ? inst.amount || 0 : 0), 0);
  const balance = reservation.paymentStatus === "Pagado" ? 0 : Math.max(0, finalPrice - paidAmount);
  const paymentPct = finalPrice > 0 ? Math.min(100, Math.round((paidAmount / finalPrice) * 100)) : 100;
  const currencyPrefix = tour.currency === "USD" ? "US$" : "$";

  // Build Ticket object for TravelTicket component
  const mainPax = passenger || groupPassengers[0];
  const ticketObj: Ticket = {
    id: `T-${reservation.id}`,
    reservationId: reservation.id,
    tripId: tour.id,
    passengerId: mainPax?.id || reservation.passengerIds?.[0] || reservation.id,
    passengerName: mainPax?.fullName || reservation.passenger || "Pasajero",
    passengerDni: mainPax?.dni || "",
    qrCodeUrl: "",
    reservation,
    boardingPointId: reservation.boardingPointId,
  };

  const displayId = generateDisplayID("T", reservation, tour, mainPax);

  const handleDownloadTicket = async (formatType: "pdf" | "png") => {
    if (!exportTicketRef.current) return;
    setIsExporting(formatType);
    try {
      await new Promise((r) => setTimeout(r, 120));
      const dataUrl = await toPng(exportTicketRef.current, {
        cacheBust: true,
        pixelRatio: 2,
        backgroundColor: "#ffffff",
      });
      const safeName = `${tour.destination}-${ticketObj.passengerName}`
        .replace(/[^a-zA-Z0-9-_ ]/g, "")
        .replace(/\s+/g, "_");

      if (formatType === "png") {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `Pase_de_Abordo_${safeName}.png`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
      } else {
        const pdf = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
        const imgProps = pdf.getImageProperties(dataUrl);
        const pageW = pdf.internal.pageSize.getWidth();
        const pageH = pdf.internal.pageSize.getHeight();
        const margin = 10;
        const maxW = pageW - margin * 2;
        const maxH = pageH - margin * 2;
        const ratio = Math.min(maxW / imgProps.width, maxH / imgProps.height);
        const renderW = imgProps.width * ratio;
        const renderH = imgProps.height * ratio;
        pdf.addImage(dataUrl, "PNG", (pageW - renderW) / 2, (pageH - renderH) / 2, renderW, renderH);
        pdf.save(`Pase_de_Abordo_${safeName}.pdf`);
      }

      toast({
        title: formatType === "pdf" ? "Pase de Abordo PDF descargado" : "Imagen PNG descargada",
        description: "Guardalo en tu celular para mostrar el QR al subir al micro.",
      });
    } catch {
      toast({
        title: "No se pudo descargar el pase",
        description: "Intentá nuevamente en unos segundos.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(null);
    }
  };

  const handleToggleCheck = (id: string) => {
    const next = checklist.map((item) =>
      item.id === id ? { ...item, checked: !item.checked } : item
    );
    persistChecklist(next);
  };

  const handleAddChecklistItem = (e: React.FormEvent) => {
    e.preventDefault();
    const label = newChecklistLabel.trim();
    if (!label) return;
    persistChecklist([
      ...checklist,
      { id: `custom_${Date.now()}`, label, checked: false, custom: true },
    ]);
    setNewChecklistLabel("");
  };

  const handleRemoveChecklistItem = (id: string) => {
    persistChecklist(checklist.filter((item) => item.id !== id));
  };

  const handleWhatsappSupport = (topic: "payment" | "boarding") => {
    const rawNum =
      topic === "boarding" && coordinatorPhone
        ? coordinatorPhone
        : generalSettings?.mainWhatsappNumber || coordinatorPhone || "";
    const digits = rawNum.replace(/\D/g, "");
    if (!digits) {
      toast({
        title: "Número de WhatsApp no disponible",
        description: "Podés escribirnos desde la sección Contacto.",
      });
      return;
    }
    const text =
      topic === "payment"
        ? `Hola! Soy ${ticketObj.passengerName}. Quisiera consultar/enviar comprobante de pago por mi reserva ${displayId} para ${tour.destination} (saldo actual: ${currencyPrefix}${balance.toLocaleString("es-AR")}).`
        : `Hola! Soy ${ticketObj.passengerName}. Tengo una consulta sobre el embarque de mi viaje a ${tour.destination} (Pase ${displayId}).`;
    openExternalSafe(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`);
  };

  const checkedCount = checklist.filter((i) => i.checked).length;
  const checklistPct = checklist.length > 0 ? Math.round((checkedCount / checklist.length) * 100) : 0;

  const tabs: Array<{ id: ClientTripModalTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: "pass", label: "Pase QR", icon: QrCode },
    { id: "boarding", label: "Embarque", icon: MapPin },
    { id: "payments", label: "Pagos", icon: CreditCard },
    { id: "checklist", label: "Checklist y Clima", icon: ListChecks },
  ];

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl w-[calc(100vw-24px)] max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="px-6 pt-5 pb-3 border-b border-border/70 shrink-0">
          <div className="flex flex-wrap items-center justify-between gap-2 pr-6">
            <div>
              <DialogTitle className="text-xl font-bold tracking-tight">
                {tour.destination}
              </DialogTitle>
              <DialogDescription className="flex flex-wrap items-center gap-2 text-xs mt-1">
                <span>
                  {tripDate.toLocaleDateString("es-AR", {
                    weekday: "short",
                    day: "2-digit",
                    month: "long",
                    year: "numeric",
                  })}
                </span>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-primary">{countdownLabel}</span>
                <span aria-hidden="true">·</span>
                <span className="font-mono tabular-nums">{displayId}</span>
              </DialogDescription>
            </div>
          </div>

          {/* Segmented tabs */}
          <div className="flex items-center gap-1 p-1 rounded-lg bg-muted/70 mt-3 overflow-x-auto">
            {tabs.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0",
                  activeTab === id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="w-3.5 h-3.5" />
                {label}
              </button>
            ))}
          </div>
        </DialogHeader>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* TAB 1: PASE DE ABORDO QR */}
          {activeTab === "pass" && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-muted-foreground max-w-md">
                  Presentá este Pase de Abordo desde tu celular o impreso al momento de subir al micro. El coordinador escaneará tu QR para confirmar el embarque.
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleDownloadTicket("png")}
                    disabled={isExporting !== null}
                  >
                    {isExporting === "png" ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <Download className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Imagen PNG
                  </Button>
                  <Button
                    size="sm"
                    onClick={() => handleDownloadTicket("pdf")}
                    disabled={isExporting !== null}
                  >
                    {isExporting === "pdf" ? (
                      <Loader2 className="w-3.5 h-3.5 mr-1.5 animate-spin" />
                    ) : (
                      <FileDown className="w-3.5 h-3.5 mr-1.5" />
                    )}
                    Descargar PDF
                  </Button>
                </div>
              </div>

              {/* Scaled responsive preview */}
              <div className="rounded-xl border border-border bg-slate-100/80 dark:bg-slate-900/60 p-3 overflow-x-auto">
                <div className="min-w-[820px] flex justify-center">
                  <TravelTicket
                    ref={exportTicketRef}
                    ticket={ticketObj}
                    tour={tour}
                    passenger={mainPax}
                    allPassengers={allPassengers}
                    boardingPoint={boardingPoint}
                    pension={pension}
                    roomType={roomType}
                  />
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: EMBARQUE Y COORDINACIÓN */}
          {activeTab === "boarding" && (
            <div className="space-y-5">
              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="p-3.5 rounded-xl border border-border bg-card">
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Clock className="w-3.5 h-3.5 text-primary" /> Presentación
                  </p>
                  <p className="text-base font-bold mt-1 tabular-nums">
                    {tour.presentationTime || "30 min antes"}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-border bg-card">
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-primary" /> Horario de Salida
                  </p>
                  <p className="text-base font-bold mt-1 tabular-nums">
                    {tour.departureTime || "A confirmar"}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-border bg-card">
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-primary" /> Punto de Embarque
                  </p>
                  <p className="text-sm font-bold mt-1 line-clamp-2">
                    {boardingPoint?.name || tour.departurePoint || "A confirmar"}
                  </p>
                </div>
                <div className="p-3.5 rounded-xl border border-border bg-card">
                  <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                    <Armchair className="w-3.5 h-3.5 text-primary" /> Butacas / Camarotes
                  </p>
                  <p className="text-sm font-bold mt-1 tabular-nums">{seatsText}</p>
                </div>
              </div>

              <div className="grid md:grid-cols-2 gap-4">
                {/* Services */}
                <div className="p-4 rounded-xl border border-border bg-card space-y-3">
                  <h4 className="text-sm font-semibold">Servicios de tu reserva</h4>
                  <div className="space-y-2 text-sm">
                    <div className="flex items-center justify-between py-1.5 border-b border-border/50">
                      <span className="text-muted-foreground flex items-center gap-2">
                        <Utensils className="w-3.5 h-3.5" /> Régimen de comidas
                      </span>
                      <span className="font-medium">{pension?.name || "Según paquete"}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5 border-b border-border/50">
                      <span className="text-muted-foreground flex items-center gap-2">
                        <BedDouble className="w-3.5 h-3.5" /> Habitación
                      </span>
                      <span className="font-medium">{roomType?.name || tour.roomType || "Según paquete"}</span>
                    </div>
                    <div className="flex items-center justify-between py-1.5">
                      <span className="text-muted-foreground flex items-center gap-2">
                        <ShieldCheck className="w-3.5 h-3.5" /> Seguro / Asistencia
                      </span>
                      <span className="font-medium">
                        {reservation.insuredPassengerIds && reservation.insuredPassengerIds.length > 0
                          ? "Cobertura activa"
                          : tour.insurance?.active
                          ? "Disponible"
                          : "No incluido"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Coordinator */}
                <div className="p-4 rounded-xl border border-border bg-card space-y-3 flex flex-col justify-between">
                  <div>
                    <h4 className="text-sm font-semibold">Coordinación y Asistencia</h4>
                    <p className="text-sm font-bold mt-2">
                      {coordinatorName || "Equipo de Coordinación YO TE LLEVO"}
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5 tabular-nums">
                      {coordinatorPhone || "Consultá por los canales oficiales de la agencia"}
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      className="flex-1"
                      onClick={() => handleWhatsappSupport("boarding")}
                    >
                      <MessageCircle className="w-3.5 h-3.5 mr-1.5" />
                      WhatsApp
                    </Button>
                    {coordinatorPhone && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="flex-1"
                        onClick={() => openExternalSafe(`tel:${coordinatorPhone.replace(/\s+/g, "")}`)}
                      >
                        <Phone className="w-3.5 h-3.5 mr-1.5" />
                        Llamar
                      </Button>
                    )}
                  </div>
                </div>
              </div>

              {/* Group passengers */}
              {groupPassengers.length > 0 && (
                <div className="p-4 rounded-xl border border-border bg-card space-y-2.5">
                  <h4 className="text-sm font-semibold flex items-center gap-2">
                    <Users className="w-4 h-4 text-primary" />
                    Pasajeros en esta reserva ({groupPassengers.length})
                  </h4>
                  <div className="divide-y divide-border/60">
                    {groupPassengers.map((p) => (
                      <div key={p.id} className="py-2 flex items-center justify-between text-sm">
                        <div>
                          <p className="font-medium">{p.fullName}</p>
                          <p className="text-xs text-muted-foreground tabular-nums">
                            DNI: {p.dni || "Sin cargar"}
                          </p>
                        </div>
                        <span className="text-xs text-muted-foreground">
                          {reservation.boardingCheckins?.[p.id]?.status === "boarded"
                            ? "Embarcado"
                            : "Pendiente de embarque"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* TAB 3: PAGOS Y CUOTAS */}
          {activeTab === "payments" && (
            <div className="space-y-5">
              <div className="p-4 rounded-xl border border-border bg-card space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-xs text-muted-foreground">Estado de cuenta del viaje</p>
                    <p className="text-lg font-bold mt-0.5">
                      {balance === 0 ? "Viaje totalmente abonado" : `Pago ${reservation.paymentStatus.toLowerCase()}`}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-primary tabular-nums">
                    {paymentPct}% abonado
                  </span>
                </div>
                <Progress value={paymentPct} className="h-2.5" />
                <div className="grid grid-cols-3 gap-3 pt-2 border-t border-border/60 text-sm">
                  <div>
                    <p className="text-xs text-muted-foreground">Total paquete</p>
                    <p className="font-bold tabular-nums">
                      {currencyPrefix}
                      {Math.round(finalPrice).toLocaleString("es-AR")}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Abonado</p>
                    <p className="font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
                      {currencyPrefix}
                      {Math.round(paidAmount).toLocaleString("es-AR")}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground">Saldo pendiente</p>
                    <p
                      className={cn(
                        "font-bold tabular-nums",
                        balance > 0 ? "text-amber-600 dark:text-amber-400" : "text-emerald-600 dark:text-emerald-400"
                      )}
                    >
                      {currencyPrefix}
                      {Math.round(balance).toLocaleString("es-AR")}
                    </p>
                  </div>
                </div>
              </div>

              {installmentDetails.length > 0 && (
                <div className="p-4 rounded-xl border border-border bg-card space-y-2.5">
                  <h4 className="text-sm font-semibold">Detalle de cuotas</h4>
                  <div className="divide-y divide-border/60">
                    {installmentDetails.map((inst, idx) => (
                      <div key={idx} className="py-2.5 flex items-center justify-between text-sm">
                        <div className="flex items-center gap-2.5">
                          <CheckCircle2
                            className={cn(
                              "w-4 h-4 shrink-0",
                              inst.isPaid ? "text-emerald-600 dark:text-emerald-400" : "text-muted-foreground/40"
                            )}
                          />
                          <div>
                            <p className="font-medium">Cuota {idx + 1}</p>
                            <p className="text-xs text-muted-foreground">
                              {inst.isPaid
                                ? `Abonada${inst.paymentMethod ? ` · ${inst.paymentMethod}` : ""}`
                                : "Pendiente de pago"}
                            </p>
                          </div>
                        </div>
                        <span className="font-semibold tabular-nums">
                          {currencyPrefix}
                          {Math.round(inst.amount || 0).toLocaleString("es-AR")}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {balance > 0 && (
                <div className="p-4 rounded-xl border border-amber-500/30 bg-amber-500/5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="text-xs space-y-0.5">
                    <p className="font-semibold text-foreground">¿Ya transferiste o querés abonar tu saldo?</p>
                    <p className="text-muted-foreground">
                      Envianos el comprobante por WhatsApp para que actualicemos tu estado al instante.
                    </p>
                  </div>
                  <Button size="sm" onClick={() => handleWhatsappSupport("payment")} className="shrink-0">
                    <MessageCircle className="w-3.5 h-3.5 mr-1.5" />
                    Enviar comprobante
                  </Button>
                </div>
              )}
            </div>
          )}

          {/* TAB 4: CHECKLIST Y CLIMA */}
          {activeTab === "checklist" && (
            <div className="grid md:grid-cols-5 gap-5">
              {/* Interactive Traveler Checklist */}
              <div className="md:col-span-3 p-4 rounded-xl border border-border bg-card space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold">Checklist antes de salir</h4>
                    <p className="text-xs text-muted-foreground">
                      Se guarda automáticamente en este dispositivo para este viaje.
                    </p>
                  </div>
                  <span className="text-xs font-semibold text-primary tabular-nums">
                    {checkedCount}/{checklist.length} ({checklistPct}%)
                  </span>
                </div>
                <Progress value={checklistPct} className="h-2" />

                <div className="space-y-2">
                  {checklist.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-start justify-between gap-2 p-2.5 rounded-lg border border-border/60 bg-background/60"
                    >
                      <label className="flex items-start gap-2.5 cursor-pointer flex-1 text-sm">
                        <Checkbox
                          checked={item.checked}
                          onCheckedChange={() => handleToggleCheck(item.id)}
                          className="mt-0.5"
                        />
                        <span
                          className={cn(
                            "leading-snug",
                            item.checked && "line-through text-muted-foreground"
                          )}
                        >
                          {item.label}
                        </span>
                      </label>
                      {item.custom && (
                        <button
                          type="button"
                          onClick={() => handleRemoveChecklistItem(item.id)}
                          className="text-muted-foreground hover:text-destructive p-0.5"
                          aria-label="Eliminar ítem"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                <form onSubmit={handleAddChecklistItem} className="flex gap-2 pt-1">
                  <Input
                    value={newChecklistLabel}
                    onChange={(e) => setNewChecklistLabel(e.target.value)}
                    placeholder="Agregar recordatorio (ej: lentes de sol, mate...)"
                    className="h-9 text-xs"
                  />
                  <Button type="submit" size="sm" variant="outline" className="h-9 shrink-0">
                    <Plus className="w-3.5 h-3.5 mr-1" />
                    Sumar
                  </Button>
                </form>
              </div>

              {/* Destination Weather Card */}
              <div className="md:col-span-2 p-4 rounded-xl border border-border bg-card space-y-3 h-fit">
                <div className="flex items-center gap-2">
                  <Cloud className="w-4 h-4 text-primary" />
                  <h4 className="text-sm font-semibold">Clima en destino</h4>
                </div>
                {weatherLoading ? (
                  <div className="py-8 flex flex-col items-center gap-2 text-xs text-muted-foreground">
                    <Loader2 className="w-5 h-5 animate-spin text-primary" />
                    <span>Consultando pronóstico...</span>
                  </div>
                ) : weather ? (
                  <div className="space-y-3">
                    <div>
                      <p className="text-xs text-muted-foreground">{weather.locationName}</p>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="text-3xl font-bold tabular-nums">{weather.temp}°C</span>
                        <span className="text-xs text-muted-foreground">{weather.condition}</span>
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="p-2 rounded-lg bg-muted/50 flex items-center gap-1.5">
                        <Thermometer className="w-3.5 h-3.5 text-amber-600" />
                        <span className="tabular-nums">Sens. {weather.feelsLike}°C</span>
                      </div>
                      <div className="p-2 rounded-lg bg-muted/50 flex items-center gap-1.5">
                        <Droplets className="w-3.5 h-3.5 text-sky-600" />
                        <span className="tabular-nums">Hum. {weather.humidity}%</span>
                      </div>
                    </div>
                    <div className="border-t border-border/60 pt-2.5 space-y-1.5">
                      <p className="text-xs font-medium text-muted-foreground">Próximos días</p>
                      {weather.days.map((d) => (
                        <div key={d.dateLabel} className="flex items-center justify-between text-xs tabular-nums">
                          <span className="text-muted-foreground">{d.dateLabel}</span>
                          <span className="font-semibold">
                            {d.min}° / {d.max}°C
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground py-4">
                    No pudimos obtener el pronóstico automático para {tour.destination}. Podés consultarlo desde el Asistente de Viajes.
                  </p>
                )}
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
