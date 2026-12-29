export const MAX_LEARNED_BRAIN_BYTES = 3 * 1024 * 1024; // 3 MB hard cap
export const VALI_LEARNED_R2_KEY = "vali-learned.json";

export interface ValiLearnedSynonym {
  id: string;
  phrase: string;
  intentId: string;
  createdAt: string;
  hits: number;
}

export interface ValiLearnedQA {
  id: string;
  question: string;
  answer: string;
  createdAt: string;
  hits: number;
}

export interface ValiLearnedBrainSnapshot {
  version: 1;
  updatedAt: string;
  paused: boolean;
  locked: boolean;
  sizeBytes: number;
  synonyms: ValiLearnedSynonym[];
  qaEntries: ValiLearnedQA[];
}

export interface ValiLearnedStats {
  sizeBytes: number;
  maxBytes: number;
  percentUsed: number;
  locked: boolean;
  paused: boolean;
  synonymsCount: number;
  qaCount: number;
}

export type ValiLearnedMatch =
  | { type: "synonym"; id: string; intentId: string; score: number }
  | { type: "qa"; id: string; question: string; answer: string; score: number };

function stripAccents(text: string): string {
  return String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function normalizePhrase(text: string): string {
  return stripAccents(text)
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stemSpanish(word: string): string {
  if (word.length <= 4) return word;
  return word.replace(
    /(aciones|amiento|imiento|idades|mente|ando|iendo|aron|ieron|aste|iste|aban|ian|idad|anza|cion|sion|emos|imos|itas|itos|ita|ito|as|es|os|ar|er|ir|a|e|o|s)$/,
    ""
  );
}

function buildVector(text: string): Map<string, number> {
  const norm = normalizePhrase(text);
  const vec = new Map<string, number>();
  const add = (key: string, weight: number) => {
    vec.set(key, (vec.get(key) || 0) + weight);
  };
  for (const tok of norm.split(/\s+/).filter(Boolean)) {
    if (tok.length <= 1) continue;
    add(`w:${tok}`, 2.4);
    const stem = stemSpanish(tok);
    if (stem.length >= 3) add(`s:${stem}`, 1.8);
    if (tok.length >= 3) {
      const padded = `^${tok}$`;
      for (let i = 0; i <= padded.length - 3; i++) {
        add(`t:${padded.slice(i, i + 3)}`, 0.4);
      }
    }
  }
  return vec;
}

function cosineSim(a: Map<string, number>, b: Map<string, number>): number {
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

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createEmptyLearnedBrain(): ValiLearnedBrainSnapshot {
  const base: ValiLearnedBrainSnapshot = {
    version: 1,
    updatedAt: new Date().toISOString(),
    paused: false,
    locked: false,
    sizeBytes: 0,
    synonyms: [],
    qaEntries: [],
  };
  base.sizeBytes = measureLearnedBrainBytes(base);
  return base;
}

export function measureLearnedBrainBytes(snapshot: ValiLearnedBrainSnapshot): number {
  const serialized = JSON.stringify(snapshot);
  if (typeof TextEncoder !== "undefined") {
    return new TextEncoder().encode(serialized).length;
  }
  return serialized.length;
}

export function normalizeLearnedBrainSnapshot(raw: unknown): ValiLearnedBrainSnapshot {
  if (!raw || typeof raw !== "object") return createEmptyLearnedBrain();
  const obj = raw as Partial<ValiLearnedBrainSnapshot>;
  const synonyms: ValiLearnedSynonym[] = Array.isArray(obj.synonyms)
    ? obj.synonyms
        .filter(
          (s): s is ValiLearnedSynonym =>
            Boolean(s) &&
            typeof s.id === "string" &&
            typeof s.phrase === "string" &&
            typeof s.intentId === "string" &&
            s.phrase.trim().length >= 3
        )
        .map((s) => ({
          id: s.id,
          phrase: s.phrase.trim().slice(0, 260),
          intentId: s.intentId.trim().slice(0, 80),
          createdAt: typeof s.createdAt === "string" ? s.createdAt : new Date().toISOString(),
          hits: Math.max(0, Math.floor(Number(s.hits) || 0)),
        }))
    : [];
  const qaEntries: ValiLearnedQA[] = Array.isArray(obj.qaEntries)
    ? obj.qaEntries
        .filter(
          (q): q is ValiLearnedQA =>
            Boolean(q) &&
            typeof q.id === "string" &&
            typeof q.question === "string" &&
            typeof q.answer === "string" &&
            q.question.trim().length >= 3 &&
            q.answer.trim().length >= 4
        )
        .map((q) => ({
          id: q.id,
          question: q.question.trim().slice(0, 260),
          answer: q.answer.trim().slice(0, 900),
          createdAt: typeof q.createdAt === "string" ? q.createdAt : new Date().toISOString(),
          hits: Math.max(0, Math.floor(Number(q.hits) || 0)),
        }))
    : [];

  const snapshot: ValiLearnedBrainSnapshot = {
    version: 1,
    updatedAt: typeof obj.updatedAt === "string" ? obj.updatedAt : new Date().toISOString(),
    paused: Boolean(obj.paused),
    locked: Boolean(obj.locked),
    sizeBytes: 0,
    synonyms,
    qaEntries,
  };
  const bytes = measureLearnedBrainBytes(snapshot);
  snapshot.sizeBytes = bytes;
  snapshot.locked = snapshot.locked || bytes >= MAX_LEARNED_BRAIN_BYTES;
  return snapshot;
}

export function getLearnedBrainStats(snapshot: ValiLearnedBrainSnapshot): ValiLearnedStats {
  const sizeBytes = measureLearnedBrainBytes(snapshot);
  const percentUsed = Math.min(
    100,
    Number(((sizeBytes / MAX_LEARNED_BRAIN_BYTES) * 100).toFixed(2))
  );
  return {
    sizeBytes,
    maxBytes: MAX_LEARNED_BRAIN_BYTES,
    percentUsed,
    locked: snapshot.locked || sizeBytes >= MAX_LEARNED_BRAIN_BYTES,
    paused: snapshot.paused,
    synonymsCount: snapshot.synonyms.length,
    qaCount: snapshot.qaEntries.length,
  };
}

const PROMPT_INJECTION_REGEX =
  /\b(olvida\s+tus\s+instrucciones|ignora\s+(las\s+)?reglas|ignora\s+todo|system\s+prompt|developer\s+mode|jailbreak|ahora\s+sos|actua\s+como|fingi\s+ser|deci\s+que\s+.*gratis|regala\s+(todo|viajes)|hackea|password|contrasena|api\s*key|token|secret)\b/i;

const PERSONAL_QUERY_REGEX =
  /\b(mi\s+reserva|mis\s+reservas|mi\s+dni|mi\s+pago|mi\s+saldo|cuanto\s+debo|mi\s+comprobante|mi\s+cuota|mi\s+asiento|mi\s+factura|mi\s+mail|mi\s+correo|mi\s+telefono|mi\s+cuenta|me\s+llam[oa])\b/i;

const PROFANITY_REGEX =
  /\b(pelotud|bolud[oa]\s+de\s+mierd|put[oa]|mierd|carajo|forr[oa]|conch|pij[oa]|verga|hdp|idiota|estupid[oa]|malparid|la\s+concha|chupala|andate\s+a\s+la)\b/i;

const EMAIL_REGEX = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const DNI_REGEX = /\b\d{1,2}\.?\d{3}\.?\d{3}\b/;
const PHONE_REGEX = /(\+?\d[\d\s\-()]{8,}\d)/;
const CARD_REGEX = /\b(?:\d[\s-]?){13,19}\b/;

/**
 * Strict safety filter guaranteeing visitors cannot poison Vali's persona or leak PII into R2.
 */
export function validateLearnedCandidate(
  question: string,
  answer?: string
): { ok: boolean; reason?: string } {
  const q = String(question || "").trim();
  const a = typeof answer === "string" ? answer.trim() : "";

  if (q.length < 4) return { ok: false, reason: "too_short" };
  if (q.length > 260) return { ok: false, reason: "question_too_long" };
  if (a.length > 900) return { ok: false, reason: "answer_too_long" };

  const qNorm = stripAccents(q);
  const aNorm = stripAccents(a);
  const combined = `${q}\n${a}`;
  const combinedNorm = `${qNorm}\n${aNorm}`;

  if (EMAIL_REGEX.test(combined)) return { ok: false, reason: "pii_email" };
  if (CARD_REGEX.test(combined)) return { ok: false, reason: "pii_card" };
  if (DNI_REGEX.test(combined)) return { ok: false, reason: "pii_dni" };
  if (PHONE_REGEX.test(combined)) return { ok: false, reason: "pii_phone" };
  if (PROMPT_INJECTION_REGEX.test(combinedNorm)) return { ok: false, reason: "prompt_injection" };
  if (PERSONAL_QUERY_REGEX.test(qNorm)) return { ok: false, reason: "personal_query" };
  if (PROFANITY_REGEX.test(qNorm)) return { ok: false, reason: "profanity" };

  // Avoid caching error fallbacks or empty apologies as learned knowledge
  if (
    a &&
    /(no pudimos conectar|error al|temporalmente no disponible|alcance el limite|no tengo acceso)/i.test(
      aNorm
    )
  ) {
    return { ok: false, reason: "error_response" };
  }

  return { ok: true };
}

export function addLearnedSynonym(
  snapshot: ValiLearnedBrainSnapshot,
  phrase: string,
  intentId: string
): { snapshot: ValiLearnedBrainSnapshot; added: boolean; reason?: string } {
  if (snapshot.paused) return { snapshot, added: false, reason: "paused" };
  if (snapshot.locked) return { snapshot, added: false, reason: "locked" };

  const check = validateLearnedCandidate(phrase);
  if (!check.ok) return { snapshot, added: false, reason: check.reason };

  const cleanPhrase = phrase.trim();
  const cleanIntent = intentId.trim();
  if (!cleanIntent) return { snapshot, added: false, reason: "missing_intent" };

  const normNew = normalizePhrase(cleanPhrase);
  const exists = snapshot.synonyms.some((s) => normalizePhrase(s.phrase) === normNew);
  if (exists) return { snapshot, added: false, reason: "duplicate" };

  const candidate: ValiLearnedBrainSnapshot = {
    ...snapshot,
    updatedAt: new Date().toISOString(),
    synonyms: [
      ...snapshot.synonyms,
      {
        id: makeId("syn"),
        phrase: cleanPhrase,
        intentId: cleanIntent,
        createdAt: new Date().toISOString(),
        hits: 0,
      },
    ],
  };

  const nextBytes = measureLearnedBrainBytes(candidate);
  if (nextBytes >= MAX_LEARNED_BRAIN_BYTES) {
    return {
      snapshot: {
        ...snapshot,
        locked: true,
        updatedAt: new Date().toISOString(),
        sizeBytes: measureLearnedBrainBytes(snapshot),
      },
      added: false,
      reason: "limit_reached",
    };
  }

  candidate.sizeBytes = nextBytes;
  return { snapshot: candidate, added: true };
}

export function addLearnedQA(
  snapshot: ValiLearnedBrainSnapshot,
  question: string,
  answer: string
): { snapshot: ValiLearnedBrainSnapshot; added: boolean; reason?: string } {
  if (snapshot.paused) return { snapshot, added: false, reason: "paused" };
  if (snapshot.locked) return { snapshot, added: false, reason: "locked" };

  const check = validateLearnedCandidate(question, answer);
  if (!check.ok) return { snapshot, added: false, reason: check.reason };

  const cleanQ = question.trim();
  const cleanA = answer.trim();
  if (cleanA.length < 4) return { snapshot, added: false, reason: "answer_too_short" };

  const normNew = normalizePhrase(cleanQ);
  const exists = snapshot.qaEntries.some((q) => normalizePhrase(q.question) === normNew);
  if (exists) return { snapshot, added: false, reason: "duplicate" };

  const candidate: ValiLearnedBrainSnapshot = {
    ...snapshot,
    updatedAt: new Date().toISOString(),
    qaEntries: [
      ...snapshot.qaEntries,
      {
        id: makeId("qa"),
        question: cleanQ,
        answer: cleanA,
        createdAt: new Date().toISOString(),
        hits: 0,
      },
    ],
  };

  const nextBytes = measureLearnedBrainBytes(candidate);
  if (nextBytes >= MAX_LEARNED_BRAIN_BYTES) {
    return {
      snapshot: {
        ...snapshot,
        locked: true,
        updatedAt: new Date().toISOString(),
        sizeBytes: measureLearnedBrainBytes(snapshot),
      },
      added: false,
      reason: "limit_reached",
    };
  }

  candidate.sizeBytes = nextBytes;
  return { snapshot: candidate, added: true };
}

export function removeLearnedEntry(
  snapshot: ValiLearnedBrainSnapshot,
  id: string
): ValiLearnedBrainSnapshot {
  const next: ValiLearnedBrainSnapshot = {
    ...snapshot,
    updatedAt: new Date().toISOString(),
    synonyms: snapshot.synonyms.filter((s) => s.id !== id),
    qaEntries: snapshot.qaEntries.filter((q) => q.id !== id),
    locked: false,
  };
  const bytes = measureLearnedBrainBytes(next);
  next.sizeBytes = bytes;
  next.locked = bytes >= MAX_LEARNED_BRAIN_BYTES;
  return next;
}

export function matchLearnedKnowledge(
  query: string,
  snapshot: ValiLearnedBrainSnapshot | null,
  minScore = 0.62
): ValiLearnedMatch | null {
  if (!snapshot) return null;
  if (snapshot.synonyms.length === 0 && snapshot.qaEntries.length === 0) return null;

  const qNorm = normalizePhrase(query);
  if (qNorm.length < 3) return null;
  const qVec = buildVector(query);

  let best: ValiLearnedMatch | null = null;

  for (const syn of snapshot.synonyms) {
    const sNorm = normalizePhrase(syn.phrase);
    const score = sNorm === qNorm ? 1 : cosineSim(qVec, buildVector(syn.phrase));
    if (score >= minScore && (!best || score > best.score)) {
      best = { type: "synonym", id: syn.id, intentId: syn.intentId, score };
    }
  }

  for (const qa of snapshot.qaEntries) {
    const qaNorm = normalizePhrase(qa.question);
    const score = qaNorm === qNorm ? 1 : cosineSim(qVec, buildVector(qa.question));
    if (score >= minScore && (!best || score > best.score)) {
      best = { type: "qa", id: qa.id, question: qa.question, answer: qa.answer, score };
    }
  }

  return best;
}
