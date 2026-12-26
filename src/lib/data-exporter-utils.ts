import type {
  BoardingPoint,
  Passenger,
  Pension,
  Reservation,
  RoomType,
  Seller,
  Tour,
  TourCategory,
} from "./types";
import { calculatePassengerAge, formatDateAr, toSafeDate } from "./ticket-checkin-utils";
import { generateDisplayID } from "./utils";

export type ExportColumnKey =
  | "ticketId"
  | "fullName"
  | "dni"
  | "age"
  | "dob"
  | "nationality"
  | "province"
  | "isRetired"
  | "phone"
  | "email"
  | "family"
  | "boardingPoint"
  | "assignedSeat"
  | "transportUnit"
  | "checkinStatus"
  | "roomType"
  | "pension"
  | "insured"
  | "emergencyContact"
  | "medicalNotes"
  | "reservationStatus"
  | "paymentStatus"
  | "totalPrice"
  | "paidAmount"
  | "balance"
  | "seller";

export type ExportColumnCategory =
  | "identidad"
  | "logistica"
  | "alojamiento"
  | "pagos";

export interface ExportColumnDef {
  key: ExportColumnKey;
  label: string;
  shortLabel: string;
  category: ExportColumnCategory;
  align?: "left" | "center" | "right";
  excelWidth: number;
  isFinancial?: boolean;
  isContact?: boolean;
}

export const EXPORT_COLUMN_CATEGORY_LABELS: Record<ExportColumnCategory, string> = {
  identidad: "Identidad y Contacto",
  logistica: "Viaje y Embarque",
  alojamiento: "Alojamiento y Asistencia",
  pagos: "Pagos y Gestión",
};

export const EXPORT_COLUMNS: ExportColumnDef[] = [
  // Identidad y Contacto
  { key: "ticketId", label: "T-ID", shortLabel: "T-ID", category: "identidad", align: "center", excelWidth: 16 },
  { key: "fullName", label: "Apellido y Nombre", shortLabel: "Pasajero", category: "identidad", align: "left", excelWidth: 28 },
  { key: "dni", label: "DNI", shortLabel: "DNI", category: "identidad", align: "right", excelWidth: 14 },
  { key: "age", label: "Edad", shortLabel: "Edad", category: "identidad", align: "center", excelWidth: 7 },
  { key: "dob", label: "F. Nacimiento", shortLabel: "F. Nac.", category: "identidad", align: "center", excelWidth: 14 },
  { key: "nationality", label: "Nacionalidad", shortLabel: "Nac.", category: "identidad", align: "left", excelWidth: 15 },
  { key: "province", label: "Provincia", shortLabel: "Provincia", category: "identidad", align: "left", excelWidth: 18 },
  { key: "isRetired", label: "Jubilado", shortLabel: "Jub.", category: "identidad", align: "center", excelWidth: 10 },
  { key: "phone", label: "Teléfono", shortLabel: "Teléfono", category: "identidad", align: "left", excelWidth: 17, isContact: true },
  { key: "email", label: "Email", shortLabel: "Email", category: "identidad", align: "left", excelWidth: 24, isContact: true },
  { key: "family", label: "Grupo / Familia", shortLabel: "Familia", category: "identidad", align: "left", excelWidth: 18 },

  // Viaje y Embarque
  { key: "boardingPoint", label: "Punto de Embarque", shortLabel: "Embarque", category: "logistica", align: "left", excelWidth: 26 },
  { key: "assignedSeat", label: "Asiento", shortLabel: "Asiento", category: "logistica", align: "center", excelWidth: 11 },
  { key: "transportUnit", label: "Unidad", shortLabel: "Unid.", category: "logistica", align: "center", excelWidth: 9 },
  { key: "checkinStatus", label: "Check-in", shortLabel: "Check-in", category: "logistica", align: "center", excelWidth: 13 },

  // Alojamiento y Asistencia
  { key: "roomType", label: "Habitación", shortLabel: "Habitación", category: "alojamiento", align: "left", excelWidth: 18 },
  { key: "pension", label: "Pensión", shortLabel: "Pensión", category: "alojamiento", align: "left", excelWidth: 18 },
  { key: "insured", label: "Seguro", shortLabel: "Seg.", category: "alojamiento", align: "center", excelWidth: 9 },
  { key: "emergencyContact", label: "Contacto Emergencia", shortLabel: "Emergencia", category: "alojamiento", align: "left", excelWidth: 26, isContact: true },
  { key: "medicalNotes", label: "Notas Médicas / Dieta", shortLabel: "Notas Méd.", category: "alojamiento", align: "left", excelWidth: 30 },

  // Pagos y Gestión
  { key: "reservationStatus", label: "Estado Reserva", shortLabel: "Reserva", category: "pagos", align: "center", excelWidth: 14 },
  { key: "paymentStatus", label: "Estado Pago", shortLabel: "Pago", category: "pagos", align: "center", excelWidth: 13 },
  { key: "totalPrice", label: "Total Reserva", shortLabel: "Total", category: "pagos", align: "right", excelWidth: 16, isFinancial: true },
  { key: "paidAmount", label: "Pagado", shortLabel: "Pagado", category: "pagos", align: "right", excelWidth: 16, isFinancial: true },
  { key: "balance", label: "Saldo Pendiente", shortLabel: "Saldo", category: "pagos", align: "right", excelWidth: 16, isFinancial: true },
  { key: "seller", label: "Vendedor", shortLabel: "Vendedor", category: "pagos", align: "left", excelWidth: 18 },
];

