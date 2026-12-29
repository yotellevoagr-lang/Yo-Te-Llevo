import { S3Client, GetObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import {
  VALI_LEARNED_R2_KEY,
  addLearnedQA,
  addLearnedSynonym,
  createEmptyLearnedBrain,
  normalizeLearnedBrainSnapshot,
  validateLearnedCandidate,
  type ValiLearnedBrainSnapshot,
} from "./vali-learned-memory";
import { detectBestTopicMatch } from "./vali-neural-brain";

const CACHE_TTL_MS = 60_000;

const globalLearnedState = globalThis as typeof globalThis & {
  __ytlLearnedBrainCache?: { data: ValiLearnedBrainSnapshot; ts: number };
  __ytlLearnedS3Client?: { fingerprint: string; client: S3Client };
};

function getR2Config() {
  const accountId = process.env.R2_ACCOUNT_ID?.trim() || "";
  const accessKeyId = process.env.R2_ACCESS_KEY_ID?.trim() || "";
  const secretAccessKey = process.env.R2_SECRET_ACCESS_KEY?.trim() || "";
  const bucketName = process.env.R2_BUCKET_NAME?.trim() || "";
  const validAccountId = /^[a-f0-9]{16,64}$/i.test(accountId);
  const configured = Boolean(validAccountId && accessKeyId && secretAccessKey && bucketName);

  const catalogPublicUrl = (
    process.env.CF_PUBLIC_CATALOG_URL?.trim() ||
    process.env.NEXT_PUBLIC_CF_PUBLIC_CATALOG_URL?.trim() ||
    ""
  ).trim();
  const learnedPublicUrl =
    catalogPublicUrl && /^https?:\/\//i.test(catalogPublicUrl)
      ? catalogPublicUrl.replace(/[^/]+(\?.*)?$/, VALI_LEARNED_R2_KEY)
      : "";

  return {
    configured,
    accountId,
    accessKeyId,
    secretAccessKey,
    bucketName,
    learnedKey: VALI_LEARNED_R2_KEY,
    learnedPublicUrl,
  };
}

function getOrCreateS3Client(cfg: ReturnType<typeof getR2Config>): S3Client {
  const fingerprint = `${cfg.accountId}:${cfg.accessKeyId}:${cfg.bucketName}`;
  if (globalLearnedState.__ytlLearnedS3Client?.fingerprint === fingerprint) {
    return globalLearnedState.__ytlLearnedS3Client.client;
  }
  const client = new S3Client({
    region: "auto",
    endpoint: `https://${cfg.accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: cfg.accessKeyId,
      secretAccessKey: cfg.secretAccessKey,
    },
  });
  globalLearnedState.__ytlLearnedS3Client = { fingerprint, client };
  return client;
}

export function isLearnedR2Configured(): boolean {
  return getR2Config().configured;
}

export async function getLearnedBrainServer(options?: {
  forceRefresh?: boolean;
}): Promise<ValiLearnedBrainSnapshot> {
  const force = Boolean(options?.forceRefresh);
  const cached = globalLearnedState.__ytlLearnedBrainCache;
  if (!force && cached && Date.now() - cached.ts < CACHE_TTL_MS) {
    return cached.data;
  }

  const cfg = getR2Config();

  // 1. Prefer public R2 URL (fast edge CDN read, 0 S3 Class B ops)
  if (!force && cfg.learnedPublicUrl) {
    try {
      const res = await fetch(cfg.learnedPublicUrl, {
        next: { revalidate: 120 },
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(3500),
      });
      if (res.ok) {
        const raw = await res.json();
        const normalized = normalizeLearnedBrainSnapshot(raw);
        globalLearnedState.__ytlLearnedBrainCache = { data: normalized, ts: Date.now() };
        return normalized;
      }
    } catch {
      // fall through to S3 read or empty snapshot
    }
  }

  // 2. Authenticated S3 read (used by Admin fresh reads or before public CDN warms)
  if (cfg.configured) {
    try {
      const s3 = getOrCreateS3Client(cfg);
      const out = await s3.send(
        new GetObjectCommand({ Bucket: cfg.bucketName, Key: cfg.learnedKey })
      );
      const bodyStr = await out.Body?.transformToString("utf-8");
      if (bodyStr) {
        const normalized = normalizeLearnedBrainSnapshot(JSON.parse(bodyStr));
        globalLearnedState.__ytlLearnedBrainCache = { data: normalized, ts: Date.now() };
        return normalized;
      }
    } catch {
      // Missing object on first run is completely normal
    }
  }

  const empty = cached?.data || createEmptyLearnedBrain();
  globalLearnedState.__ytlLearnedBrainCache = { data: empty, ts: Date.now() };
  return empty;
}

export async function saveLearnedBrainServer(
  snapshot: ValiLearnedBrainSnapshot
): Promise<{ saved: boolean; snapshot: ValiLearnedBrainSnapshot; error?: string }> {
  const normalized = normalizeLearnedBrainSnapshot(snapshot);
  globalLearnedState.__ytlLearnedBrainCache = { data: normalized, ts: Date.now() };

  const cfg = getR2Config();
  if (!cfg.configured) {
    return { saved: false, snapshot: normalized, error: "R2 no configurado en el servidor." };
  }

  try {
    const s3 = getOrCreateS3Client(cfg);
    await s3.send(
      new PutObjectCommand({
        Bucket: cfg.bucketName,
        Key: cfg.learnedKey,
        Body: JSON.stringify(normalized),
        ContentType: "application/json; charset=utf-8",
        CacheControl: "public, max-age=60, s-maxage=120",
      })
    );
    return { saved: true, snapshot: normalized };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error("[vali-learned-r2] Save failed:", msg);
    return { saved: false, snapshot: normalized, error: msg };
  }
}

/**
 * 100% automatic learning from Gemini replies with strict safety filters and 3 MB hard lock.
 * - If the answer matches an existing neural topic -> stores ONLY the new user phrasing as a synonym.
 * - Otherwise -> stores { question, answer } as new learned Q&A.
 * - Once size hits 3 MB, sets `locked: true` and stops saving permanently until Admin deletes entries.
 */
export async function autoLearnFromGeminiReply(params: {
  userQuery: string;
  geminiAnswer: string;
}): Promise<void> {
  if (!isLearnedR2Configured()) return;

  const check = validateLearnedCandidate(params.userQuery, params.geminiAnswer);
  if (!check.ok) return;

  const current = await getLearnedBrainServer({ forceRefresh: false });
  if (current.paused || current.locked) return;

  const answerTopic = detectBestTopicMatch(params.geminiAnswer);
  const queryTopic = detectBestTopicMatch(params.userQuery);
  const matchedIntent = answerTopic?.topicId || queryTopic?.topicId;

  const result = matchedIntent
    ? addLearnedSynonym(current, params.userQuery, matchedIntent)
    : addLearnedQA(current, params.userQuery, params.geminiAnswer);

  if (result.added || result.reason === "limit_reached") {
    await saveLearnedBrainServer(result.snapshot);
  }
}
