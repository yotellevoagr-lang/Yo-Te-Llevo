import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { downloadPrettyExcel, type ExportSheetConfig } from "./pretty-export";
import type { Tour, GeneralSettings, ArcaSettings } from "./types";
import {
  type ManifestPassengerRow,
  groupManifestByBoardingPoint,
  computeTripBoardingStats,
  formatDateAr,
} from "./ticket-checkin-utils";

export interface CnrtManifestExtraMeta {
  vehiclePlate?: string;
  drivers?: string;
  internalUnit?: string;
  notes?: string;
}

export function exportCnrtManifestPdf(params: {
  tour: Tour;
  rows: ManifestPassengerRow[];
  generalSettings?: GeneralSettings | null;
  arcaSettings?: ArcaSettings | null;
  extraMeta?: CnrtManifestExtraMeta;
}) {
  const { tour, rows, generalSettings, arcaSettings, extraMeta } = params;
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 12;

  const agencyName =
    arcaSettings?.nombreFantasia ||
    arcaSettings?.razonSocial ||
    "YO TE LLEVO TURISMO";
  const legajo = generalSettings?.contact?.legajoEvyt || "—";
  const cuit = arcaSettings?.cuit || "—";
  const emergencyPhone =
    generalSettings?.contact?.emergencyPhone ||
    generalSettings?.contact?.phone ||
    generalSettings?.mainWhatsappNumber ||
    "—";

  const unitWithCoordinator = tour.transportUnits?.find((u) => u.coordinator);
  const coordinatorName = tour.coordinator || unitWithCoordinator?.coordinator || "—";
  const coordinatorPhone =
    tour.coordinatorPhone || unitWithCoordinator?.coordinatorPhone || "—";

  const stats = computeTripBoardingStats(rows);
  const groups = groupManifestByBoardingPoint(rows);

  // Header Banner
  doc.setFillColor(15, 23, 42); // Slate 900
  doc.rect(0, 0, pageWidth, 24, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("PLANILLA OFICIAL DE PASAJEROS · MANIFIESTO CNRT", margin, 10.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.text(
    `${agencyName}  |  CUIT: ${cuit}  |  Legajo EVyT: ${legajo}  |  Tel. Emergencias: ${emergencyPhone}`,
    margin,
    17
  );

  const nowStr = new Date().toLocaleString("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
  doc.setFontSize(8);
  doc.text(`Emitido: ${nowStr}`, pageWidth - margin, 10.5, { align: "right" });
  doc.setFont("helvetica", "bold");
  doc.text(
    `Total Pasajeros: ${stats.total}  |  Embarcados: ${stats.boarded}  |  Menores (<18): ${stats.minors}`,
    pageWidth - margin,
    17,
    { align: "right" }
  );

  // Trip & Transport Metadata Box
  doc.setTextColor(15, 23, 42);
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(margin, 28, pageWidth - margin * 2, 22, 2, 2, "FD");

  const col1 = margin + 4;
  const col2 = margin + 88;
  const col3 = margin + 178;

  doc.setFontSize(8.5);
  const drawField = (x: number, y: number, label: string, value: string) => {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);
    doc.text(`${label}:`, x, y);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(value || "—", x + doc.getTextWidth(`${label}: `) + 1, y);
  };

  drawField(col1, 34.5, "Destino", tour.destination || "—");
  drawField(col1, 40.5, "Origen", tour.origin || "—");
  drawField(
    col1,
    46.5,
    "Fecha Salida",
    `${formatDateAr(tour.date)}${tour.presentationTime ? ` · Pres: ${tour.presentationTime}` : ""}${tour.departureTime ? ` · Sal: ${tour.departureTime}` : ""}`
  );

  drawField(col2, 34.5, "Empresa / Bus", tour.bus || "—");
  drawField(
    col2,
    40.5,
    "Dominio / Interno",
    [extraMeta?.vehiclePlate, extraMeta?.internalUnit].filter(Boolean).join(" · ") || "A completar"
  );
  drawField(col2, 46.5, "Choferes", extraMeta?.drivers || "A completar");

  drawField(col3, 34.5, "Coordinador/a", coordinatorName);
  drawField(col3, 40.5, "Tel. Coord.", coordinatorPhone);
  drawField(col3, 46.5, "Plataforma", tour.platform || "—");

  // Passenger Table
  const tableBody = rows.map((r) => [
    String(r.order),
    r.isMinor ? `${r.fullName} [MENOR]` : r.fullName,
    r.dni,
    r.nationality,
    r.age !== null ? `${r.dobText} (${r.age})` : r.dobText,
    r.boardingPointName,
    r.unitLabel !== "—" ? `${r.unitLabel} · ${r.seatLabel}` : r.seatLabel,
    r.phone,
    r.hasInsurance ? "Sí" : "No",
    r.paymentStatus === "Pagado" ? "OK" : r.paymentStatus,
    r.checkinStatus === "boarded"
      ? "SÍ"
      : r.checkinStatus === "absent"
      ? "AUS"
      : "[  ]",
  ]);

  autoTable(doc, {
    startY: 54,
    margin: { left: margin, right: margin, bottom: 26 },
    head: [
      [
        "Nº",
        "Apellido y Nombre",
        "DNI / Doc.",
        "Nac.",
        "F. Nac. (Edad)",
        "Punto de Embarque",
        "Unid. / But.",
        "Teléfono",
        "Seg.",
        "Pago",
        "Subió",
      ],
    ],
    body: tableBody,
    theme: "grid",
    headStyles: {
      fillColor: [30, 41, 59],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
      cellPadding: 2.2,
    },
    bodyStyles: {
      fontSize: 7.8,
      textColor: [15, 23, 42],
      cellPadding: 2,
      valign: "middle",
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252],
    },
    columnStyles: {
      0: { cellWidth: 9, halign: "center" },
      1: { cellWidth: 46, fontStyle: "bold" },
      2: { cellWidth: 23, halign: "center" },
      3: { cellWidth: 20 },
      4: { cellWidth: 26, halign: "center" },
      5: { cellWidth: 42 },
      6: { cellWidth: 24, halign: "center" },
      7: { cellWidth: 27 },
      8: { cellWidth: 11, halign: "center" },
      9: { cellWidth: 17, halign: "center" },
      10: { cellWidth: 14, halign: "center", fontStyle: "bold" },
    },
    didParseCell: (data) => {
      if (data.section === "body") {
        const row = rows[data.row.index];
        if (row?.isMinor && data.column.index === 1) {
          data.cell.styles.textColor = [180, 83, 9];
        }
        if (data.column.index === 10) {
          if (row?.checkinStatus === "boarded") {
            data.cell.styles.textColor = [22, 163, 74];
          } else if (row?.checkinStatus === "absent") {
            data.cell.styles.textColor = [220, 38, 38];
          }
        }
      }
    },
  });

  // Boarding Points Summary & Signatures
  let finalY = (doc as any).lastAutoTable?.finalY ? (doc as any).lastAutoTable.finalY + 6 : 160;
  if (finalY > pageHeight - 38) {
    doc.addPage();
    finalY = 20;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(15, 23, 42);
  doc.text("Resumen por Punto de Embarque:", margin, finalY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  const summaryParts = groups.map(
    (g) => `${g.boardingPointName}: ${g.total} pax (${g.boarded} subieron)`
  );
  const summaryText = doc.splitTextToSize(summaryParts.join("   ·   "), pageWidth - margin * 2);
  doc.text(summaryText, margin, finalY + 5);

  if (extraMeta?.notes?.trim()) {
    doc.setFont("helvetica", "italic");
    doc.setTextColor(71, 85, 105);
    doc.text(`Notas de viaje: ${extraMeta.notes.trim()}`, margin, finalY + 11);
  }

  // Signature lines
  const sigY = Math.min(pageHeight - 14, finalY + 24);
  doc.setDrawColor(148, 163, 184);
  doc.setTextColor(71, 85, 105);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);

  const sigWidth = 65;
  const sigPositions = [margin + 10, pageWidth / 2 - sigWidth / 2, pageWidth - margin - sigWidth - 10];
  const sigLabels = ["Firma Coordinador/a", "Firma Chofer / Transporte", "Control / Sello Agencia"];

  sigPositions.forEach((sx, idx) => {
    doc.line(sx, sigY, sx + sigWidth, sigY);
    doc.text(sigLabels[idx], sx + sigWidth / 2, sigY + 4, { align: "center" });
  });

  // Page numbering on every page
  const pageCount = doc.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Planilla CNRT · ${tour.destination} (${formatDateAr(tour.date)}) · Página ${i} de ${pageCount}`,
      pageWidth - margin,
      pageHeight - 5,
      { align: "right" }
    );
  }

  const safeDest = (tour.destination || "Viaje").replace(/[^a-zA-Z0-9_-]+/g, "_");
  const safeDate = formatDateAr(tour.date).replace(/\//g, "-");
  doc.save(`Planilla_CNRT_${safeDest}_${safeDate}.pdf`);
}

export function exportCnrtManifestExcel(params: {
  tour: Tour;
  rows: ManifestPassengerRow[];
  extraMeta?: CnrtManifestExtraMeta;
}) {
  const { tour, rows, extraMeta } = params;
  const groups = groupManifestByBoardingPoint(rows);
  const boardedCount = rows.filter((r) => r.checkinStatus === "boarded").length;
  const minorsCount = rows.filter((r) => r.isMinor).length;
  const pendingBalance = rows.reduce((acc, r) => acc + (Number(r.balance) || 0), 0);

  const subtitle = [
    tour.destination || "Viaje",
    `Salida: ${formatDateAr(tour.date)}`,
    tour.bus ? `Transporte: ${tour.bus}` : "",
    tour.coordinator ? `Coord.: ${tour.coordinator}` : "",
  ]
    .filter(Boolean)
    .join(" · ");

  const manifestRows = rows.map((r) => ({
    order: r.order,
    fullName: r.fullName,
    dni: r.dni,
    nationality: r.nationality,
    dobText: r.dobText,
    age: r.age ?? "",
    isMinor: r.isMinor ? "SÍ (Verificar)" : "No",
    boardingPointName: r.boardingPointName,
    unitLabel: r.unitLabel,
    seatLabel: r.seatLabel,
    phone: r.phone,
    hasInsurance: r.hasInsurance ? "Sí" : "No",
    pensionName: r.pensionName,
    roomTypeName: r.roomTypeName,
    reservationStatus: r.reservationStatus,
    paymentStatus: r.paymentStatus,
    balance: Number(r.balance) || 0,
    checkinStatus:
      r.checkinStatus === "boarded"
        ? "Subió"
        : r.checkinStatus === "absent"
        ? "Ausente"
        : "Pendiente",
    checkinTime: r.checkinRecord?.checkedInAt
      ? new Date(r.checkinRecord.checkedInAt).toLocaleTimeString("es-AR", {
          hour: "2-digit",
          minute: "2-digit",
        })
      : "—",
    checkedInBy: r.checkinRecord?.checkedInBy || "—",
  }));

  const manifestSheet: ExportSheetConfig = {
    name: "Manifiesto CNRT",
    title: `Manifiesto de Pasajeros CNRT — ${tour.destination || "Viaje"}`,
    subtitle,
    kpis: [
      { label: "Total Pasajeros", value: String(rows.length), tone: "info" },
      { label: "Subieron", value: String(boardedCount), tone: "success" },
      {
        label: "Menores (<18)",
        value: String(minorsCount),
        tone: minorsCount > 0 ? "warning" : "neutral",
      },
      {
        label: "Saldo Pendiente Total",
        value: `$ ${pendingBalance.toLocaleString("es-AR")}`,
        tone: pendingBalance > 0 ? "warning" : "success",
      },
    ],
    columns: [
      { key: "order", header: "Nº", align: "center", format: "integer", minWidth: 6 },
      { key: "fullName", header: "Apellido y Nombre", minWidth: 24, maxWidth: 34 },
      { key: "dni", header: "DNI", align: "center", minWidth: 13 },
      { key: "nationality", header: "Nacionalidad", align: "center", minWidth: 13 },
      { key: "dobText", header: "Fecha Nac.", align: "center", minWidth: 12 },
      { key: "age", header: "Edad", align: "center", format: "integer", minWidth: 8 },
      {
        key: "isMinor",
        header: "Menor",
        align: "center",
        minWidth: 14,
        tone: (v) => (String(v).startsWith("SÍ") ? "warning" : undefined),
      },
      { key: "boardingPointName", header: "Punto de Embarque", minWidth: 18 },
      { key: "unitLabel", header: "Unidad", align: "center", minWidth: 11 },
      { key: "seatLabel", header: "Butaca / Camarote", align: "center", minWidth: 14 },
      { key: "phone", header: "Teléfono", minWidth: 15 },
      {
        key: "hasInsurance",
        header: "Seguro Médico",
        align: "center",
        minWidth: 13,
        tone: (v) => (v === "Sí" ? "success" : "neutral"),
      },
      { key: "pensionName", header: "Pensión", minWidth: 14 },
      { key: "roomTypeName", header: "Habitación", minWidth: 14 },
      { key: "reservationStatus", header: "Estado Reserva", align: "center", minWidth: 14 },
      {
        key: "paymentStatus",
        header: "Estado Pago",
        align: "center",
        minWidth: 13,
        tone: (v) =>
          v === "Pagado" ? "success" : v === "Parcial" ? "warning" : "danger",
      },
      { key: "balance", header: "Saldo Pendiente", format: "currency_ars_int", minWidth: 16 },
      {
        key: "checkinStatus",
        header: "Estado Embarque",
        align: "center",
        minWidth: 14,
        tone: (v) =>
          v === "Subió" ? "success" : v === "Ausente" ? "danger" : "warning",
      },
      { key: "checkinTime", header: "Hora Check-in", align: "center", minWidth: 13 },
      { key: "checkedInBy", header: "Controlado por", minWidth: 16 },
    ],
    rows: manifestRows,
    totalsRow:
      rows.length > 0
        ? {
            order: "",
            fullName: `TOTAL (${rows.length} pasajeros)`,
            balance: pendingBalance,
          }
        : undefined,
  };

  const summaryRows = groups.map((g) => ({
    boardingPointName: g.boardingPointName,
    total: g.total,
    boarded: g.boarded,
    pending: g.pending,
    absent: g.absent,
    minors: g.rows.filter((r) => r.isMinor).length,
  }));

  const summarySheet: ExportSheetConfig = {
    name: "Por Embarque",
    title: `Resumen por Punto de Embarque — ${tour.destination || "Viaje"}`,
    subtitle,
    columns: [
      { key: "boardingPointName", header: "Punto de Embarque", minWidth: 26 },
      { key: "total", header: "Total Pasajeros", format: "integer", minWidth: 15 },
      { key: "boarded", header: "Subieron", format: "integer", minWidth: 12 },
      { key: "pending", header: "Faltan Subir", format: "integer", minWidth: 13 },
      { key: "absent", header: "Ausentes", format: "integer", minWidth: 12 },
      { key: "minors", header: "Menores (<18)", format: "integer", minWidth: 14 },
    ],
    rows: summaryRows,
    totalsRow:
      summaryRows.length > 0
        ? {
            boardingPointName: "TOTALES",
            total: summaryRows.reduce((s, r) => s + r.total, 0),
            boarded: summaryRows.reduce((s, r) => s + r.boarded, 0),
            pending: summaryRows.reduce((s, r) => s + r.pending, 0),
            absent: summaryRows.reduce((s, r) => s + r.absent, 0),
            minors: summaryRows.reduce((s, r) => s + r.minors, 0),
          }
        : undefined,
  };

  const metaSheet: ExportSheetConfig = {
    name: "Datos del Viaje",
    title: `Ficha Operativa del Viaje — ${tour.destination || "Viaje"}`,
    subtitle,
    columns: [
      { key: "field", header: "Campo", minWidth: 24 },
      { key: "value", header: "Detalle", minWidth: 40, wrap: true },
    ],
    rows: [
      { field: "Destino", value: tour.destination || "—" },
      { field: "Origen", value: tour.origin || "—" },
      { field: "Fecha de Salida", value: formatDateAr(tour.date) },
      { field: "Presentación", value: tour.presentationTime || "—" },
      { field: "Salida", value: tour.departureTime || "—" },
      { field: "Empresa / Transporte", value: tour.bus || "—" },
      { field: "Dominio / Patente", value: extraMeta?.vehiclePlate || "—" },
      { field: "Interno", value: extraMeta?.internalUnit || "—" },
      { field: "Choferes", value: extraMeta?.drivers || "—" },
      { field: "Coordinador/a", value: tour.coordinator || "—" },
      { field: "Tel. Coordinador/a", value: tour.coordinatorPhone || "—" },
      { field: "Notas", value: extraMeta?.notes || "—" },
    ],
  };

  const safeDest = (tour.destination || "Viaje").replace(/[^a-zA-Z0-9_-]+/g, "_");
  const safeDate = formatDateAr(tour.date).replace(/\//g, "-");
  downloadPrettyExcel(`Manifiesto_CNRT_${safeDest}_${safeDate}`, [
    manifestSheet,
    summarySheet,
    metaSheet,
  ]);
}
