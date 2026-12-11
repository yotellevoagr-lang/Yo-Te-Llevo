// Pure Spanish -> English translation engine used across all client, legal, auth, and dashboard views
// when the user switches the website language to English ('en').

const MONTH_MAP_ES_EN: Record<string, string> = {
  enero: 'January',
  febrero: 'February',
  marzo: 'March',
  abril: 'April',
  mayo: 'May',
  junio: 'June',
  julio: 'July',
  agosto: 'August',
  septiembre: 'September',
  setiembre: 'September',
  octubre: 'October',
  noviembre: 'November',
  diciembre: 'December',
};

const SHORT_MONTH_MAP_ES_EN: Record<string, string> = {
  ene: 'Jan',
  feb: 'Feb',
  mar: 'Mar',
  abr: 'Apr',
  may: 'May',
  jun: 'Jun',
  jul: 'Jul',
  ago: 'Aug',
  sep: 'Sep',
  sept: 'Sep',
  oct: 'Oct',
  nov: 'Nov',
  dic: 'Dec',
};

const CATEGORY_MAP_ES_EN: Record<string, string> = {
  miniturismo: 'Mini-Trips',
  nacional: 'Domestic',
  nacionales: 'Domestic',
  internacional: 'International',
  internacionales: 'International',
};

// Exact Spanish string -> idiomatic English translation (matched trimmed, with case-insensitive fallback)
export const EXACT_ES_TO_EN: Record<string, string> = {
  // Navigation & Categories
  'Inicio': 'Home',
  'Viajes': 'Trips',
  'Flyers': 'Flyers',
  'Contacto': 'Contact',
  'Miniturismo': 'Mini-Trips',
  'Nacional': 'Domestic',
  'Internacional': 'International',
  'Todos': 'All',
  'Todos los viajes': 'All trips',
  'Todos los meses': 'All months',
  'Destacados': 'Featured',
  'Destacado': 'Featured',
  'Promociones': 'Promotions',
  'Promoción': 'Promotion',
  'Explorar': 'Explore',
  'Explorar:': 'Explore:',
  'Explorar por categoría': 'Explore by category',
  'EXPLORAR POR CATEGORÍA': 'EXPLORE BY CATEGORY',
  'Miniturismo y Escapadas': 'Mini-Trips & Getaways',
  'Viajes Nacionales': 'Domestic Trips',
  'Destinos Nacionales': 'Domestic Destinations',
  'Viajes Internacionales': 'International Trips',
  'Destinos Internacionales': 'International Destinations',
  'Catálogo completo': 'Full catalog',
  'Escapadas y traslados': 'Getaways & transfers',
  'Por toda Argentina': 'Across Argentina',
  'Destinos del mundo': 'Worldwide destinations',
  'Mis Datos': 'My Data',
  'Mis Viajes': 'My Trips',
  'Mis Beneficios': 'My Benefits',
  'Mi Cuenta': 'My Account',
  'Mi Perfil': 'My Profile',
  'Ajustes': 'Settings',
  'Configuración': 'Settings',
  'Cambiar de Panel': 'Switch Dashboard',
  'Panel de Administración': 'Admin Panel',
  'Panel de Empleado': 'Employee Panel',
  'Apariencia e idioma': 'Appearance & language',
  'Iniciar Sesión': 'Log In',
  'Cerrar Sesión': 'Log Out',
  'Registro': 'Register',
  'Registrarse': 'Sign Up',
  'Ingresar': 'Sign In',
  'Volver al inicio': 'Back to home',
  'Volver': 'Back',
  'Menú Principal': 'Main Menu',

  // Home page
  'Salidas grupales acompañadas · Turismo nacional, internacional y escapadas':
    'Escorted group departures · Domestic, international & weekend getaways',
  '¿A dónde querés viajar?': 'Where would you like to travel?',
  '· Ver salida': '· View departure',
  'Salidas grupales acompañadas': 'Escorted group departures',
  'Atención personalizada': 'Personalized assistance',
  'Atención personalizada en cada salida': 'Personalized care on every departure',
  'Reserva con seña o pagos en cuotas': 'Book with a deposit or installments',
  'Experiencias a tu medida': 'Tailored travel experiences',
  'Elegí cómo querés vivir tu próximo viaje': 'Choose how you want to experience your next trip',
  'Escapadas cortas, recitales, termas y salidas de fin de semana para desconectar cerca.':
    'Short getaways, concerts, hot springs, and weekend escapes nearby.',
  'Recorré los paisajes más increíbles de Argentina con transporte, hotel y coordinación permanente.':
    'Explore Argentina’s most breathtaking landscapes with transport, hotel, and full-time tour leaders.',
  'Playas, capitales históricas y circuitos internacionales organizados de principio a fin.':
    'Beaches, historic capitals, and international circuits organized from start to finish.',
  'Todavía no hay viajes asignados a esta categoría en destacados.':
    'There are no featured trips in this category yet.',
  'Podés ver todas las salidas activas o explorar el catálogo completo de viajes.':
    'You can view all active departures or browse the complete trip catalog.',
  'Ver todos los viajes destacados': 'View all featured trips',
  'Ver todos los viajes': 'View all trips',
  'Unidades confortables': 'Comfortable coaches',
  'Coordinación en viaje': 'On-trip coordination',
  'Facilidades de pago': 'Flexible payment plans',
  'Coordinación Permanente': 'Permanent Coordination',
  'La Mejor Onda': 'The Best Vibe',
  'Sobre Nosotros': 'About Us',
  'SOBRE NOSOTROS': 'ABOUT US',

  // Tour Card
  'Precio por persona': 'Price per person',
  'Reservar': 'Book Now',
  'No Disponible': 'Unavailable',
  'Traslado incluido': 'Transfer included',
  'Bus + Alojamiento': 'Bus + Lodging',
  'Coordinación': 'Tour Leader',
  'Salida grupal': 'Group departure',
  'Ida y vuelta': 'Round trip',

  // Tours page
  'CATÁLOGO DE SALIDAS GRUPALES': 'GROUP DEPARTURES CATALOG',
  'Todos Nuestros Viajes': 'All Our Trips',
  'Explorá el catálogo completo o elegí entre Miniturismo, Nacional e Internacional para encontrar tu próxima experiencia.':
    'Browse the full catalog or pick Mini-Trips, Domestic, or International to find your next adventure.',
  'Buscar por destino, punto de salida o palabra clave...':
    'Search by destination, departure point, or keyword...',
  'Limpiar búsqueda': 'Clear search',
  'Ordenar:': 'Sort by:',
  'Ordenar': 'Sort',
  'Próximas salidas': 'Upcoming departures',
  'Menor precio': 'Lowest price',
  'Mayor precio': 'Highest price',
  'Limpiar filtros': 'Clear filters',
  'No se encontraron viajes en esta sección': 'No trips found in this section',
  'Todavía no hay viajes asignados a esta categoría o con los filtros seleccionados. Podés explorar el catálogo completo en "Todos los viajes".':
    'There are no trips matching this category or selected filters yet. You can explore the full catalog under "All trips".',
  'Probá buscando otro destino o limpiá los filtros seleccionados para ver todas las salidas disponibles.':
    'Try searching another destination or clear your filters to view all available departures.',

  // Flyers page
  'GALERÍA VISUAL Y OFERTAS': 'VISUAL GALLERY & DEALS',
  'Flyers y Promociones': 'Flyers & Promotions',
  'Explorá las placas informativas de cada salida, conocé los detalles de un vistazo y reservá tu lugar directamente.':
    'Browse visual cards for each departure, see the key details at a glance, and book your spot directly.',
  'Promociones Especiales': 'Special Promotions',
  'Ver viaje y reservar': 'View trip & book',
  'Reservar este viaje': 'Book this trip',
  'Más Novedades': 'More Updates',
  'Vista Previa del Flyer': 'Flyer Preview',
  'No hay flyers en esta categoría': 'No flyers in this category',
  'Probá seleccionando otra categoría o explorá todos los flyers disponibles.':
    'Try selecting another category or browse all available flyers.',
  'No hay flyers o promociones cargados en este momento. ¡Volvé pronto!':
    'There are no flyers or promotions available right now. Check back soon!',
  'Ver todos los flyers': 'View all flyers',

  // Contact page
  'ATENCIÓN PERSONALIZADA AL VIAJERO': 'PERSONALIZED TRAVELER SUPPORT',
  'Estamos para acompañarte en cada viaje': 'We are here to guide you on every trip',
  '¿Tenés dudas sobre una fecha de salida, formas de pago o puntos de embarque? Escribinos directamente y nuestro equipo te asesora al instante.':
    'Have questions about departure dates, payment methods, or boarding points? Message us directly and our team will help you right away.',
  'Canales de Contacto Directo': 'Direct Contact Channels',
  'Tocá cualquier canal para comunicarte o escaneá el código QR.':
    'Tap any channel to reach us or scan the QR code.',
  'Escribir por WhatsApp': 'Message on WhatsApp',
  'Consultar por WhatsApp': 'Chat on WhatsApp',
  'WhatsApp Oficial': 'Official WhatsApp',
  'Horario de Atención': 'Business Hours',
  'Nuestra Oficina': 'Our Office',
  'Correo Electrónico': 'Email Address',
  '¿Cómo reservar tu lugar?': 'How to book your seat?',
  'Elegí tu próximo destino': 'Choose your next destination',
  'Explorá nuestras salidas de Miniturismo, Nacionales o Internacionales.':
    'Browse our Mini-Trips, Domestic, or International departures.',
  'Completá los pasajeros online': 'Enter passenger details online',
  'Ingresá los datos de los viajeros y seleccioná el punto de embarque más cómodo.':
    'Fill in traveler details and pick the most convenient boarding point.',
  'Confirmá por WhatsApp con tu seña': 'Confirm via WhatsApp with your deposit',
  'Coordinamos el pago y te enviamos tu pase de abordaje digital listo para viajar.':
    'We coordinate your payment and send your digital boarding pass ready for travel.',

  // Login & Registration & Auth Action
  'Email, DNI o Nombre de Usuario': 'Email, ID (DNI) or Username',
  'tu@email.com, DNI o nombre': 'you@email.com, ID or username',
  'Contraseña': 'Password',
  'Ocultar contraseña': 'Hide password',
  'Mostrar contraseña': 'Show password',
  'Nombre de Usuario': 'Username',
  'Elige un nombre de usuario': 'Choose a username',
  'Nombre': 'First Name',
  'Apellido': 'Last Name',
  'Nombre completo': 'Full Name',
  'Nombre y Apellido': 'Full Name',
  'Tu número de documento': 'Your ID number',
  'Documento / DNI': 'ID / Document',
  'Teléfono': 'Phone',
  'Correo electrónico': 'Email address',
  'Fecha de nacimiento': 'Date of birth',
  '¿Olvidaste tu contraseña?': 'Forgot your password?',
  'Recuperar contraseña': 'Reset password',
  'Enviar enlace de recuperación': 'Send recovery link',
  'Continuar con Google': 'Continue with Google',
  'o continuá con': 'or continue with',
  'Crear cuenta': 'Create account',
  'Crear Cuenta': 'Create Account',
  '¡Bienvenido/a!': 'Welcome!',
  'Bienvenido de vuelta': 'Welcome back',
  'Has iniciado sesión correctamente.': 'You have signed in successfully.',
  'Verifica tu correo': 'Verify your email',
  'Reenviar correo': 'Resend email',
  'Verificar correo electrónico': 'Verify email address',
  'Restablecer contraseña': 'Reset password',
  'Nueva contraseña': 'New password',
  'Confirmar nueva contraseña': 'Confirm new password',
  'Guardar nueva contraseña': 'Save new password',
  '¡Correo verificado con éxito!': 'Email verified successfully!',
  '¡Contraseña actualizada!': 'Password updated!',
  'Enlace inválido o expirado': 'Invalid or expired link',
  'Ir a iniciar sesión': 'Go to sign in',
  'Solicitar nuevo enlace': 'Request a new link',

  // Booking & Reservations
  'Reservar Viaje': 'Book Trip',
  'Detalles del Viaje': 'Trip Details',
  'Resumen de la Reserva': 'Booking Summary',
  'Datos de los Pasajeros': 'Passenger Details',
  'Pasajero': 'Passenger',
  'Pasajeros': 'Passengers',
  'Cantidad de pasajeros': 'Number of passengers',
  'Agregar pasajero': 'Add passenger',
  'Eliminar pasajero': 'Remove passenger',
  'Punto de embarque': 'Boarding point',
  'Punto de Embarque': 'Boarding Point',
  'Seleccioná un punto de embarque': 'Select a boarding point',
  'Preferencia de ubicación': 'Seat location preference',
  'Preferencia de Ubicación': 'Seat Location Preference',
  'Tipo de pensión': 'Meal plan',
  'Tipo de Pensión': 'Meal Plan',
  'Tipo de habitación': 'Room type',
  'Tipo de Habitación': 'Room Type',
  'Seguro de viaje': 'Travel insurance',
  'Precio total': 'Total price',
  'Total a pagar': 'Total due',
  'Saldo pendiente': 'Remaining balance',
  'Pagado': 'Paid',
  'Pendiente': 'Pending',
  'Confirmado': 'Confirmed',
  'Confirmada': 'Confirmed',
  'Cancelado': 'Cancelled',
  'Cancelada': 'Cancelled',
  'Confirmar Reserva': 'Confirm Booking',
  'Continuar': 'Continue',
  'Finalizar Reserva': 'Complete Booking',
  'Fecha de salida': 'Departure date',
  'Fecha de regreso': 'Return date',
  'Duración': 'Duration',
  'Incluye': 'Includes',
  'No incluye': 'Not included',
  'Itinerario': 'Itinerary',
  'Descripción': 'Description',
  'Observaciones': 'Notes',
  'Notas': 'Notes',
  'Asiento': 'Seat',
  'Asientos': 'Seats',
  'Piso': 'Deck',
  'Planta Alta': 'Upper Deck',
  'Planta Baja': 'Lower Deck',
  'Ventanilla': 'Window',
  'Pasillo': 'Aisle',
  'Adelante': 'Front',
  'Medio': 'Middle',
  'Atrás': 'Back',
  'Sin preferencia': 'No preference',
  'Sin asignar': 'Unassigned',

  // Legal Pages (Terms, Privacy, Cookies)
  'Términos de Servicio': 'Terms of Service',
  'Términos y Condiciones': 'Terms & Conditions',
  'Política de Privacidad': 'Privacy Policy',
  'Política de Cookies': 'Cookie Policy',
  'Configurar Cookies': 'Cookie Settings',
  'Privacidad': 'Privacy',
  'Términos': 'Terms',
  'Aceptar todas': 'Accept all',
  'Rechazar opcionales': 'Reject optional',
  'Personalizar': 'Customize',
  'Solo esenciales': 'Essential only',
  'Guardar mi selección': 'Save selection',
  'Siempre activas': 'Always active',
  'Tabla de contenidos': 'Table of contents',
  'Índice de contenidos': 'Contents',
  'Documento Legal Oficial': 'Official Legal Document',
  'Leer Política de Privacidad': 'Read Privacy Policy',
  'Leer Términos de Servicio': 'Read Terms of Service',
  'Leer Política de Cookies': 'Read Cookie Policy',
  'Abrir panel de preferencias': 'Open preferences panel',
  'Cambiar preferencias de cookies': 'Change cookie preferences',
  'Estado actual de tus cookies': 'Current cookie status',
  'Todas las cookies aceptadas': 'All cookies accepted',
  'Solo cookies esenciales': 'Essential cookies only',
  'Configuración personalizada': 'Custom configuration',
  'Sin configurar aún': 'Not configured yet',

  // Profile & My Trips
  'Mi Perfil de Viajero': 'My Traveler Profile',
  'Guardar cambios': 'Save changes',
  'Guardar Cambios': 'Save Changes',
  'Cambios guardados': 'Changes saved',
  'Próximos Viajes': 'Upcoming Trips',
  'Historial de Viajes': 'Trip History',
  'Ver Pase de Abordaje': 'View Boarding Pass',
  'Descargar Recibo': 'Download Receipt',
  'No tenés reservas todavía': 'You have no bookings yet',
  'Explorar viajes disponibles': 'Browse available trips',

  // Admin & Employee Dashboards
  'Dashboard': 'Dashboard',
  'Panel de Control': 'Control Panel',
  'Reservas': 'Reservations',
  'Gestionar Reserva': 'Manage Reservation',
  'Gestionar Reservas': 'Manage Reservations',
  'Nueva Reserva': 'New Reservation',
  'Nuevo Viaje': 'New Trip',
  'Nuevo Pasajero': 'New Passenger',
  'Empleados': 'Employees',
  'Vendedores': 'Sellers',
  'Tickets': 'Tickets',
  'Recibos': 'Receipts',
  'Reportes': 'Reports',
  'Calendario': 'Calendar',
  'Ver Sitio Web': 'View Website',
  'Salir del Panel': 'Exit Panel',
  'Buscar...': 'Search...',
  'Acciones': 'Actions',
  'Estado': 'Status',
  'Fecha': 'Date',
  'Destino': 'Destination',
  'Origen': 'Origin',
  'Precio': 'Price',
  'Editar': 'Edit',
  'Eliminar': 'Delete',
  'Guardar': 'Save',
  'Cancelar': 'Cancel',
  'Cerrar': 'Close',
  'Aceptar': 'Accept',
  'Confirmar': 'Confirm',
  'Imprimir': 'Print',
  'Exportar': 'Export',
  'Descargar': 'Download',
  'Filtrar': 'Filter',
  'Actualizar': 'Refresh',
  'Cargando...': 'Loading...',
  'Cargando': 'Loading',
  'Sin resultados': 'No results',
  'No hay datos disponibles': 'No data available',
  'Asignación de embarque': 'Boarding assignment',
  'Asignar embarque': 'Assign boarding',
  'Ocultar botones': 'Hide buttons',
  'Mostrar botones': 'Show buttons',
  'Instalar App': 'Install App',
  'Asistente Virtual': 'Virtual Assistant',
  'Chat con asistente': 'Chat with assistant',
  'Claro': 'Light',
  'Oscuro': 'Dark',
  'Más opciones de tema': 'More theme options',
  'Estudio de Temas': 'Theme Studio',
  'Temas Claros': 'Light Themes',
  'Temas Oscuros': 'Dark Themes',

  // AI Chatbot & Floating Controls
  'Asistente IA · ¿Te ayudo a viajar?': 'AI Assistant · Need help traveling?',
  'Abrir asistente virtual de viajes': 'Open virtual travel assistant',
  'En línea': 'Online',

  // Live About Us Rich-Text Blocks & JSX Fragments
  'Mucho más que un viaje, una comunidad en movimiento': 'Much more than a trip, a community in motion',
  ', entendemos que el destino es solo la mitad de la aventura. La otra mitad es con quién la compartís. Nos especializamos en crear experiencias grupales donde la seguridad, el ahorro y la buena energía se encuentran.':
    ', we understand that the destination is only half the adventure. The other half is who you share it with. We specialize in crafting group experiences where safety, value, and great energy come together.',
  'Ya sea que busques una escapada de un día para renovar energías o un viaje de una semana para descubrir paisajes imponentes, aquí siempre tendrás un lugar. No importa si venís solo, con amigos o en familia: te sumás a un grupo y volvés con una comunidad.':
    'Whether you are looking for a one-day getaway to recharge or a week-long journey to discover breathtaking landscapes, you will always have a place here. Whether you travel solo, with friends, or with family, you join a group and return with a community.',
  '¿Por qué elegirnos?': 'Why travel with us?',
  'La Mejor Onda:': 'The Best Vibe:',
  'Grupos seleccionados para que el ambiente siempre sea de alegría y respeto.':
    'Curated groups so the atmosphere is always joyful and respectful.',
  'Coordinación Permanente:': 'Permanent Coordination:',
  'Te acompañamos desde el primer minuto hasta el regreso a casa para que no tengas que preocuparte por nada.':
    'We accompany you from the very first minute until you return home so you never have to worry about a thing.',
  'Accesibilidad Real:': 'Real Affordability:',
  'Viajes diseñados para que conocer el mundo sea posible para todos.':
    'Trips thoughtfully designed so exploring the world is within everyone’s reach.',
  'Ver catálogo completo (': 'View full catalog (',
  'Ver todas las salidas disponibles (': 'View all available departures (',
  'Ver viajes de': 'View trips for',

  // Months (standalone)
  'Enero': 'January',
  'Febrero': 'February',
  'Marzo': 'March',
  'Abril': 'April',
  'Mayo': 'May',
  'Junio': 'June',
  'Julio': 'July',
  'Agosto': 'August',
  'Septiembre': 'September',
  'Octubre': 'October',
  'Noviembre': 'November',
  'Diciembre': 'December',
};

