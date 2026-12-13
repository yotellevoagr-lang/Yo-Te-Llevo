import test from 'node:test';
import assert from 'node:assert/strict';
import {
  VEHICLE_TEMPLATES,
  analyzeVehicleLayout,
  applySectionToCell,
  applySectionToRow,
  applyToolToCell,
  extractFloorSectionBands,
  getSeatPositionTag,
  insertColInFloor,
  insertRowInFloor,
  removeColInFloor,
  removeRowInFloor,
  renumberSeats,
  unflattenGrid,
  updateSeatNumber,
} from './vehicle-layout-utils';

test('all built-in vehicle templates match their declared capacity and have zero duplicate or missing seat numbers', () => {
  for (const tpl of VEHICLE_TEMPLATES) {
    const layout = tpl.build();
    const analysis = analyzeVehicleLayout(layout);
    assert.equal(
      analysis.totalSeats,
      tpl.capacity,
      `Template ${tpl.id} expected ${tpl.capacity} seats, got ${analysis.totalSeats}`
    );
    assert.equal(
      analysis.floorCount,
      tpl.floorsCount,
      `Template ${tpl.id} floor count mismatch`
    );
    assert.deepEqual(
      analysis.duplicateSeatNumbers,
      [],
      `Template ${tpl.id} has duplicate seats`
    );
    assert.equal(
      analysis.unnumberedSeatsCount,
      0,
      `Template ${tpl.id} has unnumbered seats`
    );
    assert.deepEqual(
      analysis.missingNumbers,
      [],
      `Template ${tpl.id} has missing numbers in sequence`
    );
  }
});

test('row and column insertion/removal preserve existing seats and aisle structure', () => {
  const layout = VEHICLE_TEMPLATES.find((t) => t.id === 'minibus_24')!.build();
  const floor0 = layout.floors.floor_0;
  const originalRows = unflattenGrid(floor0.grid.gridData, floor0.grid.cols).length;

  const withInsertedRow = insertRowInFloor(floor0, 2);
  const gridAfterInsert = unflattenGrid(withInsertedRow.grid.gridData, withInsertedRow.grid.cols);
  assert.equal(gridAfterInsert.length, originalRows + 1);
  // Inserted row should preserve aisle at column 2
  assert.equal(gridAfterInsert[2][2].type, 'pasillo');
  assert.equal(gridAfterInsert[2][0].type, 'empty');

  const backToOriginal = removeRowInFloor(withInsertedRow, 2);
  assert.equal(
    unflattenGrid(backToOriginal.grid.gridData, backToOriginal.grid.cols).length,
    originalRows
  );

  const withInsertedCol = insertColInFloor(floor0, 1);
  assert.equal(withInsertedCol.grid.cols, floor0.grid.cols + 1);
  const backCols = removeColInFloor(withInsertedCol, 1);
  assert.equal(backCols.grid.cols, floor0.grid.cols);
});

test('section overlay layer updates ONLY seat sections without modifying seat numbers or special cells', () => {
  const layout = VEHICLE_TEMPLATES.find((t) => t.id === 'minibus_24')!.build();
  // Row 0 has chofer/tv/pasillo/guia/puerta (no seats)
  const afterServiceRow = applySectionToRow(layout, 'floor_0', 0, 'cama');
  const row0 = unflattenGrid(afterServiceRow.floors.floor_0.grid.gridData, 5)[0];
  assert.equal(row0[0].type, 'chofer');
  assert.equal(row0[2].type, 'pasillo');

  // Row 2 has seats 5, 6, pasillo, 7, 8
  const afterSeatRow = applySectionToRow(layout, 'floor_0', 2, 'cama');
  const row2 = unflattenGrid(afterSeatRow.floors.floor_0.grid.gridData, 5)[2];
  assert.equal(row2[0].type, 'seat');
  assert.equal(row2[0].type === 'seat' && row2[0].number, 5);
  assert.equal(row2[0].type === 'seat' && row2[0].section, 'cama');
  assert.equal(row2[2].type, 'pasillo');
  assert.equal(row2[4].type === 'seat' && row2[4].number, 8);
  assert.equal(row2[4].type === 'seat' && row2[4].section, 'cama');

  // Single-cell section clear
  const afterClear = applySectionToCell(afterSeatRow, 'floor_0', 2, 0, null);
  const clearedCell = unflattenGrid(afterClear.floors.floor_0.grid.gridData, 5)[2][0];
  assert.equal(clearedCell.type, 'seat');
  assert.equal(clearedCell.type === 'seat' && clearedCell.number, 5);
  assert.equal(clearedCell.type === 'seat' && clearedCell.section, undefined);
});

