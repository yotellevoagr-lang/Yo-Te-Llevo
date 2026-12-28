import type { ValiBrainMatch } from './vali-brain-utils';

/**
 * 26 extra travel & Argentine jokes ("chistes buenos") — total 50 good jokes!
 */
export const VALI_EXTRA_GOOD_JOKES: string[] = [
  '—¿Qué te pareció el viaje en grupo? —Buenísimo: salimos 40 desconocidos y volvimos con un grupo de WhatsApp que manda "buen día" con piolines a las 6 AM. ☕',
  'En el buffet del hotel: —Señor, ¿va a repetir el desayuno? —No, es que me quedé con dudas sobre si el pan con dulce de leche estaba realmente bueno. 🥐',
  '—¿Por qué llevás dos camperas a un lugar donde hace 30 grados? —Por el aire acondicionado del micro… ¡eso es Siberia con ruedas! 🥶',
  'Mi nivel de organización viajera: hice una lista de 40 cosas para llevar, me olvidé la lista arriba de la mesa. 📝',
  '—¿Qué tal el trekking? —Espectacular… sobre todo la parte donde volví al hotel y me tiré en la cama sin moverme por 4 horas. 🥾',
  'El verdadero lujo no es un hotel 5 estrellas… es que en el micro te toque asiento ventanilla y al lado nadie hable por teléfono en altavoz. 🎧',
  '—Me encanta cuando en las fotos de vacaciones salgo natural. —Pero en todas estás comiendo empanadas. —Exacto, natural. 🥟',
  '—¿A dónde fuiste de vacaciones? —A desconectar. —¿Y funcionó? —No sé, volví con 180 fotos del atardecer y 4 videos de un perro en la plaza. 🌅',
  'La valija tiene una ley física inexplicable: aunque no compres nada en todo el viaje, a la vuelta ocupa un 40% más. 🧳',
  '—Che, ¿falta mucho para la parada? —Solo 20 kilómetros. *(En ruta argentina, 20 km se miden en 12 mates).* 🧉',
  'Reservé un viaje para descansar la mente y me desperté a las 6:30 para no perderme el desayuno gratis. 😅',
  '—¿Cuál es el mejor souvenir de Bariloche? —El chocolate que supuestamente ibas a repartir y desapareció antes de cruzar la provincia. 🍫',
  'Hay personas que viajan con GPS y personas que dicen "tranqui, yo tengo sentido de orientación". Estas últimas son las que mejor conocen las calles sin salida. 🧭',
  '—¿Te gustó la excursión en barco? —¡Sí! Aunque me agarré tan fuerte de la baranda que ahora tengo huella digital en acero inoxidable. ⛵',
  'Cuando te preguntan "¿cómo te trató el clima?": día 1 sol radiante, día 2 llovizna, día 3 viento de 90 km/h, día 4 "igual la pasamos bárbaro". 🌦️',
  'El momento más tenso de unas vacaciones no es cruzar la frontera… es pesar la valija en el hotel mientras rezás que no se rompa el cierre. 🙏',
  '—¿Por qué sacás foto del menú antes de pedir? —Para acordarme por qué valió la pena ahorrar todo el año. 🍽️',
  'En todo micro siempre está el que se duerme antes de salir de la terminal y el que recién se acomoda cuando ya llegamos. 😴',
  '—¿Qué llevás en el bolso de mano? —Cargador, auriculares, caramelos, abrigo, botella, libro… y un sándwich por si hay tráfico en 1998. 🎒',
  'Nada se siente más rico que el primer café de ruta a las 7 AM cuando sabés que hoy no tenés que trabajar. ☕✨',
  '—¿Cuántos días te fuiste? —Cinco. —¿Y por qué hablás de ese viaje hace tres meses? —Porque la felicidad grupal tiene garantía extendida. 😄',
  'El mejor truco para hacer amigos en un viaje: llevar yerba de sobra y decir "¿alguien quiere un mate?". 🧉',
  'Mi cuerpo en la oficina: modo ahorro de energía. Mi cuerpo viendo un flyer de viaje: modo atleta olímpico. 🏃',
  '—¿Y qué tal la habitación con "cama matrimonial"? —Súper cómoda… eran dos individuales que hicieron un pacto de no separarse. 🛏️',
  'Cuando volvés del viaje y ves el techo de tu pieza: "che, ¿y las montañas dónde están?". 🏔️',
  'Ahorrar para viajar es difícil, pero más difícil es pasar de largo cuando ves un viaje a buen precio y tu mejor amigo te dice "yo me prendo". 😂',
];

/**
 * 24 extra bad / dad jokes ("chistes malos") — total 50 bad jokes = 100 jokes total!
 */
