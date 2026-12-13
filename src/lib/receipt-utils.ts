import type { BoardingPoint, GeneralSettings, Passenger, Reservation, Seller, Tour } from "./types";
import { generateDisplayID } from "./utils";
import { computeReservationFinancialSummary, formatMoney, parseFirestoreDate } from "./reservation-utils";

export type FieldType =
  | "receiptNumber"
  | "date"
  | "day"
  | "month"
  | "year"
  | "passengerName"
  | "passengerDni"
  | "passengerPhone"
  | "paidAmountText"
  | "balanceAmountText"
  | "paymentStatus"
  | "concept"
  | "destination"
  | "paxCount"
  | "tourDate"
  | "totalAmountText"
  | "boardingPoint"
  | "assignedSeats"
  | "sellerName"
  | "passengersList"
  | "cancellationPolicy"
  | "customText"
  | "customDate"
  | "editableText";

export type FieldTextAlign = "left" | "center" | "right";

export type TemplateField = {
  id: string;
  type: FieldType;
  label: string;
  x: number;
  y: number;
  font: string;
  size: number | "";
  color: string;
  isBold: boolean;
  isItalic: boolean;
  isUnderline?: boolean;
  align?: FieldTextAlign;
  letterSpacing?: number;
  opacity?: number;
  backgroundColor?: string;
  locked?: boolean;
  page: number;
  customText?: string;
  customDate?: string;
  width?: number;
  height?: number;
};

export type ReceiptTemplate = {
  id?: string;
  name?: string;
  page1Image: string | null;
  page1ImageDimensions: { width: number; height: number } | null;
  page2Image: string | null;
  page2ImageDimensions: { width: number; height: number } | null;
  fields: TemplateField[];
  zoom?: number;
  defaultPageDimensions?: { width: number; height: number };
};

export type ReceiptTemplates = {
  template1: ReceiptTemplate;
  template2: ReceiptTemplate;
};

export type FieldCatalogItem = {
  type: FieldType;
  label: string;
  category: "recibo" | "pasajero" | "viaje" | "pago" | "personalizado";
  sampleValue: string;
  multiline?: boolean;
};

export const DEFAULT_CANVAS_DIMENSIONS = { width: 794, height: 1123 };
export const COMPACT_RECEIPT_DIMENSIONS = { width: 794, height: 560 };

export const RECEIPT_FONTS = [
  { value: '"Plus Jakarta Sans", Arial, sans-serif', label: "Plus Jakarta Sans" },
  { value: "Arial, sans-serif", label: "Arial" },
  { value: "Verdana, sans-serif", label: "Verdana" },
  { value: '"Times New Roman", serif', label: "Times New Roman" },
  { value: "Georgia, serif", label: "Georgia" },
  { value: '"Courier New", monospace', label: "Courier New" },
];

export const FIELD_CATALOG_TEMPLATE1: FieldCatalogItem[] = [
  { type: "receiptNumber", label: "N° Recibo", category: "recibo", sampleValue: "Re-26-ba-014" },
  { type: "date", label: "Fecha Completa", category: "recibo", sampleValue: "12/06/2026" },
  { type: "day", label: "Día", category: "recibo", sampleValue: "12" },
  { type: "month", label: "Mes (número)", category: "recibo", sampleValue: "6" },
  { type: "year", label: "Año", category: "recibo", sampleValue: "2026" },
  { type: "sellerName", label: "Vendedor/a", category: "recibo", sampleValue: "Camila Duarte" },
  { type: "passengerName", label: "Nombre Pasajero", category: "pasajero", sampleValue: "Lucía Fernández" },
  { type: "passengerDni", label: "DNI Pasajero", category: "pasajero", sampleValue: "34567890" },
  { type: "passengerPhone", label: "Tel. Pasajero", category: "pasajero", sampleValue: "11-5555-1234" },
  { type: "passengersList", label: "Lista de Pasajeros", category: "pasajero", sampleValue: "Lucía Fernández (34567890), Diego Fernández (32987654)", multiline: true },
  { type: "destination", label: "Destino", category: "viaje", sampleValue: "San Carlos de Bariloche" },
  { type: "tourDate", label: "Fecha Viaje", category: "viaje", sampleValue: "18/07/2026" },
  { type: "paxCount", label: "Cant. Pasajeros", category: "viaje", sampleValue: "3" },
  { type: "boardingPoint", label: "Punto de Embarque", category: "viaje", sampleValue: "Terminal Retiro" },
  { type: "assignedSeats", label: "Butacas / Lugares", category: "viaje", sampleValue: "#1, #2, #3" },
  { type: "concept", label: "Concepto", category: "viaje", sampleValue: "Viaje a San Carlos de Bariloche para 3 pasajero(s).", multiline: true },
  { type: "paidAmountText", label: "Monto Pagado", category: "pago", sampleValue: "$ 200.000" },
  { type: "balanceAmountText", label: "Saldo Pendiente", category: "pago", sampleValue: "$ 295.000" },
  { type: "totalAmountText", label: "Monto Total", category: "pago", sampleValue: "$ 495.000" },
  { type: "paymentStatus", label: "Estado de Pago", category: "pago", sampleValue: "Parcial" },
  { type: "cancellationPolicy", label: "Política Cancelación", category: "personalizado", sampleValue: "Cancelaciones con 15 días de anticipación sin cargo.", multiline: true },
  { type: "customText", label: "Texto Fijo", category: "personalizado", sampleValue: "YO TE LLEVO TURISMO" },
  { type: "customDate", label: "Fecha Fija", category: "personalizado", sampleValue: "18/07/2026" },
  { type: "editableText", label: "Texto Editable (por recibo)", category: "personalizado", sampleValue: "Observaciones del recibo...", multiline: true },
];

