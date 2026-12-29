import {
  evaluateReservationHoldAlert,
  resolveReservationHoldConfig,
  computeReservationPaidAndBalance,
} from "./agency-operations-utils";
import { isClientFacingRoute, type ValiMood } from "./client-experience-utils";
import type { GeneralSettings, Reservation, Tour } from "./types";
import type { ValiLinkItem, ValiProgrammedResponse, ValiQuickOption } from "./vali-bot-utils";
import {
  VALI_CONVERSATIONAL_TOPIC_IDS,
  detectBestTopicMatch,
  resolveValiTopicReplyById,
} from "./vali-neural-brain";

export type ValiPanelContext = "client" | "admin" | "employee";

export interface ValiStaffDepartureSummary {
  id: string;
  destination: string;
  dateLabel: string;
  price: number;
  currency: string;
  isPublic: boolean;
  reservationCount: number;
}

export interface ValiStaffOperationalSnapshot {
  upcomingTripsCount: number;
  publicTripsCount: number;
  privateTripsCount: number;
  totalReservationsCount: number;
  pendingReservationsCount: number;
  overdueHoldsCount: number;
  unpaidBalanceTotal: number;
  totalPassengers: number;
  activeFlyersCount: number;
  nextDepartures: ValiStaffDepartureSummary[];
}

export interface ValiPanelIdentity {
  panel: ValiPanelContext;
  title: string;
  subtitleHybrid: string;
  subtitleAi: string;
  tagLabel: string;
  inputPlaceholder: string;
  thinkingLabel: string;
  ariaLabel: string;
  minimizedAriaLabel: string;
  badgeText: string;
}

export interface ValiStaffSectionContext {
  sectionKey: string;
  sectionTitle: string;
  bubble: string;
  mood: ValiMood;
  welcomeHint: string;
  quickOptions: ValiQuickOption[];
}

