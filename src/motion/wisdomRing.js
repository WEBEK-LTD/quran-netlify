// ─── The wisdom ring: steel frames behind glass, turning under lanterns ──────
// Seven frames carry a list of any length: a frame changes its card while it is at the back.
// Turn it with a finger (it keeps the throw), touch the front frame to bring it near and read its back.
import * as THREE from 'three';
import { Stage, Spring, lerp, clamp, smooth, brass, steel, glow, girih } from './engine';
import { reduced } from './support';
import { Plate, flat, W, H } from './plate';

const TAU = Math.PI * 2, C = h => new THREE.Color(h), SLOTS = 7, R = 2.05, K = .74;
const mod = (a, n) => ((a % n) + n) % n;
const night = { a: C('#050f0d'), b: C('#0b231c'), h: C('#1b4134'), s: .9 };

function lamp(br, lit) {
  const g = new THREE.Group(), b = new THREE.Group(), glass = new THREE.MeshPhysicalMaterial({ color: 0xffd9a0, metalness: 0, roughness: .04, transparent: true, opacity: .24, clearcoat: 1, envMapIntensity: 2.2, side: THREE.DoubleSide, depthWrite: false });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, 1.6, 8), br); rod.position.y = -.8; b.position.y = -1.6; g.add(rod, b);
  const c = (a, d, h, y) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(a, d, h, 8), br); m.position.y = y; b.add(m); };
  c(.02, .15, .15, -.07); c(.165, .165, .025, -.155); c(.12, .05, .07, -.55); c(.13, .13, .02, -.51);
  const gl = new THREE.Mesh(new THREE.CylinderGeometry(.155, .12, .34, 8, 1, true), glass); gl.position.y = -.335; b.add(gl);
  for (let i = 0; i < 8; i++) { const a = (i + .5) / 8 * TAU, m = new THREE.Mesh(new THREE.CylinderGeometry(.008, .008, .345, 6), br); m.position.set(Math.sin(a + TAU / 16) * .138, -.335, Math.cos(a + TAU / 16) * .138); b.add(m); }
  const f = new THREE.Mesh(new THREE.SphereGeometry(.035, 16, 12), new THREE.MeshBasicMaterial({ color: C(0xffc36a).multiplyScalar(3) })); f.scale.y = 1.6; f.position.y = -.35;
  g.f = glow(0xffa53c, 1); g.f.position.y = -.35; b.add(f, g.f);
  if (lit) { g.l = new THREE.PointLight(0xffa84a, 2.4, 5, 1.8); g.l.position.y = -.35; b.add(g.l); }
  return g;
}
function dust(n, w, h) {
  const g = new THREE.BufferGeometry(), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) a.set([(Math.random() - .5) * w, Math.random() * h, (Math.random() - .3) * 3], i * 3);
  g.setAttribute('position', new THREE.BufferAttribute(a, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ size: .05, map: glow(0xffdd9a, 1).material.map, color: 0xffdd9a, transparent: true, opacity: .55, blending: THREE.AdditiveBlending, depthWrite: false }));
  p.run = dt => { for (let i = 1; i < a.length; i += 3) { a[i] += dt * (.05 + (i % 7) * .012); if (a[i] > h) a[i] = 0; } g.attributes.position.needsUpdate = true; };
  return p;
}

/**
 * host: the sized box (it takes the touches) · o: { rtl, onCard(index, open), onReady, onLost }
 * → { setCards(cards, at), turn(±1), flip(), dispose() }
 */
