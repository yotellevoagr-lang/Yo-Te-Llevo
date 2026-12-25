"use client";

import React, { useState, useMemo, useEffect, useRef, useCallback } from "react";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { db } from "@/lib/firebase";
import { trackActiveListener } from "@/lib/dev-telemetry";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Download,
  TicketCheck,
  Search,
  Compass,
  MapPin,
  Globe,
  HelpCircle,
  LayoutGrid,
  QrCode,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  UserX,
  Users,
  Armchair,
  MessageCircle,
  Image as ImageIcon,
  Printer,
  RefreshCw,
  AlertTriangle,
  Clock,
  CheckCheck,
  Bus,
  Loader2,
} from "lucide-react";
import { TravelTicket } from "@/components/admin/travel-ticket";
import { useToast } from "@/hooks/use-toast";

import { QrCheckinScanner } from "@/components/admin/qr-checkin-scanner";
import { useAuth } from "@/components/auth/auth-provider";
import {
  getAllFromCollection_client,
  getDocumentById,
  saveDocument,
} from "@/lib/firestore-services";
import type {
  Tour,
  TourCategory,
  Ticket,
  Seller,
  Reservation,
  Passenger,
  BoardingPoint,
  Pension,
  RoomType,
  GeneralSettings,
  ArcaSettings,
  BoardingCheckinRecord,
  Employee,
} from "@/lib/types";
import { TOUR_CATEGORY_LABELS } from "@/lib/types";
import {
  buildManifestRows,
  groupManifestByBoardingPoint,
  computeTripBoardingStats,
  buildWhatsappTicketMessage,
  formatDateAr,
  toSafeDate,
  type ManifestPassengerRow,
} from "@/lib/ticket-checkin-utils";
import type { CnrtManifestExtraMeta } from "@/lib/cnrt-manifest-export";
import { cn, generateDisplayID } from "@/lib/utils";
import { useDevFeatureFlags } from "@/lib/dev-feature-flags";
import { CoordinatorLinkManager } from "@/components/admin/coordinator-link-manager";
import {
  exportCoordinatorManifestPdf,
  exportDriverManifestPdf,
  exportProManifestExcel,
} from "@/lib/pro-manifest-export";

type CategoryFilterMode = "all" | TourCategory | "unassigned";
type WorkspaceMode = "tickets" | "checkin" | "manifest";
type CheckinStatusFilter = "all" | "pending" | "boarded" | "absent";

interface TicketsWorkspaceProps {
  role: "admin" | "employee";
}

