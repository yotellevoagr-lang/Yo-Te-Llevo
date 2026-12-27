import type { Cell, Floor, Layout, VehicleSectionType, SpecialCellType } from './layouts';

export type VehicleToolType =
  | 'seat'
  | 'pasillo'
  | 'chofer'
  | 'puerta'
  | 'baño'
  | 'escalera'
  | 'cafetera'
  | 'guia'
  | 'tv'
  | 'mesa'
  | 'equipaje'
  | 'empty'
  | 'edit_number';

export type RenumberMode = 'row-ltr' | 'zigzag' | 'col-ttb';

export interface VehicleSectionMeta {
  id: VehicleSectionType;
  label: string;
  shortLabel: string;
  description: string;
  /** Hex colors used in PDF export and miniature SVG */
  hexBg: string;
  hexBorder: string;
  hexText: string;
  hexBanner: string;
  /** Tailwind classes for light & dark mode UI */
  cellClass: string;
  bandClass: string;
  dotClass: string;
  activeButtonClass: string;
}

export const VEHICLE_SECTIONS: VehicleSectionMeta[] = [
  {
    id: 'cama',
    label: 'Butaca Cama',
    shortLabel: 'Cama',
    description: 'Asientos reclinables 160°–180° (usualmente planta baja)',
    hexBg: '#FCE7F3',
    hexBorder: '#DB2777',
    hexText: '#9D174D',
    hexBanner: '#BE185D',
    cellClass:
      'bg-pink-100/90 dark:bg-pink-950/65 border-pink-500/80 text-pink-950 dark:text-pink-100',
    bandClass: 'bg-pink-50/80 dark:bg-pink-950/35 border-pink-300/80 dark:border-pink-800/70 text-pink-900 dark:text-pink-200',
    dotClass: 'bg-pink-600',
    activeButtonClass: 'bg-pink-600 text-white border-pink-600',
  },
  {
    id: 'semicama',
    label: 'Butaca Semicama',
    shortLabel: 'Semicama',
    description: 'Asientos estándar reclinables con apoyapiés',
    hexBg: '#EDE9FE',
    hexBorder: '#7C3AED',
    hexText: '#5B21B6',
    hexBanner: '#6D28D9',
    cellClass:
      'bg-violet-100/90 dark:bg-violet-950/65 border-violet-500/80 text-violet-950 dark:text-violet-100',
    bandClass: 'bg-violet-50/80 dark:bg-violet-950/35 border-violet-300/80 dark:border-violet-800/70 text-violet-900 dark:text-violet-200',
    dotClass: 'bg-violet-600',
    activeButtonClass: 'bg-violet-600 text-white border-violet-600',
  },
  {
    id: 'panoramica',
    label: 'Zona Panorámica',
    shortLabel: 'Panorámica',
    description: 'Primeras filas con vista frontal panorámica',
    hexBg: '#DBEAFE',
    hexBorder: '#2563EB',
    hexText: '#1E40AF',
    hexBanner: '#1D4ED8',
    cellClass:
      'bg-blue-100/90 dark:bg-blue-950/65 border-blue-500/80 text-blue-950 dark:text-blue-100',
    bandClass: 'bg-blue-50/80 dark:bg-blue-950/35 border-blue-300/80 dark:border-blue-800/70 text-blue-900 dark:text-blue-200',
    dotClass: 'bg-blue-600',
    activeButtonClass: 'bg-blue-600 text-white border-blue-600',
  },
  {
    id: 'cafetera',
    label: 'Sección Cafetera',
    shortLabel: 'Cafetera',
    description: 'Sector cercano al bar / cafetera o área de servicio',
    hexBg: '#FEF3C7',
    hexBorder: '#D97706',
    hexText: '#92400E',
    hexBanner: '#B45309',
    cellClass:
      'bg-amber-100/90 dark:bg-amber-950/65 border-amber-500/80 text-amber-950 dark:text-amber-100',
    bandClass: 'bg-amber-50/80 dark:bg-amber-950/35 border-amber-300/80 dark:border-amber-800/70 text-amber-900 dark:text-amber-200',
    dotClass: 'bg-amber-600',
    activeButtonClass: 'bg-amber-600 text-white border-amber-600',
  },
  {
    id: 'accesible',
    label: 'Accesible / Prioridad',
    shortLabel: 'Accesible',
    description: 'Plazas reservadas para movilidad reducida o prioridad',
    hexBg: '#D1FAE5',
    hexBorder: '#059669',
    hexText: '#065F46',
    hexBanner: '#047857',
    cellClass:
      'bg-emerald-100/90 dark:bg-emerald-950/65 border-emerald-500/80 text-emerald-950 dark:text-emerald-100',
    bandClass: 'bg-emerald-50/80 dark:bg-emerald-950/35 border-emerald-300/80 dark:border-emerald-800/70 text-emerald-900 dark:text-emerald-200',
    dotClass: 'bg-emerald-600',
    activeButtonClass: 'bg-emerald-600 text-white border-emerald-600',
  },
  {
    id: 'vip',
    label: 'VIP / Ejecutivo',
    shortLabel: 'VIP',
    description: 'Sector preferencial con mayor espacio individual',
    hexBg: '#FFE4E6',
    hexBorder: '#E11D48',
    hexText: '#9F1239',
    hexBanner: '#BE123C',
    cellClass:
      'bg-rose-100/90 dark:bg-rose-950/65 border-rose-500/80 text-rose-950 dark:text-rose-100',
    bandClass: 'bg-rose-50/80 dark:bg-rose-950/35 border-rose-300/80 dark:border-rose-800/70 text-rose-900 dark:text-rose-200',
    dotClass: 'bg-rose-600',
    activeButtonClass: 'bg-rose-600 text-white border-rose-600',
  },
];

