import type {
  BoardingPoint,
  Passenger,
  Pension,
  Reservation,
  RoomType,
  Tour,
} from "./types";
import {
  buildManifestRows,
  formatDateAr,
  groupManifestByBoardingPoint,
  type ManifestPassengerRow,
} from "./ticket-checkin-utils";

export interface ProManifestInput {
  tour: Tour;
  reservations: Reservation[];
  passengers: Passenger[];
  boardingPoints: BoardingPoint[];
  pensions?: Pension[];
  roomTypes?: RoomType[];
  meta?: {
    vehiclePlate?: string;
    internalUnit?: string;
    drivers?: string;
    notes?: string;
  };
}

export interface EnrichedProManifestRow extends ManifestPassengerRow {
  emergencyContact: string;
  dietaryOrMedicalNotes: string;
  familyGroup: string;
}

export function buildEnrichedProManifestRows(input: ProManifestInput): EnrichedProManifestRow[] {
  const baseRows = buildManifestRows({
    tour: input.tour,
    reservations: input.reservations,
    passengers: input.passengers,
    boardingPoints: input.boardingPoints,
    pensions: input.pensions,
    roomTypes: input.roomTypes,
  });

  const passengerMap = new Map(input.passengers.map((p) => [p.id, p]));

  return baseRows.map((row) => {
    const pax = passengerMap.get(row.passengerId);
    const emergencyParts = [pax?.emergencyContactName, pax?.emergencyContactPhone].filter(Boolean);
    return {
      ...row,
      emergencyContact: emergencyParts.length > 0 ? emergencyParts.join(" · ") : "—",
      dietaryOrMedicalNotes: (pax?.dietaryOrMedicalNotes || "").trim(),
      familyGroup: (pax?.family || "").trim() || "—",
    };
  });
}

function safeFileSlug(text: string): string {
  return (text || "viaje")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);
}

/**
 * PLANILLA CHOFER (PDF A4 Portrait):
 * - Header con destino, fecha, horario, chofer/patente y total pasajeros
 * - Tabla resumen de paradas (Parada -> Cantidad que suben)
 * - Listado ordenado por parada con Butaca, Pasajero, DNI, Parada y casillas [ ] Ida / [ ] Vuelta
 */
export async function exportDriverManifestPdf(input: ProManifestInput): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const rows = buildEnrichedProManifestRows(input);
  const stopGroups = groupManifestByBoardingPoint(rows);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Header Banner
  doc.setFillColor(24, 24, 27);
  doc.rect(0, 0, pageWidth, 28, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("YO TE LLEVO · PLANILLA PARA CHOFER", 14, 11);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  const dateStr = formatDateAr(input.tour.date);
  doc.text(`Destino: ${input.tour.destination}   |   Fecha: ${dateStr}   |   Total: ${rows.length} pasajeros`, 14, 18);

  const opLineParts = [
    input.tour.presentationTime ? `Pres.: ${input.tour.presentationTime}` : null,
    input.tour.departureTime ? `Salida: ${input.tour.departureTime}` : null,
    input.meta?.drivers ? `Choferes: ${input.meta.drivers}` : null,
    input.meta?.vehiclePlate ? `Patente: ${input.meta.vehiclePlate}` : null,
    input.meta?.internalUnit ? `Unidad: ${input.meta.internalUnit}` : null,
  ].filter(Boolean);
  if (opLineParts.length > 0) {
    doc.setFontSize(8.5);
    doc.setTextColor(212, 212, 216);
    doc.text(opLineParts.join("   ·   "), 14, 24);
  }

  // Stop Summary Table
  doc.setTextColor(24, 24, 27);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("RESUMEN DE PARADAS DE SUBIDA", 14, 36);

  autoTable(doc, {
    startY: 39,
    head: [["#", "Punto de Embarque / Parada", "Pasajeros que suben", "Control"]],
    body: stopGroups.map((g, i) => [
      String(i + 1),
      g.boardingPointName,
      `${g.total} pax`,
      "[   ] Completo",
    ]),
    styles: { fontSize: 8.5, cellPadding: 2.2 },
    headStyles: { fillColor: [225, 29, 72], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 10, halign: "center" },
      2: { cellWidth: 38, halign: "center", fontStyle: "bold" },
      3: { cellWidth: 32, halign: "center" },
    },
    margin: { left: 14, right: 14 },
  });

  const nextY = ((doc as any).lastAutoTable?.finalY || 60) + 8;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("LISTADO DE PASAJEROS POR PARADA", 14, nextY);

  autoTable(doc, {
    startY: nextY + 3,
    head: [["#", "But.", "Un.", "Apellido y Nombre", "DNI", "Parada de Embarque", "Ida", "Vuelta"]],
    body: rows.map((r) => [
      String(r.order),
      r.seatLabel,
      r.unitLabel,
      r.fullName + (r.isMinor ? " (Menor)" : ""),
      r.dni,
      r.boardingPointName,
      "[   ]",
      "[   ]",
    ]),
    styles: { fontSize: 8.2, cellPadding: 2.1, valign: "middle" },
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    columnStyles: {
      0: { cellWidth: 9, halign: "center" },
      1: { cellWidth: 14, halign: "center", fontStyle: "bold" },
      2: { cellWidth: 11, halign: "center" },
      4: { cellWidth: 23 },
      6: { cellWidth: 13, halign: "center" },
      7: { cellWidth: 14, halign: "center" },
    },
    margin: { left: 14, right: 14 },
  });

  // Footer with page numbers
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text(
      `YO TE LLEVO · Planilla Chofer · ${input.tour.destination} (${dateStr}) · Página ${p} de ${totalPages}`,
      14,
      doc.internal.pageSize.getHeight() - 8
    );
  }

  doc.save(`Planilla_Chofer_${safeFileSlug(input.tour.destination)}_${dateStr.replace(/\//g, "-")}.pdf`);
}

