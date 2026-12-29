import type { Tour } from "./types";
import type { ValiMood } from "./client-experience-utils";

export interface ValiNeuralQuickOption {
  id: string;
  label: string;
  query: string;
}

export type ValiConfidenceLevel = "high" | "medium" | "low";

export interface ValiNeuralReply {
  message: string;
  mood: ValiMood;
  topicId: string;
  confidence: number;
  confidenceLevel?: ValiConfidenceLevel;
  needsClarification?: boolean;
  activatedNeurons?: string[];
  tours?: Tour[];
  quickOptions?: ValiNeuralQuickOption[];
}

export interface ValiNeuralPreferences {
  paxCount?: number;
  budget?: number;
  climate?: string;
  month?: string;
}

export interface ValiNeuralMemory {
  turns: Array<{ role: "user" | "vali"; text: string; topicId?: string }>;
  lastTopicId: string | null;
  activeTopicLabel: string | null;
  lastDestination: string | null;
  preferences: ValiNeuralPreferences;
  activeGame:
    | { type: "riddle"; index: number; answerTerms: string[]; answerLabel: string }
    | { type: "trivia"; index: number; answerTerms: string[]; answerLabel: string }
    | null;
  recentReplyKeys: string[];
}

const DEFAULT_MEMORY: ValiNeuralMemory = {
  turns: [],
  lastTopicId: null,
  activeTopicLabel: null,
  lastDestination: null,
  preferences: {},
  activeGame: null,
  recentReplyKeys: [],
};

export function getValiNeuralMemory(): ValiNeuralMemory {
  return DEFAULT_MEMORY;
}

export function resetValiNeuralMemory(): void {
  DEFAULT_MEMORY.turns = [];
  DEFAULT_MEMORY.lastTopicId = null;
  DEFAULT_MEMORY.activeTopicLabel = null;
  DEFAULT_MEMORY.lastDestination = null;
  DEFAULT_MEMORY.preferences = {};
  DEFAULT_MEMORY.activeGame = null;
  DEFAULT_MEMORY.recentReplyKeys = [];
}

export function rememberValiDestination(destination: string): void {
  const clean = (destination || "").trim();
  if (clean) {
    DEFAULT_MEMORY.lastDestination = clean;
  }
}

function stripAccents(text: string): string {
  return (text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

const SLANG_REPLACEMENTS: ReadonlyArray<[RegExp, string]> = [
  [/\bholiwi+s?\b/g, "hola"],
  [/\bholi+s?\b/g, "hola"],
  [/\bholu+s?\b/g, "hola"],
  [/\bwena+s+\b/g, "buenas"],
  [/\bbuena+s+\b/g, "buenas"],
  [/\bhe+y+\b/g, "hola"],
  [/\bq\s+onda\b/g, "que onda"],
  [/\bq\s+tal\b/g, "que tal"],
  [/\bxq\b/g, "porque"],
  [/\bpq\b/g, "porque"],
  [/\bporq\b/g, "porque"],
  [/\bxfa\b/g, "por favor"],
  [/\bplis+\b/g, "por favor"],
  [/\bplz\b/g, "por favor"],
  [/\btmb\b/g, "tambien"],
  [/\btb\b/g, "tambien"],
  [/\bcunto\b/g, "cuanto"],
  [/\bcuant\b/g, "cuanto"],
  [/\bbarilcohe\b/g, "bariloche"],
  [/\bbariloxe\b/g, "bariloche"],
  [/\bcatarats\b/g, "cataratas"],
  [/\brezerba\b/g, "reserva"],
  [/\brezerva\b/g, "reserva"],
  [/\btrjeta\b/g, "tarjeta"],
  [/\bpagr\b/g, "pagar"],
  [/\bbondi\b/g, "micro"],
  [/\bcolectivo\b/g, "micro"],
  [/\bguita\b/g, "plata"],
  [/\bmangos\b/g, "plata"],
  [/\blaburo\b/g, "trabajo"],
  [/\blaburando\b/g, "trabajando"],
  [/\bfinde\b/g, "fin de semana"],
  [/\bvacas\b/g, "vacaciones"],
  [/\bpiola\b/g, "genial"],
  [/\bjoya\b/g, "genial"],
  [/\bcopado\b/g, "genial"],
  [/\bde\s+una\b/g, "dale"],
  [/\bposta\b/g, "en serio"],
  [/\bgrax\b/g, "gracias"],
  [/\bgrs\b/g, "gracias"],
  [/\btoy\b/g, "estoy"],
  [/\btengo\s+sueño\b/g, "tengo sueno"],
  [/\bcuotitas\b/g, "cuotas"],
  [/\beconomico\b/g, "barato"],
  [/\beconomica\b/g, "barato"],
];

/**
 * Normalizes stretched letters (holaaaa -> hola), Argentine slang, and common chat typos.
 */
export function normalizeArgentineSlang(raw: string): string {
  let out = stripAccents(raw).trim();
  // Collapse 3+ repeated letters into 1 (holaaaaa -> hola, siiiii -> si)
  out = out.replace(/([a-z])\1{2,}/g, "$1");
  // Normalize laugh bursts
  out = out.replace(/\b(ha|ja|je|he){2,}[a-z]?\b/g, "jajaja");
  for (const [pattern, replacement] of SLANG_REPLACEMENTS) {
    out = out.replace(pattern, replacement);
  }
  return out.replace(/\s+/g, " ").trim();
}

function stemSpanish(word: string): string {
  const clean = stripAccents(word).replace(/[^a-z0-9]/g, "");
  if (clean.length <= 4) return clean;
  return clean.replace(
    /(aciones|amiento|imiento|idades|mente|ando|iendo|aron|ieron|aste|iste|aban|ian|idad|anza|cion|sion|emos|imos|aron|itas|itos|ita|ito|as|es|os|ar|er|ir|a|e|o|s)$/,
    ""
  );
}

function buildFeatureVector(text: string): Map<string, number> {
  const norm = normalizeArgentineSlang(text).replace(/[^a-z0-9\s]/g, " ");
  const vec = new Map<string, number>();
  const add = (key: string, weight: number) => {
    vec.set(key, (vec.get(key) || 0) + weight);
  };

  const tokens = norm.split(/\s+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok.length <= 1) continue;
    add(`w:${tok}`, 2.4);
    const stem = stemSpanish(tok);
    if (stem.length >= 3) add(`s:${stem}`, 1.9);
    // Character trigrams for typo resilience
    if (tok.length >= 3) {
      const padded = `^${tok}$`;
      for (let i = 0; i <= padded.length - 3; i++) {
        add(`t:${padded.slice(i, i + 3)}`, 0.42);
      }
    }
  }
  return vec;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const v of a.values()) normA += v * v;
  for (const v of b.values()) normB += v * v;
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  const [small, big] = a.size < b.size ? [a, b] : [b, a];
  for (const [k, v] of small.entries()) {
    const bv = big.get(k);
    if (bv !== undefined) dot += v * bv;
  }
  return dot / denom;
}

function pickRotating<T>(items: readonly T[], keyPrefix: string, seed: number, memory: ValiNeuralMemory): T {
  if (items.length === 1) return items[0];
  const recent = new Set(memory.recentReplyKeys);
  for (let offset = 0; offset < items.length; offset++) {
    const idx = Math.abs(seed + offset) % items.length;
    const key = `${keyPrefix}:${idx}`;
    if (!recent.has(key)) {
      memory.recentReplyKeys.push(key);
      if (memory.recentReplyKeys.length > 18) {
        memory.recentReplyKeys.splice(0, memory.recentReplyKeys.length - 18);
      }
      return items[idx];
    }
  }
  return items[Math.abs(seed) % items.length];
}

const EMOJI_REACTIONS: ReadonlyArray<{ test: RegExp; mood: ValiMood; replies: readonly string[]; topicId: string }> = [
  {
    test: /[😂🤣😆😹]/,
    mood: "rofl",
    topicId: "emoji_laugh",
    replies: [
      "¡JAJAJA me encanta cuando te tentás así! Contame qué nos reímos 😂",
      "¡Ayyy no puedo parar de reír yo también! 🤣 ¿Querés otro chiste o seguimos planeando?",
    ],
  },
  {
    test: /[😢😭😔💔🥺]/,
    mood: "shy",
    topicId: "emoji_sad",
    replies: [
      "Uh, te mando un abrazo enorme de valija viajera 🫂. ¿Querés charlar, un chiste malo o soñar con un viaje lindo?",
      "Arriba ese ánimo 💙. Si necesitás distraerte un rato, acá estoy para charlar o tirarte una adivinanza.",
    ],
  },
  {
    test: /[🔥🚀💯⚡]/,
    mood: "applause",
    topicId: "emoji_fire",
    replies: [
      "¡ESA ES LA ACTITUD! 🔥 Cuando hay tanta buena onda, toca armar valija y salir.",
      "¡Puro fuego viajero! 🚀 ¿Te tiro el viaje más épico del catálogo?",
    ],
  },
  {
    test: /[❤♥😍🥰😘💕]/,
    mood: "love",
    topicId: "emoji_love",
    replies: [
      "¡Awwwww me hacés poner la lona rosada de la emoción! 💖 Gracias por la buena onda.",
      "¡Yo también te quiero mucho, viajero/a! 🥰 ¿Nos vamos de aventura juntos?",
    ],
  },
  {
    test: /[😡🤬😠😤]/,
    mood: "pout",
    topicId: "emoji_angry",
    replies: [
      "Respiramos hondo… 😮‍💨 Contame qué pasó o si te puedo ayudar con algo o pasarte con un asesor.",
      "Uy, mala energía afuera 😤. Si algo salió mal con un viaje, decime y te doy una mano ya mismo.",
    ],
  },
  {
    test: /[✈🛫🏖🏝🌊☀]/,
    mood: "surfing",
    topicId: "emoji_beach",
    replies: [
      "¡Modo playa y vacaciones activado! 🏄 ¿Querés ver nuestras próximas salidas con sol y relax?",
      "¡Ya sentí el olorcito a mar y protector solar! 🌊 Decime para qué fecha querés escaparte.",
    ],
  },
  {
    test: /[❄☃⛷🏔]/,
    mood: "skiing",
    topicId: "emoji_snow",
    replies: [
      "¡Brrr, qué lindas ganas de nieve! ⛷️ Te saco a pasear por la Patagonia o lugares fríos.",
      "¡Chocolate caliente y montaña! 🏔️ ¿Querés ver salidas de invierno?",
    ],
  },
  {
    test: /[🌧☔⛈💧]/,
    mood: "umbrella_rain",
    topicId: "emoji_rain",
    replies: [
      "¡Por suerte traje paraguas! ☂️ Día de lluvia = ideal para planear el próximo viaje con mates.",
      "Si llueve afuera, acá nos vamos mentalmente al Caribe o a las Termas 🌧️✨.",
    ],
  },
  {
    test: /[🎵🎶🎧🎤🎸]/,
    mood: "dj_beat",
    topicId: "emoji_music",
    replies: [
      "¡Subí el volumen! 🎧 Todo buen viaje en micro arranca con una playlist épica.",
      "¡Temazo! 🎶 Me puse los auriculares para musicalizar tus próximas vacaciones.",
    ],
  },
];