export const VALI_EXTRA_BAD_JOKES: string[] = [
  '¿Qué le dijo un jaguar a otro jaguar? Jaguar you? 🐆',
  '¿Cuál es el animal más antiguo? La cebra… ¡porque está en blanco y negro! 🦓',
  '¿Qué hace una rata en un micro? ¡Espera-rata! 🐭',
  '¿Por qué el tomate no toma café? Porque toma té. 🍅',
  '¿Cómo se llama el primo vegano de Bruce Lee? Broco-Lee. 🥦',
  '¿Qué le dice un globo a otro globo en un viaje? ¡Cuidado con el cactusssss! 🎈',
  '¿Por qué los elefantes no usan computadora? Porque le tienen miedo al mouse. 🐘',
  '¿Cuál es el colmo de un astronauta? Tener espacio y no saber dónde estacionar. 🚀',
  '¿Qué hace un pato con una pata? Cojea. 🦆',
  '¿Por qué no se puede discutir con un número 90? Porque siempre tiene la razón… digo, el ángulo recto. 📐',
  '¿Qué le dice una piedra a otra piedra? La vida es dura. 🪨',
  '¿Cómo se dice "gato" en inglés? Cat. ¿Y "gato en el agua"? Cat-arata. 🌊',
  '¿Cuál es el pez que lleva corbata? El pez-cuezo. 🐟',
  '¿Qué le dijo el árbol al viajero? ¡Deja de mirarme que me ponés nervioso, tronco! 🌳',
  '¿Por qué los relojes nunca van de vacaciones? Porque siempre están dando vueltas sobre lo mismo. ⏰',
  '¿Cuál es el colmo de un jardinero? Que siempre lo dejen plantado en el embarque. 🌿',
  '¿Qué hace un lápiz en la montaña? Escribe una historia de altura. ✏️',
  '¿Por qué el espejo se fue de viaje? Porque necesitaba reflejarse en paz. 🪞',
  '¿Qué le dijo un calcetín a otro en la valija? ¡Nos vamos de par-ty! 🧦',
  '¿Cuál es el deporte favorito de los fantasmas? El bu-seo. 👻',
  '¿Por qué las escaleras son tan chismosas? Porque siempre se enteran de lo que pasa arriba y abajo. 🪜',
  '¿Qué le dijo la luna al sol? ¡Qué brillante te ves hoy! 🌙',
  '¿Cómo se despiden dos valijas amigas? ¡Nos vemos en la próxima cinta! 🧳',
  '¿Por qué el mapa fue al psicólogo? Porque tenía muchos puntos sin resolver. 🗺️',
];

const RIDDLES: Array<{ q: string; a: string }> = [
  { q: 'Tengo ríos pero no agua, ciudades pero no casas, y bosques pero no árboles. ¿Qué soy?', a: '¡Un mapa! 🗺️' },
  { q: 'Viajo por todo el mundo pero siempre me quedo en un rincón del sobre. ¿Qué soy?', a: '¡Una estampilla! 📮' },
  { q: 'Cuanto más me sacás, más grande me vuelvo… y en verano todos me quieren en la playa. ¿Qué soy?', a: '¡Un pozo en la arena! 🏖️' },
  { q: 'Tengo ruedas, me llenan de ropa y me suben a la bodega del micro. ¿Quién soy?', a: '¡Yo, Vali (una valija)! 🧳✨' },
  { q: 'Caigo desde lo alto sin lastimarme, hago un ruido tremendo en Misiones y todos me sacan fotos. ¿Qué soy?', a: '¡Las Cataratas del Iguazú! 🌊' },
  { q: 'Tengo pico pero no como, tengo falda pero no camino y en invierno me pongo sombrero blanco. ¿Qué soy?', a: '¡Una montaña! 🏔️' },
];

const ARG_TRIVIA: string[] = [
  '¿Sabías que **Ushuaia** es considerada la ciudad más austral del mundo y es el punto de partida del Tren del Fin del Mundo? 🐧',
  'Las **Cataratas del Iguazú** tienen más de 275 saltos y fueron elegidas una de las **7 Maravillas Naturales del Mundo**. 🌊',
  'El **Glaciar Perito Moreno** (El Calafate) es uno de los pocos glaciares del planeta que avanza y produce rupturas gigantes que atraen viajeros de todo el mundo. 🧊',
  'La **Quebrada de Humahuaca** (Jujuy) es Patrimonio de la Humanidad y el Cerro de los Siete Colores en Purmamarca parece pintado a mano. 🌈',
  '**Mendoza** concentra la mayor producción de vino Malbec de Argentina, con la Cordillera de los Andes de fondo. 🍷',
  '**Península Valdés** (Puerto Madryn) recibe todos los años a la ballena franca austral bien cerquita de la costa. 🐋',
  '**Bariloche** es conocida como la Capital Nacional del Chocolate y tiene lagos glaciales rodeados de bosques andinos. 🍫',
  'Las **Termas de Federación** en Entre Ríos tienen aguas termales que salen a más de 40°C de profundidad todo el año. ♨️',
];

const TRUE_FALSE: string[] = [
  '**Verdadero o Falso:** *¿El Cerros de los Siete Colores está en Salta?*\n→ **¡FALSO!** Está en **Purmamarca, Jujuy**. 😉',
  '**Verdadero o Falso:** *¿Se puede cruzar a Brasil solo con DNI físico vigente (sin pasaporte)?*\n→ **¡VERDADERO!** (No sirve el digital ni la constancia en trámite). 🪪',
  '**Verdadero o Falso:** *¿El Aconcagua es la montaña más alta de toda América?*\n→ **¡VERDADERO!** Está en Mendoza y mide 6.960,8 msnm. 🏔️',
  '**Verdadero o Falso:** *¿En el micro turístico se puede fumar en el baño?*\n→ **¡FALSO!** Está totalmente prohibido fumar o vapear dentro de la unidad. 🚭',
  '**Verdadero o Falso:** *¿Las aguas termales de Río Hondo y Federación funcionan también en invierno?*\n→ **¡VERDADERO!** ¡Es justamente la época más linda para ir! ♨️',
];

