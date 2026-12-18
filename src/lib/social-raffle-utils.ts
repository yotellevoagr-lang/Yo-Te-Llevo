export type SocialPlatform = "instagram" | "facebook" | "tiktok" | "youtube";

export interface ParsedSocialPost {
  platform: SocialPlatform;
  originalUrl: string;
  canonicalUrl: string;
  postId: string;
  embedUrl: string | null;
  postKind: "post" | "reel" | "video" | "short";
}

export interface SocialComment {
  id: string;
  username: string; // normalized lowercase handle without leading @, e.g. "maria_viajes"
  displayHandle: string; // e.g. "@maria_viajes"
  text: string;
  mentions: string[]; // unique lowercase handles mentioned (excluding author)
  hashtags: string[]; // unique lowercase hashtags without #
  rawIndex: number;
  isBonus?: boolean;
}

export interface SocialRaffleFilterConfig {
  winnersCount: number;
  alternatesCount: number;
  deduplicateUsers: boolean;
  maxEntriesPerUser: number; // used when deduplicateUsers === false (0 = unlimited)
  minMentions: number;
  requiredKeyword: string;
  excludedUsernames: string[]; // handles without @
  brandHandle?: string; // if set, brand self-mentions do not count as "friend mentions"
}

export interface ExcludedSocialComment {
  comment: SocialComment;
  reason: string;
  code: "excluded_user" | "missing_keyword" | "insufficient_mentions" | "duplicate_user";
}

export interface SocialFilterResult {
  eligible: SocialComment[];
  excluded: ExcludedSocialComment[];
  stats: {
    totalComments: number;
    uniqueUsersRaw: number;
    eligibleComments: number;
    eligibleUniqueUsers: number;
    excludedDuplicate: number;
    excludedMentions: number;
    excludedKeyword: number;
    excludedAccounts: number;
  };
}

export interface SocialWinnerEntry {
  position: number;
  role: "winner" | "alternate";
  username: string;
  displayHandle: string;
  commentText: string;
  mentions: string[];
  hashtags: string[];
  commentId: string;
}

export interface SocialDrawResult {
  id: string;
  verificationCode: string;
  drawnAt: string; // ISO string
  postId: string;
  postTitle: string;
  postUrl: string;
  platform: SocialPlatform;
  prizeTitle: string;
  winners: SocialWinnerEntry[];
  alternates: SocialWinnerEntry[];
  totalComments: number;
  eligibleCount: number;
  uniqueEligibleUsers: number;
  filterSummary: string;
}

