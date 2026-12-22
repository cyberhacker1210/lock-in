import type { RecapData } from './recap';

/** Fond et couleurs de l'image (accordés au thème sombre de l'app). */
const BG = '#0b0b0c';
const CARD = '#121214';
const CARD_LINE = '#232327';
const TEXT = '#f4f4f2';
const MUTED = '#8c8c92';
const ACCENT = '#ffd60a';

const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
const W = 1080;
const H = 1350;

function font(size: number, weight: number | string = 600): string {
  return `${weight} ${size}px ${FONT}`;
}

/** Réduit le texte (taille de police) pour qu'il tienne dans `maxWidth`. */
function fitFont(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, size: number, weight: number | string, minSize = 22): number {
  let s = size;
  ctx.font = font(s, weight);
  while (ctx.measureText(text).width > maxWidth && s > minSize) {
    s -= 2;
    ctx.font = font(s, weight);
  }
  return s;
}

/** Coupe le texte avec « … » s'il dépasse encore la largeur. */
function ellipsis(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) cut = cut.slice(0, -1);
  return `${cut.trimEnd()}…`;
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function fmtPts(n: number): string {
  return `${n} pt${Math.abs(n) > 1 ? 's' : ''}`;
}

function fmtKm(km: number): string {
  return `${km.toFixed(1).replace('.', ',')} km`;
}

function fmtMinutes(minutes: number): string {
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rest = m % 60;
  return rest === 0 ? `${h} h` : `${h} h ${rest}`;
}

/**
 * Dessine le récap de la semaine sur un canvas 1080×1350 et renvoie l'image PNG.
 * Tout est dessiné en local (aucune donnée n'est envoyée).
 */
