import type { ChatbotNode, GeneralSettings, Tour } from './types';
import { pickRecommendedTourForMood, type ValiMood } from './client-experience-utils';
import {
  normalizeArgentineTravelQuery,
  pickValiJoke,
  resolveValiMegaBrainReply,
} from './vali-brain-utils';
import {
  detectGibberishOrNoise,
  normalizeArgentineSlang,
  rememberValiDestination,
  resolveValiNeuralBrainReply,
  tryEvaluateMathExpression,
} from './vali-neural-brain';

export interface ValiQuickOption {
  id: string;
  label: string;
  query?: string;
  nextNodeId?: string;
  action?: string;
}

export interface ValiLinkItem {
  text: string;
  url: string;
  icon?: string;
}

export interface ValiBotUserContext {
  name?: string;
  upcomingReservations?: {
    destination: string;
    date: string;
    status: string;
    paymentStatus: string;
    balance?: number;
    seats?: string;
    boardingPoint?: string;
  }[];
}

export interface ValiProgrammedResponse {
  message: string;
  tours?: Tour[];
  links?: ValiLinkItem[];
  quickOptions?: ValiQuickOption[];
  mode: 'bot';
  mood: ValiMood;
  nextNodeId?: string | null;
  showContactCard?: boolean;
}

export interface ValiRoamingState {
  section: string;
  mood: ValiMood;
  bubble: string;
  /** Viewport placement preset used to smoothly glide Vali across screen rails */
  railPreset: 'bottom-left' | 'lower-mid-left' | 'mid-left' | 'bottom-center-left';
  /** Subtle tilt in degrees while arriving */
  tiltDeg: number;
}

export type ValiAuthField =
  | 'idle'
  | 'identifier'
  | 'username'
  | 'name'
  | 'dni'
  | 'email'
  | 'password'
  | 'error'
  | 'success';

export interface ValiAuthReaction {
  mood: ValiMood;
  message: string;
  badgeLabel: string;
  coverEyes: boolean;
  eyeOffset: { x: number; y: number };
}

