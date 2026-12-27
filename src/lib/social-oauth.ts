import crypto from "node:crypto";
import {
  extractHashtags,
  extractMentions,
  normalizeHandle,
  type SocialComment,
  type SocialPlatform,
} from "./social-raffle-utils";

export type SocialOAuthProvider = "meta" | "youtube" | "tiktok";

export interface ConnectedSocialAccount {
  id: string;
  platform: SocialPlatform;
  provider: SocialOAuthProvider;
  name: string;
  username: string;
  avatarUrl?: string;
  followersCount?: number;
  postsCount?: number;
  pageAccessToken?: string; // server-side only, never exposed to client
}

export interface ClientSafeSocialAccount {
  id: string;
  platform: SocialPlatform;
  provider: SocialOAuthProvider;
  name: string;
  username: string;
  avatarUrl?: string;
  followersCount?: number;
  postsCount?: number;
}

export interface LiveSocialPost {
  id: string;
  platform: SocialPlatform;
  accountId: string;
  title: string;
  caption: string;
  thumbnailUrl?: string;
  mediaType: "IMAGE" | "VIDEO" | "CAROUSEL_ALBUM" | "REEL" | "POST";
  permalink: string;
  createdAt: string;
  likesCount: number;
  commentsCount: number;
}

interface PendingStateEntry {
  nonceHash: string;
  provider: SocialOAuthProvider;
  expiresAt: number;
}

interface ProviderTokenBundle {
  accessToken: string;
  refreshToken?: string;
  expiresAt: number;
  accounts: ConnectedSocialAccount[];
}

interface SocialSessionEntry {
  providers: Partial<Record<SocialOAuthProvider, ProviderTokenBundle>>;
  expiresAt: number;
}

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 3000;

const globalStore = globalThis as typeof globalThis & {
  __socialOAuthPendingStates?: Map<string, PendingStateEntry>;
  __socialOAuthSessions?: Map<string, SocialSessionEntry>;
};

const pendingStates = (globalStore.__socialOAuthPendingStates ??= new Map());
const sessions = (globalStore.__socialOAuthSessions ??= new Map());

export const SOCIAL_STATE_COOKIE = "social_oauth_state_nonce";
export const SOCIAL_SESSION_COOKIE = "social_oauth_session";
export const SOCIAL_CALLBACK_PATH = "/auth/social-callback";

export function getAppUrl(): string {
  const raw =
    process.env["APP_URL"] ||
    process.env["NEXT_PUBLIC_APP_URL"] ||
    "http://localhost:3000";
  return raw.replace(/\/+$/, "");
}

export function getExpectedOrigin(): string {
  try {
    return new URL(getAppUrl()).origin;
  } catch {
    return "http://localhost:3000";
  }
}

export function isAllowedRequestOrigin(originHeader: string | undefined | null): boolean {
  if (!originHeader) return false;
  return originHeader === getExpectedOrigin();
}

export function getSocialRedirectUri(): string {
  return `${getAppUrl()}${SOCIAL_CALLBACK_PATH}`;
}

export function getProviderEnvStatus(): Record<
  SocialOAuthProvider,
  { configured: boolean; missingVars: string[] }
> {
  const metaMissing: string[] = [];
  if (!process.env["META_APP_ID"]) metaMissing.push("META_APP_ID");
  if (!process.env["META_APP_SECRET"]) metaMissing.push("META_APP_SECRET");

  const ytMissing: string[] = [];
  if (!process.env["YOUTUBE_CLIENT_ID"]) ytMissing.push("YOUTUBE_CLIENT_ID");
  if (!process.env["YOUTUBE_CLIENT_SECRET"]) ytMissing.push("YOUTUBE_CLIENT_SECRET");

  const ttMissing: string[] = [];
  if (!process.env["TIKTOK_CLIENT_ID"]) ttMissing.push("TIKTOK_CLIENT_ID");
  if (!process.env["TIKTOK_CLIENT_SECRET"]) ttMissing.push("TIKTOK_CLIENT_SECRET");

  return {
    meta: { configured: metaMissing.length === 0, missingVars: metaMissing },
    youtube: { configured: ytMissing.length === 0, missingVars: ytMissing },
    tiktok: { configured: ttMissing.length === 0, missingVars: ttMissing },
  };
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

export function createSocialOAuthState(provider: SocialOAuthProvider): {
  state: string;
  nonce: string;
} {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }

  const state = crypto.randomBytes(32).toString("hex");
  const nonce = crypto.randomBytes(32).toString("hex");
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    provider,
    expiresAt: now + STATE_TTL_MS,
  });

  return { state, nonce };
}