export const VEHICLE_SECTION_MAP: Record<VehicleSectionType, VehicleSectionMeta> =
  VEHICLE_SECTIONS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<VehicleSectionType, VehicleSectionMeta>);

/**
 * Theme-safe inline CSS styles for section dots, buttons, bands, and seats.
 * Uses CSS color-mix with hex tokens so colors render reliably in both Light & Dark modes
 * regardless of Tailwind class purging in src/lib.
 */
export function getSectionChipStyles(sectionId: VehicleSectionType, isActive: boolean) {
  const meta = VEHICLE_SECTION_MAP[sectionId];
  if (isActive) {
    return {
      backgroundColor: meta.hexBanner,
      borderColor: meta.hexBanner,
      color: '#FFFFFF',
    };
  }
  return {
    borderColor: `color-mix(in srgb, ${meta.hexBorder} 40%, transparent)`,
  };
}

export function getSectionBandStyles(sectionId: VehicleSectionType) {
  const meta = VEHICLE_SECTION_MAP[sectionId];
  return {
    backgroundColor: `color-mix(in srgb, ${meta.hexBorder} 14%, transparent)`,
    borderColor: `color-mix(in srgb, ${meta.hexBorder} 45%, transparent)`,
    color: meta.hexBanner,
  };
}

export function getSectionSeatStyles(sectionId: VehicleSectionType) {
  const meta = VEHICLE_SECTION_MAP[sectionId];
  return {
    backgroundColor: `color-mix(in srgb, ${meta.hexBorder} 16%, hsl(var(--card)))`,
    borderColor: meta.hexBorder,
  };
}

export const EMPTY_CELL: Cell = { type: 'empty' };

export function cloneLayout(layout: Layout): Layout {
  return JSON.parse(JSON.stringify(layout)) as Layout;
}

export function flattenGrid(grid: Cell[][]): Cell[] {
  return grid.flat();
}

export function unflattenGrid(gridData: Cell[], cols: number): Cell[][] {
  if (!cols || cols <= 0 || !Array.isArray(gridData)) return [];
  const rows: Cell[][] = [];
  for (let i = 0; i < gridData.length; i += cols) {
    const slice = gridData.slice(i, i + cols);
    while (slice.length < cols) {
      slice.push({ type: 'empty' });
    }
    rows.push(slice);
  }
  return rows;
}

export function createEmptyGrid(rows: number, cols: number): Cell[][] {
  return Array.from({ length: Math.max(1, rows) }, () =>
    Array.from({ length: Math.max(1, cols) }, () => ({ type: 'empty' as const }))
  );
}

export function resizeFloorGrid(floor: Floor, newRows: number, newCols: number): Floor {
  const safeRows = Math.max(1, Math.min(30, Math.floor(newRows)));
  const safeCols = Math.max(1, Math.min(10, Math.floor(newCols)));
  const oldGrid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  const nextGrid = Array.from({ length: safeRows }, (_, r) =>
    Array.from({ length: safeCols }, (_, c) =>
      oldGrid[r]?.[c] ? { ...oldGrid[r][c] } : { type: 'empty' as const }
    )
  );
  return {
    ...floor,
    grid: {
      gridData: flattenGrid(nextGrid),
      cols: safeCols,
    },
  };
}

