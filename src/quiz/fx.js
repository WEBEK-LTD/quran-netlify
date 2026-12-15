// ─── Quiz feedback: confetti, sounds, haptics ───────────────────────────────
// All optional and quiet by default: confetti is skipped when motion is reduced
// (the system setting or the site's own «تقليل الحركة»), sounds are off until the
// player turns them on, and haptics use what the device offers.

export function reducedMotion() {
  try {
    if (document.documentElement.dataset.reduce === 'on') return true;
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  } catch { return false; }
}

// ── gold confetti burst on a full-screen canvas (transform-free, one rAF loop) ──
let canvas = null;
let parts = [];
let raf = 0;

function ensureCanvas() {
  if (canvas && document.body.contains(canvas)) return canvas;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:9999';
  document.body.appendChild(canvas);
  return canvas;
}

const GOLDS = ['#d4a537', '#f3d27a', '#b8892a', '#fff1c1', '#e7bd52'];

/** A burst from (x, y) in viewport pixels (defaults to the centre). */
export function confetti({ x, y, count = 70 } = {}) {
  if (reducedMotion() || typeof document === 'undefined') return;
  const c = ensureCanvas();
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = window.innerWidth, h = window.innerHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); }
  const ox = x ?? w / 2, oy = y ?? h / 2.4;
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const v = 4 + Math.random() * 7;
    parts.push({
      x: ox, y: oy, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 4,
      r: 3 + Math.random() * 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4,
      color: GOLDS[i % GOLDS.length], life: 0, max: 60 + Math.random() * 40, star: i % 3 === 0,
    });
  }
  if (!raf) raf = requestAnimationFrame(tick);
}

function star(ctx, r) {
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const rr = i % 2 ? r * 0.45 : r;
    const a = (i * Math.PI) / 4;
    ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
}

function tick() {
  const c = canvas;
  if (!c) { raf = 0; return; }
  const ctx = c.getContext('2d');
  const dpr = c.width / window.innerWidth || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, c.width, c.height);
  parts = parts.filter(p => p.life < p.max);
  for (const p of parts) {
    p.life += 1; p.vy += 0.22; p.vx *= 0.985; p.x += p.vx; p.y += p.vy; p.rot += p.vr;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - p.life / p.max);
    ctx.translate(p.x, p.y); ctx.rotate(p.rot);
    ctx.fillStyle = p.color;
    if (p.star) star(ctx, p.r * 1.4); else ctx.fillRect(-p.r, -p.r / 2, p.r * 2, p.r);
    ctx.restore();
  }
  if (parts.length) raf = requestAnimationFrame(tick);
  else { raf = 0; ctx.clearRect(0, 0, c.width, c.height); c.remove(); canvas = null; }
}

// ── sounds (WebAudio, generated — no files) ──
let actx = null;
function audio() {
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  } catch { return null; }
}
function tone(freq, start, dur, type = 'sine', gain = 0.08) {
  const a = audio(); if (!a) return;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type; o.frequency.value = freq;
  const t = a.currentTime + start;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
const SOUNDS = {
  right: () => { tone(660, 0, 0.12); tone(880, 0.09, 0.18); },
  wrong: () => { tone(220, 0, 0.22, 'triangle', 0.07); },
  tick: () => { tone(1200, 0, 0.04, 'square', 0.02); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.1, 0.22)); },
};
export function sound(name, on) {
  if (!on) return;
  try { (SOUNDS[name] || (() => {}))(); } catch {}
}

// ── haptics ──
export function haptic(kind = 'light') {
  try {
    const H = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.Haptics;
    if (H) {
      if (kind === 'error') return void H.notification?.({ type: 'ERROR' });
      if (kind === 'success') return void H.notification?.({ type: 'SUCCESS' });
      return void H.impact?.({ style: 'LIGHT' });
    }
    if (navigator.vibrate) navigator.vibrate(kind === 'error' ? [30, 40, 30] : kind === 'success' ? 25 : 10);
  } catch {}
}