/**
 * PLANILLA COORDINADOR (PDF A4 Landscape):
 * - Todas las columnas operativas: Butaca, Unidad, Pasajero, DNI, Edad, Parada, Teléfono,
 *   Emergencia, Habitación, Pensión, Seguro, Notas Médicas/Dieta, Ida, Vuelta
 * - Filas con notas médicas resaltadas + bloque de resumen operativo al pie
 */
export async function exportCoordinatorManifestPdf(input: ProManifestInput): Promise<void> {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const rows = buildEnrichedProManifestRows(input);
  const stopGroups = groupManifestByBoardingPoint(rows);
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const dateStr = formatDateAr(input.tour.date);

  // Header Banner
  doc.setFillColor(24, 24, 27);
  doc.rect(0, 0, pageWidth, 25, "F");
  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.text("YO TE LLEVO · PLANILLA OPERATIVA DE COORDINADOR", 12, 10);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(
    `Destino: ${input.tour.destination}   |   Salida: ${dateStr}   |   Pasajeros: ${rows.length}   |   Paradas: ${stopGroups.length}   |   Coordinador: ${input.tour.coordinator || "A confirmar"}`,
    12,
    17
  );
  if (input.meta?.notes || input.meta?.drivers || input.meta?.vehiclePlate) {
    doc.setFontSize(8);
    doc.setTextColor(212, 212, 216);
    const metaStr = [
      input.meta?.drivers ? `Choferes: ${input.meta.drivers}` : null,
      input.meta?.vehiclePlate ? `Patente: ${input.meta.vehiclePlate}` : null,
      input.meta?.notes ? `Obs.: ${input.meta.notes}` : null,
    ]
      .filter(Boolean)
      .join("   ·   ");
    doc.text(metaStr, 12, 22);
  }

  autoTable(doc, {
    startY: 30,
    head: [[
      "#",
      "But.",
      "Pasajero",
      "DNI",
      "Edad",
      "Parada",
      "Teléfono",
      "Emergencia",
      "Habitación",
      "Pensión",
      "Seg.",
      "Notas Médicas / Dieta",
      "Ida",
      "Vta",
    ]],
    body: rows.map((r) => [
      String(r.order),
      r.unitLabel !== "—" ? `${r.seatLabel} (${r.unitLabel})` : r.seatLabel,
      r.fullName,
      r.dni,
      r.age !== null ? `${r.age}${r.isMinor ? "*" : ""}` : "—",
      r.boardingPointName,
      r.phone,
      r.emergencyContact,
      r.roomTypeName,
      r.pensionName,
      r.hasInsurance ? "Sí" : "No",
      r.dietaryOrMedicalNotes || "—",
      "[ ]",
      "[ ]",
    ]),
    styles: { fontSize: 7.4, cellPadding: 1.8, valign: "middle" },
    headStyles: { fillColor: [225, 29, 72], textColor: 255, fontStyle: "bold" },
    alternateRowStyles: { fillColor: [248, 250, 252] },
    didParseCell: (hookData) => {
      if (hookData.section === "body") {
        const rowObj = rows[hookData.row.index];
        if (rowObj?.dietaryOrMedicalNotes) {
          hookData.cell.styles.fillColor = [254, 243, 199];
          hookData.cell.styles.textColor = [120, 53, 15];
        }
      }
    },
    columnStyles: {
      0: { cellWidth: 7, halign: "center" },
      1: { cellWidth: 16, halign: "center", fontStyle: "bold" },
      3: { cellWidth: 19 },
      4: { cellWidth: 11, halign: "center" },
      10: { cellWidth: 10, halign: "center" },
      12: { cellWidth: 9, halign: "center" },
      13: { cellWidth: 9, halign: "center" },
    },
    margin: { left: 10, right: 10 },
  });

  // Operational Summary Footer (Rooms, Pensions, Medical Alerts, Minors)
  const roomCounts = new Map<string, number>();
  const pensionCounts = new Map<string, number>();
  const medicalAlerts: EnrichedProManifestRow[] = [];
  let minors = 0;
  let insured = 0;

  for (const r of rows) {
    roomCounts.set(r.roomTypeName, (roomCounts.get(r.roomTypeName) || 0) + 1);
    pensionCounts.set(r.pensionName, (pensionCounts.get(r.pensionName) || 0) + 1);
    if (r.isMinor) minors++;
    if (r.hasInsurance) insured++;
    if (r.dietaryOrMedicalNotes) medicalAlerts.push(r);
  }

  const summaryStartY = ((doc as any).lastAutoTable?.finalY || 140) + 7;
  const roomsText = Array.from(roomCounts.entries())
    .map(([k, v]) => `${k}: ${v}`)
    .join(" · ");
  const pensionsText = Array.from(pensionCounts.entries())
    .map(([k, v]) => `${k}: ${v}`)
    .join(" · ");
  const stopsText = stopGroups.map((g) => `${g.boardingPointName}: ${g.total}`).join(" · ");

  autoTable(doc, {
    startY: summaryStartY,
    head: [["Resumen Operativo del Viaje", "Detalle"]],
    body: [
      ["Paradas de Embarque", stopsText || "—"],
      ["Habitaciones", roomsText || "—"],
      ["Pensiones", pensionsText || "—"],
      ["Menores / Asistencia Médica", `${minors} menores (* marcados con asterisco) · ${insured} con seguro médico`],
      [
        `Alertas Médicas / Dietarias (${medicalAlerts.length})`,
        medicalAlerts.length > 0
          ? medicalAlerts.map((a) => `${a.fullName} (But. ${a.seatLabel}): ${a.dietaryOrMedicalNotes}`).join(" | ")
          : "Sin alertas médicas ni dietarias registradas.",
      ],
    ],
    styles: { fontSize: 8, cellPadding: 2 },
    headStyles: { fillColor: [24, 24, 27], textColor: 255, fontStyle: "bold" },
    columnStyles: { 0: { cellWidth: 55, fontStyle: "bold" } },
    margin: { left: 10, right: 10 },
  });

  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setFontSize(7.5);
    doc.setTextColor(113, 113, 122);
    doc.text(
      `YO TE LLEVO · Planilla Coordinador · ${input.tour.destination} (${dateStr}) · Página ${p} de ${totalPages}`,
      10,
      doc.internal.pageSize.getHeight() - 6
    );
  }

  doc.save(`Planilla_Coordinador_${safeFileSlug(input.tour.destination)}_${dateStr.replace(/\//g, "-")}.pdf`);
}

