import type { BolilleroPhase } from "@/components/raffles/raffle-bolillero-canvas";
import type { TombolaDrawMode } from "@/lib/raffle-utils";
import type { StreamAspectRatio } from "@/lib/rtmp-relay-utils";
import {
  STUDIO_THEME_PRESETS,
  type StudioThemeId,
} from "@/lib/tombola-live-utils";

export interface CompositorOverlaySnapshot {
  title: string;
  subtitle: string;
  drawMode: TombolaDrawMode;
  studioTheme?: StudioThemeId;
  phase: BolilleroPhase;
  displayTicket: string;
  displayName: string;
  displaySubtitle: string;
  announcement: string;
  accentColor: string;
  totalTickets: number;
  winnersCount: number;
  recentWinners?: Array<{ order: number; label: string }>;
  prizeImageUrl?: string | null;
  countdownSec?: 3 | 2 | 1 | null;
  siteLogoUrl?: string | null;
}

export interface SocialBroadcastCompositorOptions {
  aspect: StreamAspectRatio;
  getSourceCanvas: () => HTMLCanvasElement | null;
  getWebcamVideo: () => HTMLVideoElement | null;
  getOverlaySnapshot: () => CompositorOverlaySnapshot;
  getPreviewCanvas?: () => HTMLCanvasElement | null;
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (!text) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  let trimmed = text;
  while (trimmed.length > 1 && ctx.measureText(`${trimmed}…`).width > maxWidth) {
    trimmed = trimmed.slice(0, -1);
  }
  return `${trimmed}…`;
}

function drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
  maxLines: number
) {
  const words = (text || "").split(/\s+/).filter(Boolean);
  if (words.length === 0) return;

  const lines: string[] = [];
  let current = words[0];

  for (let i = 1; i < words.length; i++) {
    const candidate = `${current} ${words[i]}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      current = candidate;
    } else {
      lines.push(current);
      current = words[i];
      if (lines.length === maxLines - 1) break;
    }
  }
  lines.push(current);

  const finalLines = lines.slice(0, maxLines).map((line, idx) =>
    idx === maxLines - 1 ? truncateText(ctx, line, maxWidth) : line
  );

  finalLines.forEach((line, idx) => {
    ctx.fillText(line, x, y + idx * lineHeight);
  });
}

/**
 * Browser-side 30fps TV broadcast compositor that merges the live 3D Studio
 * Bolillero canvas, theme-matched backdrop, company logo, prize showcase,
 * dramatic winner celebration card, scrolling TV winners ticker, and optional
 * presenter webcam PiP into 9:16 (with Instagram/TikTok comment safe zone)
 * or 16:9 (YouTube/Facebook) MediaStream with continuous WebAudio + mic.
 */
export class SocialBroadcastCompositor {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private aspect: StreamAspectRatio;
  private options: SocialBroadcastCompositorOptions;

  private running = false;
  private rafId: number | null = null;
  private fallbackTimer: ReturnType<typeof setInterval> | null = null;
  private lastDrawMs = 0;

  private audioCtx: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micGain: GainNode | null = null;

  private logoImg: HTMLImageElement | null = null;
  private logoLoadedUrl = "";
  private prizeImg: HTMLImageElement | null = null;
  private prizeLoadedUrl = "";

  constructor(options: SocialBroadcastCompositorOptions) {
    this.options = options;
    this.aspect = options.aspect;
    this.canvas = document.createElement("canvas");
    this.applyDimensions();
    const ctx = this.canvas.getContext("2d", { alpha: false });
    if (!ctx) {
      throw new Error("No se pudo inicializar el motor de video 2D.");
    }
    this.ctx = ctx;
  }

  private applyDimensions() {
    if (this.aspect === "9:16") {
      this.canvas.width = 720;
      this.canvas.height = 1280;
    } else {
      this.canvas.width = 1280;
      this.canvas.height = 720;
    }
  }

  public setAspect(aspect: StreamAspectRatio) {
    if (this.aspect === aspect) return;
    this.aspect = aspect;
    this.applyDimensions();
    this.renderFrame();
  }

  public startRendering() {
    if (this.running) return;
    this.running = true;

    const tick = () => {
      if (!this.running) return;
      const now = performance.now();
      if (now - this.lastDrawMs >= 30) {
        this.lastDrawMs = now;
        this.renderFrame();
      }
      this.rafId = window.requestAnimationFrame(tick);
    };

    this.renderFrame();
    this.rafId = window.requestAnimationFrame(tick);

    // Keep frames flowing even if browser tab is briefly backgrounded
    this.fallbackTimer = setInterval(() => {
      if (!this.running) return;
      if (performance.now() - this.lastDrawMs >= 60) {
        this.lastDrawMs = performance.now();
        this.renderFrame();
      }
    }, 66);
  }

  public stopRendering() {
    this.running = false;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.fallbackTimer !== null) {
      clearInterval(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  public async createBroadcastMediaStream(options: {
    includeMic: boolean;
  }): Promise<{ stream: MediaStream; micActive: boolean }> {
    this.startRendering();

    const videoStream = this.canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    let micActive = false;

    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtxCtor) {
        this.audioCtx = new AudioCtxCtor({ sampleRate: 44100 });
        if (this.audioCtx.state === "suspended") {
          await this.audioCtx.resume().catch(() => {});
        }
        const dest = this.audioCtx.createMediaStreamDestination();

        // Silent carrier keeps continuous 44.1kHz AAC audio track required by IG/YT/FB
        const carrierOsc = this.audioCtx.createOscillator();
        const carrierGain = this.audioCtx.createGain();
        carrierOsc.frequency.value = 180;
        carrierGain.gain.value = 0.00005;
        carrierOsc.connect(carrierGain);
        carrierGain.connect(dest);
        carrierOsc.start();

        if (
          options.includeMic &&
          typeof navigator !== "undefined" &&
          navigator.mediaDevices?.getUserMedia
        ) {
          try {
            this.micStream = await navigator.mediaDevices.getUserMedia({
              audio: {
                echoCancellation: true,
                noiseSuppression: true,
                autoGainControl: true,
              },
              video: false,
            });
            const micSource = this.audioCtx.createMediaStreamSource(this.micStream);
            this.micGain = this.audioCtx.createGain();
            this.micGain.gain.value = 1.0;
            micSource.connect(this.micGain);
            this.micGain.connect(dest);
            micActive = true;
          } catch {
            micActive = false;
          }
        }

        const audioTracks = dest.stream.getAudioTracks();
        if (audioTracks.length > 0) {
          tracks.push(audioTracks[0]);
        }
      }
    } catch {
      // Fallback to video-only stream if WebAudio fails
    }

    return { stream: new MediaStream(tracks), micActive };
  }

  public setMicMuted(muted: boolean) {
    if (this.micGain && this.audioCtx) {
      this.micGain.gain.setTargetAtTime(
        muted ? 0 : 1,
        this.audioCtx.currentTime,
        0.02
      );
    }
    if (this.micStream) {
      this.micStream.getAudioTracks().forEach((t) => {
        t.enabled = !muted;
      });
    }
  }

  public disposeAudio() {
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    this.micGain = null;
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }

  public destroy() {
    this.stopRendering();
    this.disposeAudio();
  }

  private ensureImageLoaded(
    url: string | null | undefined,
    kind: "logo" | "prize"
  ) {
    const clean = (url || "").trim();
    if (kind === "logo") {
      if (!clean) {
        this.logoLoadedUrl = "";
        this.logoImg = null;
        return;
      }
      if (clean === this.logoLoadedUrl) return;
      this.logoLoadedUrl = clean;
    } else {
      if (!clean) {
        this.prizeLoadedUrl = "";
        this.prizeImg = null;
        return;
      }
      if (clean === this.prizeLoadedUrl) return;
      this.prizeLoadedUrl = clean;
    }

    const img = new Image();
    if (!clean.startsWith("data:")) {
      img.crossOrigin = "anonymous";
    }
    img.onload = () => {
      if (kind === "logo") this.logoImg = img;
      else this.prizeImg = img;
    };
    img.onerror = () => {
      if (kind === "logo") this.logoImg = null;
      else this.prizeImg = null;
    };
    img.src = clean;
  }

  private renderFrame() {
    const ctx = this.ctx;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const snap = this.options.getOverlaySnapshot();
    const isVertical = this.aspect === "9:16";
    const accent = snap.accentColor || "#E95289";
    const theme =
      STUDIO_THEME_PRESETS[snap.studioTheme || "gala_gold"] ||
      STUDIO_THEME_PRESETS.gala_gold;

    this.ensureImageLoaded(snap.siteLogoUrl, "logo");
    this.ensureImageLoaded(snap.prizeImageUrl, "prize");

    // 1. Theme-Driven Studio Backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, H);
    bgGrad.addColorStop(0, theme.bgTop);
    bgGrad.addColorStop(0.55, theme.bgMid);
    bgGrad.addColorStop(1, theme.bgBottom);
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    const glow = ctx.createRadialGradient(
      W * (isVertical ? 0.5 : 0.34),
      H * (isVertical ? 0.3 : 0.48),
      20,
      W * (isVertical ? 0.5 : 0.34),
      H * (isVertical ? 0.3 : 0.48),
      W * 0.68
    );
    glow.addColorStop(
      0,
      snap.phase === "revealed" ? "rgba(245, 158, 11, 0.28)" : theme.glowSpin
    );
    glow.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // 2. Top Broadcast Header (EN VIVO + Title + Crisp Company Logo)
    const pad = isVertical ? 30 : 38;
    const headerY = isVertical ? 30 : 28;
    const headerH = isVertical ? 76 : 70;

    const pulseAlpha = 0.6 + 0.4 * Math.sin(Date.now() / 320);
    drawRoundedRectPath(ctx, pad, headerY + 6, 128, 40, 20);
    ctx.fillStyle = "#E11D48";
    ctx.fill();

    ctx.beginPath();
    ctx.arc(pad + 20, headerY + 26, 5.5, 0, Math.PI * 2);
    ctx.fillStyle = `rgba(255, 255, 255, ${pulseAlpha.toFixed(2)})`;
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 17px system-ui, -apple-system, sans-serif";
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText("EN VIVO", pad + 35, headerY + 27);

    // Company Logo top-right (aspect-ratio contained in crisp frosted badge)
    const maxLogoBoxW = isVertical ? 124 : 162;
    const maxLogoBoxH = 52;
    let logoReservedW = 0;

    if (
      this.logoImg &&
      this.logoImg.naturalWidth > 0 &&
      this.logoImg.naturalHeight > 0
    ) {
      try {
        const innerMaxW = maxLogoBoxW - 18;
        const innerMaxH = maxLogoBoxH - 12;
        const scale = Math.min(
          innerMaxW / this.logoImg.naturalWidth,
          innerMaxH / this.logoImg.naturalHeight,
          1
        );
        const dw = Math.max(22, Math.round(this.logoImg.naturalWidth * scale));
        const dh = Math.max(18, Math.round(this.logoImg.naturalHeight * scale));
        const boxW = dw + 18;
        const boxH = dh + 12;
        const boxX = W - pad - boxW;
        const boxY = headerY + Math.round((52 - boxH) / 2);
        logoReservedW = boxW + 16;

        ctx.save();
        drawRoundedRectPath(ctx, boxX, boxY, boxW, boxH, 12);
        ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
        ctx.fill();
        ctx.drawImage(this.logoImg, boxX + 9, boxY + 6, dw, dh);
        ctx.restore();
      } catch {
        // Ignore cross-origin draw failure
      }
    }

    const titleStartX = pad + 144;
    const titleMaxW = Math.max(120, W - titleStartX - pad - logoReservedW);

    ctx.fillStyle = "#FFFFFF";
    ctx.font = `800 ${isVertical ? 24 : 28}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      truncateText(ctx, snap.title || "Sorteo en Vivo", titleMaxW),
      titleStartX,
      headerY + 18
    );

    ctx.fillStyle = "rgba(203, 213, 225, 0.85)";
    ctx.font = `500 ${isVertical ? 15 : 16}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(
      truncateText(ctx, snap.subtitle || "Tómbola Oficial en Vivo", titleMaxW),
      titleStartX,
      headerY + 44
    );

    ctx.strokeStyle = "rgba(255, 255, 255, 0.1)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(pad, headerY + headerH);
    ctx.lineTo(W - pad, headerY + headerH);
    ctx.stroke();

    // 3. Layout Geometry (9:16 leaves bottom ~315px free for IG/TikTok Live comments!)
    const tickerH = 66;
    const contentTop = headerY + headerH + 16;

    let stageRect: { x: number; y: number; w: number; h: number };
    let cardRect: { x: number; y: number; w: number; h: number };
    let tickerRect: { x: number; y: number; w: number; h: number };

    if (isVertical) {
      // Safe upper-middle area: y 122..952 (leaving 955..1280 clear for IG/TikTok comments)
      const stageH = 436;
      const cardH = 286;
      stageRect = { x: pad, y: contentTop, w: W - pad * 2, h: stageH };
      cardRect = {
        x: pad,
        y: contentTop + stageH + 16,
        w: W - pad * 2,
        h: cardH,
      };
      tickerRect = {
        x: pad,
        y: cardRect.y + cardRect.h + 14,
        w: W - pad * 2,
        h: tickerH,
      };
    } else {
      const contentH = H - contentTop - tickerH - 36;
      const stageW = Math.round((W - pad * 2 - 24) * 0.58);
      stageRect = { x: pad, y: contentTop, w: stageW, h: contentH };
      cardRect = {
        x: pad + stageW + 24,
        y: contentTop,
        w: W - pad * 2 - stageW - 24,
        h: contentH,
      };
      tickerRect = {
        x: pad,
        y: contentTop + contentH + 14,
        w: W - pad * 2,
        h: tickerH,
      };
    }

    // 4. Draw Live 3D Studio Bolillero Canvas inside stageRect
    ctx.save();
    drawRoundedRectPath(ctx, stageRect.x, stageRect.y, stageRect.w, stageRect.h, 22);
    ctx.fillStyle = theme.bgBottom;
    ctx.fill();
    ctx.strokeStyle =
      snap.phase === "revealed"
        ? "rgba(251, 191, 36, 0.7)"
        : "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = snap.phase === "revealed" ? 2.5 : 1.5;
    ctx.stroke();
    ctx.clip();

    const sourceCanvas = this.options.getSourceCanvas();
    if (sourceCanvas && sourceCanvas.width > 0 && sourceCanvas.height > 0) {
      try {
        const srcRatio = sourceCanvas.width / sourceCanvas.height;
        const dstRatio = stageRect.w / stageRect.h;
        let drawW = stageRect.w;
        let drawH = stageRect.h;
        let drawX = stageRect.x;
        let drawY = stageRect.y;

        if (srcRatio > dstRatio) {
          drawH = stageRect.w / srcRatio;
          drawY = stageRect.y + (stageRect.h - drawH) / 2;
        } else {
          drawW = stageRect.h * srcRatio;
          drawX = stageRect.x + (stageRect.w - drawW) / 2;
        }

        ctx.drawImage(sourceCanvas, drawX, drawY, drawW, drawH);
      } catch {
        // Ignore transient resize errors
      }
    } else {
      ctx.fillStyle = "rgba(148, 163, 184, 0.7)";
      ctx.font = "600 20px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(
        "Capturando Tómbola 3D...",
        stageRect.x + stageRect.w / 2,
        stageRect.y + stageRect.h / 2
      );
    }
    ctx.restore();

    // 5. Optional Presenter Webcam PiP (bottom-right of stageRect)
    const webcamVideo = this.options.getWebcamVideo();
    if (
      webcamVideo &&
      webcamVideo.readyState >= 2 &&
      webcamVideo.videoWidth > 0 &&
      webcamVideo.videoHeight > 0
    ) {
      const pipW = isVertical ? 148 : 176;
      const pipH = Math.round(pipW * 0.75);
      const pipX = stageRect.x + stageRect.w - pipW - 14;
      const pipY = stageRect.y + stageRect.h - pipH - 14;

      ctx.save();
      drawRoundedRectPath(ctx, pipX, pipY, pipW, pipH, 14);
      ctx.clip();
      ctx.translate(pipX + pipW, pipY);
      ctx.scale(-1, 1);
      ctx.drawImage(webcamVideo, 0, 0, pipW, pipH);
      ctx.restore();

      drawRoundedRectPath(ctx, pipX, pipY, pipW, pipH, 14);
      ctx.strokeStyle = "rgba(255, 255, 255, 0.6)";
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    // 6. Hero Broadcast Winner / Celebration Plaque
    const isRevealed = snap.phase === "revealed";
    const isSpinning = snap.phase === "spinning" || snap.phase === "extracting";

    ctx.save();
    drawRoundedRectPath(ctx, cardRect.x, cardRect.y, cardRect.w, cardRect.h, 22);
    const cardGrad = ctx.createLinearGradient(
      cardRect.x,
      cardRect.y,
      cardRect.x,
      cardRect.y + cardRect.h
    );
    if (isRevealed) {
      cardGrad.addColorStop(0, "rgba(245, 158, 11, 0.30)");
      cardGrad.addColorStop(0.55, "rgba(30, 24, 14, 0.94)");
      cardGrad.addColorStop(1, "rgba(10, 14, 28, 0.98)");
    } else {
      cardGrad.addColorStop(0, "rgba(15, 23, 42, 0.90)");
      cardGrad.addColorStop(1, "rgba(8, 12, 24, 0.96)");
    }
    ctx.fillStyle = cardGrad;
    ctx.fill();
    ctx.strokeStyle = isRevealed
      ? "rgba(251, 191, 36, 0.88)"
      : "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = isRevealed ? 3 : 1.5;
    ctx.stroke();

    const cx = cardRect.x + cardRect.w / 2;
    const innerPad = 26;
    const textMaxW = cardRect.w - innerPad * 2;

    // Optional Prize Thumbnail Strip inside card (16:9 top or compact badge)
    let readoutTopOffset = 40;
    if (
      this.prizeImg &&
      this.prizeImg.naturalWidth > 0 &&
      this.prizeImg.naturalHeight > 0 &&
      !isVertical
    ) {
      const thumbW = 68;
      const thumbH = 48;
      const stripX = cardRect.x + innerPad;
      const stripY = cardRect.y + 20;
      try {
        ctx.save();
        drawRoundedRectPath(ctx, stripX, stripY, thumbW, thumbH, 10);
        ctx.clip();
        ctx.drawImage(this.prizeImg, stripX, stripY, thumbW, thumbH);
        ctx.restore();
        drawRoundedRectPath(ctx, stripX, stripY, thumbW, thumbH, 10);
        ctx.strokeStyle = "rgba(255, 255, 255, 0.25)";
        ctx.lineWidth = 1.2;
        ctx.stroke();

        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillStyle = "rgba(251, 191, 36, 0.92)";
        ctx.font = "700 13px system-ui, sans-serif";
        ctx.fillText("PREMIO EN JUEGO", stripX + thumbW + 14, stripY + 15);
        ctx.fillStyle = "#F8FAFC";
        ctx.font = "700 18px system-ui, sans-serif";
        ctx.fillText(
          truncateText(ctx, snap.title || "Premio Oficial", textMaxW - thumbW - 14),
          stripX + thumbW + 14,
          stripY + 36
        );
        readoutTopOffset = 94;
      } catch {
        // Ignore
      }
    }

    // Phase label
    const phaseText =
      snap.phase === "revealed"
        ? "★  GANADOR OFICIAL  ★"
        : snap.phase === "extracting"
        ? "EXTRAYENDO BOLILLA GANADORA..."
        : snap.phase === "spinning"
        ? snap.countdownSec
          ? `DEFINICIÓN EN ${snap.countdownSec}...`
          : "GIRANDO TÓMBOLA EN VIVO"
        : "TÓMBOLA EN VIVO";

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = isRevealed ? "#FBBF24" : isSpinning ? "#FB7185" : "#94A3B8";
    ctx.font = "800 16px system-ui, -apple-system, sans-serif";
    ctx.fillText(phaseText, cx, cardRect.y + readoutTopOffset);

    const centerY =
      cardRect.y + readoutTopOffset + (cardRect.h - readoutTopOffset - 38) * 0.48;

    if (snap.drawMode === "names_only") {
      ctx.fillStyle = isRevealed ? "#FEF3C7" : "#FFFFFF";
      ctx.font = `900 ${isVertical ? 44 : 42}px system-ui, -apple-system, sans-serif`;
      drawWrappedText(
        ctx,
        snap.displayName || "Listo para sortear",
        cx,
        centerY - 6,
        textMaxW,
        isVertical ? 50 : 48,
        2
      );
    } else {
      ctx.fillStyle = isRevealed ? "#FBBF24" : "#FFFFFF";
      ctx.font = `900 ${isVertical ? 74 : 72}px ui-monospace, SFMono-Regular, monospace`;
      ctx.fillText(
        snap.displayTicket || "----",
        cx,
        centerY - (isVertical ? 28 : 30)
      );

      ctx.fillStyle = isRevealed ? "#FEF3C7" : "#F8FAFC";
      ctx.font = `700 ${isVertical ? 30 : 28}px system-ui, -apple-system, sans-serif`;
      drawWrappedText(
        ctx,
        snap.displayName || "Listo para sortear",
        cx,
        centerY + (isVertical ? 30 : 28),
        textMaxW,
        34,
        2
      );
    }

    const footerY = cardRect.y + cardRect.h - 26;
    ctx.fillStyle = "rgba(148, 163, 184, 0.9)";
    ctx.font = "600 15px system-ui, -apple-system, sans-serif";
    const metaLabel =
      snap.displaySubtitle ||
      `${snap.totalTickets} bolillas en juego${
        snap.winnersCount > 0
          ? ` · ${snap.winnersCount} ganador${snap.winnersCount === 1 ? "" : "es"}`
          : ""
      }`;
    ctx.fillText(truncateText(ctx, metaLabel, textMaxW), cx, footerY);
    ctx.restore();

    // 7. TV Lower-Third Ticker (Live Announcement OR Scrolling Recent Winners)
    ctx.save();
    drawRoundedRectPath(
      ctx,
      tickerRect.x,
      tickerRect.y,
      tickerRect.w,
      tickerRect.h,
      16
    );
    ctx.fillStyle = snap.announcement
      ? "rgba(225, 29, 72, 0.24)"
      : "rgba(15, 23, 42, 0.86)";
    ctx.fill();
    ctx.strokeStyle = snap.announcement
      ? accent
      : "rgba(255, 255, 255, 0.14)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    const tagText = snap.announcement
      ? "ANUNCIO"
      : snap.recentWinners && snap.recentWinners.length > 0
      ? "GANADORES"
      : "EN VIVO";
    const tagW = snap.announcement ? 112 : 124;

    drawRoundedRectPath(
      ctx,
      tickerRect.x + 12,
      tickerRect.y + 15,
      tagW,
      36,
      10
    );
    ctx.fillStyle = snap.announcement ? "#E11D48" : "#D97706";
    ctx.fill();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "800 14px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(tagText, tickerRect.x + 12 + tagW / 2, tickerRect.y + 34);

    const tickerTextX = tickerRect.x + tagW + 26;
    const tickerTextW = tickerRect.w - tagW - 40;
    const tickerMidY = tickerRect.y + tickerRect.h / 2;

    ctx.save();
    ctx.beginPath();
    ctx.rect(tickerTextX, tickerRect.y + 6, tickerTextW, tickerRect.h - 12);
    ctx.clip();

    ctx.fillStyle = "#F8FAFC";
    ctx.font = "600 20px system-ui, -apple-system, sans-serif";
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";

    const tickerCopy = snap.announcement
      ? snap.announcement
      : snap.recentWinners && snap.recentWinners.length > 0
      ? snap.recentWinners
          .map((w) => `${w.order}º ${w.label}`)
          .join("   ★   ")
      : `Sorteando: ${snap.title || "Sorteo Oficial en Vivo"}  ·  ${snap.totalTickets} bolillas en juego`;

    const measuredW = ctx.measureText(tickerCopy).width;
    if (measuredW > tickerTextW) {
      const gap = 80;
      const cycle = measuredW + gap;
      const shift = ((Date.now() * 0.055) % cycle);
      ctx.fillText(tickerCopy, tickerTextX - shift, tickerMidY);
      ctx.fillText(tickerCopy, tickerTextX - shift + cycle, tickerMidY);
    } else {
      ctx.fillText(tickerCopy, tickerTextX, tickerMidY);
    }
    ctx.restore();
    ctx.restore();

    // 8. Mirror clean outgoing frame onto Studio Preview Monitor
    const preview = this.options.getPreviewCanvas?.();
    if (preview) {
      if (preview.width !== W || preview.height !== H) {
        preview.width = W;
        preview.height = H;
      }
      const pCtx = preview.getContext("2d");
      if (pCtx) {
        pCtx.drawImage(this.canvas, 0, 0, preview.width, preview.height);

        // Preview-ONLY safe-zone helper guide in 9:16 (never sent to Instagram/TikTok)
        if (isVertical) {
          const safeY = 964;
          pCtx.save();
          pCtx.fillStyle = "rgba(0, 0, 0, 0.34)";
          pCtx.fillRect(0, safeY, W, H - safeY);
          pCtx.setLineDash([10, 8]);
          pCtx.strokeStyle = "rgba(251, 191, 36, 0.65)";
          pCtx.lineWidth = 2;
          pCtx.beginPath();
          pCtx.moveTo(24, safeY);
          pCtx.lineTo(W - 24, safeY);
          pCtx.stroke();
          pCtx.setLineDash([]);
          pCtx.fillStyle = "rgba(254, 243, 199, 0.85)";
          pCtx.font = "600 18px system-ui, sans-serif";
          pCtx.textAlign = "center";
          pCtx.fillText(
            "Zona segura reservada para comentarios de IG / TikTok",
            W / 2,
            safeY + 42
          );
          pCtx.restore();
        }
      }
    }
  }
}