export function insertRowInFloor(floor: Floor, atIndex: number): Floor {
  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  const cols = floor.grid.cols || grid[0]?.length || 4;
  if (grid.length >= 30) return floor;
  const clamped = Math.max(0, Math.min(grid.length, atIndex));
  const newRow: Cell[] = Array.from({ length: cols }, (_, c) => {
    // Preserve vertical aisle column if adjacent row has a pasillo at this column
    const refRow = grid[Math.min(clamped, grid.length - 1)] || grid[clamped - 1];
    if (refRow?.[c]?.type === 'pasillo') {
      return { type: 'pasillo' };
    }
    return { type: 'empty' };
  });
  const nextGrid = [...grid.slice(0, clamped), newRow, ...grid.slice(clamped)];
  return {
    ...floor,
    grid: {
      gridData: flattenGrid(nextGrid),
      cols,
    },
  };
}

export function removeRowInFloor(floor: Floor, rowIndex: number): Floor {
  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  if (grid.length <= 1 || rowIndex < 0 || rowIndex >= grid.length) return floor;
  const nextGrid = grid.filter((_, i) => i !== rowIndex);
  return {
    ...floor,
    grid: {
      gridData: flattenGrid(nextGrid),
      cols: floor.grid.cols,
    },
  };
}

export function insertColInFloor(floor: Floor, atIndex: number): Floor {
  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  const cols = floor.grid.cols || grid[0]?.length || 4;
  if (cols >= 10) return floor;
  const clamped = Math.max(0, Math.min(cols, atIndex));
  const nextGrid = grid.map((row) => [
    ...row.slice(0, clamped),
    { type: 'empty' as const },
    ...row.slice(clamped),
  ]);
  return {
    ...floor,
    grid: {
      gridData: flattenGrid(nextGrid),
      cols: cols + 1,
    },
  };
}

export function removeColInFloor(floor: Floor, colIndex: number): Floor {
  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  const cols = floor.grid.cols || grid[0]?.length || 4;
  if (cols <= 1 || colIndex < 0 || colIndex >= cols) return floor;
  const nextGrid = grid.map((row) => row.filter((_, c) => c !== colIndex));
  return {
    ...floor,
    grid: {
      gridData: flattenGrid(nextGrid),
      cols: cols - 1,
    },
  };
}

export function getNextAvailableSeatNumber(layout: Layout): number {
  const used = new Set<number>();
  for (const floor of Object.values(layout.floors)) {
    for (const cell of floor.grid.gridData) {
      if (cell.type === 'seat' && typeof cell.number === 'number' && cell.number > 0) {
        used.add(cell.number);
      }
    }
  }
  let candidate = 1;
  while (used.has(candidate)) {
    candidate++;
  }
  return candidate;
}

export function applyToolToCell(
  layout: Layout,
  floorKey: string,
  row: number,
  col: number,
  tool: Exclude<VehicleToolType, 'edit_number'>,
  defaultSection?: VehicleSectionType | null
): Layout {
  const floor = layout.floors[floorKey];
  if (!floor) return layout;

  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  if (!grid[row] || !grid[row][col]) return layout;

  const current = grid[row][col];
  // Avoid creating unnecessary history states if cell already matches
  if (tool === 'seat' && current.type === 'seat') {
    return layout;
  }
  if (tool !== 'seat' && current.type === tool) {
    return layout;
  }

  const next = cloneLayout(layout);
  const nextGrid = unflattenGrid(next.floors[floorKey].grid.gridData, next.floors[floorKey].grid.cols);

  if (tool === 'seat') {
    const nextNumber = getNextAvailableSeatNumber(next);
    const nextCell: Cell = defaultSection
      ? { type: 'seat', number: nextNumber, section: defaultSection }
      : { type: 'seat', number: nextNumber };
    nextGrid[row][col] = nextCell;
  } else {
    nextGrid[row][col] = { type: tool as SpecialCellType };
  }

  next.floors[floorKey].grid = {
    gridData: flattenGrid(nextGrid),
    cols: next.floors[floorKey].grid.cols,
  };
  return next;
}