/**
 * PLANILLA EXCEL MULTIPESTAÑA (.xlsx):
 * - Hoja 1: Chofer (Paradas + Pasajeros + Casillas Ida/Vuelta)
 * - Hoja 2: Resumen Paradas
 * - Hoja 3: Coordinador (Completo con habitaciones, pensiones, emergencia y notas médicas)
 */
export async function exportProManifestExcel(
  input: ProManifestInput,
  mode: "chofer" | "coordinador"
): Promise<void> {
  const XLSX = await import("xlsx");
  const rows = buildEnrichedProManifestRows(input);
  const stopGroups = groupManifestByBoardingPoint(rows);
  const dateStr = formatDateAr(input.tour.date);

  const wb = XLSX.utils.book_new();

  if (mode === "chofer") {
    const driverRows = rows.map((r) => ({
      "#": r.order,
      Butaca: r.seatLabel,
      Unidad: r.unitLabel,
      "Apellido y Nombre": r.fullName,
      DNI: r.dni,
      "Parada de Embarque": r.boardingPointName,
      "Menor (<18)": r.isMinor ? "SÍ" : "NO",
      "Check Ida": "",
      "Check Vuelta": "",
    }));
    const wsDriver = XLSX.utils.json_to_sheet(driverRows);
    wsDriver["!cols"] = [
      { wch: 5 },
      { wch: 10 },
      { wch: 8 },
      { wch: 30 },
      { wch: 14 },
      { wch: 26 },
      { wch: 12 },
      { wch: 12 },
      { wch: 12 },
    ];
    XLSX.utils.book_append_sheet(wb, wsDriver, "Planilla Chofer");

    const stopsSheet = XLSX.utils.json_to_sheet(
      stopGroups.map((g, i) => ({
        Orden: i + 1,
        "Punto de Embarque": g.boardingPointName,
        "Cantidad Pasajeros": g.total,
      }))
    );
    stopsSheet["!cols"] = [{ wch: 8 }, { wch: 32 }, { wch: 20 }];
    XLSX.utils.book_append_sheet(wb, stopsSheet, "Resumen Paradas");

    XLSX.writeFile(
      wb,
      `Planilla_Chofer_${safeFileSlug(input.tour.destination)}_${dateStr.replace(/\//g, "-")}.xlsx`
    );
    return;
  }

  const coordRows = rows.map((r) => ({
    "#": r.order,
    Butaca: r.seatLabel,
    Unidad: r.unitLabel,
    "Apellido y Nombre": r.fullName,
    DNI: r.dni,
    Edad: r.age ?? "",
    Menor: r.isMinor ? "SÍ" : "NO",
    Parada: r.boardingPointName,
    Teléfono: r.phone,
    "Contacto Emergencia": r.emergencyContact,
    "Grupo Familiar": r.familyGroup,
    Habitación: r.roomTypeName,
    Pensión: r.pensionName,
    Seguro: r.hasInsurance ? "SÍ" : "NO",
    "Notas Médicas / Dieta": r.dietaryOrMedicalNotes || "",
    "Check Ida": "",
    "Check Vuelta": "",
  }));
  const wsCoord = XLSX.utils.json_to_sheet(coordRows);
  wsCoord["!cols"] = [
    { wch: 5 },
    { wch: 10 },
    { wch: 8 },
    { wch: 28 },
    { wch: 14 },
    { wch: 7 },
    { wch: 8 },
    { wch: 24 },
    { wch: 16 },
    { wch: 26 },
    { wch: 18 },
    { wch: 16 },
    { wch: 16 },
    { wch: 8 },
    { wch: 32 },
    { wch: 11 },
    { wch: 11 },
  ];
  XLSX.utils.book_append_sheet(wb, wsCoord, "Planilla Coordinador");

  const stopsSheet = XLSX.utils.json_to_sheet(
    stopGroups.map((g, i) => ({
      Orden: i + 1,
      Parada: g.boardingPointName,
      Pasajeros: g.total,
    }))
  );
  stopsSheet["!cols"] = [{ wch: 8 }, { wch: 30 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, stopsSheet, "Resumen Paradas");

  XLSX.writeFile(
    wb,
    `Planilla_Coordinador_${safeFileSlug(input.tour.destination)}_${dateStr.replace(/\//g, "-")}.xlsx`
  );
}