const MOTIVATIONAL_QUOTES: string[] = [
  '*"Viajar es lo único que comprás que te hace más rico."* ✨',
  '*"Un buen viaje empieza mucho antes de subir al micro: empieza cuando te animás a decir que sí."* 🚌',
  '*"Las cosas materiales se gastan; las fotos, las risas y los mates en la ruta quedan para siempre."* 🧉',
  '*"No esperes el momento perfecto para viajar: reservá tu lugar y hacelo perfecto."* ❤️',
  '*"Cada destino te deja una historia distinta. ¿Cuál va a ser la próxima?"* 🌍',
];

const WORK_EXCUSES: string[] = [
  '*"Jefe, mi médico me recetó 72 horas urgentes de sierras, aire puro y desconexión… por suerte ya tengo la receta en YO TE LLEVO."* 😂',
  '*"Necesito pedir días para una capacitación intensiva en gestión del estrés y catas de alfajores regionales."* 🥟',
  '*"Voy a hacer una auditoría externa en Bariloche para comprobar si efectivamente el chocolate engorda en clima frío."* 🍫',
  '*"Me surgió un viaje de fuerza mayor: ¡si no salgo este finde me convierto en silla de oficina!"* 🪑',
  '*"Pido licencia por “alta necesidad de ver el mar y no escuchar reuniones por Zoom”."* 🌊',
];

const ZODIAC_PICKS: Record<string, string> = {
  aries: '**Aries** 🔥 → Aventura y acción: ¡**San Rafael (rafting)** o **Cataratas**!',
  tauro: '**Tauro** 🌿 → Comodidad y comer rico: ¡**Mendoza (bodegas)** o **Bariloche (chocolates)**!',
  geminis: '**Géminis** 💬 → Movimiento y variedad: ¡**Villa Carlos Paz** o **Salta y Jujuy**!',
  cancer: '**Cáncer** 🌊 → Agua, mimo y calma: ¡**Termas** o **Mar del Plata**!',
  leo: '**Leo** ☀️ → Brillo, fotos y playa: ¡**Florianópolis / Búzios** o **El Calafate**!',
  virgo: '**Virgo** 🧭 → Paisajes impecables y orden: ¡**Merlo (San Luis)** o **Ushuaia**!',
  libra: '**Libra** ⚖️ → Estética y romanticismo: ¡**Bariloche** o **Mendoza**!',
  escorpio: '**Escorpio** ✨ → Intensidad y misterio: ¡**Salinas Grandes (Jujuy)** o **Ushuaia**!',
  sagitario: '**Sagitario** 🏹 → ¡Tu planeta es el viaje! Cualquier salida **Internacional** o **Patagonia**.',
  capricornio: '**Capricornio** 🏔️ → Montaña y metas altas: ¡**Alta Montaña (Mendoza)** o **El Calafate**!',
  acuario: '**Acuario** 🚀 → Planes distintos y buena onda grupal: ¡**Brasil** o **Puerto Madryn**!',
  piscis: '**Piscis** 🐚 → Mar, relax y ensueño: ¡**Las Grutas**, **Termas** o **Camboriú**!',
};

const BUS_GAMES: string[] = [
  '**3 juegos infalibles para el micro:**\n• **Tutti Frutti viajero** (con ciudades, comidas y cosas de valija).\n• **Adiviná la canción** en 5 segundos con auriculares.\n• **Verdadero o Falso** con anécdotas raras del grupo.',
  '**Plan de entretenimiento en ruta:**\n• Armate una **playlist colaborativa** con tus compañeros de asiento.\n• Descargá 2 pelis o capítulos offline antes de subir.\n• O pedime a mí *"contame un chiste"* / *"tirame una adivinanza"* y te acompaño yo. 😉',
];

function formatCountdown(targetIso?: string): string | null {
  if (!targetIso) return null;
  const target = new Date(targetIso);
  if (Number.isNaN(target.getTime())) return null;
  const diffDays = Math.ceil((target.getTime() - Date.now()) / (1000 * 60 * 60 * 24));
  if (diffDays < 0) return null;
  if (diffDays === 0) return '¡Hoy salís de viaje! 🚌🎉';
  if (diffDays === 1) return '¡Falta **1 solo día**! Revisá DNI, valija y cargador. ✨';
  return `¡Faltan **${diffDays} días** para tu próxima aventura!`;
}

/**
 * Expanded 82+ category brain covering destination mini-guides, seasons,
 * fine travel logistics, first-timer FAQs, customs/glossary, interactive games,
 * zodiac picks, installment calculator, and smart sales-objection handling.
 */
