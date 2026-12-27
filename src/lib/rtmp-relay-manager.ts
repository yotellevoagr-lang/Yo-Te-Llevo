import crypto from "node:crypto";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import {
  buildFfmpegRtmpArgs,
  scrubStreamSecrets,
  type SocialStreamPlatform,
  type StreamAspectRatio,
  type ValidatedStreamTarget,
} from "./rtmp-relay-utils";

export type RelaySessionStatus = "connecting" | "live" | "error" | "stopped";

interface RelaySession {
  id: string;
  tokenHash: string;
  platforms: SocialStreamPlatform[];
  aspect: StreamAspectRatio;
  status: RelaySessionStatus;
  startedAtMs: number;
  lastChunkAtMs: number;
  bytesSent: number;
  chunksReceived: number;
  lastError: string | null;
  secrets: string[];
  proc: ChildProcessWithoutNullStreams | null;
  idleTimer: ReturnType<typeof setInterval> | null;
}

const MAX_CONCURRENT_RELAYS = 2;
const IDLE_TIMEOUT_MS = 25_000;

const globalRelayStore = globalThis as typeof globalThis & {
  __socialRtmpRelays?: Map<string, RelaySession>;
};

const relays = (globalRelayStore.__socialRtmpRelays ??= new Map());

function sha256Hex(val: string): string {
  return crypto.createHash("sha256").update(val, "utf8").digest("hex");
}

function verifyToken(session: RelaySession, token: string | null): boolean {
  if (!token) return false;
  const expected = Buffer.from(session.tokenHash, "utf8");
  const actual = Buffer.from(sha256Hex(token), "utf8");
  return (
    expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
  );
}

function cleanupSessionProcess(session: RelaySession) {
  if (session.idleTimer) {
    clearInterval(session.idleTimer);
    session.idleTimer = null;
  }
  if (session.proc) {
    try {
      if (!session.proc.stdin.destroyed) {
        session.proc.stdin.end();
      }
    } catch {
      // Ignore
    }
    const p = session.proc;
    session.proc = null;
    setTimeout(() => {
      try {
        if (!p.killed && p.exitCode === null) p.kill("SIGTERM");
      } catch {
        // Ignore
      }
      setTimeout(() => {
        try {
          if (p.exitCode === null) p.kill("SIGKILL");
        } catch {
          // Ignore
        }
      }, 2500);
    }, 800);
  }
}

export function startRtmpRelaySession(
  targets: ValidatedStreamTarget[],
  rawSecrets: string[],
  aspect: StreamAspectRatio
): { sessionId: string; token: string; platforms: SocialStreamPlatform[] } {
  // Evict stopped/errored stale sessions first
  for (const [id, s] of relays.entries()) {
    if (s.status === "stopped" || s.status === "error") {
      cleanupSessionProcess(s);
      relays.delete(id);
    }
  }

  if (relays.size >= MAX_CONCURRENT_RELAYS) {
    throw new Error(
      "Ya hay transmisiones activas en curso. Detené la transmisión anterior antes de iniciar una nueva."
    );
  }

  const sessionId = `rtmp-${crypto.randomBytes(12).toString("hex")}`;
  const token = crypto.randomBytes(24).toString("hex");
  const args = buildFfmpegRtmpArgs(targets, aspect);

  // Never use shell: true — arguments are passed as an explicit array
  const proc = spawn("ffmpeg", args, {
    shell: false,
    stdio: ["pipe", "ignore", "pipe"],
  }) as unknown as ChildProcessWithoutNullStreams;

  const now = Date.now();
  const session: RelaySession = {
    id: sessionId,
    tokenHash: sha256Hex(token),
    platforms: targets.map((t) => t.platform),
    aspect,
    status: "connecting",
    startedAtMs: now,
    lastChunkAtMs: now,
    bytesSent: 0,
    chunksReceived: 0,
    lastError: null,
    secrets: rawSecrets,
    proc,
    idleTimer: null,
  };

  proc.stdin.on("error", (err) => {
    if (session.status !== "stopped") {
      session.status = "error";
      session.lastError = scrubStreamSecrets(
        err.message || "Se cerró la conexión de video.",
        session.secrets
      );
    }
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    const line = scrubStreamSecrets(chunk.toString("utf8").trim(), session.secrets);
    if (!line) return;
    if (
      /error|failed|refused|timed out|invalid|could not|broken pipe|connection reset/i.test(
        line
      )
    ) {
      session.lastError = line.slice(0, 260);
    }
  });

  proc.on("error", (err) => {
    session.status = "error";
    session.lastError = scrubStreamSecrets(
      err.message || "No se pudo iniciar el motor de transmisión (ffmpeg).",
      session.secrets
    );
    cleanupSessionProcess(session);
  });

  proc.on("close", (code) => {
    if (session.status !== "stopped") {
      if (code !== 0 && code !== null) {
        session.status = "error";
        if (!session.lastError) {
          session.lastError =
            "La red social cerró la conexión. Verificá que la Clave de transmisión sea correcta y que el directo esté listo.";
        }
      } else {
        session.status = "stopped";
      }
    }
    session.proc = null;
    if (session.idleTimer) {
      clearInterval(session.idleTimer);
      session.idleTimer = null;
    }
  });

  // Watchdog kills orphaned ffmpeg streams if browser tab closes unexpectedly
  session.idleTimer = setInterval(() => {
    if (Date.now() - session.lastChunkAtMs > IDLE_TIMEOUT_MS) {
      session.status = "stopped";
      cleanupSessionProcess(session);
      relays.delete(sessionId);
    }
  }, 5000);

  relays.set(sessionId, session);

  return {
    sessionId,
    token,
    platforms: session.platforms,
  };
}

