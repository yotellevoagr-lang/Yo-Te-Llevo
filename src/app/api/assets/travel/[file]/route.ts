import { NextRequest, NextResponse } from "next/server";
import { TRAVEL_STATIC_IMAGES_WEBP_BASE64 } from "@/lib/travel-static-images.server";

export const runtime = "nodejs";

const ALLOWED_FILE_ALIASES: Record<string, keyof typeof TRAVEL_STATIC_IMAGES_WEBP_BASE64> = {
  "hero-horizon.jpg": "hero-horizon.jpg",
  "hero-horizon.webp": "hero-horizon.jpg",
  "cat-nacional.jpg": "cat-nacional.jpg",
  "cat-nacional.webp": "cat-nacional.jpg",
  "cat-miniturismo.jpg": "cat-miniturismo.jpg",
  "cat-miniturismo.webp": "cat-miniturismo.jpg",
  "cat-internacional.jpg": "cat-internacional.jpg",
  "cat-internacional.webp": "cat-internacional.jpg",
  "about-travelers.jpg": "about-travelers.jpg",
  "about-travelers.webp": "about-travelers.jpg",
};

const decodedCache = new Map<string, Uint8Array>();

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ file: string }> }
) {
  const { file } = await context.params;
  const canonicalKey = Object.hasOwn(ALLOWED_FILE_ALIASES, file)
    ? ALLOWED_FILE_ALIASES[file]
    : undefined;
  if (!canonicalKey) {
    return new NextResponse("Not found", { status: 404 });
  }

  let bytes = decodedCache.get(canonicalKey);
  if (!bytes) {
    const b64 = TRAVEL_STATIC_IMAGES_WEBP_BASE64[canonicalKey];
    if (!b64) {
      return new NextResponse("Not found", { status: 404 });
    }
    bytes = new Uint8Array(Buffer.from(b64, "base64"));
    decodedCache.set(canonicalKey, bytes);
  }

  return new NextResponse(Buffer.from(bytes), {
    status: 200,
    headers: {
      "Content-Type": "image/webp",
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
