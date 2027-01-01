// ─── A wisdom plate: words inlaid in metal, and the steel frame that carries them ─
// A card is { id, dir, lang, cat, front: { big?, blocks, src }, back: { title, blocks, src } };
// a block is { text, font: 'quran' | 'hadith' | 'title' | 'ui', max, min, lh, soft? } — sizes are for
// a plate 1000 wide. The Quran text is drawn exactly as it is, in the reader's own Quran font.
import * as THREE from 'three';
import { tex, canvas } from './engine';

export const W = 2.1, H = 2.9;
const UI = "'IBM Plex Sans Arabic',Tahoma,sans-serif";
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const family = (font, lang) => (font === 'quran' ? css('--f-quran') || "'Amiri Quran',serif" : font === 'hadith' ? css('--f-classic') || "'Amiri',serif" : font === 'title' && lang !== 'ur' ? "'NQ Kufi'," + UI : css('--f-ui') || UI);

/** The fonts a canvas needs must be loaded first (a canvas never waits for them). */
export function plateFonts(lang) {
  const t = 'بسم الله ٥ Ağ é';
  const all = [`40px ${family('quran')}`, `40px ${family('hadith')}`, `600 40px ${family('title', lang)}`, `400 40px ${UI}`, `500 40px ${UI}`, `600 40px ${UI}`];
  return Promise.race([Promise.all(all.map(f => document.fonts.load(f, t).catch(() => 0))), new Promise(r => setTimeout(r, 4000))]);
}

// ── lines ──
const MARK = '\u06dd';
function wrap(g, s, w) {
  const out = []; let l = '';
  for (const x of s.split(/\s+/)) { if (!x) continue; const t = l ? `${l} ${x}` : x; if (l && !x.startsWith(MARK) && g.measureText(t).width > w) { out.push(l); l = x; } else l = t; }
  if (l) out.push(l);
  return out;
}
// one group of lines per ayah, each balanced so that no word is left alone
function groups(s) {
  const out = []; let cur = [];
  for (const x of s.split(' ')) { cur.push(x); if (x.startsWith(MARK)) { out.push(cur.join(' ')); cur = []; } }
  if (cur.length) out.push(cur.join(' '));
  return out;
}
function lines(g, s, w) {
  return groups(s).flatMap(x => {
    let L = wrap(g, x, w);
    for (let k = w * .96; k > w * .4; k *= .96) { const n = wrap(g, x, k); if (n.length > L.length || n.some(l => g.measureText(l).width > w)) break; L = n; }
    return L;
  });
}
// every block at one common scale, the largest that fits the height
function layout(g, blocks, w, h, k, lang) {
  let out;
  for (let z = 1; z > .2; z -= .04) {
    let y = 0, ok = true;
    out = blocks.map((b, i) => {
      const size = Math.max(b.min, b.max * z) * k, font = `${b.weight || (b.font === 'title' ? 600 : 400)} ${size}px ${family(b.font, lang)}`;
      g.font = font; const L = lines(g, b.text, w), lh = size * b.lh;
      if (L.some(l => g.measureText(l).width > w)) ok = false;
      if (i) y += 34 * k;
      const r = { ...b, L, lh, font, y }; y += L.length * lh; return r;
    });
    out.height = y;
    if (ok && y <= h) break;
  }
  return out;
}

function star8(g, x, y, r) { g.beginPath(); for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 + Math.PI / 8, k = i % 2 ? r * .72 : r; g[i ? 'lineTo' : 'moveTo'](x + k * Math.cos(a), y + k * Math.sin(a)); } g.closePath(); }