export async function renderRecapImage(recap: RecapData, groupName: string): Promise<Blob> {
  if (typeof document === 'undefined') throw new Error('Canvas indisponible.');
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas indisponible.');
  try {
    if (document.fonts && typeof document.fonts.ready?.then === 'function') await document.fonts.ready;
  } catch {
    // polices système : rien à attendre
  }

  // Fond.
  ctx.fillStyle = BG;
  ctx.fillRect(0, 0, W, H);

  // Halo chaud discret en haut.
  const glow = ctx.createRadialGradient(W / 2, -160, 40, W / 2, -160, 820);
  glow.addColorStop(0, 'rgba(255, 214, 10, 0.22)');
  glow.addColorStop(0.55, 'rgba(255, 150, 40, 0.06)');
  glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, 800);

  ctx.textBaseline = 'alphabetic';

  // Marque.
  ctx.textAlign = 'center';
  ctx.fillStyle = TEXT;
  ctx.font = font(46, 800);
  try {
    ctx.letterSpacing = '10px';
  } catch {
    // navigateurs sans letterSpacing sur canvas : rendu normal
  }
  ctx.fillText('LOCK IN', W / 2, 112);
  try {
    ctx.letterSpacing = '0px';
  } catch {
    // idem
  }

  // Kicker.
  ctx.fillStyle = ACCENT;
  ctx.font = font(30, 800);
  try {
    ctx.letterSpacing = '4px';
  } catch {
    // idem
  }
  ctx.fillText('RÉCAP DE LA SEMAINE', W / 2, 190);
  try {
    ctx.letterSpacing = '0px';
  } catch {
    // idem
  }

  // Groupe + semaine.
  const inner = W - 144;
  fitFont(ctx, groupName, inner, 72, 800, 40);
  const groupText = ellipsis(ctx, groupName, inner);
  ctx.fillStyle = TEXT;
  ctx.fillText(groupText, W / 2, 286);
  ctx.fillStyle = MUTED;
  ctx.font = font(34, 600);
  ctx.fillText(ellipsis(ctx, `Semaine ${recap.weekLabel}`, inner), W / 2, 338);

  // Filet.
  ctx.strokeStyle = CARD_LINE;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(72, 384);
  ctx.lineTo(W - 72, 384);
  ctx.stroke();

  // Total de points.
  ctx.fillStyle = TEXT;
  ctx.font = font(178, 850);
  const totalText = `${recap.totalPoints}`;
  ctx.fillText(totalText, W / 2, 584);
  ctx.fillStyle = MUTED;
  ctx.font = font(36, 650);
  ctx.fillText(recap.totalPoints > 1 ? 'pts du groupe' : 'pt du groupe', W / 2, 636);

  // Carte MVP.
  const mvpTop = 686;
  const mvpH = 104;
  const mvpX = 72;
  const mvpW = W - 144;
  roundedRect(ctx, mvpX, mvpTop, mvpW, mvpH, 30);
  ctx.fillStyle = CARD;
  ctx.fill();
  ctx.strokeStyle = CARD_LINE;
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.textAlign = 'left';
  if (recap.mvp) {
    ctx.fillStyle = ACCENT;
    ctx.font = font(22, 800);
    ctx.fillText('MVP DE LA SEMAINE', mvpX + 34, mvpTop + 40);
    const mvpRaw = `${recap.mvp.emoji} ${recap.mvp.name}`;
    fitFont(ctx, mvpRaw, mvpW - 300, 40, 750, 26);
    ctx.fillStyle = TEXT;
    ctx.fillText(ellipsis(ctx, mvpRaw, mvpW - 300), mvpX + 34, mvpTop + 82);
    ctx.textAlign = 'right';
    ctx.font = font(38, 800);
    ctx.fillStyle = TEXT;
    ctx.fillText(fmtPts(recap.mvp.points), mvpX + mvpW - 34, mvpTop + 72);
  } else {
    ctx.fillStyle = MUTED;
    ctx.font = font(32, 650);
    ctx.fillText('Semaine calme : personne n’a lock in', mvpX + 34, mvpTop + 64);
  }

  // Top 3.
  const top = recap.members.slice(0, 3);
  let y = 814;
  if (top.length > 0) {
    for (let i = 0; i < top.length; i++) {
      const m = top[i];
      const rowH = 78;
      roundedRect(ctx, mvpX, y, mvpW, rowH, 24);
      ctx.fillStyle = CARD;
      ctx.fill();
      ctx.strokeStyle = CARD_LINE;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.textAlign = 'left';
      ctx.fillStyle = i === 0 ? ACCENT : MUTED;
      ctx.font = font(36, 800);
      ctx.fillText(`${i + 1}`, mvpX + 34, y + 52);

      const rowRaw = `${m.emoji} ${m.name}`;
      fitFont(ctx, rowRaw, mvpW - 300, 36, 700, 24);
      ctx.fillStyle = TEXT;
      ctx.fillText(ellipsis(ctx, rowRaw, mvpW - 300), mvpX + 92, y + 52);

      ctx.textAlign = 'right';
      ctx.fillStyle = TEXT;
      ctx.font = font(34, 800);
      ctx.fillText(fmtPts(m.points), mvpX + mvpW - 34, y + 51);
      y += rowH + 12;
    }
  } else {
    ctx.fillStyle = MUTED;
    ctx.font = font(32, 600);
    ctx.fillText('Aucun membre pour l’instant.', 72, y + 40);
  }

  // Moments forts / objectifs (sur une ligne ou deux, selon la place restante).
  const facts: string[] = [];
  if (recap.goalsReached > 0) {
    facts.push(`${recap.goalsReached} objectif${recap.goalsReached > 1 ? 's' : ''} atteint${recap.goalsReached > 1 ? 's' : ''}`);
  }
  if (recap.bestTrip) facts.push(`Plus longue sortie : ${fmtKm(recap.bestTrip.km)}`);
  if (recap.longestStudy) facts.push(`Plus longue révision : ${fmtMinutes(recap.longestStudy.minutes)}`);
  if (facts.length > 0) {
    ctx.textAlign = 'center';
    ctx.fillStyle = MUTED;
    const lines = facts.slice(0, 2);
    const startY = Math.max(y + 32, 1146);
    ctx.font = font(30, 650);
    lines.forEach((line, i) => {
      ctx.fillText(ellipsis(ctx, line, inner), W / 2, startY + i * 44);
    });
  }

  // Pied de page.
  ctx.textAlign = 'center';
  ctx.fillStyle = '#5d5d63';
  ctx.font = font(26, 600);
  ctx.fillText('Chaque lock in compte. · Lock In', W / 2, H - 52);

  return await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error('Image impossible à générer.'));
    }, 'image/png');
  });
}