export function consumeSocialOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined
): { valid: boolean; provider?: SocialOAuthProvider } {
  if (!incomingState || !cookieNonce) return { valid: false };
  const entry = pendingStates.get(incomingState);
  if (!entry) return { valid: false };
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return { valid: false };

  const expectedBuf = Buffer.from(entry.nonceHash, "utf8");
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), "utf8");
  if (
    expectedBuf.length !== actualBuf.length ||
    !crypto.timingSafeEqual(expectedBuf, actualBuf)
  ) {
    return { valid: false };
  }

  return { valid: true, provider: entry.provider };
}

export function getOrCreateSessionId(existingId?: string): string {
  if (existingId && sessions.has(existingId)) {
    const entry = sessions.get(existingId);
    if (entry && entry.expiresAt > Date.now()) {
      return existingId;
    }
  }
  return crypto.randomBytes(32).toString("hex");
}

export function saveProviderConnection(
  sessionId: string,
  provider: SocialOAuthProvider,
  bundle: ProviderTokenBundle
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }

  const existing = sessions.get(sessionId);
  sessions.set(sessionId, {
    providers: {
      ...(existing?.providers || {}),
      [provider]: bundle,
    },
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSocialSession(sessionId: string | undefined): SocialSessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function disconnectSocialProvider(
  sessionId: string | undefined,
  provider?: SocialOAuthProvider
): void {
  if (!sessionId) return;
  if (!provider) {
    sessions.delete(sessionId);
    return;
  }
  const entry = sessions.get(sessionId);
  if (!entry) return;
  delete entry.providers[provider];
  if (Object.keys(entry.providers).length === 0) {
    sessions.delete(sessionId);
  }
}

export function stripTokensForClient(
  accounts: ConnectedSocialAccount[]
): ClientSafeSocialAccount[] {
  return accounts.map(({ pageAccessToken: _omit, ...safe }) => safe);
}

export function buildProviderAuthorizeUrl(
  provider: SocialOAuthProvider,
  state: string
): { url?: string; error?: string; missingVars?: string[] } {
  const redirectUri = getSocialRedirectUri();
  const envStatus = getProviderEnvStatus()[provider];
  if (!envStatus.configured) {
    return {
      error: `Faltan configurar las credenciales del servidor: ${envStatus.missingVars.join(", ")}.`,
      missingVars: envStatus.missingVars,
    };
  }

  if (provider === "meta") {
    const params = new URLSearchParams({
      client_id: process.env["META_APP_ID"] || "",
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "instagram_basic,instagram_manage_comments,pages_show_list,pages_read_engagement",
      state,
    });
    return { url: `https://www.facebook.com/v21.0/dialog/oauth?${params.toString()}` };
  }

  if (provider === "youtube") {
    const params = new URLSearchParams({
      client_id: process.env["YOUTUBE_CLIENT_ID"] || "",
      redirect_uri: redirectUri,
      response_type: "code",
      scope: "https://www.googleapis.com/auth/youtube.readonly",
      access_type: "offline",
      prompt: "consent",
      state,
    });
    return { url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}` };
  }

  // TikTok Login Kit v2
  const params = new URLSearchParams({
    client_key: process.env["TIKTOK_CLIENT_ID"] || "",
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "user.info.basic,video.list",
    state,
  });
  return { url: `https://www.tiktok.com/v2/auth/authorize/?${params.toString()}` };
}

export function renderSocialOAuthCallbackHtml(
  success: boolean,
  provider?: SocialOAuthProvider,
  errorMessage?: string
): string {
  const payload = success
    ? { type: "OAUTH_AUTH_SUCCESS", provider }
    : {
        type: "OAUTH_AUTH_ERROR",
        provider,
        error: errorMessage || "Error de autenticación",
      };
  const safeJson = JSON.stringify(payload).replace(/</g, "\\u003c");
  const statusText = success
    ? "Cuenta conectada correctamente. Esta ventana se cerrará automáticamente."
    : "No se pudo completar la conexión. Podés cerrar esta ventana e intentar nuevamente.";

  return `<!doctype html>
<html lang="es">
  <head><meta charset="utf-8" /><title>Conexión de Red Social</title></head>
  <body style="font-family:system-ui,sans-serif;padding:24px;text-align:center;background:#0f172a;color:#f8fafc;">
    <script>
      (function () {
        var msg = ${safeJson};
        if (window.opener) {
          window.opener.postMessage(msg, window.location.origin);
          window.close();
        } else {
          window.location.href = '/admin/dashboard/raffles';
        }
      })();
    </script>
    <p>${statusText}</p>
  </body>
</html>`;
}

// ==========================================
// REAL PROVIDER TOKEN EXCHANGE & DISCOVERY
// ==========================================

export async function exchangeCodeAndDiscoverAccounts(
  provider: SocialOAuthProvider,
  code: string
): Promise<ProviderTokenBundle> {
  const redirectUri = getSocialRedirectUri();

  if (provider === "meta") {
    const appId = process.env["META_APP_ID"] || "";
    const appSecret = process.env["META_APP_SECRET"] || "";

    // 1. Exchange code -> short-lived token
    const tokenParams = new URLSearchParams({
      client_id: appId,
      client_secret: appSecret,
      redirect_uri: redirectUri,
      code,
    });
    const tokenRes = await fetch(
      `https://graph.facebook.com/v21.0/oauth/access_token?${tokenParams.toString()}`
    );
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error?.message || "No se pudo obtener el token de Meta.");
    }

    let userToken = tokenData.access_token;
    let expiresInSec = tokenData.expires_in || 3600;

    // 2. Upgrade to long-lived token (60 days)
    try {
      const longParams = new URLSearchParams({
        grant_type: "fb_exchange_token",
        client_id: appId,
        client_secret: appSecret,
        fb_exchange_token: userToken,
      });
      const longRes = await fetch(
        `https://graph.facebook.com/v21.0/oauth/access_token?${longParams.toString()}`
      );
      if (longRes.ok) {
        const longData = (await longRes.json()) as {
          access_token?: string;
          expires_in?: number;
        };
        if (longData.access_token) {
          userToken = longData.access_token;
          expiresInSec = longData.expires_in || 60 * 24 * 3600;
        }
      }
    } catch {
      // Keep short-lived token if long-lived exchange fails
    }

    // 3. Discover connected Facebook Pages + Instagram Business Accounts
    const pagesUrl = new URL("https://graph.facebook.com/v21.0/me/accounts");
    pagesUrl.searchParams.set(
      "fields",
      "id,name,access_token,fan_count,picture{url},instagram_business_account{id,username,name,profile_picture_url,followers_count,media_count}"
    );
    pagesUrl.searchParams.set("access_token", userToken);

    const pagesRes = await fetch(pagesUrl.toString());
    const pagesJson = (await pagesRes.json()) as {
      data?: Array<{
        id: string;
        name: string;
        access_token?: string;
        fan_count?: number;
        picture?: { data?: { url?: string } };
        instagram_business_account?: {
          id: string;
          username?: string;
          name?: string;
          profile_picture_url?: string;
          followers_count?: number;
          media_count?: number;
        };
      }>;
      error?: { message?: string };
    };

    if (!pagesRes.ok) {
      throw new Error(
        pagesJson.error?.message || "No se pudieron listar tus páginas de Facebook e Instagram."
      );
    }

    const accounts: ConnectedSocialAccount[] = [];
    for (const page of pagesJson.data || []) {
      accounts.push({
        id: page.id,
        platform: "facebook",
        provider: "meta",
        name: page.name,
        username: page.name,
        avatarUrl: page.picture?.data?.url,
        followersCount: page.fan_count,
        pageAccessToken: page.access_token || userToken,
      });

      if (page.instagram_business_account?.id) {
        const ig = page.instagram_business_account;
        accounts.push({
          id: ig.id,
          platform: "instagram",
          provider: "meta",
          name: ig.name || ig.username || page.name,
          username: ig.username || page.name,
          avatarUrl: ig.profile_picture_url || page.picture?.data?.url,
          followersCount: ig.followers_count,
          postsCount: ig.media_count,
          pageAccessToken: page.access_token || userToken,
        });
      }
    }

    return {
      accessToken: userToken,
      expiresAt: Date.now() + expiresInSec * 1000,
      accounts,
    };
  }

  if (provider === "youtube") {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: process.env["YOUTUBE_CLIENT_ID"] || "",
        client_secret: process.env["YOUTUBE_CLIENT_SECRET"] || "",
        redirect_uri: redirectUri,
        code,
      }),
    });
    const tokenData = (await tokenRes.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!tokenRes.ok || !tokenData.access_token) {
      throw new Error(tokenData.error_description || "Error al conectar con YouTube.");
    }

    const chRes = await fetch(
      "https://www.googleapis.com/youtube/v3/channels?part=snippet,statistics&mine=true",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    const chJson = (await chRes.json()) as {
      items?: Array<{
        id: string;
        snippet?: {
          title?: string;
          customUrl?: string;
          thumbnails?: { default?: { url?: string } };
        };
        statistics?: { subscriberCount?: string; videoCount?: string };
      }>;
    };

    const accounts: ConnectedSocialAccount[] = (chJson.items || []).map((ch) => ({
      id: ch.id,
      platform: "youtube",
      provider: "youtube",
      name: ch.snippet?.title || "Canal de YouTube",
      username: (ch.snippet?.customUrl || ch.snippet?.title || "youtube").replace(/^@/, ""),
      avatarUrl: ch.snippet?.thumbnails?.default?.url,
      followersCount: ch.statistics?.subscriberCount
        ? Number(ch.statistics.subscriberCount)
        : undefined,
      postsCount: ch.statistics?.videoCount ? Number(ch.statistics.videoCount) : undefined,
    }));

    return {
      accessToken: tokenData.access_token,
      refreshToken: tokenData.refresh_token,
      expiresAt: Date.now() + (tokenData.expires_in || 3600) * 1000,
      accounts,
    };
  }

  // TikTok Login Kit v2 token exchange
  const ttRes = await fetch("https://open.tiktokapis.com/v2/oauth/token/", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_key: process.env["TIKTOK_CLIENT_ID"] || "",
      client_secret: process.env["TIKTOK_CLIENT_SECRET"] || "",
      code,
      grant_type: "authorization_code",
      redirect_uri: redirectUri,
    }),
  });
  const ttData = (await ttRes.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };
  if (!ttRes.ok || !ttData.access_token) {
    throw new Error(ttData.error_description || "Error al conectar con TikTok.");
  }

  const userRes = await fetch(
    "https://open.tiktokapis.com/v2/user/info/?fields=open_id,display_name,avatar_url,username",
    {
      headers: { Authorization: `Bearer ${ttData.access_token}` },
    }
  );
  const userJson = (await userRes.json()) as {
    data?: {
      user?: {
        open_id?: string;
        display_name?: string;
        username?: string;
        avatar_url?: string;
      };
    };
  };
  const u = userJson.data?.user;
  const accounts: ConnectedSocialAccount[] = u?.open_id
    ? [
        {
          id: u.open_id,
          platform: "tiktok",
          provider: "tiktok",
          name: u.display_name || u.username || "Cuenta TikTok",
          username: u.username || u.display_name || "tiktok",
          avatarUrl: u.avatar_url,
        },
      ]
    : [];

  return {
    accessToken: ttData.access_token,
    refreshToken: ttData.refresh_token,
    expiresAt: Date.now() + (ttData.expires_in || 86400) * 1000,
    accounts,
  };
}

