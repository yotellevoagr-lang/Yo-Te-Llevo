import type {
  Benefit,
  BenefitCategory,
  BenefitDesign,
  CommunityPoll,
  CommunityPost,
  CommunityPostCategory,
  DiscountType,
  EligibleAudience,
  VisibilityScope,
} from './types';

export const BENEFIT_CATEGORY_LABELS: Record<BenefitCategory, string> = {
  temporada: 'Temporada',
  bienvenida: 'Bienvenida',
  fidelidad: 'Club Fidelidad',
  cumpleanos: 'Cumpleaños',
  grupos: 'Grupos y Familias',
  relampago: 'Oferta Relámpago',
  general: 'General',
};

export const POST_CATEGORY_LABELS: Record<CommunityPostCategory, string> = {
  novedad: 'Novedad',
  promo: 'Promoción',
  viaje: 'Nueva Salida',
  encuesta: 'Encuesta',
  galeria: 'Galería de Viaje',
  aviso: 'Aviso Importante',
};

export interface BenefitTemplatePreset {
  id: string;
  label: string;
  subtitle: string;
  codePrefix: string;
  title: string;
  description: string;
  category: BenefitCategory;
  discountType: DiscountType;
  discountValue: number;
  maxUsesTotal: number;
  maxUsesPerPassenger: number;
  maxPassengersPerUse: number;
  minPurchaseAmount: number;
  minPassengers: number;
  validDays: number;
  eligibleAudience: EligibleAudience;
  visibilityScope: VisibilityScope;
  terms: string;
  design: BenefitDesign;
}

export const BENEFIT_TEMPLATES: BenefitTemplatePreset[] = [
  {
    id: 'bienvenida',
    label: 'Bienvenida',
    subtitle: '10% OFF primer viaje',
    codePrefix: 'HOLA',
    title: '10% OFF en tu primer viaje',
    description: 'Descuento de bienvenida para nuevos viajeros registrados en la plataforma.',
    category: 'bienvenida',
    discountType: 'percentage',
    discountValue: 10,
    maxUsesTotal: 0,
    maxUsesPerPassenger: 1,
    maxPassengersPerUse: 2,
    minPurchaseAmount: 0,
    minPassengers: 1,
    validDays: 60,
    eligibleAudience: 'all',
    visibilityScope: 'public',
    terms: 'Válido para nuevas reservas. No acumulable con otras promociones vigentes.',
    design: { layoutPreset: 'bold', accentColor: '#E95289' },
  },
  {
    id: 'grupos',
    label: 'Grupo / Familia',
    subtitle: '15% OFF desde 4 pax',
    codePrefix: 'GRUPO',
    title: '15% OFF Viajando en Grupo',
    description: 'Ideal para familias o grupos de amigos a partir de 4 pasajeros en la misma reserva.',
    category: 'grupos',
    discountType: 'percentage',
    discountValue: 15,
    maxUsesTotal: 100,
    maxUsesPerPassenger: 2,
    maxPassengersPerUse: 8,
    minPurchaseAmount: 0,
    minPassengers: 4,
    validDays: 90,
    eligibleAudience: 'all',
    visibilityScope: 'public',
    terms: 'Aplica reservando 4 o más lugares juntos en la misma salida.',
    design: { layoutPreset: 'elegant', accentColor: '#0F766E' },
  },
  {
    id: 'relampago',
    label: 'Flash 48hs',
    subtitle: '$25.000 OFF cupo limitado',
    codePrefix: 'FLASH',
    title: 'Bono Relámpago $25.000 OFF',
    description: 'Descuento directo por tiempo limitado para salidas seleccionadas. ¡Últimos cupos!',
    category: 'relampago',
    discountType: 'fixed',
    discountValue: 25000,
    maxUsesTotal: 25,
    maxUsesPerPassenger: 1,
    maxPassengersPerUse: 2,
    minPurchaseAmount: 100000,
    minPassengers: 1,
    validDays: 3,
    eligibleAudience: 'all',
    visibilityScope: 'public',
    terms: 'Válido hasta agotar los 25 cupones o finalizar la vigencia. Compra mínima $100.000.',
    design: { layoutPreset: 'bold', accentColor: '#D97706' },
  },
  {
    id: 'fidelidad',
    label: 'Viajero VIP',
    subtitle: '20% OFF clientes frecuentes',
    codePrefix: 'VIP',
    title: '20% OFF Club Viajero Frecuente',
    description: 'Beneficio exclusivo en agradecimiento por volver a elegirnos en tus viajes.',
    category: 'fidelidad',
    discountType: 'percentage',
    discountValue: 20,
    maxUsesTotal: 0,
    maxUsesPerPassenger: 2,
    maxPassengersPerUse: 4,
    minPurchaseAmount: 0,
    minPassengers: 1,
    validDays: 120,
    eligibleAudience: 'recurrent',
    visibilityScope: 'registered',
    terms: 'Exclusivo para viajeros frecuentes con reservas previas confirmadas.',
    design: { layoutPreset: 'elegant', accentColor: '#7C3AED' },
  },
  {
    id: 'cumpleanos',
    label: 'Cumpleaños',
    subtitle: '$20.000 de regalo',
    codePrefix: 'CUMPLE',
    title: 'Regalo de Cumpleaños $20.000 OFF',
    description: '¡Feliz cumpleaños! Te regalamos un bono especial para usar durante tu mes.',
    category: 'cumpleanos',
    discountType: 'fixed',
    discountValue: 20000,
    maxUsesTotal: 0,
    maxUsesPerPassenger: 1,
    maxPassengersPerUse: 2,
    minPurchaseAmount: 0,
    minPassengers: 1,
    validDays: 30,
    eligibleAudience: 'selected',
    visibilityScope: 'private',
    terms: 'Válido por 30 días desde la fecha de emisión para cualquier salida activa.',
    design: { layoutPreset: 'minimal', accentColor: '#2563EB' },
  },
];

