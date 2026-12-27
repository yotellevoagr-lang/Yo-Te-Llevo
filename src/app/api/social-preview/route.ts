import { NextRequest, NextResponse } from "next/server";
import { parseSocialPostUrl } from "@/lib/social-raffle-utils";
import { requireAdminCaller } from "@/lib/server-auth";
import { checkServerRateLimit } from "@/lib/server-rate-limit";
import {
  readBoundedResponseBuffer,
  validateSafeOutboundHttpsUrl,
} from "@/lib/server-security-utils";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_SOCIAL_HOSTS = [
  "instagram.com",
  "www.instagram.com",
  "m.instagram.com",
  "instagr.am",
  "facebook.com",
  "www.facebook.com",
  "m.facebook.com",
  "fb.watch",
  "fb.com",
  "tiktok.com",
  "www.tiktok.com",
  "vm.tiktok.com",
  "vt.tiktok.com",
  "youtube.com",
  "www.youtube.com",
  "m.youtube.com",
  "youtu.be",
] as const;

const MAX_HTML_BYTES = 160 * 1024; // 160 KB cap before text decoding

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function extractMetaTag(html: string, key: string): string | undefined {
  const patterns = [
    new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]+content=["']([^"']+)["']`, "i"),
    new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${key}["']`, "i"),
  ];
  for (const re of patterns) {
    const m = html.match(re);
    if (m?.[1]) return decodeHtmlEntities(m[1].trim());
  }
  return undefined;
}

export async function POST(req: NextRequest) {
  const adminRes = await requireAdminCaller(req);
  if (!adminRes.ok) {
    return NextResponse.json({ error: adminRes.error }, { status: adminRes.status });
  }

  const rate = checkServerRateLimit({
    key: `social_preview:${adminRes.user.uid}`,
    maxRequests: 20,
    windowMs: 60_000,
  });
  if (!rate.allowed) {
    return NextResponse.json(
      { error: `Demasiadas solicitudes. Esperá ${rate.retryAfterSec}s.` },
      { status: 429 }
    );
  }

  try {
    const body = await req.json().catch(() => ({}));
    const rawUrl = typeof body?.url === "string" ? body.url.trim() : "";

    if (!rawUrl || rawUrl.length > 600) {
      return NextResponse.json(
        { error: "Ingresá un enlace válido de Instagram, Facebook, TikTok o YouTube." },
        { status: 400 }
      );
    }

    const parsed = parseSocialPostUrl(rawUrl);
    if (!parsed) {
      return NextResponse.json(
        {
          error:
            "Enlace no reconocido. Pegá la URL directa de una publicación, reel o video de Instagram, Facebook, TikTok o YouTube.",
        },
        { status: 400 }
      );
    }

    const httpsCanonical = parsed.canonicalUrl.replace(/^http:\/\//i, "https://");
    const safeCheck = await validateSafeOutboundHttpsUrl(httpsCanonical, {
      allowedHosts: ALLOWED_SOCIAL_HOSTS,
      resolveDns: true,
    });
    if (!safeCheck.ok) {
      return NextResponse.json({ error: safeCheck.reason }, { status: 400 });
    }

    let title = "";
    let caption = "";
    let authorName = "";
    let thumbnailUrl = "";
    let metadataFetched = false;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      if (parsed.platform === "youtube") {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(safeCheck.url.toString())}&format=json`,
          { signal: controller.signal, redirect: "manual" }
        );
        if (oembedRes.ok) {
          const data = await oembedRes.json();
          title = String(data.title || "").slice(0, 200);
          authorName = String(data.author_name || "").slice(0, 100);
          thumbnailUrl =
            typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://")
              ? data.thumbnail_url
              : "";
          metadataFetched = true;
        }
      } else if (parsed.platform === "tiktok") {
        const oembedRes = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(safeCheck.url.toString())}`,
          { signal: controller.signal, redirect: "manual" }
        );
        if (oembedRes.ok) {
          const data = await oembedRes.json();
          title = String(data.title || "").slice(0, 200);
          authorName = String(data.author_name || "").slice(0, 100);
          thumbnailUrl =
            typeof data.thumbnail_url === "string" && data.thumbnail_url.startsWith("https://")
              ? data.thumbnail_url
              : "";
          metadataFetched = true;
        }
      } else {
        // Strict no-redirect fetch + bounded response read (prevents SSRF redirects & memory DoS)
        const htmlRes = await fetch(safeCheck.url.toString(), {
          signal: controller.signal,
          headers: {
            "User-Agent": "Mozilla/5.0 (compatible; SocialPreviewBot/1.0; +https://yotellevo.cc)",
            Accept: "text/html,application/xhtml+xml",
            "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
          },
          redirect: "manual",
        });

        if (htmlRes.ok) {
          const bounded = await readBoundedResponseBuffer(htmlRes, MAX_HTML_BYTES);
          const html = bounded.ok ? bounded.buffer.toString("utf8") : "";
          const ogTitle = extractMetaTag(html, "og:title");
          const ogDesc = extractMetaTag(html, "og:description");
          const ogImage = extractMetaTag(html, "og:image");
          if (ogTitle && !/login|iniciar sesi[oó]n/i.test(ogTitle)) {
            title = ogTitle.slice(0, 200);
            metadataFetched = true;
          }
          if (ogDesc) {
            caption = ogDesc.slice(0, 600);
            metadataFetched = true;
          }
          if (ogImage && ogImage.startsWith("https://")) {
            thumbnailUrl = ogImage;
            metadataFetched = true;
          }
        }
      }
    } catch {
      // Graceful fallback
    } finally {
      clearTimeout(timeout);
    }

    const fallbackTitle =
      parsed.platform === "instagram"
        ? `Publicación de Instagram (${parsed.postId})`
        : parsed.platform === "facebook"
          ? "Publicación de Facebook"
          : parsed.platform === "tiktok"
            ? "Video de TikTok"
            : "Video de YouTube";

    return NextResponse.json(
      {
        platform: parsed.platform,
        canonicalUrl: safeCheck.url.toString(),
        embedUrl: parsed.embedUrl,
        postId: parsed.postId,
        postKind: parsed.postKind,
        title: title || fallbackTitle,
        caption: caption || "",
        authorName: authorName || "",
        thumbnailUrl: thumbnailUrl || "",
        metadataFetched,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("[api/social-preview] Error:", error instanceof Error ? error.message : String(error));
    return NextResponse.json(
      { error: "No se pudo procesar el enlace de la publicación." },
      { status: 500 }
    );
  }
}
