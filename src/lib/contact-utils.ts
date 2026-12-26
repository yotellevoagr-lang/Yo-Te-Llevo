export type SocialPlatform = "facebook" | "instagram" | "tiktok" | "youtube" | "whatsappChannel";

export interface ParsedSocialProfile {
  platform: SocialPlatform;
  href: string;
  handle: string;
  username: string;
  displayName: string;
  embedUrl: string | null;
}

export interface ParsedMapLocation {
  address: string;
  externalUrl: string;
  directionsUrl: string;
  wazeUrl: string;
  embedMapUrl: string;
  embedSatelliteUrl: string;
  coordinates: { lat: number; lng: number } | null;
}

function ensureHttpsUrl(raw: string, defaultHost: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith("@")) {
    return `https://${defaultHost}/${trimmed.slice(1)}`;
  }
  if (trimmed.includes(".")) {
    return `https://${trimmed}`;
  }
  return `https://${defaultHost}/${trimmed.replace(/^\/+/, "")}`;
}

function prettifySlug(slug: string, fallback: string): string {
  const cleaned = slug
    .replace(/^@/, "")
    .replace(/[._-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!cleaned) return fallback;
  return cleaned
    .split(" ")
    .map((word) => (word.length > 0 ? word[0].toUpperCase() + word.slice(1) : ""))
    .join(" ");
}

/**
 * Normalizes any social URL or handle configured in Admin Settings into
 * clean display handles, safe external URLs, and official embed endpoints.
 */
export function parseSocialProfile(
  platform: SocialPlatform,
  rawUrl?: string | null,
  fallbackBrand = "YO TE LLEVO"
): ParsedSocialProfile | null {
  if (!rawUrl || !rawUrl.trim()) return null;

  const hostMap: Record<SocialPlatform, string> = {
    facebook: "www.facebook.com",
    instagram: "www.instagram.com",
    tiktok: "www.tiktok.com",
    youtube: "www.youtube.com",
    whatsappChannel: "whatsapp.com",
  };

  const href = ensureHttpsUrl(rawUrl, hostMap[platform]);
  let username = "";

  try {
    const url = new URL(href);
    const segments = url.pathname
      .split("/")
      .map((s) => s.trim())
      .filter(Boolean);

    if (platform === "facebook") {
      const firstSeg = (segments[0] || "").toLowerCase();
      if (firstSeg === "profile.php") {
        const idParam = url.searchParams.get("id");
        username = idParam ? `id.${idParam}` : "";
      } else if (firstSeg === "share" || firstSeg === "sharer.php" || firstSeg === "people" || firstSeg === "groups") {
        username = "";
      } else if (firstSeg === "p" && segments[1]) {
        username = segments[1];
      } else if (firstSeg === "pages" && segments[1]) {
        username = segments[1];
      } else if (segments[0]) {
        username = segments[0];
      }
    } else if (platform === "instagram") {
      if (segments[0] && !["p", "reel", "stories", "explore"].includes(segments[0].toLowerCase())) {
        username = segments[0].replace(/^@/, "");
      }
    } else if (platform === "tiktok" || platform === "youtube") {
      if (segments[0]) {
        username = segments[0].replace(/^@/, "");
      }
    } else if (platform === "whatsappChannel") {
      username = segments[segments.length - 1] || fallbackBrand;
    }
  } catch {
    username = rawUrl.trim().replace(/^@/, "");
  }

  const cleanUsername = username.replace(/^@/, "").trim();
  const handle =
    platform === "whatsappChannel"
      ? "Canal oficial de WhatsApp"
      : platform === "facebook" && (!cleanUsername || cleanUsername.startsWith("id."))
        ? "Página oficial en Facebook"
        : cleanUsername
          ? `@${cleanUsername}`
          : fallbackBrand;

  const displayName =
    platform === "facebook"
      ? cleanUsername && !cleanUsername.startsWith("id.")
        ? prettifySlug(cleanUsername, fallbackBrand)
        : fallbackBrand
      : fallbackBrand;

  let embedUrl: string | null = null;
  if (platform === "facebook" && cleanUsername && !cleanUsername.startsWith("id.")) {
    embedUrl = `https://www.facebook.com/plugins/page.php?href=${encodeURIComponent(
      href
    )}&tabs=&width=500&height=130&small_header=false&adapt_container_width=true&hide_cover=false&show_facepile=true`;
  } else if (platform === "instagram" && cleanUsername) {
    embedUrl = `https://www.instagram.com/${encodeURIComponent(cleanUsername)}/embed`;
  }

  return {
    platform,
    href,
    handle,
    username: cleanUsername,
    displayName,
    embedUrl,
  };
}

/**
 * Extracts latitude/longitude coordinates from Google Maps links when present
 * (e.g. /@lat,lng,17z or ?q=lat,lng) so map embeds pinpoint the exact spot.
 */
export function extractCoordinatesFromMapLink(
  rawLink?: string | null
): { lat: number; lng: number } | null {
  if (!rawLink || !rawLink.trim()) return null;

  const atMatch = rawLink.match(/@(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat, lng };
    }
  }

  const bangMatch = rawLink.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/);
  if (bangMatch) {
    const lat = Number(bangMatch[1]);
    const lng = Number(bangMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat, lng };
    }
  }

  const qMatch = rawLink.match(/[?&](?:q|ll|query)=(-?\d+\.\d+),(-?\d+\.\d+)/);
  if (qMatch) {
    const lat = Number(qMatch[1]);
    const lng = Number(qMatch[2]);
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      return { lat, lng };
    }
  }

  return null;
}

/**
 * Builds interactive Google Maps embed URLs (Map + Satellite), GPS directions,
 * and Waze navigation links from configured office address and/or Maps link.
 */
export function buildMapLocation(input: {
  address?: string | null;
  addressLink?: string | null;
}): ParsedMapLocation | null {
  const address = (input.address || "").trim();
  const rawLink = (input.addressLink || "").trim();
  if (!address && !rawLink) return null;

  const coords = extractCoordinatesFromMapLink(rawLink);
  const query = coords ? `${coords.lat},${coords.lng}` : address || rawLink;
  const encodedQuery = encodeURIComponent(query);

  const externalUrl = rawLink
    ? /^https?:\/\//i.test(rawLink)
      ? rawLink
      : `https://${rawLink}`
    : `https://www.google.com/maps/search/?api=1&query=${encodedQuery}`;

  const directionsUrl = `https://www.google.com/maps/dir/?api=1&destination=${encodedQuery}`;
  const wazeUrl = coords
    ? `https://waze.com/ul?ll=${coords.lat},${coords.lng}&navigate=yes`
    : `https://waze.com/ul?q=${encodedQuery}&navigate=yes`;

  return {
    address: address || "Ver ubicación de nuestra oficina en el mapa",
    externalUrl,
    directionsUrl,
    wazeUrl,
    embedMapUrl: `https://maps.google.com/maps?q=${encodedQuery}&z=16&ie=UTF8&iwloc=B&output=embed`,
    embedSatelliteUrl: `https://maps.google.com/maps?q=${encodedQuery}&z=17&t=k&ie=UTF8&iwloc=B&output=embed`,
    coordinates: coords,
  };
}