/** Draw one side → [colour canvas, metal-mask canvas]. foot: a line under the source (the shared image). */
export function drawFace(c, side, px, foot) {
  const w = px, h = Math.round(px * H / W), k = px / 1000, [A, a] = canvas(w, h), [B, b] = canvas(w, h);
  const bg = a.createLinearGradient(0, 0, w, h); bg.addColorStop(0, '#123026'); bg.addColorStop(.5, '#0c221a'); bg.addColorStop(1, '#0a1b15'); a.fillStyle = bg; a.fillRect(0, 0, w, h);
  a.globalAlpha = .1;
  for (let i = 0; i < 9; i++) { a.strokeStyle = i % 3 ? '#4d8a70' : '#cfa75a'; a.lineWidth = (1 + Math.random() * 2.4) * k; a.beginPath(); let x = Math.random() * w, y = -20; a.moveTo(x, y); while (y < h + 40) { x += (Math.random() - .5) * 150 * k; y += (50 + Math.random() * 90) * k; a.lineTo(x, y); } a.stroke(); }
  a.globalAlpha = 1; b.fillStyle = '#000'; b.fillRect(0, 0, w, h);
  const s = side ? c.back : c.front, pad = 820 * k;
  const y0 = (side ? 330 : s.big ? 690 : 290) * k, hh = (s.src ? 1130 : 1230) * k - y0;
  a.direction = c.dir; const L = layout(a, s.blocks, pad, hh, k, c.lang), top = y0 + Math.max(0, (hh - L.height) / 2);
  const fitLine = (g, text, weight, size, font, y, min = 26) => { let z = size; do { g.font = `${weight} ${z * k}px ${family(font, c.lang)}`; z -= 2; } while (z > min && g.measureText(text).width > pad); g.fillText(text, w / 2, y * k); };
  [[a, '#edd08a', '#c9d2cc'], [b, '#fff', '#9a9a9a']].forEach(([g, gold, soft]) => {
    g.textAlign = 'center'; g.direction = c.dir; g.textBaseline = 'middle'; g.fillStyle = g.strokeStyle = gold; g.lineWidth = 3 * k;
    [[44, 26], [60, 14]].forEach(([m, r]) => { g.beginPath(); rrect(g, m * k, m * k, w - 2 * m * k, h - 2 * m * k, r * k); g.stroke(); });
    [[52, 52], [w / k - 52, 52], [52, h / k - 52], [w / k - 52, h / k - 52]].forEach(([x, y]) => { star8(g, x * k, y * k, 30 * k); g.fillStyle = g === a ? '#0e271e' : '#000'; g.fill(); g.stroke(); star8(g, x * k, y * k, 13 * k); g.fillStyle = gold; g.fill(); });
    g.fillStyle = gold;
    if (side) fitLine(g, s.title, 600, 62, 'title', 200); else fitLine(g, c.cat, 600, 42, 'ui', 150);
    star8(g, w / 2, (side ? 292 : 232) * k, 15 * k); g.fill();
    if (s.big) fitLine(g, s.big, 600, 300, 'title', 490, 90);
    L.forEach(r => {
      g.font = r.font; g.fillStyle = r.soft ? (g === a ? '#f1ebdc' : '#777') : gold;
      if (r.dir) g.direction = r.dir;
      r.L.forEach((l, i) => g.fillText(l, w / 2, top + r.y + (i + .5) * r.lh)); g.direction = c.dir;
    });
    if (s.src) { g.fillStyle = gold; g.fillRect(w / 2 - 60 * k, 1160 * k, 120 * k, 3 * k); g.fillStyle = soft; fitLine(g, s.src, 500, 44, 'ui', 1222); }
    if (foot) { g.fillStyle = soft; g.direction = 'ltr'; fitLine(g, foot, 500, 30, 'ui', 1290); }
  });
  return [A, B];
}
function rrect(g, x, y, w, h, r) { g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); }

const rr = (w, h, r) => { const s = new THREE.Shape(), x = -w / 2, y = -h / 2; s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r); s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s; };
export const flat = (w, h, r) => { const g = new THREE.ShapeGeometry(rr(w, h, r), 12), p = g.attributes.position, u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, p.getX(i) / w + .5, p.getY(i) / h + .5); return g; };
let bodyG, faceG;

/** The steel frame; show(card) changes what is on it, need(side) draws that side when it is first seen. */
export class Plate extends THREE.Group {
  constructor(metal, px) {
    super(); this.card = null; this.px = px; this.f = [null, null];
    bodyG = bodyG || new THREE.ExtrudeGeometry(rr(W + .03, H + .03, .15), { depth: .05, bevelEnabled: true, bevelSize: .035, bevelThickness: .035, bevelSegments: 5, curveSegments: 16 }).translate(0, 0, -.025);
    faceG = faceG || flat(W - .03, H - .03, .12);
    this.in = new THREE.Group(); this.add(this.in); this.in.add(new THREE.Mesh(bodyG, metal));
  }
  show(card) { if (this.card === card) return; this.drop(); this.card = card; }
  need(side) {
    if (this.f[side] || !this.card) return false;
    const [A, B] = drawFace(this.card, side, this.px), mask = tex(B);
    const m = this.f[side] = new THREE.Mesh(faceG, new THREE.MeshPhysicalMaterial({ map: tex(A, true), metalnessMap: mask, metalness: 1, roughness: .3, emissiveMap: mask, emissive: new THREE.Color(0xe2bd6c), emissiveIntensity: side ? .7 : .06, clearcoat: 1, clearcoatRoughness: .04, envMapIntensity: .75 }));
    m.position.z = side ? -.063 : .063; if (side) m.rotation.y = Math.PI; this.in.add(m); return true;
  }
  drop() { this.f.forEach((m, i) => { if (!m) return; this.in.remove(m); m.material.map.dispose(); m.material.metalnessMap.dispose(); m.material.dispose(); this.f[i] = null; }); }
}