export const FIELD_CATALOG_TEMPLATE2: FieldCatalogItem[] = [
  { type: "editableText", label: "Texto Editable (por recibo)", category: "personalizado", sampleValue: "Texto libre editable...", multiline: true },
  { type: "customText", label: "Texto Fijo", category: "personalizado", sampleValue: "RECIBO DE PAGO" },
  { type: "customDate", label: "Fecha Fija", category: "personalizado", sampleValue: "12/06/2026" },
  { type: "date", label: "Fecha Completa", category: "recibo", sampleValue: "12/06/2026" },
  { type: "day", label: "Día", category: "recibo", sampleValue: "12" },
  { type: "month", label: "Mes (número)", category: "recibo", sampleValue: "6" },
  { type: "year", label: "Año", category: "recibo", sampleValue: "2026" },
];

export const EMPTY_RECEIPT_TEMPLATE: ReceiptTemplate = {
  page1Image: null,
  page1ImageDimensions: null,
  page2Image: null,
  page2ImageDimensions: null,
  fields: [],
  zoom: 0.75,
  defaultPageDimensions: { ...COMPACT_RECEIPT_DIMENSIONS },
};

export function snapValue(value: number, gridSize: number, enabled: boolean): number {
  if (!enabled || gridSize <= 1) return Math.round(value);
  return Math.round(value / gridSize) * gridSize;
}

export function clampFieldPosition(
  x: number,
  y: number,
  pageWidth: number,
  pageHeight: number
): { x: number; y: number } {
  return {
    x: Math.max(0, Math.min(Math.max(0, pageWidth - 20), Math.round(x))),
    y: Math.max(0, Math.min(Math.max(0, pageHeight - 16), Math.round(y))),
  };
}

export function getPageDimensions(
  template: ReceiptTemplate,
  pageIndex: number
): { width: number; height: number } {
  if (pageIndex === 0 && template.page1ImageDimensions) {
    return template.page1ImageDimensions;
  }
  if (pageIndex === 1 && template.page2ImageDimensions) {
    return template.page2ImageDimensions;
  }
  return template.defaultPageDimensions || COMPACT_RECEIPT_DIMENSIONS;
}

export function isFieldResizable(type: FieldType): boolean {
  return (
    type === "editableText" ||
    type === "concept" ||
    type === "cancellationPolicy" ||
    type === "passengersList" ||
    type === "customText"
  );
}

