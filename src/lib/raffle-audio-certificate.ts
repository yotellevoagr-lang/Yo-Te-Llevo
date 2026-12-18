import { formatTicketNumber, getInitialsMonogram, type TombolaDrawMode } from './raffle-utils';

// ==========================================
// WEB AUDIO API SOUND ENGINE FOR TOMBOLA
// ==========================================

class RaffleSoundEngine {
  private ctx: AudioContext | null = null;
  private lastTickTime = 0;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;
    if (!this.ctx) {
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public playBallTick(intensity = 0.6): void {
    const ctx = this.ensureContext();
    if (!ctx) return;

    const now = ctx.currentTime;
    if (now - this.lastTickTime < 0.048) return;
    this.lastTickTime = now;

    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const baseFreq = 500 + Math.random() * 420;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(baseFreq, now);
      osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, now + 0.045);

      const peak = Math.min(0.13, Math.max(0.025, 0.085 * intensity));
      gain.gain.setValueAtTime(peak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    } catch {
      // Ignore audio errors if blocked by browser autoplay policy
    }
  }

  public playExtractionChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      const freqs = [587.33, 880, 1174.66];
      freqs.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + i * 0.07);
        gain.gain.setValueAtTime(0.001, now + i * 0.07);
        gain.gain.linearRampToValueAtTime(0.1, now + i * 0.07 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.07 + 0.32);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + i * 0.07);
        osc.stop(now + i * 0.07 + 0.35);
      });
    } catch {
      // Ignore
    }
  }

  public playWinnerFanfare(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      const notes = [
        { freq: 523.25, delay: 0, dur: 0.25 },
        { freq: 659.25, delay: 0.1, dur: 0.25 },
        { freq: 783.99, delay: 0.2, dur: 0.3 },
        { freq: 1046.5, delay: 0.32, dur: 0.78 },
        { freq: 783.99, delay: 0.32, dur: 0.72 },
        { freq: 659.25, delay: 0.32, dur: 0.72 },
      ];

      for (const n of notes) {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, now + n.delay);
        gain.gain.setValueAtTime(0.001, now + n.delay);
        gain.gain.linearRampToValueAtTime(0.11, now + n.delay + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, now + n.delay + n.dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + n.delay);
        osc.stop(now + n.delay + n.dur + 0.05);
      }
    } catch {
      // Ignore
    }
  }
}

export const raffleSoundEngine = new RaffleSoundEngine();

// ==========================================
// BRANDED PNG WINNER CERTIFICATE GENERATOR
// ==========================================

export interface WinnerCertificateOptions {
  raffleTitle: string;
  prizeName: string;
  prizeLabel: string;
  winnerName: string;
  winnerDniMasked?: string;
  ticketNumber?: number | null;
  drawMode?: TombolaDrawMode;
  verificationHash: string;
  drawnAt: Date;
  accentColor?: string;
  logoUrl?: string | null;
}

