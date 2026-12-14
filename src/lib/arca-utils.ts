import type {
    ArcaAssociatedVoucher,
    ArcaInvoice,
    ArcaInvoiceItem,
    ArcaTributo,
} from './types';

export interface VoucherMeta {
    code: number;
    name: string;
    shortName: string;
    letter: 'A' | 'B' | 'C';
    kind: 'factura' | 'nd' | 'nc';
    requiresAssociatedVoucher: boolean;
    discriminatesIva: boolean;
    noIva: boolean;
    creditNoteCode: number;
}

export const VOUCHER_META: Record<number, VoucherMeta> = {
    1: { code: 1, name: 'Factura A', shortName: 'FA A', letter: 'A', kind: 'factura', requiresAssociatedVoucher: false, discriminatesIva: true, noIva: false, creditNoteCode: 3 },
    2: { code: 2, name: 'Nota de Débito A', shortName: 'ND A', letter: 'A', kind: 'nd', requiresAssociatedVoucher: true, discriminatesIva: true, noIva: false, creditNoteCode: 3 },
    3: { code: 3, name: 'Nota de Crédito A', shortName: 'NC A', letter: 'A', kind: 'nc', requiresAssociatedVoucher: true, discriminatesIva: true, noIva: false, creditNoteCode: 3 },
    6: { code: 6, name: 'Factura B', shortName: 'FA B', letter: 'B', kind: 'factura', requiresAssociatedVoucher: false, discriminatesIva: false, noIva: false, creditNoteCode: 8 },
    7: { code: 7, name: 'Nota de Débito B', shortName: 'ND B', letter: 'B', kind: 'nd', requiresAssociatedVoucher: true, discriminatesIva: false, noIva: false, creditNoteCode: 8 },
    8: { code: 8, name: 'Nota de Crédito B', shortName: 'NC B', letter: 'B', kind: 'nc', requiresAssociatedVoucher: true, discriminatesIva: false, noIva: false, creditNoteCode: 8 },
    11: { code: 11, name: 'Factura C', shortName: 'FA C', letter: 'C', kind: 'factura', requiresAssociatedVoucher: false, discriminatesIva: false, noIva: true, creditNoteCode: 13 },
    12: { code: 12, name: 'Nota de Débito C', shortName: 'ND C', letter: 'C', kind: 'nd', requiresAssociatedVoucher: true, discriminatesIva: false, noIva: true, creditNoteCode: 13 },
    13: { code: 13, name: 'Nota de Crédito C', shortName: 'NC C', letter: 'C', kind: 'nc', requiresAssociatedVoucher: true, discriminatesIva: false, noIva: true, creditNoteCode: 13 },
};

export const VOUCHER_TYPES: Record<number, string> = Object.fromEntries(
    Object.values(VOUCHER_META).map((m) => [m.code, m.name])
);

export const DOC_TYPES: Record<number, string> = {
    80: 'CUIT',
    86: 'CUIL',
    89: 'CDI',
    96: 'DNI',
    94: 'Pasaporte',
    91: 'CI Extranjera',
    99: 'Sin Identificar / Consumidor Final',
};

// RG 5616 ARCA (ex-AFIP) Condición frente al IVA del Receptor
export const IVA_CONDITIONS: Record<number, string> = {
    1: 'IVA Responsable Inscripto',
    4: 'IVA Sujeto Exento',
    5: 'Consumidor Final',
    6: 'Responsable Monotributo',
    7: 'Sujeto No Categorizado',
    8: 'Proveedor del Exterior',
    9: 'Cliente del Exterior',
    10: 'IVA Liberado – Ley Nº 19.640',
    13: 'Monotributista Social',
    15: 'IVA No Alcanzado',
    16: 'Monotributo Trabajador Independiente Promovido',
};

