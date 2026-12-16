import type {
  ArcaInvoice,
  ArcaInvoiceDesign,
  ArcaInvoiceTemplate,
  ArcaSettings,
} from './types';
import { VOUCHER_META, computeVoucherTotals } from './arca-utils';

export type RgbTuple = [number, number, number];

export interface InvoiceTemplateOption {
  id: ArcaInvoiceTemplate;
  name: string;
  description: string;
  defaultPrimary: string;
  defaultSecondary: string;
}

export const INVOICE_TEMPLATE_OPTIONS: InvoiceTemplateOption[] = [
  {
    id: 'turismo',
    name: 'Turismo Firma',
    description: 'Diseño exclusivo de agencia con banda superior de marca, logo destacado y totales en tarjeta.',
    defaultPrimary: '#E95289',
    defaultSecondary: '#0F172A',
  },
  {
    id: 'ejecutivo',
    name: 'Ejecutivo',
    description: 'Encabezado oscuro sobrio, tipografía limpia y franja de acento por comprobante.',
    defaultPrimary: '#1D4ED8',
    defaultSecondary: '#0F172A',
  },
  {
    id: 'moderno',
    name: 'Moderno Editorial',
    description: 'Cabezal claro con barra lateral de color, logo circular y tablas aireadas.',
    defaultPrimary: '#0F766E',
    defaultSecondary: '#1E293B',
  },
  {
    id: 'clasico',
    name: 'Clásico Fiscal',
    description: 'Estética oficial tradicional con doble marco elegante y sello corporativo.',
    defaultPrimary: '#334155',
    defaultSecondary: '#0F172A',
  },
];

export const INVOICE_BRAND_PALETTES: Array<{
  label: string;
  primaryColor: string;
  secondaryColor: string;
}> = [
  { label: 'Magenta Yo Te Llevo', primaryColor: '#E95289', secondaryColor: '#0F172A' },
  { label: 'Azul Corporativo', primaryColor: '#1D4ED8', secondaryColor: '#0F172A' },
  { label: 'Esmeralda Turismo', primaryColor: '#0F766E', secondaryColor: '#134E4A' },
  { label: 'Índigo Premium', primaryColor: '#4F46E5', secondaryColor: '#1E1B4B' },
  { label: 'Borgoña Clásico', primaryColor: '#9F1239', secondaryColor: '#1C1917' },
  { label: 'Pizarra Grafito', primaryColor: '#334155', secondaryColor: '#020617' },
];

export interface VoucherVisualIdentity {
  accentHex: string;
  softHex: string;
  badgeSubtitle: string;
  documentKindLabel: string;
}

export const DEFAULT_INVOICE_DESIGN: Required<
  Pick<
    ArcaInvoiceDesign,
    | 'template'
    | 'primaryColor'
    | 'secondaryColor'
    | 'useSiteLogo'
    | 'showLogo'
    | 'tagline'
    | 'showVoucherColorIdentity'
    | 'showCornerAccent'
    | 'showSummaryBanner'
  >
> & { logoUrl: string } = {
  template: 'turismo',
  primaryColor: '#E95289',
  secondaryColor: '#0F172A',
  logoUrl: '',
  useSiteLogo: true,
  showLogo: true,
  tagline: 'Viajes grupales · Turismo Nacional e Internacional',
  showVoucherColorIdentity: true,
  showCornerAccent: true,
  showSummaryBanner: true,
};

export function hexToRgb(hex: string, fallback: RgbTuple = [15, 23, 42]): RgbTuple {
  const clean = (hex || '').trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) {
    return [
      parseInt(clean.slice(0, 2), 16),
      parseInt(clean.slice(2, 4), 16),
      parseInt(clean.slice(4, 6), 16),
    ];
  }
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  return fallback;
}

export function mixRgbWithWhite(rgb: RgbTuple, amount = 0.92): RgbTuple {
  const ratio = Math.min(1, Math.max(0, amount));
  return [
    Math.round(rgb[0] + (255 - rgb[0]) * ratio),
    Math.round(rgb[1] + (255 - rgb[1]) * ratio),
    Math.round(rgb[2] + (255 - rgb[2]) * ratio),
  ];
}