function loadImageWithCors(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

export async function downloadRaffleWinnerCertificatePng(
  options: WinnerCertificateOptions
): Promise<void> {
  if (typeof document === 'undefined') return;

  const width = 1200;
  const height = 675;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const accent = options.accentColor || '#E95289';
  const isNamesOnly = options.drawMode === 'names_only' || options.ticketNumber === null || options.ticketNumber === undefined;
  const medallionMain = isNamesOnly
    ? getInitialsMonogram(options.winnerName)
    : formatTicketNumber(options.ticketNumber!);
  const medallionSub = isNamesOnly ? 'GANADOR' : 'BOLILLA OFICIAL';

  // Dark editorial studio backdrop
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, '#070B16');
  bg.addColorStop(0.55, '#0F172A');
  bg.addColorStop(1, '#1A162B');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle gold spotlight behind medallion
  const glow = ctx.createRadialGradient(930, 330, 20, 930, 330, 290);
  glow.addColorStop(0, 'rgba(251, 191, 36, 0.30)');
  glow.addColorStop(0.55, 'rgba(233, 82, 137, 0.12)');
  glow.addColorStop(1, 'rgba(7, 11, 22, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Outer double border frame
  drawRoundedRect(ctx, 28, 28, width - 56, height - 56, 24);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
  ctx.lineWidth = 2;
  ctx.stroke();

  drawRoundedRect(ctx, 40, 40, width - 80, height - 80, 18);
  ctx.strokeStyle = 'rgba(251, 191, 36, 0.36)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Top accent bar
  ctx.fillStyle = accent;
  drawRoundedRect(ctx, 72, 68, 120, 6, 3);
  ctx.fill();

  // Optional agency logo top-right
  if (options.logoUrl) {
    const logoImg = await loadImageWithCors(options.logoUrl);
    if (logoImg) {
      const maxLogoW = 160;
      const maxLogoH = 56;
      const scale = Math.min(maxLogoW / logoImg.width, maxLogoH / logoImg.height, 1);
      const dw = logoImg.width * scale;
      const dh = logoImg.height * scale;
      ctx.drawImage(logoImg, width - 72 - dw, 62, dw, dh);
    }
  }

  // Certificate heading
  ctx.fillStyle = '#FBBF24';
  ctx.font = '700 18px system-ui, -apple-system, sans-serif';
  ctx.fillText('CERTIFICADO OFICIAL DE SORTEO VERIFICABLE', 72, 108);

  // Raffle title
  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 40px system-ui, -apple-system, sans-serif';
  const titleText =
    options.raffleTitle.length > 34
      ? `${options.raffleTitle.slice(0, 33)}…`
      : options.raffleTitle;
  ctx.fillText(titleText, 72, 164);

  // Prize label
  ctx.fillStyle = '#CBD5E1';
  ctx.font = '500 22px system-ui, -apple-system, sans-serif';
  const prizeLine =
    options.prizeLabel.length > 52
      ? `${options.prizeLabel.slice(0, 51)}…`
      : options.prizeLabel;
  ctx.fillText(prizeLine, 72, 206);

  // Winner card box
  drawRoundedRect(ctx, 72, 250, 620, 214, 20);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 16px system-ui, -apple-system, sans-serif';
  ctx.fillText(
    options.drawMode === 'numbers' ? 'NÚMERO GANADOR OFICIAL' : 'GANADOR OFICIAL DEL SORTEO',
    102,
    294
  );

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 42px system-ui, -apple-system, sans-serif';
  const winnerLine =
    options.winnerName.length > 26
      ? `${options.winnerName.slice(0, 25)}…`
      : options.winnerName;
  ctx.fillText(winnerLine, 102, 356);

  if (options.winnerDniMasked) {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Documento verificado: ${options.winnerDniMasked}`, 102, 398);
  } else if (!isNamesOnly && options.drawMode === 'assigned_number') {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Bolilla asignada: ${formatTicketNumber(options.ticketNumber!)}`, 102, 398);
  } else {
    ctx.fillStyle = '#CBD5E1';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    ctx.fillText(`Premio: ${options.prizeName}`, 102, 398);
  }

  ctx.fillStyle = '#34D399';
  ctx.font = '600 16px system-ui, -apple-system, sans-serif';
  ctx.fillText('✓ Resultado verificado en Tómbola Oficial', 102, 438);

  // Golden Seal Medallion on right side
  const ballX = 930;
  const ballY = 348;
  const ballR = 136;

  ctx.beginPath();
  ctx.ellipse(ballX, ballY + ballR + 22, ballR * 0.72, 16, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.fill();

  const sphereGrad = ctx.createRadialGradient(
    ballX - ballR * 0.34,
    ballY - ballR * 0.34,
    12,
    ballX,
    ballY,
    ballR
  );
  sphereGrad.addColorStop(0, '#FEF3C7');
  sphereGrad.addColorStop(0.28, '#FBBF24');
  sphereGrad.addColorStop(0.75, '#D97706');
  sphereGrad.addColorStop(1, '#78350F');
  ctx.beginPath();
  ctx.arc(ballX, ballY, ballR, 0, Math.PI * 2);
  ctx.fillStyle = sphereGrad;
  ctx.fill();
  ctx.strokeStyle = 'rgba(254, 243, 199, 0.75)';
  ctx.lineWidth = 3;
  ctx.stroke();

  // Inner ivory emblem disc
  ctx.beginPath();
  ctx.arc(ballX, ballY, ballR * 0.65, 0, Math.PI * 2);
  ctx.fillStyle = '#FFFBEB';
  ctx.fill();
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#0F172A';
  ctx.font = isNamesOnly
    ? '900 56px system-ui, -apple-system, sans-serif'
    : '900 42px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(medallionMain, ballX, ballY - 8);

  ctx.fillStyle = '#92400E';
  ctx.font = '700 13px system-ui, -apple-system, sans-serif';
  ctx.fillText(medallionSub, ballX, ballY + 42);

  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';

  // Footer metadata & audit hash
  const dateStr = new Intl.DateTimeFormat('es-AR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(options.drawnAt instanceof Date ? options.drawnAt : new Date(options.drawnAt));

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.beginPath();
  ctx.moveTo(72, 530);
  ctx.lineTo(width - 72, 530);
  ctx.stroke();

  ctx.fillStyle = '#94A3B8';
  ctx.font = '600 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(`FECHA DEL SORTEO: ${dateStr}`, 72, 570);

  ctx.fillStyle = '#E2E8F0';
  ctx.font = '700 17px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.fillText(`CÓDIGO DE AUDITORÍA: ${options.verificationHash}`, 72, 602);

  const dataUrl = canvas.toDataURL('image/png');
  const link = document.createElement('a');
  const safeSlug = options.raffleTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '')
    .slice(0, 32);
  const suffix = isNamesOnly
    ? options.winnerName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 20)
    : String(options.ticketNumber);
  link.download = `certificado-sorteo-${safeSlug || 'ganador'}-${suffix || 'oficial'}.png`;
  link.href = dataUrl;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