// ==========================================
// LIVE PUBLICATIONS & COMMENTS FETCHERS
// ==========================================

export async function fetchLivePostsForAccount(
  session: SocialSessionEntry,
  platform: SocialPlatform,
  accountId: string
): Promise<LiveSocialPost[]> {
  if (platform === "instagram" || platform === "facebook") {
    const metaBundle = session.providers.meta;
    if (!metaBundle) throw new Error("Cuenta de Meta no conectada.");
    const account = metaBundle.accounts.find(
      (a) => a.platform === platform && a.id === accountId
    );
    if (!account) throw new Error("Cuenta no encontrada en esta sesión.");
    const token = account.pageAccessToken || metaBundle.accessToken;

    if (platform === "instagram") {
      const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(account.id)}/media`);
      url.searchParams.set(
        "fields",
        "id,caption,media_type,media_url,thumbnail_url,permalink,timestamp,comments_count,like_count"
      );
      url.searchParams.set("limit", "24");
      url.searchParams.set("access_token", token);

      const res = await fetch(url.toString());
      const json = (await res.json()) as {
        data?: Array<{
          id: string;
          caption?: string;
          media_type?: string;
          media_url?: string;
          thumbnail_url?: string;
          permalink?: string;
          timestamp?: string;
          comments_count?: number;
          like_count?: number;
        }>;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(json.error?.message || "No se pudieron cargar las publicaciones de Instagram.");
      }

      return (json.data || []).map((item) => {
        const caption = item.caption || "";
        const firstLine = caption.split("\n")[0]?.trim() || "Publicación de Instagram";
        const mediaType =
          item.media_type === "VIDEO"
            ? "VIDEO"
            : item.media_type === "CAROUSEL_ALBUM"
              ? "CAROUSEL_ALBUM"
              : "IMAGE";
        return {
          id: item.id,
          platform: "instagram",
          accountId: account.id,
          title: firstLine.slice(0, 80),
          caption,
          thumbnailUrl: item.thumbnail_url || item.media_url,
          mediaType,
          permalink: item.permalink || "",
          createdAt: item.timestamp || new Date().toISOString(),
          likesCount: item.like_count || 0,
          commentsCount: item.comments_count || 0,
        };
      });
    }

    // Facebook Page Posts
    const url = new URL(`https://graph.facebook.com/v21.0/${encodeURIComponent(account.id)}/posts`);
    url.searchParams.set(
      "fields",
      "id,message,story,full_picture,permalink_url,created_time,comments.limit(0).summary(true),likes.limit(0).summary(true)"
    );
    url.searchParams.set("limit", "24");
    url.searchParams.set("access_token", token);

    const res = await fetch(url.toString());
    const json = (await res.json()) as {
      data?: Array<{
        id: string;
        message?: string;
        story?: string;
        full_picture?: string;
        permalink_url?: string;
        created_time?: string;
        comments?: { summary?: { total_count?: number } };
        likes?: { summary?: { total_count?: number } };
      }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(json.error?.message || "No se pudieron cargar las publicaciones de Facebook.");
    }

    return (json.data || []).map((item) => {
      const caption = item.message || item.story || "";
      const firstLine = caption.split("\n")[0]?.trim() || "Publicación de Facebook";
      return {
        id: item.id,
        platform: "facebook",
        accountId: account.id,
        title: firstLine.slice(0, 80),
        caption,
        thumbnailUrl: item.full_picture,
        mediaType: "POST",
        permalink: item.permalink_url || "",
        createdAt: item.created_time || new Date().toISOString(),
        likesCount: item.likes?.summary?.total_count || 0,
        commentsCount: item.comments?.summary?.total_count || 0,
      };
    });
  }

  if (platform === "youtube") {
    const ytBundle = session.providers.youtube;
    if (!ytBundle) throw new Error("Cuenta de YouTube no conectada.");
    const ytAccount = ytBundle.accounts.find((a) => a.id === accountId);
    if (!ytAccount) throw new Error("Canal de YouTube no encontrado en esta sesión.");
    const headers = { Authorization: `Bearer ${ytBundle.accessToken}` };

    // Get channel uploads playlist
    const chRes = await fetch(
      `https://www.googleapis.com/youtube/v3/channels?part=contentDetails&id=${encodeURIComponent(ytAccount.id)}`,
      { headers, signal: AbortSignal.timeout(10_000) }
    );
    const chJson = (await chRes.json()) as {
      items?: Array<{ contentDetails?: { relatedPlaylists?: { uploads?: string } } }>;
    };
    const uploadsId = chJson.items?.[0]?.contentDetails?.relatedPlaylists?.uploads;
    if (!uploadsId) return [];

    const plRes = await fetch(
      `https://www.googleapis.com/youtube/v3/playlistItems?part=snippet,contentDetails&playlistId=${encodeURIComponent(uploadsId)}&maxResults=24`,
      { headers, signal: AbortSignal.timeout(10_000) }
    );
    const plJson = (await plRes.json()) as {
      items?: Array<{
        contentDetails?: { videoId?: string };
        snippet?: {
          title?: string;
          description?: string;
          publishedAt?: string;
          thumbnails?: { medium?: { url?: string }; high?: { url?: string } };
        };
      }>;
    };

    const videoIds = (plJson.items || [])
      .map((i) => i.contentDetails?.videoId)
      .filter((id): id is string => Boolean(id));

    const statsMap = new Map<string, { likes: number; comments: number }>();
    if (videoIds.length > 0) {
      const stRes = await fetch(
        `https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${encodeURIComponent(videoIds.join(","))}`,
        { headers, signal: AbortSignal.timeout(10_000) }
      );
      if (stRes.ok) {
        const stJson = (await stRes.json()) as {
          items?: Array<{
            id: string;
            statistics?: { likeCount?: string; commentCount?: string };
          }>;
        };
        for (const v of stJson.items || []) {
          statsMap.set(v.id, {
            likes: Number(v.statistics?.likeCount || 0),
            comments: Number(v.statistics?.commentCount || 0),
          });
        }
      }
    }

    return (plJson.items || [])
      .filter((i) => i.contentDetails?.videoId)
      .map((item) => {
        const vid = item.contentDetails!.videoId!;
        const st = statsMap.get(vid);
        return {
          id: vid,
          platform: "youtube",
          accountId: ytAccount.id,
          title: item.snippet?.title || "Video de YouTube",
          caption: item.snippet?.description || "",
          thumbnailUrl:
            item.snippet?.thumbnails?.high?.url || item.snippet?.thumbnails?.medium?.url,
          mediaType: "VIDEO",
          permalink: `https://www.youtube.com/watch?v=${vid}`,
          createdAt: item.snippet?.publishedAt || new Date().toISOString(),
          likesCount: st?.likes || 0,
          commentsCount: st?.comments || 0,
        };
      });
  }

  // TikTok Video List API
  const ttBundle = session.providers.tiktok;
  if (!ttBundle) throw new Error("Cuenta de TikTok no conectada.");

  const ttRes = await fetch(
    "https://open.tiktokapis.com/v2/video/list/?fields=id,title,video_description,cover_image_url,share_url,create_time,like_count,comment_count",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${ttBundle.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ max_count: 20 }),
      signal: AbortSignal.timeout(10_000),
    }
  );
  const ttJson = (await ttRes.json()) as {
    data?: {
      videos?: Array<{
        id: string;
        title?: string;
        video_description?: string;
        cover_image_url?: string;
        share_url?: string;
        create_time?: number;
        like_count?: number;
        comment_count?: number;
      }>;
    };
  };

  return (ttJson.data?.videos || []).map((v) => ({
    id: v.id,
    platform: "tiktok",
    accountId,
    title: (v.title || v.video_description || "Video de TikTok").slice(0, 80),
    caption: v.video_description || v.title || "",
    thumbnailUrl: v.cover_image_url,
    mediaType: "VIDEO",
    permalink: v.share_url || "",
    createdAt: v.create_time
      ? new Date(v.create_time * 1000).toISOString()
      : new Date().toISOString(),
    likesCount: v.like_count || 0,
    commentsCount: v.comment_count || 0,
  }));
}