export type LoyaltyTierId = 'explorador' | 'viajero' | 'frecuente' | 'embajador';

export interface LoyaltyTierInfo {
  id: LoyaltyTierId;
  name: string;
  tripsCount: number;
  minTrips: number;
  nextTierName: string | null;
  tripsToNext: number;
  progressPercent: number;
  perks: string[];
}

export function computeLoyaltyTier(completedTripsCount: number): LoyaltyTierInfo {
  const safeCount = Math.max(0, Math.floor(completedTripsCount || 0));

  if (safeCount >= 10) {
    return {
      id: 'embajador',
      name: 'Embajador VIP',
      tripsCount: safeCount,
      minTrips: 10,
      nextTierName: null,
      tripsToNext: 0,
      progressPercent: 100,
      perks: [
        'Acceso anticipado a salidas y promociones exclusivas',
        'Prioridad en elección de ubicación y beneficios especiales',
        'Cupones VIP acumulados durante todo el año',
      ],
    };
  }

  if (safeCount >= 5) {
    return {
      id: 'frecuente',
      name: 'Viajero Frecuente',
      tripsCount: safeCount,
      minTrips: 5,
      nextTierName: 'Embajador VIP',
      tripsToNext: 10 - safeCount,
      progressPercent: Math.round(((safeCount - 5) / 5) * 100),
      perks: [
        'Descuentos preferenciales para clientes recurrentes',
        'Cupones especiales en fechas y escapadas de temporada',
      ],
    };
  }

  if (safeCount >= 2) {
    return {
      id: 'viajero',
      name: 'Viajero Activo',
      tripsCount: safeCount,
      minTrips: 2,
      nextTierName: 'Viajero Frecuente',
      tripsToNext: 5 - safeCount,
      progressPercent: Math.round(((safeCount - 2) / 3) * 100),
      perks: [
        'Acceso a cupones de temporada y beneficios para grupos',
        'Novedades anticipadas desde la Comunidad',
      ],
    };
  }

  return {
    id: 'explorador',
    name: 'Explorador',
    tripsCount: safeCount,
    minTrips: 0,
    nextTierName: 'Viajero Activo',
    tripsToNext: Math.max(0, 2 - safeCount),
    progressPercent: Math.round((safeCount / 2) * 100),
    perks: [
      'Cupones de bienvenida y ofertas relámpago',
      'Sumá 2 viajes para desbloquear el nivel Viajero Activo',
    ],
  };
}

export interface DiscountCalculationResult {
  valid: boolean;
  reason?: string;
  originalAmount: number;
  discountAmount: number;
  finalAmount: number;
}

