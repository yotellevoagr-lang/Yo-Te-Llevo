import {
  EXPORT_COLUMN_MAP,
  formatCurrencyAr,
  formatRowsAsCsv,
  getRowCellValue,
  safeFileSlug,
  sanitizeExcelSheetName,
  type ExportColumnKey,
  type ExportGroupBy,
  type ExportPdfOrientation,
  type TripExportDataset,
} from "./data-exporter-utils";

export interface ExportDocumentOptions {
  columns: ExportColumnKey[];
  groupBy: ExportGroupBy;
  pdfOrientation?: ExportPdfOrientation;
  includeSummarySheet?: boolean;
  filterSummaryText?: string;
  presetName?: string;
}

function formatNowStamp(): string {
  const now = new Date();
  const dd = String(now.getDate()).padStart(2, "0");
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const yyyy = now.getFullYear();
  const hh = String(now.getHours()).padStart(2, "0");
  const min = String(now.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} ${hh}:${min}`;
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Generates a styled multi-sheet Excel workbook (.xlsx) using xlsx-js-style.
 * Supports single-trip or multi-trip consolidated exports with an Executive Summary sheet,
 * optional grouped sub-headers, zebra striping, auto-sized columns, and Totals footer.
 */
export async function exportDatasetsToExcel(
  datasets: TripExportDataset[],
  options: ExportDocumentOptions
): Promise<void> {
  if (datasets.length === 0) return;

  const XLSX = await import("xlsx-js-style");
  const wb = XLSX.utils.book_new();
  const usedSheetNames = new Set<string>();
  const { columns, groupBy, includeSummarySheet = true, filterSummaryText, presetName } = options;

  const hasFinancialCols = columns.some((c) => EXPORT_COLUMN_MAP[c]?.isFinancial);
  const nowStamp = formatNowStamp();

  const borderThin = {
    top: { style: "thin", color: { rgb: "CBD5E1" } },
    bottom: { style: "thin", color: { rgb: "CBD5E1" } },
    left: { style: "thin", color: { rgb: "E2E8F0" } },
    right: { style: "thin", color: { rgb: "E2E8F0" } },
  };

  const bannerStyle = {
    font: { name: "Calibri", sz: 13, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "0F172A" } },
    alignment: { vertical: "center", horizontal: "left" },
  };

  const subtitleStyle = {
    font: { name: "Calibri", sz: 9.5, italic: true, color: { rgb: "475569" } },
    fill: { fgColor: { rgb: "F1F5F9" } },
    alignment: { vertical: "center", horizontal: "left" },
  };

  const headerStyle = (align: "left" | "center" | "right" = "left") => ({
    font: { name: "Calibri", sz: 10, bold: true, color: { rgb: "FFFFFF" } },
    fill: { fgColor: { rgb: "1E293B" } },
    alignment: { vertical: "center", horizontal: align, wrapText: true },
    border: {
      top: { style: "thin", color: { rgb: "0F172A" } },
      bottom: { style: "medium", color: { rgb: "E11D48" } },
      left: { style: "thin", color: { rgb: "334155" } },
      right: { style: "thin", color: { rgb: "334155" } },
    },
  });

  const groupRowStyle = {
    font: { name: "Calibri", sz: 10, bold: true, color: { rgb: "0F172A" } },
    fill: { fgColor: { rgb: "E2E8F0" } },
    alignment: { vertical: "center", horizontal: "left" },
    border: borderThin,
  };

  const totalRowStyle = (align: "left" | "center" | "right" = "left") => ({
    font: { name: "Calibri", sz: 10, bold: true, color: { rgb: "0F172A" } },
    fill: { fgColor: { rgb: "F1F5F9" } },
    alignment: { vertical: "center", horizontal: align },
    border: {
      top: { style: "medium", color: { rgb: "0F172A" } },
      bottom: { style: "double", color: { rgb: "0F172A" } },
      left: { style: "thin", color: { rgb: "CBD5E1" } },
      right: { style: "thin", color: { rgb: "CBD5E1" } },
    },
  });

  const dataCellStyle = (
    zebra: boolean,
    align: "left" | "center" | "right" = "left",
    highlightMedical = false
  ) => ({
    font: {
      name: "Calibri",
      sz: 9.5,
      color: { rgb: highlightMedical ? "92400E" : "0F172A" },
    },
    fill: {
      fgColor: { rgb: highlightMedical ? "FEF3C7" : zebra ? "F8FAFC" : "FFFFFF" },
    },
    alignment: { vertical: "center", horizontal: align, wrapText: true },
    border: borderThin,
  });

  // 1. Optional Executive Summary Sheet
  if (includeSummarySheet) {
    const summaryRows: any[][] = [];
    const summaryHeaders = [
      "Viaje / Destino",
      "Fecha",
      "Pasajeros",
      "Reservas",
      "Asientos Asig.",
      "Con Seguro",
      "Jubilados",
      "Alertas Méd.",
      ...(hasFinancialCols ? ["Total Esperado", "Total Pagado", "Saldo Pendiente"] : []),
    ];

    summaryRows.push([
      `YO TE LLEVO · RESUMEN EJECUTIVO${presetName ? ` (${presetName})` : ""}`,
      ...Array(summaryHeaders.length - 1).fill(""),
    ]);
    summaryRows.push([
      `Generado: ${nowStamp} · Viajes: ${datasets.length}${filterSummaryText ? ` · Filtros: ${filterSummaryText}` : ""}`,
      ...Array(summaryHeaders.length - 1).fill(""),
    ]);
    summaryRows.push([]);
    summaryRows.push(summaryHeaders);

    let grandPax = 0;
    let grandRes = 0;
    let grandSeats = 0;
    let grandInsured = 0;
    let grandRetired = 0;
    let grandMedical = 0;
    let grandExpected = 0;
    let grandPaid = 0;
    let grandPending = 0;
    const dominantCurrency = datasets[0]?.summary.currency || "ARS";

    for (const ds of datasets) {
      grandPax += ds.summary.totalPassengers;
      grandRes += ds.summary.totalReservations;
      grandSeats += ds.summary.assignedSeatsCount;
      grandInsured += ds.summary.insuredCount;
      grandRetired += ds.summary.retiredCount;
      grandMedical += ds.summary.medicalAlertsCount;
      grandExpected += ds.summary.totalExpected;
      grandPaid += ds.summary.totalPaid;
      grandPending += ds.summary.totalPending;

      summaryRows.push([
        ds.trip.destination,
        ds.tripDateText,
        ds.summary.totalPassengers,
        ds.summary.totalReservations,
        ds.summary.assignedSeatsCount,
        ds.summary.insuredCount,
        ds.summary.retiredCount,
        ds.summary.medicalAlertsCount,
        ...(hasFinancialCols
          ? [
              formatCurrencyAr(ds.summary.totalExpected, ds.summary.currency),
              formatCurrencyAr(ds.summary.totalPaid, ds.summary.currency),
              formatCurrencyAr(ds.summary.totalPending, ds.summary.currency),
            ]
          : []),
      ]);
    }

    const totalRowIndex = summaryRows.length;
    summaryRows.push([
      "TOTAL GENERAL",
      "",
      grandPax,
      grandRes,
      grandSeats,
      grandInsured,
      grandRetired,
      grandMedical,
      ...(hasFinancialCols
        ? [
            formatCurrencyAr(grandExpected, dominantCurrency),
            formatCurrencyAr(grandPaid, dominantCurrency),
            formatCurrencyAr(grandPending, dominantCurrency),
          ]
        : []),
    ]);

    // If single trip, append boarding point breakdown right below
    let stopsHeaderRow = -1;
    if (datasets.length === 1 && datasets[0].summary.boardingPointCounts.length > 0) {
      summaryRows.push([]);
      summaryRows.push([]);
      stopsHeaderRow = summaryRows.length;
      summaryRows.push(["Distribución por Punto de Embarque", "Pasajeros", "% del Total"]);
      for (const bp of datasets[0].summary.boardingPointCounts) {
        const pct =
          grandPax > 0 ? `${Math.round((bp.count / grandPax) * 100)}%` : "0%";
        summaryRows.push([bp.name, bp.count, pct]);
      }
    }

    const wsSummary = XLSX.utils.aoa_to_sheet(summaryRows);
    wsSummary["!merges"] = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: summaryHeaders.length - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: summaryHeaders.length - 1 } },
    ];
    wsSummary["!rows"] = [{ hpt: 28 }, { hpt: 20 }, { hpt: 10 }, { hpt: 24 }];
    wsSummary["!cols"] = [
      { wch: 32 },
      { wch: 14 },
      { wch: 12 },
      { wch: 12 },
      { wch: 14 },
      { wch: 12 },
      { wch: 12 },
      { wch: 13 },
      ...(hasFinancialCols ? [{ wch: 18 }, { wch: 18 }, { wch: 18 }] : []),
    ];

    // Style summary cells
    for (let c = 0; c < summaryHeaders.length; c++) {
      const ref0 = XLSX.utils.encode_cell({ r: 0, c });
      if (wsSummary[ref0]) wsSummary[ref0].s = bannerStyle;
      const ref1 = XLSX.utils.encode_cell({ r: 1, c });
      if (wsSummary[ref1]) wsSummary[ref1].s = subtitleStyle;
      const ref3 = XLSX.utils.encode_cell({ r: 3, c });
      if (wsSummary[ref3]) wsSummary[ref3].s = headerStyle(c === 0 ? "left" : c >= 8 ? "right" : "center");

      for (let r = 4; r < totalRowIndex; r++) {
        const cellRef = XLSX.utils.encode_cell({ r, c });
        if (wsSummary[cellRef]) {
          wsSummary[cellRef].s = dataCellStyle(
            (r - 4) % 2 === 1,
            c === 0 ? "left" : c >= 8 ? "right" : "center"
          );
        }
      }
      const totRef = XLSX.utils.encode_cell({ r: totalRowIndex, c });
      if (wsSummary[totRef]) {
        wsSummary[totRef].s = totalRowStyle(c === 0 ? "left" : c >= 8 ? "right" : "center");
      }
    }

    if (stopsHeaderRow >= 0) {
      for (let c = 0; c < 3; c++) {
        const ref = XLSX.utils.encode_cell({ r: stopsHeaderRow, c });
        if (wsSummary[ref]) wsSummary[ref].s = headerStyle(c === 0 ? "left" : "center");
      }
      for (let r = stopsHeaderRow + 1; r < summaryRows.length; r++) {
        for (let c = 0; c < 3; c++) {
          const ref = XLSX.utils.encode_cell({ r, c });
          if (wsSummary[ref]) {
            wsSummary[ref].s = dataCellStyle((r - stopsHeaderRow - 1) % 2 === 1, c === 0 ? "left" : "center");
          }
        }
      }
    }

    const summarySheetName = sanitizeExcelSheetName("Resumen Ejecutivo", usedSheetNames);
    XLSX.utils.book_append_sheet(wb, wsSummary, summarySheetName);
  }

  // 2. Per-Trip Worksheets
  for (const ds of datasets) {
    const colCount = columns.length + 1; // +1 for "#"
    const headers = ["#", ...columns.map((c) => EXPORT_COLUMN_MAP[c]?.label || c)];

    const metaParts = [
      `Fecha: ${ds.tripDateText}`,
      `Pasajeros: ${ds.summary.totalPassengers}`,
      `Con Seguro: ${ds.summary.insuredCount}`,
      `Jubilados: ${ds.summary.retiredCount}`,
      ds.trip.departureTime ? `Salida: ${ds.trip.departureTime}` : null,
      ds.trip.coordinator ? `Coord.: ${ds.trip.coordinator}` : null,
      filterSummaryText ? `Filtros: ${filterSummaryText}` : null,
    ].filter(Boolean);

    const sheetAoa: any[][] = [
      [`YO TE LLEVO · ${ds.trip.destination.toUpperCase()}`, ...Array(colCount - 1).fill("")],
      [metaParts.join("   ·   "), ...Array(colCount - 1).fill("")],
      [],
      headers,
    ];

    const merges: Array<{ s: { r: number; c: number }; e: { r: number; c: number } }> = [
      { s: { r: 0, c: 0 }, e: { r: 0, c: colCount - 1 } },
      { s: { r: 1, c: 0 }, e: { r: 1, c: colCount - 1 } },
    ];
    const groupRowIndices = new Set<number>();
    const medicalRowIndices = new Set<number>();
    const dataRowZebra = new Map<number, boolean>();

    const showMedicalHighlight = columns.includes("medicalNotes");
    let seq = 1;
    let zebraToggle = false;

    for (const group of ds.groups) {
      if (groupBy !== "none") {
        const gRowIdx = sheetAoa.length;
        groupRowIndices.add(gRowIdx);
        const groupTitle = `${group.groupLabel} — ${group.passengerCount} pasajero${group.passengerCount === 1 ? "" : "s"}${
          group.insuredCount > 0 ? ` · ${group.insuredCount} con seguro` : ""
        }${group.retiredCount > 0 ? ` · ${group.retiredCount} jubilados` : ""}`;
        sheetAoa.push([groupTitle, ...Array(colCount - 1).fill("")]);
        merges.push({ s: { r: gRowIdx, c: 0 }, e: { r: gRowIdx, c: colCount - 1 } });
      }

      for (const row of group.rows) {
        const rowIdx = sheetAoa.length;
        dataRowZebra.set(rowIdx, zebraToggle);
        zebraToggle = !zebraToggle;
        if (showMedicalHighlight && row.medicalNotes !== "—") {
          medicalRowIndices.add(rowIdx);
        }
        sheetAoa.push([seq, ...columns.map((c) => getRowCellValue(row, c))]);
        seq++;
      }
    }

    // Totals footer row
    const totalRowIdx = sheetAoa.length;
    const footerRow: any[] = ["TOTAL", ...columns.map((colKey, idx) => {
      if (idx === 0) return `${ds.summary.totalPassengers} pasajeros`;
      if (colKey === "totalPrice") return formatCurrencyAr(ds.summary.totalExpected, ds.summary.currency);
      if (colKey === "paidAmount") return formatCurrencyAr(ds.summary.totalPaid, ds.summary.currency);
      if (colKey === "balance") return formatCurrencyAr(ds.summary.totalPending, ds.summary.currency);
      if (colKey === "insured") return `${ds.summary.insuredCount} Sí`;
      if (colKey === "isRetired") return `${ds.summary.retiredCount} Sí`;
      return "";
    })];
    sheetAoa.push(footerRow);

    const ws = XLSX.utils.aoa_to_sheet(sheetAoa);
    ws["!merges"] = merges;
    ws["!rows"] = [{ hpt: 28 }, { hpt: 20 }, { hpt: 10 }, { hpt: 24 }];

    // Auto-calculate widths bounded by sensible min/max
    ws["!cols"] = [
      { wch: 7 },
      ...columns.map((colKey) => {
        const def = EXPORT_COLUMN_MAP[colKey];
        let maxLen = (def?.label || colKey).length + 2;
        for (const r of ds.rows) {
          const len = getRowCellValue(r, colKey).length + 2;
          if (len > maxLen) maxLen = len;
        }
        return { wch: Math.min(Math.max(maxLen, def?.excelWidth || 12), 40) };
      }),
    ];

    // Apply styles
    for (let c = 0; c < colCount; c++) {
      const colAlign = c === 0 ? "center" : EXPORT_COLUMN_MAP[columns[c - 1]]?.align || "left";

      const r0 = XLSX.utils.encode_cell({ r: 0, c });
      if (ws[r0]) ws[r0].s = bannerStyle;
      const r1 = XLSX.utils.encode_cell({ r: 1, c });
      if (ws[r1]) ws[r1].s = subtitleStyle;
      const r3 = XLSX.utils.encode_cell({ r: 3, c });
      if (ws[r3]) ws[r3].s = headerStyle(colAlign);

      for (let r = 4; r < totalRowIdx; r++) {
        const ref = XLSX.utils.encode_cell({ r, c });
        if (!ws[ref]) continue;
        if (groupRowIndices.has(r)) {
          ws[ref].s = groupRowStyle;
        } else {
          ws[ref].s = dataCellStyle(
            Boolean(dataRowZebra.get(r)),
            colAlign,
            medicalRowIndices.has(r)
          );
        }
      }

      const rTot = XLSX.utils.encode_cell({ r: totalRowIdx, c });
      if (ws[rTot]) ws[rTot].s = totalRowStyle(colAlign);
    }

    const tabName = sanitizeExcelSheetName(ds.trip.destination, usedSheetNames);
    XLSX.utils.book_append_sheet(wb, ws, tabName);
  }

  const filePrefix =
    datasets.length === 1
      ? `Pasajeros_${safeFileSlug(datasets[0].trip.destination)}_${datasets[0].tripDateText.replace(/\//g, "-")}`
      : `Exportacion_Consolidada_${datasets.length}_Viajes`;

  XLSX.writeFile(wb, `${filePrefix}.xlsx`);
}

/**
 * Generates an executive-styled PDF (.pdf) using jspdf + jspdf-autotable.
 * Automatically adapts to Landscape when > 6 columns are chosen so columns never overlap.
 * Supports single-trip or consolidated multi-trip documents with clean page breaks and pagination.
 */
export async function exportDatasetsToPdf(
  datasets: TripExportDataset[],
  options: ExportDocumentOptions
): Promise<void> {
  if (datasets.length === 0) return;

  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);

  const { columns, groupBy, pdfOrientation = "auto", filterSummaryText, presetName } = options;
  const resolvedOrientation: "portrait" | "landscape" =
    pdfOrientation === "auto"
      ? columns.length > 6
        ? "landscape"
        : "portrait"
      : pdfOrientation;

  const doc = new jsPDF({
    orientation: resolvedOrientation,
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = resolvedOrientation === "landscape" ? 10 : 12;
  const nowStamp = formatNowStamp();
  const hasFinancialCols = columns.some((c) => EXPORT_COLUMN_MAP[c]?.isFinancial);
  const showMedicalHighlight = columns.includes("medicalNotes");

  datasets.forEach((ds, dsIndex) => {
    if (dsIndex > 0) {
      doc.addPage();
    }

    // Top Dark Slate Header Banner
    doc.setFillColor(15, 23, 42);
    doc.rect(0, 0, pageWidth, 26, "F");
    // Brand Accent Stripe (2mm rose line at bottom of header)
    doc.setFillColor(225, 29, 72);
    doc.rect(0, 26, pageWidth, 1.4, "F");

    doc.setTextColor(255, 255, 255);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    const titleLabel = `YO TE LLEVO · ${ds.trip.destination.toUpperCase()}`;
    doc.text(titleLabel, marginX, 11);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.8);
    doc.setTextColor(226, 232, 240);
    const subtitleParts = [
      `Salida: ${ds.tripDateText}`,
      ds.trip.departureTime ? `Hora: ${ds.trip.departureTime}` : null,
      ds.trip.coordinator ? `Coord.: ${ds.trip.coordinator}` : null,
      presetName ? `Plantilla: ${presetName}` : null,
    ].filter(Boolean);
    doc.text(subtitleParts.join("   |   "), marginX, 17.5);

    if (filterSummaryText) {
      doc.setFontSize(7.6);
      doc.setTextColor(148, 163, 184);
      doc.text(`Filtros aplicados: ${filterSummaryText}`, marginX, 22.8);
    }

    // Executive KPI Strip (light cool slate box)
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(marginX, 31, pageWidth - marginX * 2, 11, 1.5, 1.5, "FD");

    const kpiItems = [
      `Pasajeros: ${ds.summary.totalPassengers}`,
      `Reservas: ${ds.summary.totalReservations}`,
      `Con Seguro: ${ds.summary.insuredCount}`,
      `Jubilados: ${ds.summary.retiredCount}`,
      `Paradas: ${ds.summary.boardingPointCounts.length}`,
      ...(hasFinancialCols
        ? [
            `Pagado: ${formatCurrencyAr(ds.summary.totalPaid, ds.summary.currency)}`,
            `Saldo: ${formatCurrencyAr(ds.summary.totalPending, ds.summary.currency)}`,
          ]
        : []),
    ];
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(15, 23, 42);
    doc.text(kpiItems.join("    ·    "), marginX + 3.5, 37.6);

    // Prepare Table Body (with optional group sub-headers and totals row)
    const tableHeaders = ["#", ...columns.map((c) => EXPORT_COLUMN_MAP[c]?.shortLabel || c)];
    const tableBody: any[] = [];
    const medicalBodyRowIndices = new Set<number>();

    let seq = 1;
    for (const group of ds.groups) {
      if (groupBy !== "none") {
        tableBody.push([
          {
            content: `${group.groupLabel}  (${group.passengerCount} pax${
              group.insuredCount > 0 ? ` · ${group.insuredCount} seg.` : ""
            }${group.retiredCount > 0 ? ` · ${group.retiredCount} jub.` : ""})`,
            colSpan: tableHeaders.length,
            styles: {
              fillColor: [226, 232, 240],
              textColor: [15, 23, 42],
              fontStyle: "bold",
              halign: "left",
              cellPadding: { top: 2.2, bottom: 2.2, left: 3, right: 3 },
            },
          },
        ]);
      }

      for (const row of group.rows) {
        if (showMedicalHighlight && row.medicalNotes !== "—") {
          medicalBodyRowIndices.add(tableBody.length);
        }
        tableBody.push([String(seq), ...columns.map((c) => getRowCellValue(row, c))]);
        seq++;
      }
    }

    // Totals Footer Row
    const footerCells = [
      "TOT",
      ...columns.map((colKey, idx) => {
        if (idx === 0) return `${ds.summary.totalPassengers} pax`;
        if (colKey === "totalPrice") return formatCurrencyAr(ds.summary.totalExpected, ds.summary.currency);
        if (colKey === "paidAmount") return formatCurrencyAr(ds.summary.totalPaid, ds.summary.currency);
        if (colKey === "balance") return formatCurrencyAr(ds.summary.totalPending, ds.summary.currency);
        if (colKey === "insured") return `${ds.summary.insuredCount}`;
        if (colKey === "isRetired") return `${ds.summary.retiredCount}`;
        return "";
      }),
    ];

    const colStyles: Record<number, any> = {
      0: { cellWidth: 8, halign: "center", fontStyle: "bold" },
    };
    columns.forEach((colKey, idx) => {
      const align = EXPORT_COLUMN_MAP[colKey]?.align || "left";
      colStyles[idx + 1] = { halign: align };
    });

    const fontSize = columns.length >= 11 ? 6.8 : columns.length >= 8 ? 7.4 : 8.2;

    autoTable(doc, {
      startY: 46,
      head: [tableHeaders],
      body: tableBody,
      foot: [footerCells],
      showFoot: "lastPage",
      styles: {
        fontSize,
        cellPadding: columns.length >= 10 ? 1.5 : 2,
        valign: "middle",
        lineColor: [226, 232, 240],
        lineWidth: 0.15,
        textColor: [15, 23, 42],
      },
      headStyles: {
        fillColor: [30, 41, 59],
        textColor: [255, 255, 255],
        fontStyle: "bold",
      },
      footStyles: {
        fillColor: [241, 245, 249],
        textColor: [15, 23, 42],
        fontStyle: "bold",
      },
      alternateRowStyles: {
        fillColor: [248, 250, 252],
      },
      columnStyles: colStyles,
      didParseCell: (hookData) => {
        if (hookData.section === "body" && medicalBodyRowIndices.has(hookData.row.index)) {
          hookData.cell.styles.fillColor = [254, 243, 199];
          hookData.cell.styles.textColor = [146, 64, 14];
        }
      },
      margin: { left: marginX, right: marginX, bottom: 14 },
    });
  });

  // Page Footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let p = 1; p <= totalPages; p++) {
    doc.setPage(p);
    doc.setDrawColor(226, 232, 240);
    doc.line(marginX, pageHeight - 10.5, pageWidth - marginX, pageHeight - 10.5);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text(`YO TE LLEVO · Exportación de Datos · Generado ${nowStamp}`, marginX, pageHeight - 6.5);
    doc.text(
      `Página ${p} de ${totalPages}`,
      pageWidth - marginX,
      pageHeight - 6.5,
      { align: "right" }
    );
  }

  const filePrefix =
    datasets.length === 1
      ? `Pasajeros_${safeFileSlug(datasets[0].trip.destination)}_${datasets[0].tripDateText.replace(/\//g, "-")}`
      : `Exportacion_Consolidada_${datasets.length}_Viajes`;

  doc.save(`${filePrefix}.pdf`);
}

/**
 * Downloads single-trip or consolidated multi-trip CSV (UTF-8 with BOM for Excel compatibility).
 */
export function exportDatasetsToCsv(
  datasets: TripExportDataset[],
  columns: ExportColumnKey[]
): void {
  if (datasets.length === 0) return;

  if (datasets.length === 1) {
    const ds = datasets[0];
    const csv = formatRowsAsCsv(ds.rows, columns);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    triggerBlobDownload(
      blob,
      `Pasajeros_${safeFileSlug(ds.trip.destination)}_${ds.tripDateText.replace(/\//g, "-")}.csv`
    );
    return;
  }

  const parts: string[] = [];
  datasets.forEach((ds, index) => {
    const chunk = formatRowsAsCsv(ds.rows, columns, {
      tripName: ds.trip.destination,
      tripDate: ds.tripDateText,
    });
    if (index === 0) {
      parts.push(chunk);
    } else {
      // Strip BOM and header line from subsequent trips
      const withoutBom = chunk.replace(/^\uFEFF/, "");
      const newlineIdx = withoutBom.indexOf("\r\n");
      if (newlineIdx >= 0) {
        parts.push(withoutBom.slice(newlineIdx + 2));
      }
    }
  });

  const blob = new Blob([parts.join("\r\n")], { type: "text/csv;charset=utf-8;" });
  triggerBlobDownload(blob, `Exportacion_Consolidada_${datasets.length}_Viajes.csv`);
}