function normalizeText(value: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function detectValiPanelContext(pathname?: string | null): ValiPanelContext {
  const path = (pathname || "/").toLowerCase();
  if (path.startsWith("/admin/dashboard")) return "admin";
  if (path.startsWith("/employee/dashboard")) return "employee";
  return "client";
}

export function shouldRenderValiOnPath(pathname?: string | null): boolean {
  if (!pathname) return true;
  const path = pathname.toLowerCase();
  if (path.startsWith("/login")) return false;
  if (path.startsWith("/dev")) return false;
  if (path.startsWith("/coordinator")) return false;
  if (path.startsWith("/api")) return false;
  if (path.startsWith("/admin/dashboard")) return true;
  if (path.startsWith("/employee/dashboard")) return true;
  return isClientFacingRoute(pathname);
}

export function getValiPanelIdentity(panel: ValiPanelContext): ValiPanelIdentity {
  if (panel === "admin") {
    return {
      panel: "admin",
      title: "Vali · Copiloto Admin",
      subtitleHybrid: "IA ejecutiva + Bot operativo · YO TE LLEVO",
      subtitleAi: "IA ejecutiva activa · Respaldo operativo listo",
      tagLabel: "Vali Admin",
      inputPlaceholder: "Preguntame por alertas, finanzas, viajes, equipo o atajos...",
      thinkingLabel: "Vali está analizando el panel de la agencia...",
      ariaLabel: "Abrir a Vali, copiloto del Panel de Administración",
      minimizedAriaLabel: "Abrir a Vali, copiloto de administración",
      badgeText: "Admin",
    };
  }
  if (panel === "employee") {
    return {
      panel: "employee",
      title: "Vali · Aliada de Ventas",
      subtitleHybrid: "IA comercial + Guías rápidas · YO TE LLEVO",
      subtitleAi: "IA comercial activa · Guías rápidas listas",
      tagLabel: "Vali Ventas",
      inputPlaceholder: "Preguntame cómo vender, cobrar, asignar butacas o mandar flyers...",
      thinkingLabel: "Vali está preparando la mejor respuesta para tu venta...",
      ariaLabel: "Abrir a Vali, asistente del Panel de Empleados",
      minimizedAriaLabel: "Abrir a Vali, asistente de ventas",
      badgeText: "Equipo",
    };
  }
  return {
    panel: "client",
    title: "Vali · Asistente Viajera",
    subtitleHybrid: "IA + Bot guiado · YO TE LLEVO",
    subtitleAi: "IA activa · Bot de respaldo listo",
    tagLabel: "Vali",
    inputPlaceholder: "Preguntale a Vali por destinos, precios o reservas...",
    thinkingLabel: "Vali está buscando la mejor info...",
    ariaLabel: "Abrir a Vali, tu asistente de IA y bot de viajes",
    minimizedAriaLabel: "Abrir a Vali, tu asistente de IA y bot de viajes",
    badgeText: "Viajes",
  };
}

export function buildStaffOperationalSnapshot(input: {
  tours: Tour[];
  reservations: Reservation[];
  passengersCount?: number;
  flyersCount?: number;
  settings?: GeneralSettings | null;
  now?: Date;
}): ValiStaffOperationalSnapshot {
  const {
    tours = [],
    reservations = [],
    passengersCount = 0,
    flyersCount = 0,
    settings,
    now = new Date(),
  } = input;

  const todayStart = new Date(now);
  todayStart.setHours(0, 0, 0, 0);

  const normalizedTours = tours
    .map((t) => {
      const rawDate = t.date as unknown;
      const dateObj =
        rawDate && typeof (rawDate as { toDate?: () => Date }).toDate === "function"
          ? (rawDate as { toDate: () => Date }).toDate()
          : new Date(t.date);
      return { tour: t, dateObj };
    })
    .filter(({ dateObj }) => dateObj instanceof Date && !Number.isNaN(dateObj.getTime()))
    .sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());

  const upcomingTours = normalizedTours.filter(({ dateObj }) => dateObj >= todayStart);
  const publicTripsCount = upcomingTours.filter(({ tour }) => tour.isPublic === true).length;
  const privateTripsCount = upcomingTours.length - publicTripsCount;

  const holdConfig = resolveReservationHoldConfig(settings);
  let pendingReservationsCount = 0;
  let overdueHoldsCount = 0;
  let unpaidBalanceTotal = 0;
  const resCountByTrip = new Map<string, number>();

  for (const res of reservations) {
    if (res.tripId) {
      resCountByTrip.set(res.tripId, (resCountByTrip.get(res.tripId) || 0) + 1);
    }
    if (res.status === "Pendiente") {
      pendingReservationsCount += 1;
    }
    const { balance } = computeReservationPaidAndBalance(res);
    if (balance > 0) {
      unpaidBalanceTotal += balance;
    }
    const alert = evaluateReservationHoldAlert(res, holdConfig, now);
    if (alert.isOverdue) {
      overdueHoldsCount += 1;
    }
  }

  const nextDepartures: ValiStaffDepartureSummary[] = upcomingTours.slice(0, 4).map(({ tour, dateObj }) => ({
    id: tour.id,
    destination: tour.destination || "Sin destino",
    dateLabel: dateObj.toLocaleDateString("es-AR", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    price: Number(tour.price || 0),
    currency: tour.currency === "USD" ? "USD" : "ARS",
    isPublic: tour.isPublic === true,
    reservationCount: resCountByTrip.get(tour.id) || 0,
  }));

  return {
    upcomingTripsCount: upcomingTours.length,
    publicTripsCount,
    privateTripsCount,
    totalReservationsCount: reservations.length,
    pendingReservationsCount,
    overdueHoldsCount,
    unpaidBalanceTotal: Math.round(unpaidBalanceTotal),
    totalPassengers: passengersCount,
    activeFlyersCount: flyersCount,
    nextDepartures,
  };
}

export function getValiStaffSectionContext(
  panel: "admin" | "employee",
  pathname?: string | null
): ValiStaffSectionContext {
  const path = (pathname || "").toLowerCase().replace(/\/+$/, "");

  if (panel === "admin") {
    if (path.startsWith("/admin/dashboard/trips")) {
      return {
        sectionKey: "admin-trips",
        sectionTitle: "Gestión de Viajes",
        bubble: "¿Armamos un viaje nuevo o revisamos costos y cupos?",
        mood: "excited",
        welcomeHint: "Estás en **Viajes**. Te ayudo a revisar salidas activas, costos/rentabilidad o visibilidad pública.",
        quickOptions: [
          { id: "adm_trips_summary", label: "Resumen de salidas activas", query: "Dame un resumen de los viajes próximos" },
          { id: "adm_trips_profit", label: "Control de costos y ganancia", query: "¿Cómo controlo costos y rentabilidad de un viaje?" },
          { id: "adm_trips_publish", label: "Publicar u ocultar salidas", query: "¿Cómo publicar o destacar viajes en la web?" },
          { id: "adm_trips_alerts", label: "Ver señas vencidas", query: "Mostrame alertas de reservas sin seña" },
        ],
      };
    }
    if (path.startsWith("/admin/dashboard/reservations")) {
      return {
        sectionKey: "admin-reservations",
        sectionTitle: "Reservas y Cobros",
        bubble: "¿Chequeamos señas vencidas, cuotas o butacas?",
        mood: "helpful",
        welcomeHint: "Estás en **Reservas**. Puedo resumirte alertas de señas pendientes, saldos y mensajes listos de cobro.",
        quickOptions: [
          { id: "adm_res_alerts", label: "Alertas de reservas sin seña", query: "Mostrame alertas de reservas sin seña" },
          { id: "adm_res_payments", label: "Gestionar cuotas y saldos", query: "¿Cómo gestiono pagos, señas y saldos pendientes?" },
          { id: "adm_res_wa", label: "Mensaje de recordatorio WhatsApp", query: "Dame un mensaje profesional para recordar un pago por WhatsApp" },
          { id: "adm_res_tickets", label: "Checklist de boletos QR", query: "¿Qué revisar antes del embarque y boletos QR?" },
        ],
      };
    }
    if (path.startsWith("/admin/dashboard/passengers")) {
      return {
        sectionKey: "admin-passengers",
        sectionTitle: "Base de Pasajeros",
        bubble: "¿Buscamos fichas de clientes o grupos familiares?",
        mood: "curious",
        welcomeHint: "Estás en **Pasajeros**. Te ayudo a organizar grupos familiares, notas médicas y datos para el manifiesto.",
        quickOptions: [
          { id: "adm_pax_tips", label: "Buenas prácticas de fichas", query: "Consejos para mantener limpia la base de pasajeros" },
          { id: "adm_pax_summary", label: "Resumen operativo de hoy", query: "Dame el resumen operativo de hoy" },
          { id: "adm_pax_alerts", label: "Reservas con saldo pendiente", query: "Mostrame alertas de reservas sin seña" },
          { id: "adm_pax_shortcuts", label: "Atajos del panel", query: "¿Qué atajos rápidos tengo en el panel admin?" },
        ],
      };
    }
    if (path.startsWith("/admin/dashboard/tickets")) {
      return {
        sectionKey: "admin-tickets",
        sectionTitle: "Boletos y Embarque",
        bubble: "¿Preparamos los pases QR y planillas del micro?",
        mood: "celebrating",
        welcomeHint: "Estás en **Boletos y Embarque**. Te paso el checklist previo a la salida, QR y planillas para chofer/coordinador.",
        quickOptions: [
          { id: "adm_tkt_checklist", label: "Checklist previo al embarque", query: "Dame el checklist completo antes de la salida del micro" },
          { id: "adm_tkt_qr", label: "Cómo usar el Check-in QR", query: "¿Cómo funciona el check-in QR y embarque?" },
          { id: "adm_tkt_departures", label: "Próximas salidas", query: "Dame un resumen de los viajes próximos" },
          { id: "adm_tkt_wa", label: "Aviso de salida WhatsApp", query: "Dame un mensaje de aviso de salida y embarque para WhatsApp" },
        ],
      };
    }
    if (path.startsWith("/admin/dashboard/calendar")) {
      return {
        sectionKey: "admin-calendar",
        sectionTitle: "Calendario Operativo",
        bubble: "¡Agenda en mano! ¿Revisamos las próximas fechas?",
        mood: "helpful",
        welcomeHint: "Estás en **Calendario**. Podemos repasar próximas salidas, ocupación y alertas de cobro antes de cada fecha.",
        quickOptions: [
          { id: "adm_cal_next", label: "Próximas salidas confirmadas", query: "Dame un resumen de los viajes próximos" },
          { id: "adm_cal_alerts", label: "Alertas de reservas sin seña", query: "Mostrame alertas de reservas sin seña" },
          { id: "adm_cal_checklist", label: "Checklist pre-salida", query: "Dame el checklist completo antes de la salida del micro" },
          { id: "adm_cal_shortcuts", label: "Ir a otras secciones", query: "¿Qué atajos rápidos tengo en el panel admin?" },
        ],
      };
    }
    if (path.startsWith("/admin/dashboard/weather")) {
      return {
        sectionKey: "admin-weather",
        sectionTitle: "Monitor de Clima",
        bubble: "¿Chequeamos el pronóstico de tus próximas salidas?",
        mood: "curious",
        welcomeHint: "Estás en **Clima**. Te ayudo a cruzar el pronóstico con las próximas fechas y avisos a pasajeros.",
        quickOptions: [
          { id: "adm_wx_next", label: "Próximas salidas a vigilar", query: "Dame un resumen de los viajes próximos" },
          { id: "adm_wx_wa", label: "Aviso por clima a pasajeros", query: "Dame un mensaje cordial para avisar recomendaciones de clima antes del viaje" },
          { id: "adm_wx_checklist", label: "Checklist pre-salida", query: "Dame el checklist completo antes de la salida del micro" },
          { id: "adm_wx_home", label: "Resumen ejecutivo", query: "Dame el resumen operativo de hoy" },
        ],
      };
    }
    if (
      path.startsWith("/admin/dashboard/reports") ||
      path.startsWith("/admin/dashboard/receipts") ||
      path.startsWith("/admin/dashboard/billing") ||
      path.startsWith("/admin/dashboard/analytics") ||
      path.startsWith("/admin/dashboard/sellers")
    ) {
      const subTitle = path.includes("receipts")
        ? "Recibos"
        : path.includes("billing")
          ? "Facturación ARCA"
          : path.includes("analytics")
            ? "Analítica"
            : path.includes("sellers")
              ? "Vendedores y Comisiones"
              : "Reportes Financieros";
      return {
        sectionKey: "admin-finance",
        sectionTitle: subTitle,
        bubble: "¿Revisamos balances, saldos a cobrar o comisiones?",
        mood: "helpful",
        welcomeHint: `Estás en **${subTitle}**. Te ayudo a controlar saldos pendientes, rentabilidad por viaje y liquidaciones.`,
        quickOptions: [
          { id: "adm_fin_summary", label: "Pulso financiero actual", query: "Dame el resumen operativo y financiero de hoy" },
          { id: "adm_fin_profit", label: "Rentabilidad y costos", query: "¿Cómo controlo costos y rentabilidad de un viaje?" },
          { id: "adm_fin_sellers", label: "Comisiones de vendedores", query: "¿Cómo organizar vendedores y comisiones?" },
          { id: "adm_fin_alerts", label: "Saldos y señas vencidas", query: "Mostrame alertas de reservas sin seña" },
        ],
      };
    }
    if (
      path.startsWith("/admin/dashboard/flyers") ||
      path.startsWith("/admin/dashboard/community") ||
      path.startsWith("/admin/dashboard/benefits") ||
      path.startsWith("/admin/dashboard/raffles") ||
      path.startsWith("/admin/dashboard/votes")
    ) {
      const subTitle = path.includes("flyers")
        ? "Flyers y Promos"
        : path.includes("community")
          ? "Comunidad"
          : path.includes("benefits")
            ? "Beneficios"
            : path.includes("raffles")
              ? "Sorteos"
              : "Votos por Zona";
      return {
        sectionKey: "admin-marketing",
        sectionTitle: subTitle,
        bubble: "¿Impulsamos ventas con flyers, promos o novedades?",
        mood: "excited",
        welcomeHint: `Estás en **${subTitle}**. Te ayudo con ideas de difusión, copies para WhatsApp/redes y salidas para destacar.`,
        quickOptions: [
          { id: "adm_mkt_copy", label: "Copy promo para WhatsApp/IG", query: "Armame un texto promocional para difundir un viaje por WhatsApp e Instagram" },
          { id: "adm_mkt_trips", label: "Salidas listas para difundir", query: "Dame un resumen de los viajes próximos" },
          { id: "adm_mkt_tips", label: "Tips para vender más flyers", query: "Consejos para que los flyers y promociones conviertan mejor" },
          { id: "adm_mkt_summary", label: "Resumen de la agencia", query: "Dame el resumen operativo de hoy" },
        ],
      };
    }
    if (
      path.startsWith("/admin/dashboard/whatsapp") ||
      path.startsWith("/admin/dashboard/chatbot")
    ) {
      const isBot = path.includes("chatbot");
      return {
        sectionKey: isBot ? "admin-chatbot" : "admin-whatsapp",
        sectionTitle: isBot ? "Flujos del Chatbot" : "WhatsApp API y Plantillas",
        bubble: isBot
          ? "¡Acá entrenás mis respuestas rápidas para clientes!"
          : "¿Ajustamos tus mensajes y plantillas de WhatsApp?",
        mood: "celebrating",
        welcomeHint: isBot
          ? "Estás en **Chatbot**. Los flujos que configurás acá los uso automáticamente cuando respondo a los clientes en modo bot."
          : "Estás en **WhatsApp API**. Te ayudo a redactar plantillas de confirmación, recordatorio de pago y aviso de salida.",
        quickOptions: [
          { id: "adm_msg_wa", label: "Plantillas listas de WhatsApp", query: "Dame plantillas profesionales de WhatsApp para reservas y pagos" },
          { id: "adm_msg_bot", label: "Cómo mejorar flujos del bot", query: "¿Cómo armar flujos efectivos en el chatbot?" },
          { id: "adm_msg_alerts", label: "Revisar señas vencidas", query: "Mostrame alertas de reservas sin seña" },
          { id: "adm_msg_settings", label: "Ir a Configuración", query: "¿Qué puedo configurar en Configuración de la agencia?" },
        ],
      };
    }
    if (path.startsWith("/admin/dashboard/employees")) {
      return {
        sectionKey: "admin-employees",
        sectionTitle: "Equipo y Permisos",
        bubble: "¿Gestionamos cuentas de empleados o permisos?",
        mood: "helpful",
        welcomeHint: "Estás en **Empleados**. Te ayudo a diferenciar niveles de acceso (Común vs Total) y organizar al equipo.",
        quickOptions: [
          { id: "adm_emp_roles", label: "Niveles de permiso (Común vs Total)", query: "¿Cómo funcionan los permisos de empleados en el sistema?" },
          { id: "adm_emp_sellers", label: "Vendedores y comisiones", query: "¿Cómo organizar vendedores y comisiones?" },
          { id: "adm_emp_summary", label: "Resumen operativo de hoy", query: "Dame el resumen operativo de hoy" },
          { id: "adm_emp_shortcuts", label: "Atajos del panel", query: "¿Qué atajos rápidos tengo en el panel admin?" },
        ],
      };
    }
    if (path.startsWith("/admin/dashboard/settings")) {
      return {
        sectionKey: "admin-settings",
        sectionTitle: "Configuración General",
        bubble: "¿Ajustamos marca, alertas de seña o plantillas?",
        mood: "helpful",
        welcomeHint: "Estás en **Configuración**. Te guío para ajustar datos de contacto, módulos visibles, alertas de seña y seguridad.",
        quickOptions: [
          { id: "adm_set_guide", label: "Checklist de configuración clave", query: "¿Qué configuraciones importantes conviene revisar en la agencia?" },
          { id: "adm_set_holds", label: "Alertas de reservas sin seña", query: "¿Cómo funcionan las alertas de reservas sin seña?" },
          { id: "adm_set_wa", label: "Plantillas de WhatsApp", query: "Dame plantillas profesionales de WhatsApp para reservas y pagos" },
          { id: "adm_set_summary", label: "Resumen operativo de hoy", query: "Dame el resumen operativo de hoy" },
        ],
      };
    }

    return {
      sectionKey: "admin-home",
      sectionTitle: "Panel de Administración",
      bubble: "¡Hola jefe/a! ¿Vemos alertas y salidas de hoy?",
      mood: "waving",
      welcomeHint: "Soy **Vali, tu copiloto ejecutiva**. Te doy el pulso de la agencia, alertas de cobro, rentabilidad y atajos a cualquier módulo.",
      quickOptions: [
        { id: "adm_home_summary", label: "Resumen operativo de hoy", query: "Dame el resumen operativo de hoy" },
        { id: "adm_home_alerts", label: "Alertas de reservas sin seña", query: "Mostrame alertas de reservas sin seña" },
        { id: "adm_home_trips", label: "Próximas salidas", query: "Dame un resumen de los viajes próximos" },
        { id: "adm_home_shortcuts", label: "Atajos rápidos del panel", query: "¿Qué atajos rápidos tengo en el panel admin?" },
      ],
    };
  }

  // --- EMPLOYEE PANEL CONTEXTS (strictly sales, customer service & operations; zero admin-only finance/settings) ---
  if (path.startsWith("/employee/dashboard/trips")) {
    return {
      sectionKey: "emp-trips",
      sectionTitle: "Catálogo de Viajes",
      bubble: "¿Buscás fechas o precios para pasarle a un cliente?",
      mood: "excited",
      welcomeHint: "Estás en **Viajes**. Te paso las salidas listas para vender y mensajes copados para responder rápido por WhatsApp.",
      quickOptions: [
        { id: "emp_trips_sell", label: "Salidas disponibles para vender", query: "¿Qué salidas disponibles tenemos para ofrecer hoy?" },
        { id: "emp_trips_script", label: "Mensaje de venta WhatsApp", query: "Armame un mensaje vendedor para responder a un cliente por WhatsApp" },
        { id: "emp_trips_book", label: "Cómo cargar una reserva", query: "Explicame paso a paso cómo cargar una reserva" },
        { id: "emp_trips_flyers", label: "Tips para difundir flyers", query: "Consejos para compartir flyers y cerrar más consultas" },
      ],
    };
  }
  if (path.startsWith("/employee/dashboard/reservations")) {
    return {
      sectionKey: "emp-reservations",
      sectionTitle: "Ventas y Reservas",
      bubble: "¡A cerrar ventas! ¿Cargamos reserva o cobramos saldo?",
      mood: "celebrating",
      welcomeHint: "Estás en **Reservas**. Te ayudo a cargar reservas sin errores, asignar butacas y hacer seguimiento de señas.",
      quickOptions: [
        { id: "emp_res_steps", label: "Paso a paso de reserva", query: "Explicame paso a paso cómo cargar una reserva" },
        { id: "emp_res_alerts", label: "Señas pendientes a seguir", query: "¿Qué reservas pendientes requieren seguimiento?" },
        { id: "emp_res_remind", label: "Mensaje cordial de cobro", query: "Dame un mensaje amable para recordar una seña o cuota pendiente" },
        { id: "emp_res_qr", label: "Enviar Pase QR al cliente", query: "¿Cómo descargo y envío el Pase QR al pasajero?" },
      ],
    };
  }
  if (path.startsWith("/employee/dashboard/passengers")) {
    return {
      sectionKey: "emp-passengers",
      sectionTitle: "Pasajeros",
      bubble: "¿Cargamos un pasajero nuevo o revisamos un DNI?",
      mood: "helpful",
      welcomeHint: "Estás en **Pasajeros**. Te ayudo a evitar duplicados y cargar todos los datos clave para el embarque.",
      quickOptions: [
        { id: "emp_pax_tips", label: "Datos clave al registrar", query: "¿Qué datos son obligatorios o importantes al cargar un pasajero?" },
        { id: "emp_pax_book", label: "Cómo cargar una reserva", query: "Explicame paso a paso cómo cargar una reserva" },
        { id: "emp_pax_trips", label: "Salidas disponibles", query: "¿Qué salidas disponibles tenemos para ofrecer hoy?" },
        { id: "emp_pax_qr", label: "Checklist de embarque", query: "Dame el checklist rápido de boletos y embarque" },
      ],
    };
  }
  if (path.startsWith("/employee/dashboard/flyers")) {
    return {
      sectionKey: "emp-flyers",
      sectionTitle: "Flyers Comerciales",
      bubble: "¡Flyers listos para estados y redes! ¿Cuál mandamos?",
      mood: "excited",
      welcomeHint: "Estás en **Flyers**. Te preparo textos cortos y efectivos para acompañar cada imagen en WhatsApp o Instagram.",
      quickOptions: [
        { id: "emp_fly_script", label: "Texto promo para acompañar flyer", query: "Armame un mensaje vendedor para acompañar un flyer en WhatsApp y estados" },
        { id: "emp_fly_trips", label: "Salidas disponibles hoy", query: "¿Qué salidas disponibles tenemos para ofrecer hoy?" },
        { id: "emp_fly_tips", label: "Tips para convertir consultas", query: "Consejos para compartir flyers y cerrar más consultas" },
        { id: "emp_fly_book", label: "Cómo cargar una reserva", query: "Explicame paso a paso cómo cargar una reserva" },
      ],
    };
  }
  if (path.startsWith("/employee/dashboard/tickets")) {
    return {
      sectionKey: "emp-tickets",
      sectionTitle: "Boletos y Embarque",
      bubble: "¿Emitimos pases QR o revisamos paradas de embarque?",
      mood: "helpful",
      welcomeHint: "Estás en **Boletos**. Te paso el checklist de embarque y mensajes de aviso de salida para enviarle al grupo.",
      quickOptions: [
        { id: "emp_tkt_check", label: "Checklist de embarque", query: "Dame el checklist rápido de boletos y embarque" },
        { id: "emp_tkt_qr", label: "Cómo enviar el Pase QR", query: "¿Cómo descargo y envío el Pase QR al pasajero?" },
        { id: "emp_tkt_wa", label: "Mensaje de aviso de salida", query: "Dame un mensaje de aviso de salida con horario y embarque para WhatsApp" },
        { id: "emp_tkt_alerts", label: "Revisar señas pendientes", query: "¿Qué reservas pendientes requieren seguimiento?" },
      ],
    };
  }
  if (path.startsWith("/employee/dashboard/receipts")) {
    return {
      sectionKey: "emp-receipts",
      sectionTitle: "Recibos de Pago",
      bubble: "¿Emitimos un comprobante de seña o cuota?",
      mood: "helpful",
      welcomeHint: "Estás en **Recibos**. Te ayudo con los pasos para emitir comprobantes claros y hacer seguimiento de cuotas.",
      quickOptions: [
        { id: "emp_rec_guide", label: "Guía rápida de recibos", query: "¿Cómo registrar pagos y emitir recibos correctamente?" },
        { id: "emp_rec_remind", label: "Recordatorio cordial de saldo", query: "Dame un mensaje amable para recordar una seña o cuota pendiente" },
        { id: "emp_rec_alerts", label: "Señas pendientes", query: "¿Qué reservas pendientes requieren seguimiento?" },
        { id: "emp_rec_trips", label: "Salidas disponibles", query: "¿Qué salidas disponibles tenemos para ofrecer hoy?" },
      ],
    };
  }
  if (
    path.startsWith("/employee/dashboard/community") ||
    path.startsWith("/employee/dashboard/benefits") ||
    path.startsWith("/employee/dashboard/raffles")
  ) {
    return {
      sectionKey: "emp-engagement",
      sectionTitle: "Fidelización y Clientes",
      bubble: "¡Sumemos energía! ¿Preparamos novedades para viajeros?",
      mood: "celebrating",
      welcomeHint: "Estás en el espacio de **Fidelización**. Te tiro ideas rápidas para activar clientes y generar nuevas consultas.",
      quickOptions: [
        { id: "emp_eng_script", label: "Mensaje para reactivar clientes", query: "Armame un mensaje vendedor para responder a un cliente por WhatsApp" },
        { id: "emp_eng_trips", label: "Salidas disponibles", query: "¿Qué salidas disponibles tenemos para ofrecer hoy?" },
        { id: "emp_eng_tips", label: "Tips para vender más", query: "Consejos para compartir flyers y cerrar más consultas" },
        { id: "emp_eng_book", label: "Cómo cargar una reserva", query: "Explicame paso a paso cómo cargar una reserva" },
      ],
    };
  }
  if (path.startsWith("/employee/dashboard/settings")) {
    return {
      sectionKey: "emp-settings",
      sectionTitle: "Mi Cuenta",
      bubble: "¿Actualizamos tu perfil o seguridad de acceso?",
      mood: "helpful",
      welcomeHint: "Estás en **Mi Configuración**. Podés actualizar tu contraseña y cuidar el acceso de tu cuenta de equipo.",
      quickOptions: [
        { id: "emp_set_sec", label: "Cuidar mi cuenta", query: "Consejos para mantener segura mi cuenta de empleado" },
        { id: "emp_set_trips", label: "Salidas disponibles hoy", query: "¿Qué salidas disponibles tenemos para ofrecer hoy?" },
        { id: "emp_set_book", label: "Cómo cargar una reserva", query: "Explicame paso a paso cómo cargar una reserva" },
        { id: "emp_set_wa", label: "Mensajes de venta WhatsApp", query: "Armame un mensaje vendedor para responder a un cliente por WhatsApp" },
      ],
    };
  }

  return {
    sectionKey: "emp-home",
    sectionTitle: "Panel de Ventas y Equipo",
    bubble: "¡Vamos equipo! ¿Cerramos viajes hoy?",
    mood: "waving",
    welcomeHint: "Soy **Vali, tu aliada de ventas**. Te paso salidas activas, guiones de WhatsApp, seguimiento de señas y guías paso a paso.",
    quickOptions: [
      { id: "emp_home_trips", label: "Salidas disponibles hoy", query: "¿Qué salidas disponibles tenemos para ofrecer hoy?" },
      { id: "emp_home_script", label: "Mensajes de venta WhatsApp", query: "Armame un mensaje vendedor para responder a un cliente por WhatsApp" },
      { id: "emp_home_alerts", label: "Señas pendientes a seguir", query: "¿Qué reservas pendientes requieren seguimiento?" },
      { id: "emp_home_book", label: "Paso a paso de reserva", query: "Explicame paso a paso cómo cargar una reserva" },
    ],
  };
}

export function buildStaffWelcomeMessage(input: {
  panel: "admin" | "employee";
  pathname?: string | null;
  userName?: string | null;
  snapshot?: ValiStaffOperationalSnapshot | null;
}): {
  content: string;
  mood: ValiMood;
  quickOptions: ValiQuickOption[];
} {
  const { panel, pathname, userName, snapshot } = input;
  const ctx = getValiStaffSectionContext(panel, pathname);
  const firstName = userName ? `, **${userName.trim().split(/\s+/)[0]}**` : "";

  if (panel === "admin") {
    const pulseParts: string[] = [];
    if (snapshot) {
      pulseParts.push(`**${snapshot.upcomingTripsCount}** salidas próximas`);
      if (snapshot.overdueHoldsCount > 0) {
        pulseParts.push(`**${snapshot.overdueHoldsCount}** reservas sin seña vencidas`);
      } else if (snapshot.pendingReservationsCount > 0) {
        pulseParts.push(`**${snapshot.pendingReservationsCount}** reservas pendientes`);
      }
    }
    const pulseLine =
      pulseParts.length > 0 ? `\n\n📊 **Pulso rápido:** ${pulseParts.join(" · ")}.` : "";

    return {
      content: `¡Hola${firstName}! ${ctx.welcomeHint}${pulseLine}\n\n¿En qué te doy una mano ahora?`,
      mood: ctx.mood,
      quickOptions: ctx.quickOptions,
    };
  }

  const empPulse =
    snapshot && snapshot.publicTripsCount > 0
      ? `\n\n🧳 Tenés **${snapshot.publicTripsCount}** salidas públicas listas para ofrecer${
          snapshot.pendingReservationsCount > 0
            ? ` y **${snapshot.pendingReservationsCount}** reservas pendientes para seguir`
            : ""
        }.`
      : "";

  return {
    content: `¡Hola${firstName}! ${ctx.welcomeHint}${empPulse}\n\nElegí una ayuda rápida o escribime tu duda:`,
    mood: ctx.mood,
    quickOptions: ctx.quickOptions,
  };
}

export function getValiStaffPetQuip(panel: "admin" | "employee", count: number): string {
  const adminQuips = [
    "¡Jefe/a, cosquillas en horario laboral! ¡Aprobado por gerencia!",
    "¡Jeje! ¡Modo turbo ejecutivo activado en mis rueditas!",
    "¡Opa! Si me hacés reír así te ordeno todos los balances gratis.",
    "¡Qué energía! ¡Con este equipo la agencia vuela!",
  ];
  const employeeQuips = [
    "¡Choque esos cinco! ¡Hoy rompemos récord de ventas!",
    "¡Jeje! ¡A puro mate, buena onda y valijas llenas!",
    "¡Dale que cerramos otro viaje! Acá estoy para darte una mano.",
    "¡Sos crack vendiendo! ¡Si necesitás un texto de WhatsApp, chiflame!",
  ];
  const pool = panel === "admin" ? adminQuips : employeeQuips;
  return pool[Math.abs(count - 1) % pool.length];
}

function formatMoney(amount: number, currency = "ARS"): string {
  const prefix = currency === "USD" ? "U$S " : "$";
  return `${prefix}${Math.round(amount).toLocaleString("es-AR")}`;
}

export function resolveValiStaffProgrammedReply(input: {
  panel: "admin" | "employee";
  pathname?: string | null;
  query: string;
  snapshot?: ValiStaffOperationalSnapshot | null;
  settings?: GeneralSettings | null;
  userName?: string | null;
  aiFallbackNotice?: boolean;
}): ValiProgrammedResponse {
  const {
    panel,
    pathname,
    query,
    snapshot,
    settings,
    userName,
    aiFallbackNotice = false,
  } = input;

  const q = normalizeText(query);
  const ctx = getValiStaffSectionContext(panel, pathname);
  const prefix = aiFallbackNotice ? "*(Modo asistente guiado activo)* " : "";
  const firstName = userName ? ` **${userName.trim().split(/\s+/)[0]}**` : "";

  if (panel === "admin") {
    const adminBaseLinks: ValiLinkItem[] = [
      { text: "Viajes", url: "/admin/dashboard/trips", icon: "map" },
      { text: "Reservas", url: "/admin/dashboard/reservations", icon: "map" },
    ];

    // 1. Operational / Financial executive summary
    if (/(resumen|hoy|pulso|estado|metrica|balance|finanz|ganancia|cuanto)/.test(q) && !/(costo|rentabil)/.test(q)) {
      if (snapshot) {
        const departuresBlock =
          snapshot.nextDepartures.length > 0
            ? `\n\n🚌 **Próximas salidas:**\n${snapshot.nextDepartures
                .slice(0, 3)
                .map(
                  (d) =>
                    `• **${d.destination}** (${d.dateLabel}) — ${formatMoney(d.price, d.currency)} · ${d.reservationCount} res.${
                      d.isPublic ? "" : " *(Oculto)*"
                    }`
                )
                .join("\n")}`
            : "";

        return {
          mode: "bot",
          mood: snapshot.overdueHoldsCount > 0 ? "curious" : "celebrating",
          message: `${prefix}Acá tenés el **pulso operativo de la agencia**:\n\n• **Salidas próximas:** ${snapshot.upcomingTripsCount} (${snapshot.publicTripsCount} públicas, ${snapshot.privateTripsCount} internas)\n• **Reservas totales:** ${snapshot.totalReservationsCount} (**${snapshot.pendingReservationsCount}** pendientes)\n• **Alertas sin seña vencidas:** ${snapshot.overdueHoldsCount}\n• **Saldo estimado pendiente de cobro:** ${formatMoney(snapshot.unpaidBalanceTotal)}\n• **Pasajeros registrados:** ${snapshot.totalPassengers}${departuresBlock}`,
          links: [
            { text: "Ir a Reservas", url: "/admin/dashboard/reservations", icon: "map" },
            { text: "Ver Reportes", url: "/admin/dashboard/reports", icon: "map" },
            { text: "Ir a Viajes", url: "/admin/dashboard/trips", icon: "map" },
          ],
          quickOptions: ctx.quickOptions,
        };
      }
      return {
        mode: "bot",
        mood: "helpful",
        message: `${prefix}Desde **Resumen** y **Reportes** podés controlar en segundos tus salidas próximas, reservas sin seña y saldos por cobrar.`,
        links: [
          { text: "Ir a Resumen", url: "/admin/dashboard", icon: "map" },
          { text: "Ir a Reportes", url: "/admin/dashboard/reports", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }

    // 2. Overdue holds / pending payments
    if (/(sena|senia|vencid|alerta|pendient|saldo|cobro|deuda|cuota)/.test(q)) {
      const holdHours = settings?.bookingDefaults?.reservationHoldHours || 48;
      const countLine = snapshot
        ? `Hoy detecto **${snapshot.overdueHoldsCount}** reservas vencidas sin seña (límite configurado: **${holdHours} hs**) y **${snapshot.pendingReservationsCount}** reservas pendientes con un saldo total aproximado de **${formatMoney(snapshot.unpaidBalanceTotal)}**.`
        : `Tu plazo de alerta actual para reservas sin seña es de **${holdHours} horas**.`;

      return {
        mode: "bot",
        mood: snapshot && snapshot.overdueHoldsCount > 0 ? "curious" : "helpful",
        message: `${prefix}${countLine}\n\n**Plan de acción rápido:**\n• Filtrá por estado **Pendiente** en Reservas.\n• Enviá el recordatorio de pago por WhatsApp en 1 clic.\n• Si pasó el límite sin respuesta, liberá la butaca para venderla rápido.`,
        links: [
          { text: "Abrir Reservas", url: "/admin/dashboard/reservations", icon: "map" },
          { text: "Configurar plazo de seña", url: "/admin/dashboard/settings", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }

    // 3. Costs & Profitability
    if (/(costo|rentabil|margen|micro|hotel|gasto|utilidad)/.test(q)) {
      return {
        mode: "bot",
        mood: "helpful",
        message: `${prefix}Para controlar la **rentabilidad real** de cada salida:\n\n• **1.** Entrá a **Viajes** y abrí la ficha/edición del viaje.\n• **2.** Cargá costos de transporte, hotel y gastos extras (en ARS o USD).\n• **3.** En el **Centro del Viaje** y **Reportes** ves al instante: recaudado real, saldo a cobrar, costos totales y ganancia neta estimada.`,
        links: [
          { text: "Ir a Viajes", url: "/admin/dashboard/trips", icon: "map" },
          { text: "Ir a Reportes", url: "/admin/dashboard/reports", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }

    // 4. Upcoming trips & publishing
    if (/(viaje|salida|publicar|destacar|ocultar|cupo)/.test(q)) {
      const listStr =
        snapshot && snapshot.nextDepartures.length > 0
          ? `\n\n${snapshot.nextDepartures
              .map(
                (d) =>
                  `• **${d.destination}** — ${d.dateLabel} · ${formatMoney(d.price, d.currency)} · ${d.reservationCount} reservas (${
                    d.isPublic ? "Público" : "Interno"
                  })`
              )
              .join("\n")}`
          : "\n\nTodavía no hay salidas futuras cargadas o están terminando de sincronizar.";
      return {
        mode: "bot",
        mood: "excited",
        message: `${prefix}**Salidas próximas en agenda:**${listStr}\n\n💡 *Tip:* Usá **Destacado** en los viajes prioritarios para que aparezcan primeros en la portada del cliente.`,
        links: [
          { text: "Gestionar Viajes", url: "/admin/dashboard/trips", icon: "map" },
          { text: "Ver Calendario", url: "/admin/dashboard/calendar", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }

    // 5. WhatsApp templates & marketing copy
    if (/(whatsapp|plantilla|mensaje|texto|copy|promo|flyer|instagram|difundir)/.test(q)) {
      return {
        mode: "bot",
        mood: "excited",
        message: `${prefix}Te dejo **2 textos listos para copiar y adaptar**:\n\n💬 **Recordatorio de seña:**\n"¡Hola! Te escribimos de YO TE LLEVO para recordarte que tu lugar está pre-reservado. ¿Nos confirmás cuando realices la seña así dejamos tus butacas fijas?"\n\n📣 **Promo para Flyer / WhatsApp:**\n"✈️ ¡Últimos lugares disponibles! Reservá hoy con seña y asegurá tu asiento. Escribinos y te pasamos itinerario y puntos de embarque."`,
        links: [
          { text: "WhatsApp API", url: "/admin/dashboard/whatsapp", icon: "whatsapp" },
          { text: "Ir a Flyers", url: "/admin/dashboard/flyers", icon: "map" },
          { text: "Editar plantillas", url: "/admin/dashboard/settings", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }

    // 6. Boarding / QR / Checklist
    if (/(embarque|qr|boleto|check|manifiesto|planilla|chofer|coordinador)/.test(q)) {
      return {
        mode: "bot",
        mood: "celebrating",
        message: `${prefix}**Checklist ejecutivo 24 hs antes de la salida:**\n\n• **1.** Confirmar que todos los pasajeros tengan **butaca y parada de embarque** asignada.\n• **2.** Revisar saldos pendientes y enviar el **Aviso de salida** por WhatsApp.\n• **3.** Descargar las planillas de pasajeros y habilitar los **Pases QR** desde Boletos.\n• **4.** Chequear el **Clima** del destino para avisar qué abrigo llevar.`,
        links: [
          { text: "Boletos y QR", url: "/admin/dashboard/tickets", icon: "map" },
          { text: "Ver Clima", url: "/admin/dashboard/weather", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }

    // 7. Employees, Permissions & Sellers
    if (/(empleado|permiso|rol|equipo|vendedor|comision)/.test(q)) {
      return {
        mode: "bot",
        mood: "helpful",
        message: `${prefix}**Control de Equipo y Comisiones:**\n\n• **Nivel Común vs Total:** Desde **Empleados** podés definir qué empleados pueden editar precios, costos, visibilidad o eliminar viajes.\n• **Vendedores:** En **Vendedores** ves las reservas asociadas a cada agente y liquidás comisiones sin planillas manuales.`,
        links: [
          { text: "Ir a Empleados", url: "/admin/dashboard/employees", icon: "map" },
          { text: "Ir a Vendedores", url: "/admin/dashboard/sellers", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }

    // 8. Chatbot / Settings / Shortcuts
    if (/(chatbot|flujo|atajo|config|ajuste|seguridad|teclado|ctrl)/.test(q)) {
      return {
        mode: "bot",
        mood: "helpful",
        message: `${prefix}**Atajos rápidos del Panel Admin:**\n\n• **Ctrl + K:** Buscador instantáneo de secciones y funciones.\n• **Ctrl + B:** Mostrar u ocultar el menú lateral.\n• **Estrella (★):** Fijá tus secciones favoritas arriba del menú.\n• **Configuración:** Ajustá plantillas de WhatsApp, plazo de alertas sin seña, marca y módulos visibles.`,
        links: [
          { text: "Configuración", url: "/admin/dashboard/settings", icon: "map" },
          { text: "Chatbot", url: "/admin/dashboard/chatbot", icon: "map" },
          { text: "Resumen", url: "/admin/dashboard", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }

    // 9. Natural conversational match (e.g. "cómo estás?", thanks, affirmations, tiredness, bye)
    const adminSocial = detectBestTopicMatch(query);
    if (adminSocial && VALI_CONVERSATIONAL_TOPIC_IDS.has(adminSocial.topicId)) {
      const socialReply = resolveValiTopicReplyById(adminSocial.topicId, Math.floor(Date.now() / 60000));
      if (socialReply) {
        return {
          mode: "bot",
          mood: socialReply.mood,
          message: `${prefix}${socialReply.message}`,
          quickOptions: ctx.quickOptions,
        };
      }
    }

    if (/^(hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches|hey)\b/.test(q)) {
      return {
        mode: "bot",
        mood: "waving",
        message: `${prefix}¡Hola${firstName}! Acá **Vali en modo Copiloto Admin**. Estoy lista para ayudarte con el resumen de hoy, señas vencidas, viajes, finanzas o textos de WhatsApp.`,
        links: adminBaseLinks,
        quickOptions: ctx.quickOptions,
      };
    }

    return {
      mode: "bot",
      mood: "helpful",
      message: `${prefix}¡Entendido! Como copiloto del **Panel Admin**, puedo darte al instante el **resumen operativo**, **alertas de señas vencidas**, **checklist de embarque**, **control de costos/comisiones** o **textos listos para WhatsApp**. Elegí una acción o decime qué sección querés revisar:`,
      links: [
        { text: "Resumen", url: "/admin/dashboard", icon: "map" },
        { text: "Viajes", url: "/admin/dashboard/trips", icon: "map" },
        { text: "Reservas", url: "/admin/dashboard/reservations", icon: "map" },
        { text: "Reportes", url: "/admin/dashboard/reports", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // ============================================================================
  // EMPLOYEE PANEL PROGRAMMED ENGINE (strictly /employee/dashboard/* links!)
  // ============================================================================

  // 1. Available departures to sell
  if (/(salida|viaje|disponib|ofrecer|precio|tarifa|destino|catalogo)/.test(q)) {
    const publicDeps = (snapshot?.nextDepartures || []).filter((d) => d.isPublic);
    const listStr =
      publicDeps.length > 0
        ? `\n\n${publicDeps
            .map(
              (d) =>
                `• **${d.destination}** (${d.dateLabel}) — **${formatMoney(d.price, d.currency)}**`
            )
            .join("\n")}`
        : "\n\nEntrá a **Viajes** para ver el listado completo actualizado con tarifas y cupos.";

    return {
      mode: "bot",
      mood: "excited",
      message: `${prefix}¡Listas para vender! Estas son las **próximas salidas públicas disponibles**:${listStr}\n\n💡 *Tip de cierre:* Pasale al cliente fecha, precio y punto de embarque más cercano, y ofrecele reservar su lugar con seña hoy.`,
      links: [
        { text: "Ver Viajes", url: "/employee/dashboard/trips", icon: "map" },
        { text: "Ir a Flyers", url: "/employee/dashboard/flyers", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // 2. Step-by-step booking guide
  if (/(paso a paso|cargar una reserva|como reserv|nueva reserva|butaca|asiento)/.test(q)) {
    return {
      mode: "bot",
      mood: "helpful",
      message: `${prefix}**Paso a paso rápido para cargar una reserva sin errores:**\n\n• **1.** Abrí **Reservas** y tocá **Nueva Reserva**.\n• **2.** Elegí el viaje y seleccioná o creá al pasajero (verificá **DNI** y **WhatsApp**).\n• **3.** Asigná **punto de embarque**, **butaca** y plan de pagos/seña.\n• **4.** Guardá y enviale al cliente su confirmación (o recibo si ya abonó seña).`,
      links: [
        { text: "Abrir Reservas", url: "/employee/dashboard/reservations", icon: "map" },
        { text: "Ver Pasajeros", url: "/employee/dashboard/passengers", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // 3. Pending holds / follow-ups (without exposing admin-only finance internals)
  if (/(sena|senia|pendient|seguimiento|vencid|alerta|saldo|cuota)/.test(q)) {
    const summaryLine = snapshot
      ? `Actualmente hay **${snapshot.pendingReservationsCount}** reservas en estado pendiente${
          snapshot.overdueHoldsCount > 0
            ? ` (**${snapshot.overdueHoldsCount}** ya superaron el plazo habitual de seña)`
            : ""
        }.`
      : "Revisá el filtro **Pendiente** en Reservas para contactar a quienes todavía no registraron seña.";

    return {
      mode: "bot",
      mood: "helpful",
      message: `${prefix}${summaryLine}\n\n💬 **Mensaje amable sugerido:**\n"¡Hola! ¿Cómo estás? Te escribo de YO TE LLEVO por tu reserva. Quería avisarte que seguimos guardando tu lugar, ¿pudiste coordinar la seña para confirmarlo?"`,
      links: [
        { text: "Ver Reservas pendientes", url: "/employee/dashboard/reservations", icon: "map" },
        { text: "Ir a Recibos", url: "/employee/dashboard/receipts", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // 4. WhatsApp sales scripts & Flyers tips
  if (/(whatsapp|mensaje|vendedor|flyer|estado|instagram|consulta|cerrar|promo|texto)/.test(q)) {
    return {
      mode: "bot",
      mood: "celebrating",
      message: `${prefix}¡Acá tenés **2 guiones listos para copiar y vender más**!\n\n✨ **Para responder una consulta rápida:**\n"¡Hola! Qué lindo destino elegiste 🙌 Te paso el flyer con fecha y tarifa. Si querés te reservo lugar ahora con una seña y el resto lo vas abonando en cuotas. ¿Cuántas personas viajarían?"\n\n📲 **Para acompañar un Flyer en estados:**\n"🚌 ¡Se viene una salida increíble con YO TE LLEVO! Cupos limitados · Escribime por acá y te paso embarques y disponibilidad."`,
      links: [
        { text: "Abrir Flyers", url: "/employee/dashboard/flyers", icon: "map" },
        { text: "Ver Viajes", url: "/employee/dashboard/trips", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // 5. QR Tickets & Boarding checklist
  if (/(qr|pase|boleto|embarque|checklist|salida|horario)/.test(q)) {
    return {
      mode: "bot",
      mood: "helpful",
      message: `${prefix}**Guía rápida de Boletos QR y Embarque:**\n\n• **1.** Entrá a **Boletos** y buscá el viaje o el apellido del pasajero.\n• **2.** Verificá que figure el **asiento**, el **punto de embarque** y el pago al día.\n• **3.** Descargá o compartí el **Pase QR** por WhatsApp y recordale llevar **DNI físico** el día de la salida.`,
      links: [
        { text: "Ir a Boletos QR", url: "/employee/dashboard/tickets", icon: "map" },
        { text: "Ir a Reservas", url: "/employee/dashboard/reservations", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // 6. Receipts
  if (/(recibo|comprobante|pago|cobrar|cobro)/.test(q)) {
    return {
      mode: "bot",
      mood: "helpful",
      message: `${prefix}**Para registrar pagos y emitir recibos sin confusiones:**\n\n• **1.** Primero actualizá la cuota o seña dentro de la reserva en **Reservas**.\n• **2.** Luego abrí **Recibos** para generar el comprobante con fecha, monto y detalle del viaje.\n• **3.** Compartile el comprobante al cliente para transmitir seguridad y prolijidad.`,
      links: [
        { text: "Ir a Recibos", url: "/employee/dashboard/receipts", icon: "map" },
        { text: "Ir a Reservas", url: "/employee/dashboard/reservations", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // 7. Passengers & account security
  if (/(pasajero|dni|dato|cuenta|seguridad|clave|contrasena)/.test(q)) {
    if (/(cuenta|seguridad|clave|contrasena)/.test(q)) {
      return {
        mode: "bot",
        mood: "helpful",
        message: `${prefix}Desde **Configuración** podés actualizar tu contraseña cuando quieras. Usá una clave de al menos 8 caracteres y cerrá sesión si compartís computadora en la oficina.`,
        links: [{ text: "Ir a Mi Configuración", url: "/employee/dashboard/settings", icon: "map" }],
        quickOptions: ctx.quickOptions,
      };
    }
    return {
      mode: "bot",
      mood: "helpful",
      message: `${prefix}**Datos clave al cargar un pasajero:**\n\n• **Nombre y apellido tal cual figuran en el DNI.**\n• **Número de DNI sin puntos** (evita duplicados y agiliza el seguro de viaje).\n• **WhatsApp actualizado** para enviarle su Pase QR y avisos de embarque.\n• **Notas importantes** (dieta, movilidad o grupo familiar).`,
      links: [
        { text: "Ir a Pasajeros", url: "/employee/dashboard/passengers", icon: "map" },
        { text: "Ir a Reservas", url: "/employee/dashboard/reservations", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // 7b. Instant Employee client quote & objection-handling (public tours only, zero /admin leaks)
  if (/(cotiz|presupuesto|cuanto sale para|somos \d)/.test(q) && snapshot?.nextDepartures?.length) {
    const publicDeps = snapshot.nextDepartures.filter((d) => d.isPublic);
    const target =
      publicDeps.find((d) => q.includes(normalizeText(d.destination.split(/\s+/)[0] || ""))) ||
      publicDeps[0];
    const paxMatch = q.match(/\b(\d{1,2})\b/);
    const pax = Math.max(1, Math.min(20, paxMatch ? Number(paxMatch[1]) : 2));
    if (target) {
      const subtotal = Math.round(target.price * pax);
      const deposit = Math.round(subtotal * 0.3);
      const balance = Math.max(0, subtotal - deposit);
      const msgClient = [
        `¡Hola! Te paso el presupuesto de *YO TE LLEVO* para *${target.destination}* (${target.dateLabel}):`,
        `👥 ${pax} ${pax === 1 ? "pasajero" : "pasajeros"}`,
        `💵 Total: ${formatMoney(subtotal, target.currency)}`,
        `✅ Seña 30% para congelar lugar: ${formatMoney(deposit, target.currency)}`,
        `📅 Saldo restante: ${formatMoney(balance, target.currency)}`,
        `¿Te gustaría que te reserve las butacas?`,
      ].join("\n");
      return {
        mode: "bot",
        mood: "celebrating",
        message: `${prefix}**Presupuesto listo para copiar y enviar al cliente:**\n\n${msgClient}`,
        links: [
          {
            text: "Enviar por WhatsApp",
            url: `https://wa.me/?text=${encodeURIComponent(msgClient)}`,
            icon: "whatsapp",
          },
          { text: "Ir a Reservas", url: "/employee/dashboard/reservations", icon: "map" },
        ],
        quickOptions: ctx.quickOptions,
      };
    }
  }

  if (/(objecion|caro|viajar solo|sola|cancelacion|cancelar|duda|no se anima)/.test(q)) {
    return {
      mode: "bot",
      mood: "helpful",
      message: `${prefix}**Respuestas rápidas listas para copiar y responder dudas:**\n\n• **\"Me parece caro\":** *\"Podés congelar tu lugar hoy con el 30% de seña e ir abonando el resto en cuotas antes de viajar.\"*\n• **\"Voy solo/a, me da cosa\":** *\"¡Casi la mitad de nuestros pasajeros viajan solos! Te sumás a un grupo acompañado con coordinador desde que salimos.\"*\n• **\"¿Qué llevo?\":** *\"DNI físico vigente. Si viajás con menores o al exterior te confirmo la documentación en el momento.\"*`,
      links: [
        { text: "Ver Viajes", url: "/employee/dashboard/trips", icon: "map" },
        { text: "Ver Reservas", url: "/employee/dashboard/reservations", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  // 8. Natural conversational match for Employee
  const empSocial = detectBestTopicMatch(query);
  if (empSocial && VALI_CONVERSATIONAL_TOPIC_IDS.has(empSocial.topicId)) {
    const socialReply = resolveValiTopicReplyById(empSocial.topicId, Math.floor(Date.now() / 60000));
    if (socialReply) {
      return {
        mode: "bot",
        mood: socialReply.mood,
        message: `${prefix}${socialReply.message}`,
        quickOptions: ctx.quickOptions,
      };
    }
  }

  if (/^(hola|buenas|buen dia|buenos dias|buenas tardes|buenas noches|hey)\b/.test(q)) {
    return {
      mode: "bot",
      mood: "waving",
      message: `${prefix}¡Hola${firstName}! Soy **Vali, tu aliada de ventas**. ¿En qué te ayudo hoy? Puedo pasarte salidas disponibles, textos para WhatsApp, pasos de reserva o tips de embarque.`,
      links: [
        { text: "Viajes", url: "/employee/dashboard/trips", icon: "map" },
        { text: "Reservas", url: "/employee/dashboard/reservations", icon: "map" },
      ],
      quickOptions: ctx.quickOptions,
    };
  }

  return {
    mode: "bot",
    mood: "helpful",
    message: `${prefix}¡Acá estoy para darte una mano! Como tu **aliada de ventas**, puedo pasarte **salidas disponibles**, **mensajes listos para WhatsApp**, **seguimiento de señas**, **paso a paso de reservas** o **guía de boletos QR**. Elegí una opción:`,
    links: [
      { text: "Viajes", url: "/employee/dashboard/trips", icon: "map" },
      { text: "Reservas", url: "/employee/dashboard/reservations", icon: "map" },
      { text: "Flyers", url: "/employee/dashboard/flyers", icon: "map" },
      { text: "Boletos QR", url: "/employee/dashboard/tickets", icon: "map" },
    ],
    quickOptions: ctx.quickOptions,
  };
}
