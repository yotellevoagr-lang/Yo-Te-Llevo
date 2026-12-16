import assert from "node:assert/strict";
import { describe, it } from "node:test";
import * as XLSX from "xlsx-js-style";
import {
  buildPrettyCsvContent,
  buildStyledWorkbook,
  formatCellForCsv,
  sanitizeExcelSheetName,
  sanitizeFormulaString,
  type ExportSheetConfig,
} from "./pretty-export";

describe("pretty-export engine", () => {
  it("neutralizes spreadsheet formula injection while preserving safe negative numbers", () => {
    assert.equal(sanitizeFormulaString("=SUM(A1:A5)"), "'=SUM(A1:A5)");
    assert.equal(sanitizeFormulaString("+cmd|' /C calc'!A0"), "'+cmd|' /C calc'!A0");
    assert.equal(sanitizeFormulaString("@SUM(1+1)"), "'@SUM(1+1)");
    assert.equal(sanitizeFormulaString("-1+1+cmd"), "'-1+1+cmd");
    assert.equal(sanitizeFormulaString("-1500.50"), "-1500.50");
    assert.equal(sanitizeFormulaString("Juan Pérez"), "Juan Pérez");
  });

  it("sanitizes Excel worksheet names to 31 valid chars", () => {
    assert.equal(
      sanitizeExcelSheetName("Libro/IVA:Ventas*2026?[Oficial] Extra Largo"),
      "Libro IVA Ventas 2026 Oficial E"
    );
    assert.equal(sanitizeExcelSheetName("   "), "Datos");
  });

  it("formats ARS, USD, percents and ISO dates cleanly for es-AR CSV", () => {
    assert.ok(formatCellForCsv(125000.5, "currency_ars").includes("125.000,50"));
    assert.equal(formatCellForCsv(420, "currency_usd_int"), "US$ 420");
    assert.equal(formatCellForCsv(24.5, "percent"), "24,5%");
    assert.equal(formatCellForCsv("2026-08-15", "date"), "15/08/2026");
  });

  it("builds a UTF-8 BOM semicolon-delimited CSV with banner, KPIs, data and totals", () => {
    const sheet: ExportSheetConfig<{ name: string; total: number; status: string }> = {
      name: "Resumen",
      title: "Reporte de Ventas",
      subtitle: "Agosto 2026",
      generatedAt: new Date(2026, 7, 15, 14, 30),
      kpis: [
        { label: "Total", value: "$ 50.000" },
        { label: "Registros", value: "2" },
      ],
      columns: [
        { key: "name", header: "Cliente" },
        { key: "total", header: "Importe", format: "currency_ars_int" },
        { key: "status", header: "Estado" },
      ],
      rows: [
        { name: "María Gómez", total: 30000, status: "Pagado" },
        { name: "=EVIL()", total: 20000, status: "Pendiente" },
      ],
      totalsRow: { name: "TOTALES", total: 50000, status: "" },
    };

    const csv = buildPrettyCsvContent(sheet);
    assert.ok(csv.startsWith("\uFEFF"), "CSV should start with UTF-8 BOM");
    assert.ok(csv.includes("YO TE LLEVO — Reporte de Ventas"));
    assert.ok(csv.includes("Cliente;Importe;Estado"));
    assert.ok(csv.includes("María Gómez;"));
    assert.ok(csv.includes("'=EVIL();"), "Formula cell should be neutralized");
    assert.ok(csv.includes("TOTALES;"));
  });

  it("builds a multi-sheet styled XLSX workbook with styles, merges, widths and autofilter", () => {
    const sheet: ExportSheetConfig<{ trip: string; income: number; status: string }> = {
      name: "Rentabilidad",
      title: "Reporte Financiero",
      subtitle: "Moneda: ARS",
      generatedAt: new Date(2026, 7, 15, 14, 30),
      kpis: [
        { label: "Ingresos", value: "$ 120.000", tone: "success" },
        { label: "Viajes", value: "1", tone: "info" },
      ],
      columns: [
        { key: "trip", header: "Viaje" },
        { key: "income", header: "Ingresos (ARS)", format: "currency_ars_int" },
        {
          key: "status",
          header: "Estado",
          tone: (v) => (v === "Activo" ? "success" : "neutral"),
        },
      ],
      rows: [{ trip: "Bariloche Invierno", income: 120000, status: "Activo" }],
      totalsRow: { trip: "TOTALES", income: 120000, status: "" },
    };

    const wb = buildStyledWorkbook([sheet]);
    assert.deepEqual(wb.SheetNames, ["Rentabilidad"]);

    const ws = wb.Sheets["Rentabilidad"];
    assert.ok(ws["A1"]?.v?.toString().includes("YO TE LLEVO"));
    assert.equal(ws["A1"]?.s?.fill?.fgColor?.rgb, "BE185D");
    assert.ok(Array.isArray(ws["!merges"]) && ws["!merges"].length >= 2);
    assert.ok(Array.isArray(ws["!cols"]) && ws["!cols"].length === 3);
    assert.ok(ws["!autofilter"]?.ref, "Autofilter should be enabled on table range");

    // Verify workbook serializes cleanly to binary XLSX buffer
    const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
    assert.ok(Buffer.isBuffer(buf) && buf.length > 500);
  });
});
