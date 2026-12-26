import type { EmployeeTierPermissions } from "./types";

export interface FeatureVisibilityConfig {
  communityClients: boolean;
  communityEmployees: boolean;
  benefitsClients: boolean;
  benefitsEmployees: boolean;
  rafflesClients: boolean;
  rafflesEmployees: boolean;
}

export const DEFAULT_FEATURE_VISIBILITY: FeatureVisibilityConfig = {
  communityClients: true,
  communityEmployees: true,
  benefitsClients: true,
  benefitsEmployees: true,
  rafflesClients: true,
  rafflesEmployees: true,
};

export function resolveFeatureVisibility(
  raw?: Partial<FeatureVisibilityConfig> | null
): FeatureVisibilityConfig {
  return {
    communityClients: raw?.communityClients ?? DEFAULT_FEATURE_VISIBILITY.communityClients,
    communityEmployees: raw?.communityEmployees ?? DEFAULT_FEATURE_VISIBILITY.communityEmployees,
    benefitsClients: raw?.benefitsClients ?? DEFAULT_FEATURE_VISIBILITY.benefitsClients,
    benefitsEmployees: raw?.benefitsEmployees ?? DEFAULT_FEATURE_VISIBILITY.benefitsEmployees,
    rafflesClients: raw?.rafflesClients ?? DEFAULT_FEATURE_VISIBILITY.rafflesClients,
    rafflesEmployees: raw?.rafflesEmployees ?? DEFAULT_FEATURE_VISIBILITY.rafflesEmployees,
  };
}

export type AdminNavGroupId = 'operacion' | 'finanzas' | 'clientes' | 'sistema';

export interface AdminNavGroupMeta {
  id: AdminNavGroupId;
  label: string;
}

export const ADMIN_NAV_GROUPS: AdminNavGroupMeta[] = [
  { id: 'operacion', label: 'Operación diaria' },
  { id: 'finanzas', label: 'Finanzas y Ventas' },
  { id: 'clientes', label: 'Clientes y Marketing' },
  { id: 'sistema', label: 'Equipo y Sistema' },
];

export interface SearchableAdminNavItem {
  href: string;
  label: string;
  group?: AdminNavGroupId;
  keywords?: string[];
}

export interface SearchableSectionShortcut {
  id: string;
  title: string;
  sectionHref: string;
  sectionLabel: string;
  description?: string;
  keywords: string[];
  highlightTarget?: string;
}

export interface NavSearchResult<T extends SearchableAdminNavItem> {
  sections: T[];
  shortcuts: SearchableSectionShortcut[];
}

export function normalizeSearchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export function filterAdminNavItems<T extends SearchableAdminNavItem>(
  items: T[],
  query: string
): T[] {
  const q = normalizeSearchText(query);
  if (!q) return items;

  const tokens = q.split(/\s+/).filter(Boolean);
  return items.filter((item) => {
    const haystack = normalizeSearchText(
      [item.label, item.href, ...(item.keywords || [])].join(' ')
    );
    return tokens.every((token) => haystack.includes(token));
  });
}

/**
 * Searches both top-level visible sections and specific sub-features/settings inside those sections.
 * Only shortcuts whose parent sectionHref is currently visible in `visibleItems` are eligible,
 * ensuring role/module configuration is strictly respected.
 */