/**
 * Overlay Section Layer: paints ONLY the `section` metadata onto targeted seat cells
 * (never changes seat numbers or converts special elements like aisles/driver/bathroom).
 */
export function applySectionToCell(
  layout: Layout,
  floorKey: string,
  row: number,
  col: number,
  section: VehicleSectionType | null
): Layout {
  const floor = layout.floors[floorKey];
  if (!floor) return layout;

  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  const current = grid[row]?.[col];
  if (!current || current.type !== 'seat') return layout;

  const currentSection = current.section ?? null;
  if (currentSection === section) return layout;

  const next = cloneLayout(layout);
  const nextGrid = unflattenGrid(next.floors[floorKey].grid.gridData, next.floors[floorKey].grid.cols);
  const target = nextGrid[row][col];
  if (target.type === 'seat') {
    if (section) {
      target.section = section;
    } else {
      delete target.section;
    }
  }
  next.floors[floorKey].grid = {
    gridData: flattenGrid(nextGrid),
    cols: next.floors[floorKey].grid.cols,
  };
  return next;
}

/**
 * 1-tap row section painting: assigns a section to ALL seats in a specific row.
 */
export function applySectionToRow(
  layout: Layout,
  floorKey: string,
  rowIndex: number,
  section: VehicleSectionType | null
): Layout {
  const floor = layout.floors[floorKey];
  if (!floor) return layout;

  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  if (!grid[rowIndex]) return layout;

  const hasSeatInRow = grid[rowIndex].some((c) => c.type === 'seat');
  if (!hasSeatInRow) return layout;

  const next = cloneLayout(layout);
  const nextGrid = unflattenGrid(next.floors[floorKey].grid.gridData, next.floors[floorKey].grid.cols);

  for (let c = 0; c < nextGrid[rowIndex].length; c++) {
    const cell = nextGrid[rowIndex][c];
    if (cell.type === 'seat') {
      if (section) {
        cell.section = section;
      } else {
        delete cell.section;
      }
    }
  }

  next.floors[floorKey].grid = {
    gridData: flattenGrid(nextGrid),
    cols: next.floors[floorKey].grid.cols,
  };
  return next;
}

export function updateSeatNumber(
  layout: Layout,
  floorKey: string,
  row: number,
  col: number,
  newNumber: number | ''
): Layout {
  const floor = layout.floors[floorKey];
  if (!floor) return layout;

  const next = cloneLayout(layout);
  const nextGrid = unflattenGrid(next.floors[floorKey].grid.gridData, next.floors[floorKey].grid.cols);
  const cell = nextGrid[row]?.[col];
  if (!cell || cell.type !== 'seat') return layout;

  cell.number = newNumber === '' ? '' : Math.max(1, Math.floor(newNumber));
  next.floors[floorKey].grid = {
    gridData: flattenGrid(nextGrid),
    cols: next.floors[floorKey].grid.cols,
  };
  return next;
}

export function renumberSeats(
  layout: Layout,
  mode: RenumberMode = 'row-ltr',
  startAt = 1
): Layout {
  const next = cloneLayout(layout);
  let counter = Math.max(1, Math.floor(startAt));

  for (const floorKey of Object.keys(next.floors)) {
    const floor = next.floors[floorKey];
    const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
    const numRows = grid.length;
    const numCols = floor.grid.cols;

    if (mode === 'col-ttb') {
      for (let c = 0; c < numCols; c++) {
        for (let r = 0; r < numRows; r++) {
          const cell = grid[r]?.[c];
          if (cell && cell.type === 'seat') {
            cell.number = counter++;
          }
        }
      }
    } else {
      for (let r = 0; r < numRows; r++) {
        const reverse = mode === 'zigzag' && r % 2 === 1;
        for (let i = 0; i < numCols; i++) {
          const c = reverse ? numCols - 1 - i : i;
          const cell = grid[r]?.[c];
          if (cell && cell.type === 'seat') {
            cell.number = counter++;
          }
        }
      }
    }

    next.floors[floorKey].grid = {
      gridData: flattenGrid(grid),
      cols: numCols,
    };
  }

  return next;
}