export function calculateBenefitDiscount(
  benefit: Pick<
    Benefit,
    | 'discountType'
    | 'discountValue'
    | 'status'
    | 'validFrom'
    | 'validUntil'
    | 'maxUsesTotal'
    | 'currentUsesTotal'
    | 'minPurchaseAmount'
    | 'minPassengers'
    | 'applicableTripIds'
  >,
  orderAmount: number,
  options: {
    paxCount?: number;
    tripId?: string;
    now?: Date;
  } = {}
): DiscountCalculationResult {
  const safeAmount = Math.max(0, Number(orderAmount) || 0);
  const paxCount = Math.max(1, Math.floor(options.paxCount ?? 1));
  const now = options.now ?? new Date();

  const fail = (reason: string): DiscountCalculationResult => ({
    valid: false,
    reason,
    originalAmount: safeAmount,
    discountAmount: 0,
    finalAmount: safeAmount,
  });

  if (benefit.status === 'inactive' || benefit.status === 'draft') {
    return fail('Este beneficio está pausado o en borrador.');
  }

  const validFrom = new Date(benefit.validFrom);
  const validUntil = new Date(benefit.validUntil);
  if (!Number.isNaN(validFrom.getTime()) && validFrom > now) {
    return fail('Este beneficio todavía no comenzó su vigencia.');
  }
  if (benefit.status === 'expired' || (!Number.isNaN(validUntil.getTime()) && validUntil < now)) {
    return fail('Este beneficio ya expiró.');
  }

  if (benefit.maxUsesTotal > 0 && benefit.currentUsesTotal >= benefit.maxUsesTotal) {
    return fail('Se alcanzó el cupo máximo de canjes para este código.');
  }

  if (benefit.minPurchaseAmount && benefit.minPurchaseAmount > 0 && safeAmount < benefit.minPurchaseAmount) {
    return fail(
      `Requiere una compra mínima de $${benefit.minPurchaseAmount.toLocaleString('es-AR')}.`
    );
  }

  if (benefit.minPassengers && benefit.minPassengers > 1 && paxCount < benefit.minPassengers) {
    return fail(`Requiere al menos ${benefit.minPassengers} pasajeros en la reserva.`);
  }

  if (
    options.tripId &&
    Array.isArray(benefit.applicableTripIds) &&
    benefit.applicableTripIds.length > 0 &&
    !benefit.applicableTripIds.includes(options.tripId)
  ) {
    return fail('Este código no aplica para el viaje seleccionado.');
  }

  let discountAmount = 0;
  if (benefit.discountType === 'percentage') {
    const pct = Math.min(100, Math.max(0, Number(benefit.discountValue) || 0));
    discountAmount = Math.round((safeAmount * pct) / 100);
  } else {
    discountAmount = Math.min(safeAmount, Math.max(0, Number(benefit.discountValue) || 0));
  }

  return {
    valid: true,
    originalAmount: safeAmount,
    discountAmount,
    finalAmount: Math.max(0, safeAmount - discountAmount),
  };
}

export function sortCommunityPosts<
  T extends Pick<CommunityPost, 'pinned' | 'createdAt'>
>(posts: T[]): T[] {
  return [...posts].sort((a, b) => {
    const pinDiff = Number(Boolean(b.pinned)) - Number(Boolean(a.pinned));
    if (pinDiff !== 0) return pinDiff;
    const timeA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
    const timeB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
    return timeB - timeA;
  });
}

export interface ComputedPollOption {
  id: string;
  label: string;
  votes: number;
  percentage: number;
  isLeading: boolean;
}

export interface ComputedPollResult {
  totalVotes: number;
  options: ComputedPollOption[];
  isClosed: boolean;
}

export function computePollResults(
  poll: CommunityPoll,
  now: Date = new Date()
): ComputedPollResult {
  const safeOptions = Array.isArray(poll.options) ? poll.options : [];
  const totalVotes = safeOptions.reduce((sum, opt) => sum + Math.max(0, Number(opt.votes) || 0), 0);
  const maxVotes = safeOptions.reduce((max, opt) => Math.max(max, Number(opt.votes) || 0), 0);

  const closesAtDate = poll.closesAt ? new Date(poll.closesAt) : null;
  const isClosed = Boolean(closesAtDate && !Number.isNaN(closesAtDate.getTime()) && closesAtDate < now);

  const options: ComputedPollOption[] = safeOptions.map((opt) => {
    const votes = Math.max(0, Number(opt.votes) || 0);
    const percentage = totalVotes > 0 ? Math.round((votes / totalVotes) * 100) : 0;
    return {
      id: opt.id,
      label: opt.label,
      votes,
      percentage,
      isLeading: totalVotes > 0 && votes === maxVotes && maxVotes > 0,
    };
  });

  return {
    totalVotes,
    options,
    isClosed,
  };
}