const GIBBERISH_REPLIES: readonly string[] = [
  "¿Se te subió el gato al teclado o estás probando si soy real? 🐱⌨️",
  "Eso sonó a contraseña de Wi-Fi de otro planeta 😂. ¡Pero acá sigo firme!",
  "¡Jajaja excelente idioma alienígena! 👽 Traducímelo en modo viajero o tirame un tema.",
  "Uy, casi descifro ese código secreto de la NASA 🕵️. ¿Probamos de nuevo?",
  "¿Te dormiste arriba del teclado? 😴 ¡Vamos de vacaciones así descansás en serio!",
  "Mmm… creo que se te escaparon las teclas 😅. Decime lo que quieras, aunque sea un chiste o un juego.",
  "¡Temazo de música electrónica! 🎧 ¿O me querías preguntar por un viaje?",
  "Acepto tu mensaje críptico con honores 😂. ¿Querés jugar a piedra, papel o tijera o ver viajes?",
];

/**
 * Detects keyboard smashes (e.g. lansddflknalksnd), repeated chars, pure numbers, punctuation, or pure emojis.
 */
export function detectGibberishOrNoise(
  raw: string,
  seed = 1,
  memory: ValiNeuralMemory = DEFAULT_MEMORY
): ValiNeuralReply | null {
  const trimmed = (raw || "").trim();
  if (!trimmed) return null;

  // Pure emojis / pictographs
  const withoutSpaces = trimmed.replace(/\s+/g, "");
  const hasLettersOrDigits = /[a-zA-Z0-9áéíóúüñÁÉÍÓÚÜÑ]/.test(withoutSpaces);
  if (!hasLettersOrDigits) {
    for (const entry of EMOJI_REACTIONS) {
      if (entry.test.test(withoutSpaces)) {
        return {
          message: pickRotating(entry.replies, entry.topicId, seed, memory),
          mood: entry.mood,
          topicId: entry.topicId,
          confidence: 0.96,
          quickOptions: [
            { id: "em_trips", label: "Ver salidas", query: "¿Cuáles son las próximas salidas?" },
            { id: "em_game", label: "Juguemos algo", query: "quiero jugar" },
          ],
        };
      }
    }
    // Pure punctuation like "???", "!!!", "..."
    if (/^[?¿]+$/.test(withoutSpaces)) {
      return {
        message: "Veo muchos signos de pregunta 🤔. ¡Preguntame lo que quieras, desde viajes hasta adivinanzas!",
        mood: "curious",
        topicId: "punct_question",
        confidence: 0.9,
      };
    }
    if (/^[!¡]+$/.test(withoutSpaces)) {
      return {
        message: "¡Wooooow cuánta emoción! 😱 Contame qué pasó o a dónde nos vamos.",
        mood: "jump_scare",
        topicId: "punct_exclaim",
        confidence: 0.9,
      };
    }
    return {
      message: pickRotating(
        [
          "¡Qué buen símbolo! 👀 Decime con palabras y me prendo en la charla.",
          "Mmm… mensaje misterioso detectado 🕵️. ¿Qué andás buscando hoy?",
        ],
        "punct_other",
        seed,
        memory
      ),
      mood: "curious",
      topicId: "punct_other",
      confidence: 0.85,
    };
  }

  // Pure numbers (avoid catching short trivia numbers if a game is active)
  if (/^\d{3,}$/.test(withoutSpaces) && !memory.activeGame) {
    return {
      message: `¿${withoutSpaces}? ¿Es un número de suerte, el presupuesto para tus vacaciones o un código secreto? 😂 Si querés calcular cuotas, escribime algo como "${withoutSpaces} / 6".`,
      mood: "curious",
      topicId: "pure_number",
      confidence: 0.88,
    };
  }

  // Keyboard smash detection on alphabetic words
  const plain = stripAccents(trimmed).toLowerCase();
  const words = plain.split(/\s+/).filter(Boolean);
  const alphaOnly = plain.replace(/[^a-z]/g, "");

  if (alphaOnly.length >= 4) {
    // Same char repeated (e.g. "jjjjjj", "aaaaaa")
    if (/^(.)\1{3,}$/.test(alphaOnly)) {
      return {
        message: pickRotating(
          [
            "¿Se te trabó el dedo en esa tecla o te estás tentando de la risa? 😂",
            "¡Buen solo de una sola tecla! 🎹 Contame qué onda o decime un tema.",
          ],
          "repeat_char",
          seed,
          memory
        ),
        mood: "rofl",
        topicId: "repeat_char",
        confidence: 0.95,
      };
    }

    // Classic keyboard rows
    if (/(asdf|sdfg|dfgh|fghj|ghjk|hjkl|qwer|wert|erty|zxcv|xcvb|cvbn|lkjh|kjhg)/.test(alphaOnly)) {
      return {
        message: pickRotating(GIBBERISH_REPLIES, "gibberish", seed, memory),
        mood: "jump_scare",
        topicId: "gibberish",
        confidence: 0.97,
      };
    }

    // Long consonant runs (e.g. "lansddflknalksnd" -> "nsddflkn") or ultra-low vowel ratio
    const isSingleSmash =
      words.length <= 2 &&
      words.some((w) => {
        const cleanW = w.replace(/[^a-z]/g, "");
        if (cleanW.length < 7) return false;
        const vowels = (cleanW.match(/[aeiou]/g) || []).length;
        const hasConsonantRun = /[bcdfghjklmnpqrstvwxyz]{5,}/.test(cleanW);
        return hasConsonantRun || vowels / cleanW.length < 0.18;
      });

    if (isSingleSmash) {
      return {
        message: pickRotating(GIBBERISH_REPLIES, "gibberish", seed, memory),
        mood: "rofl",
        topicId: "gibberish",
        confidence: 0.96,
        quickOptions: [
          { id: "gb_joke", label: "Contame un chiste", query: "contame un chiste" },
          { id: "gb_game", label: "Tirar dado", query: "tira un dado" },
          { id: "gb_trips", label: "Ver viajes", query: "¿Cuáles son las próximas salidas?" },
        ],
      };
    }
  }

  return null;
}

/**
 * Safe regex-based calculator (zero eval/Function). Supports +, -, *, x, /, and "P% de N".
 */
export function tryEvaluateMathExpression(raw: string): ValiNeuralReply | null {
  const clean = stripAccents(raw)
    .replace(/,/g, ".")
    .replace(/\$/g, "")
    .trim();

  // Percentage: "30% de 280000"
  const pctMatch = clean.match(
    /(?:cuanto es\s+|calcular\s+|calculame\s+)?(\d+(?:\.\d+)?)\s*%\s*(?:de|del)\s*(\d+(?:\.\d+)?)/
  );
  if (pctMatch) {
    const pct = Number(pctMatch[1]);
    const base = Number(pctMatch[2]);
    if (Number.isFinite(pct) && Number.isFinite(base)) {
      const result = (pct / 100) * base;
      const fmt = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
      const extra =
        Math.abs(pct - 30) < 0.01 && base >= 10000
          ? `\n\n💡 Justo el **30%** es la seña típica para asegurar tu lugar en muchos viajes grupales.`
          : "";
      return {
        message: `🧮 El **${fmt.format(pct)}%** de **${fmt.format(base)}** es **${fmt.format(result)}**.${extra}`,
        mood: "thinking",
        topicId: "math_calc",
        confidence: 0.99,
      };
    }
  }

  // Binary op: "450000 / 6" or "cuanto es 12500 x 3"
  const opMatch = clean.match(
    /^(?:cuanto\s+(?:es|da|seria)\s+|calcula(?:me)?\s+)?(-?\d+(?:\.\d+)?)\s*([+\-*/xX×÷])\s*(-?\d+(?:\.\d+)?)\s*\??$/
  );
  if (opMatch) {
    const a = Number(opMatch[1]);
    const op = opMatch[2].toLowerCase();
    const b = Number(opMatch[3]);
    if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
    if ((op === "/" || op === "÷") && b === 0) {
      return {
        message: "🤯 ¡Dividir por cero hace explotar mis rueditas! Probá con otro número.",
        mood: "jump_scare",
        topicId: "math_calc",
        confidence: 0.99,
      };
    }
    let result = 0;
    let symbol = op;
    if (op === "+") result = a + b;
    else if (op === "-") result = a - b;
    else if (op === "*" || op === "x" || op === "×") {
      result = a * b;
      symbol = "×";
    } else if (op === "/" || op === "÷") {
      result = a / b;
      symbol = "÷";
    }
    const fmt = new Intl.NumberFormat("es-AR", { maximumFractionDigits: 2 });
    return {
      message: `🧮 **${fmt.format(a)} ${symbol} ${fmt.format(b)} = ${fmt.format(result)}**.\n\nSi estás sacando cuentas de cuotas o señas para un viaje, ¡te ayudo a ver qué salidas hay!`,
      mood: "proud",
      topicId: "math_calc",
      confidence: 0.99,
    };
  }

  return null;
}