export function createTemplateField(
  type: FieldType,
  existingFields: TemplateField[],
  activeTab: "template1" | "template2",
  page = 0
): TemplateField {
  const catalog = activeTab === "template1" ? FIELD_CATALOG_TEMPLATE1 : FIELD_CATALOG_TEMPLATE2;
  const meta = catalog.find((f) => f.type === type);
  const baseLabel = meta?.label || "Nuevo Campo";
  const countSameType = existingFields.filter((f) => f.type === type).length;

  const offset = (existingFields.filter((f) => f.page === page).length % 8) * 18;
  const resizable = isFieldResizable(type);

  return {
    id: `field-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    label: type === "editableText" ? `Texto Editable ${countSameType + 1}` : baseLabel,
    x: 40 + offset,
    y: 40 + offset,
    font: '"Plus Jakarta Sans", Arial, sans-serif',
    size: type === "cancellationPolicy" ? 12 : 16,
    color: "#111827",
    isBold: type === "receiptNumber" || type === "paidAmountText" || type === "passengerName",
    isItalic: false,
    isUnderline: false,
    align: "left",
    letterSpacing: 0,
    opacity: 1,
    locked: false,
    page,
    customText: type === "customText" ? "Texto personalizado" : undefined,
    customDate: type === "customDate" ? new Date().toISOString() : undefined,
    width: resizable ? (type === "cancellationPolicy" ? 560 : 280) : undefined,
    height: resizable ? (type === "cancellationPolicy" ? 72 : 44) : undefined,
  };
}

export function duplicateTemplateField(field: TemplateField): TemplateField {
  return {
    ...field,
    id: `field-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    label: `${field.label} (copia)`,
    x: field.x + 16,
    y: field.y + 16,
    locked: false,
  };
}

export type StarterPresetId = "classic-reservation" | "compact-voucher" | "manual-receipt";