export const EXPORT_COLUMN_MAP: Record<ExportColumnKey, ExportColumnDef> = EXPORT_COLUMNS.reduce(
  (acc, col) => {
    acc[col.key] = col;
    return acc;
  },
  {} as Record<ExportColumnKey, ExportColumnDef>
);

export type ExportSortMode =
  | "boarding_asc"
  | "boarding_desc"
  | "boarding_custom"
  | "seat_asc"
  | "name_asc"
  | "room_asc"
  | "balance_desc";

export type ExportGroupBy =
  | "none"
  | "boardingPoint"
  | "transportUnit"
  | "roomType"
  | "paymentStatus";

export type ExportTimeScope = "active" | "past" | "all";
export type ExportPaymentFilter = "all" | "paid" | "pending";
export type ExportReservationStatusFilter = "all" | "Confirmado" | "Pendiente";
export type ExportPdfOrientation = "auto" | "portrait" | "landscape";

export interface ExportPreset {
  id: string;
  name: string;
  description: string;
  columns: ExportColumnKey[];
  sortMode: ExportSortMode;
  groupBy: ExportGroupBy;
  showInsuredOnly?: boolean;
  showRetiredOnly?: boolean;
  showMedicalOnly?: boolean;
  paymentFilter?: ExportPaymentFilter;
}

export const EXPORT_PRESETS: ExportPreset[] = [
  {
    id: "chofer",
    name: "Chofer / Embarque",
    description: "Butaca, unidad, DNI, parada y control de subida.",
    columns: ["assignedSeat", "transportUnit", "fullName", "dni", "boardingPoint", "phone", "checkinStatus"],
    sortMode: "boarding_asc",
    groupBy: "boardingPoint",
  },
  {
    id: "coordinador",
    name: "Coordinador",
    description: "Planilla operativa completa con emergencia, hotel y dieta.",
    columns: [
      "assignedSeat",
      "transportUnit",
      "fullName",
      "dni",
      "age",
      "isRetired",
      "boardingPoint",
      "phone",
      "emergencyContact",
      "roomType",
      "pension",
      "insured",
      "medicalNotes",
    ],
    sortMode: "boarding_asc",
    groupBy: "boardingPoint",
  },
  {
    id: "aseguradora",
    name: "Aseguradora / Póliza",
    description: "Nómina de pasajeros con seguro médico y datos filiatorios.",
    columns: ["fullName", "dni", "dob", "age", "nationality", "province", "isRetired", "insured"],
    sortMode: "name_asc",
    groupBy: "none",
    showInsuredOnly: true,
  },
  {
    id: "hotel",
    name: "Hotel / Habitaciones",
    description: "Distribución de habitaciones, pensión y grupos familiares.",
    columns: ["fullName", "dni", "age", "roomType", "pension", "family", "medicalNotes"],
    sortMode: "room_asc",
    groupBy: "roomType",
  },
  {
    id: "cobros",
    name: "Cobros y Saldos",
    description: "Seguimiento de totales, montos abonados, saldos y vendedor.",
    columns: [
      "ticketId",
      "fullName",
      "dni",
      "phone",
      "seller",
      "reservationStatus",
      "paymentStatus",
      "totalPrice",
      "paidAmount",
      "balance",
    ],
    sortMode: "balance_desc",
    groupBy: "none",
  },
  {
    id: "jubilados",
    name: "Listado Jubilados",
    description: "Pasajeros marcados como jubilados con documentación y parada.",
    columns: ["fullName", "dni", "dob", "age", "nationality", "province", "boardingPoint", "assignedSeat", "phone"],
    sortMode: "name_asc",
    groupBy: "none",
    showRetiredOnly: true,
  },
  {
    id: "completo",
    name: "Planilla Completa",
    description: "Todos los datos operativos, alojamiento y estado de pago.",
    columns: [
      "ticketId",
      "assignedSeat",
      "transportUnit",
      "fullName",
      "dni",
      "age",
      "dob",
      "nationality",
      "province",
      "isRetired",
      "phone",
      "boardingPoint",
      "roomType",
      "pension",
      "insured",
      "paymentStatus",
      "balance",
      "seller",
    ],
    sortMode: "boarding_asc",
    groupBy: "none",
  },
];

