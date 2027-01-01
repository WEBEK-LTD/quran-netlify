// ─── The next-prayer scene: one steel rail, the sun or the moon on it ────────
// The day's half of the rail (sunrise → maghrib) carries the sun, the night's half the moon, lit as
// on this Hijri day. The orb follows the city's clock; take it in your fingers and the day follows
// one to one, then it settles on the nearest prayer (or on now). Nothing is drawn while nothing moves.
import * as THREE from 'three';
import { Stage, Spring, project, clamp, lerp, smooth, brass, steel, glow, moon } from './engine';

const C = h => new THREE.Color(h), R = 2, DAY = 1440;

// the sky through the day: place on the 0…2 day, top, middle, horizon, stars, light colour, light strength
const KEYS = [
  [0, '#0c2c2c', '#38564a', '#d08a4a', .12, '#ffb36a', 1.6], [.14, '#0d3234', '#265750', '#8f8a62', 0, '#ffe0ac', 2.2], [.5, '#0e3a3b', '#22605a', '#5f9483', 0, '#fff2d6', 2.6],
  [.82, '#0e3230', '#2d574b', '#9c8350', 0, '#ffd797', 2.3], [1, '#0d2428', '#4f4340', '#c8693a', .15, '#ff9a5c', 1.5], [1.09, '#081a1c', '#16302f', '#5a3c33', .7, '#a9c4cf', .8],
  [1.2, '#050f0d', '#0a201b', '#15382e', 1, '#b9d3dc', .9], [1.84, '#050f0d', '#0a201b', '#15382e', 1, '#b9d3dc', .9], [1.9, '#071619', '#133033', '#3f5148', .7, '#c6d2cf', .9], [2, '#0c2c2c', '#38564a', '#d08a4a', .12, '#ffb36a', 1.6],
].map(k => [k[0], C(k[1]), C(k[2]), C(k[3]), k[4], C(k[5]), k[6]]);
const sky = { a: C(0), b: C(0), h: C(0), s: 0, l: C(0), i: 1 };
const wrap = s => ((s % 2) + 2) % 2;
function skyAt(s) {
  s = wrap(s); let i = 1; while (KEYS[i][0] < s) i++;
  const A = KEYS[i - 1], B = KEYS[i], t = smooth(A[0], B[0], s);
  sky.a.lerpColors(A[1], B[1], t); sky.b.lerpColors(A[2], B[2], t); sky.h.lerpColors(A[3], B[3], t); sky.s = lerp(A[4], B[4], t); sky.l.lerpColors(A[5], B[5], t); sky.i = lerp(A[6], B[6], t);
  return sky;
}

class Arc extends THREE.Curve {
  constructor(r, dir) { super(); this.r = r; this.dir = dir; }
  getPoint(t, o = new THREE.Vector3()) { return o.set(this.dir * this.r * Math.cos(Math.PI * t), this.r * Math.sin(Math.PI * t), 0); }
}

/**
 * host: the sized box · orb: the round drag handle (role=slider) · labels: one element per prayer
 * o: { rtl, prayers: [{ key, m }], sunrise, maghrib, hijriDay, now: () => minutes of the city's day,
 *      onView({ free, m, ahead }), onReady(), onLost() }
 * ahead: minutes from now to the chosen moment along the same half of the day, or null when the
 * moment was chosen by its button (the caller counts within today then).
 */
