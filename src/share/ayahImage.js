// ─── The ayah share image: one renderer for every «share as image» ───────────
// Reader, tafsir, آية اليوم, تذكرة اليوم, favorites and the home page all open
// the same ShareCard, and the card draws with this module only, so the picture
// is the same everywhere: the site's dark green, its gold ornaments (rosette
// ayah markers, corner pieces, girih lattice — the paths from Ornaments.jsx)
// and the brand logo.
//
// Why the image used to come out wrong:
//  • the canvas was drawn before the Quran font had downloaded (fontsource
//    loads a face only when the page first uses it, and a canvas does not
//    trigger that), so the ayah fell back to a system serif that has no glyphs
//    for the Uthmani marks; and it asked for a bold weight that Amiri Quran
//    does not have, so the browser smeared a fake bold over the tashkeel;
//  • the labels asked for «Cairo», a font the site never ships;
//  • a fixed 1080×1080 square with a fixed font size, so long ayahs ran off it;
//  • five colour themes, and a preview drawn by CSS that did not match the PNG.
//
// renderAyahImage() waits for the exact faces (document.fonts.load with the
// text to draw, so every unicode-range subset is fetched) with a time limit,
// fits the text by trying sizes and balanced line breaks, and returns a PNG
// Blob (1080 wide; 1350 tall, taller only for the longest passages).
import { SURAHS_META } from '../data';
import { GIRIH_PATH } from '../components/ornaments/Ornaments';

export const SHARE_W = 1080;
const HEIGHTS = [1350, 1620, 1920];       // 4:5 (feeds, WhatsApp), then taller for very long passages

const C = {
  bg0: '#060D0A', bg1: '#0E1C16', bg2: '#13291F',
  gold: '#D6B267', goldHi: '#F2DC9E', goldLo: '#A8823A',
  ink: '#F4ECD6', muted: 'rgba(214,178,103,.72)',
};
const F_QURAN = "'Amiri Quran', 'Amiri', serif";
const F_TITLE = "'Amiri', 'Amiri Quran', serif";
const F_UI = "'IBM Plex Sans Arabic', system-ui, sans-serif";
const LOGO_URL = '/brand/logo-horizontal-on-dark.svg';

const AR = '٠١٢٣٤٥٦٧٨٩';
const arDigits = n => String(n).replace(/\d/g, d => AR[d]);

// ── fonts ────────────────────────────────────────────────────────────────────
const wait = ms => new Promise(r => setTimeout(r, ms));
async function ensureFonts(quranText, uiText) {
  if (typeof document === 'undefined' || !document.fonts || !document.fonts.load) return;
  const jobs = [
    document.fonts.load(`400 64px 'Amiri Quran'`, quranText),
    document.fonts.load(`400 64px 'Amiri'`, quranText),       // fallback face, same family the site uses
    document.fonts.load(`700 48px 'Amiri'`, 'سورة ' + uiText),
    document.fonts.load(`500 28px 'IBM Plex Sans Arabic'`, uiText + ' nuralquran.net'),
    document.fonts.load(`600 28px 'IBM Plex Sans Arabic'`, uiText),
  ].map(p => p.catch(() => null));
  await Promise.race([Promise.all(jobs), wait(6000)]);
  try { await Promise.race([document.fonts.ready, wait(1500)]); } catch {}
}

let logoPromise = null;
function loadLogo() {
  if (!logoPromise) {
    logoPromise = new Promise(resolve => {
      const img = new Image();
      img.decoding = 'async';
      img.onload = () => resolve(img);
      img.onerror = () => { logoPromise = null; resolve(null); };
      img.src = LOGO_URL;
    });
  }
  return Promise.race([logoPromise, wait(4000).then(() => null)]);
}