export function buildStarterTemplatePreset(presetId: StarterPresetId): ReceiptTemplate {
  const baseFont = '"Plus Jakarta Sans", Arial, sans-serif';
  const monoFont = '"Courier New", monospace';

  if (presetId === "manual-receipt") {
    return {
      ...EMPTY_RECEIPT_TEMPLATE,
      defaultPageDimensions: { width: 794, height: 540 },
      fields: [
        { id: "m-title", type: "customText", label: "Título", customText: "RECIBO DE PAGO", x: 40, y: 36, font: baseFont, size: 24, color: "#be185d", isBold: true, isItalic: false, align: "left", page: 0, width: 320, height: 36 },
        { id: "m-brand", type: "customText", label: "Agencia", customText: "YO TE LLEVO · Agencia de Viajes y Turismo", x: 40, y: 70, font: baseFont, size: 13, color: "#4b5563", isBold: false, isItalic: false, align: "left", page: 0, width: 360, height: 24 },
        { id: "m-date-lbl", type: "customText", label: "Etiqueta Fecha", customText: "Fecha de emisión:", x: 540, y: 40, font: baseFont, size: 12, color: "#6b7280", isBold: false, isItalic: false, align: "left", page: 0 },
        { id: "m-date", type: "date", label: "Fecha Completa", x: 650, y: 38, font: monoFont, size: 14, color: "#111827", isBold: true, isItalic: false, align: "left", page: 0 },
        { id: "m-recibi-lbl", type: "customText", label: "Recibí de", customText: "Recibimos de:", x: 40, y: 132, font: baseFont, size: 13, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "m-recibi", type: "editableText", label: "Nombre y DNI", x: 150, y: 126, font: baseFont, size: 16, color: "#111827", isBold: true, isItalic: false, page: 0, width: 590, height: 36 },
        { id: "m-monto-lbl", type: "customText", label: "La suma de", customText: "La suma de:", x: 40, y: 186, font: baseFont, size: 13, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "m-monto", type: "editableText", label: "Monto recibido", x: 150, y: 180, font: monoFont, size: 18, color: "#047857", isBold: true, isItalic: false, page: 0, width: 590, height: 38 },
        { id: "m-concepto-lbl", type: "customText", label: "En concepto de", customText: "En concepto de:", x: 40, y: 244, font: baseFont, size: 13, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "m-concepto", type: "editableText", label: "Detalle / Concepto", x: 40, y: 270, font: baseFont, size: 15, color: "#111827", isBold: false, isItalic: false, page: 0, width: 700, height: 110 },
        { id: "m-firma", type: "customText", label: "Firma", customText: "Firma y aclaración responsable: ________________________", x: 40, y: 452, font: baseFont, size: 12, color: "#4b5563", isBold: false, isItalic: false, page: 0, width: 460, height: 26 },
      ],
    };
  }

  if (presetId === "compact-voucher") {
    return {
      ...EMPTY_RECEIPT_TEMPLATE,
      defaultPageDimensions: { width: 794, height: 560 },
      fields: [
        { id: "c-brand", type: "customText", label: "Marca", customText: "YO TE LLEVO · COMPROBANTE DE RESERVA", x: 36, y: 32, font: baseFont, size: 19, color: "#be185d", isBold: true, isItalic: false, page: 0, width: 480, height: 32 },
        { id: "c-num", type: "receiptNumber", label: "N° Recibo", x: 600, y: 34, font: monoFont, size: 15, color: "#111827", isBold: true, isItalic: false, page: 0 },
        { id: "c-date", type: "date", label: "Fecha Completa", x: 600, y: 58, font: baseFont, size: 12, color: "#6b7280", isBold: false, isItalic: false, page: 0 },
        { id: "c-pax-lbl", type: "customText", label: "Titular", customText: "Pasajero titular", x: 36, y: 108, font: baseFont, size: 11, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "c-pax", type: "passengerName", label: "Nombre Pasajero", x: 36, y: 126, font: baseFont, size: 17, color: "#111827", isBold: true, isItalic: false, page: 0 },
        { id: "c-dni", type: "passengerDni", label: "DNI Pasajero", x: 36, y: 152, font: monoFont, size: 13, color: "#4b5563", isBold: false, isItalic: false, page: 0 },
        { id: "c-dest-lbl", type: "customText", label: "Viaje", customText: "Destino y salida", x: 380, y: 108, font: baseFont, size: 11, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "c-dest", type: "destination", label: "Destino", x: 380, y: 126, font: baseFont, size: 17, color: "#111827", isBold: true, isItalic: false, page: 0 },
        { id: "c-tourdate", type: "tourDate", label: "Fecha Viaje", x: 380, y: 152, font: baseFont, size: 13, color: "#4b5563", isBold: false, isItalic: false, page: 0 },
        { id: "c-bp-lbl", type: "customText", label: "Embarque", customText: "Embarque:", x: 36, y: 204, font: baseFont, size: 12, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "c-bp", type: "boardingPoint", label: "Punto de Embarque", x: 120, y: 204, font: baseFont, size: 13, color: "#111827", isBold: false, isItalic: false, page: 0 },
        { id: "c-seats-lbl", type: "customText", label: "Butacas", customText: "Lugares:", x: 380, y: 204, font: baseFont, size: 12, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "c-seats", type: "assignedSeats", label: "Butacas / Lugares", x: 450, y: 204, font: monoFont, size: 13, color: "#be185d", isBold: true, isItalic: false, page: 0 },
        { id: "c-paid-lbl", type: "customText", label: "Pagado", customText: "Monto abonado", x: 36, y: 266, font: baseFont, size: 11, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "c-paid", type: "paidAmountText", label: "Monto Pagado", x: 36, y: 284, font: monoFont, size: 22, color: "#047857", isBold: true, isItalic: false, page: 0 },
        { id: "c-bal-lbl", type: "customText", label: "Saldo", customText: "Saldo pendiente", x: 280, y: 266, font: baseFont, size: 11, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "c-bal", type: "balanceAmountText", label: "Saldo Pendiente", x: 280, y: 284, font: monoFont, size: 22, color: "#b45309", isBold: true, isItalic: false, page: 0 },
        { id: "c-tot-lbl", type: "customText", label: "Total", customText: "Valor total", x: 520, y: 266, font: baseFont, size: 11, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
        { id: "c-tot", type: "totalAmountText", label: "Monto Total", x: 520, y: 284, font: monoFont, size: 22, color: "#111827", isBold: true, isItalic: false, page: 0 },
        { id: "c-notes", type: "editableText", label: "Observaciones", x: 36, y: 350, font: baseFont, size: 13, color: "#374151", isBold: false, isItalic: false, page: 0, width: 716, height: 74 },
        { id: "c-policy", type: "cancellationPolicy", label: "Política Cancelación", x: 36, y: 446, font: baseFont, size: 11, color: "#6b7280", isBold: false, isItalic: true, page: 0, width: 716, height: 70 },
      ],
    };
  }

  return {
    ...EMPTY_RECEIPT_TEMPLATE,
    defaultPageDimensions: { ...DEFAULT_CANVAS_DIMENSIONS },
    fields: [
      { id: "r-brand", type: "customText", label: "Encabezado", customText: "YO TE LLEVO · RECIBO OFICIAL DE RESERVA", x: 48, y: 48, font: baseFont, size: 22, color: "#be185d", isBold: true, isItalic: false, page: 0, width: 540, height: 34 },
      { id: "r-num", type: "receiptNumber", label: "N° Recibo", x: 610, y: 50, font: monoFont, size: 16, color: "#111827", isBold: true, isItalic: false, page: 0 },
      { id: "r-date", type: "date", label: "Fecha Completa", x: 610, y: 76, font: baseFont, size: 13, color: "#6b7280", isBold: false, isItalic: false, page: 0 },
      { id: "r-pax-lbl", type: "customText", label: "Titular", customText: "DATOS DEL PASAJERO TITULAR", x: 48, y: 140, font: baseFont, size: 11, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
      { id: "r-pax", type: "passengerName", label: "Nombre Pasajero", x: 48, y: 164, font: baseFont, size: 20, color: "#111827", isBold: true, isItalic: false, page: 0 },
      { id: "r-dni", type: "passengerDni", label: "DNI Pasajero", x: 48, y: 196, font: monoFont, size: 14, color: "#374151", isBold: false, isItalic: false, page: 0 },
      { id: "r-phone", type: "passengerPhone", label: "Tel. Pasajero", x: 240, y: 196, font: baseFont, size: 14, color: "#374151", isBold: false, isItalic: false, page: 0 },
      { id: "r-list-lbl", type: "customText", label: "Grupo", customText: "Pasajeros incluidos:", x: 48, y: 240, font: baseFont, size: 12, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
      { id: "r-list", type: "passengersList", label: "Lista de Pasajeros", x: 48, y: 262, font: baseFont, size: 13, color: "#1f2937", isBold: false, isItalic: false, page: 0, width: 696, height: 64 },
      { id: "r-trip-lbl", type: "customText", label: "Detalle Viaje", customText: "DETALLE DEL VIAJE", x: 48, y: 356, font: baseFont, size: 11, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
      { id: "r-dest", type: "destination", label: "Destino", x: 48, y: 380, font: baseFont, size: 18, color: "#111827", isBold: true, isItalic: false, page: 0 },
      { id: "r-tourdate", type: "tourDate", label: "Fecha Viaje", x: 440, y: 382, font: baseFont, size: 15, color: "#374151", isBold: false, isItalic: false, page: 0 },
      { id: "r-concept", type: "concept", label: "Concepto", x: 48, y: 416, font: baseFont, size: 14, color: "#374151", isBold: false, isItalic: false, page: 0, width: 696, height: 48 },
      { id: "r-bp", type: "boardingPoint", label: "Punto de Embarque", x: 48, y: 478, font: baseFont, size: 14, color: "#111827", isBold: false, isItalic: false, page: 0 },
      { id: "r-seats", type: "assignedSeats", label: "Butacas / Lugares", x: 440, y: 478, font: monoFont, size: 14, color: "#be185d", isBold: true, isItalic: false, page: 0 },
      { id: "r-fin-lbl", type: "customText", label: "Resumen Pago", customText: "RESUMEN DE COBRANZA", x: 48, y: 552, font: baseFont, size: 11, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
      { id: "r-paid", type: "paidAmountText", label: "Monto Pagado", x: 48, y: 580, font: monoFont, size: 24, color: "#047857", isBold: true, isItalic: false, page: 0 },
      { id: "r-bal", type: "balanceAmountText", label: "Saldo Pendiente", x: 300, y: 580, font: monoFont, size: 24, color: "#b45309", isBold: true, isItalic: false, page: 0 },
      { id: "r-total", type: "totalAmountText", label: "Monto Total", x: 540, y: 580, font: monoFont, size: 24, color: "#111827", isBold: true, isItalic: false, page: 0 },
      { id: "r-notes", type: "editableText", label: "Notas adicionales", x: 48, y: 660, font: baseFont, size: 14, color: "#374151", isBold: false, isItalic: false, page: 0, width: 696, height: 110 },
      { id: "r-policy-lbl", type: "customText", label: "Política", customText: "Política de cancelación:", x: 48, y: 810, font: baseFont, size: 12, color: "#6b7280", isBold: true, isItalic: false, page: 0 },
      { id: "r-policy", type: "cancellationPolicy", label: "Política Cancelación", x: 48, y: 834, font: baseFont, size: 12, color: "#4b5563", isBold: false, isItalic: true, page: 0, width: 696, height: 120 },
      { id: "r-seller", type: "sellerName", label: "Vendedor/a", x: 48, y: 1020, font: baseFont, size: 12, color: "#6b7280", isBold: false, isItalic: false, page: 0 },
    ],
  };
}

export type ResolvedReceiptData = Record<
  Exclude<FieldType, "customText" | "customDate" | "editableText">,
  string
>;

export function buildResolvedReceiptData(params: {
  reservation: Reservation;
  tour: Tour;
  passengers: Passenger[];
  boardingPoints?: BoardingPoint[];
  sellers?: Seller[];
  generalSettings?: GeneralSettings | null;
  now?: Date;
}): ResolvedReceiptData {
  const {
    reservation,
    tour,
    passengers,
    boardingPoints = [],
    sellers = [],
    generalSettings = null,
    now = new Date(),
  } = params;

  const orderedPassengers = (reservation.passengerIds || [])
    .map((id) => passengers.find((p) => p.id === id))
    .filter((p): p is Passenger => Boolean(p));

  const mainPassenger = orderedPassengers[0];
  const financial = computeReservationFinancialSummary(reservation, orderedPassengers, tour);
  const currency = financial.currency;

  const bpId = mainPassenger?.boardingPointId || reservation.boardingPointId;
  const boardingName = boardingPoints.find((bp) => bp.id === bpId)?.name || "A confirmar";
  const sellerName = sellers.find((s) => s.id === reservation.sellerId)?.name || "Administración";

  const multiUnit = (tour.transportUnits?.length || 0) > 1;
  const assignedList = [
    ...(reservation.assignedSeats || []).map((s) =>
      multiUnit ? `U${s.unit}·#${s.seatId}` : `#${s.seatId}`
    ),
    ...(reservation.assignedCabins || []).map((c) =>
      multiUnit ? `U${c.unit}·Cab ${c.cabinId}` : `Cab ${c.cabinId}`
    ),
  ];

  const tourDate = parseFirestoreDate(tour.date);
  const globalCancellationPolicy =
    generalSettings?.cancellationPolicy || "Política de cancelación no definida.";

  return {
    receiptNumber: generateDisplayID("Re", reservation, tour, mainPassenger),
    date: now.toLocaleDateString("es-AR"),
    day: String(now.getDate()),
    month: String(now.getMonth() + 1),
    year: String(now.getFullYear()),
    passengerName: mainPassenger?.fullName || reservation.passenger || "N/A",
    passengerDni: mainPassenger?.dni || "N/A",
    passengerPhone: mainPassenger?.phone || "N/A",
    paidAmountText: formatMoney(financial.paidAmount, currency),
    balanceAmountText: formatMoney(financial.balance, currency),
    totalAmountText: formatMoney(financial.calculatedPrice, currency),
    paymentStatus: financial.paymentStatus,
    concept: `Viaje a ${tour.destination || ""} para ${reservation.paxCount} pasajero(s).`,
    destination: tour.destination || "N/A",
    paxCount: String(reservation.paxCount),
    tourDate: tourDate ? tourDate.toLocaleDateString("es-AR") : "N/A",
    boardingPoint: boardingName,
    assignedSeats: assignedList.length > 0 ? assignedList.join(", ") : "Sin asignar",
    sellerName,
    passengersList:
      orderedPassengers.length > 0
        ? orderedPassengers
            .map((p) => `${p.fullName}${p.dni ? ` (DNI ${p.dni})` : ""}`)
            .join(" · ")
        : reservation.passenger || "N/A",
    cancellationPolicy: tour.cancellationPolicy || globalCancellationPolicy,
  };
}

export function resolveFieldText(
  field: TemplateField,
  data: ResolvedReceiptData | null,
  editableTexts: Record<string, string>,
  mode: "preview-sample" | "preview-placeholder" | "live",
  now = new Date()
): string {
  if (field.type === "customText") {
    return field.customText || `[${field.label}]`;
  }
  if (field.type === "customDate") {
    const parsed = parseFirestoreDate(field.customDate);
    return parsed ? parsed.toLocaleDateString("es-AR") : `[${field.label}]`;
  }
  if (field.type === "editableText") {
    if (mode === "live") return editableTexts[field.id] || "";
    if (mode === "preview-sample") return `${field.label}: Texto de ejemplo editable`;
    return `[${field.label}]`;
  }
  if (mode === "preview-placeholder") {
    return `[${field.label}]`;
  }
  if (mode === "preview-sample") {
    const item = FIELD_CATALOG_TEMPLATE1.find((c) => c.type === field.type);
    return item?.sampleValue || `[${field.label}]`;
  }
  if (field.type === "date") return now.toLocaleDateString("es-AR");
  if (field.type === "day") return String(now.getDate());
  if (field.type === "month") return String(now.getMonth() + 1);
  if (field.type === "year") return String(now.getFullYear());
  if (data) {
    return data[field.type] ?? "";
  }
  return "";
}
