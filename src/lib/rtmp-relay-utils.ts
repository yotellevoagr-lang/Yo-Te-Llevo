export type SocialStreamPlatform = "instagram" | "facebook" | "youtube" | "tiktok";
export type StreamAspectRatio = "16:9" | "9:16";

export interface SocialStreamTargetInput {
  platform: SocialStreamPlatform;
  serverUrl?: string;
  streamKey: string;
}

export interface ValidatedStreamTarget {
  platform: SocialStreamPlatform;
  fullRtmpUrl: string;
  safeHost: string;
}

export const SOCIAL_RTMP_PRESETS: Record<
  SocialStreamPlatform,
  {
    label: string;
    defaultServerUrl: string;
    recommendedAspect: StreamAspectRatio;
    allowedHostSuffixes: string[];
    guideShort: string;
  }
> = {
  instagram: {
    label: "Instagram Live",
    defaultServerUrl: "rtmps://live-upload.instagram.com:443/rtmp/",
    recommendedAspect: "9:16",
    allowedHostSuffixes: [".instagram.com", "live-upload.instagram.com"],
    guideShort:
      "En Instagram Web (cuenta Empresa o Creador) → Crear → Video en vivo → copiá la Clave de transmisión.",
  },
  facebook: {
    label: "Facebook Live",
    defaultServerUrl: "rtmps://live-api-s.facebook.com:443/rtmp/",
    recommendedAspect: "16:9",
    allowedHostSuffixes: [".facebook.com", ".fbcdn.net"],
    guideShort:
      "En Facebook Live Producer → Software de streaming → copiá la Clave de transmisión.",
  },
  youtube: {
    label: "YouTube Live",
    defaultServerUrl: "rtmps://a.rtmp.youtube.com/live2/",
    recommendedAspect: "16:9",
    allowedHostSuffixes: [".youtube.com"],
    guideShort:
      "En YouTube Studio → Emitir en directo → Clave de emisión (copiala y pegala aquí).",
  },
  tiktok: {
    label: "TikTok Live",
    defaultServerUrl: "",
    recommendedAspect: "9:16",
    allowedHostSuffixes: [".tiktok.com", ".tiktokcdn.com", ".tiktokv.com", ".byteoversea.com"],
    guideShort:
      "En TikTok LIVE Center → copiá la URL del servidor (rtmps://...) y la Clave de transmisión.",
  },
};

const VALID_PLATFORMS = new Set<SocialStreamPlatform>([
  "instagram",
  "facebook",
  "youtube",
  "tiktok",
]);

// Disallow whitespace, control characters, quotes, and ffmpeg tee delimiters ([ ] |)
const SAFE_STREAM_KEY_RE = /^[A-Za-z0-9._~:?&=%+\-\/]{6,260}$/;

function isHostAllowedForPlatform(
  hostname: string,
  platform: SocialStreamPlatform
): boolean {
  const lower = hostname.toLowerCase();
  // Reject IP literals, localhost, and empty hosts
  if (
    !lower ||
    lower === "localhost" ||
    /^[\d.]+$/.test(lower) ||
    lower.includes(":")
  ) {
    return false;
  }
  const suffixes = SOCIAL_RTMP_PRESETS[platform].allowedHostSuffixes;
  return suffixes.some((suffix) =>
    suffix.startsWith(".")
      ? lower.endsWith(suffix) && lower.length > suffix.length
      : lower === suffix
  );
}

/**
 * Validates and constructs a safe RTMPS/RTMP ingest URL restricted strictly
 * to official Instagram, Facebook, YouTube, and TikTok streaming servers.
 */