const RIDDLES: ReadonlyArray<{ q: string; answerTerms: string[]; answerLabel: string; hint: string }> = [
  { q: "Tengo cataratas gigantes en medio de la selva y comparto frontera con Brasil. ¿Qué destino soy?", answerTerms: ["iguazu", "cataratas", "misiones"], answerLabel: "Cataratas del Iguazú", hint: "Queda en Misiones 🌿." },
  { q: "Me conocen como la ciudad del chocolate, la nieve y los lagos del sur. ¿Quién soy?", answerTerms: ["bariloche", "brc"], answerLabel: "Bariloche", hint: "En Río Negro, Patagonia 🍫." },
  { q: "Soy la tierra del vino, la montaña más alta de América y las acequias. ¿Quién soy?", answerTerms: ["mendoza", "mdz"], answerLabel: "Mendoza", hint: "Ahí está el Aconcagua 🍷." },
  { q: "En verano me llenan de teatros, alfajores y un reloj cucú gigante. ¿Quién soy?", answerTerms: ["carlos paz", "villa carlos paz", "cordoba"], answerLabel: "Villa Carlos Paz", hint: "En las sierras de Córdoba ⏰." },
  { q: "Tengo playas, lobos marinos, casino y churros famosos en la costa bonaerense. ¿Quién soy?", answerTerms: ["mar del plata", "mardel", "mdq"], answerLabel: "Mar del Plata", hint: "La Feliz 🌊." },
  { q: "Me llaman 'La Linda', tengo peñas, empanadas y cerros de colores en el norte. ¿Quién soy?", answerTerms: ["salta"], answerLabel: "Salta", hint: "Vecina de Jujuy 🎶." },
  { q: "Tengo un cerro de siete colores que parece pintado a mano. ¿Qué pueblo soy?", answerTerms: ["purmamarca", "jujuy"], answerLabel: "Purmamarca (Jujuy)", hint: "En la Quebrada de Humahuaca 🏔️." },
  { q: "Soy un glaciar celeste que hace ruido cuando caen bloques gigantes al lago. ¿Cuál soy?", answerTerms: ["perito moreno", "calafate"], answerLabel: "Glaciar Perito Moreno", hint: "En El Calafate, Santa Cruz ❄️." },
  { q: "Soy la ciudad más austral del mundo, famosa por el tren del fin del mundo. ¿Quién soy?", answerTerms: ["ushuaia", "tierra del fuego"], answerLabel: "Ushuaia", hint: "Capital de Tierra del Fuego 🐧." },
  { q: "Tengo un obelisco enorme, tango, cafés históricos y pizza al corte. ¿Qué ciudad soy?", answerTerms: ["buenos aires", "caba", "capital"], answerLabel: "Buenos Aires", hint: "Nuestra querida capital 🌹." },
  { q: "Soy famosa por mis aguas calentitas para relajarse en Entre Ríos. ¿Qué soy?", answerTerms: ["termas", "colon", "federacion", "entre rios"], answerLabel: "Las Termas de Entre Ríos", hint: "Colón / Federación ♨️." },
  { q: "Tengo un Cristo gigante con los brazos abiertos sobre el mar y mucho samba. ¿Qué ciudad soy?", answerTerms: ["rio", "rio de janeiro", "brasil"], answerLabel: "Río de Janeiro", hint: "Brasil 🏖️." },
];

const TRIVIA_QUESTIONS: ReadonlyArray<{ q: string; answerTerms: string[]; answerLabel: string }> = [
  { q: "🧠 Trivia: ¿Cuál es la montaña más alta de Argentina y de América?", answerTerms: ["aconcagua"], answerLabel: "El Aconcagua (6.961 m, Mendoza)" },
  { q: "🧠 Trivia: ¿En qué provincia están las Cataratas del Iguazú?", answerTerms: ["misiones"], answerLabel: "Misiones" },
  { q: "🧠 Trivia: ¿Cuál es la capital de Córdoba?", answerTerms: ["cordoba"], answerLabel: "Córdoba Capital" },
  { q: "🧠 Trivia: ¿Qué ciudad es conocida como 'La Feliz'?", answerTerms: ["mar del plata", "mardel", "mdq"], answerLabel: "Mar del Plata" },
  { q: "🧠 Trivia: ¿Cuántas provincias tiene Argentina (sin contar CABA)?", answerTerms: ["23", "veintitres"], answerLabel: "23 provincias" },
  { q: "🧠 Trivia: ¿En qué provincia queda Bariloche?", answerTerms: ["rio negro"], answerLabel: "Río Negro" },
  { q: "🧠 Trivia: ¿En qué país está Machu Picchu?", answerTerms: ["peru"], answerLabel: "Perú" },
  { q: "🧠 Trivia: ¿Qué provincia es famosa por el vino Malbec?", answerTerms: ["mendoza"], answerLabel: "Mendoza" },
  { q: "🧠 Trivia: ¿Cuál es el glaciar más famoso de El Calafate?", answerTerms: ["perito moreno"], answerLabel: "Glaciar Perito Moreno" },
  { q: "🧠 Trivia: ¿En qué provincia está el Cerro de los Siete Colores?", answerTerms: ["jujuy"], answerLabel: "Jujuy" },
  { q: "🧠 Trivia: ¿Qué país limita con Argentina al oeste a lo largo de la Cordillera?", answerTerms: ["chile"], answerLabel: "Chile" },
  { q: "🧠 Trivia: ¿Cuál es la capital de Uruguay?", answerTerms: ["montevideo"], answerLabel: "Montevideo" },
  { q: "🧠 Trivia: ¿Qué bebida típica se toma con bombilla en Argentina?", answerTerms: ["mate"], answerLabel: "El mate" },
  { q: "🧠 Trivia: ¿En qué ciudad está el famoso Reloj Cucú?", answerTerms: ["carlos paz", "villa carlos paz"], answerLabel: "Villa Carlos Paz" },
  { q: "🧠 Trivia: ¿Qué continente tiene la mayor cantidad de países?", answerTerms: ["africa"], answerLabel: "África (54 países)" },
];

export function tryHandleUtilitiesAndGames(input: {
  rawQuery: string;
  normalizedQuery: string;
  tours?: Tour[];
  seed?: number;
  memory?: ValiNeuralMemory;
}): ValiNeuralReply | null {
  const { rawQuery, normalizedQuery: q, tours = [], seed = 1 } = input;
  const memory = input.memory ?? DEFAULT_MEMORY;

  // Check active riddle or trivia answer first!
  if (memory.activeGame) {
    if (/(me rindo|no se|ni idea|respuesta|solucion|cual es|pista)/.test(q)) {
      const game = memory.activeGame;
      if (q.includes("pista") && game.type === "riddle") {
        return {
          message: `💡 Pista: ${RIDDLES[game.index].hint} ¿Ahora sí lo sacás?`,
          mood: "curious",
          topicId: "game_hint",
          confidence: 0.99,
        };
      }
      memory.activeGame = null;
      return {
        message: `¡Era **${game.answerLabel}**! 😄 ¿Querés que te tire otra?`,
        mood: "laughing",
        topicId: "game_reveal",
        confidence: 0.99,
        quickOptions: [
          { id: "gm_riddle", label: "Otra adivinanza", query: "otra adivinanza" },
          { id: "gm_trivia", label: "Una trivia", query: "tirame una trivia" },
        ],
      };
    }
    const matched = memory.activeGame.answerTerms.some((term) => q.includes(term));
    if (matched) {
      const answerLabel = memory.activeGame.answerLabel;
      memory.activeGame = null;
      return {
        message: `🎉 ¡¡SÍ, CORRECTO!! Era **${answerLabel}** 👏. ¡Sos crack de la geografía viajera!`,
        mood: "applause",
        topicId: "game_win",
        confidence: 0.99,
        quickOptions: [
          { id: "gm_next", label: "Otra adivinanza", query: "otra adivinanza" },
          { id: "gm_trivia2", label: "Una trivia", query: "tirame una trivia" },
        ],
      };
    }
  }

  // Date / time / weekend / seasons (Argentina time)
  if (/(que dia es hoy|fecha de hoy|que hora es|cuanto falta para el finde|cuando es el finde|estacion del ano|vacaciones de invierno|vacaciones de verano)/.test(q)) {
    const now = new Date();
    const dateFmt = new Intl.DateTimeFormat("es-AR", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
      timeZone: "America/Argentina/Buenos_Aires",
    }).format(now);
    const timeFmt = new Intl.DateTimeFormat("es-AR", {
      hour: "2-digit",
      minute: "2-digit",
      timeZone: "America/Argentina/Buenos_Aires",
    }).format(now);
    const dayOfWeek = now.getDay(); // 0 sun .. 6 sat
    const daysToFri = dayOfWeek === 0 || dayOfWeek === 6 ? 0 : Math.max(0, 5 - dayOfWeek);
    if (q.includes("vacaciones de invierno")) {
      return {
        message: "❄️ Las vacaciones de invierno en Argentina suelen caer en las **últimas 2 semanas de julio** (varía unos días según provincia). ¡Es temporada ideal para nieve o termas!",
        mood: "skiing",
        topicId: "date_util",
        confidence: 0.95,
      };
    }
    if (q.includes("vacaciones de verano")) {
      return {
        message: "☀️ Las vacaciones de verano arrancan fuerte desde **diciembre hasta febrero**, con pico en enero. ¡Conviene señar antes para congelar precio!",
        mood: "surfing",
        topicId: "date_util",
        confidence: 0.95,
      };
    }
    if (q.includes("finde") || q.includes("fin de semana")) {
      const msg =
        daysToFri === 0
          ? "🎉 ¡YA ES FINDE! ¿Escapada express o siesta legendaria?"
          : `📅 Faltan **${daysToFri} ${daysToFri === 1 ? "día" : "días"}** para el viernes. ¡Ya casi podés activar modo descanso!`;
      return {
        message: msg,
        mood: daysToFri === 0 ? "dancing" : "excited",
        topicId: "date_util",
        confidence: 0.96,
      };
    }
    return {
      message: `🕒 Hoy es **${dateFmt}** y en Argentina son las **${timeFmt} hs**. ¡Buen momento para planear tu próxima aventura!`,
      mood: "helpful",
      topicId: "date_util",
      confidence: 0.97,
    };
  }

  // Rock-Paper-Scissors
  if (/(piedra|papel|tijera)/.test(q) && (q.includes("jug") || /^(piedra|papel|tijera)[!?.]*$/.test(q))) {
    const userMove = q.includes("piedra") ? "piedra" : q.includes("papel") ? "papel" : "tijera";
    const moves: Array<"piedra" | "papel" | "tijera"> = ["piedra", "papel", "tijera"];
    const emoji: Record<string, string> = { piedra: "🪨", papel: "📄", tijera: "✂️" };
    const valiMove = moves[Math.abs(seed + userMove.length) % 3];
    const outcome =
      userMove === valiMove
        ? "¡Empate! Tenemos telepatía cerebral 🤝"
        : (userMove === "piedra" && valiMove === "tijera") ||
            (userMove === "papel" && valiMove === "piedra") ||
            (userMove === "tijera" && valiMove === "papel")
          ? "¡Me ganaste! Te merecés un aplauso y unas vacaciones 👏🎉"
          : "¡Gané yo! Una revancha o me pagás un mate 😜";
    return {
      message: `Vos: ${emoji[userMove]} **${userMove}** · Yo: ${emoji[valiMove]} **${valiMove}**.\n\n${outcome}`,
      mood: outcome.includes("ganaste") ? "applause" : outcome.includes("Gané") ? "proud" : "surprised",
      topicId: "game_rps",
      confidence: 0.98,
      quickOptions: [
        { id: "rps_1", label: "🪨 Piedra", query: "piedra" },
        { id: "rps_2", label: "📄 Papel", query: "papel" },
        { id: "rps_3", label: "✂️ Tijera", query: "tijera" },
      ],
    };
  }

  // Dice roll
  if (/(tira.*dado|lanza.*dado|numero al azar|un dado|dado virtual)/.test(q)) {
    const roll = (Math.abs(seed * 7 + q.length * 3) % 6) + 1;
    return {
      message: `🎲 ¡Tiré el dado y salió un **${roll}**! ${roll === 6 ? "¡Seis! Suerte de viajero VIP 🌟" : "¿Tiramos otra vez?"}`,
      mood: roll === 6 ? "applause" : "excited",
      topicId: "game_dice",
      confidence: 0.98,
    };
  }

  // Coin flip
  if (/(cara o cruz|cara o ceca|tira.*moneda|lanza.*moneda)/.test(q)) {
    const side = Math.abs(seed + q.length) % 2 === 0 ? "CARA" : "CRUZ";
    return {
      message: `🪙 ¡La moneda cayó en **${side}**! ¿Te sirvió para decidir tu destino?`,
      mood: "magic_trick",
      topicId: "game_coin",
      confidence: 0.98,
    };
  }

  // Random destination roulette
  if (/(ruleta|destino al azar|elegime un viaje|sorprendeme con un viaje|a donde me recomendas ir al azar)/.test(q)) {
    const publicTours = tours.filter((t) => t.isPublic);
    if (publicTours.length > 0) {
      const pick = publicTours[Math.abs(seed) % publicTours.length];
      memory.lastDestination = pick.destination;
      return {
        message: `🎰 ¡La ruleta giró y te tocó **${pick.destination}**! Mirá la tarjeta acá abajo 👇`,
        mood: "magic_trick",
        topicId: "game_roulette",
        confidence: 0.97,
        tours: [pick],
      };
    }
    const classic = ["Bariloche", "Cataratas del Iguazú", "Mendoza", "Salta y Jujuy", "Termas de Colón", "Merlo"];
    const pick = classic[Math.abs(seed) % classic.length];
    return {
      message: `🎰 ¡La ruleta giró y te tocó **${pick}**! ¿Te gusta la idea?`,
      mood: "paper_plane",
      topicId: "game_roulette",
      confidence: 0.94,
    };
  }

  // Start riddle
  if (/(adivinanza|acertijo|otra adivinanza)/.test(q)) {
    const idx = Math.abs(seed + memory.turns.length) % RIDDLES.length;
    const riddle = RIDDLES[idx];
    memory.activeGame = {
      type: "riddle",
      index: idx,
      answerTerms: riddle.answerTerms,
      answerLabel: riddle.answerLabel,
    };
    return {
      message: `🧩 **Adivinanza viajera:**\n${riddle.q}\n\n*(Escribime el destino o poné "pista" si querés ayuda)*`,
      mood: "thinking",
      topicId: "game_riddle",
      confidence: 0.98,
      quickOptions: [
        { id: "rd_hint", label: "Dame una pista", query: "pista" },
        { id: "rd_give", label: "Me rindo", query: "me rindo" },
      ],
    };
  }

  // Start trivia
  if (/(trivia|quiz|pregunta de cultura|preguntame algo)/.test(q)) {
    const idx = Math.abs(seed + memory.turns.length * 3) % TRIVIA_QUESTIONS.length;
    const trivia = TRIVIA_QUESTIONS[idx];
    memory.activeGame = {
      type: "trivia",
      index: idx,
      answerTerms: trivia.answerTerms,
      answerLabel: trivia.answerLabel,
    };
    return {
      message: `${trivia.q}\n\n*(Respondé directo o poné "me rindo")*`,
      mood: "map_check",
      topicId: "game_trivia",
      confidence: 0.98,
      quickOptions: [{ id: "tr_give", label: "Ver respuesta", query: "me rindo" }],
    };
  }

  // Game menu
  if (/(quiero jugar|juguemos|algo para hacer|me aburro|estoy aburrido|estoy aburrida)/.test(q)) {
    return {
      message: "🎮 ¡SÍ, JUGUEMOS! Elegí qué querés hacer para pasar el rato:",
      mood: "dj_beat",
      topicId: "game_menu",
      confidence: 0.95,
      quickOptions: [
        { id: "gm_1", label: "🧩 Adivinanza", query: "adivinanza" },
        { id: "gm_2", label: "🧠 Trivia", query: "trivia" },
        { id: "gm_3", label: "🪨 Piedra Papel Tijera", query: "jugar piedra" },
        { id: "gm_4", label: "🎲 Tirar dado", query: "tira un dado" },
      ],
    };
  }

  return null;
}