export interface ExportPassengerRow {
  rowKey: string;
  passengerId: string;
  reservationId: string;
  tripId: string;
  isReservationPrimary: boolean;
  groupSize: number;
  currency: "ARS" | "USD";

  // Display fields (match ExportColumnKey)
  ticketId: string;
  fullName: string;
  dni: string;
  age: string;
  ageNumber: number | null;
  dob: string;
  nationality: string;
  province: string;
  isRetired: string;
  isRetiredBool: boolean;
  phone: string;
  email: string;
  family: string;
  boardingPoint: string;
  boardingPointId: string;
  assignedSeat: string;
  transportUnit: string;
  checkinStatus: string;
  roomType: string;
  pension: string;
  insured: string;
  insuredBool: boolean;
  emergencyContact: string;
  medicalNotes: string;
  reservationStatus: string;
  paymentStatus: string;
  totalPrice: string;
  paidAmount: string;
  balance: string;
  seller: string;

  // Numeric fields (only populated on primary passenger per reservation to avoid double-counting)
  totalPriceNum: number;
  paidAmountNum: number;
  balanceNum: number;
  reservationBalanceNum: number;
}

export interface ExportGroupSection {
  groupKey: string;
  groupLabel: string;
  rows: ExportPassengerRow[];
  passengerCount: number;
  insuredCount: number;
  retiredCount: number;
  totalPriceSum: number;
  paidAmountSum: number;
  balanceSum: number;
}

export interface TripExportSummary {
  totalPassengers: number;
  totalReservations: number;
  insuredCount: number;
  retiredCount: number;
  minorsCount: number;
  medicalAlertsCount: number;
  assignedSeatsCount: number;
  pendingBalanceReservations: number;
  currency: "ARS" | "USD";
  totalExpected: number;
  totalPaid: number;
  totalPending: number;
  boardingPointCounts: Array<{ id: string; name: string; count: number }>;
  unitCounts: Array<{ label: string; count: number }>;
  roomCounts: Array<{ name: string; count: number }>;
}

export interface TripExportDataset {
  trip: Tour;
  tripDateText: string;
  rows: ExportPassengerRow[];
  groups: ExportGroupSection[];
  summary: TripExportSummary;
}

export interface ExportFilterOptions {
  searchQuery?: string;
  showInsuredOnly?: boolean;
  showRetiredOnly?: boolean;
  showMedicalOnly?: boolean;
  paymentFilter?: ExportPaymentFilter;
  reservationStatusFilter?: ExportReservationStatusFilter;
  boardingPointFilter?: string; // 'all' or boardingPointId
  unitFilter?: string; // 'all' or unitLabel e.g. 'U1'
  sortMode?: ExportSortMode;
  customBoardingOrderIds?: string[];
  groupBy?: ExportGroupBy;
  maskContacts?: boolean;
}

export function formatCurrencyAr(amount: number, currency: "ARS" | "USD" = "ARS"): string {
  const prefix = currency === "USD" ? "USD " : "$";
  const rounded = Math.round(amount || 0);
  return `${prefix}${rounded.toLocaleString("es-AR")}`;
}

export function maskContactString(value: string, type: "phone" | "email"): string {
  const trimmed = (value || "").trim();
  if (!trimmed || trimmed === "—") return "—";
  if (type === "email") {
    const at = trimmed.indexOf("@");
    if (at <= 1) return "***@***";
    return `${trimmed.slice(0, 2)}***${trimmed.slice(at)}`;
  }
  const digits = trimmed.replace(/\D/g, "");
  if (digits.length <= 4) return "****";
  return `***-${digits.slice(-4)}`;
}