export function searchNavAndShortcuts<T extends SearchableAdminNavItem>(
  visibleItems: T[],
  allShortcuts: SearchableSectionShortcut[],
  query: string,
  maxShortcuts = 10
): NavSearchResult<T> {
  const q = normalizeSearchText(query);
  if (!q) {
    return { sections: visibleItems, shortcuts: [] };
  }

  const tokens = q.split(/\s+/).filter(Boolean);
  const visibleHrefSet = new Set(visibleItems.map((i) => i.href));

  const sections = filterAdminNavItems(visibleItems, query);

  const scoredShortcuts: Array<{ shortcut: SearchableSectionShortcut; score: number }> = [];
  for (const shortcut of allShortcuts) {
    if (!visibleHrefSet.has(shortcut.sectionHref)) continue;

    const normTitle = normalizeSearchText(shortcut.title);
    const normDesc = normalizeSearchText(shortcut.description || '');
    const normSection = normalizeSearchText(shortcut.sectionLabel);
    const normKeywords = normalizeSearchText(shortcut.keywords.join(' '));
    const haystack = `${normTitle} ${normDesc} ${normSection} ${normKeywords}`;

    if (!tokens.every((token) => haystack.includes(token))) continue;

    let score = 0;
    if (normTitle === q) score += 100;
    else if (normTitle.startsWith(q)) score += 70;
    else if (normTitle.includes(q)) score += 50;
    else if (tokens.every((t) => normTitle.includes(t))) score += 40;
    else if (tokens.every((t) => normKeywords.includes(t))) score += 25;
    else score += 10;

    if (shortcut.highlightTarget) score += 5;

    scoredShortcuts.push({ shortcut, score });
  }

  scoredShortcuts.sort((a, b) => b.score - a.score || a.shortcut.title.localeCompare(b.shortcut.title, 'es'));

  return {
    sections,
    shortcuts: scoredShortcuts.slice(0, maxShortcuts).map((entry) => entry.shortcut),
  };
}

export function buildShortcutHref(shortcut: Pick<SearchableSectionShortcut, 'sectionHref' | 'highlightTarget'>): string {
  if (!shortcut.highlightTarget) return shortcut.sectionHref;
  const separator = shortcut.sectionHref.includes('?') ? '&' : '?';
  return `${shortcut.sectionHref}${separator}notifHighlight=${encodeURIComponent(shortcut.highlightTarget)}`;
}

export interface AdminShortcutFlags {
  realtimeSeatSelection?: boolean;
  onlinePaymentGateway?: boolean;
  coordinatorCheckinLink?: boolean;
  proTripManifest?: boolean;
  passenger360Drawer?: boolean;
  showBilling?: boolean;
}