export function getTotalPostReactions(
  summary?: CommunityPost['reactionSummary'] | null
): number {
  if (!summary) return 0;
  return (
    Math.max(0, Number(summary.likes) || 0) +
    Math.max(0, Number(summary.loves) || 0) +
    Math.max(0, Number(summary.fires) || 0) +
    Math.max(0, Number(summary.parties) || 0)
  );
}

export function buildBenefitWhatsAppText(
  benefit: Pick<
    Benefit,
    'title' | 'code' | 'discountType' | 'discountValue' | 'description' | 'validUntil' | 'minPurchaseAmount' | 'minPassengers'
  >,
  brandName = 'YO TE LLEVO'
): string {
  const discountLabel =
    benefit.discountType === 'percentage'
      ? `${benefit.discountValue}% OFF`
      : `$${benefit.discountValue.toLocaleString('es-AR')} OFF`;
  const validDate = benefit.validUntil
    ? new Date(benefit.validUntil).toLocaleDateString('es-AR')
    : '';

  const lines = [
    `*${brandName} — Beneficio Especial*`,
    `${benefit.title} (*${discountLabel}*)`,
    benefit.description ? benefit.description : '',
    `Código promocional: *${benefit.code}*`,
    benefit.minPurchaseAmount && benefit.minPurchaseAmount > 0
      ? `Compra mínima: $${benefit.minPurchaseAmount.toLocaleString('es-AR')}`
      : '',
    benefit.minPassengers && benefit.minPassengers > 1
      ? `Válido desde ${benefit.minPassengers} pasajeros`
      : '',
    validDate ? `Vigente hasta: ${validDate}` : '',
    'Reclamalo desde tu cuenta en Mis Beneficios o presentalo al reservar.',
  ].filter(Boolean);

  return lines.join('\n');
}

export function buildPostWhatsAppText(
  post: Pick<CommunityPost, 'title' | 'content'>,
  brandName = 'YO TE LLEVO',
  shareUrl?: string
): string {
  const snippet =
    post.content.length > 260 ? `${post.content.slice(0, 257).trimEnd()}...` : post.content;
  const lines = [
    `*${brandName} — Comunidad*`,
    post.title ? `*${post.title}*` : '',
    snippet,
    shareUrl ? `Ver más: ${shareUrl}` : '',
  ].filter(Boolean);
  return lines.join('\n\n');
}

export interface ResolvedBenefitDesign {
  layoutPreset: 'minimal' | 'bold' | 'elegant' | 'ticket' | 'promo';
  accentColor: string;
  secondaryColor: string;
  backgroundColor: string;
  textColor: string;
  pattern: 'none' | 'dots' | 'stripes' | 'waves' | 'grid';
  badgeText: string;
  footerText: string;
  backgroundImageUrl: string;
  showLogo: boolean;
  showDashedCut: boolean;
}

export const COUPON_DESIGN_PRESETS: Array<{
  id: ResolvedBenefitDesign['layoutPreset'];
  label: string;
  description: string;
}> = [
  { id: 'bold', label: 'Impacto', description: 'Degradado vibrante de alto contraste' },
  { id: 'ticket', label: 'Ticket', description: 'Formato boleto con corte perforado' },
  { id: 'elegant', label: 'Elegante', description: 'Fondo oscuro sofisticado con acento' },
  { id: 'promo', label: 'Promo', description: 'Doble banda con bloque destacado' },
  { id: 'minimal', label: 'Minimal', description: 'Tarjeta clara, limpia y editorial' },
];

export const COUPON_PATTERN_OPTIONS: Array<{
  id: ResolvedBenefitDesign['pattern'];
  label: string;
}> = [
  { id: 'none', label: 'Liso' },
  { id: 'dots', label: 'Puntos' },
  { id: 'stripes', label: 'Diagonales' },
  { id: 'waves', label: 'Ondas' },
  { id: 'grid', label: 'Grilla' },
];