// ── text → tokens ────────────────────────────────────────────────────────────
// Words split on spaces. A waqf sign written as its own «word» (ۚ ۖ ۗ ۛ … in the
// Tanzil text) is drawn on the end of the word before it, as the printed mushaf
// (and the King Fahd encoding) places it, instead of floating over a space or
// starting a line. Ayah numbers become rosette tokens.
const SIGNS = /^[\u06DE\u06E9]$/;
const MARK_ONLY = /^[ؐ-ًؚ-ٰٟۖ-ۜ۟-۪ۨ-ۭ࣓-ࣿ]+$/;
function clean(t) { return String(t || '').replace(/[﻿​]/g, '').replace(/\s+/g, ' ').trim(); }
export function ayahTokens(segs) {
  const out = [];
  for (const [n, text, whole] of segs) {      // whole === 0: the passage stops inside this ayah (no marker)
    for (const w of clean(text).split(' ')) {
      if (!w) continue;
      const prev = out[out.length - 1];
      if (prev && prev.word && MARK_ONLY.test(w)) prev.word += w;
      else out.push({ word: w });
    }
    if (n && whole !== 0) out.push({ mark: n });
  }
  return out;
}

// Greedy breaks at width w; returns arrays of token indexes.
function greedy(widths, space, w) {
  const lines = []; let cur = [], cw = 0;
  widths.forEach((tw, i) => {
    const add = cur.length ? space + tw : tw;
    if (cur.length && cw + add > w) { lines.push(cur); cur = [i]; cw = tw; }
    else { cur.push(i); cw += add; }
  });
  if (cur.length) lines.push(cur);
  return lines;
}
// Same number of lines as greedy at maxW, but with the narrowest width that
// still gives that count, so the lines come out even (no lonely last word).
function balanced(widths, space, maxW) {
  const n = greedy(widths, space, maxW).length;
  if (n <= 1) return greedy(widths, space, maxW);
  let lo = Math.max(...widths), hi = maxW;
  for (let k = 0; k < 18 && hi - lo > 1; k++) {
    const mid = (lo + hi) / 2;
    if (greedy(widths, space, mid).length <= n) hi = mid; else lo = mid;
  }
  return greedy(widths, space, hi);
}

// ── ornaments (paths from Ornaments.jsx, 40×40 boxes) ─────────────────────────
const P = typeof Path2D !== 'undefined' ? {
  rosette: new Path2D('M9 9h22v22H9z M20 4.4 35.6 20 20 35.6 4.4 20z'),
  star8: new Path2D('M8.5 8.5h23v23h-23z M20 3.7 36.3 20 20 36.3 3.7 20z'),
  cornerLines: new Path2D('M3 3h18 M3 3v18 M7 7h10 M7 7v10'),
  cornerGem: new Path2D('M14 14 20 11 26 14 29 20 26 26 20 29 14 26 11 20Z'),
  // the corner leaf of the logo's mushaf binding (9.5 units)
  leaf: new Path2D('M0 0H9.5C8.6 3.6 6.5 6.3 3.6 7.3C2.3 8.3 1 8.9 0 9.5Z'),
  girih: new Path2D(GIRIH_PATH),
} : null;

function goldGrad(ctx, x0, y0, x1, y1) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, C.goldHi); g.addColorStop(0.45, C.gold); g.addColorStop(0.78, C.goldLo); g.addColorStop(1, '#E7C77E');
  return g;
}

function star(ctx, cx, cy, size, { fill = C.bg1, stroke = C.gold, lw = 1.4 } = {}) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 40, size / 40);
  ctx.fillStyle = fill; ctx.fill(P.star8);
  ctx.strokeStyle = stroke; ctx.lineWidth = lw * 40 / size; ctx.lineJoin = 'round'; ctx.stroke(P.star8);
  ctx.restore();
}

function rosette(ctx, cx, cy, size, n) {
  ctx.save();
  ctx.translate(cx - size / 2, cy - size / 2);
  ctx.scale(size / 40, size / 40);
  ctx.fillStyle = C.bg1; ctx.fill(P.rosette);
  ctx.strokeStyle = C.gold; ctx.lineWidth = 1.7; ctx.lineJoin = 'round'; ctx.stroke(P.rosette);
  ctx.beginPath(); ctx.arc(20, 20, 10.2, 0, Math.PI * 2);
  ctx.fillStyle = C.bg0; ctx.fill(); ctx.lineWidth = 1.1; ctx.stroke();
  ctx.restore();
  // the number, sized to sit inside the circle
  const label = arDigits(n);
  let fs = size * 0.40;
  ctx.font = `700 ${fs}px ${F_TITLE}`;
  const inner = size * 0.44;
  const w = ctx.measureText(label).width;
  if (w > inner) { fs *= inner / w; ctx.font = `700 ${fs}px ${F_TITLE}`; }
  ctx.fillStyle = C.goldHi; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.direction = 'ltr';
  ctx.fillText(label, cx, cy + fs * 0.06);
  ctx.textBaseline = 'alphabetic';
}