export function getSeatPositionTag(
  grid: Cell[][],
  row: number,
  col: number
): 'V' | 'P' | null {
  const cell = grid[row]?.[col];
  if (!cell || cell.type !== 'seat') return null;
  const cols = grid[row].length;
  if (cols <= 2) return 'V';
  if (col === 0 || col === cols - 1) return 'V';
  const left = grid[row][col - 1];
  const right = grid[row][col + 1];
  if (left?.type === 'pasillo' || right?.type === 'pasillo') {
    return 'P';
  }
  return null;
}

export interface VehicleLayoutAnalysis {
  totalSeats: number;
  floorCount: number;
  perFloorSeats: Record<string, number>;
  sectionCounts: Record<VehicleSectionType | 'unassigned', number>;
  duplicateSeatNumbers: number[];
  unnumberedSeatsCount: number;
  missingNumbers: number[];
  usedSections: VehicleSectionType[];
}

export function analyzeVehicleLayout(layout: Layout): VehicleLayoutAnalysis {
  const perFloorSeats: Record<string, number> = {};
  const sectionCounts: Record<VehicleSectionType | 'unassigned', number> = {
    cama: 0,
    semicama: 0,
    panoramica: 0,
    cafetera: 0,
    accesible: 0,
    vip: 0,
    unassigned: 0,
  };
  const numberOccurrences = new Map<number, number>();
  let totalSeats = 0;
  let unnumberedSeatsCount = 0;

  for (const [floorKey, floor] of Object.entries(layout.floors || {})) {
    let floorSeats = 0;
    for (const cell of floor.grid.gridData || []) {
      if (cell.type === 'seat') {
        totalSeats++;
        floorSeats++;
        if (cell.section && cell.section in sectionCounts) {
          sectionCounts[cell.section]++;
        } else {
          sectionCounts.unassigned++;
        }
        if (typeof cell.number === 'number' && cell.number > 0) {
          numberOccurrences.set(cell.number, (numberOccurrences.get(cell.number) || 0) + 1);
        } else {
          unnumberedSeatsCount++;
        }
      }
    }
    perFloorSeats[floorKey] = floorSeats;
  }

  const duplicateSeatNumbers = Array.from(numberOccurrences.entries())
    .filter(([, count]) => count > 1)
    .map(([num]) => num)
    .sort((a, b) => a - b);

  const maxNumber = numberOccurrences.size > 0 ? Math.max(...numberOccurrences.keys()) : 0;
  const missingNumbers: number[] = [];
  for (let n = 1; n <= maxNumber; n++) {
    if (!numberOccurrences.has(n)) {
      missingNumbers.push(n);
    }
  }

  const usedSections = VEHICLE_SECTIONS.map((s) => s.id).filter(
    (id) => sectionCounts[id] > 0
  );

  return {
    totalSeats,
    floorCount: Object.keys(layout.floors || {}).length,
    perFloorSeats,
    sectionCounts,
    duplicateSeatNumbers,
    unnumberedSeatsCount,
    missingNumbers,
    usedSections,
  };
}

export interface FloorSectionBand {
  section: VehicleSectionType | 'unassigned';
  label: string;
  startRow: number;
  endRow: number;
  seatCount: number;
  seatNumbers: number[];
}

/**
 * Determines the dominant section of a row (for visual dividers and separated top-down PDF bands).
 */
export function getRowDominantSection(row: Cell[]): VehicleSectionType | 'unassigned' | 'service' {
  const counts = new Map<VehicleSectionType | 'unassigned', number>();
  let seatTotal = 0;
  for (const cell of row) {
    if (cell.type === 'seat') {
      seatTotal++;
      const key = cell.section ?? 'unassigned';
      counts.set(key, (counts.get(key) || 0) + 1);
    }
  }
  if (seatTotal === 0) return 'service';
  let best: VehicleSectionType | 'unassigned' = 'unassigned';
  let bestCount = -1;
  for (const [key, count] of counts.entries()) {
    if (count > bestCount) {
      best = key;
      bestCount = count;
    }
  }
  return best;
}

/**
 * Groups contiguous rows of a floor into distinct section bands for separated rendering
 * both in the editor and in the top-down architectural PDF export.
 */