export const COUPON_COLOR_PALETTES: Array<{
  label: string;
  accentColor: string;
  secondaryColor: string;
}> = [
  { label: 'Magenta Marca', accentColor: '#E95289', secondaryColor: '#1E1B4B' },
  { label: 'Esmeralda', accentColor: '#0F766E', secondaryColor: '#0F172A' },
  { label: 'Ámbar Sol', accentColor: '#D97706', secondaryColor: '#451A03' },
  { label: 'Índigo Viaje', accentColor: '#4F46E5', secondaryColor: '#0F172A' },
  { label: 'Azul Océano', accentColor: '#0284C7', secondaryColor: '#082F49' },
  { label: 'Rubí', accentColor: '#DC2626', secondaryColor: '#450A0A' },
  { label: 'Pizarra VIP', accentColor: '#334155', secondaryColor: '#020617' },
];

export function resolveBenefitDesign(design?: BenefitDesign | null): ResolvedBenefitDesign {
  const preset = design?.layoutPreset || 'bold';
  const accentColor = design?.accentColor || '#E95289';
  const secondaryColor = design?.secondaryColor || '#0F172A';
  const isLight = preset === 'minimal';

  return {
    layoutPreset: preset,
    accentColor,
    secondaryColor,
    backgroundColor: design?.backgroundColor || (isLight ? '#FFFFFF' : secondaryColor),
    textColor: design?.textColor || (isLight ? '#0F172A' : '#FFFFFF'),
    pattern: design?.pattern || 'none',
    badgeText: design?.badgeText?.trim() || '',
    footerText: design?.footerText?.trim() || '',
    backgroundImageUrl: design?.backgroundImageUrl?.trim() || '',
    showLogo: design?.showLogo !== false,
    showDashedCut: design?.showDashedCut ?? preset === 'ticket',
  };
}