export function createWisdomRing(host, o) {
  const dir = o.rtl ? -1 : 1;  // the next card waits on the left in right-to-left languages
  const st = new Stage(host, { dist: 10, eye: 2.3, look: 1.62, width: 3.25, minH: 4.3, floor: { base: 0x0c1a14, strength: 1, blur: .005, ripple: .012, tiles: 1.1 }, top: 10, onLost: o.onLost });
  const S = st.scene; st.paint(night);
  const key = new THREE.DirectionalLight(0xffe2b0, 1.5); key.position.set(2, 6, 6);
  const spot = new THREE.PointLight(0xffb964, 14, 9, 1.6); spot.position.set(0, 4.1, 3.4); S.add(key, spot);
  const sl = steel({ color: 0xa9b1af, roughness: .26 }), br = brass({ bumpMap: girih(6, 1), bumpScale: 2 }), pin = brass({ roughness: .2 });
  const glass = new THREE.MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: .02, transparent: true, opacity: .1, clearcoat: 1, envMapIntensity: 2.6, depthWrite: false });
  const glassG = flat(W - .02, H - .02, .12), pinG = new THREE.CylinderGeometry(.042, .042, .1, 24), ring = new THREE.Group(); S.add(ring);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(2.55, 2.62, .12, 96), [br, steel({ bumpMap: girih(3, 3), bumpScale: .7, color: 0x8b9893 }), sl]); disc.position.y = .06;
  const rim = new THREE.Mesh(new THREE.TorusGeometry(2.56, .035, 16, 128), brass({ roughness: .18 })); rim.rotation.x = Math.PI / 2; rim.position.y = .12; ring.add(disc, rim);
  const px = Math.min(760, Math.round(360 * Math.min(2, devicePixelRatio || 1)));
  const plates = Array.from({ length: SLOTS }, () => {
    const p = new Plate(sl, px), g = new THREE.Mesh(glassG, glass); g.position.z = .12; p.in.add(g);
    [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, y]) => { const s = new THREE.Mesh(pinG, pin); s.rotation.x = Math.PI / 2; s.position.set(x * (W / 2 - .09), y * (H / 2 - .09), .1); p.in.add(s); });
    p.pop = new Spring(0, .7, .58); p.trn = new Spring(0, .8, .6); p.visible = false; ring.add(p); return p;
  });
  const lb = brass(), lamps = [-1.25, 0, 1.25].map((x, i) => { const l = lamp(lb, i === 1); l.position.set(x, i === 1 ? 5 : 5.15, .1); l.scale.setScalar(.95); S.add(l); return l; });
  const D = dust(90, 5, 4.4); S.add(D);

  let list = [], n = 1, step = TAU, hold = null, open = false, born = null, idle = 0, aim = null, told = '', ready = false;
  const turnS = new Spring(0, .62, .9);  // x: the angle, v: its speed
  const f = () => -dir * turnS.x / step, near = () => Math.round(f()), angleOf = k => -dir * k * step;
  const tell = () => { if (!list.length) return; const i = mod(near(), list.length), k = `${i}|${open}`; if (k !== told) { told = k; o.onCard(i, open); } };

  st.update = (dt, t) => {
    const still = reduced() || st.weak;
    if (born == null) born = t;
    const age = still ? 9 : t - born;
    let moving = !!hold;
    if (!hold) {
      idle += dt;
      if (aim == null) {
        // the throw runs out by itself, then the nearest frame comes to the front
        turnS.v *= Math.pow(.12, dt);
        if (Math.abs(turnS.v) < .9) aim = Math.round(f() - dir * turnS.v * .47 / step);
        else { turnS.x += turnS.v * dt; moving = true; }
      }
      if (aim != null) { turnS.to = angleOf(aim); if (turnS.step(dt)) moving = true; }
      if (!still && !open && idle > 9 && list.length > 1) { idle = 0; aim = near() + 1; }
    } else idle = 0;
    tell();
    let drawn = false;
    const F = f(), order = plates.map((p, j) => [p, j]).sort((a, b) => Math.abs(mod(F - a[1] + n / 2, n) - n / 2) - Math.abs(mod(F - b[1] + n / 2, n) - n / 2));
    order.forEach(([p, j]) => {
      p.visible = j < n && !!list.length; if (!p.visible) return;
      const k = j + n * Math.round((F - j) / n), front = k === near();
      if (!front || !open) p.trn.to = p.pop.to = 0; else p.trn.to = p.pop.to = 1;
      p.show(list[mod(k, list.length)]);
      if (p.card && !drawn) drawn = p.need(0);
      if (p.pop.step(dt) | p.trn.step(dt)) moving = true;
      if (p.trn.x > .02 && p.need(1)) drawn = true;
      const a = turnS.x + dir * k * step, c = Math.cos(a), e = clamp((age - .1 - (((j % n) + n) % n) * .09) / 1, 0, 1), up = 1 - Math.pow(1 - e, 3) * Math.cos(e * 9), s = lerp(K * lerp(.86, 1, (c + 1) / 2), .93, p.pop.x), y = (H / 2 + .05) * s + .14 + (still ? 0 : Math.sin(t * 1.1 + j) * .014);
      if (e < 1) moving = true;
      p.position.set(Math.sin(a) * R, y * up, c * R + p.pop.x * .75); p.rotation.y = a + (still ? 0 : Math.sin(t * .6 + j) * .05 * (1 - p.pop.x)); p.scale.setScalar(Math.max(.001, s * up)); p.in.rotation.y = p.trn.x * Math.PI;
      if (p.f[0]) p.f[0].material.emissiveIntensity = lerp(.06, .85, smooth(.2, 1, c));
    });
    disc.rotation.y = turnS.x;
    lamps.forEach((l, i) => { l.rotation.z = still ? 0 : Math.sin(t * 1.2 + i * 1.9) * .06; l.rotation.x = still ? 0 : Math.sin(t * .8 + i) * .04; });
    const u = st.sky.material.uniforms; u.t.value = t; u.tw.value = still ? 0 : 1; spot.intensity = still ? 14 : 13 + Math.sin(t * 8) * .7 + Math.sin(t * 13.7) * .6;
    st.cam.position.x = still ? 0 : Math.sin(t * .3) * .22; st.cam.lookAt(0, 1.62, 0);
    if (!still) D.run(dt);
    if (!ready && plates[mod(near(), n)].f[0]) { ready = true; st.onFirst = o.onReady; }
    return moving || drawn ? 1 : still ? 0 : 2;
  };

  // ── touch ──
  const down = e => { if (e.button > 0 || e.target.closest('button')) return; hold = { x: e.clientX, a: turnS.x, l: e.clientX, t: e.timeStamp, m: 0, v: 0 }; try { host.setPointerCapture(e.pointerId); } catch {} turnS.v = 0; aim = null; st.touch(); };
  const move = e => {
    if (!hold) return;
    const k = 1 / (1.55 * st.ppu), dx = e.clientX - hold.l, dt = Math.max(1, e.timeStamp - hold.t) / 1000; hold.m = Math.max(hold.m, Math.abs(e.clientX - hold.x));
    if (hold.m < 8) return; open = false; turnS.x = hold.a + (e.clientX - hold.x) * k; hold.v = lerp(hold.v, dx * k / dt, .4); hold.l = e.clientX; hold.t = e.timeStamp; st.touch();
  };
  const up = e => {
    if (!hold) return; const h = hold; hold = null; idle = 0; st.touch();
    if (h.m >= 8) { turnS.v = e.timeStamp - h.t > 80 ? 0 : clamp(h.v, -9, 9); return; }
    aim = near(); if (e.type !== 'pointerup') return;
    const r = host.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - .5;
    if (open) open = false; else if (Math.abs(x) < .27) open = true; else aim += x * dir > 0 ? 1 : -1;
  };
  host.addEventListener('pointerdown', down); host.addEventListener('pointermove', move); host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);

  return {
    setCards(cards, i = 0) {
      list = cards; n = clamp(cards.length, 1, SLOTS); step = TAU / n; open = false; aim = i; hold = null; idle = 0; turnS.v = 0; turnS.x = turnS.to = angleOf(i); born = null; told = '';
      plates.forEach(p => { p.show(null); p.pop.x = p.pop.to = p.trn.x = p.trn.to = 0; }); st.touch();
    },
    turn(d) { open = false; idle = 0; aim = (aim ?? near()) + d; st.touch(); },
    flip() { open = !open; idle = 0; if (aim == null) aim = near(); st.touch(); },
    dispose() { host.removeEventListener('pointerdown', down); host.removeEventListener('pointermove', move); host.removeEventListener('pointerup', up); host.removeEventListener('pointercancel', up); plates.forEach(p => p.drop()); st.dispose(); },
  };
}