export function extractFloorSectionBands(floor: Floor): FloorSectionBand[] {
  const grid = unflattenGrid(floor.grid.gridData, floor.grid.cols);
  const bands: FloorSectionBand[] = [];

  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    const rowSeats = row.filter((c): c is Extract<Cell, { type: 'seat' }> => c.type === 'seat');
    const dominant = getRowDominantSection(row);
    const seatNums = rowSeats
      .map((s) => (typeof s.number === 'number' ? s.number : null))
      .filter((n): n is number => n !== null);

    if (dominant === 'service') {
      // Service-only rows stay attached visually without breaking a band if no seats exist
      continue;
    }

    const last = bands[bands.length - 1];
    if (last && last.section === dominant && last.endRow === r - 1) {
      last.endRow = r;
      last.seatCount += rowSeats.length;
      last.seatNumbers.push(...seatNums);
    } else {
      const label =
        dominant === 'unassigned'
          ? 'Sección General'
          : VEHICLE_SECTION_MAP[dominant].label;
      bands.push({
        section: dominant,
        label,
        startRow: r,
        endRow: r,
        seatCount: rowSeats.length,
        seatNumbers: [...seatNums],
      });
    }
  }

  return bands;
}

export interface VehicleTemplate {
  id: string;
  name: string;
  subtitle: string;
  capacity: number;
  floorsCount: number;
  build: () => Layout;
}

function buildSeatRow(
  cols: number,
  aisleCol: number | null,
  counter: { n: number },
  section?: VehicleSectionType
): Cell[] {
  return Array.from({ length: cols }, (_, c) => {
    if (aisleCol !== null && c === aisleCol) {
      return { type: 'pasillo' as const };
    }
    const cell: Cell = section
      ? { type: 'seat', number: counter.n++, section }
      : { type: 'seat', number: counter.n++ };
    return cell;
  });
}

