import { jsPDF } from 'jspdf';
import type { CustomLayoutConfig } from './types';
import type { Cell, Floor, VehicleSectionType } from './layouts';
import {
  VEHICLE_SECTION_MAP,
  VEHICLE_SECTIONS,
  analyzeVehicleLayout,
  getRowDominantSection,
  getSeatPositionTag,
  unflattenGrid,
} from './vehicle-layout-utils';

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return [
    Number.isNaN(r) ? 100 : r,
    Number.isNaN(g) ? 100 : g,
    Number.isNaN(b) ? 100 : b,
  ];
}

function formatSeatRanges(nums: number[]): string {
  if (nums.length === 0) return '—';
  const sorted = [...new Set(nums)].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let prev = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === prev + 1) {
      prev = sorted[i];
    } else {
      ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
      start = sorted[i];
      prev = sorted[i];
    }
  }
  ranges.push(start === prev ? `${start}` : `${start}–${prev}`);
  return ranges.join(', ');
}

const SPECIAL_PDF_LABELS: Record<string, { label: string; bg: string; text: string }> = {
  chofer: { label: 'CHOFER', bg: '#E2E8F0', text: '#1E293B' },
  puerta: { label: 'PUERTA', bg: '#DCFCE7', text: '#166534' },
  baño: { label: 'BAÑO', bg: '#E0F2FE', text: '#075985' },
  escalera: { label: 'ESCAL.', bg: '#F1F5F9', text: '#334155' },
  cafetera: { label: 'CAFÉ', bg: '#FEF3C7', text: '#92400E' },
  guia: { label: 'GUÍA', bg: '#F3E8FF', text: '#6B21A8' },
  tv: { label: 'TV', bg: '#E2E8F0', text: '#0F172A' },
  mesa: { label: 'MESA', bg: '#FFEDD5', text: '#9A3412' },
  equipaje: { label: 'EQUIP.', bg: '#F1F5F9', text: '#475569' },
  cabina: { label: 'CABINA', bg: '#E2E8F0', text: '#1E293B' },
};

interface RowGroup {
  type: 'service' | 'section';
  section: VehicleSectionType | 'unassigned' | 'service';
  rows: { rowIndex: number; cells: Cell[] }[];
  seatNumbers: number[];
}

function buildFloorRowGroups(floor: Floor): RowGroup[] {
  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  const groups: RowGroup[] = [];

  for (let r = 0; r < grid.length; r++) {
    const cells = grid[r];
    const dominant = getRowDominantSection(cells);
    const seatNums = cells
      .filter((c): c is Extract<Cell, { type: 'seat' }> => c.type === 'seat')
      .map((c) => (typeof c.number === 'number' ? c.number : null))
      .filter((n): n is number => n !== null);

    const isService = dominant === 'service';
    const last = groups[groups.length - 1];

    if (last && last.section === dominant) {
      last.rows.push({ rowIndex: r, cells });
      last.seatNumbers.push(...seatNums);
    } else {
      groups.push({
        type: isService ? 'service' : 'section',
        section: dominant,
        rows: [{ rowIndex: r, cells }],
        seatNumbers: [...seatNums],
      });
    }
  }

  return groups;
}

/**
 * Generates a vector top-down architectural PDF blueprint of a vehicle layout
 * with clearly separated seat sections, front windshield, aisle markings, and summary legend.
 */