// Build normalized lowercase lookup map once
const LOWERCASE_LOOKUP = new Map<string, string>();
for (const [es, en] of Object.entries(EXACT_ES_TO_EN)) {
  LOWERCASE_LOOKUP.set(es.toLowerCase(), en);
}

function preserveCase(source: string, translated: string): string {
  if (source === source.toUpperCase() && /[A-ZÁÉÍÓÚÑ]/.test(source)) {
    return translated.toUpperCase();
  }
  return translated;
}

function isProtectedNonTranslatable(trimmed: string): boolean {
  if (!trimmed || trimmed.length <= 1) return true;
  // 2-letter uppercase language/country codes (ES, EN, AR, etc.)
  if (/^[A-Z]{2}$/.test(trimmed)) return true;
  // Pure numbers, currency, punctuation, dates like 12/04/2026
  if (/^[\d\s.,$€£%+\-/:()·•#]+$/.test(trimmed)) return true;
  // Emails or URLs
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed) || /^https?:\/\//i.test(trimmed)) return true;
  // Brand name standalone
  if (/^YO TE LLEVO$/i.test(trimmed)) return true;
  return false;
}

/**
 * Deterministically translates Spanish UI copy into idiomatic English,
 * preserving surrounding whitespace and dynamic numbers/names.
 */
export function translateSpanishToEnglish(raw: string): string {
  if (!raw) return raw;

  const leadingMatch = raw.match(/^\s*/);
  const trailingMatch = raw.match(/\s*$/);
  const leading = leadingMatch ? leadingMatch[0] : '';
  const trailing = trailingMatch ? trailingMatch[0] : '';
  const trimmed = raw.trim();

  if (isProtectedNonTranslatable(trimmed)) {
    return raw;
  }

  // 1. Exact match
  const exact = EXACT_ES_TO_EN[trimmed];
  if (exact) {
    return `${leading}${exact}${trailing}`;
  }

  // 2. Case-insensitive match
  const lowerHit = LOWERCASE_LOOKUP.get(trimmed.toLowerCase());
  if (lowerHit) {
    return `${leading}${preserveCase(trimmed, lowerHit)}${trailing}`;
  }

  // 3. Dynamic phrase patterns
  let out = trimmed;

  // Copyright line: © 2026 YO TE LLEVO. Todos los derechos reservados.
  if (/^©\s*(\d{4})\s+YO TE LLEVO\.\s*Todos los derechos reservados\.?$/i.test(out)) {
    out = out.replace(/Todos los derechos reservados\.?/i, 'All rights reserved.');
    return `${leading}${out}${trailing}`;
  }

  // Ver catálogo completo (12)
  const catalogMatch = out.match(/^Ver catálogo completo\s*\((\d+)\)$/i);
  if (catalogMatch) {
    return `${leading}View full catalog (${catalogMatch[1]})${trailing}`;
  }

  // Ver todas las salidas disponibles (12)
  const allDepMatch = out.match(/^Ver todas las salidas disponibles\s*\((\d+)\)$/i);
  if (allDepMatch) {
    return `${leading}View all available departures (${allDepMatch[1]})${trailing}`;
  }

  // Ver viajes de Miniturismo / Nacional / Internacional
  const catLinkMatch = out.match(/^Ver viajes de\s+(Miniturismo|Nacional|Internacional|Mini-Trips|Domestic|International)$/i);
  if (catLinkMatch) {
    const mapped = CATEGORY_MAP_ES_EN[catLinkMatch[1].toLowerCase()] || catLinkMatch[1];
    return `${leading}View ${mapped} trips${trailing}`;
  }

  // 5 salidas / 1 salida
  const countDepMatch = out.match(/^(\d+)\s+salidas?$/i);
  if (countDepMatch) {
    const n = Number(countDepMatch[1]);
    return `${leading}${n} ${n === 1 ? 'departure' : 'departures'}${trailing}`;
  }

  // 5 días / 3 noches | 1 Día / 1 Noche | 3 Días | 1 Día completo
  const durBothMatch = out.match(/^(\d+)\s+D[íi]as?\s*\/\s*(\d+)\s+Noches?$/i);
  if (durBothMatch) {
    const d = Number(durBothMatch[1]);
    const n = Number(durBothMatch[2]);
    return `${leading}${d} ${d === 1 ? 'Day' : 'Days'} / ${n} ${n === 1 ? 'Night' : 'Nights'}${trailing}`;
  }
  const durFullDayMatch = out.match(/^(\d+)\s+D[íi]a completo$/i);
  if (durFullDayMatch) {
    return `${leading}${durFullDayMatch[1]} Full Day${trailing}`;
  }
  const durDaysOnlyMatch = out.match(/^(\d+)\s+D[íi]as?$/i);
  if (durDaysOnlyMatch) {
    const d = Number(durDaysOnlyMatch[1]);
    return `${leading}${d} ${d === 1 ? 'Day' : 'Days'}${trailing}`;
  }

  // Salida: <origin>
  const originMatch = out.match(/^Salida:\s*(.+)$/i);
  if (originMatch) {
    return `${leading}Departure: ${originMatch[1]}${trailing}`;
  }

  // Salida 12 abr / Salida 12 de abril
  const depDateShort = out.match(/^Salida\s+(\d{1,2})\s+([a-záéíóú]+)\.?$/i);
  if (depDateShort) {
    const day = depDateShort[1];
    const mKey = depDateShort[2].toLowerCase();
    const enMonth = SHORT_MONTH_MAP_ES_EN[mKey] || MONTH_MAP_ES_EN[mKey];
    if (enMonth) {
      return `${leading}Departs ${enMonth} ${day}${trailing}`;
    }
  }

  // Full Spanish date: 15 de marzo de 2026
  const fullDateMatch = out.match(/^(\d{1,2})\s+de\s+([a-záéíóú]+)\s+de\s+(\d{4})$/i);
  if (fullDateMatch) {
    const enMonth = MONTH_MAP_ES_EN[fullDateMatch[2].toLowerCase()];
    if (enMonth) {
      return `${leading}${enMonth} ${fullDateMatch[1]}, ${fullDateMatch[3]}${trailing}`;
    }
  }

  // Partial Spanish date: 15 de marzo
  const dayMonthMatch = out.match(/^(\d{1,2})\s+de\s+([a-záéíóú]+)$/i);
  if (dayMonthMatch) {
    const enMonth = MONTH_MAP_ES_EN[dayMonthMatch[2].toLowerCase()];
    if (enMonth) {
      return `${leading}${enMonth} ${dayMonthMatch[1]}${trailing}`;
    }
  }

  // · Miniturismo / · Nacional / · Internacional
  const dotCatMatch = out.match(/^·\s*(Miniturismo|Nacional|Internacional)$/i);
  if (dotCatMatch) {
    const mapped = CATEGORY_MAP_ES_EN[dotCatMatch[1].toLowerCase()] || dotCatMatch[1];
    return `${leading}· ${mapped}${trailing}`;
  }

  // Paso 2 de 3
  const stepMatch = out.match(/^Paso\s+(\d+)\s+de\s+(\d+)$/i);
  if (stepMatch) {
    return `${leading}Step ${stepMatch[1]} of ${stepMatch[2]}${trailing}`;
  }

  // Pasajero 1 / Pasajero #2
  const paxNumMatch = out.match(/^Pasajero\s*#?(\d+)$/i);
  if (paxNumMatch) {
    return `${leading}Passenger #${paxNumMatch[1]}${trailing}`;
  }

  // Ver código QR de <label>
  const qrMatch = out.match(/^Ver código QR de\s+(.+)$/i);
  if (qrMatch) {
    const inner = translateSpanishToEnglish(qrMatch[1]);
    return `${leading}View QR code for ${inner}${trailing}`;
  }

  // Imagen de <dest>
  const imgMatch = out.match(/^Imagen de\s+(.+)$/i);
  if (imgMatch) {
    return `${leading}Photo of ${imgMatch[1]}${trailing}`;
  }

  // Mostrando / de / salidas disponibles (split text nodes inside JSX)
  if (/^Mostrando$/i.test(out)) return `${leading}Showing${trailing}`;
  if (/^salidas disponibles$/i.test(out)) return `${leading}available departures${trailing}`;
  if (/^de$/i.test(out) && raw.startsWith(' ') && raw.endsWith(' ')) {
    return `${leading}of${trailing}`;
  }

  // Última actualización: <date>
  const updatedMatch = out.match(/^Última actualización:\s*(.+)$/i);
  if (updatedMatch) {
    const translatedDate = translateSpanishToEnglish(updatedMatch[1]);
    return `${leading}Last updated: ${translatedDate}${trailing}`;
  }

  // Sugerencias: a, b
  const suggMatch = out.match(/^Sugerencias:\s*(.+)$/i);
  if (suggMatch) {
    return `${leading}Suggestions: ${suggMatch[1]}${trailing}`;
  }

  // Legal/prose partial replacements for long Spanish paragraphs containing well-known Spanish keywords
  if (out.length > 35 && /[áéíóúñ¿¡]/i.test(out)) {
    const legalReplacements: Array<[RegExp, string]> = [
      [/^En YO TE LLEVO\b/i, 'At YO TE LLEVO'],
      [/\bPolítica de Privacidad\b/g, 'Privacy Policy'],
      [/\bPolítica de Cookies\b/g, 'Cookie Policy'],
      [/\bTérminos de Servicio\b/g, 'Terms of Service'],
      [/\bTérminos y Condiciones\b/g, 'Terms & Conditions'],
      [/\bLey N° 25\.326\b/g, 'Argentine Law No. 25,326'],
    ];
    let partiallyTranslated = out;
    for (const [pattern, replacement] of legalReplacements) {
      partiallyTranslated = partiallyTranslated.replace(pattern, replacement);
    }
    if (partiallyTranslated !== out) {
      return `${leading}${partiallyTranslated}${trailing}`;
    }
  }

  return raw;
}
