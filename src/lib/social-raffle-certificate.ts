import {
  SOCIAL_PLATFORM_META,
  type SocialDrawResult,
} from "./social-raffle-utils";

export type SocialCertificateFormat = "story" | "square";

function drawRoundedRect(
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

function wrapTextLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = (text || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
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

  if (lines.length === maxLines && words.join(" ").length > lines.join(" ").length) {
    const last = lines[maxLines - 1];
    lines[maxLines - 1] = last.length > 3 ? `${last.slice(0, -1)}…` : `${last}…`;
  }
  return lines;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export async function downloadSocialRaffleCertificatePng(params: {
  draw: SocialDrawResult;
  format: SocialCertificateFormat;
  brandName?: string;
  logoUrl?: string | null;
}): Promise<void> {
  const { draw, format, brandName = "YO TE LLEVO", logoUrl } = params;
  const isStory = format === "story";
  const width = 1080;
  const height = isStory ? 1920 : 1080;

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // Deep refined background gradient
  const bg = ctx.createLinearGradient(0, 0, width, height);
  bg.addColorStop(0, "#0b1120");
  bg.addColorStop(0.5, "#111827");
  bg.addColorStop(1, "#1f1024");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // Subtle ambient glow
  const glow = ctx.createRadialGradient(width * 0.5, height * 0.16, 40, width * 0.5, height * 0.16, 540);
  glow.addColorStop(0, "rgba(225, 29, 72, 0.28)");
  glow.addColorStop(1, "rgba(225, 29, 72, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, width, height);

  // Outer card frame
  const pad = 48;
  drawRoundedRect(ctx, pad, pad, width - pad * 2, height - pad * 2, 36);
  ctx.fillStyle = "rgba(15, 23, 42, 0.72)";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.stroke();

  // Top accent bar
  drawRoundedRect(ctx, width / 2 - 80, pad + 36, 160, 6, 3);
  ctx.fillStyle = "#e11d48";
  ctx.fill();

  let cursorY = pad + 82;

  // Optional logo
  if (logoUrl) {
    const img = await loadImage(logoUrl);
    if (img) {
      const size = isStory ? 96 : 74;
      ctx.save();
      ctx.beginPath();
      ctx.arc(width / 2, cursorY + size / 2, size / 2, 0, Math.PI * 2);
      ctx.clip();
      ctx.drawImage(img, width / 2 - size / 2, cursorY, size, size);
      ctx.restore();

      ctx.beginPath();
      ctx.arc(width / 2, cursorY + size / 2, size / 2 + 3, 0, Math.PI * 2);
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(255,255,255,0.28)";
      ctx.stroke();

      cursorY += size + 24;
    }
  }

  // Brand + Platform label
  const platformLabel = SOCIAL_PLATFORM_META[draw.platform].label.toUpperCase();
  ctx.textAlign = "center";
  ctx.fillStyle = "#f43f5e";
  ctx.font = "700 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(`CERTIFICADO OFICIAL · SORTEO EN ${platformLabel}`, width / 2, cursorY);
  cursorY += 44;

  // Title
  ctx.fillStyle = "#ffffff";
  ctx.font = `800 ${isStory ? 54 : 44}px system-ui, -apple-system, sans-serif`;
  const titleLines = wrapTextLines(ctx, draw.prizeTitle || draw.postTitle, width - 170, 2);
  for (const line of titleLines) {
    ctx.fillText(line, width / 2, cursorY);
    cursorY += isStory ? 62 : 52;
  }

  // Subtitle
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 22px system-ui, -apple-system, sans-serif";
  ctx.fillText(
    `${brandName} · ${draw.uniqueEligibleUsers} participantes válidos (${draw.totalComments} comentarios)`,
    width / 2,
    cursorY + 6
  );
  cursorY += isStory ? 64 : 42;

  // Winners Section
  const maxWinnersToDraw = isStory ? Math.min(draw.winners.length, 6) : Math.min(draw.winners.length, 3);
  const cardX = pad + 44;
  const cardW = width - (pad + 44) * 2;
  const winnerCardH = isStory ? 142 : 112;

  for (let i = 0; i < maxWinnersToDraw; i++) {
    const w = draw.winners[i];
    drawRoundedRect(ctx, cardX, cursorY, cardW, winnerCardH, 22);
    ctx.fillStyle = i === 0 ? "rgba(225, 29, 72, 0.18)" : "rgba(255, 255, 255, 0.06)";
    ctx.fill();
    ctx.lineWidth = i === 0 ? 2.5 : 1.5;
    ctx.strokeStyle = i === 0 ? "rgba(244, 63, 94, 0.7)" : "rgba(255, 255, 255, 0.12)";
    ctx.stroke();

    // Rank badge circle
    const badgeR = isStory ? 30 : 24;
    const badgeX = cardX + 26 + badgeR;
    const badgeY = cursorY + winnerCardH / 2;
    ctx.beginPath();
    ctx.arc(badgeX, badgeY, badgeR, 0, Math.PI * 2);
    ctx.fillStyle = i === 0 ? "#fbbf24" : "#e2e8f0";
    ctx.fill();

    ctx.textAlign = "center";
    ctx.fillStyle = "#0f172a";
    ctx.font = `800 ${isStory ? 26 : 22}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(`${w.position}°`, badgeX, badgeY + 9);

    // Handle + comment excerpt
    ctx.textAlign = "left";
    const textX = badgeX + badgeR + 24;
    const textMaxW = cardW - (textX - cardX) - 28;
    ctx.fillStyle = "#ffffff";
    ctx.font = `800 ${isStory ? 36 : 30}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(w.displayHandle, textX, cursorY + (w.commentText ? (isStory ? 58 : 48) : winnerCardH / 2 + 12));

    if (w.commentText) {
      ctx.fillStyle = "#cbd5e1";
      ctx.font = `400 ${isStory ? 22 : 19}px system-ui, -apple-system, sans-serif`;
      const excerpt = wrapTextLines(ctx, `"${w.commentText}"`, textMaxW, 2);
      let ey = cursorY + (isStory ? 92 : 78);
      for (const eline of excerpt) {
        ctx.fillText(eline, textX, ey);
        ey += isStory ? 28 : 23;
      }
    }

    cursorY += winnerCardH + (isStory ? 20 : 14);
  }

  // Alternates line if any
  if (draw.alternates.length > 0) {
    cursorY += isStory ? 18 : 8;
    ctx.textAlign = "center";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "600 20px system-ui, -apple-system, sans-serif";
    const altText = `Suplentes: ${draw.alternates
      .slice(0, 5)
      .map((a) => `${a.position}° ${a.displayHandle}`)
      .join("  ·  ")}`;
    const altLines = wrapTextLines(ctx, altText, cardW, 2);
    for (const line of altLines) {
      ctx.fillText(line, width / 2, cursorY);
      cursorY += 30;
    }
  }

  // Bottom verification footer
  const footerY = height - pad - 120;
  ctx.beginPath();
  ctx.moveTo(cardX, footerY - 22);
  ctx.lineTo(cardX + cardW, footerY - 22);
  ctx.lineWidth = 1;
  ctx.strokeStyle = "rgba(255, 255, 255, 0.12)";
  ctx.stroke();

  const formattedDate = new Intl.DateTimeFormat("es-AR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(draw.drawnAt));

  ctx.textAlign = "center";
  ctx.fillStyle = "#94a3b8";
  ctx.font = "500 19px system-ui, -apple-system, sans-serif";
  ctx.fillText(draw.filterSummary, width / 2, footerY + 12);

  ctx.fillStyle = "#e2e8f0";
  ctx.font = "700 22px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.fillText(
    `VERIFICACIÓN: ${draw.verificationCode}   ·   ${formattedDate}`,
    width / 2,
    footerY + 52
  );

  // Trigger download
  const dataUrl = canvas.toDataURL("image/png");
  const link = document.createElement("a");
  link.href = dataUrl;
  link.download = `certificado-sorteo-${draw.platform}-${draw.verificationCode.toLowerCase()}-${format}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
}