export interface SavedSocialPost {
  id: string;
  platform: SocialPlatform;
  url: string;
  canonicalUrl: string;
  embedUrl: string | null;
  postCode: string;
  postKind: "post" | "reel" | "video" | "short";
  title: string;
  caption?: string;
  authorName?: string;
  thumbnailUrl?: string;
  prizeTitle?: string;
  rawCommentsText?: string;
  commentsCount: number;
  lastDrawCode?: string;
  lastDrawAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SocialRafflesSettingsDoc {
  linkedInstagramHandle?: string;
  linkedFacebookPage?: string;
  linkedTiktokHandle?: string;
  posts: SavedSocialPost[];
  history: SocialDrawResult[];
  updatedAt?: string;
}

export const DEFAULT_SOCIAL_FILTER_CONFIG: SocialRaffleFilterConfig = {
  winnersCount: 1,
  alternatesCount: 2,
  deduplicateUsers: true,
  maxEntriesPerUser: 0,
  minMentions: 0,
  requiredKeyword: "",
  excludedUsernames: [],
  brandHandle: "",
};

export const SOCIAL_PLATFORM_META: Record<
  SocialPlatform,
  {
    label: string;
    shortLabel: string;
    accentClass: string;
    profileBaseUrl: string;
  }
> = {
  instagram: {
    label: "Instagram",
    shortLabel: "IG",
    accentClass: "text-pink-600 dark:text-pink-400",
    profileBaseUrl: "https://www.instagram.com/",
  },
  facebook: {
    label: "Facebook",
    shortLabel: "FB",
    accentClass: "text-blue-600 dark:text-blue-400",
    profileBaseUrl: "https://www.facebook.com/",
  },
  tiktok: {
    label: "TikTok",
    shortLabel: "TT",
    accentClass: "text-foreground",
    profileBaseUrl: "https://www.tiktok.com/@",
  },
  youtube: {
    label: "YouTube",
    shortLabel: "YT",
    accentClass: "text-red-600 dark:text-red-400",
    profileBaseUrl: "https://www.youtube.com/@",
  },
};

export function normalizeSocialText(value: string): string {
  return (value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function normalizeHandle(raw: string): string {
  return (raw || "")
    .trim()
    .replace(/^@+/, "")
    .replace(/[:,;]+$/, "")
    .toLowerCase()
    .replace(/\s+/g, "");
}

export function parseSocialPostUrl(rawUrl: string): ParsedSocialPost | null {
  const trimmed = (rawUrl || "").trim();
  if (!trimmed) return null;

  let urlObj: URL;
  try {
    urlObj = new URL(trimmed.startsWith("http") ? trimmed : `https://${trimmed}`);
  } catch {
    return null;
  }

  const host = urlObj.hostname.toLowerCase().replace(/^www\./, "").replace(/^m\./, "");
  const pathname = urlObj.pathname.replace(/\/+$/, "");

  // Instagram
  if (host === "instagram.com" || host === "instagr.am") {
    const match = pathname.match(/^\/(?:[^/]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
    if (!match) return null;
    const rawKind = match[1].toLowerCase();
    const postId = match[2];
    const kindPath = rawKind === "reels" ? "reel" : rawKind;
    const canonicalUrl = `https://www.instagram.com/${kindPath}/${postId}/`;
    const embedUrl = `https://www.instagram.com/${kindPath}/${postId}/embed/captioned/`;
    return {
      platform: "instagram",
      originalUrl: trimmed,
      canonicalUrl,
      postId,
      embedUrl,
      postKind: kindPath === "p" ? "post" : "reel",
    };
  }

  // YouTube
  if (host === "youtube.com" || host === "youtu.be") {
    let videoId = "";
    let postKind: "video" | "short" = "video";
    if (host === "youtu.be") {
      videoId = pathname.replace(/^\//, "").split("/")[0] || "";
    } else if (pathname.startsWith("/shorts/")) {
      videoId = pathname.replace("/shorts/", "").split("/")[0] || "";
      postKind = "short";
    } else if (pathname.startsWith("/embed/")) {
      videoId = pathname.replace("/embed/", "").split("/")[0] || "";
    } else {
      videoId = urlObj.searchParams.get("v") || "";
    }
    if (!videoId) return null;
    return {
      platform: "youtube",
      originalUrl: trimmed,
      canonicalUrl:
        postKind === "short"
          ? `https://www.youtube.com/shorts/${videoId}`
          : `https://www.youtube.com/watch?v=${videoId}`,
      postId: videoId,
      embedUrl: `https://www.youtube.com/embed/${videoId}`,
      postKind,
    };
  }

  // TikTok
  if (host === "tiktok.com" || host === "vm.tiktok.com" || host === "vt.tiktok.com") {
    const vidMatch = pathname.match(/\/video\/(\d+)/);
    const postId = vidMatch?.[1] || pathname.replace(/^\//, "") || "tiktok";
    const canonicalUrl = urlObj.toString();
    return {
      platform: "tiktok",
      originalUrl: trimmed,
      canonicalUrl,
      postId,
      embedUrl: vidMatch?.[1] ? `https://www.tiktok.com/embed/v2/${vidMatch[1]}` : null,
      postKind: "video",
    };
  }

  // Facebook
  if (host === "facebook.com" || host === "fb.watch" || host === "fb.com") {
    const canonicalUrl = urlObj.toString();
    const idMatch =
      pathname.match(/\/(?:posts|videos|reel|permalink)\/([^/]+)/i) ||
      pathname.match(/\/([^/]+)$/);
    const postId = urlObj.searchParams.get("story_fbid") || idMatch?.[1] || "fb-post";
    const isVideo = /\/(videos|reel)\//i.test(pathname) || host === "fb.watch";
    const embedUrl = isVideo
      ? `https://www.facebook.com/plugins/video.php?href=${encodeURIComponent(canonicalUrl)}&show_text=true&width=500`
      : `https://www.facebook.com/plugins/post.php?href=${encodeURIComponent(canonicalUrl)}&show_text=true&width=500`;
    return {
      platform: "facebook",
      originalUrl: trimmed,
      canonicalUrl,
      postId,
      embedUrl,
      postKind: isVideo ? "video" : "post",
    };
  }

  return null;
}

const UI_NOISE_PATTERNS: RegExp[] = [
  /^\d+\s*(me gusta|likes?|like|reacciones?|respuestas?|replies?)$/i,
  /^(me gusta|like|responder|reply|ver traduccion|ver traducción|see translation|ocultar respuestas|hide replies|editado|edited|autor|author|creador|creator|fijado|pinned|verificado|verified|seguir|follow|siguiendo|following|mas opciones|más opciones|more options|comentarios|comments)$/i,
  /^ver\s+(las\s+)?\d*\s*respuestas?(\s*\(\d+\))?$/i,
  /^view\s+(all\s+)?\d*\s*replies?(\s*\(\d+\))?$/i,
  /^\d+\s*(s|seg|m|min|h|hs|hr|hrs|d|dia|dias|día|días|sem|w|wk|mes|meses|mo|a|ano|año|y|yr)\.?$/i,
  /^hace\s+\d+\s+\w+$/i,
  /^\d+\s+(seconds?|minutes?|hours?|days?|weeks?|months?|years?)\s+ago$/i,
  /^foto del perfil de\s+/i,
  /^profile picture of\s+/i,
  /^.+?'s profile picture$/i,
  /^[·•\-–—]+$/,
];

function isUiNoiseLine(line: string): boolean {
  const clean = line.trim();
  if (!clean) return true;
  return UI_NOISE_PATTERNS.some((re) => re.test(clean));
}

function isLikelyStandaloneHandle(line: string): boolean {
  const clean = line.trim();
  // Instagram/TikTok handles: letters, digits, dots, underscores, 2-32 chars, no spaces
  return /^@?[A-Za-z0-9._]{2,32}$/.test(clean) && !/^\d+$/.test(clean);
}

export function extractMentions(text: string, excludeAuthorHandle?: string): string[] {
  const matches = text.match(/(?:^|[\s(,.;:!?¡¿])@([A-Za-z0-9._]{1,32})/g) || [];
  const author = excludeAuthorHandle ? normalizeHandle(excludeAuthorHandle) : "";
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of matches) {
    const idx = raw.indexOf("@");
    const handle = normalizeHandle(raw.slice(idx + 1).replace(/[.,;:!?)]+$/, ""));
    if (!handle || handle === author || seen.has(handle)) continue;
    seen.add(handle);
    result.push(handle);
  }
  return result;
}

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#([A-Za-z0-9_\u00C0-\u024F]{1,40})/g) || [];
  const seen = new Set<string>();
  const result: string[] = [];

  for (const raw of matches) {
    const tag = normalizeSocialText(raw.slice(1));
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    result.push(tag);
  }
  return result;
}

function makeComment(
  rawUsername: string,
  text: string,
  rawIndex: number,
  isBonus = false
): SocialComment {
  const username = normalizeHandle(rawUsername) || `participante_${rawIndex + 1}`;
  const cleanText = text.trim();
  return {
    id: `c-${rawIndex + 1}-${username}`,
    username,
    displayHandle: `@${username}`,
    text: cleanText,
    mentions: extractMentions(cleanText, username),
    hashtags: extractHashtags(cleanText),
    rawIndex,
    isBonus,
  };
}

/**
 * Smart multi-format comment parser supporting:
 * 1) Raw Instagram / Facebook / TikTok copy-paste blocks (strips UI noise like "Me gusta", "Responder", "2 d", "Foto del perfil de...")
 * 2) Inline formats: "@user: comment", "user - comment", "user | comment", TSV/CSV
 * 3) Simple list of handles or names (one per line)
 */
export function parseSocialComments(rawInput: string): SocialComment[] {
  if (!rawInput || !rawInput.trim()) return [];

  const rawLines = rawInput
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim());

  // Detect if raw input looks like Instagram/FB multi-line copy-paste (has noise lines or "foto del perfil de")
  const hasInstagramBlockMarkers = rawLines.some(
    (l) =>
      /^foto del perfil de\s+/i.test(l) ||
      /^profile picture of\s+/i.test(l) ||
      /^(responder|reply|ver traduccion|ver traducción|see translation)$/i.test(l) ||
      /^\d+\s*(me gusta|likes?)$/i.test(l)
  );

  // Filter out empty & pure UI noise lines first
  const meaningfulLines: { text: string; isAvatarHeader: boolean; avatarUser?: string }[] = [];
  for (const line of rawLines) {
    if (!line) continue;
    const esAvatar = line.match(/^foto del perfil de\s+(@?[A-Za-z0-9._]+)/i);
    if (esAvatar) {
      meaningfulLines.push({
        text: line,
        isAvatarHeader: true,
        avatarUser: normalizeHandle(esAvatar[1]),
      });
      continue;
    }
    const enAvatar = line.match(/^profile picture of\s+(@?[A-Za-z0-9._]+)/i);
    if (enAvatar) {
      meaningfulLines.push({
        text: line,
        isAvatarHeader: true,
        avatarUser: normalizeHandle(enAvatar[1]),
      });
      continue;
    }
    if (isUiNoiseLine(line)) continue;
    meaningfulLines.push({ text: line, isAvatarHeader: false });
  }

  const parsed: SocialComment[] = [];

  if (hasInstagramBlockMarkers) {
    let currentAuthor: string | null = null;
    let commentBuffer: string[] = [];

    const flush = () => {
      if (currentAuthor) {
        parsed.push(makeComment(currentAuthor, commentBuffer.join(" "), parsed.length));
      }
      currentAuthor = null;
      commentBuffer = [];
    };

    for (let i = 0; i < meaningfulLines.length; i++) {
      const item = meaningfulLines[i];
      if (item.isAvatarHeader && item.avatarUser) {
        flush();
        currentAuthor = item.avatarUser;
        // Skip immediate duplicate username line right below avatar header
        const next = meaningfulLines[i + 1];
        if (next && !next.isAvatarHeader && normalizeHandle(next.text) === currentAuthor) {
          i++;
        }
        continue;
      }

      // If no avatar headers were present (e.g. partial copy with "Responder"/"Me gusta"), treat standalone handle before text as new author
      const line = item.text;
      if (!currentAuthor && isLikelyStandaloneHandle(line)) {
        currentAuthor = normalizeHandle(line);
        continue;
      }

      if (
        currentAuthor &&
        commentBuffer.length > 0 &&
        isLikelyStandaloneHandle(line) &&
        !line.startsWith("@") &&
        meaningfulLines[i + 1] &&
        !meaningfulLines[i + 1].isAvatarHeader
      ) {
        flush();
        currentAuthor = normalizeHandle(line);
        continue;
      }

      if (!currentAuthor) {
        // Inline fallback inside mixed block
        const inlineMatch = line.match(/^(@?[A-Za-z0-9._]{2,32})\s*[:|\t-]\s+(.+)$/);
        if (inlineMatch) {
          parsed.push(makeComment(inlineMatch[1], inlineMatch[2], parsed.length));
        } else {
          commentBuffer.push(line);
        }
      } else {
        commentBuffer.push(line);
      }
    }
    flush();

    if (parsed.length > 0) {
      return parsed;
    }
  }

  // Non-block mode: parse line-by-line (inline @user: text, TSV, CSV, or standalone handles/names)
  const cleanLines = meaningfulLines.filter((l) => !l.isAvatarHeader).map((l) => l.text);

  // Skip CSV header row if present
  let startIdx = 0;
  if (
    cleanLines.length > 1 &&
    /^(usuario|username|user|cuenta|handle|nombre)\s*[,;\t]/i.test(cleanLines[0])
  ) {
    startIdx = 1;
  }

  for (let i = startIdx; i < cleanLines.length; i++) {
    const line = cleanLines[i];

    // 1. Tab-separated (Google Sheets / Excel copy)
    if (line.includes("\t")) {
      const parts = line.split("\t").map((p) => p.trim());
      if (parts[0]) {
        parsed.push(makeComment(parts[0], parts.slice(1).join(" "), parsed.length));
        continue;
      }
    }

    // 2. Inline "@usuario: comentario" or "usuario: comentario" or "usuario | comentario" or "usuario - comentario"
    const inlineMatch = line.match(
      /^(@?[A-Za-z0-9._]{2,32})\s*(?::|\||–|—| - )\s*(.*)$/
    );
    if (inlineMatch) {
      parsed.push(makeComment(inlineMatch[1], inlineMatch[2] || "", parsed.length));
      continue;
    }

    // 3. CSV "usuario,comentario" or "usuario;comentario" (when first token looks like a handle)
    const csvMatch = line.match(/^"?(@?[A-Za-z0-9._]{2,32})"?\s*[,;]\s*"?(.+?)"?$/);
    if (csvMatch) {
      parsed.push(makeComment(csvMatch[1], csvMatch[2], parsed.length));
      continue;
    }

    // 4. Two-line pair: standalone handle followed by a comment line (when next line is NOT a standalone handle)
    if (
      isLikelyStandaloneHandle(line) &&
      i + 1 < cleanLines.length &&
      !isLikelyStandaloneHandle(cleanLines[i + 1]) &&
      !cleanLines[i + 1].match(/^(@?[A-Za-z0-9._]{2,32})\s*(?::|\|| - )/)
    ) {
      parsed.push(makeComment(line, cleanLines[i + 1], parsed.length));
      i++;
      continue;
    }

    // 5. Handle followed by space and comment ("@maria_ok Quiero ganar @juan")
    const spaceHandleMatch = line.match(/^@([A-Za-z0-9._]{2,32})\s+(.+)$/);
    if (spaceHandleMatch) {
      parsed.push(makeComment(spaceHandleMatch[1], spaceHandleMatch[2], parsed.length));
      continue;
    }

    // 6. Standalone handle or participant name
    const cleanName = line.replace(/^@+/, "").trim();
    if (cleanName) {
      const handle = cleanName.includes(" ")
        ? normalizeSocialText(cleanName).replace(/[^a-z0-9]+/g, "_")
        : normalizeHandle(cleanName);
      parsed.push(makeComment(handle, cleanName.includes(" ") ? cleanName : "", parsed.length));
    }
  }

  return parsed;
}

export function applySocialRaffleFilters(
  comments: SocialComment[],
  config: SocialRaffleFilterConfig
): SocialFilterResult {
  const excludedSet = new Set(
    (config.excludedUsernames || []).map(normalizeHandle).filter(Boolean)
  );
  const brandHandle = config.brandHandle ? normalizeHandle(config.brandHandle) : "";
  const normalizedKeyword = normalizeSocialText(config.requiredKeyword || "");
  const minMentions = Math.max(0, Math.floor(config.minMentions || 0));
  const maxPerUser = config.deduplicateUsers
    ? 1
    : Math.max(0, Math.floor(config.maxEntriesPerUser || 0));

  const eligible: SocialComment[] = [];
  const excluded: ExcludedSocialComment[] = [];
  const userAcceptedCount = new Map<string, number>();
  const uniqueUsersRaw = new Set<string>();

  let excludedDuplicate = 0;
  let excludedMentions = 0;
  let excludedKeyword = 0;
  let excludedAccounts = 0;

  for (const comment of comments) {
    uniqueUsersRaw.add(comment.username);

    // 1. Excluded accounts check
    if (excludedSet.has(comment.username)) {
      excludedAccounts += 1;
      excluded.push({
        comment,
        code: "excluded_user",
        reason: "Cuenta excluida manualmente",
      });
      continue;
    }

    // Bonus/manual entries bypass mention/keyword checks if marked isBonus
    if (!comment.isBonus) {
      // 2. Keyword / hashtag check
      if (normalizedKeyword) {
        const cleanBody = normalizeSocialText(comment.text);
        const keywordNoHash = normalizedKeyword.replace(/^#/, "");
        const hasMatch =
          cleanBody.includes(normalizedKeyword) ||
          comment.hashtags.includes(keywordNoHash);
        if (!hasMatch) {
          excludedKeyword += 1;
          excluded.push({
            comment,
            code: "missing_keyword",
            reason: `Falta "${config.requiredKeyword.trim()}"`,
          });
          continue;
        }
      }

      // 3. Minimum mentions check (excluding brand handle if configured)
      if (minMentions > 0) {
        const validMentions = brandHandle
          ? comment.mentions.filter((m) => m !== brandHandle)
          : comment.mentions;
        if (validMentions.length < minMentions) {
          excludedMentions += 1;
          excluded.push({
            comment,
            code: "insufficient_mentions",
            reason: `Menciones insuficientes (${validMentions.length}/${minMentions})`,
          });
          continue;
        }
      }
    }

    // 4. Duplicate / max entries per user check
    const alreadyAccepted = userAcceptedCount.get(comment.username) || 0;
    if (maxPerUser > 0 && alreadyAccepted >= maxPerUser) {
      excludedDuplicate += 1;
      excluded.push({
        comment,
        code: "duplicate_user",
        reason: config.deduplicateUsers
          ? "Usuario duplicado (ya participa)"
          : `Máximo de ${maxPerUser} participaciones por cuenta`,
      });
      continue;
    }

    userAcceptedCount.set(comment.username, alreadyAccepted + 1);
    eligible.push(comment);
  }

  return {
    eligible,
    excluded,
    stats: {
      totalComments: comments.length,
      uniqueUsersRaw: uniqueUsersRaw.size,
      eligibleComments: eligible.length,
      eligibleUniqueUsers: userAcceptedCount.size,
      excludedDuplicate,
      excludedMentions,
      excludedKeyword,
      excludedAccounts,
    },
  };
}

function getCryptoRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0;
  if (typeof globalThis !== "undefined" && globalThis.crypto?.getRandomValues) {
    const range = maxExclusive;
    const maxUint32 = 0xffffffff;
    const limit = maxUint32 - ((maxUint32 + 1) % range);
    const buf = new Uint32Array(1);
    let val = 0;
    do {
      globalThis.crypto.getRandomValues(buf);
      val = buf[0];
    } while (val > limit);
    return val % range;
  }
  return Math.floor(Math.random() * maxExclusive);
}

export function computeSocialVerificationCode(seed: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0xdeadbeef;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 0x01000193);
    h2 = Math.imul(h2 ^ ch, 0x85ebca6b);
  }
  const part1 = (h1 >>> 0).toString(16).padStart(8, "0").slice(0, 4).toUpperCase();
  const part2 = (h2 >>> 0).toString(16).padStart(8, "0").slice(0, 4).toUpperCase();
  return `SR-${part1}-${part2}`;
}

export function buildFilterSummaryText(config: SocialRaffleFilterConfig): string {
  const parts: string[] = [];
  parts.push(
    config.deduplicateUsers
      ? "Sin duplicados (1 chance por cuenta)"
      : config.maxEntriesPerUser > 0
        ? `Hasta ${config.maxEntriesPerUser} comentarios por cuenta`
        : "Múltiples comentarios permitidos"
  );
  if (config.minMentions > 0) {
    parts.push(`Mín. ${config.minMentions} ${config.minMentions === 1 ? "mención" : "menciones"}`);
  }
  if (config.requiredKeyword.trim()) {
    parts.push(`Palabra clave: ${config.requiredKeyword.trim()}`);
  }
  if (config.excludedUsernames.length > 0) {
    parts.push(`${config.excludedUsernames.length} cuentas excluidas`);
  }
  return parts.join(" · ");
}

/**
 * Picks unique winners and alternates using CSPRNG while preserving comment-count weighting
 * when deduplicateUsers is false (each eligible comment has equal probability,
 * and once a user wins they cannot win a second slot).
 */
export function runSocialRaffleDraw(params: {
  eligibleComments: SocialComment[];
  totalComments: number;
  config: SocialRaffleFilterConfig;
  postId: string;
  postTitle: string;
  postUrl: string;
  platform: SocialPlatform;
  prizeTitle: string;
  now?: Date;
}): SocialDrawResult {
  const now = params.now ?? new Date();
  const winnersTarget = Math.max(1, Math.min(20, Math.floor(params.config.winnersCount || 1)));
  const alternatesTarget = Math.max(0, Math.min(20, Math.floor(params.config.alternatesCount || 0)));

  let remainingPool = [...params.eligibleComments];
  const uniqueUsers = new Set(params.eligibleComments.map((c) => c.username)).size;

  const picked: SocialComment[] = [];
  const totalSlots = Math.min(winnersTarget + alternatesTarget, uniqueUsers);

  while (picked.length < totalSlots && remainingPool.length > 0) {
    const idx = getCryptoRandomInt(remainingPool.length);
    const chosen = remainingPool[idx];
    picked.push(chosen);
    // Remove all remaining entries for this username so the same account can't win twice
    remainingPool = remainingPool.filter((c) => c.username !== chosen.username);
  }

  const winners: SocialWinnerEntry[] = picked.slice(0, winnersTarget).map((c, idx) => ({
    position: idx + 1,
    role: "winner",
    username: c.username,
    displayHandle: c.displayHandle,
    commentText: c.text,
    mentions: c.mentions,
    hashtags: c.hashtags,
    commentId: c.id,
  }));

  const alternates: SocialWinnerEntry[] = picked.slice(winnersTarget).map((c, idx) => ({
    position: idx + 1,
    role: "alternate",
    username: c.username,
    displayHandle: c.displayHandle,
    commentText: c.text,
    mentions: c.mentions,
    hashtags: c.hashtags,
    commentId: c.id,
  }));

  const drawnAt = now.toISOString();
  const filterSummary = buildFilterSummaryText(params.config);
  const verificationSeed = [
    params.platform,
    params.postUrl,
    drawnAt,
    params.totalComments,
    params.eligibleComments.length,
    winners.map((w) => w.username).join(","),
    alternates.map((a) => a.username).join(","),
  ].join("|");

  const verificationCode = computeSocialVerificationCode(verificationSeed);

  return {
    id: `sdraw-${now.getTime()}`,
    verificationCode,
    drawnAt,
    postId: params.postId,
    postTitle: params.postTitle,
    postUrl: params.postUrl,
    platform: params.platform,
    prizeTitle: params.prizeTitle,
    winners,
    alternates,
    totalComments: params.totalComments,
    eligibleCount: params.eligibleComments.length,
    uniqueEligibleUsers: uniqueUsers,
    filterSummary,
  };
}

export function buildSocialWinnerAnnouncementText(draw: SocialDrawResult): string {
  const platformName = SOCIAL_PLATFORM_META[draw.platform].label;
  const lines = [
    `🎉 ¡TENEMOS ${draw.winners.length === 1 ? "GANADOR/A" : "GANADORES"} DEL SORTEO EN ${platformName.toUpperCase()}! 🎉`,
    "",
    draw.prizeTitle ? `🎁 Premio: ${draw.prizeTitle}` : `📌 Publicación: ${draw.postTitle}`,
    "",
    ...draw.winners.map(
      (w) => `🏆 ${w.position}° Puesto: ${w.displayHandle}${w.commentText ? ` — "${w.commentText.slice(0, 70)}${w.commentText.length > 70 ? "…" : ""}"` : ""}`
    ),
  ];

  if (draw.alternates.length > 0) {
    lines.push(
      "",
      "📋 Suplentes:",
      ...draw.alternates.map((a) => `• ${a.position}° Suplente: ${a.displayHandle}`)
    );
  }

  lines.push(
    "",
    `✅ Sorteo transparente entre ${draw.uniqueEligibleUsers} participantes válidos (${draw.totalComments} comentarios analizados).`,
    `🔒 Código de verificación: ${draw.verificationCode}`,
    "",
    "¡Felicitaciones! Escribinos por mensaje privado para coordinar tu premio."
  );

  return lines.join("\n");
}

export const SAMPLE_INSTAGRAM_COMMENTS_TEXT = `foto del perfil de camila.viajes
camila.viajes
2 d
¡Quiero viajar a Cataratas! Etiqueto a @lucas_ok y @sofia.m #yotelleveo
14 Me gusta
Responder
Ver traducción

foto del perfil de martin_sf
martin_sf
1 d
Participo con @diego.rosario @vale_99 vamos que nos vamos! #yotelleveo
8 Me gusta
Responder

foto del perfil de lucia_gomez
lucia_gomez
1 d
Me encantaría ganar este viaje @paula_b @nico_f #yotelleveo
5 Me gusta
Responder

foto del perfil de camila.viajes
camila.viajes
20 h
Comento de nuevo con @rodrigo.t y @flor_l #yotelleveo
2 Me gusta
Responder

foto del perfil de santiago.perez
santiago.perez
12 h
Participo! @carla_ok
3 Me gusta
Responder

foto del perfil de valentina.diaz
valentina.diaz
6 h
¡Sueño con ese destino! @juli_m @mati_r #yotelleveo
9 Me gusta
Responder

foto del perfil de federico_ruiz
federico_ruiz
3 h
Participando a full con @tomas.g y @agus_c #yotelleveo
4 Me gusta
Responder`;