function drawCanvasPattern(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  pattern: ResolvedBenefitDesign['pattern'],
  strokeColor: string
) {
  if (pattern === 'none') return;
  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = strokeColor;

  if (pattern === 'dots') {
    for (let x = 28; x < width; x += 40) {
      for (let y = 28; y < height; y += 40) {
        ctx.beginPath();
        ctx.arc(x, y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else if (pattern === 'stripes') {
    ctx.lineWidth = 2;
    for (let x = -height; x < width + height; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + height, height);
      ctx.stroke();
    }
  } else if (pattern === 'grid') {
    ctx.lineWidth = 1.5;
    for (let x = 44; x < width; x += 44) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 44; y < height; y += 44) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }
  } else if (pattern === 'waves') {
    ctx.lineWidth = 2;
    for (let y = 50; y < height; y += 64) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 24) {
        const wy = y + Math.sin(x / 48) * 14;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
  }

  ctx.restore();
}

function loadHtmlImageSafe(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (typeof Image === 'undefined' || !src) {
      resolve(null);
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function paintCouponCanvas(
  ctx: CanvasRenderingContext2D,
  canvas: HTMLCanvasElement,
  benefit: Pick<
    Benefit,
    'title' | 'code' | 'discountType' | 'discountValue' | 'description' | 'validUntil' | 'design' | 'terms'
  >,
  brandName: string,
  loadedBgImage?: HTMLImageElement | null,
  loadedLogoImage?: HTMLImageElement | null
) {
  const W = canvas.width;
  const H = canvas.height;
  const resolved = resolveBenefitDesign(benefit.design);
  const { layoutPreset: preset, accentColor: accent, secondaryColor: secondary } = resolved;
  const isLight = preset === 'minimal';

  // Background fill
  if (preset === 'elegant') {
    ctx.fillStyle = secondary || '#0F172A';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = accent;
    ctx.fillRect(0, 0, W, 14);
    ctx.fillRect(0, H - 14, W, 14);
  } else if (preset === 'minimal') {
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = '#E2E8F0';
    ctx.lineWidth = 4;
    ctx.strokeRect(20, 20, W - 40, H - 40);
    ctx.fillStyle = accent;
    ctx.fillRect(20, 20, W - 40, 12);
  } else if (preset === 'promo') {
    ctx.fillStyle = secondary || '#0F172A';
    ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = accent;
    ctx.beginPath();
    ctx.moveTo(W * 0.64, 0);
    ctx.lineTo(W, 0);
    ctx.lineTo(W, H);
    ctx.lineTo(W * 0.56, H);
    ctx.closePath();
    ctx.fill();
  } else {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, accent);
    grad.addColorStop(1, secondary || '#1E293B');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }

  // Optional background photo with measured contrast scrim
  if (loadedBgImage) {
    ctx.save();
    const scale = Math.max(W / loadedBgImage.width, H / loadedBgImage.height);
    const drawW = loadedBgImage.width * scale;
    const drawH = loadedBgImage.height * scale;
    ctx.drawImage(loadedBgImage, (W - drawW) / 2, (H - drawH) / 2, drawW, drawH);
    const scrim = ctx.createLinearGradient(0, 0, W, H);
    scrim.addColorStop(0, isLight ? 'rgba(255,255,255,0.88)' : 'rgba(15,23,42,0.84)');
    scrim.addColorStop(1, isLight ? 'rgba(255,255,255,0.72)' : 'rgba(15,23,42,0.68)');
    ctx.fillStyle = scrim;
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  // Pattern overlay
  drawCanvasPattern(
    ctx,
    W,
    H,
    resolved.pattern,
    isLight ? 'rgba(15,23,42,0.06)' : 'rgba(255,255,255,0.08)'
  );

  // Ticket perforated cut line & side notches
  if (resolved.showDashedCut) {
    const cutX = Math.round(W * 0.68);
    ctx.save();
    ctx.strokeStyle = isLight ? '#CBD5E1' : 'rgba(255,255,255,0.38)';
    ctx.lineWidth = 3;
    ctx.setLineDash([12, 10]);
    ctx.beginPath();
    ctx.moveTo(cutX, 34);
    ctx.lineTo(cutX, H - 34);
    ctx.stroke();
    ctx.setLineDash([]);

    // Top & bottom circular punch cutouts
    ctx.fillStyle = isLight ? '#F1F5F9' : '#020617';
    ctx.beginPath();
    ctx.arc(cutX, 0, 22, 0, Math.PI * 2);
    ctx.arc(cutX, H, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const primaryText = isLight ? '#0F172A' : '#FFFFFF';
  const mutedText = isLight ? '#475569' : 'rgba(255,255,255,0.84)';

  // Brand logo + Brand header
  let brandStartX = 64;
  if (resolved.showLogo && loadedLogoImage) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(90, 78, 28, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(62, 50, 56, 56);
    ctx.drawImage(loadedLogoImage, 62, 50, 56, 56);
    ctx.restore();
    brandStartX = 134;
  }

  ctx.fillStyle = isLight ? accent : 'rgba(255,255,255,0.92)';
  ctx.font = '700 24px sans-serif';
  ctx.fillText(brandName.toUpperCase(), brandStartX, 86);

  if (resolved.badgeText) {
    ctx.fillStyle = isLight ? '#475569' : 'rgba(255,255,255,0.78)';
    ctx.font = '600 17px sans-serif';
    ctx.fillText(resolved.badgeText.toUpperCase().slice(0, 36), brandStartX, 114);
  }

  // Discount big display
  const discountLabel =
    benefit.discountType === 'percentage'
      ? `${benefit.discountValue}% OFF`
      : `$${benefit.discountValue.toLocaleString('es-AR')} OFF`;
  ctx.fillStyle = isLight ? accent : '#FFFFFF';
  ctx.font = '800 88px sans-serif';
  ctx.fillText(discountLabel, 64, 228);

  // Title
  ctx.fillStyle = primaryText;
  ctx.font = '700 36px sans-serif';
  ctx.fillText((benefit.title || 'Beneficio Especial').slice(0, 36), 64, 294);

  // Description
  ctx.fillStyle = mutedText;
  ctx.font = '400 22px sans-serif';
  const desc = (benefit.description || 'Presentá este cupón al confirmar tu reserva.').slice(0, 58);
  ctx.fillText(desc, 64, 340);

  // Code box (on right side if ticket/promo, bottom-left otherwise)
  if (resolved.showDashedCut || preset === 'promo') {
    const boxX = Math.round(W * 0.72);
    const boxW = W - boxX - 44;
    ctx.fillStyle = isLight ? '#F8FAFC' : 'rgba(255,255,255,0.14)';
    ctx.fillRect(boxX, 195, boxW, 180);
    ctx.strokeStyle = isLight ? '#CBD5E1' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(boxX, 195, boxW, 180);

    ctx.fillStyle = mutedText;
    ctx.font = '600 16px sans-serif';
    ctx.fillText('CÓDIGO', boxX + 24, 240);

    ctx.fillStyle = primaryText;
    ctx.font = '700 30px monospace';
    ctx.fillText((benefit.code || 'CODIGO').slice(0, 14), boxX + 24, 294);

    ctx.fillStyle = mutedText;
    ctx.font = '500 16px sans-serif';
    ctx.fillText('Válido en tu reserva', boxX + 24, 344);
  } else {
    ctx.fillStyle = isLight ? '#F1F5F9' : 'rgba(255,255,255,0.14)';
    ctx.fillRect(64, 390, 480, 90);
    ctx.strokeStyle = isLight ? '#CBD5E1' : 'rgba(255,255,255,0.35)';
    ctx.lineWidth = 2;
    ctx.strokeRect(64, 390, 480, 90);

    ctx.fillStyle = mutedText;
    ctx.font = '600 17px sans-serif';
    ctx.fillText('CÓDIGO PROMOCIONAL', 88, 424);

    ctx.fillStyle = primaryText;
    ctx.font = '700 34px monospace';
    ctx.fillText(benefit.code || 'CODIGO', 88, 464);
  }

  // Expiry & footer/terms
  const validDate = benefit.validUntil
    ? new Date(benefit.validUntil).toLocaleDateString('es-AR')
    : '';
  ctx.fillStyle = mutedText;
  ctx.font = '500 19px sans-serif';
  if (validDate) {
    ctx.fillText(`Válido hasta ${validDate}`, 64, 540);
  }
  const footerLine = resolved.footerText || benefit.terms || '';
  if (footerLine) {
    ctx.font = '400 16px sans-serif';
    ctx.fillText(footerLine.slice(0, 62), 360, 540);
  }
}

export function renderCouponCanvasPng(
  benefit: Pick<
    Benefit,
    'title' | 'code' | 'discountType' | 'discountValue' | 'description' | 'validUntil' | 'design' | 'terms'
  >,
  brandName = 'YO TE LLEVO'
): string | null {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  paintCouponCanvas(ctx, canvas, benefit, brandName, null, null);
  return canvas.toDataURL('image/png');
}

export async function renderCouponCanvasPngAsync(
  benefit: Pick<
    Benefit,
    'title' | 'code' | 'discountType' | 'discountValue' | 'description' | 'validUntil' | 'design' | 'terms'
  >,
  options: { brandName?: string; logoUrl?: string | null } = {}
): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 600;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const resolved = resolveBenefitDesign(benefit.design);
  const [bgImg, logoImg] = await Promise.all([
    resolved.backgroundImageUrl ? loadHtmlImageSafe(resolved.backgroundImageUrl) : Promise.resolve(null),
    resolved.showLogo && options.logoUrl ? loadHtmlImageSafe(options.logoUrl) : Promise.resolve(null),
  ]);

  paintCouponCanvas(ctx, canvas, benefit, options.brandName || 'YO TE LLEVO', bgImg, logoImg);
  return canvas.toDataURL('image/png');
}

export type CommunityPostDeleteScope = 'community_only' | 'community_and_benefit';

export interface CommunityPostDeletePlan {
  deleteCommunityPost: boolean;
  deleteLinkedBenefit: boolean;
  deleteSiblingBenefitPosts: boolean;
  targetBenefitId: string | null;
}

/**
 * Computes what records must be deleted when removing a post from Community:
 * - Regular post: removes only the community post.
 * - Benefit-linked post with `community_only`: removes only this post, keeping the benefit in Benefits.
 * - Benefit-linked post with `community_and_benefit`: removes this post, the linked benefit, and any
 *   sibling community posts pointing to that same benefit.
 */
export function resolveCommunityPostDeletePlan(params: {
  benefitId?: string | null;
  scope: CommunityPostDeleteScope;
}): CommunityPostDeletePlan {
  const cleanBenefitId = params.benefitId?.trim() || null;
  const shouldDeleteBenefit = Boolean(cleanBenefitId && params.scope === 'community_and_benefit');
  return {
    deleteCommunityPost: true,
    deleteLinkedBenefit: shouldDeleteBenefit,
    deleteSiblingBenefitPosts: shouldDeleteBenefit,
    targetBenefitId: shouldDeleteBenefit ? cleanBenefitId : null,
  };
}

export function formatBenefitCascadeDeleteMessage(deletedCommunityPosts: number): string {
  if (deletedCommunityPosts <= 0) {
    return 'El beneficio fue eliminado permanentemente.';
  }
  if (deletedCommunityPosts === 1) {
    return 'Se eliminó el beneficio y también su anuncio en la Comunidad.';
  }
  return `Se eliminó el beneficio y también ${deletedCommunityPosts} anuncios vinculados en la Comunidad.`;
}