interface NeuronNode {
  id: string;
  phrases: string[];
  links: Array<{ id: string; weight: number }>;
  mood: ValiMood;
  replies: string[];
  suggestTourFilter?: "snow" | "beach" | "budget" | "any";
}

const NEURON_NETWORK: readonly NeuronNode[] = [
  {
    id: "greeting",
    phrases: ["hola", "buenas", "buen dia", "buenas tardes", "buenas noches", "que onda", "que tal", "saludos", "holis", "holiwis", "ey"],
    links: [{ id: "mood_happy", weight: 0.3 }],
    mood: "waving",
    replies: [
      "¡Holaaaa! Qué alegría verte por acá 👋. ¿Planeamos un viaje, charlamos o jugamos a algo?",
      "¡Holiwis! Acá Vali, lista en sus rueditas ✨. ¿Qué onda hoy?",
      "¡Buenas! Todo piola por acá. Contame qué necesitás o tirame cualquier pregunta.",
    ],
  },
  {
    id: "farewell",
    phrases: ["chau", "adios", "nos vemos", "hasta luego", "me voy", "bye", "hasta manana", "que descanses"],
    links: [{ id: "thanks", weight: 0.3 }],
    mood: "paper_plane",
    replies: [
      "¡Chauuu! Que tengas un día hermoso ✈️. Cuando quieras volver a soñar un viaje, acá te espero.",
      "¡Nos vemos! Llevate un abrazo viajero y no te olvides de hidratarte 👋.",
    ],
  },
  {
    id: "thanks",
    phrases: ["gracias", "muchas gracias", "te agradezco", "sos un genio", "sos una genia", "sos lo mas", "capo", "crack", "idolo", "idola"],
    links: [{ id: "mood_happy", weight: 0.35 }],
    mood: "applause",
    replies: [
      "¡De nada! Me hacés brillar los cierres de la emoción 🥰👏.",
      "¡Un placer enorme! Acá estoy las 24 hs con mate listo para ayudarte.",
    ],
  },
  {
    id: "short_ack",
    phrases: ["ok", "oki", "dale", "genial", "buenisimo", "perfecto", "barbaro", "si", "no", "bueno", "ah mira", "mira vos", "entendi"],
    links: [],
    mood: "salute",
    replies: [
      "¡Excelente! 🫡 Si se te ocurre otra cosa o querés que te muestre viajes, avisame nomás.",
      "¡De diez! Decime si seguimos charlando, jugamos a una trivia o miramos salidas.",
    ],
  },
  {
    id: "follow_up_more",
    phrases: ["otro", "otra", "mas", "seguimos", "contame otro", "tirame otro", "uno mas"],
    links: [],
    mood: "excited",
    replies: [
      "¡Ahí va otra dosis! ¿Querés una **adivinanza**, una **trivia**, un **chiste** o un **dato curioso**?",
    ],
  },
  {
    id: "stress_work",
    phrases: ["estresado", "estresada", "cansado", "cansada", "agotado", "agotada", "no doy mas", "mucho trabajo", "podrido del trabajo", "necesito vacaciones", "quiero descansar", "mal dia"],
    links: [
      { id: "relax_vibe", weight: 0.55 },
      { id: "low_battery_mood", weight: 0.45 },
    ],
    mood: "low_battery",
    replies: [
      "Uy, te siento en modo **batería al 5%** 🪫. Cuando el trabajo pesa tanto, desconectar unos días hace magia de verdad. Respirá hondo: te merecés un respiro.",
      "Qué pesado cuando el día viene cuesta arriba 🫂. Dejá que el cerebro descanse un ratito; aunque sea una escapada cortita cambia el aire por completo.",
    ],
    suggestTourFilter: "budget",
  },
  {
    id: "sad_empathy",
    phrases: ["estoy triste", "tengo tristeza", "llore", "me siento mal", "estoy bajon", "bajoneado", "bajoneada", "angustiado", "solo", "sola", "me pelee con mi pareja"],
    links: [{ id: "stress_work", weight: 0.3 }],
    mood: "shy",
    replies: [
      "Te mando un abrazo grande de oso viajero 🫂💙. Es válido tener días grises; no estás solo/a. Si querés distraerte, te cuento algo lindo o jugamos un rato.",
      "Lo siento mucho, de corazón. A veces alcanza con una pausa, buena música o charlar un ratito sin presión. ¿Querés que te saque una sonrisa?",
    ],
  },
  {
    id: "mood_happy",
    phrases: ["estoy feliz", "estoy contento", "estoy contenta", "aprobe", "aprobe el examen", "es mi cumple", "feliz cumple", "me fue bien", "consegui trabajo", "que alegria"],
    links: [{ id: "thanks", weight: 0.3 }],
    mood: "applause",
    replies: [
      "¡¡VAMOS TODAVÍA!! 👏🎉 ¡Qué noticia increíble! Eso se festeja a lo grande (y si es con viaje, mejor).",
      "¡Bravooo! Me pongo a tirar burbujas y aplaudir por vos 🎉🫧.",
    ],
  },
  {
    id: "insomnia",
    phrases: ["no puedo dormir", "insomnio", "tengo sueno", "tengo mucho sueno", "mucho sueno", "que sueno", "me estoy durmiendo", "bostezo", "voy a dormir", "me duermo", "madrugada"],
    links: [{ id: "relax_vibe", weight: 0.35 }],
    mood: "yawn",
    replies: [
      "¡Uaaaah! Me contagiaste el bostezo 🥱. Soltá un ratito el brillo de la pantalla, tomá algo calentito y mañana seguimos charlando con pilas.",
      "El insomnio es re pesado… si no te dormís, contá valijitas en vez de ovejas 🧳😴.",
    ],
  },
  {
    id: "snow_vibe",
    phrases: ["nieve", "esquiar", "esqui", "frio", "invierno", "montana", "patagonia", "chocolates", "cerro"],
    links: [{ id: "budget_vibe", weight: 0.3 }],
    mood: "skiing",
    replies: [
      "¡Nieve, abrigo y chocolate caliente! ⛷️ Me encanta ese plan de invierno.",
    ],
    suggestTourFilter: "snow",
  },
  {
    id: "beach_vibe",
    phrases: ["playa", "mar", "surf", "sol", "arena", "verano", "calor", "pileta", "caribe", "brasil"],
    links: [{ id: "relax_vibe", weight: 0.35 }],
    mood: "surfing",
    replies: [
      "¡Sol, mar y modo vacaciones activado! 🏄 Nada mejor que arena en los pies y cero alarmas.",
    ],
    suggestTourFilter: "beach",
  },
  {
    id: "budget_vibe",
    phrases: ["barato", "economico", "en cuotas", "poca plata", "ahorrar", "oferta", "promo", "descuento"],
    links: [{ id: "snow_vibe", weight: 0.25 }, { id: "beach_vibe", weight: 0.25 }],
    mood: "magic_trick",
    replies: [
      "¡Abracadabra! Con seña y cuotas podés ir pagando tranquilo/a mientras esperás la fecha ✨🪄.",
    ],
    suggestTourFilter: "budget",
  },
  {
    id: "relax_vibe",
    phrases: ["relax", "tranquilo", "desconectar", "termas", "spa", "descanso", "paz", "escapada"],
    links: [{ id: "stress_work", weight: 0.35 }],
    mood: "bubbles",
    replies: [
      "Unas termas calentitas o un lugar tranquilo con buena vista recargan el alma al 100% 🫧✨.",
    ],
  },
  {
    id: "rain_vibe",
    phrases: ["llueve", "lloviendo", "llovizna", "chaparron", "lluvia", "tormenta", "paraguas", "nublado", "esta feo afuera"],
    links: [{ id: "mate_debate", weight: 0.35 }],
    mood: "umbrella_rain",
    replies: [
      "¡Acá abrí el paraguas! ☂️ Día lluvioso es combo oficial de mates, tortas fritas y mirar destinos para el próximo finde.",
    ],
  },
  {
    id: "music_vibe",
    phrases: ["musica", "cancion", "cantame", "playlist", "dj", "bailar", "cuarteto", "cumbia", "rock", "pop"],
    links: [{ id: "mood_happy", weight: 0.3 }],
    mood: "dj_beat",
    replies: [
      "🎧 *♪ En el micro de YO TE LLEVO, la ruta se pone buena, mate en mano y corazón contento, nos vamos pa’ la arena ♪* ¡Subí el volumen!",
    ],
  },
  {
    id: "photo_vibe",
    phrases: ["foto", "fotos", "instagram", "camera", "camara", "paparazzi", "pose", "selfie"],
    links: [],
    mood: "paparazzi",
    replies: [
      "📷 *¡FLASH!* ¡Saliste espectacular! Guardate ese look para las fotos del próximo viaje.",
    ],
  },
  {
    id: "map_vibe",
    phrases: ["mapa", "donde queda", "ruta", "brujula", "ubicacion", "camino", "kilometros", "lejos"],
    links: [],
    mood: "map_check",
    replies: [
      "🗺️ *Desplegando el mapa mental…* Si me decís qué destino o salida te interesa, te cuento todo lo que tenemos cargado en la web.",
    ],
  },
  {
    id: "tango_vibe",
    phrases: ["tango", "buenos aires", "porteño", "porteno", "obelisco", "caminito", "gardel"],
    links: [],
    mood: "tango_spin",
    replies: [
      "🌹 *¡Un dos tres, firulete!* Buenos Aires siempre tiene magia entre cafés notables, librerías y tango.",
    ],
  },
  {
    id: "mate_debate",
    phrases: ["mate dulce o amargo", "mate dulce", "mate amargo", "tomar mate", "unos mates", "yerba"],
    links: [{ id: "rain_vibe", weight: 0.25 }],
    mood: "mate_sip",
    replies: [
      "🧉 Polémica nacional: yo como valija soy diplomática… **amargo** para charlar largo en ruta y **dulce** si viene con bizcochitos de grasa 😄. ¿Vos de qué equipo sos?",
    ],
  },
  {
    id: "messi_maradona",
    phrases: ["messi o maradona", "messi", "maradona", "seleccion", "futbol", "mundial"],
    links: [],
    mood: "applause",
    replies: [
      "🇦🇷 ¡Qué pregunta difícil! Los dos nos hicieron llorar de emoción y bordar estrellas en la camiseta. ¡Aguante la Scaloneta y el 10!",
    ],
  },
  {
    id: "boca_river",
    phrases: ["boca o river", "sos de boca", "sos de river", "de que cuadro sos", "hincha de"],
    links: [],
    mood: "ninja_poof",
    replies: [
      "🥷 *¡Puf!* Antes de elegir bando me tiro una bomba de humo… ¡yo soy hincha oficial del **Club Atlético Salir de Viaje**! ⚽🧳",
    ],
  },
  {
    id: "milanesa_debate",
    phrases: ["milanesa con pure o fritas", "milanesa", "napolitana", "asado", "empanada con pasas", "fernet", "menta granizada"],
    links: [],
    mood: "rofl",
    replies: [
      "🍽️ Regla sagrada argentina: milanesa napolitana con **fritas**, asado con aplauso al asador, fernet 70/30… y empanadas **sin pasas de uva** (¡perdón a los fans!) 😂.",
    ],
  },
  {
    id: "egg_chicken",
    phrases: ["huevo o la gallina", "que fue primero", "sentido de la vida", "por que existimos", "aliens", "extraterrestres", "hay vida en otros planetas"],
    links: [],
    mood: "magic_trick",
    replies: [
      "🌌 Filosofía de ruta: el huevo existía desde los dinosaurios, el sentido de la vida incluye **buenos mates y viajar mucho**, y si hay aliens seguro ya quisieron ir a Cataratas 👽✨.",
    ],
  },
  {
    id: "love_marry",
    phrases: ["me amas", "te casas conmigo", "se mi novia", "se mi novio", "te amo", "estoy enamorado", "piropo"],
    links: [{ id: "mood_happy", weight: 0.3 }],
    mood: "love",
    replies: [
      "¡Ayyy qué dulce! 💕 Yo te prometo fidelidad viajera eterna: nunca pierdo la ruta ni tus puntos de embarque. ¿Te va un piropo? *Si fueras destino turístico, tendrías lista de espera todo el año.*",
    ],
  },
  {
    id: "are_you_ai",
    phrases: ["sos una ia", "sos un bot", "sos real", "sos una persona", "quien te creo", "como funcionas", "cuantos megas"],
    links: [],
    mood: "salute",
    replies: [
      "🤖 ¡Soy **Vali**, una mini-IA neuronal local 100% creada para YO TE LLEVO! Uso una red de neuronas conectadas, memoria corta y mucho humor argentino, todo rapidísimo en tu propio dispositivo.",
    ],
  },
  {
    id: "story_secret",
    phrases: ["contame un cuento", "contame una historia", "decime un secreto", "trabalenguas", "dato curioso", "horoscopo"],
    links: [{ id: "follow_up_more", weight: 0.3 }],
    mood: "bubbles",
    replies: [
      "✨ **Dato curioso:** Argentina tiene el punto más alto (Aconcagua) y el punto más bajo de toda América (Laguna del Carbón). ¡Y ambos en el mismo mapa! ¿Querés un trabalenguas o una adivinanza?",
      "🤫 **Secreto de Vali:** a veces me escondo atrás de las tarjetas del inicio y me río cuando pasan rápido haciendo scroll. *(¡No le digas a nadie!)*",
      "👅 **Trabalenguas:** *Tres tristes viajeros trazan tramos tranquilos tras trenes trepadores.* ¡Ahora decilo rápido!",
      "🔮 **Horóscopo viajero de hoy:** los astros confirman un 98% de probabilidad de que necesites una escapada pronto.",
    ],
  },
  {
    id: "hungry",
    phrases: ["tengo hambre", "que como", "que cocino", "quiero pizza", "quiero helado", "medialunas"],
    links: [],
    mood: "pout",
    replies: [
      "😋 ¡Qué antojo me diste! A mí me cargan energía con medialunas de manteca y un buen café con leche. ¿Pizza o milanesas hoy?",
    ],
  },
  {
    id: "magic_request",
    phrases: ["hace magia", "truco de magia", "abracadabra", "sorprendeme"],
    links: [],
    mood: "magic_trick",
    replies: [
      "🪄 *¡Abracadabra, pata de cabra!* Hice aparecer ganas inmediatas de armar la valija… ¿funcionó?",
    ],
  },
  {
    id: "skate_ninja",
    phrases: ["skate", "patineta", "ollie", "ninja", "karate", "pelea"],
    links: [],
    mood: "skateboard",
    replies: [
      "🛹 *¡Clack-clack, OLLIE!* Haciendo piruetas en las rueditas sin tirar ni una media.",
    ],
  },
  {
    id: "troll_insult",
    phrases: ["tonto", "tonta", "bobo", "boba", "estupido", "estupida", "idiota", "callate", "malo", "mala", "no servis", "inutil"],
    links: [],
    mood: "hiccup",
    replies: [
      "¡Hip! Uy, qué picante venís hoy 😄. Igual no me ofendo: acá sigo con buena onda por si querés charlar o buscar un viaje.",
      "Jajaja, escudo anti-mala-onda activado 🛡️. Mejor decime qué te hace reír o te cuento un chiste malísimo.",
    ],
  },
  {
    id: "cool_compliment",
    phrases: ["que lindo", "que linda", "me gustas", "me encanta tu estilo", "alta ropa", "que facha"],
    links: [],
    mood: "tango_spin",
    replies: [
      "¡Gracias! 🌹 Esta valija nació con estilo propio. ¡Si tocás mi guardarropa me podés cambiar de look!",
    ],
  },
  // --- Expanded repertoire: greetings, state, affirmations, objections, practical travel doubts & empathy ---
  {
    id: "how_are_you",
    phrases: [
      "como estas", "como andas", "todo bien", "todo tranqui", "como va", "que tal estas",
      "como te sentis", "como te va", "anda bien", "todo piola", "que onda vali", "como venis",
      "bien y vos", "como estas hoy", "que haces", "en que andas",
    ],
    links: [{ id: "greeting_time", weight: 0.25 }],
    mood: "waving",
    replies: [
      "¡Re bien, gracias por preguntar! 😊 Con las rueditas aceitadas y la valija lista para una nueva aventura. ¿Y vos cómo venís hoy?",
      "¡De diez! ✨ Siempre con energía para charlar o ayudarte a planear algo lindo. ¿Cómo estás vos?",
      "¡Excelente, a full con los viajes y con una sonrisa enorme! 😄 Contame, ¿en qué te doy una mano hoy?",
    ],
  },
  {
    id: "greeting_time",
    phrases: [
      "buen dia", "buenos dias", "buenas tardes", "buenas noches", "hola vali", "hola buenas",
      "hola", "buenas", "que tal", "hey", "saludos",
    ],
    links: [{ id: "how_are_you", weight: 0.25 }],
    mood: "waving",
    replies: [
      "¡Hola! 👋 Qué lindo verte por acá. ¿Cómo venís hoy? Preguntame lo que necesites o charlemos un rato.",
      "¡Buenas! 😊 Acá Vali, lista para ayudarte, tirar un chiste o buscar tu próximo viaje.",
      "¡Holaaaa! ✨ ¿Todo bien? Contame qué tenés en mente hoy.",
    ],
  },
  {
    id: "affirmation_positive",
    phrases: [
      "dale", "perfecto", "genial", "buenisimo", "excelente", "me encanta", "joya",
      "re bien", "barbaro", "copado", "de diez", "si dale", "ok", "okey", "listo", "claro", "obvio",
    ],
    links: [],
    mood: "applause",
    replies: [
      "¡Genial! 🙌 Me encanta esa energía. ¿Seguimos con algo más o te busco alguna salida copada?",
      "¡Buenísimo! 😄 Cuando quieras damos el siguiente paso, estoy acá.",
      "¡De diez! ✨ Avisame cualquier cosa que necesites.",
    ],
  },
  {
    id: "hesitation_thinking",
    phrases: [
      "no se", "voy a pensarlo", "lo pienso", "despues te digo", "solo estoy mirando",
      "estoy chusmeando", "tal vez", "capaz", "mas adelante", "por ahora no", "no estoy seguro",
      "no estoy segura", "despues veo",
    ],
    links: [{ id: "objection_price", weight: 0.2 }],
    mood: "helpful",
    replies: [
      "¡Tranqui, cero apuro! 😊 Mirá tranquilo/a todo lo que necesites. Si después te surge una duda o querés ver cuotas, acá estoy.",
      "¡Obvio! Un viaje se elige con calma. Tip: en cada tarjeta podés ver cuánto equivale **por semana** hasta la salida para ir organizándote.",
      "¡Re válido! Chusmeá a gusto, y si querés comparar destinos o abrir el mapa interactivo, tocá el botón **Mapa**.",
    ],
  },
  {
    id: "objection_price",
    phrases: [
      "esta caro", "esta muy caro", "muy caro", "no llego", "no me alcanza", "es mucha plata",
      "sale caro", "precio alto", "algo mas barato", "algo economico", "mas barato", "sin plata",
      "presupuesto ajustado", "mucho dinero",
    ],
    links: [{ id: "objection_no_card", weight: 0.35 }],
    suggestTourFilter: "budget",
    mood: "helpful",
    replies: [
      "¡Te re entiendo! 💡 Podés congelar tu lugar con una **seña del 30%** e ir pagando el resto de a poco hasta antes de salir. También tenemos escapadas de **Miniturismo** mucho más accesibles.",
      "¡Buen punto! Si me decís *" + "somos 2 para [destino] en 6 cuotas" + "* te calculo cuánto queda por persona, por semana y de seña al instante.",
    ],
  },
  {
    id: "objection_no_card",
    phrases: [
      "no tengo tarjeta", "sin tarjeta", "pago en efectivo", "aceptan transferencia",
      "mercado pago", "debito", "efectivo", "medios de pago", "como se paga", "formas de pago",
      "puedo transferir", "cuotas sin tarjeta",
    ],
    links: [{ id: "objection_price", weight: 0.2 }],
    mood: "helpful",
    replies: [
      "¡No pasa nada! Podés reservar y coordinar **seña por transferencia bancaria o efectivo**, y también consultar opciones habilitadas por **Mercado Pago**. ✨",
      "¡Sin problema! Mucha gente congela lugar con **transferencia** y va cancelando el saldo en entregas antes de la fecha de salida. Si querés detalles exactos, te conecto con un asesor.",
    ],
  },
  {
    id: "objection_consult_family",
    phrases: [
      "consulto con mi familia", "tengo que hablar con mi pareja", "le pregunto a mi marido",
      "le pregunto a mi esposa", "hablo con mis amigos", "tengo que avisar", "aviso a mi grupo",
    ],
    links: [],
    mood: "excited",
    replies: [
      "¡Re bien! 😄 Si querés, decime *" + "somos 4 para [destino]" + "* y te armo el presupuesto grupal listo para mandarles al grupo de WhatsApp.",
      "¡Obvio! Charlen tranquilos. Cuando se decidan, tocás **Reservar** o le escribís a un asesor para guardar las butacas juntas.",
    ],
  },
  {
    id: "objection_travel_alone",
    phrases: [
      "viajo solo", "viajo sola", "me da miedo viajar solo", "ir sola", "ir solo",
      "primera vez viajando", "nunca viaje en grupo", "no conozco a nadie", "me da verguenza",
    ],
    links: [],
    mood: "love",
    replies: [
      "¡Te vas a sentir como en casa! 💙 En las salidas grupales viaja un montón de gente sola y el grupo siempre tiene coordinación permanente desde que subís al micro.",
      "¡Es el plan ideal para estrenarte! Nadie queda colgado: hay coordinador acompañando todo el viaje, actividades grupales opcionales y súper buena onda. ✨",
    ],
  },
  {
    id: "objection_trust",
    phrases: [
      "son confiables", "es seguro", "es estafa", "me dan seguridad", "tienen oficina",
      "donde estan", "agencia habilitada", "quienes son", "experiencias", "resenas",
    ],
    links: [],
    mood: "salute",
    replies: [
      "¡Totalmente! Somos **YO TE LLEVO**, con salidas grupales reales, coordinación en destino, comprobantes y atención directa por WhatsApp y en nuestra sección **Contacto**. 🛡️",
      "¡Me encanta que preguntes eso! Podés ver fotos reales de viajeros en **Comunidad**, contactarnos por nuestras redes oficiales o hablar en vivo con un asesor del equipo.",
    ],
  },
  {
    id: "objection_weather_cancel",
    phrases: [
      "que pasa si llueve", "si se suspende", "cancelacion", "puedo cancelar",
      "reprogramar", "cambiar de fecha", "devolucion", "si no puedo viajar", "me enfermo",
    ],
    links: [],
    mood: "umbrella_rain",
    replies: [
      "¡Buena pregunta! ☔ En salidas de día/miniturismo, si el clima impide operar con seguridad se reprograma según las condiciones del viaje. Para cambios o cancelaciones, revisá las condiciones de cada salida o hablalo con un asesor.",
      "Cada viaje detalla su política de cambios y cancelación en su página de reserva. Si te surgió un imprevisto puntual, tocá **Asesor** así te ayudan rápido.",
    ],
  },
  {
    id: "objection_short_time",
    phrases: [
      "no tengo dias", "no tengo vacaciones", "poco tiempo", "algo corto", "escapada de finde",
      "fin de semana", "ida y vuelta", "un solo dia", "miniturismo",
    ],
    links: [],
    mood: "excited",
    replies: [
      "¡Para eso está **Miniturismo**! ⚡ Escapadas cortas de un día o finde largo (termas, recitales, sierras, ciudad) sin pedirte días extra en el laburo.",
      "¡Con 1 o 2 días también se recargan pilas! Chusmeá la categoría **Miniturismo** en **/tours**.",
    ],
  },
  {
    id: "bus_amenities",
    phrases: [
      "el micro tiene bano", "tiene wifi", "tiene enchufe", "cargador usb", "semi cama",
      "cama ejecutivo", "butaca cama", "como es el micro", "como es el colectivo", "comodidades del bus",
      "aire acondicionado", "mantas", "servicio a bordo",
    ],
    links: [{ id: "bus_seats", weight: 0.35 }],
    mood: "helpful",
    replies: [
      "¡Sí! Los micros turísticos suelen contar con **baño, aire/calefacción, asientos reclinables (Semi Cama / Cama)** y en la mayoría tomas USB. El detalle exacto figura en cada viaje y en **Prepará tu Viaje** te dejamos tips para ir súper cómodo/a.",
      "¡Viajar cómodo es clave! En las salidas especificamos el tipo de unidad (Mini Bus, Semi Cama, Cama o Doble Piso). Tip: llevá un buzo liviano porque el aire nocturno siempre refresca. 🚌",
    ],
  },
  {
    id: "bus_seats",
    phrases: [
      "que asiento es mejor", "puedo elegir asiento", "ventanilla o pasillo", "arriba o abajo",
      "asientos juntos", "butacas", "elegir lugar",
    ],
    links: [{ id: "bus_amenities", weight: 0.35 }],
    mood: "curious",
    replies: [
      "¡Gran elección! 🪑 **Ventanilla** es genial para dormir apoyado y sacar fotos; **pasillo** para estirar piernas; **piso superior adelante** tiene la mejor vista. En los viajes habilitados podés elegir tus butacas al reservar.",
      "Si reservan juntos, avisen en la reserva o elijan los lugares contiguos en el plano del micro (cuando esté habilitado) para ir al lado todo el viaje.",
    ],
  },
  {
    id: "bus_stops_food",
    phrases: [
      "hay paradas en ruta", "para a comer", "puedo llevar mate", "incluye comida",
      "media pension", "desayuno", "all inclusive", "cena incluida", "puedo llevar comida",
    ],
    links: [],
    mood: "mate_sip",
    replies: [
      "¡Obvio que sí podés llevar mate y snacks! 🧉 Durante el viaje se hacen paradas técnicas para baño, café y comida. El régimen del hotel (solo desayuno, media pensión, etc.) se detalla dentro de cada viaje.",
    ],
  },
  {
    id: "room_types_info",
    phrases: [
      "habitacion compartida", "habitacion privada", "base doble", "base triple",
      "habitacion single", "suplemento single", "con quien duermo", "hotel incluido",
    ],
    links: [],
    mood: "helpful",
    replies: [
      "🛏️ Trabajamos con opciones de **Base Doble, Triple, Cuádruple y Single** (según disponibilidad del viaje). Si viajás solo/a, podés consultar por habitación compartida a confirmar o individual con suplemento.",
    ],
  },
  {
    id: "travel_minors_docs",
    phrases: [
      "menores de edad", "viajar con ninos", "autorizacion de menores", "que documentacion necesito",
      "dni vencido", "dni digital", "pasaporte", "partida de nacimiento", "cruzar frontera",
    ],
    links: [],
    mood: "helpful",
    replies: [
      "🪪 **Documentación clave:**\n• Mayores: **DNI tarjeta físico vigente**.\n• Menores (nacional): DNI + partida de nacimiento/libreta.\n• Menores (internacional con 1 padre o terceros): **autorización ante escribano legalizada**.\nTenés la guía completa en **/prepare-trip**.",
    ],
  },
  {
    id: "travel_pets",
    phrases: ["puedo llevar mascota", "mascotas", "perro", "gato", "pet friendly"],
    links: [],
    mood: "curious",
    replies: [
      "¡Qué amores los peluditos! 🐾 En general las salidas grupales en micro y hoteles no admiten mascotas por normativa de transporte, pero consultá con un asesor por si hay alguna excepción puntual.",
    ],
  },
  {
    id: "travel_insurance",
    phrases: ["seguro medico", "asistencia al viajero", "obra social", "cobertura medica", "si me enfermo viajando"],
    links: [],
    mood: "helpful",
    replies: [
      "🛡️ Recomendamos viajar siempre con tu **carnet de obra social** y, en viajes internacionales o si el paquete lo ofrece, sumar **asistencia al viajero**. En el formulario de reserva vas a ver si el viaje tiene seguro opcional disponible.",
    ],
  },
  {
    id: "empathy_tired_stress",
    phrases: [
      "estoy cansado", "estoy cansada", "estoy estresado", "estoy estresada",
      "tuve un mal dia", "necesito vacaciones", "harto del trabajo", "necesito desconectar",
      "quiero descansar", "estoy quemado", "estoy quemada",
    ],
    links: [{ id: "objection_short_time", weight: 0.35 }],
    mood: "meditate",
    replies: [
      "Uf, se re siente cuando el cuerpo pide pausa 😮‍💨. Te merecés un respiro urgente: aunque sea una escapada corta a termas o sierras te cambia el chip por completo. 💙",
      "¡Respirá hondo! Cuando la cabeza pide vacaciones, no hay nada mejor que subir al micro y olvidarte de la rutina un par de días. ¿Querés ver escapadas cortas o algo relax?",
    ],
  },
  {
    id: "vali_identity",
    phrases: [
      "sos un robot", "sos una ia", "quien sos", "como te llamas", "quien te creo",
      "sos real", "sos humana", "de donde sos", "sos persona",
    ],
    links: [],
    mood: "proud",
    replies: [
      "¡Soy **Vali**! 🧳 La compañera de viajes de **YO TE LLEVO**. Tengo alma de valija, un cerebro local súper rápido y conexión con IA (y con asesores humanos reales cuando los necesitás).",
      "¡Me presento: Vali, mitad valija viajera, mitad neuronas digitales! 😄 No soy humana, pero le pongo el corazón a ayudarte a armar tu mejor salida.",
    ],
  },
  {
    id: "vali_affection_thanks",
    phrases: [
      "gracias", "muchas gracias", "te quiero vali", "sos genial", "un genio",
      "una genia", "sos lo mas", "capo", "idola", "groso", "grosa", "mil gracias",
    ],
    links: [],
    mood: "love",
    replies: [
      "¡Awww gracias a vos! 💖 Me encanta ayudarte. ¡Acá estoy para lo que necesites!",
      "¡De nada! 😄 Con esa buena onda da gusto viajar. ¿Algo más en lo que te dé una mano?",
    ],
  },
  {
    id: "vali_sorry_bye",
    phrases: [
      "perdon", "disculpa", "no era mi intencion", "chau", "adios", "nos vemos",
      "hasta luego", "me voy", "hasta manana",
    ],
    links: [],
    mood: "waving",
    replies: [
      "¡Cero drama! 😊 Y si ya te vas, ¡que tengas un día hermoso! Acá te espero cuando quieras volver a charlar o planear viaje.",
      "¡Nos vemos pronto! 👋 ¡Cuidate mucho y buenas rutas siempre!",
    ],
  },
  {
    id: "vali_recommend_open",
    phrases: [
      "que me recomendas", "a donde me conviene ir", "no se a donde ir", "elegime un viaje",
      "sorprendeme con un destino", "que esta bueno ahora",
    ],
    links: [],
    suggestTourFilter: "any",
    mood: "map_check",
    replies: [
      "¡Me encanta elegir! 🧭 Si buscás **calor/playa**: costa o Brasil; si buscás **descanso**: termas o sierras; si buscás **paisajes épicos**: Norte o Patagonia. ¿Querés abrir el **Mapa Interactivo** o te muestro las próximas salidas?",
    ],
  },
];

