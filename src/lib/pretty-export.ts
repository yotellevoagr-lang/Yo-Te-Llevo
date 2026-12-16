import * as XLSX from "xlsx-js-style";

export type ExportColumnAlign = "left" | "center" | "right";

export type ExportCellFormat =
  | "text"
  | "number"
  | "integer"
  | "currency_ars"
  | "currency_ars_int"
  | "currency_usd"
  | "currency_usd_int"
  | "percent"
  | "date";

export type ExportBadgeTone = "success" | "warning" | "danger" | "info" | "neutral";

export interface ExportColumn<T extends Record<string, unknown> = Record<string, unknown>> {
  key: string;
  header: string;
  align?: ExportColumnAlign;
  format?: ExportCellFormat;
  minWidth?: number;
  maxWidth?: number;
  wrap?: boolean;
  tone?: (value: unknown, row: T) => ExportBadgeTone | undefined;
}

export interface ExportKpiItem {
  label: string;
  value: string;
  tone?: ExportBadgeTone;
}

export interface ExportSheetConfig<T extends Record<string, unknown> = Record<string, unknown>> {
  name: string;
  title: string;
  subtitle?: string;
  brandName?: string;
  generatedAt?: Date;
  kpis?: ExportKpiItem[];
  columns: ExportColumn<T>[];
  rows: T[];
  totalsRow?: Record<string, string | number | null | undefined>;
  emptyMessage?: string;
}

export interface PrettyCsvOptions {
  delimiter?: ";" | ",";
  includeBanner?: boolean;
  includeBom?: boolean;
}

const BRAND_DEFAULT = "YO TE LLEVO";

// YO TE LLEVO visual palette (ARGB / RGB hex without #)
const COLORS = {
  brandPrimary: "BE185D", // Agency crimson/magenta
  brandDark: "0F172A", // Deep slate banner subtitle
  tableHeaderBg: "1E293B", // Crisp navy header
  tableHeaderBorder: "334155",
  white: "FFFFFF",
  zebraBg: "F8FAFC",
  kpiLabelBg: "F1F5F9",
  totalsBg: "FDF2F8", // Subtle rose tint for totals row
  borderLight: "E2E8F0",
  borderMedium: "CBD5E1",
  textPrimary: "0F172A",
  textMuted: "475569",
  textLight: "E2E8F0",
};

const TONE_STYLES: Record<ExportBadgeTone, { bg: string; text: string; accent: string }> = {
  success: { bg: "DCFCE7", text: "166534", accent: "16A34A" },
  warning: { bg: "FEF3C7", text: "92400E", accent: "D97706" },
  danger: { bg: "FEE2E2", text: "991B1B", accent: "DC2626" },
  info: { bg: "E0F2FE", text: "075985", accent: "0284C7" },
  neutral: { bg: "F1F5F9", text: "334155", accent: "64748B" },
};

const EXCEL_NUM_FORMATS: Partial<Record<ExportCellFormat, string>> = {
  integer: "#,##0",
  number: "#,##0.##",
  currency_ars: '"$"#,##0.00;-"$"#,##0.00;"$"0.00',
  currency_ars_int: '"$"#,##0;-"$"#,##0;"$"0',
  currency_usd: '"US$"#,##0.00;-"US$"#,##0.00;"US$"0.00',
  currency_usd_int: '"US$"#,##0;-"US$"#,##0;"US$"0',
  percent: '0.0"%"',
};

/**
 * Prevents spreadsheet formula injection (CSV/Excel injection) on untrusted string cells.
 * Keeps strictly valid signed numeric strings untouched when numeric.
 */
export function sanitizeFormulaString(raw: string): string {
  if (!raw) return "";
  const trimmedStart = raw.replace(/^[\s]+/, "");
  if (!trimmedStart) return raw;
  const firstChar = trimmedStart[0];
  if (firstChar === "=" || firstChar === "+" || firstChar === "@" || firstChar === "\t" || firstChar === "\r") {
    return `'${raw}`;
  }
  if (firstChar === "-" && !/^-\s*\d+([.,]\d+)?%?$/.test(trimmedStart)) {
    return `'${raw}`;
  }
  return raw;
}