export function writeRtmpRelayChunk(
  sessionId: string,
  token: string | null,
  chunk: Buffer
): {
  ok: boolean;
  status: RelaySessionStatus;
  bytesSent: number;
  uptimeSec: number;
  lastError: string | null;
} {
  const session = relays.get(sessionId);
  if (!session || !verifyToken(session, token)) {
    return {
      ok: false,
      status: "stopped",
      bytesSent: 0,
      uptimeSec: 0,
      lastError: "Sesión de transmisión inválida o finalizada.",
    };
  }

  if (!session.proc || session.proc.stdin.destroyed || session.status === "error") {
    return {
      ok: false,
      status: session.status,
      bytesSent: session.bytesSent,
      uptimeSec: Math.floor((Date.now() - session.startedAtMs) / 1000),
      lastError: session.lastError || "La transmisión se desconectó.",
    };
  }

  session.lastChunkAtMs = Date.now();
  session.bytesSent += chunk.byteLength;
  session.chunksReceived += 1;

  try {
    session.proc.stdin.write(chunk);
    if (session.status === "connecting" && session.chunksReceived >= 2) {
      session.status = "live";
    }
  } catch (err) {
    session.status = "error";
    session.lastError = scrubStreamSecrets(
      err instanceof Error ? err.message : "Error enviando video al servidor.",
      session.secrets
    );
    return {
      ok: false,
      status: "error",
      bytesSent: session.bytesSent,
      uptimeSec: Math.floor((Date.now() - session.startedAtMs) / 1000),
      lastError: session.lastError,
    };
  }

  return {
    ok: true,
    status: session.status,
    bytesSent: session.bytesSent,
    uptimeSec: Math.floor((Date.now() - session.startedAtMs) / 1000),
    lastError: session.lastError,
  };
}

export function getRtmpRelayStatus(sessionId: string, token: string | null) {
  const session = relays.get(sessionId);
  if (!session || !verifyToken(session, token)) {
    return null;
  }
  return {
    status: session.status,
    platforms: session.platforms,
    aspect: session.aspect,
    bytesSent: session.bytesSent,
    uptimeSec: Math.floor((Date.now() - session.startedAtMs) / 1000),
    lastError: session.lastError,
  };
}

export function stopRtmpRelaySession(
  sessionId: string,
  token: string | null
): boolean {
  const session = relays.get(sessionId);
  if (!session || !verifyToken(session, token)) {
    return false;
  }
  session.status = "stopped";
  cleanupSessionProcess(session);
  relays.delete(sessionId);
  return true;
}