function frame(ctx, W, H) {
  // background: deep green with a soft light behind the text
  ctx.fillStyle = C.bg0; ctx.fillRect(0, 0, W, H);
  const rg = ctx.createRadialGradient(W / 2, H * 0.46, 40, W / 2, H * 0.46, Math.max(W, H) * 0.72);
  rg.addColorStop(0, C.bg2); rg.addColorStop(0.55, C.bg1); rg.addColorStop(1, C.bg0);
  ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H);

  // girih lattice, very faint, inside the frame
  const o = 34, i = 50;
  ctx.save();
  ctx.beginPath(); ctx.rect(i, i, W - 2 * i, H - 2 * i); ctx.clip();
  ctx.globalAlpha = 0.05; ctx.strokeStyle = C.gold; ctx.lineWidth = 1.2;
  const cell = 120, s = cell / 96;
  for (let y = i - 30; y < H; y += cell) for (let x = i - 30; x < W; x += cell) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s); ctx.lineWidth = 1.2 / s; ctx.stroke(P.girih); ctx.restore();
  }
  ctx.restore();
  // glow
  const glow = ctx.createRadialGradient(W / 2, H * 0.45, 10, W / 2, H * 0.45, W * 0.5);
  glow.addColorStop(0, 'rgba(240,216,154,.07)'); glow.addColorStop(1, 'rgba(240,216,154,0)');
  ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);

  // double gold rule
  const g = goldGrad(ctx, 0, 0, W, H);
  ctx.strokeStyle = g;
  ctx.lineWidth = 3; ctx.strokeRect(o, o, W - 2 * o, H - 2 * o);
  ctx.lineWidth = 1.2; ctx.globalAlpha = 0.8; ctx.strokeRect(i, i, W - 2 * i, H - 2 * i); ctx.globalAlpha = 1;

  // corner pieces: the logo's leaf + the site's big corner gem
  const leaf = 60, cs = 64;
  [[i, i, 1, 1], [W - i, i, -1, 1], [i, H - i, 1, -1], [W - i, H - i, -1, -1]].forEach(([x, y, sx, sy]) => {
    ctx.save(); ctx.translate(x, y); ctx.scale(sx, sy);
    ctx.save(); ctx.scale(leaf / 9.5, leaf / 9.5); ctx.fillStyle = g; ctx.globalAlpha = 0.9; ctx.fill(P.leaf); ctx.restore();
    ctx.translate(10, 10); ctx.scale(cs / 40, cs / 40);
    ctx.strokeStyle = C.gold; ctx.lineWidth = 1.3; ctx.stroke(P.cornerLines);
    ctx.restore();
  });
  // small stars at the middle of each side of the outer rule
  [[W / 2, o], [W / 2, H - o], [o, H / 2], [W - o, H / 2]].forEach(([x, y]) => star(ctx, x, y, 26, { fill: C.bg0 }));
}

