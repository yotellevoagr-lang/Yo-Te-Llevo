import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
    validateCuit,
    computeVoucherTotals,
    buildArcaQrUrl,
    parseArcaQrUrl,
    validateInvoiceBeforeEmit,
    computeBillingMetrics,
    buildLibroIvaVentasCsv,
    normalizeDomainInput,
    computeCoverageAreaKm2,
} from './arca-utils';
import type { ArcaInvoice } from './types';

describe('ARCA CUIT Modulo-11 validation', () => {
    it('accepts valid Argentine CUITs with or without dashes and rejects invalid checksums', () => {
        assert.equal(validateCuit('20-11111111-2').valid, true);
        assert.equal(validateCuit('30500001735').valid, true);
        assert.equal(validateCuit('30-50000173-4').valid, false);
        assert.equal(validateCuit('12345').valid, false);
        assert.equal(validateCuit('99-11111111-2').valid, false);
    });
});

describe('ARCA voucher totals (multi-item, discounts, multi-IVA, Type C, tributos)', () => {
    it('computes multi-aliquot Factura A with discount, exento, and percepcion IIBB', () => {
        const totals = computeVoucherTotals(
            [
                { description: 'Paquete Bariloche', quantity: 2, unitPrice: 100000, discountPercent: 10, ivaRate: 21, taxMode: 'gravado', subtotal: 0 },
                { description: 'Traslado Terrestre', quantity: 1, unitPrice: 50000, ivaRate: 10.5, taxMode: 'gravado', subtotal: 0 },
                { description: 'Tasa Aeroportuaria Exenta', quantity: 1, unitPrice: 15000, ivaRate: 0, taxMode: 'exento', subtotal: 0 },
            ],
            1,
            [{ id: 7, desc: 'Percepción IIBB', baseImp: 230000, alic: 3, importe: 6900 }]
        );
        assert.equal(totals.netoGravado, 230000);
        assert.equal(totals.netoExento, 15000);
        assert.equal(totals.ivaAmount, 43050);
        assert.equal(totals.tributosAmount, 6900);
        assert.equal(totals.total, 294950);
        assert.equal(totals.ivaBreakdown.length, 2);
    });

    it('omits IVA breakdown completely on Factura C (Monotributo)', () => {
        const totals = computeVoucherTotals(
            [{ description: 'Excursión Cataratas', quantity: 3, unitPrice: 25000, ivaRate: 21, taxMode: 'gravado', subtotal: 0 }],
            11
        );
        assert.equal(totals.netoGravado, 75000);
        assert.equal(totals.ivaAmount, 0);
        assert.equal(totals.total, 75000);
        assert.equal(totals.ivaBreakdown.length, 0);
    });
});

describe('ARCA RG 4892 official QR payload round-trip', () => {
    it('encodes and decodes official ARCA QR URL accurately', () => {
        const url = buildArcaQrUrl(
            {
                date: '20261213',
                puntoVenta: 3,
                invoiceType: 6,
                invoiceNumber: 42,
                total: 121000.5,
                currency: 'PES',
                currencyRate: 1,
                clientDocType: 96,
                clientDocNumber: '38123456',
                cae: '74501234567890',
            },
            '30-70965350-9'
        );
        assert.ok(url.startsWith('https://www.arca.gob.ar/fe/qr/?p='));
        const decoded = parseArcaQrUrl(url);
        assert.ok(decoded);
        assert.equal(decoded.ver, 1);
        assert.equal(decoded.fecha, '2026-12-13');
        assert.equal(decoded.cuit, 30709653509);
        assert.equal(decoded.ptoVta, 3);
        assert.equal(decoded.tipoCmp, 6);
        assert.equal(decoded.nroCmp, 42);
        assert.equal(decoded.importe, 121000.5);
        assert.equal(decoded.codAut, 74501234567890);
    });
});

describe('Pre-emission ARCA validation rules', () => {
    it('rejects Factura A without CUIT and Nota de Credito without associated voucher', () => {
        const errsA = validateInvoiceBeforeEmit({
            emitterCuit: '30-70965350-9',
            puntoVenta: 1,
            voucherType: 1,
            concept: 2,
            clientName: 'Cliente DNI',
            clientDocType: 96,
            clientDocNumber: '35123456',
            clientIvaCondition: 5,
            items: [{ description: 'Viaje', quantity: 1, unitPrice: 1000, ivaRate: 21, subtotal: 1000 }],
            total: 1210,
            serviceFrom: '2026-12-01',
            serviceTo: '2026-12-10',
        });
        assert.ok(errsA.some((e) => e.includes('CUIT')));

        const errsNc = validateInvoiceBeforeEmit({
            emitterCuit: '30-70965350-9',
            puntoVenta: 1,
            voucherType: 8,
            concept: 2,
            clientName: 'Juan Pérez',
            clientDocType: 96,
            clientDocNumber: '35123456',
            items: [{ description: 'Anulación', quantity: 1, unitPrice: 1000, ivaRate: 21, subtotal: 1000 }],
            total: 1210,
            serviceFrom: '2026-12-01',
            serviceTo: '2026-12-10',
        });
        assert.ok(errsNc.some((e) => e.includes('comprobante asociado')));
    });
});

describe('Billing metrics & Libro IVA Ventas CSV', () => {
    it('subtracts credit notes from net invoiced total and exports signed CSV rows', () => {
        const sample: ArcaInvoice[] = [
            {
                id: '1', invoiceNumber: 1, invoiceType: 6, invoiceTypeName: 'Factura B', puntoVenta: 1,
                cae: '111', caeExpiration: '2026-12-23', clientName: 'Ana López', clientDocType: 96,
                clientDocTypeName: 'DNI', clientDocNumber: '35111222', concept: 2, items: [],
                subtotal: 100000, netoGravado: 100000, ivaAmount: 21000, total: 121000, date: '20261213', mode: 'prod',
            },
            {
                id: '2', invoiceNumber: 1, invoiceType: 8, invoiceTypeName: 'Nota de Crédito B', puntoVenta: 1,
                cae: '222', caeExpiration: '2026-12-23', clientName: 'Ana López', clientDocType: 96,
                clientDocTypeName: 'DNI', clientDocNumber: '35111222', concept: 2, items: [],
                subtotal: 20000, netoGravado: 20000, ivaAmount: 4200, total: 24200, date: '20261213', mode: 'prod',
            },
        ];
        const metrics = computeBillingMetrics(sample);
        assert.equal(metrics.grossInvoiced, 121000);
        assert.equal(metrics.totalCredited, 24200);
        assert.equal(metrics.netInvoiced, 96800);
        assert.equal(metrics.totalIva, 16800);

        const csv = buildLibroIvaVentasCsv(sample);
        assert.ok(csv.includes('121000.00'));
        assert.ok(csv.includes('-24200.00'));
    });
});

describe('Settings domain & geo helpers', () => {
    it('normalizes domains and computes circular coverage area', () => {
        assert.deepEqual(normalizeDomainInput('https://Viajes.Com.Ar/inicio'), {
            valid: true,
            domain: 'viajes.com.ar',
        });
        assert.equal(normalizeDomainInput('not a domain').valid, false);
        assert.equal(computeCoverageAreaKm2(100), 31416);
    });
});
