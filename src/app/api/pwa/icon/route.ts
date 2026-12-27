import { NextRequest, NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import sharp from "sharp";
import { getPwaBrandSnapshot } from "@/lib/pwa-brand-server";
import { readBoundedResponseBuffer, validateSafeOutboundHttpsUrl } from "@/lib/server-security-utils";

export const runtime = "nodejs";

const ALLOWED_SIZES = new Set([72, 96, 128, 144, 152, 192, 384, 512]);
const ICON_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_LOGO_BYTES = 5 * 1024 * 1024;
const SHARP_OPTS = { limitInputPixels: 25_000_000 };
const renderedIconCache = new Map<string, { buf: Buffer; ts: number }>();

function clampSize(raw: string | null): number {
  const parsed = Number(raw || 192);
  if (ALLOWED_SIZES.has(parsed)) return parsed;
  if (parsed <= 96) return 96;
  if (parsed <= 192) return 192;
  return 512;
}

async function readLocalFallbackIcon(size: number, maskable: boolean): Promise<Buffer> {
  const candidates = maskable
    ? [
        `icon-maskable-${size >= 384 ? 512 : 192}x${size >= 384 ? 512 : 192}.png`,
        `icon-${size}x${size}.png`,
        "icon-192x192.png",
      ]
    : [`icon-${size}x${size}.png`, "icon-192x192.png"];

  for (const file of candidates) {
    try {
      const fullPath = path.join(process.cwd(), "public", "icons", file);
      const buf = await readFile(fullPath);
      if (buf.length > 0) return buf;
    } catch {
      // try next fallback
    }
  }

  // Final inline PNG synthesis via sharp if static files are unavailable
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 192 192">
    <rect width="192" height="192" rx="40" fill="#E95289"/>
    <text x="96" y="114" text-anchor="middle" fill="#FFFFFF" font-family="sans-serif" font-size="64" font-weight="800">YTL</text>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const size = clampSize(searchParams.get("size"));
  const maskable = searchParams.get("maskable") === "1";

  const snapshot = await getPwaBrandSnapshot();
  const cacheKey = `${snapshot.logoVersion}:${size}:${maskable ? "m" : "a"}`;
  const existing = renderedIconCache.get(cacheKey);
  if (existing && Date.now() - existing.ts < ICON_CACHE_TTL_MS) {
    return new NextResponse(new Uint8Array(existing.buf), {
      status: 200,
      headers: {
        "Content-Type": "image/png",
        "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  let outputBuf: Buffer | null = null;

  if (snapshot.logoUrl) {
    try {
      let rawBuf: Buffer | null = null;
      const dataUriMatch = snapshot.logoUrl.match(
        /^data:image\/(png|jpeg|jpg|webp);base64,([\s\S]+)$/i
      );
      if (dataUriMatch) {
        const decoded = Buffer.from(dataUriMatch[2].replace(/\s+/g, ""), "base64");
        if (decoded.byteLength <= MAX_LOGO_BYTES) {
          rawBuf = decoded;
        }
      } else {
        const safeUrl = await validateSafeOutboundHttpsUrl(snapshot.logoUrl);
        if (safeUrl.ok) {
          const imgRes = await fetch(safeUrl.url.toString(), {
            cache: "no-store",
            redirect: "manual",
            signal: AbortSignal.timeout(6000),
          });
          if (imgRes.ok) {
            const bounded = await readBoundedResponseBuffer(imgRes, MAX_LOGO_BYTES);
            if (bounded.ok) {
              rawBuf = bounded.buffer;
            }
          }
        }
      }

      if (rawBuf && rawBuf.length > 0) {
        // Sample top-left pixel so opaque square logos (e.g. black or brand-colored) get seamless matching padding
        let bg = { r: 250, g: 245, b: 240, alpha: 1 };
        let isOpaqueBg = false;
        try {
          const corner = await sharp(rawBuf, SHARP_OPTS)
            .extract({ left: 0, top: 0, width: 1, height: 1 })
            .ensureAlpha()
            .raw()
            .toBuffer();
          if (corner.length >= 4 && corner[3] >= 200) {
            bg = { r: corner[0], g: corner[1], b: corner[2], alpha: 1 };
            isOpaqueBg = true;
          }
        } catch {
          // keep warm default canvas
        }

        if (maskable) {
          const innerSize = Math.round(size * 0.78);
          const resizedInner = await sharp(rawBuf, SHARP_OPTS)
            .resize(innerSize, innerSize, {
              fit: "contain",
              background: { r: bg.r, g: bg.g, b: bg.b, alpha: 0 },
            })
            .png()
            .toBuffer();

          outputBuf = await sharp({
            create: {
              width: size,
              height: size,
              channels: 4,
              background: bg,
            },
          })
            .composite([{ input: resizedInner, gravity: "center" }])
            .png()
            .toBuffer();
        } else if (isOpaqueBg) {
          outputBuf = await sharp(rawBuf, SHARP_OPTS)
            .resize(size, size, {
              fit: "contain",
              background: bg,
            })
            .png()
            .toBuffer();
        } else {
          const innerSize = Math.round(size * 0.9);
          const resizedInner = await sharp(rawBuf, SHARP_OPTS)
            .resize(innerSize, innerSize, {
              fit: "contain",
              background: { r: 250, g: 245, b: 240, alpha: 0 },
            })
            .png()
            .toBuffer();

          outputBuf = await sharp({
            create: {
              width: size,
              height: size,
              channels: 4,
              background: { r: 250, g: 245, b: 240, alpha: 1 },
            },
          })
            .composite([{ input: resizedInner, gravity: "center" }])
            .png()
            .toBuffer();
        }
      }
    } catch {
      outputBuf = null;
    }
  }

  if (!outputBuf) {
    outputBuf = await readLocalFallbackIcon(size, maskable);
  }

  renderedIconCache.set(cacheKey, { buf: outputBuf, ts: Date.now() });

  return new NextResponse(new Uint8Array(outputBuf), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