export function buildAdminSectionShortcuts(flags?: AdminShortcutFlags): SearchableSectionShortcut[] {
  const shortcuts: SearchableSectionShortcut[] = [
    // Viajes
    {
      id: 'adm-trips-create-edit',
      title: 'Crear y editar viajes',
      sectionHref: '/admin/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Destinos, fechas, categorías y galería',
      keywords: ['crear viaje', 'nuevo viaje', 'editar viaje', 'miniturismo', 'nacional', 'internacional', 'destacado', 'popup', 'publico'],
    },
    {
      id: 'adm-trips-prices-costs',
      title: 'Tarifas diferenciales y costos internos',
      sectionHref: '/admin/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Precios base, niño/jubilado, hotel y transporte',
      keywords: ['tarifas', 'precios', 'costos', 'hotel', 'gastos extras', 'margen', 'dolares', 'usd', 'ars', 'jubilado'],
    },
    {
      id: 'adm-trips-global-texts',
      title: 'Observaciones y política de cancelación',
      sectionHref: '/admin/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Textos globales aplicados a los viajes',
      keywords: ['observaciones', 'politica', 'cancelacion', 'condiciones', 'terminos', 'globales'],
    },

    // Reservas
    {
      id: 'adm-res-new',
      title: 'Nueva reserva y asignación de butacas',
      sectionHref: '/admin/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Cargar pasajeros, asientos y habitaciones',
      keywords: ['nueva reserva', 'crear reserva', 'asientos', 'butacas', 'camas', 'plano', 'asignar'],
    },
    {
      id: 'adm-res-payments',
      title: 'Pagos, cuotas y saldos pendientes',
      sectionHref: '/admin/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Registrar señas, cuotas pagadas y deudas',
      keywords: ['cuotas', 'pagos', 'seña', 'saldo', 'deuda', 'pendiente', 'cobrar', 'plan de pagos'],
    },
    {
      id: 'adm-res-retired',
      title: 'Marcar jubilados en reservas',
      sectionHref: '/admin/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Identificar pasajeros jubilados por reserva',
      keywords: ['jubilado', 'jubilados', 'pensionado', 'mayor', 'descuento'],
    },
    {
      id: 'adm-res-manifest',
      title: flags?.proTripManifest ? 'Planilla profesional de viaje (Chofer / Coordinador)' : 'Exportar lista de pasajeros por viaje',
      sectionHref: '/admin/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Listado de embarque y planilla PDF/Excel',
      keywords: ['planilla', 'chofer', 'coordinador', 'lista', 'embarque', 'excel', 'pdf', 'manifiesto'],
    },

    // Pasajeros
    {
      id: 'adm-pax-families',
      title: 'Familias, DNI y datos de pasajeros',
      sectionHref: '/admin/dashboard/passengers',
      sectionLabel: 'Pasajeros',
      description: 'Buscar por DNI, provincia, nacionalidad o familia',
      keywords: ['dni', 'familias', 'grupos', 'clientes', 'nacionalidad', 'provincia', 'telefono', 'editar pasajero'],
    },
    {
      id: 'adm-pax-retired',
      title: 'Filtro y marcado de jubilados',
      sectionHref: '/admin/dashboard/passengers',
      sectionLabel: 'Pasajeros',
      description: 'Filtrar o marcar pasajeros jubilados',
      keywords: ['jubilados', 'jubilado', 'adultos mayores', 'filtro jubilados'],
    },

    // Empleados
    {
      id: 'adm-emp-tiers',
      title: 'Permisos de empleados (Común / Total)',
      sectionHref: '/admin/dashboard/employees',
      sectionLabel: 'Empleados',
      description: 'Configurar limitaciones al crear y editar viajes',
      keywords: ['permisos', 'empleado comun', 'empleado total', 'limitaciones', 'roles', 'accesos'],
    },
    {
      id: 'adm-emp-salaries',
      title: 'Sueldos, alta y empleados archivados',
      sectionHref: '/admin/dashboard/employees',
      sectionLabel: 'Empleados',
      description: 'Sueldos fijos, suspender acceso y ex empleados',
      keywords: ['sueldo', 'sueldos', 'salario', 'archivados', 'ex empleados', 'suspender', 'promover', 'nuevo empleado'],
    },

    // Finanzas y reportes
    {
      id: 'adm-reports-export',
      title: 'Balances, ganancias y exportar datos',
      sectionHref: '/admin/dashboard/reports',
      sectionLabel: 'Reportes',
      description: 'Ingresos, egresos, gastos personalizados y Excel/CSV',
      keywords: ['balances', 'ganancias', 'ingresos', 'egresos', 'gastos', 'caja', 'exportar', 'csv', 'excel', 'historico'],
    },
    {
      id: 'adm-sellers-commissions',
      title: 'Comisiones y vendedores externos',
      sectionHref: '/admin/dashboard/sellers',
      sectionLabel: 'Vendedores',
      description: 'Porcentajes, liquidaciones y agentes',
      keywords: ['comisiones', 'vendedores', 'agentes', 'liquidacion', 'porcentaje'],
    },
    {
      id: 'adm-tickets-boarding',
      title: 'Pases de embarque y vouchers QR',
      sectionHref: '/admin/dashboard/tickets',
      sectionLabel: 'Tickets',
      description: 'Generar, descargar o enviar tickets de viaje',
      keywords: ['voucher', 'vouchers', 'pases', 'qr', 'boarding pass', 'imprimir ticket'],
    },
    {
      id: 'adm-receipts-cobros',
      title: 'Recibos de cobro y comprobantes',
      sectionHref: '/admin/dashboard/receipts',
      sectionLabel: 'Recibos',
      description: 'Emitir y reenviar recibos de pago',
      keywords: ['recibo', 'recibos', 'comprobante', 'pago', 'cobro', 'pdf'],
    },

    // Clientes y marketing
    {
      id: 'adm-benefits-coupons',
      title: 'Cupones de descuento y canjes',
      sectionHref: '/admin/dashboard/benefits',
      sectionLabel: 'Beneficios',
      description: 'Crear códigos promocionales y revisar canjes',
      keywords: ['cupon', 'cupones', 'codigo', 'descuento', 'canje', 'promocion'],
    },
    {
      id: 'adm-raffles-draw',
      title: 'Sorteos, puntos de viaje y tómbola',
      sectionHref: '/admin/dashboard/raffles',
      sectionLabel: 'Sorteos',
      description: 'Gestionar sorteos activos, participantes y ganadores',
      keywords: ['sorteo', 'tombola', 'ruleta', 'puntos', 'ganadores', 'premios', 'rifa'],
    },
    {
      id: 'adm-community-posts',
      title: 'Publicaciones, encuestas y comentarios',
      sectionHref: '/admin/dashboard/community',
      sectionLabel: 'Comunidad',
      description: 'Publicar novedades y moderar comentarios',
      keywords: ['post', 'publicacion', 'encuesta', 'comentarios', 'reacciones', 'novedades'],
    },
    {
      id: 'adm-flyers-media',
      title: 'Flyers promocionales para redes',
      sectionHref: '/admin/dashboard/flyers',
      sectionLabel: 'Flyers',
      description: 'Subir y organizar imágenes promocionales',
      keywords: ['flyer', 'folleto', 'banner', 'instagram', 'whatsapp', 'promo'],
    },
    {
      id: 'adm-votes-zones',
      title: 'Votos por zona y sugerencias de embarque',
      sectionHref: '/admin/dashboard/votes',
      sectionLabel: 'Votos por Zona',
      description: 'Ver ciudades más votadas por los clientes',
      keywords: ['votos', 'zonas', 'ciudades', 'demanda', 'encuesta embarque'],
    },
    {
      id: 'adm-whatsapp-bot',
      title: 'Automatizaciones y mensajes de WhatsApp',
      sectionHref: '/admin/dashboard/whatsapp',
      sectionLabel: 'WhatsApp API',
      description: 'Conexión, plantillas y respuestas automáticas',
      keywords: ['whatsapp', 'bot', 'mensajes', 'plantillas', 'notificaciones'],
    },

    // Configuración (con salto directo + auto-expand al acordeón exacto)
    {
      id: 'adm-set-branding',
      title: 'Logo, colores, PWA y Sobre Nosotros',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Identidad visual, esquema de colores y banner',
      keywords: ['logo', 'colores', 'tema', 'pwa', 'icono', 'sobre nosotros', 'branding', 'apariencia', 'banner', 'seo'],
      highlightTarget: 'settings:branding',
    },
    {
      id: 'adm-set-carousel',
      title: 'Ruleta de imágenes de viajes (Respaldo)',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Fotos de respaldo del carrusel de inicio',
      keywords: ['ruleta', 'carrusel', 'imagenes', 'respaldo', 'portada', 'home'],
      highlightTarget: 'settings:trips-carousel',
    },
    {
      id: 'adm-set-rules',
      title: 'Reglas de reserva, visibilidad y mantenimiento',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Modo mantenimiento, visibilidad de módulos y reglas generales',
      keywords: ['mantenimiento', 'reglas', 'visibilidad', 'ajustes generales', 'comunidad empleados', 'beneficios clientes'],
      highlightTarget: 'settings:main-settings',
    },
    {
      id: 'adm-set-contact',
      title: 'Teléfono, WhatsApp, dirección y redes',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Datos públicos de contacto de la agencia',
      keywords: ['contacto', 'redes', 'instagram', 'facebook', 'telefono', 'direccion', 'whatsapp agencia', 'email'],
      highlightTarget: 'settings:contact',
    },
    {
      id: 'adm-set-security',
      title: 'Seguridad, 2FA, contraseñas y auditoría',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Autenticación en dos pasos, políticas y registro de actividad',
      keywords: ['seguridad', '2fa', 'doble factor', 'contraseña', 'clave', 'auditoria', 'logs', 'horario laboral', 'sesion'],
      highlightTarget: 'settings:security',
    },
    {
      id: 'adm-set-offline',
      title: 'Modo Offline y PCs de empresa',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Autorizar computadoras para trabajar sin internet',
      keywords: ['offline', 'sin internet', 'dispositivos', 'pc', 'empresa', 'sincronizar'],
      highlightTarget: 'settings:offline-devices',
    },
    {
      id: 'adm-set-geo',
      title: 'Zona geográfica y cobertura',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Provincias, países y cobertura de la agencia',
      keywords: ['zona', 'geografica', 'cobertura', 'provincias', 'paises', 'mapa'],
      highlightTarget: 'settings:geo',
    },
    {
      id: 'adm-set-tags',
      title: 'Etiquetas de viajes',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Crear y personalizar etiquetas de destino',
      keywords: ['etiquetas', 'tags', 'categorias', 'insignias'],
      highlightTarget: 'settings:tags',
    },
    {
      id: 'adm-set-domains',
      title: 'Dominios personalizados y DNS',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Configuración de dominio web propio',
      keywords: ['dominio', 'dominios', 'dns', 'url', 'web'],
      highlightTarget: 'settings:domains',
    },
    {
      id: 'adm-set-boarding',
      title: 'Puntos de embarque',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Administrar paradas y terminales de salida',
      keywords: ['puntos de embarque', 'embarque', 'paradas', 'terminal', 'salida', 'subida'],
      highlightTarget: 'settings:boarding-points',
    },
    {
      id: 'adm-set-pensions',
      title: 'Tipos de pensión',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Media pensión, pensión completa, desayuno, etc.',
      keywords: ['pension', 'pensiones', 'desayuno', 'media pension', 'comidas', 'all inclusive'],
      highlightTarget: 'settings:pensions',
    },
    {
      id: 'adm-set-rooms',
      title: 'Tipos de habitación',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Doble, triple, cuádruple, single, etc.',
      keywords: ['habitacion', 'habitaciones', 'cuarto', 'doble', 'triple', 'single', 'hotel'],
      highlightTarget: 'settings:room-types',
    },
    {
      id: 'adm-set-vehicles',
      title: 'Planos de vehículos y micros',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Diseñar pisos, semicama, cama y asientos de micros',
      keywords: ['vehiculos', 'micros', 'colectivos', 'bus', 'flota', 'planos', 'asientos', 'cama', 'semicama'],
      highlightTarget: 'settings:layout-vehicles',
    },
    {
      id: 'adm-set-airplanes',
      title: 'Planos de aviones',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Configurar modelos de avión y plazas',
      keywords: ['aviones', 'vuelos', 'aereos', 'planos avion'],
      highlightTarget: 'settings:layout-airplanes',
    },
    {
      id: 'adm-set-cruises',
      title: 'Planos de cruceros',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Configurar cubiertas y cabinas de crucero',
      keywords: ['cruceros', 'barcos', 'cabinas', 'planos crucero'],
      highlightTarget: 'settings:layout-cruises',
    },
    {
      id: 'adm-set-whatsapp-templates',
      title: 'Plantillas de WhatsApp',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Mensajes editables de confirmación, saldo, salida y post-viaje',
      keywords: ['plantillas', 'whatsapp', 'mensajes', 'recordatorio', 'aviso salida', 'confirmacion'],
      highlightTarget: 'settings:agency-ops',
    },
    {
      id: 'adm-set-hold-alerts',
      title: 'Alerta de reservas sin seña',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Definir plazo en horas para alertar reservas pendientes sin pago',
      keywords: ['alerta', 'sena', 'seña', 'vencimiento', 'reservas pendientes', 'liberar butacas'],
      highlightTarget: 'settings:agency-ops',
    },
    {
      id: 'adm-set-module-visibility',
      title: 'Módulos visibles y Menú simple',
      sectionHref: '/admin/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Activar o apagar secciones y alternar el menú lateral simplificado',
      keywords: ['modulos', 'menu simple', 'simplificar', 'ocultar secciones', 'centros', 'modo simple'],
      highlightTarget: 'settings:agency-ops',
    },
    {
      id: 'adm-trips-hub',
      title: 'Centro del Viaje (Todo en 1)',
      sectionHref: '/admin/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Reservas, pasajeros, check-in, exportar, clima y rentabilidad por salida',
      keywords: ['centro del viaje', 'todo en uno', 'clima', 'rentabilidad', 'resumen viaje'],
    },
  ];

  // Conditional shortcuts based on active lab/module configuration
  if (flags?.showBilling) {
    shortcuts.push({
      id: 'adm-billing-arca',
      title: 'Emitir factura electrónica AFIP / ARCA',
      sectionHref: '/admin/dashboard/billing',
      sectionLabel: 'Facturación ARCA',
      description: 'Comprobantes A/B/C, punto de venta y CAE',
      keywords: ['factura', 'facturar', 'afip', 'arca', 'cae', 'iva', 'cuit', 'comprobante fiscal'],
    });
  }

  if (flags?.coordinatorCheckinLink) {
    shortcuts.push({
      id: 'adm-res-checkin',
      title: 'Check-in QR y link de coordinador',
      sectionHref: '/admin/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Generar link temporal de control de embarque',
      keywords: ['checkin', 'check-in', 'qr', 'escanear', 'coordinador', 'link temporal', 'control ida vuelta'],
    });
  }

  if (flags?.passenger360Drawer) {
    shortcuts.push({
      id: 'adm-pax-360',
      title: 'Ficha 360° de pasajero',
      sectionHref: '/admin/dashboard/passengers',
      sectionLabel: 'Pasajeros',
      description: 'Historial completo, viajes, pagos y puntos del pasajero',
      keywords: ['ficha 360', 'historial pasajero', 'perfil completo', 'resumen cliente'],
    });
  }

  if (flags?.realtimeSeatSelection || flags?.onlinePaymentGateway) {
    shortcuts.push({
      id: 'adm-trips-online-booking',
      title: 'Butacas en vivo y pasarela de pago online',
      sectionHref: '/admin/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Activar elección de asientos o cobro online por viaje',
      keywords: ['butacas en vivo', 'seleccion asientos', 'pasarela', 'mercado pago', 'pago online', 'seña online'],
    });
  }

  return shortcuts;
}