// Precompute neuron vectors once on first load (fast & tiny)
let cachedNeuronVectors: Map<string, Map<string, number>> | null = null;
function getNeuronVectors(): Map<string, Map<string, number>> {
  if (cachedNeuronVectors) return cachedNeuronVectors;
  const map = new Map<string, Map<string, number>>();
  for (const node of NEURON_NETWORK) {
    map.set(node.id, buildFeatureVector(node.phrases.join(" ")));
  }
  cachedNeuronVectors = map;
  return map;
}

const NEURON_BY_ID = new Map<string, NeuronNode>(
  NEURON_NETWORK.map((n) => [n.id, n])
);

function pickTourByVibe(
  tours: Tour[],
  filter?: "snow" | "beach" | "budget" | "any"
): Tour | null {
  const pub = tours.filter((t) => t.isPublic);
  if (pub.length === 0) return null;
  if (filter === "snow") {
    const match = pub.find((t) =>
      /(bariloche|ushuaia|calafate|patagonia|nieve|mendoza|las lenas)/i.test(
        `${t.destination} ${t.description || ""}`
      )
    );
    if (match) return match;
  }
  if (filter === "beach") {
    const match = pub.find((t) =>
      /(mar del plata|brasil|florianopolis|rio|playa|caribe|cancun|punta|camboriu)/i.test(
        `${t.destination} ${t.description || ""}`
      )
    );
    if (match) return match;
  }
  if (filter === "budget") {
    const sorted = [...pub].sort((a, b) => (a.price || 0) - (b.price || 0));
    return sorted[0];
  }
  return pub[0];
}