export function sanitizeExcelSheetName(name: string): string {
  const cleaned = (name || "Datos")
    .replace(/[\\/*?:[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return (cleaned || "Datos").slice(0, 31);
}

export function formatExportTimestamp(date: Date = new Date()): string {
  const d = Number.isNaN(date.getTime()) ? new Date() : date;
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function formatIsoDateForDisplay(raw: string | Date | null | undefined): string {
  if (!raw) return "—";
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return "—";
    return formatExportTimestamp(raw);
  }
  const str = String(raw).trim();
  if (!str) return "—";
  // YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split("-");
    return `${d}/${m}/${y}`;
  }
  // ISO datetime
  if (/^\d{4}-\d{2}-\d{2}T/.test(str)) {
    const parsed = new Date(str);
    if (!Number.isNaN(parsed.getTime())) {
      return formatExportTimestamp(parsed);
    }
  }
  return str;
}

export function formatCellForCsv(
  value: unknown,
  format: ExportCellFormat = "text"
): string {
  if (value === null || value === undefined || value === "") return "";

  const num = typeof value === "number" ? value : Number(value);
  const isNumeric = typeof value === "number" && Number.isFinite(value);

  switch (format) {
    case "currency_ars":
      if (Number.isFinite(num)) {
        return new Intl.NumberFormat("es-AR", {
          style: "currency",
          currency: "ARS",
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        }).format(num);
      }
      return sanitizeFormulaString(String(value));
    case "currency_ars_int":
      if (Number.isFinite(num)) {
        return new Intl.NumberFormat("es-AR", {
          style: "currency",
          currency: "ARS",
          maximumFractionDigits: 0,
        }).format(num);
      }
      return sanitizeFormulaString(String(value));
    case "currency_usd":
      if (Number.isFinite(num)) {
        const formatted = Math.abs(num).toLocaleString("es-AR", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        });
        return `${num < 0 ? "-" : ""}US$ ${formatted}`;
      }
      return sanitizeFormulaString(String(value));
    case "currency_usd_int":
      if (Number.isFinite(num)) {
        const formatted = Math.abs(Math.round(num)).toLocaleString("es-AR", {
          maximumFractionDigits: 0,
        });
        return `${num < 0 ? "-" : ""}US$ ${formatted}`;
      }
      return sanitizeFormulaString(String(value));
    case "percent":
      if (Number.isFinite(num)) {
        return `${num.toLocaleString("es-AR", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 1,
        })}%`;
      }
      return sanitizeFormulaString(String(value));
    case "integer":
      if (Number.isFinite(num)) {
        return Math.round(num).toLocaleString("es-AR");
      }
      return sanitizeFormulaString(String(value));
    case "number":
      if (Number.isFinite(num)) {
        return num.toLocaleString("es-AR", { maximumFractionDigits: 2 });
      }
      return sanitizeFormulaString(String(value));
    case "date":
      return sanitizeFormulaString(formatIsoDateForDisplay(value as string | Date));
    default:
      if (isNumeric) return String(value);
      return sanitizeFormulaString(String(value).replace(/\r?\n/g, " · "));
  }
}

function escapeDelimitedCell(value: string, delimiter: ";" | ","): string {
  const needsQuote =
    value.includes(delimiter) ||
    value.includes('"') ||
    value.includes("\n") ||
    value.includes("\r");
  if (!needsQuote) return value;
  return `"${value.replace(/"/g, '""')}"`;
}

/**
 * Generates a clean, Spanish-Excel & Google-Sheets-ready CSV string:
 * - UTF-8 BOM so accents (á, é, í, ó, ú, ñ, °) render flawlessly
 * - Semicolon delimiter (Argentine/Spanish Excel standard, auto-detected by Sheets)
 * - Structured title/metadata/KPI header block
 * - Formatted dates, currencies & percentages
 * - Formula-injection protection on untrusted text
 * - Optional totals footer row
 */
export function buildPrettyCsvContent<T extends Record<string, unknown>>(
  sheet: ExportSheetConfig<T>,
  options: PrettyCsvOptions = {}
): string {
  const delimiter = options.delimiter ?? ";";
  const includeBanner = options.includeBanner ?? true;
  const includeBom = options.includeBom ?? true;
  const brand = sheet.brandName || BRAND_DEFAULT;
  const generatedStr = formatExportTimestamp(sheet.generatedAt);

  const lines: string[] = [];
  const encodeRow = (cells: string[]) =>
    cells.map((c) => escapeDelimitedCell(c, delimiter)).join(delimiter);

  if (includeBanner) {
    lines.push(encodeRow([`${brand} — ${sheet.title}`]));
    const metaParts = [
      `Generado: ${generatedStr}`,
      `Registros: ${sheet.rows.length.toLocaleString("es-AR")}`,
    ];
    if (sheet.subtitle) metaParts.push(sheet.subtitle);
    lines.push(encodeRow([metaParts.join("  |  ")]));

    if (sheet.kpis && sheet.kpis.length > 0) {
      const kpiSummary = sheet.kpis.map((k) => `${k.label}: ${k.value}`).join("  |  ");
      lines.push(encodeRow([`Resumen: ${kpiSummary}`]));
    }
    lines.push("");
  }

  // Table headers
  lines.push(encodeRow(sheet.columns.map((col) => sanitizeFormulaString(col.header))));

  // Data rows
  if (sheet.rows.length === 0 && sheet.emptyMessage) {
    lines.push(encodeRow([sheet.emptyMessage]));
  } else {
    for (const row of sheet.rows) {
      const cells = sheet.columns.map((col) =>
        formatCellForCsv(row[col.key], col.format)
      );
      lines.push(encodeRow(cells));
    }
  }

  // Optional totals row
  if (sheet.totalsRow) {
    const totalsCells = sheet.columns.map((col) => {
      const raw = sheet.totalsRow?.[col.key];
      if (raw === undefined || raw === null || raw === "") return "";
      if (typeof raw === "string" && col.format && col.format !== "text") {
        // Explicit label like "TOTALES" in a non-text column
        return sanitizeFormulaString(raw);
      }
      return formatCellForCsv(raw, col.format);
    });
    lines.push(encodeRow(totalsCells));
  }

  const content = lines.join("\r\n");
  return includeBom ? "\uFEFF" + content : content;
}

function getDefaultAlign(format?: ExportCellFormat): ExportColumnAlign {
  switch (format) {
    case "currency_ars":
    case "currency_ars_int":
    case "currency_usd":
    case "currency_usd_int":
    case "number":
    case "integer":
    case "percent":
      return "right";
    case "date":
      return "center";
    default:
      return "left";
  }
}

function isNumericFormat(format?: ExportCellFormat): boolean {
  return (
    format === "currency_ars" ||
    format === "currency_ars_int" ||
    format === "currency_usd" ||
    format === "currency_usd_int" ||
    format === "number" ||
    format === "integer" ||
    format === "percent"
  );
}

function makeThinBorder(colorHex: string = COLORS.borderLight) {
  const side = { style: "thin", color: { rgb: colorHex } };
  return { top: side, bottom: side, left: side, right: side };
}

/**
 * Builds a single richly styled SheetJS worksheet with:
 * - Branded crimson banner + dark slate metadata subtitle
 * - Optional KPI summary cards
 * - Styled deep navy table headers with brand accent bottom border + autofilter
 * - Zebra-striped rows, semantic status tones, native currency/number formats
 * - Bold totals footer row
 * - Auto-fitted column widths and generous row heights
 */
export function buildStyledWorksheet<T extends Record<string, unknown>>(
  sheet: ExportSheetConfig<T>
): XLSX.WorkSheet {
  const ws: XLSX.WorkSheet = {};
  const merges: XLSX.Range[] = [];
  const rowHeights: Array<{ hpt: number }> = [];

  const colCount = Math.max(1, sheet.columns.length);
  const lastCol = colCount - 1;
  const brand = sheet.brandName || BRAND_DEFAULT;
  const generatedStr = formatExportTimestamp(sheet.generatedAt);

  const setCell = (r: number, c: number, cell: XLSX.CellObject) => {
    ws[XLSX.utils.encode_cell({ r, c })] = cell;
  };

  let rowIdx = 0;

  // 1. Brand Title Banner
  const titleText = `${brand}   |   ${sheet.title}`;
  for (let c = 0; c < colCount; c++) {
    setCell(rowIdx, c, {
      v: c === 0 ? titleText : "",
      t: "s",
      s: {
        font: { name: "Calibri", sz: 14, bold: true, color: { rgb: COLORS.white } },
        fill: { fgColor: { rgb: COLORS.brandPrimary } },
        alignment: { horizontal: "left", vertical: "center", indent: 1 },
      },
    });
  }
  if (colCount > 1) {
    merges.push({ s: { r: rowIdx, c: 0 }, e: { r: rowIdx, c: lastCol } });
  }
  rowHeights[rowIdx] = { hpt: 32 };
  rowIdx++;

  // 2. Subtitle / Metadata Bar
  const metaParts = [
    `Generado el ${generatedStr}`,
    `${sheet.rows.length.toLocaleString("es-AR")} registro${sheet.rows.length === 1 ? "" : "s"}`,
  ];
  if (sheet.subtitle) metaParts.push(sheet.subtitle);
  const subtitleText = metaParts.join("   •   ");

  for (let c = 0; c < colCount; c++) {
    setCell(rowIdx, c, {
      v: c === 0 ? subtitleText : "",
      t: "s",
      s: {
        font: { name: "Calibri", sz: 9.5, italic: false, color: { rgb: COLORS.textLight } },
        fill: { fgColor: { rgb: COLORS.brandDark } },
        alignment: { horizontal: "left", vertical: "center", indent: 1 },
      },
    });
  }
  if (colCount > 1) {
    merges.push({ s: { r: rowIdx, c: 0 }, e: { r: rowIdx, c: lastCol } });
  }
  rowHeights[rowIdx] = { hpt: 21 };
  rowIdx++;

  // 3. Optional KPI Summary Strip
  if (sheet.kpis && sheet.kpis.length > 0) {
    // Spacer row
    rowHeights[rowIdx] = { hpt: 8 };
    rowIdx++;

    const kpis = sheet.kpis.slice(0, Math.min(sheet.kpis.length, colCount));
    const labelRow = rowIdx;
    const valueRow = rowIdx + 1;

    // Distribute columns cleanly across KPIs
    const baseSpan = Math.floor(colCount / kpis.length);
    const remainder = colCount % kpis.length;
    let cursor = 0;

    kpis.forEach((kpi, idx) => {
      const span = baseSpan + (idx < remainder ? 1 : 0);
      const startC = cursor;
      const endC = cursor + span - 1;
      cursor += span;

      const tone = kpi.tone ? TONE_STYLES[kpi.tone] : undefined;
      const accentHex = tone ? tone.accent : COLORS.brandPrimary;
      const valueBgHex = tone ? tone.bg : COLORS.white;
      const valueTextHex = tone ? tone.text : COLORS.textPrimary;

      for (let c = startC; c <= endC; c++) {
        const isFirst = c === startC;
        const isLast = c === endC;
        setCell(labelRow, c, {
          v: isFirst ? kpi.label.toUpperCase() : "",
          t: "s",
          s: {
            font: { name: "Calibri", sz: 8.5, bold: true, color: { rgb: COLORS.textMuted } },
            fill: { fgColor: { rgb: COLORS.kpiLabelBg } },
            alignment: { horizontal: "center", vertical: "center" },
            border: {
              top: { style: "thin", color: { rgb: COLORS.borderMedium } },
              left: isFirst ? { style: "thin", color: { rgb: COLORS.borderMedium } } : undefined,
              right: isLast ? { style: "thin", color: { rgb: COLORS.borderMedium } } : undefined,
            },
          },
        });

        setCell(valueRow, c, {
          v: isFirst ? sanitizeFormulaString(kpi.value) : "",
          t: "s",
          s: {
            font: { name: "Calibri", sz: 12, bold: true, color: { rgb: valueTextHex } },
            fill: { fgColor: { rgb: valueBgHex } },
            alignment: { horizontal: "center", vertical: "center" },
            border: {
              bottom: { style: "medium", color: { rgb: accentHex } },
              left: isFirst ? { style: "thin", color: { rgb: COLORS.borderMedium } } : undefined,
              right: isLast ? { style: "thin", color: { rgb: COLORS.borderMedium } } : undefined,
            },
          },
        });
      }

      if (span > 1) {
        merges.push({ s: { r: labelRow, c: startC }, e: { r: labelRow, c: endC } });
        merges.push({ s: { r: valueRow, c: startC }, e: { r: valueRow, c: endC } });
      }
    });

    rowHeights[labelRow] = { hpt: 18 };
    rowHeights[valueRow] = { hpt: 26 };
    rowIdx += 2;
  }

  // Spacer row before table
  rowHeights[rowIdx] = { hpt: 8 };
  rowIdx++;

  // Track max text width per column for auto-fitting
  const colWidths = sheet.columns.map((col) => Math.max(col.header.length + 3, col.minWidth ?? 10));

  // 4. Table Header Row
  const headerRowIdx = rowIdx;
  sheet.columns.forEach((col, c) => {
    const align = col.align ?? getDefaultAlign(col.format);
    setCell(headerRowIdx, c, {
      v: sanitizeFormulaString(col.header),
      t: "s",
      s: {
        font: { name: "Calibri", sz: 10, bold: true, color: { rgb: COLORS.white } },
        fill: { fgColor: { rgb: COLORS.tableHeaderBg } },
        alignment: { horizontal: align, vertical: "center", wrapText: true },
        border: {
          top: { style: "thin", color: { rgb: COLORS.tableHeaderBorder } },
          left: { style: "thin", color: { rgb: COLORS.tableHeaderBorder } },
          right: { style: "thin", color: { rgb: COLORS.tableHeaderBorder } },
          bottom: { style: "medium", color: { rgb: COLORS.brandPrimary } },
        },
      },
    });
  });
  rowHeights[headerRowIdx] = { hpt: 26 };
  rowIdx++;

  // 5. Data Rows
  if (sheet.rows.length === 0) {
    const emptyText = sheet.emptyMessage || "Sin registros para mostrar.";
    for (let c = 0; c < colCount; c++) {
      setCell(rowIdx, c, {
        v: c === 0 ? emptyText : "",
        t: "s",
        s: {
          font: { name: "Calibri", sz: 10, italic: true, color: { rgb: COLORS.textMuted } },
          fill: { fgColor: { rgb: COLORS.white } },
          alignment: { horizontal: "center", vertical: "center" },
          border: makeThinBorder(COLORS.borderLight),
        },
      });
    }
    if (colCount > 1) {
      merges.push({ s: { r: rowIdx, c: 0 }, e: { r: rowIdx, c: lastCol } });
    }
    rowHeights[rowIdx] = { hpt: 24 };
    rowIdx++;
  } else {
    sheet.rows.forEach((row, rIndex) => {
      const isZebra = rIndex % 2 === 1;
      const defaultBg = isZebra ? COLORS.zebraBg : COLORS.white;
      let maxLinesInRow = 1;

      sheet.columns.forEach((col, c) => {
        const rawVal = row[col.key];
        const align = col.align ?? getDefaultAlign(col.format);
        const resolvedTone = col.tone ? col.tone(rawVal, row) : undefined;
        const tonePalette = resolvedTone ? TONE_STYLES[resolvedTone] : undefined;

        const fillHex = tonePalette ? tonePalette.bg : defaultBg;
        const textHex = tonePalette ? tonePalette.text : COLORS.textPrimary;
        const isBold = Boolean(tonePalette);

        const baseStyle: Record<string, unknown> = {
          font: { name: "Calibri", sz: 10, bold: isBold, color: { rgb: textHex } },
          fill: { fgColor: { rgb: fillHex } },
          alignment: {
            horizontal: align,
            vertical: "center",
            wrapText: Boolean(col.wrap),
          },
          border: makeThinBorder(COLORS.borderLight),
        };

        const numVal = typeof rawVal === "number" ? rawVal : Number(rawVal);
        const useNumberCell =
          isNumericFormat(col.format) &&
          rawVal !== null &&
          rawVal !== undefined &&
          rawVal !== "" &&
          Number.isFinite(numVal);

        if (useNumberCell) {
          const numFmt = col.format ? EXCEL_NUM_FORMATS[col.format] : undefined;
          const displayForWidth = formatCellForCsv(numVal, col.format);
          colWidths[c] = Math.max(colWidths[c], displayForWidth.length + 2);
          setCell(rowIdx, c, {
            v: numVal,
            t: "n",
            z: numFmt,
            s: {
              ...baseStyle,
              ...(numFmt ? { numFmt } : {}),
            },
          });
        } else {
          const textVal =
            col.format === "date"
              ? sanitizeFormulaString(formatIsoDateForDisplay(rawVal as string | Date))
              : sanitizeFormulaString(
                  rawVal === null || rawVal === undefined ? "" : String(rawVal)
                );

          const lines = textVal.split(/\r?\n/);
          const longestLine = lines.reduce((m, l) => Math.max(m, l.length), 0);
          colWidths[c] = Math.max(colWidths[c], longestLine + 2);

          if (col.wrap && textVal.length > (col.maxWidth ?? 38)) {
            const estimatedLines = Math.min(4, Math.ceil(textVal.length / (col.maxWidth ?? 38)));
            maxLinesInRow = Math.max(maxLinesInRow, estimatedLines);
          } else if (lines.length > 1) {
            maxLinesInRow = Math.max(maxLinesInRow, Math.min(4, lines.length));
          }

          setCell(rowIdx, c, {
            v: textVal,
            t: "s",
            s: baseStyle,
          });
        }
      });

      rowHeights[rowIdx] = { hpt: Math.max(21, maxLinesInRow * 15 + 6) };
      rowIdx++;
    });
  }

  const lastDataRowIdx = rowIdx - 1;

  // 6. Optional Totals Row
  if (sheet.totalsRow) {
    sheet.columns.forEach((col, c) => {
      const rawVal = sheet.totalsRow?.[col.key];
      const align = col.align ?? getDefaultAlign(col.format);

      const totalBorder = {
        top: { style: "medium", color: { rgb: COLORS.tableHeaderBg } },
        bottom: { style: "double", color: { rgb: COLORS.tableHeaderBg } },
        left: { style: "thin", color: { rgb: COLORS.borderMedium } },
        right: { style: "thin", color: { rgb: COLORS.borderMedium } },
      };

      const baseStyle: Record<string, unknown> = {
        font: { name: "Calibri", sz: 10.5, bold: true, color: { rgb: COLORS.textPrimary } },
        fill: { fgColor: { rgb: COLORS.totalsBg } },
        alignment: { horizontal: align, vertical: "center" },
        border: totalBorder,
      };

      const numVal = typeof rawVal === "number" ? rawVal : Number(rawVal);
      const useNumberCell =
        isNumericFormat(col.format) &&
        typeof rawVal === "number" &&
        Number.isFinite(numVal);

      if (useNumberCell) {
        const numFmt = col.format ? EXCEL_NUM_FORMATS[col.format] : undefined;
        const displayForWidth = formatCellForCsv(numVal, col.format);
        colWidths[c] = Math.max(colWidths[c], displayForWidth.length + 3);
        setCell(rowIdx, c, {
          v: numVal,
          t: "n",
          z: numFmt,
          s: {
            ...baseStyle,
            ...(numFmt ? { numFmt } : {}),
          },
        });
      } else {
        const textVal = sanitizeFormulaString(
          rawVal === null || rawVal === undefined ? "" : String(rawVal)
        );
        colWidths[c] = Math.max(colWidths[c], textVal.length + 3);
        setCell(rowIdx, c, {
          v: textVal,
          t: "s",
          s: baseStyle,
        });
      }
    });

    rowHeights[rowIdx] = { hpt: 25 };
    rowIdx++;
  }

  // Final worksheet metadata
  ws["!ref"] = XLSX.utils.encode_range({
    s: { r: 0, c: 0 },
    e: { r: Math.max(0, rowIdx - 1), c: lastCol },
  });

  if (merges.length > 0) {
    ws["!merges"] = merges;
  }

  ws["!cols"] = sheet.columns.map((col, idx) => {
    const minW = col.minWidth ?? 11;
    const maxW = col.maxWidth ?? 42;
    const computed = Math.ceil(colWidths[idx] + 2);
    return { wch: Math.max(minW, Math.min(maxW, computed)) };
  });

  ws["!rows"] = rowHeights;

  if (sheet.rows.length > 0) {
    ws["!autofilter"] = {
      ref: XLSX.utils.encode_range({
        s: { r: headerRowIdx, c: 0 },
        e: { r: lastDataRowIdx, c: lastCol },
      }),
    };
  }

  return ws;
}

/**
 * Builds an XLSX workbook from one or more styled sheets.
 */
export function buildStyledWorkbook(sheets: ExportSheetConfig<any>[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const usedNames = new Set<string>();

  for (const sheet of sheets) {
    let sheetName = sanitizeExcelSheetName(sheet.name);
    let suffix = 2;
    while (usedNames.has(sheetName)) {
      const base = sheetName.slice(0, 27);
      sheetName = `${base} (${suffix++})`;
    }
    usedNames.add(sheetName);
    const ws = buildStyledWorksheet(sheet);
    XLSX.utils.book_append_sheet(wb, ws, sheetName);
  }

  return wb;
}

/**
 * Triggers a browser download of a richly styled `.xlsx` workbook.
 */
export function downloadPrettyExcel(
  filenameBase: string,
  sheets: ExportSheetConfig<any>[]
): void {
  const wb = buildStyledWorkbook(sheets);
  const safeBase = filenameBase.replace(/\.xlsx$/i, "");
  XLSX.writeFile(wb, `${safeBase}.xlsx`);
}

/**
 * Triggers a browser download of a polished, UTF-8 BOM + `;` separated `.csv` file.
 */
export function downloadPrettyCsv<T extends Record<string, unknown>>(
  filenameBase: string,
  sheet: ExportSheetConfig<T>,
  options?: PrettyCsvOptions
): void {
  const csv = buildPrettyCsvContent(sheet, options);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  const safeBase = filenameBase.replace(/\.csv$/i, "");
  anchor.download = `${safeBase}.csv`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