export function getVoucherVisualIdentity(
  invoiceType: number,
  brandPrimaryHex = '#E95289'
): VoucherVisualIdentity {
  const meta = VOUCHER_META[invoiceType] || VOUCHER_META[11];

  if (meta.kind === 'nc') {
    return {
      accentHex: '#B45309',
      softHex: '#FEF3C7',
      badgeSubtitle: `Ajuste / Anulación · Tipo ${meta.letter}`,
      documentKindLabel: 'NOTA DE CRÉDITO',
    };
  }
  if (meta.kind === 'nd') {
    return {
      accentHex: '#6D28D9',
      softHex: '#EDE9FE',
      badgeSubtitle: `Cargo Adicional · Tipo ${meta.letter}`,
      documentKindLabel: 'NOTA DE DÉBITO',
    };
  }
  if (meta.letter === 'A') {
    return {
      accentHex: '#1D4ED8',
      softHex: '#DBEAFE',
      badgeSubtitle: 'IVA Discriminado · Responsable Inscripto',
      documentKindLabel: 'FACTURA A',
    };
  }
  if (meta.letter === 'B') {
    return {
      accentHex: '#0F766E',
      softHex: '#CCFBF1',
      badgeSubtitle: 'Consumidor Final / Exento',
      documentKindLabel: 'FACTURA B',
    };
  }
  return {
    accentHex: brandPrimaryHex || '#E95289',
    softHex: '#FCE7F3',
    badgeSubtitle: 'Comprobante Monotributo',
    documentKindLabel: 'FACTURA C',
  };
}

export interface ResolvedArcaInvoiceDesign {
  template: ArcaInvoiceTemplate;
  brandPrimaryHex: string;
  voucherAccentHex: string;
  secondaryHex: string;
  primaryRgb: RgbTuple;
  voucherAccentRgb: RgbTuple;
  secondaryRgb: RgbTuple;
  softTintRgb: RgbTuple;
  borderRgb: RgbTuple;
  logoUrl: string | null;
  showLogo: boolean;
  tagline: string;
  voucherBadgeSubtitle: string;
  documentKindLabel: string;
  showVoucherColorIdentity: boolean;
  showCornerAccent: boolean;
  showSummaryBanner: boolean;
}

export function resolveInvoiceDesignSpec(
  invoiceType: number,
  design?: ArcaInvoiceDesign | null,
  options: { siteLogoUrl?: string | null; legacySettingsLogoUrl?: string | null } = {}
): ResolvedArcaInvoiceDesign {
  const template: ArcaInvoiceTemplate = design?.template || DEFAULT_INVOICE_DESIGN.template;
  const brandPrimaryHex = design?.primaryColor || DEFAULT_INVOICE_DESIGN.primaryColor;
  const secondaryHex = design?.secondaryColor || DEFAULT_INVOICE_DESIGN.secondaryColor;
  const showVoucherColorIdentity =
    design?.showVoucherColorIdentity ?? DEFAULT_INVOICE_DESIGN.showVoucherColorIdentity;
  const useSiteLogo = design?.useSiteLogo ?? DEFAULT_INVOICE_DESIGN.useSiteLogo;
  const showLogo = design?.showLogo ?? DEFAULT_INVOICE_DESIGN.showLogo;

  const customLogo = design?.logoUrl?.trim() || options.legacySettingsLogoUrl?.trim() || '';
  const siteLogo = options.siteLogoUrl?.trim() || '';
  const resolvedLogoUrl = useSiteLogo ? siteLogo || customLogo || null : customLogo || siteLogo || null;

  const identity = getVoucherVisualIdentity(invoiceType, brandPrimaryHex);
  const voucherAccentHex = showVoucherColorIdentity ? identity.accentHex : brandPrimaryHex;

  const primaryRgb = hexToRgb(brandPrimaryHex, [233, 82, 137]);
  const voucherAccentRgb = hexToRgb(voucherAccentHex, primaryRgb);
  const secondaryRgb = hexToRgb(secondaryHex, [15, 23, 42]);
  const softTintRgb = mixRgbWithWhite(voucherAccentRgb, 0.92);
  const borderRgb: RgbTuple = [203, 213, 225];

  return {
    template,
    brandPrimaryHex,
    voucherAccentHex,
    secondaryHex,
    primaryRgb,
    voucherAccentRgb,
    secondaryRgb,
    softTintRgb,
    borderRgb,
    logoUrl: showLogo ? resolvedLogoUrl : null,
    showLogo,
    tagline:
      design?.tagline !== undefined ? design.tagline : DEFAULT_INVOICE_DESIGN.tagline,
    voucherBadgeSubtitle: identity.badgeSubtitle,
    documentKindLabel: identity.documentKindLabel,
    showVoucherColorIdentity,
    showCornerAccent: design?.showCornerAccent ?? DEFAULT_INVOICE_DESIGN.showCornerAccent,
    showSummaryBanner: design?.showSummaryBanner ?? DEFAULT_INVOICE_DESIGN.showSummaryBanner,
  };
}