export const IVA_RATE_OPTIONS: Array<{ arcaId: number; rate: number; label: string }> = [
    { arcaId: 3, rate: 0, label: '0%' },
    { arcaId: 4, rate: 10.5, label: '10.5%' },
    { arcaId: 5, rate: 21, label: '21%' },
    { arcaId: 6, rate: 27, label: '27%' },
    { arcaId: 8, rate: 5, label: '5%' },
    { arcaId: 9, rate: 2.5, label: '2.5%' },
];

export const CONCEPT_TYPES: Record<number, string> = {
    1: 'Productos',
    2: 'Servicios',
    3: 'Productos y Servicios',
};

export const SALE_CONDITIONS: string[] = [
    'Contado',
    'Transferencia bancaria',
    'Tarjeta de Débito',
    'Tarjeta de Crédito',
    'Cuenta Corriente',
    'Cheque',
    'Mercado Pago / Billetera Virtual',
    'Otra',
];

export const TRIBUTO_TYPES: Array<{ id: number; label: string }> = [
    { id: 1, label: 'Impuestos nacionales' },
    { id: 2, label: 'Impuestos provinciales (IIBB)' },
    { id: 3, label: 'Impuestos municipales' },
    { id: 4, label: 'Impuestos internos' },
    { id: 6, label: 'Percepción de IVA' },
    { id: 7, label: 'Percepción de Ingresos Brutos' },
    { id: 99, label: 'Otros tributos' },
];