export function validateStreamTarget(
  input: SocialStreamTargetInput
): { ok: true; target: ValidatedStreamTarget } | { ok: false; error: string } {
  if (!input || !VALID_PLATFORMS.has(input.platform)) {
    return { ok: false, error: "Red social de transmisión inválida." };
  }

  const preset = SOCIAL_RTMP_PRESETS[input.platform];
  const rawServer = (input.serverUrl || preset.defaultServerUrl || "").trim();
  const rawKey = (input.streamKey || "").trim();

  if (!rawServer) {
    return {
      ok: false,
      error: `Ingresá la URL del servidor RTMPS de ${preset.label}.`,
    };
  }

  if (!rawKey) {
    return {
      ok: false,
      error: `Ingresá la Clave de transmisión (Stream Key) de ${preset.label}.`,
    };
  }

  if (!SAFE_STREAM_KEY_RE.test(rawKey) || rawKey.includes("..")) {
    return {
      ok: false,
      error: `La clave de transmisión de ${preset.label} contiene caracteres no válidos.`,
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(rawServer);
  } catch {
    return {
      ok: false,
      error: `La URL del servidor de ${preset.label} no es válida.`,
    };
  }

  if (parsed.protocol !== "rtmps:" && parsed.protocol !== "rtmp:") {
    return {
      ok: false,
      error: `La URL del servidor de ${preset.label} debe comenzar con rtmps:// o rtmp://.`,
    };
  }

  if (parsed.username || parsed.password) {
    return {
      ok: false,
      error: "La URL del servidor no debe contener credenciales embebidas.",
    };
  }

  if (!isHostAllowedForPlatform(parsed.hostname, input.platform)) {
    return {
      ok: false,
      error: `El servidor "${parsed.hostname}" no corresponde a un servidor oficial de ${preset.label}.`,
    };
  }

  // Ensure single clean join between serverUrl and streamKey
  const normalizedBase = rawServer.replace(/\/+$/, "");
  const normalizedKey = rawKey.replace(/^\/+/, "");
  const fullRtmpUrl = `${normalizedBase}/${normalizedKey}`;

  if (/[|\[\]\s'"]/.test(fullRtmpUrl)) {
    return {
      ok: false,
      error: "La dirección de transmisión contiene caracteres no permitidos.",
    };
  }

  return {
    ok: true,
    target: {
      platform: input.platform,
      fullRtmpUrl,
      safeHost: parsed.hostname,
    },
  };
}

/**
 * Builds deterministic ffmpeg CLI arguments (always invoked with shell: false)
 * for single-platform FLV or multi-platform tee RTMPS relay.
 */
export function buildFfmpegRtmpArgs(
  targets: ValidatedStreamTarget[],
  aspect: StreamAspectRatio
): string[] {
  const isVertical = aspect === "9:16";
  const scaleFilter = isVertical ? "scale=720:1280" : "scale=1280:720";

  const baseInputAndEncode = [
    "-loglevel",
    "warning",
    "-fflags",
    "+genpts",
    "-i",
    "pipe:0",
    "-vf",
    scaleFilter,
    "-c:v",
    "libx264",
    "-preset",
    "veryfast",
    "-tune",
    "zerolatency",
    "-b:v",
    "2500k",
    "-maxrate",
    "2500k",
    "-bufsize",
    "5000k",
    "-pix_fmt",
    "yuv420p",
    "-r",
    "30",
    "-g",
    "60",
    "-c:a",
    "aac",
    "-b:a",
    "128k",
    "-ar",
    "44100",
    "-ac",
    "2",
  ];

  if (targets.length === 1) {
    return [
      ...baseInputAndEncode,
      "-f",
      "flv",
      targets[0].fullRtmpUrl,
    ];
  }

  // Multi-destination simulcast using ffmpeg tee muxer
  const teeOutputs = targets
    .map((t) => `[f=flv:onfail=ignore]${t.fullRtmpUrl}`)
    .join("|");

  return [
    ...baseInputAndEncode,
    "-flags",
    "+global_header",
    "-f",
    "tee",
    "-map",
    "0:v",
    "-map",
    "0:a?",
    teeOutputs,
  ];
}

/**
 * Scrubs any stream keys from ffmpeg stderr messages so secrets are never
 * leaked into logs or client error messages.
 */
export function scrubStreamSecrets(message: string, secrets: string[]): string {
  let result = message;
  for (const s of secrets) {
    if (s && s.length >= 4) {
      result = result.split(s).join("***");
    }
  }
  return result.replace(/(rtmps?:\/\/[^\s/]+\/[^\s/]+\/)[^\s]+/gi, "$1***");
}
