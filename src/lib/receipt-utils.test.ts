import test from "node:test";
import assert from "node:assert/strict";
import {
  COMPACT_RECEIPT_DIMENSIONS,
  EMPTY_RECEIPT_TEMPLATE,
  buildResolvedReceiptData,
  buildStarterTemplatePreset,
  clampFieldPosition,
  createTemplateField,
  duplicateTemplateField,
  getPageDimensions,
  resolveFieldText,
  snapValue,
} from "./receipt-utils";
import type { BoardingPoint, Passenger, Reservation, Seller, Tour } from "./types";

test("snapValue and clampFieldPosition snap to grid and stay within page bounds", () => {
  assert.equal(snapValue(23, 8, true), 24);
  assert.equal(snapValue(23, 8, false), 23);
  assert.deepEqual(clampFieldPosition(-10, 9999, 794, 560), { x: 0, y: 544 });
  assert.deepEqual(clampFieldPosition(120.4, 84.6, 794, 560), { x: 120, y: 85 });
});

test("getPageDimensions returns non-zero fallback dimensions even without background image", () => {
  const dims = getPageDimensions(EMPTY_RECEIPT_TEMPLATE, 0);
  assert.deepEqual(dims, COMPACT_RECEIPT_DIMENSIONS);

  const customDims = getPageDimensions(
    { ...EMPTY_RECEIPT_TEMPLATE, page1ImageDimensions: { width: 1000, height: 600 } },
    0
  );
  assert.deepEqual(customDims, { width: 1000, height: 600 });
});

test("starter presets build valid non-empty layouts with distinct field IDs", () => {
  const classic = buildStarterTemplatePreset("classic-reservation");
  const compact = buildStarterTemplatePreset("compact-voucher");
  const manual = buildStarterTemplatePreset("manual-receipt");

  assert.ok(classic.fields.length >= 18);
  assert.ok(compact.fields.length >= 15);
  assert.ok(manual.fields.some((f) => f.type === "editableText"));

  const ids = new Set(classic.fields.map((f) => f.id));
  assert.equal(ids.size, classic.fields.length);
});

test("buildResolvedReceiptData and resolveFieldText compute live financial & trip values", () => {
  const tour: Tour = {
    id: "t1",
    destination: "Bariloche",
    date: new Date("2026-07-18T12:00:00Z"),
    price: 200000,
    currency: "ARS",
    cancellationPolicy: "Sin devolución dentro de 7 días.",
    transportUnits: [{ id: 1, category: "vehicles", type: "bus_50", count: 1 }],
  };
  const passengers: Passenger[] = [
    { id: "p1", fullName: "Lucía Fernández", dni: "34567890", phone: "11-5555-1234", boardingPointId: "bp1", nationality: "Argentina", tierId: "adult" },
    { id: "p2", fullName: "Diego Fernández", dni: "32987654", boardingPointId: "bp1", nationality: "Argentina", tierId: "adult" },
  ];
  const reservation: Reservation = {
    id: "res1",
    tripId: "t1",
    passenger: "Lucía Fernández",
    passengerIds: ["p1", "p2"],
    paxCount: 2,
    assignedSeats: [{ seatId: "12", unit: 1 }, { seatId: "13", unit: 1 }],
    assignedCabins: [],
    status: "Confirmado",
    paymentStatus: "Parcial",
    sellerId: "s1",
    finalPrice: 400000,
    installments: {
      count: 2,
      details: [
        { amount: 150000, isPaid: true, paymentMethod: "Transferencia" },
        { amount: 250000, isPaid: false },
      ],
    },
  };
  const boardingPoints: BoardingPoint[] = [{ id: "bp1", name: "Terminal Retiro" }];
  const sellers: Seller[] = [{ id: "s1", name: "Camila Duarte", dni: "123", phone: "123", useFixedCommission: false }];

  const resolved = buildResolvedReceiptData({
    reservation,
    tour,
    passengers,
    boardingPoints,
    sellers,
    now: new Date("2026-06-12T12:00:00Z"),
  });

  assert.equal(resolved.passengerName, "Lucía Fernández");
  assert.equal(resolved.boardingPoint, "Terminal Retiro");
  assert.equal(resolved.assignedSeats, "#12, #13");
  assert.equal(resolved.sellerName, "Camila Duarte");
  assert.equal(resolved.paymentStatus, "Parcial");
  assert.match(resolved.paidAmountText, /150/);
  assert.match(resolved.balanceAmountText, /250/);
  assert.match(resolved.passengersList, /Diego Fernández/);

  const editable = createTemplateField("editableText", [], "template1", 0);
  const dup = duplicateTemplateField(editable);
  assert.notEqual(dup.id, editable.id);
  assert.equal(resolveFieldText(editable, resolved, { [editable.id]: "Nota privada" }, "live"), "Nota privada");
  assert.equal(resolveFieldText(editable, resolved, {}, "preview-placeholder"), `[${editable.label}]`);
});