// Surah title in a cartouche, like the head of a surah in the mushaf.
function cartouche(ctx, W, cy, title) {
  ctx.font = `700 46px ${F_TITLE}`;
  ctx.direction = 'rtl';
  const tw = ctx.measureText(title).width;
  const w = Math.min(W - 260, Math.max(440, tw + 150)), h = 82, x0 = (W - w) / 2, x1 = x0 + w;
  const tip = 30;
  const shape = (inset) => {
    ctx.beginPath();
    ctx.moveTo(x0 - tip + inset * 1.6, cy);
    ctx.lineTo(x0 + inset, cy - h / 2 + inset);
    ctx.lineTo(x1 - inset, cy - h / 2 + inset);
    ctx.lineTo(x1 + tip - inset * 1.6, cy);
    ctx.lineTo(x1 - inset, cy + h / 2 - inset);
    ctx.lineTo(x0 + inset, cy + h / 2 - inset);
    ctx.closePath();
  };
  const fill = ctx.createLinearGradient(0, cy - h / 2, 0, cy + h / 2);
  fill.addColorStop(0, '#14573E'); fill.addColorStop(1, '#072E20');
  shape(0); ctx.fillStyle = fill; ctx.fill();
  ctx.strokeStyle = goldGrad(ctx, x0, cy - h / 2, x1, cy + h / 2); ctx.lineWidth = 2.4; ctx.lineJoin = 'miter'; ctx.stroke();
  shape(7); ctx.lineWidth = 1; ctx.globalAlpha = 0.75; ctx.stroke(); ctx.globalAlpha = 1;
  // stars at the tips and rules running to the frame
  star(ctx, x0 - tip - 18, cy, 22, { fill: C.bg0 });
  star(ctx, x1 + tip + 18, cy, 22, { fill: C.bg0 });
  ctx.strokeStyle = C.gold; ctx.globalAlpha = 0.55; ctx.lineWidth = 1.2;
  ctx.beginPath(); ctx.moveTo(84, cy); ctx.lineTo(x0 - tip - 32, cy); ctx.moveTo(x1 + tip + 32, cy); ctx.lineTo(W - 84, cy); ctx.stroke();
  ctx.globalAlpha = 1;
  ctx.fillStyle = goldGrad(ctx, W / 2 - tw / 2, cy - 30, W / 2 + tw / 2, cy + 30);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(title, W / 2, cy + 3);
  ctx.textBaseline = 'alphabetic';
}