test('inline seat number edit and duplicate/missing detection work accurately', () => {
  const layout = VEHICLE_TEMPLATES.find((t) => t.id === 'auto_suv_4')!.build();
  // Change seat 4 (row 1, col 2) to duplicate seat 2
  const dupLayout = updateSeatNumber(layout, 'floor_0', 1, 2, 2);
  const analysis = analyzeVehicleLayout(dupLayout);
  assert.deepEqual(analysis.duplicateSeatNumbers, [2]);
  assert.deepEqual(analysis.missingNumbers, []);

  // Change seat 4 to 10 -> creates missing numbers 4..9
  const gapLayout = updateSeatNumber(layout, 'floor_0', 1, 2, 10);
  const gapAnalysis = analyzeVehicleLayout(gapLayout);
  assert.deepEqual(gapAnalysis.duplicateSeatNumbers, []);
  assert.deepEqual(gapAnalysis.missingNumbers, [4, 5, 6, 7, 8, 9]);

  // Renumbering fixes all gaps and duplicates cleanly
  const fixed = renumberSeats(gapLayout, 'row-ltr', 1);
  const fixedAnalysis = analyzeVehicleLayout(fixed);
  assert.deepEqual(fixedAnalysis.duplicateSeatNumbers, []);
  assert.deepEqual(fixedAnalysis.missingNumbers, []);
  assert.equal(fixedAnalysis.totalSeats, 4);
});

test('continuous renumbering across floors and zigzag ordering work as expected', () => {
  const layout = VEHICLE_TEMPLATES.find((t) => t.id === 'doble_piso_60')!.build();
  const zigzag = renumberSeats(layout, 'zigzag', 1);
  const analysis = analyzeVehicleLayout(zigzag);
  assert.equal(analysis.totalSeats, 60);
  assert.deepEqual(analysis.duplicateSeatNumbers, []);
  assert.deepEqual(analysis.missingNumbers, []);

  // Verify row 1 of Planta Alta (odd row index) reverses left-to-right numbering
  const upper = unflattenGrid(zigzag.floors.floor_1.grid.gridData, 5);
  const row1Left = upper[1][0];
  const row1Right = upper[1][4];
  assert.equal(row1Left.type, 'seat');
  assert.equal(row1Right.type, 'seat');
  if (row1Left.type === 'seat' && row1Right.type === 'seat') {
    assert.ok(Number(row1Left.number) > Number(row1Right.number));
  }
});

test('brush painting assigns lowest available seat number and preserves section', () => {
  const layout = VEHICLE_TEMPLATES.find((t) => t.id === 'auto_suv_4')!.build();
  // Erase seat 2 at (1, 0)
  const erased = applyToolToCell(layout, 'floor_0', 1, 0, 'empty');
  assert.equal(analyzeVehicleLayout(erased).totalSeats, 3);
  assert.deepEqual(analyzeVehicleLayout(erased).missingNumbers, [2]);

  // Paint a new seat at (1, 0) with section 'vip' -> should reclaim #2 automatically
  const repainted = applyToolToCell(erased, 'floor_0', 1, 0, 'seat', 'vip');
  const cell = unflattenGrid(repainted.floors.floor_0.grid.gridData, 3)[1][0];
  assert.equal(cell.type, 'seat');
  if (cell.type === 'seat') {
    assert.equal(cell.number, 2);
    assert.equal(cell.section, 'vip');
  }
});

test('seat position detection (Ventanilla vs Pasillo) and PDF section band separation work properly', () => {
  const layout = VEHICLE_TEMPLATES.find((t) => t.id === 'doble_piso_60')!.build();
  const upperGrid = unflattenGrid(layout.floors.floor_1.grid.gridData, 5);
  assert.equal(getSeatPositionTag(upperGrid, 0, 0), 'V');
  assert.equal(getSeatPositionTag(upperGrid, 0, 1), 'P');
  assert.equal(getSeatPositionTag(upperGrid, 0, 3), 'P');
  assert.equal(getSeatPositionTag(upperGrid, 0, 4), 'V');

  const upperBands = extractFloorSectionBands(layout.floors.floor_1);
  // Planta Alta should separate into Panorámica -> Semicama -> Cafetera -> Semicama
  assert.equal(upperBands.length, 4);
  assert.equal(upperBands[0].section, 'panoramica');
  assert.equal(upperBands[1].section, 'semicama');
  assert.equal(upperBands[2].section, 'cafetera');
  assert.equal(upperBands[3].section, 'semicama');
});

test('top-down PDF blueprint generator produces valid PDF output for single-floor and double-decker vehicles', async () => {
  const { buildVehiclePdfDocument } = await import('./vehicle-pdf-export');

  const doubleDecker = VEHICLE_TEMPLATES.find((t) => t.id === 'doble_piso_60')!;
  const pdf2 = buildVehiclePdfDocument({
    name: doubleDecker.name,
    capacity: doubleDecker.capacity,
    layout: doubleDecker.build(),
  });
  const bytes2 = pdf2.output('arraybuffer');
  assert.ok(bytes2.byteLength > 2000, 'Double-decker PDF should be > 2KB');
  assert.ok(pdf2.internal.pageSize.getWidth() > pdf2.internal.pageSize.getHeight(), '2-floor PDF should use landscape');

  const minibus = VEHICLE_TEMPLATES.find((t) => t.id === 'minibus_24')!;
  const pdf1 = buildVehiclePdfDocument({
    name: minibus.name,
    capacity: minibus.capacity,
    layout: minibus.build(),
  });
  const bytes1 = pdf1.output('arraybuffer');
  assert.ok(bytes1.byteLength > 1500, 'Single-floor PDF should be > 1.5KB');
  assert.ok(pdf1.internal.pageSize.getHeight() > pdf1.internal.pageSize.getWidth(), '1-floor PDF should use portrait');
});
