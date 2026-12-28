import type { GeneralSettings } from './types';
import type { ValiMood } from './client-experience-utils';
import type { ValiLinkItem, ValiQuickOption } from './vali-bot-utils';
import {
  VALI_EXTRA_BAD_JOKES,
  VALI_EXTRA_GOOD_JOKES,
  resolveValiExpandedBrainReply,
} from './vali-brain-expanded';

export interface ValiBrainMatch {
  message: string;
  mood: ValiMood;
  links?: ValiLinkItem[];
  quickOptions?: ValiQuickOption[];
  showContactCard?: boolean;
}

/**
 * Normalizes Argentine Spanish queries, fixing common spelling mistakes,
 * SMS abbreviations, and regional slang so Vali understands users even when
 * they type fast, informally, or with typos.
 */
export function normalizeArgentineTravelQuery(raw: string): string {
  let s = (raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

  // Collapse exaggerated punctuation and whitespace
  s = s
    .replace(/[!?.,;:¡¿"'()[\]{}]+/g, ' ')
    .replace(/(.)\1{2,}/g, '$1$1')
    .replace(/\s+/g, ' ')
    .trim();

  // Common destination typos
  const replacements: Array<[RegExp, string]> = [
    [/\b(variloche|bariloch|barilochhe|brc)\b/g, 'bariloche'],
    [/\b(mendosa|mendoz|mdz)\b/g, 'mendoza'],
    [/\b(iguasu|iguazu|catarata|catarats|igauzu)\b/g, 'cataratas iguazu'],
    [/\b(vrasil|bracil|brazl|brasi)\b/g, 'brasil'],
    [/\b(canboriu|camborio|camboriuh)\b/g, 'camboriu'],
    [/\b(florianopoli|florianopolis|flori|floripa)\b/g, 'florianopolis'],
    [/\b(carlos pas|carlo paz|carlospaz|vcp)\b/g, 'carlos paz'],
    [/\b(merlo san lui|san lui)\b/g, 'merlo san luis'],
    [/\b(federasion|federaion)\b/g, 'federacion'],
    [/\b(usuahia|ushuaia|ushuaya|usuaia)\b/g, 'ushuaia'],
    [/\b(mardel|mdq|mar del)\b/g, 'mar del plata'],
    [/\b(cordo|cordov|cordovaa)\b/g, 'cordoba'],
    [/\b(tucum|tucman)\b/g, 'tucuman'],
    [/\b(calafat|el calafat)\b/g, 'calafate'],
    [/\b(bueso|buzio|buxios)\b/g, 'buzios'],

    // Common slang, typos & abbreviations
    [/\bq\b|\bke\b/g, 'que'],
    [/\bx\b/g, 'por'],
    [/\bpa\b/g, 'para'],
    [/\bkiero\b|\bquier\b|\bqiero\b/g, 'quiero'],
    [/\bbiaje\b/g, 'viaje'],
    [/\bbiajes\b/g, 'viajes'],
    [/\bbiajar\b/g, 'viajar'],
    [/\bregitro\b/g, 'registro'],
    [/\bregitrar\b/g, 'registrar'],
    [/\bregitrarme\b/g, 'registrarme'],
    [/\breserba\b/g, 'reserva'],
    [/\breserbar\b/g, 'reservar'],
    [/\bcontrasenia\b|\bcontrasea\b|\bcontra\b/g, 'contrasena'],
    [/\bmp\b/g, 'mercado pago'],
    [/\bwsp\b|\bwasap\b|\bwhasap\b|\bwhatsap\b|\bwpp\b/g, 'whatsapp'],
    [/\big\b|\binsta\b/g, 'instagram'],
    [/\bfb\b|\bface\b/g, 'facebook'],
    [/\bcelu\b/g, 'celular'],
    [/\blucas\b/g, 'mil'],
    [/\bguita\b|\bmangos\b/g, 'precio'],
    [/\bcole\b|\bbondi\b/g, 'micro'],
    [/\bpasage\b/g, 'pasaje'],
    [/\bvaliga\b|\bbalija\b/g, 'valija'],
    [/\becquipaje\b|\bequipaje\b/g, 'equipaje'],
    [/\bdicpo\b|\bdispo\b/g, 'disponible'],
    [/\bprox\b/g, 'proximo'],
    [/\binfo\b/g, 'informacion'],
    [/\bdonde ai\b|\bai\b/g, 'hay'],
    [/\bace\b/g, 'hace'],
    [/\b2f\b|\b2fa\b/g, '2fa'],
    [/\bwenas\b|\bholis\b|\bola\b/g, 'hola'],
    [/\bgrs\b|\bgrx\b|\bgrax\b/g, 'gracias'],
  ];

  for (const [rx, target] of replacements) {
    s = s.replace(rx, target);
  }

  return s.replace(/\s+/g, ' ').trim();
}

/**
 * 24 witty travel & Argentine jokes ("chistes buenos").
 */
export const VALI_GOOD_JOKES: string[] = [
  '—Mozo, ¿este micro va para Bariloche? —No señor, este va para Salta. —¡Qué suerte que le pregunté, casi me ahorro 2.000 km de empanadas! 🥟',
  'En el aeropuerto: —Señor, su valija pesa demasiado. —¿Y qué quiere que haga? ¡Le puse "viaje liviano" en la etiqueta! 🧳',
  'Mi amigo reservó "vista al mar" en un hotel económico… cuando abrió la ventana había un póster gigante de la costa pegado en la pared de enfrente. 🌊',
  '—¿Qué tal tus vacaciones? —Espectaculares, desconecté tanto del trabajo que volví sin acordarme mi contraseña. 😅',
  'Hay dos tipos de viajeros: el que llega 2 horas antes al embarque con la valija pesada al gramo, y el que todavía busca el DNI mientras el micro prende el motor. 🚌',
  '—¿Cuántas valijas llevás para 3 días? —Solo lo esencial: 14 remeras por si hace calor, 3 camperas por si nieva y 4 pares de zapatillas por si me invitan a una gala en medio de las sierras. 😂',
  'El coordinador dice: "Salimos a las 7:00 en punto". Traducción argentina: a las 7:00 recién estamos calentando el agua para el mate. 🧉',
  '—¿Trajiste protector solar? —No, traje fe. *(Spoiler: volvió color langostino).* 🦞',
  'Fui a descansar a las termas y volví tan relajado que casi me olvido de bajar del micro. 😌',
  'En todo viaje grupal siempre aparece uno que dice "yo conozco un atajo"… y termina descubriendo una provincia nueva. 🗺️',
  '—¿Cuánto falta para llegar? —Cinco minutos. *(Dicho 4 veces seguidas en la última hora).* ⏱️',
  'Mi presupuesto para viajar: ganas de Europa, bolsillo de plaza de la esquina… ¡pero con YO TE LLEVO en cuotas se viaja igual! ✨',
  '—¿Dormiste bien en el micro? —¡Sí! Me dormí en Buenos Aires y me desperté con un pie en el pasillo y la cabeza saludando a un gaucho en Córdoba. 💤',
  'No es que yo sea fan del desayuno de hotel… pero si dice "incluido", yo amortizo hasta el café con leche del mediodía. ☕',
  '—Amor, ¿seguro que cerramos el gas antes de salir? *(La pregunta que aparece exactamente a 300 km de casa).* 🔥',
  'Planificar un viaje en el grupo de WhatsApp: 142 mensajes, 8 encuestas, 3 audios de 4 minutos… y al final deciden todo dos personas. 📱',
  'Viajar en pareja es hermoso: uno saca 500 fotos del paisaje y el otro solo pregunta "¿a qué hora comemos?". 📸',
  'La verdadera prueba de amistad no es prestar plata… es compartir el último cargador portátil a las 2 de la mañana arriba del micro. 🔋',
  '—¿Y qué te compraste de recuerdo en las vacaciones? —Un imán para la heladera, 14 chocolates que no llegaron a casa y 3 kilos extra de felicidad. 🍫',
  'El turista que dice "yo en 15 minutos estoy listo" es el mismo que después busca las medias abajo de la cama de hotel. 🧦',
  '—Che, ¿este alfajor es para llevar de regalo? —Era… pero en el camino le hice un control de calidad muy estricto. 🎁',
  'Mi valija cuando salgo de casa: cierra sobrada. Mi valija cuando vuelvo: hace falta un exorcista y tres personas sentadas arriba. 🧳',
  'Nada genera tanta adrenalina como escuchar "se liberaron los últimos dos lugares" justo cuando juraste que este año ahorrabas. 😂',
  '—¿Sacaste foto de las cataratas? —Sí, saqué 80… pero en 79 tengo el dedo adelante y en la otra cerré los ojos. 📷',
  ...VALI_EXTRA_GOOD_JOKES,
];

/**
 * 50 classic delightfully terrible dad jokes ("chistes malos").
 */
export const VALI_BAD_JOKES: string[] = [
  '¿Qué hace una valija en el gimnasio? ¡Saca músculo… de tanto que la cargaron! 💪',
  '¿Cuál es el colmo de un colectivero? Que le digan "tomate el palo"… ¡y se tome el suyo! 🚌',
  '¿Qué le dijo una montaña a otra? ¡Nos vemos en la cumbre! 🏔️',
  '¿Por qué el mar nunca se seca? Porque no tiene toalla. 🏖️',
  '¿Qué hace un pez de vacaciones? ¡Nada! 🐟',
  '¿Cuál es el café más peligroso del mundo? El ex-preso. ☕',
  '¿Qué le dice un techo a otro techo? Techo de menos. 😅',
  '¿Cómo se despiden los químicos antes de viajar? Ácido un placer. 🧪',
  '¿Por qué las focas del sur miran siempre para arriba? ¡Porque ahí están los focos! 🦭',
  '¿Qué le dijo el semáforo al micro? No me mires que me estoy cambiando. 🚦',
  '¿Cuál es la fruta más divertida en un viaje? La naranja-ja-ja. 🍊',
  '¿Qué hace una abeja en el gimnasio? ¡Zum-ba! 🐝',
  '¿Por qué el libro de geografía estaba triste? Porque tenía muchos problemas… no, ese era el de matemáticas. ¡El de geografía estaba perdido! 🗺️',
  '¿Qué le dice una impresora a otra? ¿Esa hoja es tuya o es impresión mía? 🖨️',
  '¿Cómo se llama el campeón de buceo japonés? Tokofondo. ¿Y el subcampeón? Kasitoko. 🤿',
  '—Doctor, me siento mal. —Siéntese bien, entonces. 🪑',
  '¿Qué le dice un gusano a otro gusano? Me voy a dar una vuelta a la manzana. 🍎',
  '¿Por qué los pájaros no usan WhatsApp? Porque ya tienen Twitter… digo, X. 🐦',
  '¿Qué hace un perro con un taladro? ¡Taladrando! 🐶',
  '¿Cuál es el colmo de Aladdín? Tener mal genio. 🪔',
  '¿Qué le dijo el 0 al 8? ¡Lindo cinturón! 🎱',
  '¿Cómo se dice "pañuelo" en japonés? Saka-moko. *(Perdón, me lo pediste vos).* 😅',
  '¿Qué hace una vaca en un terremoto? ¡Leche agitada! 🐄',
  '¿Por qué los esqueletos no se animan a hacer tirolesa? Porque no tienen agallas. 💀',
  '¿Qué le dice una pared a otra pared? ¡Nos encontramos en la esquina! 🧱',
  '¿Cuál es el último animal que subió al arca de Noé? El del-fín. 🐬',
  ...VALI_EXTRA_BAD_JOKES,
];

export function pickValiJoke(
  seed: number,
  style: 'any' | 'good' | 'bad' = 'any'
): { joke: string; label: string } {
  const safeSeed = Math.abs(Math.floor(seed));
  if (style === 'bad') {
    return {
      joke: VALI_BAD_JOKES[safeSeed % VALI_BAD_JOKES.length],
      label: 'Chiste bien malo 😂',
    };
  }
  if (style === 'good') {
    return {
      joke: VALI_GOOD_JOKES[safeSeed % VALI_GOOD_JOKES.length],
      label: 'Chiste viajero 😄',
    };
  }
  const combined =
    safeSeed % 2 === 0
      ? VALI_GOOD_JOKES[Math.floor(safeSeed / 2) % VALI_GOOD_JOKES.length]
      : VALI_BAD_JOKES[Math.floor(safeSeed / 2) % VALI_BAD_JOKES.length];
  return {
    joke: combined,
    label: safeSeed % 2 === 0 ? 'Chiste viajero 😄' : 'Chiste malo de regalo 😂',
  };
}

function getArgentinaNowLabel(): string {
  try {
    const now = new Date();
    const dateStr = now.toLocaleDateString('es-AR', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      timeZone: 'America/Argentina/Buenos_Aires',
    });
    const timeStr = now.toLocaleTimeString('es-AR', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      timeZone: 'America/Argentina/Buenos_Aires',
    });
    return `En Argentina hoy es **${dateStr}** y son las **${timeStr} hs**.`;
  } catch {
    return 'Estoy sincronizada con la hora de Argentina, pero en este momento no pude leer el reloj.';
  }
}

function getDefaultQuickFollowups(): ValiQuickOption[] {
  return [
    { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
    { id: 'mb_quiz', label: 'Quiz Viajero', query: 'quiz viajero' },
    { id: 'mb_joke', label: 'Contame un chiste', query: 'contame un chiste' },
  ];
}

function isGibberishQuery(raw: string): boolean {
  const clean = (raw || '').trim();
  if (!clean) return false;
  if (/^[?.!…\-,_*#@\s]+$/.test(clean)) return true;
  if (clean.length >= 6 && !/\s/.test(clean) && !/[aeiouáéíóú]/i.test(clean)) return true;
  if (/^(asdf|qwer|zxcv|jkl|hjkl|aaaa+|xxxx+|zzzz+)/i.test(clean)) return true;
  return false;
}

/**
 * Giant deterministic knowledge & personality brain for Vali.
 * Answers 45+ real travel, account, bus, hotel, docs, safety, payment,
 * ecosystem, impossible-destination, and fun/Argentine banter intents.
 */
export function resolveValiMegaBrainReply(input: {
  query: string;
  normalizedQuery: string;
  settings?: GeneralSettings | null;
  userName?: string;
  seed?: number;
  upcomingTripDate?: string;
  upcomingTripDestination?: string;
}): ValiBrainMatch | null {
  const {
    query,
    normalizedQuery: q,
    settings,
    userName,
    seed = 1,
    upcomingTripDate,
    upcomingTripDestination,
  } = input;
  const firstName = userName ? userName.split(' ')[0] : '';
  const hey = firstName ? `, **${firstName}**` : '';

  // 0. Check expanded 82+ category brain (mini-guides, seasons, logistics, zodiac, riddles, trivia, objections)
  const expanded = resolveValiExpandedBrainReply({
    query,
    normalizedQuery: q,
    seed,
    userName,
    upcomingTripDate,
    upcomingTripDestination,
  });
  if (expanded) {
    return expanded;
  }

  // 1. Account registration & signup
  if (/(registr|hacerme una cuenta|crear cuenta|nueva cuenta|me pide dni|entro con google|entrar con gmail|mail ya existe|usuario ocupado|nombre de usuario|sin mail|gratis registr|para que sirve.*cuenta)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `¡Registrarte en **YO TE LLEVO** es 100% gratis y te lleva menos de 1 minuto! ✨\n\n` +
        `• Podés crear tu cuenta con **email y contraseña** o entrar en 1 toque con **Google (Gmail)**.\n` +
        `• Si te dice que el mail o usuario ya está en uso, probá **Iniciar sesión** o **¿Olvidaste tu contraseña?**.\n` +
        `• Con tu cuenta podés ver tus reservas, cuotas, **Pase QR**, sumar puntos para sorteos y guardar tu grupo familiar.`,
      links: [
        { text: 'Crear cuenta / Ingresar', url: '/login', icon: 'map' },
      ],
      quickOptions: [
        { id: 'mb_verif', label: 'No me llega el mail', query: 'no me llega el correo de verificacion' },
        { id: 'mb_pass', label: 'Olvidé mi contraseña', query: 'me olvide la contraseña' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 2. Email verification issues
  if (/(no me lleg.*(mail|correo)|correo de confirmacion|link de verificacion|verificar.*(mail|correo)|llego a spam|se vencio el link|reenv.*(mail|correo)|equivoque de mail)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `Si no te llegó el mail de verificación, probá esto:\n\n` +
        `• **1.** Revisá las carpetas **Spam**, **Correo no deseado** o **Promociones** (a veces Gmail lo mete ahí).\n` +
        `• **2.** Entrá a **/verify-email** con tu cuenta iniciada y tocá **Reenviar correo de verificación**.\n` +
        `• **3.** Si te equivocaste al escribir tu mail, avisale a un asesor para corregirlo en tu ficha.`,
      links: [
        { text: 'Ir a Verificar Correo', url: '/verify-email', icon: 'map' },
        { text: 'Iniciar Sesión', url: '/login', icon: 'map' },
      ],
      quickOptions: [
        { id: 'mb_advisor', label: 'Hablar con un asesor', query: 'quiero hablar con un asesor' },
        { id: 'mb_login', label: 'No puedo entrar', query: 'no puedo entrar a mi cuenta' },
      ],
    };
  }

  // 3. Password reset & login problems
  if (/(olvid.*(clave|contrasena|pass)|no me acuerdo.*(clave|contrasena)|cambiar.*(clave|contrasena)|contrasena incorrecta|no puedo entrar|no me entra|cuenta bloqueada|cerro la sesion)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `¡Tranqui, nos pasa a todos! Para recuperar tu acceso:\n\n` +
        `• Entrá a **Iniciar Sesión** y tocá **¿Olvidaste tu contraseña?**.\n` +
        `• Escribí tu correo y te llega un botón directo para crear una clave nueva.\n` +
        `• Si tu cuenta usa **Google**, tocá directamente **Continuar con Google**.\n` +
        `• Si te bloqueó por varios intentos, esperá unos minutos o pedile ayuda a un asesor.`,
      links: [{ text: 'Ir a Iniciar Sesión', url: '/login', icon: 'map' }],
      quickOptions: [
        { id: 'mb_2fa', label: 'Ayuda con 2FA', query: 'que es el 2fa' },
        { id: 'mb_advisor', label: 'Hablar con un asesor', query: 'quiero hablar con un asesor' },
      ],
    };
  }

  // 4. 2FA, security & card safety
  if (/(2fa|doble factor|dos pasos|codigo de 6|autenticador|passkey|huella|face id|codigos de recuperacion|es seguro.*(datos|pagar)|robar la tarjeta)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `La seguridad de tu cuenta es prioridad en **YO TE LLEVO**:\n\n` +
        `• **2FA (verificación en dos pasos):** protege tu cuenta con App Autenticadora, Llave de acceso (huella / Face ID), código por correo o WhatsApp, y códigos de recuperación de un solo uso.\n` +
        `• **¿Es seguro pagar?** Sí, los pagos con **Mercado Pago** se procesan en la plataforma oficial de Mercado Pago; nosotros nunca guardamos los datos de tu tarjeta.\n` +
        `• Si perdiste tu autenticador, usá un **código de recuperación** o escribinos con tu DNI para verificar tu identidad.`,
      links: [
        { text: 'Configuración de mi cuenta', url: '/profile', icon: 'map' },
      ],
      quickOptions: [
        { id: 'mb_advisor', label: 'Hablar con un asesor', query: 'quiero hablar con un asesor' },
        { id: 'mb_trust', label: '¿Son agencia oficial?', query: 'son una agencia real?' },
      ],
    };
  }

  // 5. Family members, profile edits, delete account & PWA install
  if (/(cargar a mi|agregar.*(familia|hijo|marido|esposa|mama|papa|acompanante)|reservar para otro|cambiar.*(telefono|dni)|borrar mi cuenta|eliminar mi cuenta|instalar la app|bajar la app|descargar la app|tienen app)/.test(q)) {
    return {
      mood: 'excited',
      message:
        `¡Te cuento rápido! 📱\n\n` +
        `• **Familia / acompañantes:** desde **Mi Perfil** podés cargar a tu grupo familiar o sumarlos directamente al momento de hacer la reserva.\n` +
        `• **Editar teléfono/DNI o borrar cuenta:** podés actualizar tus datos en tu perfil; para baja definitiva o corrección de DNI contactanos por WhatsApp.\n` +
        `• **Instalar la App:** abrí la web desde el celular (Chrome o Safari) y tocá **"Agregar a pantalla de inicio"** para tener tu acceso rápido y Pase QR siempre a mano.`,
      links: [{ text: 'Ir a Mi Perfil', url: '/profile', icon: 'map' }],
      quickOptions: [
        { id: 'mb_my_trips', label: 'Mis Viajes', query: 'ver mis reservas' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 6. Bus comfort, bathroom, plugs, WiFi, AC, motion sickness, mate, stops
  if (/(bano.*micro|micro.*bano|hacer pis|enchufe|usb|cargar el celu|wifi.*(micro|colectivo)|pasan peliculas|aire.*micro|hace frio.*micro|me mareo|donde me siento|arriba o abajo|mate|termo|agua caliente|paran en la ruta|paradas|cuantas horas|duermo en el micro|coche cama|semicama|butaca|asiento.*elegir)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `¡La vida arriba del micro es lo mejor del viaje! 🚌\n\n` +
        `• **Confort y baño:** las unidades de turismo cuentan con baño a bordo, aire/calefacción, TV/música y en la mayoría cargadores USB (el WiFi en ruta depende de la señal celular).\n` +
        `• **Butacas:** si te mareás, conviene **adelante o en el centro**; en pisos dobles, abajo se siente menos el movimiento.\n` +
        `• **Mate y paradas:** ¡podés llevar mate y termo! Igual siempre recomendamos llevar el termo bien cerrado y en las paradas técnicas recargar agua caliente y estirar las piernas.\n` +
        `• **Tipo de servicio (cama / semicama) y duración:** varía según cada salida; consultalo en la ficha del viaje o con un asesor.`,
      quickOptions: [
        { id: 'mb_luggage', label: '¿Qué equipaje llevo?', query: 'cuanto equipaje puedo llevar' },
        { id: 'mb_pack', label: 'Armar valija', query: 'armame la valija para mi proximo viaje' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 7. Hotel, meals, special diets & single room
  if (/(hotel.*(pileta|wifi|aire|calefaccion|desayuno|cuadras|centro)|media pension|pension completa|desayuno incluido|celiac|vegan|vegetarian|diabetic|sin tacc|comida incluida|bebida.*cena|habitacion.*(sola|solo|compartida|single)|viajar sol)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `¡Re buena pregunta sobre hotel y comidas! 🏨\n\n` +
        `• **Régimen:** cada paquete indica si incluye desayuno, media pensión (desayuno + cena) o pensión completa. Las bebidas en las comidas generalmente se abonan aparte salvo que se aclare lo contrario.\n` +
        `• **Dietas especiales:** si sos celíaco/a (sin TACC), vegano/a, vegetariano/a o diabético/a, **avisalo al reservar** así se coordina con el hotel.\n` +
        `• **¿Viajás solo/a?** ¡Obvio que podés! Se suma a mucha gente sola en nuestros grupos. Podés elegir **habitación compartida** o consultar adicional por **single** (individual).`,
      quickOptions: [
        { id: 'mb_advisor', label: 'Consultar con asesor', query: 'quiero hablar con un asesor' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 8. Luggage & odd items
  if (/(equipaje|cuantos kilos|peso.*valija|valija grande|bolso de mano|conservadora|reposera|sombrilla|bicicleta|guitarra|tabla de surf|recuerdos.*vuelta|valija extra)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `Para viajar cómodo y sin dramas con la bodega: 🧳\n\n` +
        `• Lo estándar es **1 valija despachada en bodega** (aprox. 15–20 kg según salida) + **1 bolso de mano o mochila** para llevar arriba.\n` +
        `• Si querés llevar **reposera, sombrilla, conservadora, bici o instrumento musical**, consultanos antes por WhatsApp para confirmarte espacio en bodega.`,
      quickOptions: [
        { id: 'mb_pack', label: 'Checklist de valija', query: 'armame la valija para mi proximo viaje' },
        { id: 'mb_pets', label: '¿Y mascotas?', query: 'puedo llevar mascotas' },
      ],
    };
  }

  // 9. Pets
  if (/(mascota|perro|gato|loro|hamster|cachorro|animal)/.test(q)) {
    return {
      mood: 'curious',
      message:
        `¡Los amamos, pero por normativa de transporte y hotelería grupal **en los micros turísticos generalmente no se permiten mascotas**! 🐾\n` +
        `*(La excepción legal son perros guía/asistencia con documentación al día — consultanos previamente por WhatsApp para coordinar todo).*`,
      quickOptions: [
        { id: 'mb_advisor', label: 'Consultar por WhatsApp', query: 'quiero hablar con un asesor' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 10. Smoking, vaping & alcohol on bus
  if (/(fumar|cigarrillo|vape|vapear|alcohol|cerveza|fernet|vino.*micro|escabio)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `Por seguridad y comodidad de todo el grupo: 🚭\n\n` +
        `• **Está prohibido fumar y vapear** dentro del micro (solo se permite en las paradas técnicas, afuera de la unidad).\n` +
        `• **Alcohol:** evitamos el consumo de bebidas alcohólicas arriba del micro para cuidar la convivencia y el descanso del viaje. ¡Después en el destino brindamos tranquilos!`,
      quickOptions: getDefaultQuickFollowups(),
    };
  }

  // 11. Documentation, DNI, Mi Argentina, Passport, Yellow Fever
  if (/(dni|mi argentina|pasaporte|documentacion|documento|fiebre amarilla|vacuna|perdi el dni|dni vencido|dni en tramite)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `¡Clave revisar esto antes de salir! 🪪\n\n` +
        `• **Viajes dentro de Argentina:** llevá **DNI físico vigente** en buen estado (no confíes solo en el digital de Mi Argentina porque en controles de ruta o terminales suelen pedir el plástico).\n` +
        `• **Exterior (ej. Brasil / Uruguay / Chile):** DNI físico vigente (no constancia en trámite) o Pasaporte vigente.\n` +
        `• **¿Se venció o perdiste el DNI?** Avisanos urgente por WhatsApp antes de la fecha de salida para orientarte.`,
      quickOptions: [
        { id: 'mb_minors', label: 'Permiso de menores', query: 'permiso para menores' },
        { id: 'mb_advisor', label: 'Hablar con un asesor', query: 'quiero hablar con un asesor' },
      ],
    };
  }

  // 12. Minors & babies
  if (/(menor|menores|bebe|chico|nene|nena|hijo|hija|sobrin|niet|permiso.*menor|viajar solo.*edad|pagan pasaje.*chicos|desde que edad)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `Todo sobre viajar con menores: 👨‍👩‍👧\n\n` +
        `• **Viajando con ambos padres:** DNI de todos + partida de nacimiento o libreta de matrimonio para acreditar vínculo.\n` +
        `• **Con uno solo de los padres o abuelos/tíos:** además hace falta **autorización/permiso** ante escribano, juzgado o policía (más estricto si cruzan frontera al exterior).\n` +
        `• **¿Desde qué edad pagan?** Depende de si ocupan butaca y de cada salida. Decinos la edad del menor y el destino así te cotizamos exacto.`,
      quickOptions: [
        { id: 'mb_advisor', label: 'Cotizar con menores', query: 'quiero hablar con un asesor' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 13. Health, insurance, pregnancy, accessibility
  if (/(asistencia al viajero|seguro medico|embaraz|silla de ruedas|movilidad reducida|baston|remedio|si me enfermo|obra social)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `Queremos que viajes tranquilo/a y cuidado/a: 🩺\n\n` +
        `• **Asistencia al viajero / seguro:** revisá en la ficha de cada salida si ya está incluida o consultanos para sumarla.\n` +
        `• **Movilidad reducida / silla de ruedas:** avisanos antes de reservar así confirmamos butaca en planta baja y accesibilidad del hotel.\n` +
        `• **Embarazo:** con certificado médico suele poder viajarse sin problema según la semana de gestación.\n` +
        `• **Remedios:** llevá tu medicación personal siempre en el bolso de mano (no en la bodega).`,
      quickOptions: [
        { id: 'mb_advisor', label: 'Coordinar con asesor', query: 'quiero hablar con un asesor' },
      ],
    };
  }

  // 14. Emergencies, missed bus, late arrival, lost items, complaints
  if (/(perdi el micro|llego.*tarde|me esperan|me olvide algo|deje.*micro|objeto perdido|emergencia|queja|reclamo|problema con mi|ayuda urgente)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `¡Tranquilidad! Si es un **imprevisto urgente** (llegás tarde al embarque, te olvidaste algo en el micro o necesitás asistencia en viaje), escribinos **ya mismo por WhatsApp** o llamá al teléfono de guardia que figura en Contacto para que el equipo actúe rápido. 🚨`,
      showContactCard: true,
      quickOptions: [
        { id: 'mb_advisor', label: 'Hablar con un asesor', query: 'quiero hablar con un asesor' },
      ],
    };
  }

  // 15. Cancellations, rescheduling & ticket transfer
  if (/(cancel|devolu|reintegr|no puedo viajar|pierdo la sena|cambiar de fecha|pasar mi lugar|transferir.*reserva|cambiar pasajero)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `Sobre cancelaciones y cambios: 📋\n\n` +
        `• Cada salida tiene su propia **política de cancelación** (visible en la ficha del viaje antes de confirmar).\n` +
        `• Si surge un imprevisto, en muchos casos podés **reprogramar** o **ceder tu lugar** a otra persona avisando con anticipación.\n` +
        `• Escribinos con tu número de reserva y te confirmamos exactamente qué opción te conviene más.`,
      quickOptions: [
        { id: 'mb_advisor', label: 'Ver mi caso con asesor', query: 'quiero hablar con un asesor' },
        { id: 'mb_my_trips', label: 'Ir a Mis Viajes', query: 'ver mis reservas' },
      ],
    };
  }

  // 16. Specific payment methods, invoices, receipts, deposit rules
  if (/(mercado pago|uala|naranja x|cuenta dni|modo|transferencia|efectivo|dolares|cripto|chacho|factura|recibo|comprobante|congelo el precio|congelar precio|atraso.*cuota|vencimiento.*sena|2x1)/.test(q)) {
    return {
      mood: 'helpful',
      message:
        `Todo sobre pagos y comprobantes: 💳\n\n` +
        `• Podés abonar con **Mercado Pago**, **transferencia bancaria** o consultar otras opciones (efectivo/tarjeta/cuotas) con un asesor.\n` +
        `• *(No aceptamos cripto ni chachos por ahora, ¡solo moneda de curso legal! 😅)*\n` +
        `• **Comprobantes y recibos:** si pagás por transferencia, enviá el comprobante por WhatsApp así lo imputamos y te emitimos tu recibo.\n` +
        `• **Facturación:** podés solicitar comprobante/factura según los datos fiscales que necesites.`,
      links: [{ text: 'Ver próximos viajes', url: '/tours', icon: 'map' }],
      quickOptions: [
        { id: 'mb_advisor', label: 'Consultar cuotas', query: 'quiero hablar con un asesor' },
        { id: 'mb_budget', label: 'Ver más económicos', query: 'cuales son los viajes mas economicos' },
      ],
    };
  }

  // 17. Agency trust, legitimacy, EVyT, reviews
  if (/(estafa|estafadores|confiable|agencia real|habilitada|evyt|legajo|opiniones|resenas|son de verdad|puedo confiar)/.test(q)) {
    const legajoLine = settings?.contact?.legajoEvyt
      ? `\n\n🛡️ **Legajo registrado:** ${settings.contact.legajoEvyt}`
      : '';
    return {
      mood: 'celebrating',
      message:
        `¡Qué bien que preguntes antes de pagar! Siempre hay que cuidar el bolsillo. **YO TE LLEVO** es una agencia de viajes real con atención personalizada, oficina, redes oficiales y pasajeros que viajan con nosotros todo el año.${legajoLine}\n\n` +
        `Podés ver fotos reales en **Comunidad**, seguirnos en redes o pasar por nuestra sección de **Contacto** cuando quieras.`,
      showContactCard: true,
      links: [
        { text: 'Ver Comunidad', url: '/community', icon: 'map' },
        { text: 'Ir a Contacto', url: '/contact', icon: 'map' },
      ],
    };
  }

  // 18. Traveler profiles (retirees, couples, families, large groups, solo)
  if (/(jubilad|adulto mayor|tercera edad|pareja|luna de miel|romantico|con nenes|en familia|grupo grande|descuento.*grupo|egresad|tranqui.*descansar|joda|boliche)/.test(q)) {
    return {
      mood: 'excited',
      message:
        `¡Tenemos viajes para todos los ritmos! ✨\n\n` +
        `• **Descanso y relax:** Termas, sierras y escapadas tranquilas.\n` +
        `• **En pareja o familia:** destinos con excursiones, paseos y hoteles cómodos.\n` +
        `• **Grupos grandes o jubilados:** consultanos por WhatsApp cuántas personas son así te armamos la mejor propuesta.\n\n` +
        `¿Hacemos el **Quiz Viajero** en 2 toques para encontrar tu salida ideal?`,
      quickOptions: [
        { id: 'mb_quiz', label: 'Hacer Quiz Viajero', query: 'quiz viajero' },
        { id: 'mb_quote', label: 'Cotizar en grupo', query: 'somos 4 para mi proximo viaje' },
        { id: 'mb_trips', label: 'Ver todas las salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 19. Web ecosystem: coupons, raffles, tombola, flyers, community, vote-zone
  if (/(cupon|beneficio|codigo de descuento|canjeo|sorteo|rifa|tombola|puntos viajeros|sumar puntos|flyer|folleto|comunidad|fotos de viajeros|no pasan por mi ciudad|mi zona|agregar mi localidad|voto.*zona)/.test(q)) {
    return {
      mood: 'celebrating',
      message:
        `¡Tenés un montón de cosas copadas en la web de **YO TE LLEVO**! 🎉\n\n` +
        `• **Beneficios:** cupones y promos para tus viajes.\n` +
        `• **Sorteos y Tómbola:** sumás chances con tu cuenta y podés seguir los sorteos en vivo.\n` +
        `• **Flyers y Comunidad:** las últimas promos, fotos y novedades de los grupos.\n` +
        `• **¿No pasamos por tu ciudad?** Dejá tu voto en **Votos por Zona** para que abramos nuevo punto de embarque.`,
      links: [
        { text: 'Beneficios', url: '/profile/benefits', icon: 'map' },
        { text: 'Sorteos', url: '/raffles', icon: 'map' },
        { text: 'Flyers', url: '/flyers', icon: 'map' },
        { text: 'Votar mi zona', url: '/vote-zone', icon: 'map' },
      ],
    };
  }

  // 20. Impossible / funny destinations
  if (/(la luna|marte|jupiter|saturno|espacio|disney|japon|europa|miami|paris|mi casa|al cielo|narnia|hogwarts)/.test(q)) {
    return {
      mood: 'dancing',
      message:
        `¡Jajaja me encantaría llevarte hasta ahí, pero mis rueditas todavía no cruzan el espacio ni el océano en micro! 🚀😂\n\n` +
        `Por ahora te llevo a los mejores destinos de **Argentina y la región**. ¿Querés que te muestre qué salidas reales sí tenemos listas?`,
      quickOptions: [
        { id: 'mb_trips', label: 'Ver salidas reales', query: '¿Cuáles son las próximas salidas?' },
        { id: 'mb_surprise', label: '¡Sorprendeme!', query: '¡Sorprendeme con un viaje!' },
      ],
    };
  }

  // 21. Argentine banter, Vali personality & silly questions
  if (/(estas viva|sos un robot|sos persona|sos mujer|sos hombre|cuantos anos|quien te creo|donde vivis|tenes novio|tenes novia|te gusta el mate|mate dulce o amargo|boca o river|river o boca|messi o maradona|frio o calor|verano o invierno|playa o montana|milanesa|pizza con anana|quini 6|loteria|haceme la tarea|carta de amor|cuanto es 2\s*\+\s*2|que hora es|que dia es hoy)/.test(q)) {
    if (/(que hora es|que dia es hoy)/.test(q)) {
      return {
        mood: 'helpful',
        message: `🕒 ${getArgentinaNowLabel()}\n\n¡Ya es buena hora para ir planeando una escapada!`,
        quickOptions: getDefaultQuickFollowups(),
      };
    }
    if (/2\s*\+\s*2/.test(q)) {
      return {
        mood: 'celebrating',
        message: '¡4! (O 5 si contás el asiento extra para llevar el mate y las facturas 🥐).',
        quickOptions: getDefaultQuickFollowups(),
      };
    }
    if (/(boca o river|river o boca)/.test(q)) {
      return {
        mood: 'dancing',
        message: '¡Yo soy hincha de **la Selección y de salir de viaje**! 💙🤍 ¡No me hagas elegir que pierdo la mitad de los pasajeros! 😅',
        quickOptions: [
          { id: 'mb_arg', label: 'Ponete la de Argentina', query: 'ponete el traje de argentina' },
          { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
        ],
      };
    }
    if (/(mate dulce o amargo|te gusta el mate)/.test(q)) {
      return {
        mood: 'excited',
        message: '¡Obvio que amo el mate! Amargo para arrancar la ruta temprano, y si hay bizcochitos de grasa mejor todavía. 🧉',
        quickOptions: getDefaultQuickFollowups(),
      };
    }
    if (/pizza con anana/.test(q)) {
      return {
        mood: 'curious',
        message: 'Tema polémico… digamos que en un viaje grupal la de muzzarella nunca falla, ¡pero respeto a los valientes! 🍕',
        quickOptions: getDefaultQuickFollowups(),
      };
    }
    if (/(messi o maradona)/.test(q)) {
      return {
        mood: 'celebrating',
        message: '¡Los dos en el equipo titular del corazón argentino! 🇦🇷⭐',
        quickOptions: [
          { id: 'mb_arg', label: 'Traje de Argentina', query: 'ponete el traje de argentina' },
          { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
        ],
      };
    }
    if (/(quini 6|loteria)/.test(q)) {
      return {
        mood: 'curious',
        message: 'Si tuviera los números del Quini 6 ya estaría en Brasil con toda la agencia… ¡pero sí te puedo ayudar a encontrar un viaje que te entre en el presupuesto! 😄',
        quickOptions: [
          { id: 'mb_budget', label: 'Viajes económicos', query: 'cuales son los viajes mas economicos' },
          { id: 'mb_joke', label: 'Contame un chiste', query: 'contame un chiste' },
        ],
      };
    }
    if (/(haceme la tarea|carta de amor)/.test(q)) {
      return {
        mood: 'helpful',
        message: 'Para la tarea te banco moralmente y para el amor te escribo la mejor postal: *"¿Nos escapamos este finde con YO TE LLEVO?"* ❤️✈️',
        quickOptions: getDefaultQuickFollowups(),
      };
    }
    if (/(frio o calor|verano o invierno|playa o montana)/.test(q)) {
      return {
        mood: 'excited',
        message: '¡Depende del día! Playa y calor para el verano, montaña y nieve para el invierno… ¡y termas cuando no me puedo decidir! ¿Hacemos el Quiz?',
        quickOptions: [
          { id: 'mb_quiz', label: 'Hacer Quiz Viajero', query: 'quiz viajero' },
          { id: 'mb_surprise', label: '¡Sorprendeme!', query: '¡Sorprendeme con un viaje!' },
        ],
      };
    }
    if (/milanesa/.test(q)) {
      return {
        mood: 'dancing',
        message: '¡Milanesa napolitana con papas fritas! Aunque con puré en un día de lluvia también va como piña. 🍽️',
        quickOptions: getDefaultQuickFollowups(),
      };
    }
    // Identity / alive / age / creator / relationship
    return {
      mood: 'waving',
      message:
        `¡Soy **Vali**${hey}! Una valijita asistente de **YO TE LLEVO** con rueditas motorizadas y mucho humor. ` +
        `No tengo edad ni novio, pero vivo adentro de la web lista para ayudarte a armar tu próximo viaje, cotizar grupos o contarte un buen chiste malo. 😄`,
      quickOptions: [
        { id: 'mb_joke_bad', label: 'Un chiste malo 😂', query: 'contame un chiste malo' },
        { id: 'mb_outfit', label: 'Cambiarte el traje', query: 'ponete el traje de playa' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  // 22. Emotions, thanks, laughter, farewells & mild frustration
  if (/^(gracias|muchas gracias|mil gracias|genia|groso|capo|te pasaste)\b/.test(q)) {
    return {
      mood: 'celebrating',
      message: `¡De nada${hey}! Para eso estoy, siempre lista con las rueditas prendidas. Si necesitás algo más, chiflame nomás. ✨`,
      quickOptions: getDefaultQuickFollowups(),
    };
  }

  if (/^(chau|adios|nos vemos|hasta luego|bye|me voy)\b/.test(q)) {
    return {
      mood: 'waving',
      message: `¡Chau${hey}! ¡Que tengas un día hermoso y ojalá nos veamos pronto arriba del micro! 🚌✨`,
      quickOptions: [{ id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' }],
    };
  }

  if (/^(jaja+|jeje+|xd+|lol+)\b/.test(q)) {
    return {
      mood: 'dancing',
      message: '¡Me encanta verte reír! 😄 ¿Querés otro chiste o vemos tu próximo viaje?',
      quickOptions: [
        { id: 'mb_joke2', label: 'Otro chiste', query: 'contame un chiste' },
        { id: 'mb_joke_bad', label: 'Uno bien malo 😂', query: 'contame un chiste malo' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  if (/(estoy aburrid|me aburro|tengo sueno|estoy triste|mal dia)/.test(q)) {
    return {
      mood: 'helpful',
      message: '¡Uh, qué bajón! Pero sabés qué cura casi todo: **planear una escapada** o reírse un rato con un chiste bien malo. ¿Qué preferís?',
      quickOptions: [
        { id: 'mb_joke_bad', label: 'Contame un chiste malo', query: 'contame un chiste malo' },
        { id: 'mb_surprise', label: '¡Sorprendeme con un viaje!', query: '¡Sorprendeme con un viaje!' },
      ],
    };
  }

  if (/(no servis|sos tonta|te odio|mal bot|no entendes nada)/.test(q)) {
    return {
      mood: 'helpful',
      message: '¡Ay, perdón si no le pegué con la respuesta! 😅 Todavía sigo aprendiendo. Si querés, te conecto directo con **una persona real de la agencia** para ayudarte mejor.',
      quickOptions: [
        { id: 'mb_advisor', label: 'Hablar con un asesor', query: 'quiero hablar con un asesor' },
        { id: 'mb_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  if (/^(ok|okay|dale|listo|bueno|bien|genial|joya|barbaro|si|no)$/.test(q)) {
    return {
      mood: 'helpful',
      message: '¡Joya! ¿Seguimos con algo más? Podés preguntarme por salidas, precios, cómo reservar, equipaje, o pedir un chiste.',
      quickOptions: getDefaultQuickFollowups(),
    };
  }

  // 23. Gibberish / random keyboard mash
  if (isGibberishQuery(query)) {
    return {
      mood: 'curious',
      message: '¡Uy! Creo que un gato caminó por tu teclado… 🐱😂 No entendí eso, pero decime con tus palabras qué viaje o info estás buscando y te ayudo al toque.',
      quickOptions: getDefaultQuickFollowups(),
    };
  }

  return null;
}