function normalizeText(value: string): string {
  return (value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function buildContactLinksFromSettings(settings: GeneralSettings | null | undefined): ValiLinkItem[] {
  const links: ValiLinkItem[] = [];
  const whatsapp = settings?.mainWhatsappNumber || settings?.contact?.phone;
  if (whatsapp) {
    const cleanPhone = whatsapp.replace(/\D/g, '');
    if (cleanPhone) {
      links.push({
        text: 'Escribir por WhatsApp',
        url: `https://wa.me/${cleanPhone}?text=${encodeURIComponent('¡Hola! Vali me derivó desde la web, quiero consultar por un viaje.')}`,
        icon: 'whatsapp',
      });
    }
  }
  if (settings?.contact?.phone) {
    links.push({
      text: settings.contact.phone,
      url: `tel:${settings.contact.phone}`,
      icon: 'phone',
    });
  }
  if (settings?.contact?.email) {
    links.push({
      text: settings.contact.email,
      url: `mailto:${settings.contact.email}`,
      icon: 'email',
    });
  }
  if (settings?.contact?.instagram) {
    links.push({
      text: 'Instagram',
      url: settings.contact.instagram,
      icon: 'instagram',
    });
  }
  if (settings?.contact?.facebook) {
    links.push({
      text: 'Facebook',
      url: settings.contact.facebook,
      icon: 'facebook',
    });
  }
  if (links.length === 0) {
    links.push({
      text: 'Ir a Contacto',
      url: '/contact',
      icon: 'map',
    });
  }
  return links;
}

export function getDefaultValiMenuOptions(flows: ChatbotNode[] = []): ValiQuickOption[] {
  const startNode = flows.find((n) => normalizeText(n.id) === 'inicio');
  if (startNode && Array.isArray(startNode.options) && startNode.options.length > 0) {
    const mapped: ValiQuickOption[] = startNode.options.slice(0, 4).map((opt, idx) => ({
      id: `flow_inicio_${idx}`,
      label: opt.text,
      nextNodeId: opt.next || undefined,
      action: opt.action || undefined,
      query: opt.text,
    }));
    return [
      ...mapped,
      { id: 'builtin_surprise', label: '¡Sorprendeme con un viaje!', query: '¡Sorprendeme con un viaje!' },
    ];
  }

  return [
    { id: 'builtin_upcoming', label: 'Próximas salidas', query: '¿Cuáles son las próximas salidas?' },
    { id: 'builtin_cheapest', label: 'Viajes más económicos', query: '¿Cuáles son los viajes más económicos?' },
    { id: 'builtin_surprise', label: '¡Sorprendeme!', query: '¡Sorprendeme con un viaje!' },
    { id: 'builtin_howto', label: '¿Cómo reservo?', query: '¿Cómo reservo un viaje?' },
    { id: 'builtin_contact', label: 'Hablar por WhatsApp', query: 'Quiero los datos de contacto y WhatsApp' },
  ];
}

export function executeValiFlowNode(input: {
  nodeId: string;
  flows: ChatbotNode[];
  tours: Tour[];
  settings?: GeneralSettings | null;
  userContext?: ValiBotUserContext | null;
  action?: string;
}): ValiProgrammedResponse | null {
  const { nodeId, flows, settings, userContext, action } = input;
  const tours = (input.tours || []).filter(
    (t) => t.isPublic === true && !(t as { isArchived?: boolean }).isArchived
  );

  if (action === 'fetchFeaturedTours') {
    const featured = tours.filter((t) => t.isFeatured).slice(0, 3);
    const list = featured.length > 0 ? featured : tours.slice(0, 3);
    return {
      mode: 'bot',
      mood: 'celebrating',
      message:
        list.length > 0
          ? `¡Mirá estos **${list.length} viajes destacados** que están listos para salir!`
          : 'Todavía no tenemos salidas destacadas publicadas, pero podés consultar por WhatsApp para enterarte antes que nadie.',
      tours: list.length > 0 ? list : undefined,
      links: [{ text: 'Ver catálogo completo', url: '/tours', icon: 'map' }],
      quickOptions: getDefaultValiMenuOptions(flows),
    };
  }

  if (action === 'fetchAllTours' || action === 'show_trips') {
    const upcoming = tours.slice(0, 3);
    return {
      mode: 'bot',
      mood: 'excited',
      message:
        upcoming.length > 0
          ? `¡Acá tenés **${upcoming.length} salidas disponibles** para empezar a armar la valija!`
          : 'Todavía no tenemos salidas publicadas para los próximos días, pero podés consultarnos por WhatsApp para enterarte antes que nadie.',
      tours: upcoming.length > 0 ? upcoming : undefined,
      links: [{ text: 'Ver catálogo completo', url: '/tours', icon: 'map' }],
      quickOptions: getDefaultValiMenuOptions(flows),
    };
  }

  if (action === 'fetchActiveReservations') {
    const upcoming = userContext?.upcomingReservations || [];
    return {
      mode: 'bot',
      mood: upcoming.length > 0 ? 'celebrating' : 'helpful',
      message:
        upcoming.length > 0
          ? `Tenés **${upcoming.length}** ${upcoming.length === 1 ? 'reserva activa' : 'reservas activas'}:\n\n${upcoming
              .map((r) => `• **${r.destination}** (${r.date}) — ${r.status}`)
              .join('\n')}`
          : 'Para ver tus reservas activas y tu Pase QR, ingresá a **Mis Viajes** con tu cuenta.',
      links: [{ text: 'Ver Mis Viajes', url: '/profile/my-trips', icon: 'map' }],
      quickOptions: getDefaultValiMenuOptions(flows),
    };
  }

  if (action === 'contact_whatsapp') {
    return {
      mode: 'bot',
      mood: 'helpful',
      message:
        '¡Claro! Acá tenés nuestros canales directos para hablar con el equipo de **YO TE LLEVO**.',
      links: buildContactLinksFromSettings(settings),
      showContactCard: true,
      quickOptions: getDefaultValiMenuOptions(flows),
    };
  }

  const target = flows.find(
    (n) => normalizeText(n.id) === normalizeText(nodeId)
  );
  if (!target) return null;

  const options: ValiQuickOption[] = Array.isArray(target.options)
    ? target.options.map((opt, idx) => ({
        id: `flow_${target.id}_${idx}`,
        label: opt.text,
        nextNodeId: opt.next || undefined,
        action: opt.action || undefined,
        query: opt.text,
      }))
    : [];

  return {
    mode: 'bot',
    mood: 'helpful',
    message: target.message || 'Elegí una opción para continuar:',
    quickOptions: options.length > 0 ? options : getDefaultValiMenuOptions(flows),
    nextNodeId: target.id,
  };
}

/**
 * Deterministic programmed travel bot engine for Vali.
 * Used both for instant guided menu interactions AND as seamless automatic fallback
 * whenever live AI is unconfigured, offline, or temporarily unavailable.
 */
export function resolveValiProgrammedReply(input: {
  query: string;
  tours: Tour[];
  flows?: ChatbotNode[];
  settings?: GeneralSettings | null;
  userContext?: ValiBotUserContext | null;
  surpriseSeed?: number;
  aiFallbackNotice?: boolean;
}): ValiProgrammedResponse {
  const {
    query,
    flows = [],
    settings,
    userContext,
    surpriseSeed = 1,
    aiFallbackNotice = false,
  } = input;
  const tours = (input.tours || []).filter(
    (t) => t.isPublic === true && !(t as { isArchived?: boolean }).isArchived
  );

  const rawQ = normalizeText(query);
  const slangNormalized = normalizeArgentineSlang(query);
  const q = normalizeArgentineTravelQuery(slangNormalized || query);
  const menuOptions = getDefaultValiMenuOptions(flows);
  const noticePrefix = aiFallbackNotice
    ? '*(Modo bot guiado activo)* '
    : '';

  if (!rawQ.startsWith('quiz_')) {
    const mathReply = tryEvaluateMathExpression(query);
    if (mathReply) {
      return {
        mode: 'bot',
        mood: mathReply.mood,
        message: `${noticePrefix}${mathReply.message}`,
        quickOptions: menuOptions,
      };
    }
    const noiseReply = detectGibberishOrNoise(query, surpriseSeed);
    if (noiseReply) {
      return {
        mode: 'bot',
        mood: noiseReply.mood,
        message: `${noticePrefix}${noiseReply.message}`,
        quickOptions: noiseReply.quickOptions || menuOptions,
      };
    }
  }

  // 0. Interactive 3-step Quiz Viajero
  if (rawQ.startsWith('quiz_result:')) {
    const [, styleRaw = 'montana', durationRaw = 'full'] = rawQ.split(':');
    const style = styleRaw.trim();
    const wantShort = durationRaw.trim() === 'short';
    const pool = tours.filter((t) => {
      const text = normalizeText(`${t.destination} ${(t.tags || []).join(' ')} ${t.category || ''}`);
      if (style === 'playa') return /brasil|playa|floria|cambori|buzio|rio|caribe|costa|mar del plata|internacional/.test(text);
      if (style === 'relax') return /terma|relax|federacion|colon|escapada|sierr|merlo|spa|miniturismo/.test(text);
      return /bariloche|mendoza|salta|jujuy|cataratas|iguazu|patagonia|cordoba|carlos paz|norte|nacional|montana/.test(text);
    });
    const byDuration = pool.filter((t) => (wantShort ? (t.days || 3) <= 3 : (t.days || 4) >= 4));
    const picks = (byDuration.length > 0 ? byDuration : pool.length > 0 ? pool : tours).slice(0, 3);
    const styleLabel = style === 'playa' ? 'playa y calor' : style === 'relax' ? 'termas y relax' : 'montaña y paisajes';
    const durLabel = wantShort ? 'escapada corta' : 'viaje completo';
    return {
      mode: 'bot',
      mood: 'dancing',
      message: `${noticePrefix}¡Resultado del Quiz Viajero! 🎉 Según lo que elegiste (**${styleLabel}** + **${durLabel}**), estos viajes de **YO TE LLEVO** son ideales para vos:`,
      tours: picks,
      quickOptions: [
        { id: 'quiz_restart', label: 'Repetir Quiz', query: 'quiz viajero' },
        { id: 'quiz_quote', label: 'Cotizar en grupo', query: `somos 2 para ${picks[0]?.destination || 'mi próximo viaje'}` },
        { id: 'quiz_pack', label: 'Armar valija', query: `Armame la valija para ${picks[0]?.destination || 'mi próximo viaje'}` },
      ],
    };
  }

  if (rawQ.startsWith('quiz_step2:')) {
    const style = rawQ.split(':')[1] || 'montana';
    return {
      mode: 'bot',
      mood: 'excited',
      message: `${noticePrefix}¡Buenísima elección! Última pregunta: ¿cuántos días te gustaría escaparte?`,
      quickOptions: [
        { id: 'quiz_res_short', label: 'Escapada corta (1 a 3 días)', query: `quiz_result:${style}:short` },
        { id: 'quiz_res_full', label: 'Viaje completo (4+ días)', query: `quiz_result:${style}:full` },
      ],
    };
  }

  if (/(quiz viajero|que viaje es para mi|test de viaje|ayudame a elegir viaje|descubri tu proximo viaje)/.test(q)) {
    return {
      mode: 'bot',
      mood: 'curious',
      message: `${noticePrefix}¡Hagamos el **Quiz Viajero de Vali** en 2 toques! ✨ ¿Qué plan te tienta más ahora?`,
      quickOptions: [
        { id: 'quiz_s1_playa', label: 'Playa y calor', query: 'quiz_step2:playa' },
        { id: 'quiz_s1_montana', label: 'Montaña y paisajes', query: 'quiz_step2:montana' },
        { id: 'quiz_s1_relax', label: 'Termas y relax', query: 'quiz_step2:relax' },
      ],
    };
  }

  // 0b. Group Quote calculator ("somos 4 para bariloche", "presupuesto para 3 personas")
  const groupQuote = computeGroupTripQuote(query, tours);
  if (groupQuote) {
    return {
      mode: 'bot',
      mood: 'celebrating',
      message: `${noticePrefix}${groupQuote.summaryMarkdown}`,
      tours: [groupQuote.tour],
      links: [
        { text: 'Compartir presupuesto por WhatsApp', url: groupQuote.whatsappShareUrl, icon: 'whatsapp' },
        { text: `Reservar ${groupQuote.tour.destination}`, url: `/booking/${groupQuote.tour.id}`, icon: 'map' },
      ],
      quickOptions: [
        { id: 'grp_plus1', label: `¿Y si somos ${groupQuote.passengers + 1}?`, query: `somos ${groupQuote.passengers + 1} para ${groupQuote.tour.destination}` },
        { id: 'grp_pack', label: 'Armar valija', query: `Armame la valija para ${groupQuote.tour.destination}` },
        { id: 'grp_quiz', label: 'Quiz Viajero', query: 'quiz viajero' },
      ],
    };
  }

  // 0c. Budget filter ("tengo hasta 250000", "menos de 300 mil")
  const budgetMatch = q.match(/(?:hasta|menos de|presupuesto(?: de)?|maximo|bajo)\s*\$?\s*(\d{2,3}(?:[.,]\d{3})+|\d{2,7})\s*(mil|k)?/);
  if (budgetMatch) {
    const rawNum = Number(budgetMatch[1].replace(/[.,]/g, ''));
    const maxBudget = budgetMatch[2] ? rawNum * 1000 : rawNum < 1000 ? rawNum * 1000 : rawNum;
    if (Number.isFinite(maxBudget) && maxBudget >= 10_000) {
      const affordable = tours
        .filter((t) => (t.currency || 'ARS') === 'ARS' && Number(t.price) > 0 && Number(t.price) <= maxBudget)
        .sort((a, b) => Number(a.price) - Number(b.price))
        .slice(0, 4);
      if (affordable.length > 0) {
        return {
          mode: 'bot',
          mood: 'excited',
          message: `${noticePrefix}¡Encontré **${affordable.length}** opciones en pesos que entran en tu presupuesto de hasta **$${maxBudget.toLocaleString('es-AR')}**!`,
          tours: affordable,
          quickOptions: [
            { id: 'bgt_quote', label: 'Cotizar para 2 personas', query: `somos 2 para ${affordable[0].destination}` },
            { id: 'bgt_quiz', label: 'Quiz Viajero', query: 'quiz viajero' },
          ],
        };
      }
      return {
        mode: 'bot',
        mood: 'helpful',
        message: `${noticePrefix}Por ahora no veo salidas en pesos por debajo de **$${maxBudget.toLocaleString('es-AR')}**, pero recordá que podés reservar congelando tu lugar con la seña del **30%** y completar el resto en cuotas. Te muestro las más económicas:`,
        tours: [...tours]
          .filter((t) => (t.currency || 'ARS') === 'ARS' && Number(t.price) > 0)
          .sort((a, b) => Number(a.price) - Number(b.price))
          .slice(0, 3),
        quickOptions: menuOptions,
      };
    }
  }

  // 1. Check exact/partial match against admin-configured chatbot flow nodes
  if (flows.length > 0 && q.length >= 3) {
    const matchedFlow = flows.find((node) => {
      if (normalizeText(node.id) === 'inicio') return false;
      const nodeIdNorm = normalizeText(node.id).replace(/_/g, ' ');
      const titleNorm = normalizeText((node as ChatbotNode & { title?: string }).title || '');
      return (
        (nodeIdNorm.length >= 3 && q.includes(nodeIdNorm)) ||
        (titleNorm.length >= 3 && q.includes(titleNorm))
      );
    });

    if (matchedFlow && matchedFlow.message) {
      const nodeOptions: ValiQuickOption[] = (matchedFlow.options || []).map((opt, idx) => ({
        id: `matched_${matchedFlow.id}_${idx}`,
        label: opt.text,
        nextNodeId: opt.next || undefined,
        action: opt.action || undefined,
        query: opt.text,
      }));
      return {
        mode: 'bot',
        mood: 'helpful',
        message: `${noticePrefix}${matchedFlow.message}`,
        quickOptions: nodeOptions.length > 0 ? nodeOptions : menuOptions,
        nextNodeId: matchedFlow.id,
      };
    }
  }

  // 2. Greetings
  if (/^(hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches|hey|que tal)\b/.test(q)) {
    const greetingName = userContext?.name ? `, **${userContext.name.split(' ')[0]}**` : '';
    return {
      mode: 'bot',
      mood: 'waving',
      message: `${noticePrefix}¡Hola${greetingName}! Soy **Vali**, tu valija viajera de YO TE LLEVO. Contame qué destino tenés en mente o elegí una opción rápida:`,
      quickOptions: menuOptions,
    };
  }

  // 3. Surprise recommendation
  if (/(sorprend|recomenda|elegi por mi|no se donde|no se adonde|al azar|idea de viaje)/.test(q)) {
    const picked = pickRecommendedTourForMood(tours, 'surprise', null, surpriseSeed);
    if (picked) {
      return {
        mode: 'bot',
        mood: 'celebrating',
        message: `${noticePrefix}¡Ya giré mis rueditas y elegí un destino para vos! Mirá esta salida a **${picked.destination}**:`,
        tours: [picked],
        quickOptions: [
          { id: 'again_surprise', label: '¡Otra sorpresa!', query: '¡Sorprendeme con un viaje!' },
          { id: 'see_all', label: 'Ver más salidas', query: '¿Cuáles son las próximas salidas?' },
          { id: 'go_contact', label: 'Hablar con un asesor', query: 'Quiero contacto y WhatsApp' },
        ],
      };
    }
    return {
      mode: 'bot',
      mood: 'curious',
      message: `${noticePrefix}En este momento estamos cargando nuevas salidas. Podés ver nuestros flyers vigentes o escribirnos por WhatsApp para que te avisemos primero.`,
      links: [
        { text: 'Ver Flyers y Promos', url: '/flyers', icon: 'map' },
        ...buildContactLinksFromSettings(settings).slice(0, 1),
      ],
      quickOptions: menuOptions,
    };
  }

  // 4. Contact / WhatsApp / Office
  if (/(whatsapp|contacto|telefono|teléfono|oficina|direccion|horario|instagram|facebook|asesor|hablar con|humano)/.test(q)) {
    const hoursLine = settings?.contact?.hours ? `\n\n🕒 **Horario:** ${settings.contact.hours}` : '';
    const addressLine = settings?.contact?.address ? `\n📍 **Dirección:** ${settings.contact.address}` : '';
    return {
      mode: 'bot',
      mood: 'helpful',
      message: `${noticePrefix}¡Acá tenés todos los canales oficiales de **YO TE LLEVO** para hablar directo con el equipo!${addressLine}${hoursLine}`,
      links: buildContactLinksFromSettings(settings),
      showContactCard: true,
      quickOptions: menuOptions,
    };
  }

  // 5. My Reservations / Passenger Status
  if (/(mi reserva|mis viajes|mi viaje|cuota|saldo|pase|qr|butaca|asiento)/.test(q)) {
    const upcoming = userContext?.upcomingReservations || [];
    if (upcoming.length > 0) {
      const summaryLines = upcoming
        .slice(0, 3)
        .map(
          (r) =>
            `• **${r.destination}** (${r.date}) — Estado: ${r.status} · Pago: ${r.paymentStatus}${
              r.balance && r.balance > 0 ? ` · Saldo: $${Math.round(r.balance).toLocaleString('es-AR')}` : ''
            }`
        )
        .join('\n');
      return {
        mode: 'bot',
        mood: 'celebrating',
        message: `${noticePrefix}¡Tenés valija en marcha! Estas son tus próximas reservas:\n\n${summaryLines}`,
        links: [{ text: 'Ver Mis Viajes y Pase QR', url: '/profile/my-trips', icon: 'map' }],
        quickOptions: menuOptions,
      };
    }
    return {
      mode: 'bot',
      mood: 'helpful',
      message: `${noticePrefix}Para consultar tus reservas, pagos o descargar tu **Pase de Abordo QR**, ingresá a tu cuenta en **Mis Viajes**.`,
      links: [
        { text: 'Ir a Mis Viajes', url: '/profile/my-trips', icon: 'map' },
        { text: 'Iniciar Sesión', url: '/login', icon: 'map' },
      ],
      quickOptions: menuOptions,
    };
  }

  // 6. How to book / Payments / Cancellation
  if (/(como reserv|reservar|sena|senia|pago|pagar|cuotas|medios de pago|cancelac|embarque)/.test(q)) {
    return {
      mode: 'bot',
      mood: 'helpful',
      message: `${noticePrefix}Reservar en **YO TE LLEVO** es súper simple en 4 pasos:\n\n• **1.** Elegís tu salida en el catálogo.\n• **2.** Cargás los datos de los pasajeros y elegís tu punto de embarque.\n• **3.** Coordinás tu seña o pago en cuotas con la agencia.\n• **4.** Descargás tu pase de abordo QR desde **Mis Viajes**.`,
      links: [
        { text: 'Explorar viajes disponibles', url: '/tours', icon: 'map' },
        ...buildContactLinksFromSettings(settings).slice(0, 1),
      ],
      quickOptions: menuOptions,
    };
  }

  // 7. Cheapest / Budget tours
  if (/(barat|economic|menor precio|mas barato|oferta|promo|presupuesto)/.test(q)) {
    const cheapest = [...tours]
      .filter((t) => typeof t.price === 'number' && t.price > 0)
      .sort((a, b) => a.price - b.price)
      .slice(0, 3);
    if (cheapest.length > 0) {
      return {
        mode: 'bot',
        mood: 'excited',
        message: `${noticePrefix}¡Buen ojo viajero! Estas son las **${cheapest.length} opciones más accesibles** que tenemos disponibles hoy:`,
        tours: cheapest,
        links: [{ text: 'Ver todas las salidas', url: '/tours', icon: 'map' }],
        quickOptions: menuOptions,
      };
    }
  }

  // 8. Category filtering (Miniturismo, Nacional, Internacional)
  if (/(miniturismo|escapada|finde|fin de semana|termas|recital)/.test(q)) {
    const matches = tours.filter((t) => t.category === 'miniturismo').slice(0, 3);
    return {
      mode: 'bot',
      mood: 'excited',
      message:
        matches.length > 0
          ? `${noticePrefix}¡Escapadas cortas listas! Estas son nuestras salidas de **Miniturismo**:`
          : `${noticePrefix}Podés explorar nuestras próximas escapadas cortas y traslados en la sección de **Miniturismo**.`,
      tours: matches.length > 0 ? matches : undefined,
      links: [{ text: 'Ver Miniturismo', url: '/tours?category=miniturismo', icon: 'map' }],
      quickOptions: menuOptions,
    };
  }

  if (/(internacional|brasil|playa|caribe|exterior|cancun|florianopolis|buzios|camboriu)/.test(q)) {
    const matches = tours
      .filter(
        (t) =>
          t.category === 'internacional' ||
          normalizeText(`${t.destination} ${(t.tags || []).join(' ')}`).includes('brasil') ||
          normalizeText(`${t.destination} ${(t.tags || []).join(' ')}`).includes('playa')
      )
      .slice(0, 3);
    return {
      mode: 'bot',
      mood: 'excited',
      message:
        matches.length > 0
          ? `${noticePrefix}¡Pasaporte en mano! Mirá estas opciones **Internacionales y de playa**:`
          : `${noticePrefix}Te invito a explorar nuestra sección de salidas **Internacionales** o escribirnos por WhatsApp.`,
      tours: matches.length > 0 ? matches : undefined,
      links: [{ text: 'Ver viajes Internacionales', url: '/tours?category=internacional', icon: 'map' }],
      quickOptions: menuOptions,
    };
  }

  if (/(nacional|argentina|patagonia|norte|sierras|montana)/.test(q)) {
    const matches = tours.filter((t) => t.category === 'nacional').slice(0, 3);
    return {
      mode: 'bot',
      mood: 'excited',
      message:
        matches.length > 0
          ? `${noticePrefix}¡Argentina te espera! Estas son nuestras salidas **Nacionales** disponibles:`
          : `${noticePrefix}Explorá todos nuestros recorridos por Argentina en la sección **Nacional**.`,
      tours: matches.length > 0 ? matches : undefined,
      links: [{ text: 'Ver viajes Nacionales', url: '/tours?category=nacional', icon: 'map' }],
      quickOptions: menuOptions,
    };
  }

  // 9. Destination / keyword search across live tours
  const tokens = q
    .split(/\s+/)
    .filter((word) => word.length >= 3 && !['quiero', 'viaje', 'viajes', 'para', 'salidas', 'tiene', 'tienen', 'sobre', 'como', 'donde', 'cuando', 'precio', 'cuales', 'proximas'].includes(word));

  if (tokens.length > 0 && tours.length > 0) {
    const matchedTours = tours
      .filter((t) => {
        const hay = normalizeText(
          `${t.destination} ${t.description || ''} ${(t.tags || []).join(' ')} ${t.category || ''}`
        );
        return tokens.some((tok) => hay.includes(tok));
      })
      .slice(0, 3);

    if (matchedTours.length > 0) {
      if (matchedTours[0]?.destination) {
        rememberValiDestination(matchedTours[0].destination);
      }
      return {
        mode: 'bot',
        mood: 'celebrating',
        message: `${noticePrefix}¡Encontré **${matchedTours.length} ${matchedTours.length === 1 ? 'salida' : 'salidas'}** que coinciden con tu búsqueda!`,
        tours: matchedTours,
        links: [{ text: 'Ver todo el catálogo', url: '/tours', icon: 'map' }],
        quickOptions: menuOptions,
      };
    }
  }

  // 9b. Mega Brain: 45+ account, bus, hotel, docs, safety, payment, ecosystem & humor intents
  const nextRes = userContext?.upcomingReservations?.[0];
  const brainMatch = resolveValiMegaBrainReply({
    query,
    normalizedQuery: q,
    settings,
    userName: userContext?.name,
    seed: surpriseSeed,
    upcomingTripDate: nextRes?.date,
    upcomingTripDestination: nextRes?.destination,
  });
  if (brainMatch) {
    return {
      mode: 'bot',
      mood: brainMatch.mood,
      message: `${noticePrefix}${brainMatch.message}`,
      links: brainMatch.links,
      showContactCard: brainMatch.showContactCard,
      quickOptions: brainMatch.quickOptions || menuOptions,
    };
  }

  // 10. General upcoming trips
  if (/(proxim|salida|viaje|catalogo|disponible|cuando|fecha|destino|precio|tarifa)/.test(q)) {
    const upcoming = tours.slice(0, 3);
    return {
      mode: 'bot',
      mood: 'excited',
      message:
        upcoming.length > 0
          ? `${noticePrefix}Estas son nuestras **próximas salidas confirmadas** en YO TE LLEVO:`
          : `${noticePrefix}Podés ver las novedades y flyers actualizados o consultarnos por WhatsApp por próximas fechas.`,
      tours: upcoming.length > 0 ? upcoming : undefined,
      links: [
        { text: 'Explorar catálogo completo', url: '/tours', icon: 'map' },
        { text: 'Ver Flyers', url: '/flyers', icon: 'map' },
      ],
      quickOptions: menuOptions,
    };
  }

  // 11. Local Mini-IA Neural Brain (trigram cosine similarity + spreading activation + memory + creative fallback)
  const neuralReply = resolveValiNeuralBrainReply({
    query,
    normalizedQuery: q,
    tours,
    userName: userContext?.name,
    seed: surpriseSeed,
  });
  return {
    mode: 'bot',
    mood: neuralReply.mood,
    message: `${noticePrefix}${neuralReply.message}`,
    tours: neuralReply.tours,
    links:
      neuralReply.topicId === 'smart_fallback'
        ? [
            { text: 'Ver próximos viajes', url: '/tours', icon: 'map' },
            ...buildContactLinksFromSettings(settings).slice(0, 1),
          ]
        : undefined,
    quickOptions: neuralReply.quickOptions || menuOptions,
  };
}

/**
 * Returns Vali's playful screen-roaming dock position, mood, and contextual travel bubble
 * as the customer scrolls across page sections.
 */
export function getValiRoamingStateForSection(
  section: string,
  pathname?: string | null
): ValiRoamingState {
  const path = (pathname || '/').toLowerCase();

  switch (section) {
    case 'hero':
      return {
        section: 'hero',
        mood: 'waving',
        bubble: '¡Hola! Soy Vali, ¿a dónde nos vamos?',
        railPreset: 'bottom-left',
        tiltDeg: 0,
      };
    case 'categories':
      return {
        section: 'categories',
        mood: 'curious',
        bubble: '¿Escapada corta, Argentina o playa?',
        railPreset: 'lower-mid-left',
        tiltDeg: -4,
      };
    case 'featured':
      return {
        section: 'featured',
        mood: 'excited',
        bubble: '¡Mirá estas salidas destacadas!',
        railPreset: 'bottom-center-left',
        tiltDeg: 3,
      };
    case 'mood':
      return {
        section: 'mood',
        mood: 'celebrating',
        bubble: '¡Probá el buscador o hablame acá!',
        railPreset: 'mid-left',
        tiltDeg: -3,
      };
    case 'about':
      return {
        section: 'about',
        mood: 'helpful',
        bubble: '¡Viajamos juntos y acompañados!',
        railPreset: 'bottom-left',
        tiltDeg: 2,
      };
    case 'tours-banner':
      return {
        section: 'tours-banner',
        mood: 'curious',
        bubble: '¿Te filtro por precio o destino?',
        railPreset: 'bottom-left',
        tiltDeg: -2,
      };
    default:
      if (path.startsWith('/flyers')) {
        return {
          section: 'flyers',
          mood: 'excited',
          bubble: '¡Tocá un flyer o pedime info!',
          railPreset: 'bottom-left',
          tiltDeg: 2,
        };
      }
      if (path.startsWith('/contact')) {
        return {
          section: 'contact',
          mood: 'helpful',
          bubble: '¿Dudas? ¡Te respondo ahora mismo!',
          railPreset: 'bottom-left',
          tiltDeg: 0,
        };
      }
      if (path.startsWith('/booking')) {
        return {
          section: 'booking',
          mood: 'celebrating',
          bubble: '¡Qué gran destino elegiste!',
          railPreset: 'bottom-left',
          tiltDeg: -2,
        };
      }
      return {
        section: 'default',
        mood: 'waving',
        bubble: '¿Necesitás ayuda con un viaje?',
        railPreset: 'bottom-left',
        tiltDeg: 0,
      };
  }
}

const PRIVACY_QUIPS = [
  '¡Opa! ¡No miro, no miro! Me tapo los ojitos, tu contraseña es solo tuya.',
  '¡Tranqui! Modo privacidad activado... no espío claves, solo destinos.',
  '¡Promesa de valija! Tapándome los ojos hasta que la vuelvas a ocultar.',
  '¡Shhh! Mirando para adentro... ¡tu contraseña queda bajo llave!',
];

const RELIEVED_QUIPS = [
  '¡Uf, ya puedo mirar! Te juro por mis rueditas que no vi ni una letra.',
  '¡Listo! Contraseña guardada bajo llave. ¿Seguimos?',
];

export function getValiAuthReaction(input: {
  tab: 'login' | 'register';
  activeField: ValiAuthField;
  showPassword: boolean;
  justHidPassword?: boolean;
  inputLength?: number;
  privacyCycle?: number;
}): ValiAuthReaction {
  const {
    tab,
    activeField,
    showPassword,
    justHidPassword = false,
    inputLength = 0,
    privacyCycle = 0,
  } = input;

  // HIGHEST PRIORITY: Respect privacy immediately whenever password is revealed!
  if (showPassword) {
    const quip = PRIVACY_QUIPS[Math.abs(privacyCycle) % PRIVACY_QUIPS.length];
    return {
      mood: 'privacy',
      message: quip,
      badgeLabel: 'Modo privacidad',
      coverEyes: true,
      eyeOffset: { x: 0, y: 0 },
    };
  }

  if (justHidPassword) {
    const quip = RELIEVED_QUIPS[Math.abs(privacyCycle) % RELIEVED_QUIPS.length];
    return {
      mood: 'relieved',
      message: quip,
      badgeLabel: '¡No vi nada!',
      coverEyes: false,
      eyeOffset: { x: 0, y: -0.4 },
    };
  }

  if (activeField === 'success') {
    return {
      mood: 'celebrating',
      message:
        tab === 'register'
          ? '¡Bienvenido a bordo! Ya le puse etiqueta VIP a tu equipaje.'
          : '¡Adentro! Agarrá el mate que salimos de viaje.',
      badgeLabel: '¡A viajar!',
      coverEyes: false,
      eyeOffset: { x: 0, y: 0 },
    };
  }

  if (activeField === 'error') {
    return {
      mood: 'curious',
      message: 'Mmm... algo no coincidió. ¡Revisá los datos que yo te espero acá!',
      badgeLabel: 'Ups, revisemos',
      coverEyes: false,
      eyeOffset: { x: 0, y: 0.6 },
    };
  }

  // Horizontal eye tracking smoothly follows typing length across text inputs
  const trackX = Math.max(-2.1, Math.min(2.1, -1.8 + Math.min(inputLength, 24) * 0.16));

  if (activeField === 'password') {
    return {
      mood: 'peeking',
      message:
        tab === 'register'
          ? 'Armá una clave bien segura... ¡que nadie robe tus millas!'
          : 'Contraseña secreta con puntitos... ¡qué misterioso!',
      badgeLabel: 'Clave secreta',
      coverEyes: false,
      eyeOffset: { x: 0, y: 1.2 },
    };
  }

  if (activeField === 'identifier' || activeField === 'email') {
    return {
      mood: 'watching',
      message:
        tab === 'register'
          ? '¡Anotando tu correo para mandarte tus pasajes y promos!'
          : 'A ver quién llega... ¿ya nos conocemos de otro viaje?',
      badgeLabel: 'Te leo...',
      coverEyes: false,
      eyeOffset: { x: trackX, y: 0.8 },
    };
  }

  if (activeField === 'username') {
    return {
      mood: 'excited',
      message: '¡Elegí un apodo viajero copado para tu perfil!',
      badgeLabel: 'Nuevo viajero',
      coverEyes: false,
      eyeOffset: { x: trackX, y: 0.8 },
    };
  }

  if (activeField === 'name') {
    return {
      mood: 'waving',
      message: '¡Qué lindo conocerte! Voy preparando la etiqueta con tu nombre.',
      badgeLabel: 'Etiqueta lista',
      coverEyes: false,
      eyeOffset: { x: trackX, y: 0.8 },
    };
  }

  if (activeField === 'dni') {
    return {
      mood: 'helpful',
      message: 'Tu DNI viaja seguro con nosotros para emitir tus reservas más rápido.',
      badgeLabel: 'Datos cuidados',
      coverEyes: false,
      eyeOffset: { x: trackX, y: 0.9 },
    };
  }

  return tab === 'register'
    ? {
        mood: 'excited',
        message: '¡Nuevo pasajero a bordo! Creá tu cuenta que yo ya tengo las rueditas listas.',
        badgeLabel: '¡Sumate!',
        coverEyes: false,
        eyeOffset: { x: 0, y: 0 },
      }
    : {
        mood: 'waving',
        message: '¡Qué alegría verte por acá! Iniciá sesión que nos vamos de viaje.',
        badgeLabel: 'Vali te recibe',
        coverEyes: false,
        eyeOffset: { x: 0, y: 0 },
      };
}

export type ValiWardrobeId =
  | 'auto'
  | 'classic'
  | 'explorer'
  | 'beach'
  | 'winter'
  | 'party'
  | 'gaucho'
  | 'pilot'
  | 'argentina'
  | 'spa'
  | 'festive'
  | 'diver'
  | 'chef'
  | 'tango'
  | 'astronaut'
  | 'pirate'
  | 'superhero'
  | 'rockstar'
  | 'detective'
  | 'ninja'
  | 'royalty'
  | 'camping'
  | 'viking'
  | 'wizard'
  | 'gamer'
  | 'soccer'
  | 'artist'
  | 'cowboy'
  | 'mashup';

export interface ValiInteractiveCommandResult {
  type: 'outfit' | 'animation' | 'fun' | 'hide' | 'heist' | 'tornado';
  mood: ValiMood;
  reply: string;
  outfit?: ValiWardrobeId;
  quickOptions?: ValiQuickOption[];
}

export interface ValiGroupQuoteResult {
  tour: Tour;
  passengers: number;
  unitPrice: number;
  subtotal: number;
  depositAmount: number;
  remainingAmount: number;
  perPersonDeposit: number;
  summaryMarkdown: string;
  whatsappShareUrl: string;
}

/**
 * Parses group quote queries like "somos 4 para bariloche" or "presupuesto para 3 personas a mendoza"
 * and returns a full breakdown + ready-to-share WhatsApp link.
 */
export function computeGroupTripQuote(
  rawQuery: string,
  tours: Tour[]
): ValiGroupQuoteResult | null {
  const q = normalizeText(rawQuery);
  if (!q || !Array.isArray(tours) || tours.length === 0) return null;

  const paxMatch = q.match(
    /(?:somos|para|cotiz(?:ar|a|ame)|presupuesto(?:\s+para)?)\s*(\d{1,2})\s*(?:personas?|pasajeros?|lugares?|amigos?|adultos?|viajeros?)?/
  );
  const explicitGroupIntent = /(somos|cotiz|presupuesto|cuanto sale para|cuanto pagamos)/.test(q);
  if (!paxMatch || !explicitGroupIntent) return null;

  const passengers = Math.max(1, Math.min(20, Number(paxMatch[1])));
  if (!Number.isFinite(passengers)) return null;

  const pricedTours = tours.filter((t) => Number(t.price) > 0);
  if (pricedTours.length === 0) return null;

  let matchedTour: Tour | undefined;
  for (const t of pricedTours) {
    const destNorm = normalizeText(t.destination || '');
    const tokens = destNorm.split(/\s+/).filter((w) => w.length >= 4);
    if (destNorm && (q.includes(destNorm) || tokens.some((tok) => q.includes(tok)))) {
      matchedTour = t;
      break;
    }
  }
  const tour = matchedTour || pricedTours[0];
  const unitPrice = Number(tour.price);
  const isUsd = (tour.currency || 'ARS').toUpperCase() === 'USD';
  const fmt = (n: number) =>
    isUsd ? `U$S ${Math.round(n).toLocaleString('es-AR')}` : `$${Math.round(n).toLocaleString('es-AR')}`;

  const subtotal = Math.round(unitPrice * passengers);
  const depositAmount = Math.round(subtotal * 0.3);
  const remainingAmount = Math.max(0, subtotal - depositAmount);
  const perPersonDeposit = Math.round(depositAmount / passengers);

  const summaryMarkdown = [
    `¡Acá tenés el presupuesto estimado para **${passengers} ${passengers === 1 ? 'persona' : 'personas'}** a **${tour.destination}**! 🧮`,
    ``,
    `• Precio por persona: **${fmt(unitPrice)}**`,
    `• Total del grupo: **${fmt(subtotal)}**`,
    `• Seña (30%) para congelar lugar: **${fmt(depositAmount)}** (*${fmt(perPersonDeposit)} por persona*)`,
    `• Saldo restante (cuotas/antes de salir): **${fmt(remainingAmount)}**`,
  ].join('\n');

  const waText = [
    `¡Miren este viaje con YO TE LLEVO! 🚌`,
    `Destino: ${tour.destination} (${passengers} personas)`,
    `Total: ${fmt(subtotal)} (${fmt(unitPrice)} c/u)`,
    `Seña 30%: ${fmt(depositAmount)} (${fmt(perPersonDeposit)} c/u)`,
    `Saldo: ${fmt(remainingAmount)}`,
  ].join('\n');

  return {
    tour,
    passengers,
    unitPrice,
    subtotal,
    depositAmount,
    remainingAmount,
    perPersonDeposit,
    summaryMarkdown,
    whatsappShareUrl: `https://wa.me/?text=${encodeURIComponent(waText)}`,
  };
}

const VALI_TRAVEL_FACTS = [
  'Dato viajero: La Ruta Nacional 40 atraviesa Argentina de punta a punta con más de 5.000 km de paisajes increíbles — ¡una de las más largas del mundo!',
  'Dato viajero: Las Cataratas del Iguazú tienen 275 saltos de agua y la Garganta del Diablo alcanza unos 80 metros de altura.',
  'Dato viajero: En Bariloche hay más de 200 chocolaterías artesanales — tip de Vali: llevá espacio extra en la valija 😉.',
  'Dato viajero: El Parque Nacional Talampaya y el Valle de la Luna conservan fósiles de los dinosaurios más antiguos conocidos.',
  'Dato viajero: Mendoza produce alrededor del 70% del vino argentino y tiene el Aconcagua, el pico más alto de América (6.962 m).',
  'Dato viajero: Reservar tu salida con anticipación te permite elegir las mejores butacas del micro y congelar el valor con la seña.',
];

/**
 * Detects direct Spanish commands for Vali's wardrobe (trajes), animations, jokes, and travel facts
 * so Vali reacts instantaneously with zero latency.
 */
export function detectValiInteractiveCommand(
  rawMessage: string,
  seed = 0
): ValiInteractiveCommandResult | null {
  const norm = normalizeText(rawMessage);
  if (!norm) return null;

  // Hide / Peek game
  if (/\b(escondete|esconderte|juga a las escondidas|escondidas)\b/.test(norm)) {
    return {
      type: 'hide',
      mood: 'hiding',
      reply: '¡Listo, me escondo atrás de algo en la página! Si me encontrás tocame encima… o apretá **"Llamar a Vali"**. 😉',
    };
  }

  // Hero stealth letter heist easter egg
  if (/(roba.*letras|guarda.*letras|sacale.*letras)/.test(norm)) {
    return {
      type: 'heist',
      mood: 'sneaking',
      reply: '🤫 ¡Shhh! En el inicio me voy acercando y me robo **todas las letras** del título… ¡no las devuelvo hasta que me toques!',
    };
  }

  // Tornado clothes mashup
  if (/\b(tornado|revoltijo|mezcla.*ropa|ropa volando)\b/.test(norm)) {
    return {
      type: 'tornado',
      mood: 'tornado',
      outfit: 'mashup',
      reply: '🌪️ ¡WHOOOSH! ¡Tornado de ropa activado! Quedé hecha un revoltijo de trajes 😂 ¿Te gusta?',
      quickOptions: [
        { id: 'cmd_auto_fix', label: 'Volvé a Automático', query: 'ponete el traje automatico' },
        { id: 'cmd_dance_m', label: '¡Bailá así!', query: 'bailá' },
      ],
    };
  }

  // Outfit / Traje commands
  const mentionsOutfitVerb =
    /(ponete|cambiate|usa|usar|vesti|vestite|cambia|mostrar|probate|pon|quiero.*traje|traje|look|ropa|disfraz|outfit)/.test(
      norm
    );

  const outfitMap: Array<{ outfit: ValiWardrobeId; pattern: RegExp; label: string }> = [
    { outfit: 'winter', pattern: /\b(invierno|frio|nieve|gorro|bufanda|montana|bariloche)\b/, label: 'Invierno' },
    { outfit: 'beach', pattern: /\b(playa|playera|playero|verano|sol|lentes|brasil|caribe)\b/, label: 'Playera' },
    { outfit: 'gaucho', pattern: /\b(gaucho|gaucha|boina|mate|criollo|folklore)\b/, label: 'Gaucho' },
    { outfit: 'pilot', pattern: /\b(piloto|capitan|capitana|aviador|comodoro|comandante)\b/, label: 'Capitán' },
    { outfit: 'argentina', pattern: /\b(argentina|seleccion|albiceleste|camiseta|mundial|messi)\b/, label: 'Selección' },
    { outfit: 'spa', pattern: /\b(spa|termas|relax|toalla|pepino|descanso)\b/, label: 'Termas' },
    { outfit: 'festive', pattern: /\b(navidad|navideno|fiestas|papa noel|ano nuevo)\b/, label: 'Fiestas' },
    { outfit: 'diver', pattern: /\b(buzo|buceo|snorkel|antiparras|mar|submarino)\b/, label: 'Buzo' },
    { outfit: 'chef', pattern: /\b(chef|cocinero|cocinera|chocolatero|chocolate|gourmet)\b/, label: 'Chef' },
    { outfit: 'tango', pattern: /\b(tango|tanguero|tanguera|arrabal|porteno|bandoneon)\b/, label: 'Tango' },
    { outfit: 'astronaut', pattern: /\b(astronauta|espacial|espacio|nasa|casco)\b/, label: 'Astronauta' },
    { outfit: 'pirate', pattern: /\b(pirata|corsario|parche|tesoro|barco)\b/, label: 'Pirata' },
    { outfit: 'superhero', pattern: /\b(superhero|superheroina|superheroe|capa|heroe)\b/, label: 'Superheroína' },
    { outfit: 'rockstar', pattern: /\b(rockstar|rock|guitarra|estrella|punk)\b/, label: 'Rockstar' },
    { outfit: 'detective', pattern: /\b(detective|sherlock|lupa|misterio|investigador)\b/, label: 'Detective' },
    { outfit: 'ninja', pattern: /\b(ninja|shinobi|sigilo|karate)\b/, label: 'Ninja' },
    { outfit: 'royalty', pattern: /\b(realeza|reina|rey|princesa|corona)\b/, label: 'Realeza' },
    { outfit: 'camping', pattern: /\b(camping|campamento|carpa|scout|fogata)\b/, label: 'Campamento' },
    { outfit: 'viking', pattern: /\b(vikingo|vikinga|cuernos|nordico)\b/, label: 'Vikingo' },
    { outfit: 'wizard', pattern: /\b(maga|mago|bruja|varita|magia|hechizo)\b/, label: 'Maga' },
    { outfit: 'gamer', pattern: /\b(gamer|auriculares|stream|videojuego|esports)\b/, label: 'Gamer' },
    { outfit: 'soccer', pattern: /\b(futbol|futbolera|futbolero|pelota|cancha)\b/, label: 'Futbolera' },
    { outfit: 'artist', pattern: /\b(artista|pintor|pintora|boina roja|cuadro)\b/, label: 'Artista' },
    { outfit: 'cowboy', pattern: /\b(vaquero|vaquera|cowboy|sheriff|oeste)\b/, label: 'Vaquero' },
    { outfit: 'party', pattern: /\b(fiesta|vip|cumple|festejo|gorrito|cotillon)\b/, label: 'Fiesta VIP' },
    { outfit: 'explorer', pattern: /\b(explorador|exploradora|safari|aventura|brujula)\b/, label: 'Exploradora' },
    { outfit: 'classic', pattern: /\b(clasico|clasica|moño|mono|elegante|gala)\b/, label: 'Clásica' },
    { outfit: 'auto', pattern: /\b(automatico|automatica|normal|original|default)\b/, label: 'Automático' },
  ];

  if (mentionsOutfitVerb) {
    for (const entry of outfitMap) {
      if (entry.pattern.test(norm)) {
        return {
          type: 'outfit',
          outfit: entry.outfit,
          mood: 'spin',
          reply:
            entry.outfit === 'auto'
              ? '¡Listo! Volví a mi look **Automático**, así me voy cambiando según la sección que visités. ¿Te gusta?'
              : `¡Giro mágico! Ya me puse el traje **${entry.label}** ✨ ¿Cómo me queda? Podés probar todos los demás en la pestaña **Trajes**.`,
          quickOptions: [
            { id: 'cmd_dance', label: '¡Bailá con este traje!', query: 'bailá' },
            { id: 'cmd_gaucho', label: 'Traje Gaucho', query: 'ponete el traje gaucho' },
            { id: 'cmd_pilot', label: 'Traje Capitán', query: 'ponete el traje de capitán' },
            { id: 'cmd_winter', label: 'Traje Invierno', query: 'ponete el traje de invierno' },
          ],
        };
      }
    }

    // Generic request to see outfits
    if (/(trajes|guardarropa|looks|que ropa|cambiate de ropa)/.test(norm)) {
      return {
        type: 'fun',
        mood: 'excited',
        reply:
          '¡Tengo un guardarropa lleno! Tocá cualquiera de estos botones para cambiarme al instante (también podés abrir la pestaña **Trajes** arriba):',
        quickOptions: [
          { id: 'ward_beach', label: 'Playera', query: 'ponete el traje playero' },
          { id: 'ward_winter', label: 'Invierno', query: 'ponete el traje de invierno' },
          { id: 'ward_gaucho', label: 'Gaucho', query: 'ponete el traje gaucho' },
          { id: 'ward_pilot', label: 'Capitán', query: 'ponete el traje de capitán' },
          { id: 'ward_party', label: 'Fiesta VIP', query: 'ponete el traje de fiesta' },
        ],
      };
    }
  }

  // Dance animation
  if (/\b(baila|bailar|baile|cumbia|cuarteto|festeja|tirate un paso)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'dancing',
      reply: '¡Ahí va mi pasito viajero! ♪ ♫ ¡A mover las rueditas que nos vamos de viaje!',
      quickOptions: [
        { id: 'cmd_spin', label: '¡Hacé un giro!', query: 'girá' },
        { id: 'cmd_joke', label: 'Contame un chiste', query: 'contame un chiste' },
        { id: 'cmd_surprise', label: '¡Sorprendeme!', query: '¡Sorprendeme con un viaje!' },
      ],
    };
  }

  // Spin / trick animation
  if (/\b(gira|girar|vuelta|pirueta|truco|salta|saltar)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'spin',
      reply: '¡Wiiiii! Giro de 360° con rueditas turbo ✨ ¿A qué destino te llevo hoy?',
      quickOptions: [
        { id: 'cmd_dance', label: '¡Bailá!', query: 'bailá' },
        { id: 'cmd_backflip', label: '¡Mortal!', query: 'hacé un mortal' },
        { id: 'cmd_tours', label: 'Próximas salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 13 Extra Studio Animations
  if (/\b(backflip|mortal|acrobacia|salto mortal|voltereta)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'backflip',
      reply: '🤸 ¡MORTAL PARA ATRÁS! ¡Diez de diez en los Juegos Olímpicos de la Valija!',
      quickOptions: [
        { id: 'cmd_moonwalk', label: 'Moonwalk', query: 'hacé moonwalk' },
        { id: 'cmd_rocket', label: 'Cohete', query: 'activá el cohete' },
      ],
    };
  }
  if (/\b(moonwalk|deslizate|michael|paso lunar)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'moonwalk',
      reply: '🕺 ¡Hee-hee! ¡Deslizándome con rueditas de terciopelo!',
      quickOptions: [
        { id: 'cmd_guitar', label: 'Solo guitarra', query: 'tocá la guitarra' },
        { id: 'cmd_confetti', label: '¡Confeti!', query: 'tirá confeti' },
      ],
    };
  }
  if (/\b(confeti|papel picado|fieston|tira confeti|tirar confeti)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'confetti',
      reply: '🎉 ¡Lluvia de confeti viajero! ¡Porque cada escapada se festeja!',
      quickOptions: [
        { id: 'cmd_selfie', label: '¡Selfie!', query: 'sacate una selfie' },
        { id: 'cmd_dance_c', label: '¡Bailá!', query: 'bailá' },
      ],
    };
  }
  if (/\b(vola|volar|superman|despega|planea)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'superhero_fly',
      reply: '🦸‍♀️ ¡Arriba, arriba y a volar rumbo a tus próximas vacaciones!',
      quickOptions: [
        { id: 'cmd_para', label: 'Paracaídas', query: 'abrí el paracaídas' },
        { id: 'cmd_rocket_f', label: 'Modo cohete', query: 'activá el cohete' },
      ],
    };
  }
  if (/\b(malabares|malabar|circo|pelotitas)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'juggling',
      reply: '🤹 ¡Mirame haciendo malabares con tus ganas de viajar sin que se caiga ninguna!',
      quickOptions: [
        { id: 'cmd_karate_j', label: 'Karate', query: 'hacé karate' },
        { id: 'cmd_joke_j', label: 'Un chiste', query: 'contame un chiste' },
      ],
    };
  }
  if (/\b(karate|patada|golpe|kung fu|ninja fight)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'karate',
      reply: '🥋 ¡HI-YA! ¡Patada voladora contra el estrés de la semana!',
      quickOptions: [
        { id: 'cmd_med_k', label: 'Meditar', query: 'meditá' },
        { id: 'cmd_backflip_k', label: '¡Mortal!', query: 'hacé un mortal' },
      ],
    };
  }
  if (/\b(guitarra|solo de guitarra|rockea|rockear|punteo)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'guitar_solo',
      reply: '🎸 ¡TAAAAN-NAN-NAN! ¡Rock en vivo arriba del micro!',
      quickOptions: [
        { id: 'cmd_dance_g', label: '¡Bailá!', query: 'bailá' },
        { id: 'cmd_confetti_g', label: 'Confeti', query: 'tirá confeti' },
      ],
    };
  }
  if (/\b(mate|matecito|ceba|cebame|unos mates|tomar mate)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'mate_sip',
      reply: '🧉 ¡Shh! Unos buenos mates amargos con ruta de fondo… ¡infaltable en Argentina!',
      quickOptions: [
        { id: 'cmd_selfie_m', label: '¡Selfie!', query: 'sacate una selfie' },
        { id: 'cmd_tours_m', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }
  if (/\b(selfie|sacate una foto|pose|sonrei|flash|foto)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'selfie',
      reply: '📸 ¡Decí “Bariloche”! *¡Click!* Salimos espectaculares para el álbum del viaje.',
      quickOptions: [
        { id: 'cmd_mate_s', label: 'Un mate', query: 'cebame un mate' },
        { id: 'cmd_confetti_s', label: 'Confeti', query: 'tirá confeti' },
      ],
    };
  }
  if (/\b(paracaidas|aterriza|caida libre|suave)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'parachute',
      reply: '🪂 ¡Aterrizaje suave directo en modo vacaciones!',
      quickOptions: [
        { id: 'cmd_fly_p', label: '¡Volá!', query: 'volá' },
        { id: 'cmd_rocket_p', label: '¡Cohete!', query: 'activá el cohete' },
      ],
    };
  }
  if (/\b(cohete|turbo|despegue|propulsor|modo cohete)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'rocket_boost',
      reply: '🚀 ¡3… 2… 1… DESPEGUE! ¡Rueditas en modo propulsor turbo!',
      quickOptions: [
        { id: 'cmd_para_r', label: 'Paracaídas', query: 'abrí el paracaídas' },
        { id: 'cmd_backflip_r', label: '¡Mortal!', query: 'hacé un mortal' },
      ],
    };
  }
  if (/\b(medita|meditar|zen|respira|relax total|om)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'meditate',
      reply: '🧘 *Ommm…* inhalás aire de montaña, exhalás problemas de lunes.',
      quickOptions: [
        { id: 'cmd_mate_z', label: 'Matecito', query: 'tomar mate' },
        { id: 'cmd_tours_z', label: 'Escapadas relax', query: 'termas y relax' },
      ],
    };
  }
  if (/\b(achis|estornuda|estornudo|salud)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'sneeze',
      reply: '🤧 ¡A… A… ACHÍS! ¡Perdón, se me metió un poquito de polvo de la Ruta 40 en las rueditas!',
      quickOptions: [
        { id: 'cmd_winter_a', label: 'Traje Invierno', query: 'ponete el traje de invierno' },
        { id: 'cmd_joke_a', label: 'Chiste malo', query: 'contame un chiste malo' },
      ],
    };
  }

  // Love / affection
  if (/\b(te quiero|te amo|sos genial|sos lo mas|linda|crack|gracias vali|abrazo|genia)\b/.test(norm)) {
    return {
      type: 'animation',
      mood: 'love',
      reply: '¡Aww, me hacés poner las rueditas coloradas! ♥ Gracias por viajar conmigo, siempre estoy acá para ayudarte.',
      quickOptions: [
        { id: 'cmd_dance', label: '¡Festejemos!', query: 'bailá' },
        { id: 'cmd_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // Jokes (50 rotating good & bad jokes!)
  if (/\b(chiste|contame algo|haceme reir|humor|broma)\b/.test(norm)) {
    const style: 'any' | 'good' | 'bad' = /\b(malo|mala|de tio|malisimo|tonto|pesimo)\b/.test(norm)
      ? 'bad'
      : /\b(bueno|viajero|piola|gracioso)\b/.test(norm)
        ? 'good'
        : 'any';
    const picked = pickValiJoke(seed, style);
    return {
      type: 'fun',
      mood: 'celebrating',
      reply: `**${picked.label}**\n\n${picked.joke}`,
      quickOptions: [
        { id: 'cmd_joke2', label: '¡Otro chiste!', query: 'contame otro chiste' },
        { id: 'cmd_joke_bad', label: 'Uno bien malo 😂', query: 'contame un chiste malo' },
        { id: 'cmd_fact', label: 'Dato viajero', query: 'dame un dato viajero' },
      ],
    };
  }

  // Travel fact
  if (/\b(dato viajero|dato curioso|curiosidad|sabias que)\b/.test(norm)) {
    const fact = VALI_TRAVEL_FACTS[Math.abs(seed) % VALI_TRAVEL_FACTS.length];
    return {
      type: 'fun',
      mood: 'helpful',
      reply: fact,
      quickOptions: [
        { id: 'cmd_fact2', label: 'Otro dato', query: 'dame otro dato viajero' },
        { id: 'cmd_tours', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
        { id: 'cmd_pack', label: 'Armar valija', query: 'Armame la valija para mi próximo viaje' },
      ],
    };
  }

  return null;
}