export function TicketsWorkspace({ role }: TicketsWorkspaceProps) {
  const { toast } = useToast();
  const { user } = useAuth();
  const { flags: devFlags } = useDevFeatureFlags();

  const [mode, setMode] = useState<WorkspaceMode>("tickets");
  const [reservations, setReservations] = useState<Reservation[]>([]);
  const [tours, setTours] = useState<Tour[]>([]);
  const [sellers, setSellers] = useState<Seller[]>([]);
  const [passengers, setPassengers] = useState<Passenger[]>([]);
  const [boardingPoints, setBoardingPoints] = useState<BoardingPoint[]>([]);
  const [pensions, setPensions] = useState<Pension[]>([]);
  const [roomTypes, setRoomTypes] = useState<RoomType[]>([]);
  const [generalSettings, setGeneralSettings] = useState<GeneralSettings | null>(null);
  const [arcaSettings, setArcaSettings] = useState<ArcaSettings | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Tickets Tab Filters
  const [searchQuery, setSearchQuery] = useState("");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilterMode>("all");
  const [includePastTours, setIncludePastTours] = useState(false);
  const [openTripIds, setOpenTripIds] = useState<string[]>([]);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  // Check-in & Manifest Selected Trip
  const [selectedTripId, setSelectedTripId] = useState<string>("");
  const [checkinStopFilter, setCheckinStopFilter] = useState<string>("all");
  const [checkinStatusFilter, setCheckinStatusFilter] = useState<CheckinStatusFilter>("all");
  const [checkinSearch, setCheckinSearch] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [savingKey, setSavingKey] = useState<string | null>(null);

  // Optional CNRT manifest metadata per trip (persisted in localStorage)
  const [cnrtMeta, setCnrtMeta] = useState<CnrtManifestExtraMeta>({
    vehiclePlate: "",
    internalUnit: "",
    drivers: "",
    notes: "",
  });

  const ticketRefs = useRef<Record<string, HTMLDivElement | null>>({});

  const staffName =
    (user as Employee)?.name || (user as Passenger)?.fullName || (role === "admin" ? "Administrador" : "Coordinador");

  const fetchData = useCallback(
    async (silent = false) => {
      try {
        if (silent) setIsRefreshing(true);
        else setIsLoading(true);

        const [
          reservationsData,
          toursData,
          sellersData,
          passengersData,
          boardingPointsData,
          pensionsData,
          roomTypesData,
          genSettings,
          arcaDoc,
        ] = await Promise.all([
          getAllFromCollection_client<Reservation>("reservations"),
          getAllFromCollection_client<Tour>("tours"),
          getAllFromCollection_client<Seller>("sellers"),
          getAllFromCollection_client<Passenger>("passengers"),
          getAllFromCollection_client<BoardingPoint>("boarding_points"),
          getAllFromCollection_client<Pension>("pensions"),
          getAllFromCollection_client<RoomType>("room_types"),
          getDocumentById<GeneralSettings>("settings", "general").catch(() => null),
          getDocumentById<ArcaSettings>("settings", "arca").catch(() => null),
        ]);

        const processedTours = toursData
          .map((t) => ({
            ...t,
            date: toSafeDate(t.date) || new Date(),
          }))
          .sort((a, b) => a.date.getTime() - b.date.getTime());

        setReservations(reservationsData);
        setTours(processedTours);
        setSellers(sellersData);
        setPassengers(passengersData);
        setBoardingPoints(boardingPointsData);
        setPensions(pensionsData);
        setRoomTypes(roomTypesData);
        setGeneralSettings(genSettings);
        setArcaSettings(arcaDoc);
      } catch (error) {
        console.error("Error cargando datos de tickets:", error);
        toast({
          title: "Error al cargar",
          description: "No se pudieron obtener los datos de tickets y embarque.",
          variant: "destructive",
        });
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [toast]
  );

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Available upcoming (or all) tours sorted chronologically
  const upcomingTours = useMemo(() => {
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    return tours.filter((t) => {
      const d = toSafeDate(t.date);
      if (!d) return false;
      return includePastTours ? true : d >= startOfToday;
    });
  }, [tours, includePastTours]);

  // Default selected trip for Check-in & Manifest to the nearest upcoming trip with reservations
  useEffect(() => {
    if (!selectedTripId && upcomingTours.length > 0) {
      const withRes = upcomingTours.find((t) =>
        reservations.some((r) => r.tripId === t.id)
      );
      setSelectedTripId((withRes || upcomingTours[0]).id);
    }
  }, [upcomingTours, reservations, selectedTripId]);

  // Load saved CNRT extra metadata for the selected trip
  useEffect(() => {
    if (!selectedTripId || typeof window === "undefined") return;
    try {
      const raw = localStorage.getItem(`ytl_cnrt_meta_${selectedTripId}`);
      if (raw) {
        setCnrtMeta(JSON.parse(raw));
      } else {
        setCnrtMeta({ vehiclePlate: "", internalUnit: "", drivers: "", notes: "" });
      }
    } catch {
      setCnrtMeta({ vehiclePlate: "", internalUnit: "", drivers: "", notes: "" });
    }
  }, [selectedTripId]);

  const updateCnrtMeta = (patch: Partial<CnrtManifestExtraMeta>) => {
    setCnrtMeta((prev) => {
      const next = { ...prev, ...patch };
      if (selectedTripId && typeof window !== "undefined") {
        try {
          localStorage.setItem(`ytl_cnrt_meta_${selectedTripId}`, JSON.stringify(next));
        } catch {}
      }
      return next;
    });
  };

  // Real-time Firestore sync for live Check-in when multiple coordinators operate simultaneously
  useEffect(() => {
    if (!db || mode !== "checkin" || !selectedTripId) return;
    try {
      const q = query(
        collection(db, "reservations"),
        where("tripId", "==", selectedTripId)
      );
      const tracker = trackActiveListener("reservations", `checkin:${selectedTripId}`);
      const unsub = onSnapshot(
        q,
        (snap) => {
          tracker.recordPush(snap.docs.length);
          const updatedMap = new Map<string, Reservation>();
          snap.forEach((docSnap) => {
            updatedMap.set(docSnap.id, {
              id: docSnap.id,
              ...(docSnap.data() as Omit<Reservation, "id">),
            });
          });
          if (updatedMap.size > 0) {
            setReservations((prev) =>
              prev.map((r) => updatedMap.get(r.id) || r)
            );
          }
        },
        () => {
          // Silently ignore snapshot errors when offline; local cache handles updates
        }
      );
      return () => {
        tracker.detach();
        unsub();
      };
    } catch {
      return undefined;
    }
  }, [mode, selectedTripId]);

  // Generate 1 Ticket object per reservation (for Tickets view)
  const allTickets = useMemo<Ticket[]>(() => {
    return reservations.map((res) => {
      const mainPassengerId = res.passengerIds?.[0];
      const mainPassenger = mainPassengerId
        ? passengers.find((p) => p.id === mainPassengerId)
        : null;
      return {
        id: res.id,
        passengerId: mainPassenger?.id || "sin-pasajero",
        reservationId: res.id,
        tripId: res.tripId,
        passengerName: mainPassenger?.fullName || res.passenger || "Sin pasajero asignado",
        passengerDni: mainPassenger?.dni || "N/A",
        qrCodeUrl: "", // Generated locally via qrcode inside TravelTicket
        reservation: res,
        boardingPointId: res.boardingPointId || mainPassenger?.boardingPointId,
      };
    });
  }, [reservations, passengers]);

  const ticketsByTrip = useMemo(() => {
    const eligibleIds = new Set(
      upcomingTours
        .filter((t) => {
          if (categoryFilter === "all") return true;
          if (categoryFilter === "unassigned") return !t.category;
          return t.category === categoryFilter;
        })
        .map((t) => t.id)
    );

    const q = searchQuery.trim().toLowerCase();
    const filtered = allTickets.filter((ticket) => {
      if (!eligibleIds.has(ticket.tripId)) return false;
      if (!q) return true;
      const tour = tours.find((t) => t.id === ticket.tripId);
      const bp = boardingPoints.find((b) => b.id === ticket.boardingPointId);
      const allGroupNames = (ticket.reservation.passengerIds || [])
        .map((pid) => passengers.find((p) => p.id === pid))
        .filter(Boolean)
        .map((p) => `${p!.fullName} ${p!.dni}`)
        .join(" ")
        .toLowerCase();

      return (
        (tour?.destination || "").toLowerCase().includes(q) ||
        ticket.passengerName.toLowerCase().includes(q) ||
        ticket.passengerDni.toLowerCase().includes(q) ||
        (bp?.name || "").toLowerCase().includes(q) ||
        allGroupNames.includes(q)
      );
    });

    return filtered.reduce((acc, ticket) => {
      if (!acc[ticket.tripId]) acc[ticket.tripId] = [];
      acc[ticket.tripId].push(ticket);
      return acc;
    }, {} as Record<string, Ticket[]>);
  }, [allTickets, upcomingTours, categoryFilter, searchQuery, tours, boardingPoints, passengers]);

  // Selected trip manifest rows, groups & stats (shared by Check-in & CNRT Manifest tabs)
  const selectedTour = useMemo(
    () => tours.find((t) => t.id === selectedTripId) || null,
    [tours, selectedTripId]
  );

  const manifestRows = useMemo(() => {
    if (!selectedTour) return [];
    return buildManifestRows({
      tour: selectedTour,
      reservations,
      passengers,
      boardingPoints,
      pensions,
      roomTypes,
    });
  }, [selectedTour, reservations, passengers, boardingPoints, pensions, roomTypes]);

  const boardingGroups = useMemo(
    () => groupManifestByBoardingPoint(manifestRows),
    [manifestRows]
  );

  const boardingStats = useMemo(
    () => computeTripBoardingStats(manifestRows),
    [manifestRows]
  );

  const filteredCheckinGroups = useMemo(() => {
    const q = checkinSearch.trim().toLowerCase();
    return boardingGroups
      .filter((g) => checkinStopFilter === "all" || g.boardingPointId === checkinStopFilter)
      .map((g) => {
        const filteredRows = g.rows.filter((r) => {
          if (checkinStatusFilter !== "all" && r.checkinStatus !== checkinStatusFilter) {
            return false;
          }
          if (!q) return true;
          return (
            r.fullName.toLowerCase().includes(q) ||
            r.dni.toLowerCase().includes(q) ||
            r.seatLabel.toLowerCase().includes(q) ||
            r.boardingPointName.toLowerCase().includes(q)
          );
        });
        return { ...g, rows: filteredRows };
      })
      .filter((g) => g.rows.length > 0);
  }, [boardingGroups, checkinStopFilter, checkinStatusFilter, checkinSearch]);

  // Persist Check-in status for 1 or more passengers (optimistic UI + Firestore save)
  const handleCheckInPassengers = useCallback(
    async (
      targets: ManifestPassengerRow[],
      nextStatus: "boarded" | "absent" | "pending",
      method: "qr" | "manual" = "manual"
    ) => {
      if (targets.length === 0) return;

      // Group targets by reservationId so each reservation doc is written once
      const byRes = new Map<string, ManifestPassengerRow[]>();
      for (const t of targets) {
        const list = byRes.get(t.reservationId) || [];
        list.push(t);
        byRes.set(t.reservationId, list);
      }

      const nowIso = new Date().toISOString();

      // Optimistic state update
      const updatedResPayloads: { resId: string; nextCheckins: Record<string, BoardingCheckinRecord> }[] = [];

      setReservations((prev) =>
        prev.map((res) => {
          const resTargets = byRes.get(res.id);
          if (!resTargets) return res;
          const nextCheckins: Record<string, BoardingCheckinRecord> = {
            ...(res.boardingCheckins || {}),
          };
          for (const t of resTargets) {
            if (nextStatus === "pending") {
              delete nextCheckins[t.passengerId];
            } else {
              nextCheckins[t.passengerId] = {
                status: nextStatus,
                checkedInAt: nowIso,
                checkedInBy: staffName,
                method,
                boardingPointId: t.boardingPointId,
              };
            }
          }
          updatedResPayloads.push({ resId: res.id, nextCheckins });
          return { ...res, boardingCheckins: nextCheckins };
        })
      );

      setSavingKey(targets[0].key);
      try {
        await Promise.all(
          updatedResPayloads.map(({ resId, nextCheckins }) =>
            saveDocument("reservations", { boardingCheckins: nextCheckins }, resId)
          )
        );
      } catch (err) {
        console.error("Error guardando check-in:", err);
        toast({
          title: "Error de sincronización",
          description: "El check-in quedó guardado localmente y se sincronizará al recuperar señal.",
          variant: "destructive",
        });
      } finally {
        setSavingKey(null);
      }
    },
    [staffName, toast]
  );

  const handleDownloadTicket = async (ticket: Ticket, formatType: "pdf" | "png") => {
    const uniqueTicketId = `${ticket.id}-${ticket.passengerId}`;
    const ticketElement = ticketRefs.current[uniqueTicketId];
    if (!ticketElement) return;

    setDownloadingId(`${uniqueTicketId}:${formatType}`);
    try {
      const { toPng } = await import("html-to-image");
      const dataUrl = await toPng(ticketElement, {
        quality: 1.0,
        pixelRatio: 2.2,
        backgroundColor: "#ffffff",
      });

      const safeName = ticket.passengerName.replace(/[^a-zA-Z0-9_-]+/g, "_");
      if (formatType === "png") {
        const a = document.createElement("a");
        a.href = dataUrl;
        a.download = `Ticket_${safeName}.png`;
        a.click();
      } else {
        const { default: jsPDF } = await import("jspdf");
        const pdf = new jsPDF({
          orientation: "l",
          unit: "mm",
          format: "a4",
        });
        const pageWidth = pdf.internal.pageSize.getWidth();
        const pageHeight = pdf.internal.pageSize.getHeight();
        const imgProps = pdf.getImageProperties(dataUrl);
        const margin = 10;
        const maxW = pageWidth - margin * 2;
        const maxH = pageHeight - margin * 2;
        const ratio = Math.min(maxW / imgProps.width, maxH / imgProps.height);
        const renderW = imgProps.width * ratio;
        const renderH = imgProps.height * ratio;
        const x = (pageWidth - renderW) / 2;
        const y = (pageHeight - renderH) / 2;

        pdf.addImage(dataUrl, "PNG", x, y, renderW, renderH);
        pdf.save(`Ticket_${safeName}.pdf`);
      }

      toast({
        title: formatType === "pdf" ? "PDF descargado" : "Imagen PNG descargada",
        description: `Pase de abordo de ${ticket.passengerName} listo para compartir.`,
      });
    } catch (error) {
      console.error("Error generando ticket:", error);
      toast({
        title: "No se pudo generar el archivo",
        description: "Intentá nuevamente en unos segundos.",
        variant: "destructive",
      });
    } finally {
      setDownloadingId(null);
    }
  };

  const handleShareWhatsapp = (ticket: Ticket, tour: Tour) => {
    const pax = passengers.find((p) => p.id === ticket.passengerId);
    const bp = boardingPoints.find((b) => b.id === ticket.boardingPointId);
    const seats = [
      ...(ticket.reservation.assignedSeats || []).map((s) => s.seatId),
      ...(ticket.reservation.assignedCabins || []).map((c) => `Cam. ${c.cabinId}`),
    ].join(", ") || "A asignar";

    const unitWithCoord = tour.transportUnits?.find((u) => u.coordinator);
    const msg = buildWhatsappTicketMessage({
      passengerName: ticket.passengerName,
      tour,
      boardingPointName: bp?.name || tour.departurePoint,
      seatsText: seats,
      displayTicketId: generateDisplayID("T", ticket.reservation, tour, pax),
      coordinatorName: tour.coordinator || unitWithCoord?.coordinator,
      coordinatorPhone: tour.coordinatorPhone || unitWithCoord?.coordinatorPhone,
    });

    const cleanPhone = (pax?.phone || "").replace(/\D/g, "");
    const url = cleanPhone
      ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(msg)}`
      : `https://wa.me/?text=${encodeURIComponent(msg)}`;
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.target = "_blank";
    anchor.rel = "noopener noreferrer";
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  };

  const openTripInMode = (tripId: string, targetMode: WorkspaceMode) => {
    setSelectedTripId(tripId);
    setCheckinStopFilter("all");
    setCheckinStatusFilter("all");
    setMode(targetMode);
  };

  const handleExportPdfForTour = async (tour: Tour) => {
    const rows =
      tour.id === selectedTripId
        ? manifestRows
        : buildManifestRows({
            tour,
            reservations,
            passengers,
            boardingPoints,
            pensions,
            roomTypes,
          });
    if (rows.length === 0) {
      toast({
        title: "Sin pasajeros",
        description: "Este viaje todavía no tiene pasajeros registrados para la planilla.",
        variant: "destructive",
      });
      return;
    }
    const { exportCnrtManifestPdf } = await import("@/lib/cnrt-manifest-export");
    exportCnrtManifestPdf({
      tour,
      rows,
      generalSettings,
      arcaSettings,
      extraMeta: tour.id === selectedTripId ? cnrtMeta : undefined,
    });
    toast({
      title: "Planilla CNRT generada",
      description: `Se descargó el manifiesto PDF de ${tour.destination} (${rows.length} pasajeros).`,
    });
  };

  const handleExportExcelForTour = async (tour: Tour) => {
    const rows =
      tour.id === selectedTripId
        ? manifestRows
        : buildManifestRows({
            tour,
            reservations,
            passengers,
            boardingPoints,
            pensions,
            roomTypes,
          });
    if (rows.length === 0) {
      toast({
        title: "Sin pasajeros",
        description: "Este viaje todavía no tiene pasajeros registrados.",
        variant: "destructive",
      });
      return;
    }
    const { exportCnrtManifestExcel } = await import("@/lib/cnrt-manifest-export");
    exportCnrtManifestExcel({
      tour,
      rows,
      extraMeta: tour.id === selectedTripId ? cnrtMeta : undefined,
    });
    toast({
      title: "Excel CNRT descargado",
      description: `Manifiesto de ${tour.destination} exportado con resumen por parada.`,
    });
  };

  return (
    <div className="space-y-5">
      {/* Page Header & Primary Segmented Mode Switch */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-2xl font-bold tracking-tight font-headline">
            Tickets, Embarque y Manifiesto CNRT
          </h2>
          <p className="text-sm text-muted-foreground mt-0.5">
            Pases de abordo renovados, control en vivo desde el celular del coordinador y planilla oficial lista para imprimir.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center p-1 rounded-xl bg-muted border border-border/70">
            {(
              [
                { id: "tickets" as const, label: "Tickets", icon: TicketCheck },
                { id: "checkin" as const, label: "Check-in en Vivo", icon: QrCode },
                { id: "manifest" as const, label: "Planilla CNRT", icon: FileText },
              ]
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setMode(id)}
                className={cn(
                  "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0",
                  mode === id
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{label}</span>
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="h-9 w-9 rounded-xl shrink-0"
            onClick={() => fetchData(true)}
            disabled={isRefreshing}
            aria-label="Actualizar datos"
          >
            <RefreshCw className={cn("w-4 h-4", isRefreshing && "animate-spin")} />
          </Button>
        </div>
      </div>

      {/* Loading State */}
      {isLoading ? (
        <div className="rounded-xl border border-border/80 bg-card p-12 flex flex-col items-center justify-center gap-3 text-muted-foreground">
          <Loader2 className="w-8 h-8 animate-spin text-primary" />
          <p className="text-sm">Cargando viajes, pases y manifiestos...</p>
        </div>
      ) : (
        <>
          {/* ===================== TAB 1: TICKETS Y PASES ===================== */}
          {mode === "tickets" && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { key: "all" as const, label: "Todas", icon: LayoutGrid },
                        { key: "miniturismo" as const, label: "Miniturismo", icon: Compass },
                        { key: "nacional" as const, label: "Nacional", icon: MapPin },
                        { key: "internacional" as const, label: "Internacional", icon: Globe },
                        { key: "unassigned" as const, label: "Por separar", icon: HelpCircle },
                      ]
                    ).map(({ key, label, icon: Icon }) => (
                      <Button
                        key={key}
                        type="button"
                        size="sm"
                        variant={categoryFilter === key ? "default" : "outline"}
                        onClick={() => setCategoryFilter(key)}
                        className="h-8 rounded-lg text-xs gap-1.5 whitespace-nowrap"
                      >
                        <Icon className="w-3.5 h-3.5" />
                        {label}
                      </Button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setIncludePastTours((v) => !v)}
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap",
                      includePastTours
                        ? "bg-primary/10 text-primary border-primary/30"
                        : "bg-background text-muted-foreground border-border hover:text-foreground"
                    )}
                  >
                    {includePastTours ? "Mostrando viajes pasados" : "Incluir viajes pasados"}
                  </button>
                </div>

                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
                  <Input
                    placeholder="Buscar por destino, pasajero, DNI o punto de embarque..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 h-10 rounded-xl"
                  />
                </div>
              </div>

              {Object.keys(ticketsByTrip).length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-card/50 p-12 text-center space-y-2">
                  <TicketCheck className="w-12 h-12 mx-auto text-muted-foreground/40" />
                  <p className="font-medium text-foreground">
                    No hay tickets para mostrar con este filtro
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Probá cambiar la categoría, limpiar el buscador o activar &ldquo;Incluir viajes pasados&rdquo;.
                  </p>
                </div>
              ) : (
                <Accordion
                  type="multiple"
                  className="w-full space-y-3"
                  value={openTripIds}
                  onValueChange={setOpenTripIds}
                >
                  {Object.entries(ticketsByTrip).map(([tripId, tripTickets]) => {
                    const tour = tours.find((t) => t.id === tripId);
                    if (!tour) return null;

                    const tripRows = buildManifestRows({
                      tour,
                      reservations,
                      passengers,
                      boardingPoints,
                      pensions,
                      roomTypes,
                    });
                    const tripStats = computeTripBoardingStats(tripRows);

                    return (
                      <AccordionItem
                        value={tripId}
                        key={tripId}
                        className="rounded-xl border border-border/80 bg-card overflow-hidden"
                      >
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 px-4 py-2.5 bg-muted/25">
                          <AccordionTrigger className="flex-1 py-1 hover:no-underline text-left">
                            <div className="space-y-0.5 pr-3">
                              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                                <span className="font-bold text-base text-foreground">
                                  {tour.destination}
                                </span>
                                <span className="text-xs text-muted-foreground tabular-nums">
                                  · {formatDateAr(tour.date)}
                                  {tour.category ? ` · ${TOUR_CATEGORY_LABELS[tour.category]}` : ""}
                                </span>
                              </div>
                              <p className="text-xs text-muted-foreground tabular-nums">
                                {tripTickets.length}{" "}
                                {tripTickets.length === 1 ? "pase" : "pases"} ·{" "}
                                {tripStats.total} pasajeros ·{" "}
                                <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                                  {tripStats.boarded}/{tripStats.total} embarcados
                                </span>
                              </p>
                            </div>
                          </AccordionTrigger>

                          <div className="flex flex-wrap items-center gap-1.5 shrink-0 pb-1 sm:pb-0">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs rounded-lg gap-1.5 whitespace-nowrap"
                              onClick={() => openTripInMode(tour.id, "checkin")}
                            >
                              <QrCode className="w-3.5 h-3.5 text-primary" />
                              Check-in
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs rounded-lg gap-1.5 whitespace-nowrap"
                              onClick={() => handleExportPdfForTour(tour)}
                            >
                              <FileText className="w-3.5 h-3.5" />
                              CNRT PDF
                            </Button>
                          </div>
                        </div>

                        <AccordionContent className="p-0 border-t border-border/60">
                          <Accordion type="multiple" className="w-full divide-y divide-border/60">
                            {tripTickets.map((ticket) => {
                              const passenger =
                                passengers.find((p) => p.id === ticket.passengerId) || null;
                              const bp = boardingPoints.find(
                                (b) => b.id === ticket.boardingPointId
                              );
                              const uniqueTicketId = `${ticket.id}-${ticket.passengerId}`;
                              const seatsText =
                                [
                                  ...(ticket.reservation.assignedSeats || []).map((s) => s.seatId),
                                  ...(ticket.reservation.assignedCabins || []).map(
                                    (c) => `Cam. ${c.cabinId}`
                                  ),
                                ].join(", ") || "A asignar";

                              const groupIds = ticket.reservation.passengerIds || [];
                              const boardedInGroup = groupIds.filter(
                                (pid) =>
                                  ticket.reservation.boardingCheckins?.[pid]?.status === "boarded"
                              ).length;

                              return (
                                <AccordionItem
                                  value={uniqueTicketId}
                                  key={uniqueTicketId}
                                  className="border-b-0"
                                >
                                  <AccordionTrigger className="px-4 sm:px-5 py-3 hover:no-underline hover:bg-muted/35">
                                    <div className="flex flex-wrap items-center justify-between w-full pr-3 gap-2 text-left">
                                      <div className="min-w-0">
                                        <p className="font-semibold text-sm text-foreground truncate">
                                          {ticket.passengerName}
                                        </p>
                                        <p className="text-xs text-muted-foreground tabular-nums mt-0.5">
                                          DNI {ticket.passengerDni} · {ticket.reservation.paxCount} pax ·{" "}
                                          {bp?.name || "Sin embarque"} · But. {seatsText}
                                        </p>
                                      </div>

                                      <div className="flex items-center gap-3 text-xs tabular-nums shrink-0">
                                        <span
                                          className={cn(
                                            "font-medium",
                                            ticket.reservation.paymentStatus === "Pagado"
                                              ? "text-emerald-700 dark:text-emerald-400"
                                              : "text-amber-700 dark:text-amber-400"
                                          )}
                                        >
                                          {ticket.reservation.paymentStatus}
                                        </span>
                                        <span className="text-muted-foreground" aria-hidden="true">
                                          ·
                                        </span>
                                        <span
                                          className={cn(
                                            "font-medium",
                                            boardedInGroup > 0
                                              ? "text-emerald-700 dark:text-emerald-400"
                                              : "text-muted-foreground"
                                          )}
                                        >
                                          {boardedInGroup}/{Math.max(groupIds.length, 1)} a bordo
                                        </span>
                                      </div>
                                    </div>
                                  </AccordionTrigger>

                                  <AccordionContent className="p-0">
                                    <div className="bg-slate-200/80 dark:bg-slate-900/60 p-4 sm:p-6 space-y-4 border-t border-border/60">
                                      {/* Action Toolbar */}
                                      <div className="flex flex-wrap items-center justify-between gap-2 max-w-[820px] mx-auto">
                                        <span className="text-xs text-slate-600 dark:text-slate-300 font-medium">
                                          Vista previa oficial del Pase de Abordo (QR local listo para escaneo)
                                        </span>
                                        <div className="flex flex-wrap items-center gap-2">
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-8 text-xs bg-background rounded-lg gap-1.5"
                                            onClick={() => handleShareWhatsapp(ticket, tour)}
                                          >
                                            <MessageCircle className="w-3.5 h-3.5 text-emerald-600" />
                                            WhatsApp
                                          </Button>
                                          <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            className="h-8 text-xs bg-background rounded-lg gap-1.5"
                                            disabled={downloadingId === `${uniqueTicketId}:png`}
                                            onClick={() => handleDownloadTicket(ticket, "png")}
                                          >
                                            {downloadingId === `${uniqueTicketId}:png` ? (
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              <ImageIcon className="w-3.5 h-3.5" />
                                            )}
                                            PNG
                                          </Button>
                                          <Button
                                            type="button"
                                            size="sm"
                                            className="h-8 text-xs rounded-lg gap-1.5"
                                            disabled={downloadingId === `${uniqueTicketId}:pdf`}
                                            onClick={() => handleDownloadTicket(ticket, "pdf")}
                                          >
                                            {downloadingId === `${uniqueTicketId}:pdf` ? (
                                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                              <Download className="w-3.5 h-3.5" />
                                            )}
                                            Descargar PDF
                                          </Button>
                                        </div>
                                      </div>

                                      {/* Responsive horizontal scroll wrapper so 820px boarding pass never breaks mobile */}
                                      <div className="w-full overflow-x-auto pb-2">
                                        <div
                                          data-ticket
                                          className="w-[820px] mx-auto"
                                          ref={(el) => {
                                            ticketRefs.current[uniqueTicketId] = el;
                                          }}
                                        >
                                          <TravelTicket
                                            ticket={ticket}
                                            passenger={passenger}
                                            allPassengers={passengers}
                                            tour={tour}
                                            seller={sellers.find(
                                              (s) => s.id === ticket.reservation.sellerId
                                            )}
                                            boardingPoint={bp}
                                            pension={pensions.find(
                                              (p) => p.id === ticket.reservation.pensionId
                                            )}
                                            roomType={roomTypes.find(
                                              (rt) => rt.id === ticket.reservation.roomTypeId
                                            )}
                                            generalSettings={generalSettings}
                                          />
                                        </div>
                                      </div>
                                    </div>
                                  </AccordionContent>
                                </AccordionItem>
                              );
                            })}
                          </Accordion>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              )}
            </div>
          )}

          {/* ===================== TAB 2: CHECK-IN EN VIVO (MODO COORDINADOR) ===================== */}
          {mode === "checkin" && (
            <div className="space-y-4">
              {/* Top Trip Selector + Scan CTA */}
              <div className="rounded-xl border border-border/80 bg-card p-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                  <div className="flex-1 space-y-1.5 min-w-0">
                    <Label className="text-xs font-medium text-muted-foreground">
                      Viaje activo para embarque
                    </Label>
                    <Select
                      value={selectedTripId}
                      onValueChange={(v) => {
                        setSelectedTripId(v);
                        setCheckinStopFilter("all");
                        setCheckinStatusFilter("all");
                      }}
                    >
                      <SelectTrigger className="h-11 rounded-xl font-semibold">
                        <SelectValue placeholder="Seleccioná un viaje..." />
                      </SelectTrigger>
                      <SelectContent>
                        {tours.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.destination} · {formatDateAr(t.date)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      size="lg"
                      disabled={!selectedTour}
                      onClick={() => setScannerOpen(true)}
                      className="h-11 px-5 rounded-xl font-semibold gap-2 flex-1 sm:flex-none"
                    >
                      <QrCode className="w-5 h-5" />
                      Escanear QR
                    </Button>
                    {selectedTour && (
                      <Button
                        type="button"
                        variant="outline"
                        size="lg"
                        className="h-11 px-3.5 rounded-xl gap-1.5 shrink-0"
                        onClick={() => handleExportPdfForTour(selectedTour)}
                        title="Descargar Planilla CNRT PDF"
                      >
                        <FileText className="w-4 h-4" />
                        <span className="hidden md:inline">Planilla CNRT</span>
                      </Button>
                    )}
                  </div>
                </div>

                {/* Live Boarding Progress & KPI Strip */}
                {selectedTour && (
                  <div className="space-y-3 pt-2 border-t border-border/60">
                    <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-border/60 rounded-xl border border-border/70 bg-muted/20 overflow-hidden">
                      <div className="p-3">
                        <p className="text-xs text-muted-foreground">Embarcados</p>
                        <p className="text-xl font-bold text-emerald-600 dark:text-emerald-400 tabular-nums mt-0.5">
                          {boardingStats.boarded}{" "}
                          <span className="text-sm font-medium text-muted-foreground">
                            / {boardingStats.total} ({boardingStats.percentBoarded}%)
                          </span>
                        </p>
                      </div>
                      <div className="p-3">
                        <p className="text-xs text-muted-foreground">Faltan subir</p>
                        <p className="text-xl font-bold text-foreground tabular-nums mt-0.5">
                          {boardingStats.pending}
                        </p>
                      </div>
                      <div className="p-3">
                        <p className="text-xs text-muted-foreground">Ausentes</p>
                        <p className="text-xl font-bold text-red-600 dark:text-red-400 tabular-nums mt-0.5">
                          {boardingStats.absent}
                        </p>
                      </div>
                      <div className="p-3">
                        <p className="text-xs text-muted-foreground">Atención CNRT / Caja</p>
                        <p className="text-xs font-medium text-foreground tabular-nums mt-1.5">
                          {boardingStats.minors} {boardingStats.minors === 1 ? "menor" : "menores"}{" "}
                          · {boardingStats.unpaidReservations} con saldo
                        </p>
                      </div>
                    </div>

                    {/* Progress bar */}
                    <div className="space-y-1">
                      <div className="h-2.5 w-full rounded-full bg-muted overflow-hidden">
                        <div
                          className="h-full bg-emerald-600 transition-all duration-300"
                          style={{ width: `${boardingStats.percentBoarded}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between text-xs text-muted-foreground gap-2">
                        <span>
                          Salida {formatDateAr(selectedTour.date)}
                          {selectedTour.presentationTime
                            ? ` · Pres. ${selectedTour.presentationTime}`
                            : ""}
                          {selectedTour.departureTime
                            ? ` · Salida ${selectedTour.departureTime}`
                            : ""}
                        </span>
                        <span className="tabular-nums">
                          {boardingGroups.length}{" "}
                          {boardingGroups.length === 1
                            ? "punto de embarque"
                            : "puntos de embarque"}
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {devFlags.coordinatorCheckinLink && selectedTour && (
                <CoordinatorLinkManager
                  tour={selectedTour}
                  reservations={reservations}
                  passengers={passengers}
                  boardingPoints={boardingPoints}
                  pensions={pensions}
                  roomTypes={roomTypes}
                />
              )}

              {/* Boarding Point & Status Filter Controls */}
              {selectedTour && manifestRows.length > 0 && (
                <div className="rounded-xl border border-border/80 bg-card p-3.5 space-y-3">
                  {/* Boarding Point Segmented Selector */}
                  <div className="space-y-1.5">
                    <p className="text-xs font-medium text-muted-foreground flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5" />
                      Filtrar por punto de embarque
                    </p>
                    <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                      <button
                        type="button"
                        onClick={() => setCheckinStopFilter("all")}
                        className={cn(
                          "px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors",
                          checkinStopFilter === "all"
                            ? "bg-primary text-primary-foreground border-primary"
                            : "bg-background text-foreground/80 border-border hover:bg-muted/60"
                        )}
                      >
                        Todas las paradas ({boardingStats.total})
                      </button>
                      {boardingGroups.map((g) => (
                        <button
                          key={g.boardingPointId}
                          type="button"
                          onClick={() => setCheckinStopFilter(g.boardingPointId)}
                          className={cn(
                            "px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap border transition-colors tabular-nums",
                            checkinStopFilter === g.boardingPointId
                              ? "bg-primary text-primary-foreground border-primary"
                              : "bg-background text-foreground/80 border-border hover:bg-muted/60"
                          )}
                        >
                          {g.boardingPointName} ({g.boarded}/{g.total})
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Status + Quick Search */}
                  <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                    <div className="relative flex-1">
                      <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
                      <Input
                        value={checkinSearch}
                        onChange={(e) => setCheckinSearch(e.target.value)}
                        placeholder="Buscar pasajero por nombre, DNI o butaca..."
                        className="pl-9 h-10 rounded-xl"
                      />
                    </div>
                    <div className="grid grid-cols-4 gap-1 p-1 rounded-xl bg-muted border border-border/60 shrink-0">
                      {(
                        [
                          { id: "all" as const, label: "Todos" },
                          { id: "pending" as const, label: "Faltan" },
                          { id: "boarded" as const, label: "Subieron" },
                          { id: "absent" as const, label: "Ausentes" },
                        ]
                      ).map((st) => (
                        <button
                          key={st.id}
                          type="button"
                          onClick={() => setCheckinStatusFilter(st.id)}
                          className={cn(
                            "px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap",
                            checkinStatusFilter === st.id
                              ? "bg-background text-foreground shadow-sm"
                              : "text-muted-foreground hover:text-foreground"
                          )}
                        >
                          {st.label}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {/* Grouped Passenger Checklist (Thumb-Friendly) */}
              {!selectedTour ? (
                <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  Seleccioná un viaje para iniciar el control de embarque.
                </div>
              ) : manifestRows.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-10 text-center space-y-1.5">
                  <Users className="w-10 h-10 mx-auto text-muted-foreground/40" />
                  <p className="font-medium text-sm">Este viaje aún no tiene pasajeros cargados</p>
                  <p className="text-xs text-muted-foreground">
                    Cuando haya reservas registradas, aparecerán agrupadas por punto de embarque acá.
                  </p>
                </div>
              ) : filteredCheckinGroups.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-10 text-center text-sm text-muted-foreground">
                  No hay pasajeros que coincidan con el filtro seleccionado.
                </div>
              ) : (
                <div className="space-y-4">
                  {filteredCheckinGroups.map((group) => {
                    const pendingInGroup = group.rows.filter(
                      (r) => r.checkinStatus === "pending"
                    );
                    return (
                      <div
                        key={group.boardingPointId}
                        className="rounded-xl border border-border/80 bg-card overflow-hidden"
                      >
                        {/* Stop Header */}
                        <div className="px-4 py-3 bg-muted/35 border-b border-border/60 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <MapPin className="w-4 h-4 text-primary shrink-0" />
                            <h3 className="font-bold text-sm sm:text-base text-foreground truncate">
                              {group.boardingPointName}
                            </h3>
                            <span className="text-xs text-muted-foreground tabular-nums shrink-0">
                              · {group.boarded}/{group.total} subieron
                            </span>
                          </div>

                          {pendingInGroup.length > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-8 text-xs rounded-lg gap-1.5 whitespace-nowrap"
                              onClick={() =>
                                handleCheckInPassengers(pendingInGroup, "boarded", "manual")
                              }
                            >
                              <CheckCheck className="w-3.5 h-3.5 text-emerald-600" />
                              Marcar parada ({pendingInGroup.length})
                            </Button>
                          )}
                        </div>

                        {/* Passenger Touch Rows */}
                        <div className="divide-y divide-border/60">
                          {group.rows.map((row) => {
                            const isBoarded = row.checkinStatus === "boarded";
                            const isAbsent = row.checkinStatus === "absent";
                            const checkedTime = row.checkinRecord?.checkedInAt
                              ? new Date(row.checkinRecord.checkedInAt).toLocaleTimeString(
                                  "es-AR",
                                  { hour: "2-digit", minute: "2-digit" }
                                )
                              : null;

                            return (
                              <div
                                key={row.key}
                                className={cn(
                                  "px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-colors",
                                  isBoarded && "bg-emerald-500/[0.04]",
                                  isAbsent && "bg-red-500/[0.04]"
                                )}
                              >
                                <div className="min-w-0 flex-1 space-y-1">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <span className="text-xs font-mono text-muted-foreground tabular-nums">
                                      #{row.order}
                                    </span>
                                    <p className="font-semibold text-sm sm:text-base text-foreground leading-tight">
                                      {row.fullName}
                                    </p>
                                    {row.isMinor && (
                                      <span className="text-xs font-semibold text-amber-700 dark:text-amber-400">
                                        · Menor ({row.age} años)
                                      </span>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                                    <span>DNI {row.dni}</span>
                                    <span aria-hidden="true">·</span>
                                    <span className="inline-flex items-center gap-1 font-medium text-foreground">
                                      <Armchair className="w-3.5 h-3.5 text-primary" />
                                      But. {row.seatLabel}
                                      {row.unitLabel !== "—" ? ` (${row.unitLabel})` : ""}
                                    </span>
                                    {row.balance > 0 && !row.isReleased && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="inline-flex items-center gap-1 font-semibold text-amber-700 dark:text-amber-400">
                                          <AlertTriangle className="w-3 h-3" />
                                          Saldo ${row.balance.toLocaleString("es-AR")}
                                        </span>
                                      </>
                                    )}
                                    {checkedTime && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="inline-flex items-center gap-1">
                                          <Clock className="w-3 h-3" />
                                          {checkedTime}
                                          {row.checkinRecord?.method === "qr" ? " (QR)" : ""}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                </div>

                                {/* >= 44px Mobile Touch Targets */}
                                <div className="flex items-center gap-2 shrink-0">
                                  <Button
                                    type="button"
                                    disabled={savingKey === row.key}
                                    variant={isBoarded ? "default" : "outline"}
                                    onClick={() =>
                                      handleCheckInPassengers(
                                        [row],
                                        isBoarded ? "pending" : "boarded",
                                        "manual"
                                      )
                                    }
                                    className={cn(
                                      "h-11 px-4 rounded-xl text-xs sm:text-sm font-semibold gap-1.5 flex-1 sm:flex-none min-w-[110px]",
                                      isBoarded &&
                                        "bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600"
                                    )}
                                  >
                                    <CheckCircle2 className="w-4 h-4" />
                                    {isBoarded ? "Subió" : "Marcar subió"}
                                  </Button>

                                  <Button
                                    type="button"
                                    disabled={savingKey === row.key}
                                    variant={isAbsent ? "destructive" : "outline"}
                                    onClick={() =>
                                      handleCheckInPassengers(
                                        [row],
                                        isAbsent ? "pending" : "absent",
                                        "manual"
                                      )
                                    }
                                    className="h-11 px-3.5 rounded-xl text-xs gap-1.5"
                                    aria-label="Marcar ausente"
                                  >
                                    <UserX className="w-4 h-4" />
                                    <span className="sm:hidden lg:inline">
                                      {isAbsent ? "Ausente" : "No subió"}
                                    </span>
                                  </Button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* QR Camera Scanner Modal */}
              {selectedTour && scannerOpen && (
                <QrCheckinScanner
                  open={scannerOpen}
                  onOpenChange={setScannerOpen}
                  tripId={selectedTour.id}
                  tripDestination={selectedTour.destination}
                  rows={manifestRows}
                  onCheckInPassengers={handleCheckInPassengers}
                />
              )}
            </div>
          )}

          {/* ===================== TAB 3: PLANILLA CNRT / MANIFIESTO ===================== */}
          {mode === "manifest" && (
            <div className="space-y-4">
              {/* Trip Selector + Export Actions */}
              <div className="rounded-xl border border-border/80 bg-card p-4 space-y-4">
                <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
                  <div className="flex-1 space-y-1.5 min-w-0">
                    <Label className="text-xs font-medium text-muted-foreground">
                      Seleccioná el viaje para generar la Planilla CNRT / Manifiesto
                    </Label>
                    <Select value={selectedTripId} onValueChange={setSelectedTripId}>
                      <SelectTrigger className="h-10 rounded-xl font-semibold">
                        <SelectValue placeholder="Elegí un viaje..." />
                      </SelectTrigger>
                      <SelectContent>
                        {tours.map((t) => (
                          <SelectItem key={t.id} value={t.id}>
                            {t.destination} · {formatDateAr(t.date)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!selectedTour || manifestRows.length === 0}
                      onClick={() => selectedTour && handleExportExcelForTour(selectedTour)}
                      className="h-10 rounded-xl gap-1.5 text-xs sm:text-sm"
                    >
                      <FileSpreadsheet className="w-4 h-4 text-emerald-600" />
                      Exportar Excel
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={!selectedTour || manifestRows.length === 0}
                      onClick={() => window.print()}
                      className="h-10 rounded-xl gap-1.5 text-xs sm:text-sm"
                    >
                      <Printer className="w-4 h-4" />
                      Imprimir
                    </Button>
                    <Button
                      type="button"
                      disabled={!selectedTour || manifestRows.length === 0}
                      onClick={() => selectedTour && handleExportPdfForTour(selectedTour)}
                      className="h-10 rounded-xl gap-1.5 text-xs sm:text-sm font-semibold"
                    >
                      <Download className="w-4 h-4" />
                      Descargar Planilla CNRT (PDF)
                    </Button>
                  </div>
                </div>

                {devFlags.proTripManifest && selectedTour && (
                  <div className="rounded-xl border border-primary/25 bg-primary/[0.03] p-3.5 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-bold text-foreground">
                        Planillas Profesionales (Chofer y Coordinador)
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        Formatos listos para imprimir o abrir en Excel con resumen por parada, notas médicas, habitaciones y casillas Ida/Vuelta.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={manifestRows.length === 0}
                        className="h-8 text-xs gap-1.5"
                        onClick={() =>
                          exportDriverManifestPdf({
                            tour: selectedTour,
                            reservations,
                            passengers,
                            boardingPoints,
                            pensions,
                            roomTypes,
                            meta: cnrtMeta,
                          })
                        }
                      >
                        <Bus className="w-3.5 h-3.5 text-primary" />
                        Chofer PDF
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={manifestRows.length === 0}
                        className="h-8 text-xs gap-1.5"
                        onClick={() =>
                          exportProManifestExcel(
                            {
                              tour: selectedTour,
                              reservations,
                              passengers,
                              boardingPoints,
                              pensions,
                              roomTypes,
                              meta: cnrtMeta,
                            },
                            "chofer"
                          )
                        }
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                        Chofer Excel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={manifestRows.length === 0}
                        className="h-8 text-xs gap-1.5"
                        onClick={() =>
                          exportCoordinatorManifestPdf({
                            tour: selectedTour,
                            reservations,
                            passengers,
                            boardingPoints,
                            pensions,
                            roomTypes,
                            meta: cnrtMeta,
                          })
                        }
                      >
                        <FileText className="w-3.5 h-3.5 text-primary" />
                        Coordinador PDF
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={manifestRows.length === 0}
                        className="h-8 text-xs gap-1.5"
                        onClick={() =>
                          exportProManifestExcel(
                            {
                              tour: selectedTour,
                              reservations,
                              passengers,
                              boardingPoints,
                              pensions,
                              roomTypes,
                              meta: cnrtMeta,
                            },
                            "coordinador"
                          )
                        }
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5 text-emerald-600" />
                        Coordinador Excel
                      </Button>
                    </div>
                  </div>
                )}

                {/* Optional Transport / CNRT Operational Fields */}
                {selectedTour && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-3 border-t border-border/60">
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">
                        Dominio / Patente (opcional)
                      </Label>
                      <Input
                        value={cnrtMeta.vehiclePlate || ""}
                        onChange={(e) => updateCnrtMeta({ vehiclePlate: e.target.value })}
                        placeholder="Ej: AE 458 KL"
                        className="h-9 text-sm rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">
                        N° Interno / Unidad
                      </Label>
                      <Input
                        value={cnrtMeta.internalUnit || ""}
                        onChange={(e) => updateCnrtMeta({ internalUnit: e.target.value })}
                        placeholder="Ej: Interno 204"
                        className="h-9 text-sm rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">
                        Choferes asignados
                      </Label>
                      <Input
                        value={cnrtMeta.drivers || ""}
                        onChange={(e) => updateCnrtMeta({ drivers: e.target.value })}
                        placeholder="Ej: J. Gómez / M. Díaz"
                        className="h-9 text-sm rounded-lg"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs text-muted-foreground">
                        Notas para planilla
                      </Label>
                      <Input
                        value={cnrtMeta.notes || ""}
                        onChange={(e) => updateCnrtMeta({ notes: e.target.value })}
                        placeholder="Ej: Lista verificada en salida"
                        className="h-9 text-sm rounded-lg"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Manifest Preview Table */}
              {selectedTour && (
                <div className="rounded-xl border border-border/80 bg-card overflow-hidden">
                  <div className="px-4 py-3 bg-muted/30 border-b border-border/60 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-sm font-semibold">
                      <Bus className="w-4 h-4 text-primary" />
                      <span>
                        Manifiesto · {selectedTour.destination} ({formatDateAr(selectedTour.date)})
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground tabular-nums">
                      <span>{boardingStats.total} pasajeros</span>
                      <span aria-hidden="true">·</span>
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        {boardingStats.boarded} embarcados
                      </span>
                      {boardingStats.minors > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-700 dark:text-amber-400 font-semibold">
                            {boardingStats.minors} menores (&lt;18)
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {manifestRows.length === 0 ? (
                    <div className="p-10 text-center text-sm text-muted-foreground">
                      No hay pasajeros cargados en este viaje todavía.
                    </div>
                  ) : (
                    <>
                      <div className="w-full overflow-x-auto">
                        <table className="w-full text-xs">
                          <thead className="bg-muted/40 border-b border-border/70 text-muted-foreground">
                            <tr>
                              <th className="py-2.5 px-3 text-center font-semibold w-10">Nº</th>
                              <th className="py-2.5 px-3 text-left font-semibold">
                                Apellido y Nombre
                              </th>
                              <th className="py-2.5 px-3 text-left font-semibold">DNI</th>
                              <th className="py-2.5 px-3 text-left font-semibold">Nac.</th>
                              <th className="py-2.5 px-3 text-left font-semibold">
                                F. Nac. / Edad
                              </th>
                              <th className="py-2.5 px-3 text-left font-semibold">
                                Punto de Embarque
                              </th>
                              <th className="py-2.5 px-3 text-left font-semibold">
                                Unid. / Butaca
                              </th>
                              <th className="py-2.5 px-3 text-left font-semibold">Teléfono</th>
                              <th className="py-2.5 px-3 text-center font-semibold">Seguro</th>
                              <th className="py-2.5 px-3 text-center font-semibold">Pago</th>
                              <th className="py-2.5 px-3 text-center font-semibold">Embarque</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/60">
                            {manifestRows.map((r) => (
                              <tr key={r.key} className="hover:bg-muted/25 transition-colors">
                                <td className="py-2.5 px-3 text-center font-mono text-muted-foreground tabular-nums">
                                  {r.order}
                                </td>
                                <td className="py-2.5 px-3 font-medium text-foreground">
                                  {r.fullName}
                                  {r.isMinor && (
                                    <span className="ml-1.5 text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                                      [MENOR]
                                    </span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono tabular-nums">{r.dni}</td>
                                <td className="py-2.5 px-3 text-muted-foreground">
                                  {r.nationality}
                                </td>
                                <td className="py-2.5 px-3 tabular-nums text-muted-foreground">
                                  {r.dobText}
                                  {r.age !== null ? ` (${r.age})` : ""}
                                </td>
                                <td className="py-2.5 px-3">{r.boardingPointName}</td>
                                <td className="py-2.5 px-3 font-semibold tabular-nums">
                                  {r.unitLabel !== "—"
                                    ? `${r.unitLabel} · ${r.seatLabel}`
                                    : r.seatLabel}
                                </td>
                                <td className="py-2.5 px-3 tabular-nums text-muted-foreground">
                                  {r.phone}
                                </td>
                                <td className="py-2.5 px-3 text-center">
                                  {r.hasInsurance ? "Sí" : "No"}
                                </td>
                                <td className="py-2.5 px-3 text-center font-medium">
                                  <span
                                    className={cn(
                                      r.paymentStatus === "Pagado"
                                        ? "text-emerald-700 dark:text-emerald-400"
                                        : "text-amber-700 dark:text-amber-400"
                                    )}
                                  >
                                    {r.paymentStatus}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3 text-center font-semibold">
                                  {r.checkinStatus === "boarded" ? (
                                    <span className="text-emerald-700 dark:text-emerald-400">
                                      Subió
                                    </span>
                                  ) : r.checkinStatus === "absent" ? (
                                    <span className="text-red-600 dark:text-red-400">Ausente</span>
                                  ) : (
                                    <span className="text-muted-foreground">Pendiente</span>
                                  )}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>

                      {/* Stop Breakdown Footer */}
                      <div className="px-4 py-3 bg-muted/20 border-t border-border/60 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground tabular-nums">
                        <span className="font-semibold text-foreground">
                          Resumen por parada:
                        </span>
                        {boardingGroups.map((g) => (
                          <span key={g.boardingPointId}>
                            {g.boardingPointName}:{" "}
                            <strong className="text-foreground">{g.total}</strong> ({g.boarded}{" "}
                            subieron)
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