export function createPrayerScene(host, orb, labels, o) {
  const dir = o.rtl ? 1 : -1;   // right to left the sun rises on the right; left to right, on the left
  const P = o.prayers, SR = o.sunrise, MG = o.maghrib, NIGHT = DAY - MG + SR, now = o.now;
  // 0…1 the sun's half of the day, 1…2 the moon's
  const toS = m => (m >= SR && m < MG ? (m - SR) / (MG - SR) : 1 + ((m - MG + DAY) % DAY) / NIGHT);
  const toM = s => { s = wrap(s); return s < 1 ? SR + s * (MG - SR) : (MG + (s - 1) * NIGHT) % DAY; };
  const at = s => [dir * R * Math.cos(Math.PI * s), R * Math.sin(Math.PI * s)];

  const st = new Stage(host, { dist: 10, eye: 1.25, look: .93, width: 5.1, minH: 2.95, floor: { base: 0x081510, veins: .16, strength: .95, blur: .0035 }, top: 6, onLost: o.onLost });
  const S = st.scene;
  const rail = new THREE.Mesh(new THREE.TubeGeometry(new Arc(R, dir), 160, .034, 20), steel({ color: 0x8f9a94, roughness: .3 }));
  const done = new THREE.Mesh(new THREE.TubeGeometry(new Arc(R, dir), 160, .042, 20), brass({ roughness: .2 }));
  S.add(rail, done);
  [-R, R].forEach(x => { const m = new THREE.Mesh(new THREE.CylinderGeometry(.1, .13, .07, 48), brass({ roughness: .22 })); m.position.set(x, .035, 0); S.add(m); });
  const studG = new THREE.SphereGeometry(.082, 32, 24), studM = brass({ roughness: .16 });
  const studs = P.map(p => { const m = new THREE.Mesh(studG, studM); m.s = toS(p.m); S.add(m); return m; });
  const key = new THREE.DirectionalLight(0xfff1d8, .7); key.position.set(3, 5, 6); S.add(key);

  const r = .2;
  const sun = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), new THREE.MeshPhysicalMaterial({ color: 0xffc04a, metalness: 1, roughness: .2, emissive: 0xf08a00, emissiveIntensity: .62, clearcoat: 1 }));
  const mn = moon(r * .96, o.hijriDay), g1 = glow(0xff9d2a, r * 8), g2 = glow(0x9fc4cf, r * 7), L = new THREE.PointLight(0xffffff, 1, 0, 1.6);
  sun.add(g1); mn.add(g2); S.add(sun, mn, L);
  function place(s, grow) {
    const [x, y] = at(s), [u, v] = at(s - 1), day = y > 0;
    sun.position.set(x, y, 0); mn.position.set(u, v, 0); sun.visible = y > -r; mn.visible = v > -r; sun.scale.setScalar(grow); mn.scale.setScalar(grow);
    g1.visible = y > -.02; g2.visible = v > -.02; g1.material.opacity = .8 * smooth(-.05, .3, y); g2.material.opacity = .34 * smooth(-.05, .3, v);
    const k = skyAt(s); st.paint(k); L.position.set(day ? x : u, Math.max(.15, day ? y : v), .55); L.color.copy(k.l); L.intensity = k.i * (day ? 5 : 2.2);
    const f = st.floor.material.uniforms; f.gp.value.set(L.position.x, 0, .2); f.gc.value.copy(k.l).multiplyScalar(day ? .9 : .28);
    S.environmentIntensity = lerp(.62, 1.05, smooth(0, .25, Math.max(0, y)));
    return day ? [x, y] : [u, v];
  }

  // it arrives by travelling the way already covered since sunrise (or sunset)
  const s0 = toS(now()), pos = new Spring(Math.floor(s0) + Math.min(.02, s0 % 1), 1.15, 1), grip = new Spring(1, .25, 1);
  pos.to = s0;
  let free = null, drag = null, entering = true, seenView = '';   // free: null → follows the clock
  const v3 = new THREE.Vector3();
  const go = (s, v) => { while (s - pos.x > 1) pos.x += 2; while (pos.x - s > 1) pos.x -= 2; pos.to = s; if (v != null) pos.v = v; st.touch(); };
  const quick = z => { entering = false; pos.r = .38; pos.z = z; };
  const widths = new Map();
  const wide = e => { let w = widths.get(e); if (!w) { w = e.offsetWidth; widths.set(e, w); } return w; };

  function tell() {
    const m = free ? Math.round(toM(pos.x)) % DAY : null;
    let ahead = null;
    if (free && free.near) {
      const b = toS(now()), half = free.base ?? Math.floor(wrap(pos.x)), a = free.base != null ? pos.x : wrap(pos.x);
      ahead = half === Math.floor(b) ? Math.round((a - b) * (half ? NIGHT : MG - SR)) : null;
    }
    const k = `${m}|${ahead}`;
    if (k !== seenView) { seenView = k; o.onView({ free: !!free, m, ahead }); }
  }
  st.update = dt => {
    if (!drag && !free) { const s = toS(now()); if (Math.abs(wrap(s) - wrap(pos.to)) > 1e-5) go(s); }
    const mv = drag ? true : pos.step(dt), gr = grip.step(dt);
    if (entering && !mv) quick(1);
    tell();
    const s = pos.x, xy = place(s, grip.x), half = wrap(s), night = half >= 1, u = half % 1;
    done.geometry.setDrawRange(0, Math.floor(u * 160) * 120); done.visible = u > .008; done.material.color.set(night ? 0xc9d0cc : 0xdcae55);
    studs.forEach((g, i) => {
      const mine = g.s === 1 || g.s === 0 ? true : night === g.s > 1, [x, y0] = at(g.s > 1 ? g.s - 1 : g.s), y = Math.max(y0, .1);
      g.visible = mine; g.position.set(x, y, 0);
      const d = Math.hypot(x - xy[0], y - xy[1]), [a, b] = st.screen(v3.set(x, y, 0)), end = y0 < .1, lab = labels[i];
      if (!lab) return;
      lab.style.opacity = mine ? clamp((d - .18) / .25, 0, 1) : 0;
      const side = end ? 0 : x / R, hw = wide(lab) / 2 + 8;
      lab.style.transform = `translate(${clamp(a - side * (22 + hw * .55), hw, st.w - hw)}px,${b + (end ? 24 : y / R * 24)}px) translate(-50%,-50%)`;
    });
    const [ox, oy] = st.screen(v3.set(xy[0], xy[1], 0)); orb.style.transform = `translate(${ox - 36}px,${oy - 36}px)`;
    return mv || gr ? 1 : 0;
  };

  // ── drag: one to one from the point you took hold of, the speed kept on release ──
  const ang = e => { const [x, y] = st.plane(e.clientX, e.clientY); return Math.atan2(Math.max(y, .06), dir * x) / Math.PI; };
  const down = e => {
    if (e.button > 0) return;
    try { orb.setPointerCapture(e.pointerId); } catch {}
    grip.to = .94; const s = wrap(pos.x); pos.x = s; pos.v = 0; pos.to = s; quick(1);
    drag = { off: s % 1 - ang(e), base: s >= 1 ? 1 : 0, h: [[e.timeStamp, s]], x: e.clientX, y: e.clientY, on: false }; st.touch();
  };
  const move = e => {
    if (!drag) return;
    if (!drag.on && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 4) return;
    drag.on = true; let u = ang(e) + drag.off;
    if (u < 0) u = -.06 * (1 - 1 / (1 - u * 6)); if (u > 1) u = 1 + .06 * (1 - 1 / (1 + (u - 1) * 6));
    pos.x = pos.to = drag.base + u; free = { near: true, base: drag.base }; drag.h.push([e.timeStamp, pos.x]); if (drag.h.length > 6) drag.h.shift();
    st.touch();
  };
  const up = e => {
    if (!drag) return; grip.to = 1; const d = drag; drag = null; st.touch(); if (!d.on) return;
    const a = d.h[0], b = d.h[d.h.length - 1], v = e.timeStamp - b[0] > 80 ? 0 : (b[1] - a[1]) / Math.max(.008, (b[0] - a[0]) / 1000), aim = clamp(pos.x + project(v), d.base, d.base + 1);
    const pts = P.map(p => ({ s: toS(p.m) })).concat({ s: d.base }, { s: d.base + 1 }, { s: toS(now()), now: 1 }).filter(p => p.s >= d.base && p.s <= d.base + 1);
    const t = pts.reduce((m, p) => (Math.abs(p.s - aim) < Math.abs(m.s - aim) ? p : m));
    pos.z = Math.abs(v) > 1.2 ? .8 : 1; free = t.now ? null : { near: true, base: d.base }; pos.to = t.s; pos.v = v;
  };
  orb.addEventListener('pointerdown', down); orb.addEventListener('pointermove', move); orb.addEventListener('pointerup', up); orb.addEventListener('pointercancel', up);

  if (o.onReady) st.onFirst = o.onReady;
  return {
    /** to the time of a prayer (minutes of the day) */
    pick(m) { quick(1); free = {}; go(toS(m)); },
    /** back to the clock */
    home() { quick(1); free = null; go(toS(now())); },
    /** by minutes, from the keyboard */
    nudge(d) { quick(1); free = { near: true }; go(toS((Math.round(toM(pos.to)) + d + DAY) % DAY)); },
    /** the clock moved on */
    tick() { if (!drag && !free && !st.raf) { const s = toS(now()); if (Math.abs(wrap(s) - wrap(pos.x)) > .0006) st.touch(); } else if (free) st.touch(); },
    relabel() { widths.clear(); st.touch(); },
    dispose() { orb.removeEventListener('pointerdown', down); orb.removeEventListener('pointermove', move); orb.removeEventListener('pointerup', up); orb.removeEventListener('pointercancel', up); st.dispose(); },
  };
}