export function naturalSeatCompare(seatA: string, seatB: string): number {
  const isUnassignedA = !seatA || seatA === "A asignar" || seatA === "—";
  const isUnassignedB = !seatB || seatB === "A asignar" || seatB === "—";
  if (isUnassignedA && isUnassignedB) return 0;
  if (isUnassignedA) return 1;
  if (isUnassignedB) return -1;

  const numA = parseInt(seatA.replace(/\D/g, ""), 10);
  const numB = parseInt(seatB.replace(/\D/g, ""), 10);
  if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
    return numA - numB;
  }
  return seatA.localeCompare(seatB, "es", { numeric: true, sensitivity: "base" });
}

export function filterToursByScope(params: {
  tours: Tour[];
  timeScope: ExportTimeScope;
  category?: "all" | TourCategory;
  searchQuery?: string;
  referenceDate?: Date;
}): Tour[] {
  const { tours, timeScope, category = "all", searchQuery = "" } = params;
  const now = params.referenceDate ? new Date(params.referenceDate) : new Date();
  // Start of today so trips departing today still count as active/upcoming
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const q = searchQuery.trim().toLowerCase();

  return tours
    .filter((tour) => {
      const tourDate = toSafeDate(tour.date);
      if (timeScope === "active" && tourDate && tourDate < todayStart) return false;
      if (timeScope === "past" && (!tourDate || tourDate >= todayStart)) return false;
      if (category !== "all" && (tour.category || "nacional") !== category) return false;
      if (q) {
        const dateText = formatDateAr(tour.date).toLowerCase();
        const hay = `${tour.destination || ""} ${tour.origin || ""} ${dateText}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort((a, b) => {
      const da = toSafeDate(a.date)?.getTime() ?? 0;
      const db = toSafeDate(b.date)?.getTime() ?? 0;
      return timeScope === "past" ? db - da : da - db;
    });
}

export function buildTripExportDataset(params: {
  tour: Tour;
  reservations: Reservation[];
  passengers: Passenger[];
  boardingPoints: BoardingPoint[];
  pensions?: Pension[];
  roomTypes?: RoomType[];
  sellers?: Seller[];
  options?: ExportFilterOptions;
  referenceDate?: Date;
}): TripExportDataset {
  const {
    tour,
    reservations,
    passengers,
    boardingPoints,
    pensions = [],
    roomTypes = [],
    sellers = [],
    options = {},
  } = params;

  const refDate = params.referenceDate || toSafeDate(tour.date) || new Date();
  const currency: "ARS" | "USD" = tour.currency === "USD" ? "USD" : "ARS";

  const passengerMap = new Map(passengers.map((p) => [p.id, p]));
  const bpMap = new Map(boardingPoints.map((bp) => [bp.id, bp]));
  const pensionMap = new Map(pensions.map((p) => [p.id, p]));
  const roomTypeMap = new Map(roomTypes.map((rt) => [rt.id, rt]));
  const sellerMap = new Map(sellers.map((s) => [s.id, s]));

  const tripReservations = reservations.filter((r) => r.tripId === tour.id);
  const rawRows: ExportPassengerRow[] = [];

  for (const res of tripReservations) {
    const ids = Array.isArray(res.passengerIds) && res.passengerIds.length > 0 ? res.passengerIds : [];
    const matchedIds = ids.length > 0 ? ids : ["__unlinked__"];

    const seats = res.assignedSeats || [];
    const cabins = res.assignedCabins || [];
    const combinedSlots: Array<{ label: string; unit: number }> = [
      ...seats.map((s) => ({ label: s.seatId, unit: s.unit || 1 })),
      ...cabins.map((c) => ({ label: `Cam. ${c.cabinId}`, unit: c.unit || 1 })),
    ];

    const finalPrice = Number(res.finalPrice || 0);
    const installmentsPaid = (res.installments?.details || []).reduce(
      (sum, inst) => (inst.isPaid ? sum + Number(inst.amount || 0) : sum),
      0
    );
    const paidAmountRes =
      res.paymentStatus === "Pagado" ? Math.max(finalPrice, installmentsPaid) : installmentsPaid;
    const balanceRes =
      res.paymentStatus === "Pagado" ? 0 : Math.max(0, finalPrice - paidAmountRes);

    const insuredSet = new Set(res.insuredPassengerIds || []);
    const pensionName = res.pensionId ? pensionMap.get(res.pensionId)?.name || "Sin pensión" : "Sin pensión";
    const roomTypeName = res.roomTypeId ? roomTypeMap.get(res.roomTypeId)?.name || "—" : "—";
    const sellerName = res.sellerId ? sellerMap.get(res.sellerId)?.name || res.sellerId : "Directo / Web";
    const checkins = res.boardingCheckins || {};

    matchedIds.forEach((pid, index) => {
      const pax = pid === "__unlinked__" ? undefined : passengerMap.get(pid);
      if (!pax && pid !== "__unlinked__") {
        // Fallback so orphan passengerIds don't silently crash or vanish if reservation has passenger name
        if (index > 0) return;
      }

      const bpId = pax?.boardingPointId || res.boardingPointId || "";
      const bpName = bpId ? bpMap.get(bpId)?.name || "Sin punto asignado" : "Sin punto asignado";

      const slot = combinedSlots[index];
      const allSeatsFallback = combinedSlots.map((s) => s.label).join(", ");
      const assignedSeat = slot ? slot.label : allSeatsFallback || "A asignar";
      const transportUnit = slot
        ? `U${slot.unit}`
        : combinedSlots[0]
        ? `U${combinedSlots[0].unit}`
        : "—";

      const ageNum = calculatePassengerAge(pax?.dob, refDate);
      const dobText = formatDateAr(pax?.dob);
      const isRetiredBool = Boolean(pax?.isRetired);
      const insuredBool = insuredSet.has(pid);

      const checkinRec = checkins[pid];
      const checkinStatus =
        checkinRec?.status === "boarded"
          ? "Embarcado"
          : checkinRec?.status === "absent"
          ? "Ausente"
          : "Pendiente";

      const rawPhone = pax?.phone || "—";
      const rawEmail = pax?.email || "—";
      const emergencyParts = [pax?.emergencyContactName, pax?.emergencyContactPhone].filter(Boolean);
      const rawEmergency = emergencyParts.length > 0 ? emergencyParts.join(" · ") : "—";

      const phone = options.maskContacts ? maskContactString(rawPhone, "phone") : rawPhone;
      const email = options.maskContacts ? maskContactString(rawEmail, "email") : rawEmail;
      const emergencyContact = options.maskContacts
        ? pax?.emergencyContactName
          ? `${pax.emergencyContactName} · ***`
          : "—"
        : rawEmergency;

      const isPrimary = index === 0;
      const totalPriceNum = isPrimary ? finalPrice : 0;
      const paidAmountNum = isPrimary ? paidAmountRes : 0;
      const balanceNum = isPrimary ? balanceRes : 0;

      const ticketId = pax ? generateDisplayID("T", res, tour, pax) : `T-${res.id.slice(0, 6)}`;

      rawRows.push({
        rowKey: `${res.id}:${pid}`,
        passengerId: pid,
        reservationId: res.id,
        tripId: tour.id,
        isReservationPrimary: isPrimary,
        groupSize: matchedIds.length,
        currency,
        ticketId,
        fullName: pax?.fullName || (isPrimary ? res.passenger || "Sin pasajero" : `Pasajero ${index + 1}`),
        dni: pax?.dni || "—",
        age: ageNum !== null ? String(ageNum) : "—",
        ageNumber: ageNum,
        dob: dobText,
        nationality: pax?.nationality || "—",
        province: pax?.province || "—",
        isRetired: isRetiredBool ? "Sí" : "No",
        isRetiredBool,
        phone,
        email,
        family: pax?.family?.trim() || "—",
        boardingPoint: bpName,
        boardingPointId: bpId || "unassigned",
        assignedSeat,
        transportUnit,
        checkinStatus,
        roomType: roomTypeName,
        pension: pensionName,
        insured: insuredBool ? "Sí" : "No",
        insuredBool,
        emergencyContact,
        medicalNotes: (pax?.dietaryOrMedicalNotes || "").trim() || "—",
        reservationStatus: res.status || "Pendiente",
        paymentStatus: res.paymentStatus || "Pendiente",
        totalPrice: isPrimary ? formatCurrencyAr(finalPrice, currency) : "— (Grupo)",
        paidAmount: isPrimary ? formatCurrencyAr(paidAmountRes, currency) : "— (Grupo)",
        balance: isPrimary ? formatCurrencyAr(balanceRes, currency) : "— (Grupo)",
        seller: sellerName,
        totalPriceNum,
        paidAmountNum,
        balanceNum,
        reservationBalanceNum: balanceRes,
      });
    });
  }

  // Apply passenger-level filters
  const q = (options.searchQuery || "").trim().toLowerCase();
  const filteredRows = rawRows.filter((row) => {
    if (options.showInsuredOnly && !row.insuredBool) return false;
    if (options.showRetiredOnly && !row.isRetiredBool) return false;
    if (options.showMedicalOnly && row.medicalNotes === "—") return false;
    if (options.paymentFilter === "paid" && row.paymentStatus !== "Pagado") return false;
    if (options.paymentFilter === "pending" && row.paymentStatus === "Pagado") return false;
    if (
      options.reservationStatusFilter &&
      options.reservationStatusFilter !== "all" &&
      row.reservationStatus !== options.reservationStatusFilter
    ) {
      return false;
    }
    if (
      options.boardingPointFilter &&
      options.boardingPointFilter !== "all" &&
      row.boardingPointId !== options.boardingPointFilter
    ) {
      return false;
    }
    if (
      options.unitFilter &&
      options.unitFilter !== "all" &&
      row.transportUnit !== options.unitFilter
    ) {
      return false;
    }
    if (q) {
      const haystack = [
        row.fullName,
        row.dni,
        row.ticketId,
        row.phone,
        row.email,
        row.boardingPoint,
        row.assignedSeat,
        row.transportUnit,
        row.roomType,
        row.pension,
        row.seller,
        row.family,
        row.province,
        row.nationality,
        row.medicalNotes,
      ]
        .join(" ")
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });

  // Sort rows
  const sortMode: ExportSortMode = options.sortMode || "boarding_asc";
  const customOrderMap = new Map(
    (options.customBoardingOrderIds || []).map((id, idx) => [id, idx])
  );

  const sortedRows = [...filteredRows].sort((a, b) => {
    if (sortMode === "boarding_asc") {
      const cmp = a.boardingPoint.localeCompare(b.boardingPoint, "es", { sensitivity: "base" });
      if (cmp !== 0) return cmp;
      return naturalSeatCompare(a.assignedSeat, b.assignedSeat);
    }
    if (sortMode === "boarding_desc") {
      const cmp = b.boardingPoint.localeCompare(a.boardingPoint, "es", { sensitivity: "base" });
      if (cmp !== 0) return cmp;
      return naturalSeatCompare(a.assignedSeat, b.assignedSeat);
    }
    if (sortMode === "boarding_custom") {
      const idxA = customOrderMap.has(a.boardingPointId)
        ? (customOrderMap.get(a.boardingPointId) as number)
        : Number.MAX_SAFE_INTEGER;
      const idxB = customOrderMap.has(b.boardingPointId)
        ? (customOrderMap.get(b.boardingPointId) as number)
        : Number.MAX_SAFE_INTEGER;
      if (idxA !== idxB) return idxA - idxB;
      const cmp = a.boardingPoint.localeCompare(b.boardingPoint, "es", { sensitivity: "base" });
      if (cmp !== 0) return cmp;
      return naturalSeatCompare(a.assignedSeat, b.assignedSeat);
    }
    if (sortMode === "seat_asc") {
      const unitCmp = a.transportUnit.localeCompare(b.transportUnit, "es", { numeric: true });
      if (unitCmp !== 0) return unitCmp;
      return naturalSeatCompare(a.assignedSeat, b.assignedSeat);
    }
    if (sortMode === "name_asc") {
      return a.fullName.localeCompare(b.fullName, "es", { sensitivity: "base" });
    }
    if (sortMode === "room_asc") {
      const rCmp = a.roomType.localeCompare(b.roomType, "es", { sensitivity: "base" });
      if (rCmp !== 0) return rCmp;
      const fCmp = a.family.localeCompare(b.family, "es", { sensitivity: "base" });
      if (fCmp !== 0) return fCmp;
      return a.fullName.localeCompare(b.fullName, "es", { sensitivity: "base" });
    }
    if (sortMode === "balance_desc") {
      if (b.reservationBalanceNum !== a.reservationBalanceNum) {
        return b.reservationBalanceNum - a.reservationBalanceNum;
      }
      return a.fullName.localeCompare(b.fullName, "es", { sensitivity: "base" });
    }
    return 0;
  });

  // Group rows
  const groupBy: ExportGroupBy = options.groupBy || "none";
  const groups: ExportGroupSection[] = [];

  if (groupBy === "none") {
    groups.push(createGroupSection("all", "Todos los pasajeros", sortedRows));
  } else {
    const groupMap = new Map<string, { label: string; rows: ExportPassengerRow[] }>();
    for (const row of sortedRows) {
      let key = "";
      let label = "";
      if (groupBy === "boardingPoint") {
        key = row.boardingPointId;
        label = row.boardingPoint;
      } else if (groupBy === "transportUnit") {
        key = row.transportUnit;
        label = row.transportUnit === "—" ? "Sin unidad asignada" : `Unidad ${row.transportUnit}`;
      } else if (groupBy === "roomType") {
        key = row.roomType;
        label = row.roomType === "—" ? "Sin habitación asignada" : row.roomType;
      } else if (groupBy === "paymentStatus") {
        key = row.paymentStatus;
        label = `Estado de pago: ${row.paymentStatus}`;
      }
      if (!groupMap.has(key)) {
        groupMap.set(key, { label, rows: [] });
      }
      groupMap.get(key)!.rows.push(row);
    }
    for (const [key, entry] of groupMap.entries()) {
      groups.push(createGroupSection(key, entry.label, entry.rows));
    }
  }

  // Compute summary KPIs
  const seenReservationIds = new Set<string>();
  const pendingBalanceResIds = new Set<string>();
  const bpCountsMap = new Map<string, { id: string; name: string; count: number }>();
  const unitCountsMap = new Map<string, number>();
  const roomCountsMap = new Map<string, number>();

  let insuredCount = 0;
  let retiredCount = 0;
  let minorsCount = 0;
  let medicalAlertsCount = 0;
  let assignedSeatsCount = 0;
  let totalExpected = 0;
  let totalPaid = 0;
  let totalPending = 0;

  for (const row of sortedRows) {
    seenReservationIds.add(row.reservationId);
    if (row.insuredBool) insuredCount++;
    if (row.isRetiredBool) retiredCount++;
    if (row.ageNumber !== null && row.ageNumber < 18) minorsCount++;
    if (row.medicalNotes !== "—") medicalAlertsCount++;
    if (row.assignedSeat && row.assignedSeat !== "A asignar" && row.assignedSeat !== "—") {
      assignedSeatsCount++;
    }
    if (row.reservationBalanceNum > 0) {
      pendingBalanceResIds.add(row.reservationId);
    }

    totalExpected += row.totalPriceNum;
    totalPaid += row.paidAmountNum;
    totalPending += row.balanceNum;

    const existingBp = bpCountsMap.get(row.boardingPointId);
    if (existingBp) {
      existingBp.count++;
    } else {
      bpCountsMap.set(row.boardingPointId, {
        id: row.boardingPointId,
        name: row.boardingPoint,
        count: 1,
      });
    }

    unitCountsMap.set(row.transportUnit, (unitCountsMap.get(row.transportUnit) || 0) + 1);
    roomCountsMap.set(row.roomType, (roomCountsMap.get(row.roomType) || 0) + 1);
  }

  return {
    trip: tour,
    tripDateText: formatDateAr(tour.date),
    rows: sortedRows,
    groups,
    summary: {
      totalPassengers: sortedRows.length,
      totalReservations: seenReservationIds.size,
      insuredCount,
      retiredCount,
      minorsCount,
      medicalAlertsCount,
      assignedSeatsCount,
      pendingBalanceReservations: pendingBalanceResIds.size,
      currency,
      totalExpected,
      totalPaid,
      totalPending,
      boardingPointCounts: Array.from(bpCountsMap.values()),
      unitCounts: Array.from(unitCountsMap.entries()).map(([label, count]) => ({ label, count })),
      roomCounts: Array.from(roomCountsMap.entries()).map(([name, count]) => ({ name, count })),
    },
  };
}

function createGroupSection(
  groupKey: string,
  groupLabel: string,
  rows: ExportPassengerRow[]
): ExportGroupSection {
  let insuredCount = 0;
  let retiredCount = 0;
  let totalPriceSum = 0;
  let paidAmountSum = 0;
  let balanceSum = 0;

  for (const row of rows) {
    if (row.insuredBool) insuredCount++;
    if (row.isRetiredBool) retiredCount++;
    totalPriceSum += row.totalPriceNum;
    paidAmountSum += row.paidAmountNum;
    balanceSum += row.balanceNum;
  }

  return {
    groupKey,
    groupLabel,
    rows,
    passengerCount: rows.length,
    insuredCount,
    retiredCount,
    totalPriceSum,
    paidAmountSum,
    balanceSum,
  };
}

export function getRowCellValue(row: ExportPassengerRow, col: ExportColumnKey): string {
  return String(row[col] ?? "—");
}

export function formatRowsAsTsv(
  rows: ExportPassengerRow[],
  columns: ExportColumnKey[]
): string {
  const header = columns.map((c) => EXPORT_COLUMN_MAP[c]?.label || c).join("\t");
  const body = rows
    .map((row) =>
      columns
        .map((c) => getRowCellValue(row, c).replace(/[\t\r\n]+/g, " "))
        .join("\t")
    )
    .join("\n");
  return `${header}\n${body}`;
}

export function escapeCsvCell(value: string): string {
  const str = String(value ?? "");
  if (/[",\r\n;]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function formatRowsAsCsv(
  rows: ExportPassengerRow[],
  columns: ExportColumnKey[],
  includeTripColumn?: { tripName: string; tripDate: string }
): string {
  const headers = includeTripColumn
    ? ["Viaje", "Fecha", ...columns.map((c) => EXPORT_COLUMN_MAP[c]?.label || c)]
    : columns.map((c) => EXPORT_COLUMN_MAP[c]?.label || c);

  const lines = [headers.map(escapeCsvCell).join(",")];
  for (const row of rows) {
    const cells = includeTripColumn
      ? [
          includeTripColumn.tripName,
          includeTripColumn.tripDate,
          ...columns.map((c) => getRowCellValue(row, c)),
        ]
      : columns.map((c) => getRowCellValue(row, c));
    lines.push(cells.map(escapeCsvCell).join(","));
  }
  return "\uFEFF" + lines.join("\r\n");
}

export function formatTripForWhatsApp(
  dataset: TripExportDataset,
  columns: ExportColumnKey[]
): string {
  const { trip, tripDateText, summary, groups } = dataset;
  const lines: string[] = [];

  lines.push(`*${trip.destination.toUpperCase()}* · ${tripDateText}`);
  const metaParts = [
    `Total: ${summary.totalPassengers} pax`,
    summary.insuredCount > 0 ? `Seguro: ${summary.insuredCount}` : null,
    summary.retiredCount > 0 ? `Jubilados: ${summary.retiredCount}` : null,
    trip.departureTime ? `Salida: ${trip.departureTime}` : null,
  ].filter(Boolean);
  lines.push(metaParts.join(" | "));
  lines.push("");

  const showPhone = columns.includes("phone");
  const showSeat = columns.includes("assignedSeat");
  const showDni = columns.includes("dni");
  const showRoom = columns.includes("roomType");
  const showBalance = columns.includes("balance");

  let counter = 1;
  for (const group of groups) {
    if (groups.length > 1 || group.groupKey !== "all") {
      lines.push(`*${group.groupLabel}* (${group.passengerCount} pax)`);
    }
    for (const row of group.rows) {
      const parts: string[] = [`${counter}. ${row.fullName}`];
      if (showSeat && row.assignedSeat !== "A asignar") {
        const seatStr =
          row.transportUnit !== "—" ? `${row.assignedSeat} (${row.transportUnit})` : row.assignedSeat;
        parts.push(`But. ${seatStr}`);
      }
      if (showDni && row.dni !== "—") parts.push(`DNI ${row.dni}`);
      if (showPhone && row.phone !== "—") parts.push(`Tel. ${row.phone}`);
      if (showRoom && row.roomType !== "—") parts.push(row.roomType);
      if (row.isRetiredBool) parts.push("[Jub]");
      if (row.insuredBool) parts.push("[Seg]");
      if (showBalance && row.balanceNum > 0) parts.push(`Saldo: ${row.balance}`);
      lines.push(parts.join(" · "));
      counter++;
    }
    lines.push("");
  }

  return lines.join("\n").trim();
}

export function sanitizeExcelSheetName(raw: string, usedNames: Set<string>): string {
  const cleaned = (raw || "Viaje")
    .replace(/[\[\]:*?/\\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const base = (cleaned || "Viaje").slice(0, 31);
  if (!usedNames.has(base)) {
    usedNames.add(base);
    return base;
  }
  for (let i = 2; i < 100; i++) {
    const suffix = ` (${i})`;
    const candidate = `${base.slice(0, 31 - suffix.length)}${suffix}`;
    if (!usedNames.has(candidate)) {
      usedNames.add(candidate);
      return candidate;
    }
  }
  const fallback = `Hoja_${Date.now().toString().slice(-5)}`;
  usedNames.add(fallback);
  return fallback;
}

export function safeFileSlug(text: string): string {
  return (text || "exportacion")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 42);
}