export function buildVehiclePdfDocument(
  config: CustomLayoutConfig,
  brandName = 'YO TE LLEVO'
): jsPDF {
  const analysis = analyzeVehicleLayout(config.layout);
  const floorEntries = Object.entries(config.layout.floors || {});
  const floorCount = Math.max(1, floorEntries.length);

  // Use landscape for multi-floor vehicles (2+ floors side by side), portrait for single floor
  const orientation: 'landscape' | 'portrait' = floorCount >= 2 ? 'landscape' : 'portrait';
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });

  const pageW = doc.internal.pageSize.getWidth();
  const pageH = doc.internal.pageSize.getHeight();
  const margin = 12;

  // --- Header Band ---
  doc.setFillColor(24, 24, 32);
  doc.rect(0, 0, pageW, 24, 'F');

  // Subtle accent line under header
  doc.setFillColor(219, 39, 119);
  doc.rect(0, 24, pageW, 1.2, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`${brandName}  ·  PLANO SUPERIOR DE VEHÍCULO`, margin, 10.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(226, 232, 240);
  const subtitle = `${config.name || 'Vehículo sin nombre'}   |   ${analysis.totalSeats} plazas   |   ${floorCount} ${floorCount === 1 ? 'piso' : 'pisos'}`;
  doc.text(subtitle, margin, 18);

  const dateStr = new Date().toLocaleDateString('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
  doc.setFontSize(8.5);
  doc.setTextColor(180, 190, 205);
  doc.text(`Vista desde arriba · Generado ${dateStr}`, pageW - margin, 18, { align: 'right' });

  // --- Reserve bottom area for Section Legend ---
  const legendHeight = 28;
  const contentTop = 30;
  const contentBottom = pageH - legendHeight - 6;
  const availableH = Math.max(80, contentBottom - contentTop);
  const contentW = pageW - margin * 2;

  // Layout floors side-by-side (up to 3 per row; typically 1 or 2)
  const floorsPerRow = Math.min(floorCount, orientation === 'landscape' ? 3 : 1);
  const floorGap = 10;
  const floorSlotW = (contentW - floorGap * (floorsPerRow - 1)) / floorsPerRow;

  floorEntries.forEach(([floorKey, floor], idx) => {
    const colSlot = idx % floorsPerRow;
    if (idx > 0 && colSlot === 0) {
      doc.addPage();
    }

    const slotX = margin + colSlot * (floorSlotW + floorGap);
    const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
    const cols = Math.max(1, floor.grid.cols || grid[0]?.length || 4);
    const rowGroups = buildFloorRowGroups(floor);

    // Floor title above chassis
    const floorSeatCount = analysis.perFloorSeats[floorKey] || 0;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(30, 41, 59);
    doc.text(
      `${floor.name || `Piso ${idx + 1}`} (${floorSeatCount} plazas)`,
      slotX + floorSlotW / 2,
      contentTop + 4,
      { align: 'center' }
    );

    const chassisTop = contentTop + 7.5;
    const chassisMaxH = availableH - 8;

    // Compute section banners count and vertical budget so everything fits cleanly inside chassis
    const sectionGroupCount = rowGroups.filter((g) => g.type === 'section').length;
    const totalGridRows = Math.max(1, grid.length);

    const windshieldH = 9;
    const rearBumperH = 4;
    const chassisPadX = 6;
    const chassisPadY = 4;
    const bannerH = 5.6;
    const groupGap = 2.6;
    const cellGap = 1.4;

    const fixedOverhead =
      windshieldH +
      rearBumperH +
      chassisPadY * 2 +
      sectionGroupCount * (bannerH + 2.2) +
      Math.max(0, rowGroups.length - 1) * groupGap;

    const maxChassisW = Math.min(floorSlotW, orientation === 'portrait' ? 128 : floorSlotW);
    const innerMaxW = maxChassisW - chassisPadX * 2 - 4;
    const cellWByWidth = (innerMaxW - cellGap * (cols - 1)) / cols;
    const cellHByHeight =
      (chassisMaxH - fixedOverhead - cellGap * Math.max(0, totalGridRows - 1)) / totalGridRows;

    const cellSize = Math.max(5.5, Math.min(14.5, cellWByWidth, cellHByHeight));
    const cellW = Math.min(cellSize * 1.15, cellWByWidth);
    const cellH = cellSize;

    const gridPixelW = cols * cellW + (cols - 1) * cellGap;
    const chassisW = gridPixelW + chassisPadX * 2 + 4;
    const chassisX = slotX + (floorSlotW - chassisW) / 2;

    // Calculate actual needed height
    let computedBodyH = 0;
    rowGroups.forEach((group, gIdx) => {
      if (gIdx > 0) computedBodyH += groupGap;
      if (group.type === 'section') computedBodyH += bannerH + 2.2;
      computedBodyH += group.rows.length * cellH + Math.max(0, group.rows.length - 1) * cellGap + 2;
    });
    const chassisH = Math.min(
      chassisMaxH,
      windshieldH + rearBumperH + chassisPadY * 2 + computedBodyH
    );

    // --- Draw Top-Down Vehicle Chassis ---
    // Side mirrors near front
    doc.setFillColor(100, 116, 139);
    doc.roundedRect(chassisX - 2.2, chassisTop + 4, 2.2, 5, 0.8, 0.8, 'F');
    doc.roundedRect(chassisX + chassisW, chassisTop + 4, 2.2, 5, 0.8, 0.8, 'F');

    // Main outer body
    doc.setFillColor(248, 250, 252);
    doc.setDrawColor(71, 85, 105);
    doc.setLineWidth(0.7);
    doc.roundedRect(chassisX, chassisTop, chassisW, chassisH, 6, 6, 'FD');

    // Front Windshield Hood
    doc.setFillColor(226, 232, 240);
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.35);
    doc.roundedRect(chassisX + 3, chassisTop + 1.8, chassisW - 6, windshieldH - 1.5, 3.5, 3.5, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.5);
    doc.setTextColor(71, 85, 105);
    doc.text('FRENTE / PARABRISAS', chassisX + chassisW / 2, chassisTop + 6.5, { align: 'center' });

    // Side window lines along left and right chassis walls
    doc.setDrawColor(148, 163, 184);
    doc.setLineWidth(0.6);
    doc.line(
      chassisX + 1.1,
      chassisTop + windshieldH + 3,
      chassisX + 1.1,
      chassisTop + chassisH - rearBumperH - 3
    );
    doc.line(
      chassisX + chassisW - 1.1,
      chassisTop + windshieldH + 3,
      chassisX + chassisW - 1.1,
      chassisTop + chassisH - rearBumperH - 3
    );

    // --- Draw Separated Section Groups ---
    let cursorY = chassisTop + windshieldH + chassisPadY;
    const gridStartX = chassisX + (chassisW - gridPixelW) / 2;

    rowGroups.forEach((group, gIdx) => {
      if (gIdx > 0) {
        cursorY += groupGap;
      }

      const groupRowsH =
        group.rows.length * cellH + Math.max(0, group.rows.length - 1) * cellGap;

      if (group.type === 'section') {
        const meta =
          group.section !== 'unassigned' && group.section !== 'service'
            ? VEHICLE_SECTION_MAP[group.section]
            : null;
        const bgRgb = hexToRgb(meta ? meta.hexBg : '#F1F5F9');
        const borderRgb = hexToRgb(meta ? meta.hexBorder : '#94A3B8');
        const bannerRgb = hexToRgb(meta ? meta.hexBanner : '#475569');

        const sectionBoxH = bannerH + 2.2 + groupRowsH + 2;

        // Tinted section enclosure box
        doc.setFillColor(bgRgb[0], bgRgb[1], bgRgb[2]);
        doc.setDrawColor(borderRgb[0], borderRgb[1], borderRgb[2]);
        doc.setLineWidth(0.35);
        doc.roundedRect(
          gridStartX - 2,
          cursorY,
          gridPixelW + 4,
          sectionBoxH,
          2,
          2,
          'FD'
        );

        // Section Header Banner
        doc.setFillColor(bannerRgb[0], bannerRgb[1], bannerRgb[2]);
        doc.roundedRect(gridStartX - 2, cursorY, gridPixelW + 4, bannerH, 1.8, 1.8, 'F');
        // Square off bottom corners of banner
        doc.rect(gridStartX - 2, cursorY + bannerH - 1.8, gridPixelW + 4, 1.8, 'F');

        const sectionTitle = meta ? meta.label.toUpperCase() : 'SECCIÓN GENERAL';
        const rangeText = formatSeatRanges(group.seatNumbers);
        const headerLabel = `${sectionTitle} · ${group.seatNumbers.length} plazas (${rangeText})`;

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(6.2);
        doc.setTextColor(255, 255, 255);
        doc.text(headerLabel, gridStartX + gridPixelW / 2, cursorY + 3.9, {
          align: 'center',
          maxWidth: gridPixelW + 2,
        });

        cursorY += bannerH + 1.8;
      }

      // Draw rows inside this group
      group.rows.forEach(({ rowIndex, cells }, rIdx) => {
        const rowY = cursorY + rIdx * (cellH + cellGap);

        cells.forEach((cell, colIndex) => {
          const cellX = gridStartX + colIndex * (cellW + cellGap);

          if (cell.type === 'empty') {
            return;
          }

          if (cell.type === 'pasillo') {
            doc.setFillColor(226, 232, 240);
            doc.rect(cellX + cellW * 0.25, rowY, cellW * 0.5, cellH, 'F');
            return;
          }

          if (cell.type === 'seat') {
            const seatMeta = cell.section ? VEHICLE_SECTION_MAP[cell.section] : null;
            const fillRgb = hexToRgb(seatMeta ? seatMeta.hexBg : '#FFFFFF');
            const strokeRgb = hexToRgb(seatMeta ? seatMeta.hexBorder : '#64748B');
            const textRgb = hexToRgb(seatMeta ? seatMeta.hexText : '#0F172A');

            // Top-down seat body
            doc.setFillColor(255, 255, 255);
            doc.setDrawColor(strokeRgb[0], strokeRgb[1], strokeRgb[2]);
            doc.setLineWidth(0.35);
            doc.roundedRect(cellX, rowY, cellW, cellH, 1.4, 1.4, 'FD');

            // Cushion tint
            doc.setFillColor(fillRgb[0], fillRgb[1], fillRgb[2]);
            doc.roundedRect(cellX + 0.4, rowY + 0.4, cellW - 0.8, cellH - 2.1, 1, 1, 'F');

            // Top-down backrest bar along bottom edge (since top = front)
            doc.setFillColor(strokeRgb[0], strokeRgb[1], strokeRgb[2]);
            doc.roundedRect(cellX + 0.7, rowY + cellH - 1.8, cellW - 1.4, 1.3, 0.5, 0.5, 'F');

            // Seat number
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(Math.min(8.5, Math.max(5.5, cellH * 0.62)));
            doc.setTextColor(textRgb[0], textRgb[1], textRgb[2]);
            doc.text(
              cell.number ? String(cell.number) : '?',
              cellX + cellW / 2,
              rowY + cellH * 0.54,
              { align: 'center' }
            );

            // Tiny V / P position indicator (Ventanilla / Pasillo)
            const posTag = getSeatPositionTag(grid, rowIndex, colIndex);
            if (posTag && cellH >= 7.5) {
              doc.setFont('helvetica', 'normal');
              doc.setFontSize(4.2);
              doc.setTextColor(100, 116, 139);
              doc.text(posTag, cellX + cellW - 1.1, rowY + 2.1, { align: 'right' });
            }
            return;
          }

          // Special vehicle cells (Chofer, Baño, Escalera, Puerta, Cafetera, Guía, TV, Mesa, Equipaje)
          const spec = SPECIAL_PDF_LABELS[cell.type] || {
            label: cell.type.toUpperCase().slice(0, 6),
            bg: '#E2E8F0',
            text: '#334155',
          };
          const sBg = hexToRgb(spec.bg);
          const sText = hexToRgb(spec.text);
          doc.setFillColor(sBg[0], sBg[1], sBg[2]);
          doc.setDrawColor(148, 163, 184);
          doc.setLineWidth(0.25);
          doc.roundedRect(cellX, rowY, cellW, cellH, 1.2, 1.2, 'FD');
          doc.setFont('helvetica', 'bold');
          doc.setFontSize(Math.min(5.6, Math.max(4.2, cellW * 0.36)));
          doc.setTextColor(sText[0], sText[1], sText[2]);
          doc.text(spec.label, cellX + cellW / 2, rowY + cellH * 0.58, {
            align: 'center',
            maxWidth: cellW - 1,
          });
        });
      });

      cursorY += groupRowsH + (group.type === 'section' ? 2.4 : 1);
    });

    // Rear bumper label
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(148, 163, 184);
    doc.text('PARTE TRASERA', chassisX + chassisW / 2, chassisTop + chassisH - 1.5, {
      align: 'center',
    });
  });

  // --- Bottom Legend & Section Breakdown Card ---
  const legendY = pageH - legendHeight - 3;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(203, 213, 225);
  doc.setLineWidth(0.35);
  doc.roundedRect(margin, legendY, contentW, legendHeight, 2.5, 2.5, 'FD');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8);
  doc.setTextColor(30, 41, 59);
  doc.text('RESUMEN DE SECCIONES Y REFERENCIAS', margin + 4, legendY + 5.5);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7);
  doc.setTextColor(100, 116, 139);
  doc.text('V = Ventanilla   ·   P = Pasillo', pageW - margin - 4, legendY + 5.5, {
    align: 'right',
  });

  // Collect exact seat numbers per section across all floors
  const seatNumsBySection: Record<string, number[]> = {};
  for (const floor of Object.values(config.layout.floors || {})) {
    for (const cell of floor.grid.gridData || []) {
      if (cell.type === 'seat') {
        const key = cell.section || 'unassigned';
        if (!seatNumsBySection[key]) seatNumsBySection[key] = [];
        if (typeof cell.number === 'number') seatNumsBySection[key].push(cell.number);
      }
    }
  }

  const legendItems: { label: string; color: string; count: number; ranges: string }[] = [];
  for (const sec of VEHICLE_SECTIONS) {
    const count = analysis.sectionCounts[sec.id];
    if (count > 0) {
      legendItems.push({
        label: sec.label,
        color: sec.hexBanner,
        count,
        ranges: formatSeatRanges(seatNumsBySection[sec.id] || []),
      });
    }
  }
  if (analysis.sectionCounts.unassigned > 0) {
    legendItems.push({
      label: 'Sección General',
      color: '#64748B',
      count: analysis.sectionCounts.unassigned,
      ranges: formatSeatRanges(seatNumsBySection['unassigned'] || []),
    });
  }

  if (legendItems.length === 0) {
    doc.setFontSize(7.5);
    doc.setTextColor(100, 116, 139);
    doc.text('Sin asientos definidos aún en este plano.', margin + 4, legendY + 13);
  } else {
    const colsLegend = Math.min(3, legendItems.length);
    const colW = (contentW - 8) / colsLegend;
    legendItems.forEach((item, i) => {
      const col = i % colsLegend;
      const row = Math.floor(i / colsLegend);
      const lx = margin + 4 + col * colW;
      const ly = legendY + 11.5 + row * 7.5;
      const rgb = hexToRgb(item.color);

      doc.setFillColor(rgb[0], rgb[1], rgb[2]);
      doc.roundedRect(lx, ly - 2.8, 3.4, 3.4, 0.8, 0.8, 'F');

      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(30, 41, 59);
      doc.text(`${item.label}: ${item.count} plazas`, lx + 5, ly);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(6.6);
      doc.setTextColor(100, 116, 139);
      doc.text(`Asientos: ${item.ranges}`, lx + 5, ly + 3.4, { maxWidth: colW - 8 });
    });
  }

  return doc;
}

export function downloadVehicleLayoutPdf(
  config: CustomLayoutConfig,
  brandName = 'YO TE LLEVO'
): void {
  const doc = buildVehiclePdfDocument(config, brandName);
  const slug = (config.name || 'vehiculo')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_|_$/g, '');
  doc.save(`plano_${slug || 'vehiculo'}.pdf`);
}
