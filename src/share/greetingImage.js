// ─── The occasion greeting as an image (Eid, Ramadan…) ───────────────────────
// Same frame, colours and logo as the ayah image (src/share/ayahImage.js), with the greeting
// of the occasion, an optional «to» name and the sender's name. Returns a 1080×1350 PNG Blob.
import { frame, divider, star, goldGrad, loadLogo, wait, SHARE_COLORS as C, F_TITLE, F_UI } from './ayahImage';

const W = 1080, H = 1350;

async function fonts(text) {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
  const jobs = [
    document.fonts.load(`700 96px 'Amiri'`, text),
    document.fonts.load(`400 44px 'Amiri'`, text),
    document.fonts.load(`500 28px 'IBM Plex Sans Arabic'`, text + ' nuralquran.net'),
  ].map(p => p.catch(() => null));
  await Promise.race([Promise.all(jobs), wait(5000)]);
}

function wrap(ctx, text, maxW) {
  const words = String(text || '').split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = w; } else cur = t;
  }
  if (cur) lines.push(cur);
  return lines;
}

/** A crescent with a star, the ornament above the greeting. */
function crescent(ctx, cx, cy, r) {
  // cut on its own layer, so the hole does not go through the background
  const pad = 4, size = Math.ceil(r * 2 + pad * 2);
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const g = c.getContext('2d');
  const o = r + pad;
  g.fillStyle = goldGrad(g, 0, 0, size, size);
  g.beginPath(); g.arc(o, o, r, 0, Math.PI * 2); g.fill();
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.arc(o + r * 0.42, o - r * 0.22, r * 0.86, 0, Math.PI * 2); g.fill();
  ctx.drawImage(c, cx - o, cy - o);
  star(ctx, cx + r * 0.62, cy - r * 0.05, r * 0.5, { fill: C.bg1 });
}

/**
 * @param {{ title:string, body:string, to?:string, from?:string, toLabel?:string, fromLabel?:string, rtl?:boolean }} p
 */
export async function renderGreetingImage(p) {
  const rtl = p.rtl !== false;
  const to = String(p.to || '').trim().slice(0, 40), from = String(p.from || '').trim().slice(0, 40);
  await fonts([p.title, p.body, to, from, p.toLabel, p.fromLabel].join(' '));
  const logo = await loadLogo();
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d');
  frame(ctx, W, H);
  ctx.direction = rtl ? 'rtl' : 'ltr';
  ctx.textAlign = 'center';

  crescent(ctx, W / 2, 250, 86);

  let y = 420;
  if (to) {
    ctx.font = `400 42px ${F_TITLE}`; ctx.fillStyle = C.muted;
    ctx.fillText(p.toLabel ? p.toLabel.replace('{name}', to) : to, W / 2, y);
    y += 40;
  }

  // the greeting, as large as fits on two lines at most
  let size = 118, lines;
  for (; size >= 56; size -= 4) {
    ctx.font = `700 ${size}px ${F_TITLE}`;
    lines = wrap(ctx, p.title, W - 240);
    if (lines.length <= 2) break;
  }
  y += size * 0.9;
  ctx.fillStyle = goldGrad(ctx, W / 2 - 300, y - size, W / 2 + 300, y);
  lines.forEach((l, i) => ctx.fillText(l, W / 2, y + i * size * 1.25));
  y += (lines.length - 1) * size * 1.25 + 70;

  divider(ctx, W, y);
  y += 90;

  // the words under it
  let bs = 46, blines;
  for (; bs >= 30; bs -= 2) {
    ctx.font = `400 ${bs}px ${F_TITLE}`;
    blines = wrap(ctx, p.body, W - 260);
    if (blines.length * bs * 1.7 <= 360) break;
  }
  ctx.fillStyle = C.ink;
  blines.forEach((l, i) => ctx.fillText(l, W / 2, y + i * bs * 1.7));
  y += blines.length * bs * 1.7 + 30;

  if (from) {
    ctx.font = `700 44px ${F_TITLE}`; ctx.fillStyle = C.gold;
    ctx.fillText(p.fromLabel ? p.fromLabel.replace('{name}', from) : from, W / 2, Math.min(y + 60, H - 300));
  }

  // logo and site
  const lh = 78, ly = H - 230;
  if (logo && logo.naturalWidth) {
    const lw = lh * (logo.naturalWidth / logo.naturalHeight || 2.64);
    ctx.drawImage(logo, (W - lw) / 2, ly, lw, lh);
  }
  ctx.font = `500 26px ${F_UI}`; ctx.fillStyle = C.muted; ctx.direction = 'ltr';
  try { ctx.letterSpacing = '2px'; } catch {}
  ctx.fillText('nuralquran.net', W / 2, ly + lh + 40);
  try { ctx.letterSpacing = '0px'; } catch {}

  return new Promise((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'));
}