export function buildSampleArcaInvoice(
  invoiceType: number,
  settings?: ArcaSettings | null
): ArcaInvoice {
  const meta = VOUCHER_META[invoiceType] || VOUCHER_META[11];
  const rawItems = [
    {
      id: 'sample-1',
      description: 'Paquete turístico Bariloche 7 noches — Bus cama + Hotel 4★ (2 pasajeros)',
      quantity: 2,
      unitPrice: meta.noIva ? 385000 : 318181.82,
      discountPercent: 0,
      ivaRate: meta.noIva ? 0 : 21,
      taxMode: 'gravado' as const,
      subtotal: 0,
    },
    {
      id: 'sample-2',
      description: 'Excursión Circuito Chico y Cerro Catedral con coordinación',
      quantity: 2,
      unitPrice: meta.noIva ? 45000 : 37190.08,
      discountPercent: 10,
      ivaRate: meta.noIva ? 0 : 21,
      taxMode: 'gravado' as const,
      subtotal: 0,
    },
  ];

  const totals = computeVoucherTotals(rawItems, meta.code);
  const isTypeA = meta.letter === 'A';
  const today = new Date();
  const yyyymmdd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`;
  const expDate = new Date(today.getTime() + 10 * 24 * 60 * 60 * 1000);
  const expStr = `${expDate.getFullYear()}${String(expDate.getMonth() + 1).padStart(2, '0')}${String(expDate.getDate()).padStart(2, '0')}`;

  return {
    id: `sample-${meta.code}`,
    invoiceNumber: 128,
    invoiceType: meta.code,
    invoiceTypeName: meta.name,
    puntoVenta: settings?.puntoVenta || 1,
    cae: '74518293041562',
    caeExpiration: expStr,
    clientName: isTypeA ? 'TURISMO DEL SUR S.R.L.' : 'María Belén Fernández',
    clientAddress: isTypeA
      ? 'Av. Santa Fe 2450, CABA'
      : 'Bv. Oroño 1180, Rosario, Santa Fe',
    clientDocType: isTypeA ? 80 : 96,
    clientDocTypeName: isTypeA ? 'CUIT' : 'DNI',
    clientDocNumber: isTypeA ? '30-71524890-4' : '34892115',
    clientIvaCondition: isTypeA ? 1 : 5,
    clientIvaConditionName: isTypeA ? 'IVA Responsable Inscripto' : 'Consumidor Final',
    saleCondition: settings?.defaultSaleCondition || 'Transferencia bancaria',
    concept: 2,
    currency: 'PES',
    currencyRate: 1,
    items: totals.items,
    subtotal: totals.subtotal,
    netoGravado: totals.netoGravado,
    netoNoGravado: totals.netoNoGravado,
    netoExento: totals.netoExento,
    ivaAmount: totals.ivaAmount,
    tributosAmount: totals.tributosAmount,
    ivaBreakdown: totals.ivaBreakdown,
    total: totals.total,
    date: yyyymmdd,
    serviceFrom: yyyymmdd,
    serviceTo: expStr,
    paymentDueDate: expStr,
    associatedVoucher: meta.requiresAssociatedVoucher
      ? {
          tipo: meta.letter === 'A' ? 1 : meta.letter === 'B' ? 6 : 11,
          ptoVta: settings?.puntoVenta || 1,
          nro: 127,
        }
      : undefined,
    mode: settings?.mode || 'homo',
    observations: 'Reserva #YTL-2026 — Gracias por viajar con nosotros.',
  };
}