function divider(ctx, W, y, half = 170) {
  ctx.strokeStyle = C.gold; ctx.lineWidth = 1.2; ctx.globalAlpha = 0.6;
  ctx.beginPath(); ctx.moveTo(W / 2 - half, y); ctx.lineTo(W / 2 - 20, y); ctx.moveTo(W / 2 + 20, y); ctx.lineTo(W / 2 + half, y); ctx.stroke();
  ctx.globalAlpha = 1;
  star(ctx, W / 2, y, 24, { fill: C.bg1 });
  [[-half - 8, 0], [half + 8, 0]].forEach(([dx]) => {
    ctx.beginPath(); ctx.arc(W / 2 + dx, y, 3, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
  });
}

// ── layout of the ayah text ──────────────────────────────────────────────────
const LH = 2.02;          // line box / font size: room for stacked tashkeel above and below
function layout(ctx, tokens, maxW, boxH, sizes) {
  for (const size of sizes) {
    ctx.font = `400 ${size}px ${F_QURAN}`;
    const space = Math.max(ctx.measureText(' ').width, size * 0.26);
    const mw = Math.max(size * 1.1, 46);
    const widths = tokens.map(t => (t.mark ? mw : ctx.measureText(t.word).width));
    if (Math.max(...widths) > maxW) continue;
    const lines = balanced(widths, space, maxW);
    const h = lines.length * size * LH;
    if (h <= boxH) return { size, space, widths, lines, h };
  }
  return null;
}

/**
 * Draw the share image.
 * @param {{ surah:number, ayah:number|string, to?:number, text?:string, segs?:Array<[number,string]>,
 *           localRef?:string, localDir?:'rtl'|'ltr' }} p
 *   segs: [[ayahNumber, text], …] for a passage (تذكرة اليوم); otherwise text + ayah.
 *   localRef: the reference in the visitor's language (omitted for Arabic).
 * @returns {Promise<Blob>} PNG
 */
export async function renderAyahImage(p) {
  const surah = +p.surah;
  let from = p.ayah, to = p.to;
  if (typeof from === 'string' && /^\d+\s*[-–]\s*\d+$/.test(from)) { const m = from.split(/[-–]/); from = +m[0]; to = +m[1]; }
  from = +from || 1; to = +to || from;
  const segs = p.segs && p.segs.length ? p.segs : [[from === to ? from : null, p.text || '']];
  const tokens = ayahTokens(segs);
  const name = SURAHS_META[surah - 1]?.[0] || '';
  const title = `سورة ${name}`;
  const localRef = p.localRef || '';

  await ensureFonts(segs.map(s => s[1]).join(' ') + ' ' + arDigits('0123456789'), title + ' ' + localRef);
  const logo = await loadLogo();

  const W = SHARE_W;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  const top = 150 + 41 + 58;                         // under the cartouche
  const foot = 252 + (localRef ? 54 : 0);            // reference, logo and site line
  const maxW = W - 2 * 128;
  let H = HEIGHTS[0], lay = null;
  for (let k = 0; k < HEIGHTS.length && !lay; k++) {
    H = HEIGHTS[k];
    const last = k === HEIGHTS.length - 1;
    const sizes = [];
    for (let s = 110; s >= (last ? 26 : 38); s -= 2) sizes.push(s);
    ctx.font = `400 40px ${F_QURAN}`;
    lay = layout(ctx, tokens, maxW, H - top - foot - 40, sizes);
  }
  if (!lay) {                                         // nothing fits: smallest size, grow the canvas to the text
    ctx.font = `400 26px ${F_QURAN}`;
    lay = layout(ctx, tokens, maxW, Infinity, [26]);
    H = Math.ceil(top + foot + lay.h + 40);
  }
  canvas.width = W; canvas.height = H;
  // (resizing the canvas resets its state)
  frame(ctx, W, H);
  cartouche(ctx, W, 150, title);

  // text block, centred in its box
  const boxTop = top, boxH = H - top - foot;
  const { size, space, widths, lines } = lay;
  const lineH = size * LH;
  let y = boxTop + (boxH - lines.length * lineH) / 2;
  ctx.font = `400 ${size}px ${F_QURAN}`;
  ctx.fillStyle = C.ink; ctx.textAlign = 'right'; ctx.direction = 'rtl'; ctx.textBaseline = 'alphabetic';
  for (const line of lines) {
    const lw = line.reduce((s, i) => s + widths[i], 0) + space * (line.length - 1);
    let x = W / 2 + lw / 2;
    const base = y + lineH * 0.64;
    for (const i of line) {
      const t = tokens[i];
      if (t.mark) {
        rosette(ctx, x - widths[i] / 2, base - size * 0.3, widths[i], t.mark);
        ctx.font = `400 ${size}px ${F_QURAN}`; ctx.fillStyle = C.ink; ctx.textAlign = 'right'; ctx.direction = 'rtl';
      } else {
        ctx.fillStyle = SIGNS.test(t.word) ? C.gold : C.ink;   // ۞ ۩ in gold, like the printed mushaf
        ctx.fillText(t.word, x, base);
      }
      x -= widths[i] + space;
    }
    y += lineH;
  }

  // footer: reference in the visitor's language, divider, logo, site
  let fy = H - foot + 34;
  if (localRef) {
    ctx.font = `600 30px ${F_UI}`; ctx.fillStyle = C.gold; ctx.textAlign = 'center';
    ctx.direction = p.localDir || 'ltr';
    ctx.fillText(localRef, W / 2, fy + 12);
    fy += 54;
  }
  divider(ctx, W, fy);
  const lh = 84;
  if (logo && logo.naturalWidth) {
    const lw = lh * (logo.naturalWidth / logo.naturalHeight || 2.64);
    ctx.drawImage(logo, (W - lw) / 2, fy + 26, lw, lh);
  } else {
    ctx.font = `700 44px ${F_TITLE}`; ctx.fillStyle = goldGrad(ctx, W / 2 - 100, 0, W / 2 + 100, 0);
    ctx.textAlign = 'center'; ctx.direction = 'rtl'; ctx.fillText('نور القرآن', W / 2, fy + 78);
  }
  ctx.font = `500 26px ${F_UI}`; ctx.fillStyle = C.muted; ctx.textAlign = 'center'; ctx.direction = 'ltr';
  try { ctx.letterSpacing = '2px'; } catch {}
  ctx.fillText('nuralquran.net', W / 2, fy + 26 + lh + 40);
  try { ctx.letterSpacing = '0px'; } catch {}

  return new Promise((resolve, reject) => {
    canvas.toBlob(b => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png');
  });
}

// shared with the greeting card (src/share/greetingImage.js)
export { frame, divider, star, goldGrad, loadLogo, wait, C as SHARE_COLORS, F_TITLE, F_UI };