export function round2(n: number): number {
    return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

export function cleanDigits(val: string | number | undefined | null): string {
    return String(val ?? '').replace(/\D/g, '');
}

export function formatCuit(cuit: string): string {
    const clean = cleanDigits(cuit);
    if (clean.length === 11) {
        return `${clean.slice(0, 2)}-${clean.slice(2, 10)}-${clean.slice(10)}`;
    }
    return cuit || '';
}

export function validateCuit(cuit: string): { valid: boolean; clean: string; reason?: string } {
    const clean = cleanDigits(cuit);
    if (clean.length !== 11) {
        return { valid: false, clean, reason: 'El CUIT/CUIL debe tener exactamente 11 dígitos.' };
    }
    const prefix = Number(clean.slice(0, 2));
    const validPrefixes = [20, 23, 24, 25, 26, 27, 30, 33, 34];
    if (!validPrefixes.includes(prefix)) {
        return { valid: false, clean, reason: `Prefijo de CUIT inválido (${clean.slice(0, 2)}).` };
    }
    const weights = [5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
    let sum = 0;
    for (let i = 0; i < 10; i++) {
        sum += Number(clean[i]) * weights[i];
    }
    const mod = 11 - (sum % 11);
    const expected = mod === 11 ? 0 : mod === 10 ? 9 : mod;
    const actual = Number(clean[10]);
    if (expected !== actual) {
        return { valid: false, clean, reason: 'Dígito verificador de CUIT/CUIL incorrecto.' };
    }
    return { valid: true, clean };
}

export function formatVoucherNumber(puntoVenta: number, invoiceNumber: number): string {
    return `${String(puntoVenta || 0).padStart(5, '0')}-${String(invoiceNumber || 0).padStart(8, '0')}`;
}

export function formatCurrencyAr(amount: number, currency: 'PES' | 'DOL' = 'PES'): string {
    const symbol = currency === 'DOL' ? 'US$' : '$';
    const abs = Math.abs(Number(amount) || 0);
    const formatted = abs.toLocaleString('es-AR', {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
    });
    return `${amount < 0 ? '-' : ''}${symbol}\u00A0${formatted}`;
}

export function arcaDateToDisplay(d?: string): string {
    if (!d) return '—';
    const clean = cleanDigits(d);
    if (clean.length === 8) {
        return `${clean.slice(6, 8)}/${clean.slice(4, 6)}/${clean.slice(0, 4)}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) {
        const [y, m, day] = d.split('-');
        return `${day}/${m}/${y}`;
    }
    return d;
}

export function arcaDateToIso(d?: string): string {
    if (!d) return '';
    const clean = cleanDigits(d);
    if (clean.length === 8) {
        return `${clean.slice(0, 4)}-${clean.slice(4, 6)}-${clean.slice(6, 8)}`;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(d)) return d;
    return d;
}

export function ivaRateToArcaId(rate: number): number {
    const found = IVA_RATE_OPTIONS.find((o) => Math.abs(o.rate - rate) < 0.01);
    return found ? found.arcaId : 5;
}

export interface ComputedVoucherTotals {
    items: ArcaInvoiceItem[];
    netoGravado: number;
    netoNoGravado: number;
    netoExento: number;
    subtotal: number;
    ivaAmount: number;
    tributosAmount: number;
    total: number;
    ivaBreakdown: Array<{ id: number; rate: number; baseImp: number; importe: number }>;
}

export function computeVoucherTotals(
    rawItems: ArcaInvoiceItem[],
    voucherType: number,
    tributos: ArcaTributo[] = []
): ComputedVoucherTotals {
    const meta = VOUCHER_META[voucherType] || VOUCHER_META[11];
    const isTypeC = meta.noIva;

    let netoGravado = 0;
    let netoNoGravado = 0;
    let netoExento = 0;
    const ivaMap = new Map<number, { id: number; rate: number; baseImp: number; importe: number }>();

    const computedItems: ArcaInvoiceItem[] = rawItems.map((item) => {
        const qty = Math.max(0, Number(item.quantity) || 0);
        const unitPrice = Math.max(0, Number(item.unitPrice) || 0);
        const discountPct = Math.min(100, Math.max(0, Number(item.discountPercent) || 0));
        const gross = qty * unitPrice;
        const net = round2(gross * (1 - discountPct / 100));

        if (isTypeC) {
            netoGravado = round2(netoGravado + net);
            return {
                ...item,
                quantity: qty,
                unitPrice,
                discountPercent: discountPct,
                ivaRate: 0,
                taxMode: 'gravado',
                subtotal: net,
                ivaAmount: 0,
                total: net,
            };
        }

        const taxMode = item.taxMode || 'gravado';
        if (taxMode === 'exento') {
            netoExento = round2(netoExento + net);
            return {
                ...item,
                quantity: qty,
                unitPrice,
                discountPercent: discountPct,
                ivaRate: 0,
                taxMode: 'exento',
                subtotal: net,
                ivaAmount: 0,
                total: net,
            };
        }
        if (taxMode === 'no_gravado') {
            netoNoGravado = round2(netoNoGravado + net);
            return {
                ...item,
                quantity: qty,
                unitPrice,
                discountPercent: discountPct,
                ivaRate: 0,
                taxMode: 'no_gravado',
                subtotal: net,
                ivaAmount: 0,
                total: net,
            };
        }

        const rate = Math.max(0, Number(item.ivaRate) || 0);
        const arcaId = ivaRateToArcaId(rate);
        const ivaAmt = round2(net * (rate / 100));
        netoGravado = round2(netoGravado + net);

        const existing = ivaMap.get(arcaId);
        if (existing) {
            existing.baseImp = round2(existing.baseImp + net);
            existing.importe = round2(existing.importe + ivaAmt);
        } else {
            ivaMap.set(arcaId, { id: arcaId, rate, baseImp: net, importe: ivaAmt });
        }

        return {
            ...item,
            quantity: qty,
            unitPrice,
            discountPercent: discountPct,
            ivaRate: rate,
            taxMode: 'gravado',
            subtotal: net,
            ivaAmount: ivaAmt,
            total: round2(net + ivaAmt),
        };
    });

    const ivaBreakdown = isTypeC
        ? []
        : Array.from(ivaMap.values())
              .filter((entry) => entry.baseImp > 0)
              .map((entry) => ({
                  ...entry,
                  importe: round2(entry.baseImp * (entry.rate / 100)),
              }));

    const ivaAmount = round2(ivaBreakdown.reduce((acc, i) => acc + i.importe, 0));
    const tributosAmount = round2(
        tributos.reduce((acc, t) => acc + Math.max(0, Number(t.importe) || 0), 0)
    );
    const subtotal = round2(netoGravado + netoNoGravado + netoExento);
    const total = round2(subtotal + ivaAmount + tributosAmount);

    return {
        items: computedItems,
        netoGravado,
        netoNoGravado,
        netoExento,
        subtotal,
        ivaAmount,
        tributosAmount,
        total,
        ivaBreakdown,
    };
}

export interface ArcaQrPayload {
    ver: 1;
    fecha: string;
    cuit: number;
    ptoVta: number;
    tipoCmp: number;
    nroCmp: number;
    importe: number;
    moneda: string;
    ctz: number;
    tipoDocRec: number;
    nroDocRec: number;
    tipoCodAut: 'E' | 'A';
    codAut: number;
}

export function buildArcaQrPayload(
    invoice: Pick<
        ArcaInvoice,
        | 'date'
        | 'puntoVenta'
        | 'invoiceType'
        | 'invoiceNumber'
        | 'total'
        | 'currency'
        | 'currencyRate'
        | 'clientDocType'
        | 'clientDocNumber'
        | 'cae'
    >,
    emitterCuit: string
): ArcaQrPayload {
    const cleanEmitterCuit = Number(cleanDigits(emitterCuit)) || 0;
    const docType = invoice.clientDocType === 0 ? 99 : invoice.clientDocType;
    const docNro = docType === 99 ? 0 : Number(cleanDigits(invoice.clientDocNumber)) || 0;
    return {
        ver: 1,
        fecha: arcaDateToIso(invoice.date),
        cuit: cleanEmitterCuit,
        ptoVta: Number(invoice.puntoVenta) || 1,
        tipoCmp: Number(invoice.invoiceType) || 11,
        nroCmp: Number(invoice.invoiceNumber) || 0,
        importe: round2(Number(invoice.total) || 0),
        moneda: invoice.currency || 'PES',
        ctz: Number(invoice.currencyRate) || 1,
        tipoDocRec: docType,
        nroDocRec: docNro,
        tipoCodAut: 'E',
        codAut: Number(cleanDigits(invoice.cae)) || 0,
    };
}

function toBase64Utf8(str: string): string {
    if (typeof Buffer !== 'undefined') {
        return Buffer.from(str, 'utf8').toString('base64');
    }
    const bytes = new TextEncoder().encode(str);
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

function fromBase64Utf8(b64: string): string {
    if (typeof Buffer !== 'undefined') {
        return Buffer.from(b64, 'base64').toString('utf8');
    }
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
        bytes[i] = binary.charCodeAt(i);
    }
    return new TextDecoder().decode(bytes);
}

export function buildArcaQrUrl(
    invoice: Parameters<typeof buildArcaQrPayload>[0],
    emitterCuit: string
): string {
    const payload = buildArcaQrPayload(invoice, emitterCuit);
    const encoded = toBase64Utf8(JSON.stringify(payload));
    return `https://www.arca.gob.ar/fe/qr/?p=${encodeURIComponent(encoded)}`;
}

export function parseArcaQrUrl(url: string): ArcaQrPayload | null {
    try {
        const parsed = new URL(url);
        const p = parsed.searchParams.get('p');
        if (!p) return null;
        return JSON.parse(fromBase64Utf8(p)) as ArcaQrPayload;
    } catch {
        return null;
    }
}

export interface InvoiceValidationInput {
    emitterCuit?: string;
    puntoVenta?: number;
    voucherType: number;
    concept: number;
    clientName: string;
    clientDocType: number;
    clientDocNumber: string;
    clientIvaCondition?: number;
    items: ArcaInvoiceItem[];
    total: number;
    serviceFrom?: string;
    serviceTo?: string;
    associatedVoucher?: ArcaAssociatedVoucher;
}

export function validateInvoiceBeforeEmit(input: InvoiceValidationInput): string[] {
    const errors: string[] = [];
    const meta = VOUCHER_META[input.voucherType];

    if (!meta) {
        errors.push(`Tipo de comprobante no soportado (${input.voucherType}).`);
        return errors;
    }

    const emitterCheck = validateCuit(input.emitterCuit || '');
    if (!emitterCheck.valid) {
        errors.push(`CUIT emisor inválido: ${emitterCheck.reason}`);
    }

    if (!input.puntoVenta || input.puntoVenta < 1 || input.puntoVenta > 99999) {
        errors.push('El Punto de Venta debe estar entre 1 y 99999.');
    }

    if (!input.clientName.trim()) {
        errors.push('Ingresá el nombre o razón social del receptor.');
    }

    if (meta.letter === 'A') {
        if (input.clientDocType !== 80) {
            errors.push('Los comprobantes tipo A requieren obligatoriamente CUIT (Tipo 80) del receptor.');
        } else {
            const clientCuitCheck = validateCuit(input.clientDocNumber);
            if (!clientCuitCheck.valid) {
                errors.push(`CUIT del cliente inválido: ${clientCuitCheck.reason}`);
            }
        }
        if (input.clientIvaCondition && ![1, 6, 13, 16].includes(input.clientIvaCondition)) {
            errors.push('Los comprobantes tipo A solo pueden emitirse a Responsables Inscriptos o Monotributistas.');
        }
    } else if (input.clientDocType === 80 || input.clientDocType === 86) {
        const docCheck = validateCuit(input.clientDocNumber);
        if (!docCheck.valid) {
            errors.push(`Documento del cliente inválido: ${docCheck.reason}`);
        }
    } else if (input.clientDocType !== 99 && input.clientDocType !== 0) {
        const digits = cleanDigits(input.clientDocNumber);
        if (digits.length < 6) {
            errors.push('El número de documento del cliente debe tener al menos 6 dígitos.');
        }
    }

    if (!input.items || input.items.length === 0) {
        errors.push('Agregá al menos un ítem o servicio.');
    } else {
        const emptyDesc = input.items.some((i) => !i.description.trim());
        if (emptyDesc) errors.push('Todos los ítems deben tener descripción.');
    }

    if (input.total <= 0) {
        errors.push('El importe total del comprobante debe ser mayor a 0.');
    }

    if (input.concept !== 1) {
        if (!input.serviceFrom || !input.serviceTo) {
            errors.push('Para Servicios debés indicar el período "Desde" y "Hasta".');
        } else if (cleanDigits(input.serviceFrom) > cleanDigits(input.serviceTo)) {
            errors.push('La fecha "Desde" del servicio no puede ser posterior a "Hasta".');
        }
    }

    if (meta.requiresAssociatedVoucher) {
        const assoc = input.associatedVoucher;
        if (!assoc || !assoc.tipo || !assoc.ptoVta || !assoc.nro) {
            errors.push(`${meta.name} requiere indicar el comprobante asociado (Tipo, Punto de Venta y Número).`);
        }
    }

    return errors;
}

export interface BillingMetrics {
    totalInvoicesCount: number;
    totalCreditNotesCount: number;
    grossInvoiced: number;
    totalCredited: number;
    netInvoiced: number;
    totalIva: number;
    prodCount: number;
    homoCount: number;
}

export function computeBillingMetrics(invoices: ArcaInvoice[]): BillingMetrics {
    let totalInvoicesCount = 0;
    let totalCreditNotesCount = 0;
    let grossInvoiced = 0;
    let totalCredited = 0;
    let totalIva = 0;
    let prodCount = 0;
    let homoCount = 0;

    for (const inv of invoices) {
        const meta = VOUCHER_META[inv.invoiceType];
        const isNc = meta?.kind === 'nc';
        const amt = Number(inv.total) || 0;
        const iva = Number(inv.ivaAmount) || 0;

        if (inv.mode === 'prod') prodCount++;
        else homoCount++;

        if (isNc) {
            totalCreditNotesCount++;
            totalCredited = round2(totalCredited + amt);
            totalIva = round2(totalIva - iva);
        } else {
            totalInvoicesCount++;
            grossInvoiced = round2(grossInvoiced + amt);
            totalIva = round2(totalIva + iva);
        }
    }

    return {
        totalInvoicesCount,
        totalCreditNotesCount,
        grossInvoiced,
        totalCredited,
        netInvoiced: round2(grossInvoiced - totalCredited),
        totalIva,
        prodCount,
        homoCount,
    };
}

function escapeCsvCell(val: string | number | undefined | null): string {
    const str = String(val ?? '');
    if (/[",;\n]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
}

export function buildLibroIvaVentasCsv(invoices: ArcaInvoice[]): string {
    const headers = [
        'Fecha',
        'Tipo Comprobante',
        'Codigo ARCA',
        'Punto de Venta',
        'Numero',
        'Tipo Doc Receptor',
        'Nro Doc Receptor',
        'Denominacion Receptor',
        'Condicion IVA Receptor',
        'Moneda',
        'Cotizacion',
        'Neto Gravado',
        'No Gravado',
        'Exento',
        'IVA',
        'Otros Tributos',
        'Total',
        'CAE',
        'Vto CAE',
        'Modo',
    ];

    const rows = invoices.map((inv) => {
        const meta = VOUCHER_META[inv.invoiceType];
        const sign = meta?.kind === 'nc' ? -1 : 1;
        return [
            arcaDateToDisplay(inv.date),
            inv.invoiceTypeName || meta?.name || `Tipo ${inv.invoiceType}`,
            inv.invoiceType,
            String(inv.puntoVenta).padStart(5, '0'),
            String(inv.invoiceNumber).padStart(8, '0'),
            inv.clientDocTypeName || DOC_TYPES[inv.clientDocType] || inv.clientDocType,
            inv.clientDocNumber || '0',
            inv.clientName,
            inv.clientIvaConditionName || (inv.clientIvaCondition ? IVA_CONDITIONS[inv.clientIvaCondition] : ''),
            inv.currency || 'PES',
            inv.currencyRate || 1,
            round2((inv.netoGravado ?? inv.subtotal ?? 0) * sign).toFixed(2),
            round2((inv.netoNoGravado ?? 0) * sign).toFixed(2),
            round2((inv.netoExento ?? 0) * sign).toFixed(2),
            round2((inv.ivaAmount ?? 0) * sign).toFixed(2),
            round2((inv.tributosAmount ?? 0) * sign).toFixed(2),
            round2((inv.total ?? 0) * sign).toFixed(2),
            inv.cae,
            inv.caeExpiration,
            inv.mode === 'prod' ? 'Producción' : 'Homologación',
        ].map(escapeCsvCell).join(';');
    });

    return '\uFEFF' + [headers.join(';'), ...rows].join('\n');
}

export function normalizeDomainInput(raw: string): { valid: boolean; domain: string; reason?: string } {
    const trimmed = raw.trim().toLowerCase()
        .replace(/^https?:\/\//, '')
        .replace(/\/.*$/, '')
        .replace(/:\d+$/, '');
    if (!trimmed) {
        return { valid: false, domain: '', reason: 'Ingresá un dominio válido.' };
    }
    const domainRegex = /^(?!-)(?:[a-z0-9-]{1,63}\.)+[a-z]{2,}$/;
    if (!domainRegex.test(trimmed)) {
        return { valid: false, domain: trimmed, reason: 'Formato de dominio inválido (ej: viajes.com.ar).' };
    }
    return { valid: true, domain: trimmed };
}

export function computeCoverageAreaKm2(radiusKm: number): number {
    const r = Math.max(0, Number(radiusKm) || 0);
    return Math.round(Math.PI * r * r);
}