function validateSafeMetaNextUrl(candidate?: string | null): string | null {
  if (!candidate) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== "https:" || parsed.hostname !== "graph.facebook.com") {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

export async function fetchLiveCommentsForPost(
  session: SocialSessionEntry,
  platform: SocialPlatform,
  accountId: string,
  postId: string,
  maxComments = 500
): Promise<SocialComment[]> {
  if (platform === "instagram" || platform === "facebook") {
    const metaBundle = session.providers.meta;
    if (!metaBundle) throw new Error("Cuenta de Meta no conectada.");
    const account = metaBundle.accounts.find(
      (a) => a.platform === platform && a.id === accountId
    );
    if (!account) throw new Error("Cuenta no encontrada en esta sesión.");
    const token = account.pageAccessToken || metaBundle.accessToken;

    const comments: SocialComment[] = [];

    if (platform === "instagram") {
      let nextUrl: string | null =
        `https://graph.facebook.com/v21.0/${encodeURIComponent(postId)}/comments?fields=id,username,text,timestamp,like_count&limit=100&access_token=${encodeURIComponent(token)}`;

      let pages = 0;
      while (nextUrl && comments.length < maxComments && pages < 6) {
        pages += 1;
        const res = await fetch(nextUrl, { signal: AbortSignal.timeout(10_000) });
        const json = (await res.json()) as {
          data?: Array<{
            id: string;
            username?: string;
            text?: string;
            timestamp?: string;
          }>;
          paging?: { next?: string };
          error?: { message?: string };
        };
        if (!res.ok) {
          throw new Error(
            json.error?.message || "No se pudieron obtener los comentarios de Instagram."
          );
        }

        for (const item of json.data || []) {
          const username = normalizeHandle(item.username || `usuario_${comments.length + 1}`);
          const text = (item.text || "").trim();
          comments.push({
            id: item.id || `ig-${comments.length}`,
            username,
            displayHandle: `@${username}`,
            text,
            mentions: extractMentions(text, username),
            hashtags: extractHashtags(text),
            rawIndex: comments.length,
          });
        }

        nextUrl = validateSafeMetaNextUrl(json.paging?.next);
      }
      return comments;
    }

    // Facebook Page Post Comments
    let nextUrl: string | null =
      `https://graph.facebook.com/v21.0/${encodeURIComponent(postId)}/comments?fields=id,from{id,name},message,created_time&limit=100&access_token=${encodeURIComponent(token)}`;

    let pages = 0;
    while (nextUrl && comments.length < maxComments && pages < 6) {
      pages += 1;
      const res = await fetch(nextUrl, { signal: AbortSignal.timeout(10_000) });
      const json = (await res.json()) as {
        data?: Array<{
          id: string;
          from?: { id?: string; name?: string };
          message?: string;
        }>;
        paging?: { next?: string };
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(
          json.error?.message || "No se pudieron obtener los comentarios de Facebook."
        );
      }

      for (const item of json.data || []) {
        const rawName = item.from?.name || `Usuario Facebook ${comments.length + 1}`;
        const username = normalizeHandle(rawName.replace(/\s+/g, "_")) || `fb_${comments.length + 1}`;
        const text = (item.message || "").trim();
        comments.push({
          id: item.id || `fb-${comments.length}`,
          username,
          displayHandle: item.from?.name || `@${username}`,
          text,
          mentions: extractMentions(text, username),
          hashtags: extractHashtags(text),
          rawIndex: comments.length,
        });
      }

      nextUrl = validateSafeMetaNextUrl(json.paging?.next);
    }

    return comments;
  }

  if (platform === "youtube") {
    const ytBundle = session.providers.youtube;
    if (!ytBundle) throw new Error("Cuenta de YouTube no conectada.");
    const ytAccount = ytBundle.accounts.find((a) => a.id === accountId);
    if (!ytAccount) throw new Error("Canal de YouTube no encontrado en esta sesión.");
    const headers = { Authorization: `Bearer ${ytBundle.accessToken}` };

    const comments: SocialComment[] = [];
    let pageToken = "";
    let pages = 0;

    while (comments.length < maxComments && pages < 5) {
      pages += 1;
      const url = new URL("https://www.googleapis.com/youtube/v3/commentThreads");
      url.searchParams.set("part", "snippet");
      url.searchParams.set("videoId", postId);
      url.searchParams.set("maxResults", "100");
      url.searchParams.set("textFormat", "plainText");
      if (pageToken) url.searchParams.set("pageToken", pageToken);

      const res = await fetch(url.toString(), { headers, signal: AbortSignal.timeout(10_000) });
      const json = (await res.json()) as {
        items?: Array<{
          id: string;
          snippet?: {
            topLevelComment?: {
              snippet?: {
                authorDisplayName?: string;
                textDisplay?: string;
              };
            };
          };
        }>;
        nextPageToken?: string;
        error?: { message?: string };
      };
      if (!res.ok) {
        throw new Error(
          json.error?.message || "No se pudieron obtener los comentarios de YouTube."
        );
      }

      for (const item of json.items || []) {
        const top = item.snippet?.topLevelComment?.snippet;
        const author = top?.authorDisplayName || `usuario_${comments.length + 1}`;
        const username = normalizeHandle(author.replace(/\s+/g, "_"));
        const text = (top?.textDisplay || "").trim();
        comments.push({
          id: item.id || `yt-${comments.length}`,
          username,
          displayHandle: author.startsWith("@") ? author : `@${username}`,
          text,
          mentions: extractMentions(text, username),
          hashtags: extractHashtags(text),
          rawIndex: comments.length,
        });
      }

      if (!json.nextPageToken) break;
      pageToken = json.nextPageToken;
    }

    return comments;
  }

  // TikTok standard Display API does not expose third-party comments endpoint
  throw new Error(
    "TikTok no habilita la lectura automática de comentarios en su API pública. Usá el pegado rápido o CSV debajo para esta publicación."
  );
}