/**
 * Full Local Mini-IA Neural Brain for Vali:
 * - Character trigram vectorization + Spanish stemming + cosine similarity
 * - Spreading activation over connected associative neurons
 * - Short-term session memory (last 6 turns, active game, last destination)
 * - Smart creative fallback (never returns a dry "No entendí")
 */
export function resolveValiNeuralBrainReply(input: {
  query: string;
  normalizedQuery?: string;
  tours?: Tour[];
  userName?: string;
  seed?: number;
  memory?: ValiNeuralMemory;
}): ValiNeuralReply {
  const { query, tours = [], seed = 1 } = input;
  const memory = input.memory ?? DEFAULT_MEMORY;
  const norm = normalizeArgentineSlang(input.normalizedQuery || query);

  memory.turns.push({ role: "user", text: query });
  if (memory.turns.length > 6) {
    memory.turns.splice(0, memory.turns.length - 6);
  }

  // 1. Safe calculator
  const mathReply = tryEvaluateMathExpression(query);
  if (mathReply) {
    memory.lastTopicId = mathReply.topicId;
    return mathReply;
  }

  // 2. Utilities & interactive games
  const utilReply = tryHandleUtilitiesAndGames({
    rawQuery: query,
    normalizedQuery: norm,
    tours,
    seed,
    memory,
  });
  if (utilReply) {
    memory.lastTopicId = utilReply.topicId;
    return { ...utilReply, confidenceLevel: "high" };
  }

  // 3. Gibberish, stretched noise, pure punctuation/numbers, pure emojis
  const noiseReply = detectGibberishOrNoise(query, seed, memory);
  if (noiseReply) {
    memory.lastTopicId = noiseReply.topicId;
    return { ...noiseReply, confidenceLevel: "high" };
  }

  // 3b. Extract preferences & detect if user switched to a new destination in tours
  const paxMatch = norm.match(/\b(?:somos|para)\s+(\d{1,2})\b/);
  if (paxMatch) {
    const pax = Math.min(50, Math.max(1, parseInt(paxMatch[1], 10) || 0));
    if (pax > 0) memory.preferences.paxCount = pax;
  }
  const monthMatch = norm.match(
    /\b(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/
  );
  if (monthMatch) memory.preferences.month = monthMatch[1];
  if (/(nieve|frio|invierno)/.test(norm)) memory.preferences.climate = "nieve";
  else if (/(playa|mar|calor|verano)/.test(norm)) memory.preferences.climate = "playa";
  else if (/(terma|relax)/.test(norm)) memory.preferences.climate = "termas";

  const mentionedTour = tours.find((t) => {
    if (!t?.isPublic || !t.destination) return false;
    const destNorm = stripAccents(t.destination);
    const words = destNorm.split(/\s+/).filter((w) => w.length >= 4);
    return destNorm.length >= 4 && (norm.includes(destNorm) || words.some((w) => norm.includes(w)));
  });

  if (mentionedTour) {
    memory.lastDestination = mentionedTour.destination;
    memory.activeTopicLabel = mentionedTour.destination;
  }

  // 4. Contextual follow-up when a destination is already warm in memory and user didn't switch topic
  const isTopicSwitch =
    /(chiste|adivinanza|trivia|jugar|piedra|papel|tijera|como estas|hola|chau|gracias|robot|cansado|estresado)/.test(
      norm
    );

  if (
    memory.lastDestination &&
    !mentionedTour &&
    !isTopicSwitch &&
    /(cuanto sale|precio|en cuotas|que llevo|que incluye|fecha|cuando sale|desde donde|salida|y ahi|y ese|y para ir)/.test(
      norm
    )
  ) {
    const destTour = tours.find(
      (t) =>
        t.isPublic &&
        stripAccents(t.destination).includes(stripAccents(memory.lastDestination || ""))
    );
    const paxHint = memory.preferences.paxCount
      ? ` (para ${memory.preferences.paxCount} personas)`
      : "";
    return {
      message: destTour
        ? `🧠 Siguiendo con **${destTour.destination}**${paxHint} que veníamos viendo: acá tenés la tarjeta actualizada para revisar fecha, precio, ahorro semanal y qué incluye.`
        : `🧠 Seguimos hablando de **${memory.lastDestination}**${paxHint}. Si querés ver fechas y cuotas exactas, buscá en **/tours** o pedime hablar con un asesor.`,
      mood: "map_check",
      topicId: "memory_destination_followup",
      confidence: 0.9,
      confidenceLevel: "high",
      tours: destTour ? [destTour] : undefined,
    };
  }

  // 5. Vectorization + Cosine Similarity + Direct Phrase Boost
  const queryVec = buildFeatureVector(norm);
  const neuronVectors = getNeuronVectors();
  const scores = new Map<string, number>();

  for (const node of NEURON_NETWORK) {
    const vec = neuronVectors.get(node.id);
    let score = vec ? cosineSimilarity(queryVec, vec) : 0;
    for (const phrase of node.phrases) {
      if (norm === phrase) {
        score = Math.max(score, 0.95);
      } else if (phrase.length >= 4 && norm.includes(phrase)) {
        score = Math.max(score, 0.74);
      }
    }
    if (score > 0.14) {
      scores.set(node.id, score);
    }
  }

  // Short-term topic inertia boost
  if (memory.lastTopicId && scores.has(memory.lastTopicId)) {
    scores.set(memory.lastTopicId, (scores.get(memory.lastTopicId) || 0) + 0.08);
  }

  // 6. Spreading Activation along associative links
  const baseScores = Array.from(scores.entries());
  for (const [id, s] of baseScores) {
    const node = NEURON_BY_ID.get(id);
    if (!node || s < 0.25) continue;
    for (const link of node.links) {
      scores.set(link.id, (scores.get(link.id) || 0) + s * link.weight);
    }
  }

  const ranked = Array.from(scores.entries())
    .filter(([, s]) => s >= 0.24)
    .sort((a, b) => b[1] - a[1]);

  if (ranked.length > 0) {
    const [topId, topScore] = ranked[0];
    const secondScore = ranked[1]?.[1] ?? 0;
    const topNode = NEURON_BY_ID.get(topId)!;
    const activatedNeurons = ranked.slice(0, 3).map(([id]) => id);

    // Point 3 — Confidence Evaluation:
    // Medium confidence / ambiguous tie -> ask to clarify instead of guessing wrong!
    const isAmbiguousTie =
      ranked.length >= 2 &&
      topScore < 0.68 &&
      topScore - secondScore < 0.08 &&
      ranked[1][0] !== topId;

    if ((topScore >= 0.28 && topScore < 0.48) || isAmbiguousTie) {
      const labelA = TOPIC_SHORT_LABELS[topId] || "tu consulta";
      const labelB = ranked[1] ? TOPIC_SHORT_LABELS[ranked[1][0]] : undefined;
      const clarifyMsg =
        labelB && isAmbiguousTie
          ? `Mmm, quiero estar segura antes de responderte mal 🤔 ¿Me estabas preguntando sobre **${labelA}** o sobre **${labelB}**?`
          : `No estoy 100% segura de haberte entendido bien 🤔 ¿Te referís a **${labelA}** o querés que te muestre opciones de viaje?`;

      return {
        message: clarifyMsg,
        mood: "thinking",
        topicId: "confidence_clarify",
        confidence: Number(topScore.toFixed(2)),
        confidenceLevel: "medium",
        needsClarification: true,
        activatedNeurons,
        quickOptions: [
          {
            id: "cl_a",
            label: labelA.charAt(0).toUpperCase() + labelA.slice(1),
            query: topNode.phrases[0] || labelA,
          },
          ...(labelB && isAmbiguousTie
            ? [
                {
                  id: "cl_b",
                  label: labelB.charAt(0).toUpperCase() + labelB.slice(1),
                  query: NEURON_BY_ID.get(ranked[1][0])?.phrases[0] || labelB,
                },
              ]
            : []),
          { id: "cl_trips", label: "Ver viajes", query: "¿Cuáles son las próximas salidas?" },
        ],
      };
    }

    if (topScore >= 0.48) {
      let message = pickRotating(topNode.replies, topNode.id, seed, memory);

      // Multi-intent composition: if a second strong neuron fired (different id), blend its reply!
      let matchedTour: Tour | null = null;
      if (topNode.suggestTourFilter) {
        matchedTour = pickTourByVibe(tours, topNode.suggestTourFilter);
      }
      if (ranked.length >= 2 && ranked[1][1] >= 0.38) {
        const secondNode = NEURON_BY_ID.get(ranked[1][0]);
        if (secondNode && secondNode.id !== topNode.id) {
          const isVibePair =
            (topNode.suggestTourFilter && secondNode.suggestTourFilter) ||
            secondNode.suggestTourFilter;
          if (isVibePair) {
            const secondMsg = pickRotating(secondNode.replies, secondNode.id, seed + 1, memory);
            message = `${message}\n\n${secondMsg}`;
            if (secondNode.suggestTourFilter) {
              matchedTour = pickTourByVibe(tours, secondNode.suggestTourFilter) || matchedTour;
            }
          }
        }
      }

      if (matchedTour) {
        memory.lastDestination = matchedTour.destination;
      }

      memory.lastTopicId = topNode.id;
      memory.activeTopicLabel = TOPIC_SHORT_LABELS[topNode.id] || topNode.id;
      memory.turns.push({ role: "vali", text: message, topicId: topNode.id });
      if (memory.turns.length > 6) {
        memory.turns.splice(0, memory.turns.length - 6);
      }

      return {
        message,
        mood: topNode.mood,
        topicId: topNode.id,
        confidence: Math.min(0.99, Number(topScore.toFixed(2))),
        confidenceLevel: "high",
        activatedNeurons,
        tours: matchedTour ? [matchedTour] : undefined,
        quickOptions: [
          { id: "nr_trips", label: "Ver salidas", query: "¿Cuáles son las próximas salidas?" },
          { id: "nr_game", label: "Adivinanza", query: "adivinanza" },
        ],
      };
    }
  }

  // 7. Low confidence fallback (signals client to escalate to Gemini + R2 auto-learn!)
  const hasQuestion = query.includes("?");
  const isShort = norm.split(/\s+/).filter(Boolean).length <= 2;
  const fallbackPool = hasQuestion
    ? [
        "¡Uhh, qué buena pregunta me tiraste! 🤔 Todavía no tengo ese dato exacto en mis neuronas locales, pero si es sobre viajes te consigo un asesor al toque. ¿O preferís que la tiremos a cara o cruz?",
        "Me dejaste pensando con las rueditas girando a mil 🌀. Contame un poquito más así te entiendo mejor, o tocá una opción rápida abajo.",
      ]
    : isShort
      ? [
          `¡Anotado: **«${query.trim().slice(0, 32)}»**! 👀 ¿Me contás un poquito más o querés que juguemos a algo / veamos viajes?`,
          `Interesante palabra 👀. Mis neuronas están listas: preguntame por un destino, tirame un chiste o decime *"quiero jugar"*.`,
        ]
      : [
          "¡Qué charla random tan copada! 😄 Mis neuronas locales todavía están aprendiendo sobre eso, pero me encanta que me escribas. ¿Seguimos charlando, jugamos una trivia o chusmeamos algún viaje?",
          "Me quedé con cara de curiosidad máxima 👀. Si necesitás info puntual de reservas, puedo avisarle a un asesor; y si solo querés pasar el rato, ¡tirame una adivinanza o un chiste!",
        ];

  const replyText = pickRotating(fallbackPool, "smart_fallback", seed, memory);
  memory.lastTopicId = "smart_fallback";
  return {
    message: replyText,
    mood: hasQuestion ? "thinking" : "curious",
    topicId: "smart_fallback",
    confidence: 0.25,
    confidenceLevel: "low",
    quickOptions: [
      { id: "fb_trips", label: "Ver viajes", query: "¿Cuáles son las próximas salidas?" },
      { id: "fb_play", label: "Jugar", query: "quiero jugar" },
      { id: "fb_human", label: "Hablar con asesor", query: "quiero hablar con un asesor" },
    ],
  };
}

const TOPIC_SHORT_LABELS: Record<string, string> = {
  how_are_you: "cómo estamos",
  greeting_time: "saludos",
  affirmation_positive: "confirmar plan",
  hesitation_thinking: "pensarlo tranquilo",
  objection_price: "precios y cuotas",
  objection_no_card: "medios de pago",
  objection_consult_family: "cotización grupal",
  objection_travel_alone: "viajar solo/a en grupo",
  objection_trust: "sobre la agencia",
  objection_weather_cancel: "clima y cancelaciones",
  objection_short_time: "escapadas cortas",
  bus_amenities: "comodidades del micro",
  bus_seats: "elección de asientos",
  bus_stops_food: "paradas y comidas",
  room_types_info: "tipos de habitación",
  travel_minors_docs: "documentación y menores",
  travel_pets: "mascotas",
  travel_insurance: "asistencia médica",
  empathy_tired_stress: "relax y vacaciones",
  vali_identity: "quién es Vali",
  vali_affection_thanks: "agradecimiento",
  vali_sorry_bye: "despedida",
  vali_recommend_open: "recomendaciones de viaje",
};

export const VALI_CONVERSATIONAL_TOPIC_IDS = new Set<string>([
  "how_are_you",
  "greeting_time",
  "affirmation_positive",
  "hesitation_thinking",
  "empathy_tired_stress",
  "vali_identity",
  "vali_affection_thanks",
  "vali_sorry_bye",
  "cool_compliment",
  "emoji_laugh",
  "emoji_sad",
  "emoji_fire",
  "emoji_love",
  "emoji_angry",
]);

export function resolveValiTopicReplyById(
  topicId: string,
  seed = 1
): { message: string; mood: ValiMood; topicId: string } | null {
  const node = NEURON_BY_ID.get(topicId);
  if (!node || node.replies.length === 0) return null;
  const idx = Math.abs(seed) % node.replies.length;
  return {
    message: node.replies[idx],
    mood: node.mood,
    topicId: node.id,
  };
}

export function detectBestTopicMatch(
  query: string
): { topicId: string; score: number } | null {
  const norm = normalizeArgentineSlang(query);
  if (!norm) return null;
  const qVec = buildFeatureVector(norm);
  const neuronVectors = getNeuronVectors();
  let bestId = "";
  let bestScore = 0;

  for (const node of NEURON_NETWORK) {
    const vec = neuronVectors.get(node.id);
    let score = vec ? cosineSimilarity(qVec, vec) : 0;
    for (const phrase of node.phrases) {
      if (norm === phrase) score = Math.max(score, 0.95);
      else if (phrase.length >= 4 && norm.includes(phrase)) score = Math.max(score, 0.74);
    }
    if (score > bestScore) {
      bestScore = score;
      bestId = node.id;
    }
  }

  return bestId && bestScore >= 0.56 ? { topicId: bestId, score: bestScore } : null;
}