export function resolveValiExpandedBrainReply(input: {
  query: string;
  normalizedQuery: string;
  seed?: number;
  userName?: string;
  upcomingTripDate?: string;
  upcomingTripDestination?: string;
}): ValiBrainMatch | null {
  const { normalizedQuery: q, seed = 1, upcomingTripDate, upcomingTripDestination } = input;
  const safeSeed = Math.abs(Math.floor(seed));

  // --- A. 15 Destination Mini-Guides (when user asks tips / what to do / eat / best time) ---
  const wantsGuide = /(que hacer|tips|guia|conviene ir|mejor epoca|que comer|imperdible|info de|contame de|como es)/.test(q);
  if (wantsGuide || q.includes('mini guia')) {
    if (q.includes('bariloche')) {
      return {
        mood: 'excited',
        message: '🏔️ **Mini-guía de Bariloche:**\n• **Imperdibles:** Circuito Chico, Cerro Campanario, Isla Victoria y Cerro Catedral.\n• **Qué comer:** chocolates artesanales, cordero patagónico y cerveza local.\n• **Tip de Vali:** aunque sea verano, llevá campera liviana porque a la tardecita refresca.',
      };
    }
    if (q.includes('cataratas') || q.includes('iguazu')) {
      return {
        mood: 'excited',
        message: '🌊 **Mini-guía de Cataratas del Iguazú:**\n• **Imperdibles:** Garganta del Diablo, Circuito Superior e Inferior (y lado brasileño si tu salida lo incluye).\n• **Tip de Vali:** llevá piloto o ropa de cambio porque en los saltos **te mojás seguro** y zapatillas cómodas con buen agarre.',
      };
    }
    if (q.includes('mendoza') && !q.includes('san rafael')) {
      return {
        mood: 'proud',
        message: '🍷 **Mini-guía de Mendoza:**\n• **Imperdibles:** Alta Montaña (Aconcagua / Puente del Inca), bodegas y Parque San Martín.\n• **Qué comer:** carne a la olla, empanadas mendocinas y aceite de oliva.\n• **Tip de Vali:** el sol es fuerte y el aire seco — protector solar y bálsamo labial son clave.',
      };
    }
    if (q.includes('salta') || q.includes('jujuy')) {
      return {
        mood: 'excited',
        message: '🌈 **Mini-guía de Salta y Jujuy:**\n• **Imperdibles:** Purmamarca (7 Colores), Humahuaca, Salinas Grandes y Cafayate.\n• **Qué comer:** empanadas salteñas, humita y tamales.\n• **Tip de Vali:** hidratate bien para el mal de altura y llevá abrigo para la noche.',
      };
    }
    if (q.includes('carlos paz') || q.includes('cordoba')) {
      return {
        mood: 'dancing',
        message: '⛰️ **Mini-guía de Villa Carlos Paz / Córdoba:**\n• **Imperdibles:** Aerosilla, Reloj Cucú, Costanera, teatros y balnearios del río.\n• **Qué comer:** salames serranos, cabrito y alfajores cordobeses.\n• **Tip de Vali:** ideal para ir en grupo, pareja o familia.',
      };
    }
    if (q.includes('merlo')) {
      return {
        mood: 'helpful',
        message: '🌿 **Mini-guía de Merlo (San Luis):**\n• **Imperdibles:** Filo Serrano, Mirador del Sol y reserva natural Mogote Bayo.\n• **Tip de Vali:** famoso por su microclima tranquilo — perfecto para desconectar del ruido.',
      };
    }
    if (q.includes('terma') || q.includes('federacion') || q.includes('colon') || q.includes('rio hondo')) {
      return {
        mood: 'relieved',
        message: '♨️ **Mini-guía de Termas:**\n• **Qué llevar sí o sí:** malla, ojotas, bata/toallón, gorra y botella de agua.\n• **Tip de Vali:** alterná agua caliente con descansos e hidratación — ¡volvés nuevo/a!',
      };
    }
    if (q.includes('mar del plata') || q.includes('costa')) {
      return {
        mood: 'excited',
        message: '🏖️ **Mini-guía de Mar del Plata y Costa:**\n• **Imperdibles:** playas, Puerto (lobos marinos), Torreón del Monje y compras en Güemes/Centro.\n• **Qué comer:** rabas, churros y alfajores clásicos.\n• **Tip de Vali:** llevá buzo para la brisa de la tarde en la playa.',
      };
    }
    if (q.includes('calafate') || q.includes('ushuaia')) {
      return {
        mood: 'shivering',
        message: '🧊 **Mini-guía de Calafate / Ushuaia:**\n• **Imperdibles:** Glaciar Perito Moreno, Canal Beagle y Tren del Fin del Mundo.\n• **Tip de Vali:** vestite **en capas** (primera piel, polar y rompeviento impermeable) — allá el viento manda.',
      };
    }
    if (q.includes('madryn')) {
      return {
        mood: 'excited',
        message: '🐋 **Mini-guía de Puerto Madryn:**\n• **Temporadas:** ballenas (junio–diciembre) y pingüinos en Punta Tombo (septiembre–marzo).\n• **Tip de Vali:** binoculares o celular bien cargado para las fotos costeras.',
      };
    }
    if (q.includes('san rafael')) {
      return {
        mood: 'excited',
        message: '🚣 **Mini-guía de San Rafael:**\n• **Imperdibles:** Cañón del Atuel, Valle Grande, Reyunos y rafting.\n• **Tip de Vali:** ideal si te gusta combinar paisajes increíbles con un toque de aventura.',
      };
    }
    if (q.includes('las grutas')) {
      return {
        mood: 'excited',
        message: '🐚 **Mini-guía de Las Grutas:**\n• **Lo mejor:** sus famosas aguas más cálidas del sur y cuevas naturales.\n• **Tip de Vali:** fijate siempre la tabla de mareas antes de bajar a la playa.',
      };
    }
    if (q.includes('tucuman') || q.includes('tafi')) {
      return {
        mood: 'proud',
        message: '🥟 **Mini-guía de Tucumán / Tafí del Valle:**\n• **Imperdibles:** Casa Histórica, Tafí del Valle, Amaicha y los Valles Calchaquíes.\n• **Tip de Vali:** ¡las empanadas tucumanas cortadas a cuchillo con limón son obligatorias!',
      };
    }
    if (q.includes('brasil') || q.includes('florianopolis') || q.includes('camboriu') || q.includes('buzios')) {
      return {
        mood: 'dancing',
        message: '🇧🇷 **Mini-guía de Brasil:**\n• **Qué llevar:** DNI físico vigente (no digital), protector solar alto, ojotas y repelente.\n• **Plata:** allá **Pix** y tarjetas/efectivo en reales funcionan genial.\n• **Tip de Vali:** avisale a tu banco si usás tarjeta en el exterior.',
      };
    }
    if (q.includes('uruguay') || q.includes('chile') || q.includes('colonia') || q.includes('santiago')) {
      return {
        mood: 'helpful',
        message: '🌍 **Mini-guía de Uruguay / Chile:**\n• **Documentación:** DNI físico vigente o pasaporte (menores con autorización).\n• **Tip de Vali:** revisá la franquicia aduanera antes de hacer compras grandes en el regreso.',
      };
    }
  }

  // --- B. Seasons & Special Occasions ---
  if (/(vacaciones de invierno|julio|nieve|esqui|principiante.*nieve|culipatin|ropa de nieve)/.test(q)) {
    return {
      mood: 'shivering',
      message: '❄️ **Nieve y vacaciones de invierno:**\n• No hace falta saber esquiar: podés hacer **culipatín, trineos o aerosilla** y sacarte fotos épicas.\n• La ropa impermeable se puede alquilar directo en destino para no llenar la valija.\n• Si preferís evitar el frío, también hay **Norte y Termas** en julio.',
      quickOptions: [
        { id: 'ex_win1', label: 'Ponete traje invierno', query: 'ponete el traje de invierno' },
        { id: 'ex_win2', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }
  if (/(semana santa|finde largo|fin de semana largo|navidad|ano nuevo|temporada baja|cumpleanos viaj|aniversario|regalar un viaje|voucher de regalo)/.test(q)) {
    if (/(regalar|voucher de regalo|dia de la madre|dia del padre)/.test(q)) {
      return {
        mood: 'love',
        message: '🎁 **¡Regalar un viaje es el mejor regalo del mundo!** Escribinos por WhatsApp y un asesor te ayuda a elegir una fecha abierta o coordinar una reserva como sorpresa.',
        quickOptions: [{ id: 'ex_reg1', label: 'Hablar con asesor', query: 'quiero hablar con un asesor' }],
      };
    }
    if (/temporada baja/.test(q)) {
      return {
        mood: 'proud',
        message: '💡 **¿Por qué conviene temporada baja?** Mejores precios, menos filas en excursiones, hoteles más tranquilos y clima súper agradable en destinos como Termas, Mendoza o Norte.',
      };
    }
    return {
      mood: 'celebrating',
      message: '🎉 **Feriados, fiestas y fechas especiales:** Los cupos para Semana Santa, findes largos, Navidad, Año Nuevo y aniversarios **vuelan rápido**. ¡Te conviene congelar tu lugar con anticipación!',
      quickOptions: [{ id: 'ex_sea1', label: 'Ver próximas salidas', query: '¿Cuáles son las próximas salidas?' }],
    };
  }

  // --- C. Fine Logistics ---
  if (/(check in|check out|late check|guardaequipaje|dejar las valijas|llegar antes al hotel)/.test(q)) {
    return {
      mood: 'helpful',
      message: '🏨 **Check-in y check-out:** Generalmente el ingreso a las habitaciones es alrededor de las **14:00 hs** y la salida a las **10:00 hs**. Si el grupo llega antes o sale después, el hotel suele ofrecer **guardaequipaje** mientras paseás.',
    };
  }
  if (/(toalla|sabana|amenities|secador de pelo|toallon)/.test(q)) {
    return {
      mood: 'helpful',
      message: '🛁 **Toallas y sábanas:** Los hoteles proveen sábanas y toallas para la habitación. Si vas a **termas, pileta o playa**, te recomendamos llevar tu propio **toallón extra** y ojotas.',
    };
  }
  if (/(propina|chofer|guia.*propina)/.test(q)) {
    return {
      mood: 'helpful',
      message: '🤝 **Propinas:** En viajes grupales las propinas a choferes, guías o coordinadores son **totalmente voluntarias**, nunca obligatorias. Si te atendieron de 10, ¡siempre se agradecen!',
    };
  }
  if (/(reales|pix|cambio de moneda|casa de cambio|tarjeta.*exterior|roaming|chip|sim|adaptador|enchufe.*brasil|enchufe.*chile)/.test(q)) {
    return {
      mood: 'helpful',
      message: '🌍 **Viajes al exterior (dinero, celular y enchufes):**\n• **Dinero:** en Brasil el **Pix** y el efectivo en reales son lo más práctico.\n• **Celular:** antes de salir, revisá si tu plan incluye roaming o usá el WiFi del hotel.\n• **Enchufes:** llevá un **adaptador universal** (especialmente para Brasil/Chile) porque cambian las patas del toma.',
    };
  }
  if (/(si llueve|lluvia.*viaje|se suspende|mal tiempo|alerta meteorologica|corte de ruta|paro|avisan si cambia)/.test(q)) {
    return {
      mood: 'helpful',
      message: '🌦️ **Clima, lluvia y avisos:**\n• Las salidas grupales **no se suspenden por lluvia leve**; si el clima complica una excursión al aire libre, el coordinador reprograma o arma plan alternativo.\n• Ante cualquier **corte de ruta, alerta meteorológica o cambio de horario**, el equipo te avisa por los canales oficiales de contacto.',
    };
  }
  if (/(excursion opcional|opcionales|se pagan alla|apunamiento|mal de altura|soroche|botiquin)/.test(q)) {
    if (/(apunamiento|altura|soroche)/.test(q)) {
      return {
        mood: 'helpful',
        message: '🏔️ **Tips contra el apunamiento (Salta / Jujuy / Alta Montaña):**\n• Tomá mucha agua, comé liviano, evitá alcohol y caminá despacio.\n• Caramelos de coca o descanso breve ayudan un montón. Si tenés dudas médicas, consultá antes con tu doctor.',
      };
    }
    if (/botiquin/.test(q)) {
      return {
        mood: 'helpful',
        message: '🩹 **Botiquín básico viajero:** curitas, analgésico habitual, protector solar, alcohol en gel, pastilla para mareos en ruta (si la necesitás) y tu **medicación personal en el bolso de mano**.',
      };
    }
    return {
      mood: 'helpful',
      message: '🎟️ **Excursiones opcionales:** Son paseos extra que no siempre están incluidos en la tarifa base. Podés preguntar al coordinador o a tu asesor antes de viajar para saber precios aproximados y cuáles te conviene hacer.',
    };
  }

  // --- D. Post-trip, Community & Agency Opportunities ---
  if (/(resena|dejar opinion|calificar|fotos de mi viaje|album|recomendar.*amigo|proponer destino|trabajar.*agencia|ser vendedor|ser coordinador|charter|viaje privado|escuela|club|empresa|sindicato|convenio|corporativo)/.test(q)) {
    if (/(trabajar|ser vendedor|ser coordinador)/.test(q)) {
      return {
        mood: 'proud',
        message: '💼 **¡Qué lindo que te quieras sumar al equipo!** Envianos un mensaje por WhatsApp o email contando tu experiencia en ventas, turismo o coordinación así lo ve administración.',
        showContactCard: true,
      };
    }
    if (/(charter|viaje privado|escuela|club|empresa|sindicato|convenio|corporativo)/.test(q)) {
      return {
        mood: 'celebrating',
        message: '🚌 **Viajes privados y convenios:** Armamos salidas a medida para **escuelas, clubes, empresas, sindicatos y grupos grandes**. Contanos cuántas personas son y el destino por WhatsApp y te cotizamos especial.',
        quickOptions: [{ id: 'ex_priv1', label: 'Hablar con asesor', query: 'quiero hablar con un asesor' }],
      };
    }
    return {
      mood: 'love',
      message: '❤️ **Post-viaje y comunidad:** Podés ver fotos, novedades y compartir tu experiencia en la sección **Comunidad**, o proponer un nuevo destino/localidad en **Votos por Zona**.',
      links: [
        { text: 'Ir a Comunidad', url: '/community', icon: 'map' },
        { text: 'Votar mi zona', url: '/vote-zone', icon: 'map' },
      ],
    };
  }

  // --- E. Thematic Tourism ---
  if (/(recital|festival|carnaval|cosquin|jesus maria|vendimia|gualeguaychu|turismo religioso|peregrinacion|lujan|san nicolas|cura brochero|rafting|tirolesa|trekking|kayak|parapente|aventura|pesca|tour de compras|outlet|spot.*foto|atardecer)/.test(q)) {
    return {
      mood: 'excited',
      message: '🎭 **Salidas temáticas y experiencias:** Además de los destinos clásicos, en temporada solemos sumar **recitales, festivales, carnavales, escapadas religiosas, aventura (rafting/trekking) y tours de compras**. ¡Revisá el catálogo o los Flyers para ver qué está activo ahora!',
      links: [
        { text: 'Ver catálogo', url: '/tours', icon: 'map' },
        { text: 'Ver Flyers', url: '/flyers', icon: 'map' },
      ],
    };
  }

  // --- F. First-Timer Tips, Luggage Split & Group Dynamics ---
  if (/(primer viaje largo|primera vez.*micro|bolso de mano|nervios.*sol|miedo.*viajar sol|adulto mayor|ancian|cochecito|se baja un acompanante|identificar.*valija|marbete|despedida|viaje con amigos)/.test(q)) {
    if (/(bolso de mano|identificar|marbete)/.test(q)) {
      return {
        mood: 'helpful',
        message: '🎒 **Bolso de mano vs. Bodega:**\n• **Arriba con vos:** DNI, dinero, celular, cargador, remedios, abrigo y objetos de valor.\n• **En bodega:** valija principal con **etiqueta/marbete con tu nombre y teléfono** (y si le ponés una cinta de color, ¡la encontrás al toque!).',
      };
    }
    if (/(primer viaje|primera vez)/.test(q)) {
      return {
        mood: 'excited',
        message: '✨ **Kit de supervivencia para tu primer viaje largo en micro:** almohadita de cuello, manta liviana, auriculares, antifaz, botella de agua, cargador y unas buenas medias abrigadas. ¡Después es solo disfrutar!',
      };
    }
    if (/(nervios|miedo.*viajar sol)/.test(q)) {
      return {
        mood: 'love',
        message: '🤗 **¡Es re normal tener nervios al viajar solo/a por primera vez!** La verdad es que en los grupos de **YO TE LLEVO** se arma una re linda banda y el coordinador te acompaña desde el minuto uno. ¡Te volvés con amigos nuevos!',
      };
    }
    return {
      mood: 'helpful',
      message: '👍 **Tip práctico:** Si viajan con **adultos mayores, bebés (cochecito)** o si **se baja un acompañante**, avisanos con tiempo por WhatsApp para ajustar habitaciones, butacas en planta baja o reemplazo de pasajero.',
      quickOptions: [{ id: 'ex_grp1', label: 'Hablar con asesor', query: 'quiero hablar con un asesor' }],
    };
  }

  // --- G. Customs, Border & Travel Glossary ---
  if (/(aduana|franquicia|cruce de frontera|migraciones|base doble|base triple|base cuadruple|diccionario viajero|que significa.*(single|all inclusive|city tour|in out|free shop))/.test(q)) {
    if (/(base doble|base triple|base cuadruple|single)/.test(q)) {
      return {
        mood: 'helpful',
        message: '🛏️ **Bases de habitación explicadas fácil:**\n• **Base doble:** 2 personas en la habitación.\n• **Base triple / cuádruple:** 3 o 4 personas.\n• **Single:** habitación individual para 1 persona sola (suele tener adicional).',
      };
    }
    if (/(aduana|franquicia|frontera|migraciones)/.test(q)) {
      return {
        mood: 'helpful',
        message: '🛂 **Frontera y aduana en micro:** El micro frena en Migraciones y bajás con tu **DNI físico vigente** (no digital) y tu equipaje si lo solicitan. Guardá tickets de compras grandes para respetar la franquicia vigente.',
      };
    }
    return {
      mood: 'helpful',
      message: '📖 **Diccionario viajero rápido:**\n• **City tour:** paseo guiado por los puntos principales.\n• **All inclusive:** comidas y bebidas incluidas.\n• **Traslado in/out:** ida y vuelta entre terminal/hotel.\n• **Free shop:** tienda libre de impuestos en frontera.',
    };
  }

  // --- H. Interactive Fun: Zodiac, Installments Calc, Countdown, Excuses, Riddles, Trivia, T/F, Quotes, Savings, Bus Games ---
  if (/(adivinanza|acertijo)/.test(q)) {
    const r = RIDDLES[safeSeed % RIDDLES.length];
    return {
      mood: 'curious',
      message: `🧩 **Adivinanza viajera:**\n${r.q}\n\n*(Pensala…)*\n→ ${r.a}`,
      quickOptions: [
        { id: 'ex_rid2', label: 'Otra adivinanza', query: 'contame otra adivinanza' },
        { id: 'ex_joke', label: 'Un chiste malo', query: 'contame un chiste malo' },
      ],
    };
  }

  if (/(trivia|sabias que|curiosidad de argentina)/.test(q)) {
    return {
      mood: 'proud',
      message: `🇦🇷 **Dato / Trivia de Argentina:**\n${ARG_TRIVIA[safeSeed % ARG_TRIVIA.length]}`,
      quickOptions: [
        { id: 'ex_triv2', label: 'Otro dato', query: 'dame otra trivia' },
        { id: 'ex_trips', label: 'Ver salidas', query: '¿Cuáles son las próximas salidas?' },
      ],
    };
  }

  if (/(verdadero o falso|v o f)/.test(q)) {
    return {
      mood: 'curious',
      message: TRUE_FALSE[safeSeed % TRUE_FALSE.length],
      quickOptions: [
        { id: 'ex_vf2', label: 'Otro V o F', query: 'otro verdadero o falso' },
        { id: 'ex_quiz', label: 'Quiz Viajero', query: 'quiz viajero' },
      ],
    };
  }

  if (/(frase motivadora|inspirame|frase de viaje|frase viajera)/.test(q)) {
    return {
      mood: 'love',
      message: MOTIVATIONAL_QUOTES[safeSeed % MOTIVATIONAL_QUOTES.length],
      quickOptions: [{ id: 'ex_surp', label: '¡Sorprendeme!', query: '¡Sorprendeme con un viaje!' }],
    };
  }

  if (/(excusa|pedir dias|no quiero ir a trabajar|zafar del laburo)/.test(q)) {
    return {
      mood: 'laughing',
      message: `😂 **Excusa oficial (usar bajo tu propio riesgo):**\n${WORK_EXCUSES[safeSeed % WORK_EXCUSES.length]}`,
      quickOptions: [{ id: 'ex_exc2', label: 'Otra excusa', query: 'dame otra excusa para viajar' }],
    };
  }

  if (/(juego.*micro|juegos para el viaje|aburrido en el micro|musica.*viaje|podcast)/.test(q)) {
    return {
      mood: 'dancing',
      message: BUS_GAMES[safeSeed % BUS_GAMES.length],
      quickOptions: [{ id: 'ex_jokeb', label: 'Un chiste', query: 'contame un chiste' }],
    };
  }

  if (/(como ahorro|tips para ahorrar|juntar plata.*viaj)/.test(q)) {
    return {
      mood: 'proud',
      message: '🐷 **Tips de Vali para viajar sin sufrir:**\n• Congelá tu lugar con la **seña del 30%** y pagá el resto de a poco.\n• Elegí **temporada baja** o escapadas de miniturismo.\n• Evitá 2 cafés/delivery por semana y separalos en una "cajita de vacaciones". ¡Junta una banda!',
      quickOptions: [{ id: 'ex_eco', label: 'Ver más económicos', query: 'cuales son los viajes mas economicos' }],
    };
  }

  if (/(cuanto falta para mi viaje|cuenta regresiva)/.test(q)) {
    const cd = formatCountdown(upcomingTripDate);
    if (cd && upcomingTripDestination) {
      return {
        mood: 'celebrating',
        message: `⏳ **Tu cuenta regresiva a ${upcomingTripDestination}:**\n${cd}`,
        links: [{ text: 'Ver Mis Viajes', url: '/profile/my-trips', icon: 'map' }],
      };
    }
    return {
      mood: 'curious',
      message: 'Todavía no veo un viaje próximo cargado en tu cuenta. ¡Entrá a **Mis Viajes** o reservá tu próxima escapada así arrancamos la cuenta regresiva! ⏳',
      links: [{ text: 'Ver salidas', url: '/tours', icon: 'map' }],
    };
  }

  // Zodiac destination picker
  for (const signKey of Object.keys(ZODIAC_PICKS)) {
    if (new RegExp(`\\b${signKey}\\b`).test(q)) {
      return {
        mood: 'dancing',
        message: `🔮 **Tu destino ideal según tu signo:**\n${ZODIAC_PICKS[signKey]}`,
        quickOptions: [{ id: 'ex_z_t', label: 'Ver salidas reales', query: '¿Cuáles son las próximas salidas?' }],
      };
    }
  }
  if (/(horoscopo|signo.*viaje|segun mi signo)/.test(q)) {
    return {
      mood: 'curious',
      message: '🔮 Decime tu **signo del zodíaco** (ej: *"soy Leo"*, *"Aries"*, *"Piscis"*) y te digo qué destino combina con tu energía viajera.',
    };
  }

  // Simple installment calculator ("cuotas de 300000", "300 mil en 6 cuotas")
  const instMatch = q.match(/(\d{2,3}(?:[.,]\d{3})+|\d{2,7})\s*(mil|k)?\s*(?:en\s*)?(3|6|12)?\s*cuotas/);
  if (instMatch) {
    const rawNum = Number(instMatch[1].replace(/[.,]/g, ''));
    const total = instMatch[2] ? rawNum * 1000 : rawNum < 1000 ? rawNum * 1000 : rawNum;
    if (Number.isFinite(total) && total >= 10_000) {
      const sena = Math.round(total * 0.3);
      const rest = total - sena;
      return {
        mood: 'helpful',
        message:
          `🧮 **Simulación orientativa para $${total.toLocaleString('es-AR')}:**\n` +
          `• **Seña (30%):** $${sena.toLocaleString('es-AR')}\n` +
          `• **Saldo en 3 cuotas ref.:** ~$${Math.round(rest / 3).toLocaleString('es-AR')} c/u\n` +
          `• **Saldo en 6 cuotas ref.:** ~$${Math.round(rest / 6).toLocaleString('es-AR')} c/u\n` +
          `*(Valores sin interés bancario — confirmá financiación exacta con un asesor).*`,
        quickOptions: [{ id: 'ex_calc_a', label: 'Hablar con asesor', query: 'quiero hablar con un asesor' }],
      };
    }
  }

  // --- I. Smart Sales Objection Handling ---
  if (/(esta caro|muy caro|no me alcanza|no llego con la plata)/.test(q)) {
    return {
      mood: 'helpful',
      message: 'Te entiendo re bien, ¡el bolsillo hoy se cuida! 💡 Acordate que **no hace falta pagar todo junto**: podés congelar tu lugar con seña e ir cancelando el saldo en cuotas. También te puedo mostrar las opciones más económicas.',
      quickOptions: [
        { id: 'ex_ob1', label: 'Ver más económicos', query: 'cuales son los viajes mas economicos' },
        { id: 'ex_ob2', label: 'Hablar con asesor', query: 'quiero hablar con un asesor' },
      ],
    };
  }
  if (/(lo tengo que pensar|lo hablo con mi pareja|consultarlo con|consultar con la familia)/.test(q)) {
    return {
      mood: 'helpful',
      message: '¡Obvio, tomátelo tranqui! Si querés, decime el destino y cuántas personas son y te armo un **resumen listo para reenviar por WhatsApp** a tu pareja o familia. 📱',
      quickOptions: [{ id: 'ex_ob_q', label: 'Cotizar para 2', query: 'somos 2 para mi proximo viaje' }],
    };
  }
  if (/(miedo.*reservar|me da cosa pagar|reservar por internet|por que.*agencia|conviene agencia|lista de espera|se agoto|fechas nuevas)/.test(q)) {
    return {
      mood: 'proud',
      message:
        '🛡️ **Viajar con agencia tiene sus ventajas:** precio grupal, coordinador acompañando todo el viaje, asistencia y **cero estrés organizando**. Si preferís reservar acompañado/a o anotarte en lista de espera cuando un viaje se agota, escribile directo a un asesor.',
      quickOptions: [{ id: 'ex_ob_a', label: 'Hablar con asesor', query: 'quiero hablar con un asesor' }],
    };
  }

  // --- J. Wardrobe / Hide / Letter-Heist Help ---
  if (/(traje|atuendo|ropa|disfraz|vestir|vestidor)/.test(q)) {
    return {
      mood: 'excited',
      message: '👗 **¡Tengo +25 trajes nuevos!** Tocá la pestaña **Trajes** abajo para cambiarme: los **5 iniciales son gratis** para todos, los invitados ven el resto bloqueados, quienes crean cuenta van desbloqueando con sellos/XP… ¡y si me cambiás muy rápido te hago un **tornado de ropa**! 🌪️',
    };
  }

  return null;
}