export const VEHICLE_TEMPLATES: VehicleTemplate[] = [
  {
    id: 'auto_suv_4',
    name: 'Auto / SUV (4 plazas)',
    subtitle: '1 piso · Chofer + 4 pasajeros',
    capacity: 4,
    floorsCount: 1,
    build: () => {
      const grid: Cell[][] = [
        [{ type: 'chofer' }, { type: 'pasillo' }, { type: 'seat', number: 1, section: 'panoramica' }],
        [
          { type: 'seat', number: 2, section: 'semicama' },
          { type: 'seat', number: 3, section: 'semicama' },
          { type: 'seat', number: 4, section: 'semicama' },
        ],
        [{ type: 'equipaje' }, { type: 'equipaje' }, { type: 'equipaje' }],
      ];
      return {
        floors: {
          floor_0: { name: 'Cabina', grid: { gridData: flattenGrid(grid), cols: 3 } },
        },
      };
    },
  },
  {
    id: 'combi_15',
    name: 'Combi / Sprinter (15 plazas)',
    subtitle: '1 piso · Traslados y miniturismo',
    capacity: 15,
    floorsCount: 1,
    build: () => {
      const c = { n: 1 };
      const grid: Cell[][] = [
        [{ type: 'chofer' }, { type: 'pasillo' }, { type: 'guia' }, { type: 'puerta' }],
        [
          { type: 'seat', number: c.n++, section: 'panoramica' },
          { type: 'seat', number: c.n++, section: 'panoramica' },
          { type: 'pasillo' },
          { type: 'seat', number: c.n++, section: 'panoramica' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'pasillo' },
          { type: 'seat', number: c.n++, section: 'semicama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'pasillo' },
          { type: 'seat', number: c.n++, section: 'semicama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'pasillo' },
          { type: 'seat', number: c.n++, section: 'semicama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'equipaje' },
        ],
      ];
      // Adjust last row to 3 seats + 1 empty/equipaje -> wait: 3*4 + 3 = 15 seats!
      return {
        floors: {
          floor_0: { name: 'Planta Única', grid: { gridData: flattenGrid(grid), cols: 4 } },
        },
      };
    },
  },
  {
    id: 'minibus_24',
    name: 'Minibús (24 plazas)',
    subtitle: '1 piso · 2+2 con pasillo central',
    capacity: 24,
    floorsCount: 1,
    build: () => {
      const c = { n: 1 };
      const grid: Cell[][] = [
        [{ type: 'chofer' }, { type: 'tv' }, { type: 'pasillo' }, { type: 'guia' }, { type: 'puerta' }],
        buildSeatRow(5, 2, c, 'panoramica'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
      ];
      return {
        floors: {
          floor_0: { name: 'Planta Única', grid: { gridData: flattenGrid(grid), cols: 5 } },
        },
      };
    },
  },
  {
    id: 'micro_45',
    name: 'Micro 1 Piso (45 plazas)',
    subtitle: '1 piso · Panorámica, Semicama, Cafetera y Baño',
    capacity: 45,
    floorsCount: 1,
    build: () => {
      const c = { n: 1 };
      const grid: Cell[][] = [
        [{ type: 'chofer' }, { type: 'tv' }, { type: 'pasillo' }, { type: 'guia' }, { type: 'puerta' }],
        buildSeatRow(5, 2, c, 'panoramica'),
        buildSeatRow(5, 2, c, 'panoramica'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'cafetera'),
        [
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'pasillo' },
          { type: 'cafetera' },
          { type: 'baño' },
          { type: 'equipaje' },
        ],
      ];
      return {
        floors: {
          floor_0: { name: 'Salón Principal', grid: { gridData: flattenGrid(grid), cols: 5 } },
        },
      };
    },
  },
  {
    id: 'doble_piso_60',
    name: 'Doble Piso Mixto (60 plazas)',
    subtitle: '2 pisos · 12 Butaca Cama PB + 48 PA con Panorámica y Cafetera',
    capacity: 60,
    floorsCount: 2,
    build: () => {
      const c = { n: 1 };
      const lowerGrid: Cell[][] = [
        [{ type: 'chofer' }, { type: 'empty' }, { type: 'pasillo' }, { type: 'guia' }, { type: 'puerta' }],
        [{ type: 'escalera' }, { type: 'cafetera' }, { type: 'pasillo' }, { type: 'baño' }, { type: 'equipaje' }],
        [
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'seat', number: c.n++, section: 'cama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'seat', number: c.n++, section: 'cama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'seat', number: c.n++, section: 'cama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'seat', number: c.n++, section: 'cama' },
        ],
      ];

      const upperGrid: Cell[][] = [
        buildSeatRow(5, 2, c, 'panoramica'),
        buildSeatRow(5, 2, c, 'panoramica'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        [
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'pasillo' },
          { type: 'escalera' },
          { type: 'cafetera' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'pasillo' },
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'seat', number: c.n++, section: 'cafetera' },
        ],
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        [
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'seat', number: c.n++, section: 'semicama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'empty' },
        ],
      ];

      return {
        floors: {
          floor_0: { name: 'Planta Baja (Cama)', grid: { gridData: flattenGrid(lowerGrid), cols: 5 } },
          floor_1: { name: 'Planta Alta (Semicama)', grid: { gridData: flattenGrid(upperGrid), cols: 5 } },
        },
      };
    },
  },
  {
    id: 'doble_piso_56',
    name: 'Doble Piso Ejecutivo (56 plazas)',
    subtitle: '2 pisos · 12 Cama PB + 44 PA con Panorámica y Zona Cafetera',
    capacity: 56,
    floorsCount: 2,
    build: () => {
      const c = { n: 1 };
      const lowerGrid: Cell[][] = [
        [{ type: 'chofer' }, { type: 'tv' }, { type: 'pasillo' }, { type: 'guia' }, { type: 'puerta' }],
        [{ type: 'escalera' }, { type: 'cafetera' }, { type: 'pasillo' }, { type: 'baño' }, { type: 'equipaje' }],
        [
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'seat', number: c.n++, section: 'cama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'seat', number: c.n++, section: 'cama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'seat', number: c.n++, section: 'cama' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'seat', number: c.n++, section: 'cama' },
          { type: 'pasillo' },
          { type: 'empty' },
          { type: 'seat', number: c.n++, section: 'cama' },
        ],
      ];

      const upperGrid: Cell[][] = [
        buildSeatRow(5, 2, c, 'panoramica'),
        buildSeatRow(5, 2, c, 'panoramica'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        [
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'pasillo' },
          { type: 'escalera' },
          { type: 'cafetera' },
        ],
        [
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'seat', number: c.n++, section: 'cafetera' },
          { type: 'pasillo' },
          { type: 'mesa' },
          { type: 'tv' },
        ],
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
        buildSeatRow(5, 2, c, 'semicama'),
      ];

      return {
        floors: {
          floor_0: { name: 'Planta Baja (Cama)', grid: { gridData: flattenGrid(lowerGrid), cols: 5 } },
          floor_1: { name: 'Planta Alta (Ejecutivo)', grid: { gridData: flattenGrid(upperGrid), cols: 5 } },
        },
      };
    },
  },
];
