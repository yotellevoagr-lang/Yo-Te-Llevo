import { NextRequest, NextResponse } from "next/server";
import { parseSocialPostUrl } from "@/lib/social-raffle-utils";

const ALLOWED_HOSTS = new Set([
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
]);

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

    let safeUrl: URL;
    try {
      safeUrl = new URL(parsed.canonicalUrl);
    } catch {
      return NextResponse.json({ error: "URL inválida." }, { status: 400 });
    }

    if (
      (safeUrl.protocol !== "https:" && safeUrl.protocol !== "http:") ||
      !ALLOWED_HOSTS.has(safeUrl.hostname.toLowerCase())
    ) {
      return NextResponse.json({ error: "Dominio no permitido." }, { status: 400 });
    }

    let title = "";
    let caption = "";
    let authorName = "";
    let thumbnailUrl = "";
    let metadataFetched = false;

    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 5000);

    try {
      // YouTube oEmbed (fast & reliable)
      if (parsed.platform === "youtube") {
        const oembedRes = await fetch(
          `https://www.youtube.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}&format=json`,
          { signal: controller.signal }
        );
        if (oembedRes.ok) {
          const data = await oembedRes.json();
          title = data.title || "";
          authorName = data.author_name || "";
          thumbnailUrl = data.thumbnail_url || "";
          metadataFetched = true;
        }
      } else if (parsed.platform === "tiktok") {
        const oembedRes = await fetch(
          `https://www.tiktok.com/oembed?url=${encodeURIComponent(parsed.canonicalUrl)}`,
          { signal: controller.signal }
        );
        if (oembedRes.ok) {
          const data = await oembedRes.json();
          title = data.title || "";
          authorName = data.author_name || "";
          thumbnailUrl = data.thumbnail_url || "";
          metadataFetched = true;
        }
      } else {
        // Instagram / Facebook OpenGraph fallback (public posts often return og:title/og:image)
        const htmlRes = await fetch(parsed.canonicalUrl, {
          signal: controller.signal,
          headers: {
            "User-Agent":
              "Mozilla/5.0 (compatible; SocialPreviewBot/1.0; +https://yotelleveo.app)",
            Accept: "text/html,application/xhtml+xml",
            "Accept-Language": "es-AR,es;q=0.9,en;q=0.8",
          },
          redirect: "follow",
        });

        if (htmlRes.ok) {
          const html = (await htmlRes.text()).slice(0, 120_000);
          const ogTitle = extractMetaTag(html, "og:title");
          const ogDesc = extractMetaTag(html, "og:description");
          const ogImage = extractMetaTag(html, "og:image");
          if (ogTitle && !/login|iniciar sesi[oó]n/i.test(ogTitle)) {
            title = ogTitle;
            metadataFetched = true;
          }
          if (ogDesc) {
            caption = ogDesc;
            metadataFetched = true;
          }
          if (ogImage && ogImage.startsWith("http")) {
            thumbnailUrl = ogImage;
            metadataFetched = true;
          }
        }
      }
    } catch {
      // Graceful fallback: return parsed canonical URL & embed URL even if social host rate-limits server fetch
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

    return NextResponse.json({
      platform: parsed.platform,
      canonicalUrl: parsed.canonicalUrl,
      embedUrl: parsed.embedUrl,
      postId: parsed.postId,
      postKind: parsed.postKind,
      title: title || fallbackTitle,
      caption: caption || "",
      authorName: authorName || "",
      thumbnailUrl: thumbnailUrl || "",
      metadataFetched,
    });
  } catch (error) {
    console.error("[api/social-preview] Error:", error);
    return NextResponse.json(
      { error: "No se pudo procesar el enlace de la publicación." },
      { status: 500 }
    );
  }
}