export interface EmployeeShortcutOptions {
  perms: EmployeeTierPermissions;
  devFlags?: AdminShortcutFlags;
}

export function buildEmployeeSectionShortcuts(
  options: EmployeeShortcutOptions
): SearchableSectionShortcut[] {
  const { perms, devFlags } = options;

  const shortcuts: SearchableSectionShortcut[] = [
    // Viajes (always available, specific options filtered by employee tier permissions!)
    {
      id: 'emp-trips-create-edit',
      title: 'Crear y editar viajes',
      sectionHref: '/employee/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Destinos, fechas, categorías y descripción',
      keywords: ['crear viaje', 'nuevo viaje', 'editar viaje', 'miniturismo', 'nacional', 'internacional', 'salidas'],
    },
    // Reservas
    {
      id: 'emp-res-new',
      title: 'Cargar reserva y asignar asientos',
      sectionHref: '/employee/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Registrar pasajeros, butacas y estado de reserva',
      keywords: ['nueva reserva', 'crear reserva', 'asientos', 'butacas', 'ventas', 'asignar'],
    },
    {
      id: 'emp-res-payments',
      title: 'Pagos, cuotas y saldos',
      sectionHref: '/employee/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Registrar cobros, señas y revisar cuotas',
      keywords: ['cuotas', 'pagos', 'seña', 'saldo', 'cobro', 'deuda'],
    },
    {
      id: 'emp-res-retired',
      title: 'Marcar jubilados en reservas',
      sectionHref: '/employee/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Indicar si un pasajero es jubilado',
      keywords: ['jubilado', 'jubilados', 'pensionado', 'mayor'],
    },
    // Pasajeros
    {
      id: 'emp-pax-data',
      title: 'Buscar y editar pasajeros (DNI / Familias)',
      sectionHref: '/employee/dashboard/passengers',
      sectionLabel: 'Pasajeros',
      description: 'Nombre, apellido, DNI, nacionalidad, provincia y jubilados',
      keywords: ['dni', 'familias', 'clientes', 'jubilados', 'nacionalidad', 'provincia', 'embarque', 'agregar pasajero'],
    },
    // Flyers
    {
      id: 'emp-flyers-media',
      title: 'Flyers e imágenes promocionales',
      sectionHref: '/employee/dashboard/flyers',
      sectionLabel: 'Flyers',
      description: 'Ver, descargar y cargar flyers de viajes',
      keywords: ['flyer', 'folletos', 'imagenes', 'promos', 'redes'],
    },
    // Tickets y recibos
    {
      id: 'emp-tickets-vouchers',
      title: 'Pases de embarque y vouchers QR',
      sectionHref: '/employee/dashboard/tickets',
      sectionLabel: 'Tickets',
      description: 'Generar y descargar tickets de pasajeros',
      keywords: ['ticket', 'voucher', 'pase', 'qr', 'embarque', 'imprimir'],
    },
    {
      id: 'emp-receipts-docs',
      title: 'Recibos de cobro y comprobantes',
      sectionHref: '/employee/dashboard/receipts',
      sectionLabel: 'Recibos',
      description: 'Emitir y consultar recibos de pago',
      keywords: ['recibo', 'recibos', 'comprobante', 'cobro', 'pago', 'pdf'],
    },
    // Comunidad / Beneficios / Sorteos (auto-filtered out if parent section is hidden by featureVisibility!)
    {
      id: 'emp-community-posts',
      title: 'Publicaciones y comentarios',
      sectionHref: '/employee/dashboard/community',
      sectionLabel: 'Comunidad',
      description: 'Ver y participar en novedades de clientes',
      keywords: ['publicaciones', 'posts', 'comentarios', 'encuestas', 'novedades'],
    },
    {
      id: 'emp-benefits-coupons',
      title: 'Cupones y promociones activas',
      sectionHref: '/employee/dashboard/benefits',
      sectionLabel: 'Beneficios',
      description: 'Consultar descuentos y canjes vigentes',
      keywords: ['cupones', 'descuentos', 'beneficios', 'canjes', 'codigos'],
    },
    {
      id: 'emp-raffles-draw',
      title: 'Sorteos y puntos de clientes',
      sectionHref: '/employee/dashboard/raffles',
      sectionLabel: 'Sorteos',
      description: 'Ver sorteos activos y participantes',
      keywords: ['sorteos', 'rifas', 'premios', 'puntos', 'ganadores'],
    },
    // Configuración de empleado (con salto directo + highlight!)
    {
      id: 'emp-set-profile',
      title: 'Mis datos personales (Nombre, DNI, Teléfono)',
      sectionHref: '/employee/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Editar información de mi perfil de empleado',
      keywords: ['perfil', 'datos personales', 'mi dni', 'mi telefono', 'mi nombre', 'cuenta'],
      highlightTarget: 'emp-profile',
    },
    {
      id: 'emp-set-password',
      title: 'Cambiar mi contraseña',
      sectionHref: '/employee/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Actualizar clave de acceso al panel',
      keywords: ['contraseña', 'clave', 'password', 'cambiar clave', 'acceso'],
      highlightTarget: 'emp-password',
    },
    {
      id: 'emp-set-2fa',
      title: 'Verificación en dos pasos (2FA)',
      sectionHref: '/employee/dashboard/settings',
      sectionLabel: 'Configuración',
      description: 'Activar o gestionar seguridad de mi cuenta',
      keywords: ['2fa', 'doble factor', 'seguridad', 'autenticador', 'proteccion'],
      highlightTarget: 'emp-2fa',
    },
  ];

  // Respect employee tier permissions so restricted actions don't clutter search
  if (perms.canEditTripPrices) {
    shortcuts.push({
      id: 'emp-trips-prices',
      title: 'Precios base y tarifas diferenciales',
      sectionHref: '/employee/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Editar precio adulto, moneda y tarifas niño/jubilado',
      keywords: ['precio', 'precios', 'tarifas', 'dolares', 'usd', 'ars'],
    });
  }

  if (perms.canEditTripCosts) {
    shortcuts.push({
      id: 'emp-trips-costs',
      title: 'Costos internos del viaje',
      sectionHref: '/employee/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Costos de hotel, transporte y gastos extras',
      keywords: ['costos', 'hotel', 'gastos extras', 'costo transporte'],
    });
  }

  if (perms.canEditTripVisibility) {
    shortcuts.push({
      id: 'emp-trips-visibility',
      title: 'Publicar viajes, Destacados y Pop-up',
      sectionHref: '/employee/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Controlar qué viajes se muestran en la web',
      keywords: ['publicar', 'publico', 'destacado', 'popup', 'visibilidad'],
    });
  }

  if (perms.canEditGlobalTripTexts) {
    shortcuts.push({
      id: 'emp-trips-global-texts',
      title: 'Observaciones y política de cancelación global',
      sectionHref: '/employee/dashboard/trips',
      sectionLabel: 'Viajes',
      description: 'Editar textos globales de los viajes',
      keywords: ['observaciones', 'politica', 'cancelacion', 'textos globales'],
    });
  }

  if (devFlags?.coordinatorCheckinLink) {
    shortcuts.push({
      id: 'emp-res-checkin',
      title: 'Check-in QR y link de coordinador',
      sectionHref: '/employee/dashboard/reservations',
      sectionLabel: 'Reservas',
      description: 'Control de embarque por QR para el viaje',
      keywords: ['checkin', 'check-in', 'qr', 'coordinador', 'embarque'],
    });
  }

  if (devFlags?.passenger360Drawer) {
    shortcuts.push({
      id: 'emp-pax-360',
      title: 'Ficha 360° de pasajero',
      sectionHref: '/employee/dashboard/passengers',
      sectionLabel: 'Pasajeros',
      description: 'Historial completo y reservas del pasajero',
      keywords: ['ficha 360', 'historial', 'resumen cliente'],
    });
  }

  return shortcuts;
}

export function togglePinnedHref(
  pinned: string[],
  href: string,
  maxPinned = 6
): string[] {
  if (pinned.includes(href)) {
    return pinned.filter((h) => h !== href);
  }
  const next = [...pinned, href];
  return next.slice(-maxPinned);
}

export function resolvePinnedItems<T extends { href: string }>(
  items: T[],
  pinnedHrefs: string[]
): T[] {
  const byHref = new Map(items.map((item) => [item.href, item]));
  const result: T[] = [];
  for (const href of pinnedHrefs) {
    const found = byHref.get(href);
    if (found) result.push(found);
  }
  return result;
}

export function toggleCollapsedGroup(
  collapsed: Record<string, boolean>,
  groupId: AdminNavGroupId
): Record<string, boolean> {
  return {
    ...collapsed,
    [groupId]: !collapsed[groupId],
  };
}

export function isAdminGroupCollapsed(
  collapsed: Record<string, boolean>,
  groupId: AdminNavGroupId,
  isSearching = false
): boolean {
  if (isSearching) return false;
  return Boolean(collapsed[groupId]);
}
