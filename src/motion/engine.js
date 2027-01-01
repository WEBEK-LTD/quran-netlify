// ─── The 3D stage shared by the next-prayer card and the wisdom ring ─────────
// Brass and steel lit by a dark studio, a polished stone floor that mirrors the real scene,
// springs in response/damping form. Loaded lazily, only where canRender3D() says yes
// (src/motion/support.js). The stage draws only when something moves, stops off screen and in
// the background, and lowers its own resolution on a slow device.
import * as THREE from 'three';
import { reduced } from './support';

export const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// response (s) + damping ratio, as in SwiftUI; keeps velocity, so it can be interrupted at any moment
export class Spring {
  constructor(x = 0, response = .35, damping = 1) { this.x = x; this.v = 0; this.to = x; this.r = response; this.z = damping; }
  step(dt) {
    if (reduced()) { const moved = this.x !== this.to; this.x = this.to; this.v = 0; return moved; }
    const w = 2 * Math.PI / this.r, n = Math.max(1, Math.ceil(dt / .004)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (-w * w * (this.x - this.to) - 2 * this.z * w * this.v) * h; this.x += this.v * h; }
    if (Math.abs(this.v) < 1e-4 && Math.abs(this.x - this.to) < 1e-4) { const m = this.x !== this.to; this.x = this.to; this.v = 0; return m; }
    return true;
  }
}
// where a flick would come to rest (v per second, d = .998 per millisecond)
export const project = (v, d = .998) => (v / 1000) * d / (1 - d);

const canvas2 = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
export function tex(c, srgb, rx = 1, ry = 1) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
  return t;
}
// fine lathe / brushing marks
let brushedC;
export function brushed(rx = 1, ry = 1) {
  if (!brushedC) {
    const [c, g] = canvas2(512, 512); g.fillStyle = '#b4b4b4'; g.fillRect(0, 0, 512, 512);
    for (let i = 0; i < 2600; i++) { const k = 120 + Math.random() * 135 | 0; g.fillStyle = `rgba(${k},${k},${k},.22)`; g.fillRect(Math.random() * 512 - 80, Math.random() * 512, 60 + Math.random() * 300, 1); }
    brushedC = c;
  }
  return tex(brushedC, false, rx, ry);
}
// the app's own girih lattice, as an engraving
export function girih(rx, ry, lw = 2.4) {
  const [c, g] = canvas2(384, 384); g.fillStyle = '#fff'; g.fillRect(0, 0, 384, 384);
  g.scale(4, 4); g.strokeStyle = '#1a1a1a'; g.lineWidth = lw; g.beginPath();
  const star = (cx, cy, R, step, rot) => { const p = []; for (let k = 0; k < 8; k++) { const a = (k * 45 + rot) * Math.PI / 180; p.push([cx + R * Math.cos(a), cy + R * Math.sin(a)]); } for (let j = 0; j < 8; j++) { const b = p[(j + step) % 8]; g.moveTo(...p[j]); g.lineTo(...b); } };
  [[48, 48], [0, 0], [96, 0], [0, 96], [96, 96]].forEach(([x, y]) => { star(x, y, 34, 3, 22.5); star(x, y, 18, 2, 0); });
  g.stroke();
  return tex(c, false, rx, ry);
}
export const brass = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xe6bd6a, metalness: 1, roughness: .3, roughnessMap: brushed(4, 4), envMapIntensity: 1.7, clearcoat: .25, clearcoatRoughness: .15, ...o });
export const steel = (o = {}) => new THREE.MeshPhysicalMaterial({ color: 0xb9c0c2, metalness: 1, roughness: .34, roughnessMap: brushed(2, 6), envMapIntensity: 1.15, ...o });

// a dark studio with long soft lights: what metal and glass mirror
function studio(renderer) {
  const s = new THREE.Scene(), lamp = (c, k, w, h, x, y, z) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(k), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); s.add(m); };
  s.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p;void main(){p=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}', fragmentShader: 'varying vec3 p;void main(){float h=normalize(p).y;vec3 c=mix(vec3(.035,.033,.03),vec3(.24,.22,.19),smoothstep(-.25,.8,h));c+=vec3(.10,.085,.06)*exp(-abs(h)*5.);gl_FragColor=vec4(c,1.);}' })));
  lamp(0xfff0d2, 9, 9, 2.2, 0, 11, 3); lamp(0xffe2ae, 8, 2, 12, -11, 3, 2); lamp(0xfff0d0, 6, 1.6, 12, 11, 4, 1);
  lamp(0xeaf6ee, 1.5, 9, 1.1, 3, 7, 12); lamp(0xf4f0dc, .55, 4, 14, -9, 6, 11); lamp(0xffe9c0, 4, .6, 7, 7, 3, -9);
  const p = new THREE.PMREMGenerator(renderer), t = p.fromScene(s, .012).texture; p.dispose(); return t;
}

const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float ns(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*ns(p);p=p*2.03+7.1;a*=.5;}return s;}`;

// polished stone: the real scene, seen from below the floor, blurred a little and laid over marble
class Floor extends THREE.Mesh {
  constructor({ base = 0x07120d, vein = 0x6b5a2e, strength = .8, veins = .42, blur = .004, ripple = 0, tiles = 0 }) {
    const rt = new THREE.WebGLRenderTarget(16, 16, { type: THREE.HalfFloatType, samples: 4 });
    super(new THREE.PlaneGeometry(60, 40), new THREE.ShaderMaterial({
      uniforms: { tR: { value: rt.texture }, M: { value: new THREE.Matrix4() }, base: { value: new THREE.Color(base) }, vein: { value: new THREE.Color(vein) }, va: { value: veins }, fade: { value: new THREE.Color(0) }, k: { value: strength }, bl: { value: blur }, rip: { value: ripple }, tl: { value: tiles }, asp: { value: 1 }, gp: { value: new THREE.Vector3(0, .5, 0) }, gc: { value: new THREE.Color(0) } },
      vertexShader: 'uniform mat4 M;varying vec4 q;varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;q=M*p;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `uniform sampler2D tR;uniform vec3 base,vein,fade,gp,gc;uniform float k,bl,rip,tl,asp,va;varying vec4 q;varying vec3 w;${NOISE}
      void main(){vec2 u=q.xy/q.w;vec2 p=w.xz*.5;float f=fbm(p+fbm(p*1.6+3.)*1.5);float v=smoothstep(.03,0.,abs(f-.5))*.7+smoothstep(.012,0.,abs(fbm(p*2.3+8.)-.47))*.35;
      float j=0.;if(tl>0.){vec2 g=abs(fract(w.xz/tl+.5)-.5)*tl;j=smoothstep(.016,.004,min(g.x,g.y));}
      u+=(vec2(ns(w.xz*vec2(5.,2.)),ns(w.xz*vec2(5.,2.)+9.))-.5)*rip;
      vec3 r=vec3(0.);float t=0.;float b=bl*(1.+2.5*h21(gl_FragCoord.xy));for(int i=-3;i<=3;i++)for(int l=-1;l<=1;l++){float g=exp(-float(i*i)*.16-float(l*l)*.5);r+=g*min(texture2D(tR,u+vec2(float(l)*b*.6/asp,float(i)*b)).rgb,vec3(6.));t+=g;}r/=t;
      vec3 V=normalize(cameraPosition-w);float fr=mix(.42,1.,pow(1.-clamp(V.y,0.,1.),2.5));
      vec3 c=mix(base*(.6+f*.9),vein,v*va*smoothstep(11.,3.,length(cameraPosition-w)-4.));c+=gc*.5/(1.+6.*dot(w-gp,w-gp));c=mix(c,base*.2,j);c+=r*fr*k*(1.-j*.7);
      c=mix(c,fade,smoothstep(-3.,-13.,w.z));gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }`,
    }));
    this.rotation.x = -Math.PI / 2; this.rt = rt; this.cam = new THREE.PerspectiveCamera(); this.clip = [new THREE.Plane(new THREE.Vector3(0, 1, 0), .002)];
  }
  reflect(gl, scene, cam) {
    const c = this.cam, d = new THREE.Vector3(); cam.updateMatrixWorld(); cam.getWorldDirection(d);
    c.position.set(cam.position.x, -cam.position.y, cam.position.z); c.up.set(0, -1, 0);
    c.lookAt(c.position.x + d.x, c.position.y - d.y, c.position.z + d.z); c.projectionMatrix.copy(cam.projectionMatrix); c.updateMatrixWorld();
    this.material.uniforms.M.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    this.visible = false; gl.clippingPlanes = this.clip; gl.setRenderTarget(this.rt); gl.clear(); gl.render(scene, c); gl.setRenderTarget(null); gl.clippingPlanes = []; this.visible = true;
  }
}

class Sky extends THREE.Mesh {
  constructor() {
    super(new THREE.PlaneGeometry(90, 50), new THREE.ShaderMaterial({ depthWrite: false,
      uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, h: { value: new THREE.Color() }, s: { value: 1 }, t: { value: 0 }, tw: { value: 0 }, top: { value: 9 } },
      vertexShader: 'varying vec3 w;void main(){vec4 p=modelMatrix*vec4(position,1.);w=p.xyz;gl_Position=projectionMatrix*viewMatrix*p;}',
      fragmentShader: `uniform vec3 a,b,h;uniform float s,t,tw,top;varying vec3 w;${NOISE}
      void main(){float y=clamp(w.y/top,0.,1.);vec3 c=mix(h,b,smoothstep(0.,.38,y));c=mix(c,a,smoothstep(.25,1.,y));
      vec2 g=w.xy*2.1;vec2 i=floor(g);vec2 f=fract(g)-.5;float r=h21(i);vec2 o=vec2(h21(i+3.),h21(i+7.))-.5;float d=length(f-o*.7);float st=step(.80,r)*smoothstep(.055*r,.0,d)*(.5+.5*r);st*=mix(1.,.55+.45*sin(t*(1.+3.*r)+r*60.),tw);
      c+=vec3(1.,.95,.82)*st*s*smoothstep(.12,.45,y)*1.4;gl_FragColor=vec4(c,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
    this.position.set(0, 8, -14); this.renderOrder = -10; this.frustumCulled = false;
  }
}

export class Stage {
  /**
   * host: a sized element (the canvas is made and removed here).
   * update(dt, t) → 0 nothing moved · 1 moving (full rate) · 2 only ambient motion (30 a second).
   */
  constructor(host, { dist = 9, eye = 1.5, look = 1.1, width = 5, minH = 0, floor = {}, top = 9, onLost = () => {} } = {}) {
    const canvas = this.canvas = document.createElement('canvas');
    this.o = { dist, eye, look, width, minH };
    const gl = this.gl = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    host.prepend(canvas);
    gl.toneMapping = THREE.NeutralToneMapping; gl.toneMappingExposure = 1.15;
    this.scene = new THREE.Scene(); this.scene.environment = studio(gl);
    this.cam = new THREE.PerspectiveCamera(30, 1, .1, 80); this.cam.position.set(0, eye, dist); this.cam.lookAt(0, look, 0);
    this.sky = new Sky(); this.sky.material.uniforms.top.value = top; this.floor = new Floor(floor); this.scene.add(this.sky, this.floor);
    this.dirty = true; this.seen = false; this.t = 0; this.update = () => 0; this.onFirst = null;
    this.maxPr = 2; this.slow = 0; this.weak = false; this.dead = false; this.raf = 0;
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(canvas);
    this.io = new IntersectionObserver(e => { this.seen = e[e.length - 1].isIntersecting; this.touch(); }, { rootMargin: '60px' }); this.io.observe(canvas);
    this.wake = () => this.touch(); document.addEventListener('visibilitychange', this.wake);
    canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); if (!this.dead) { this.dispose(); onLost(); } });
    this.loop = this.loop.bind(this);
  }
  /** Something changed: draw again (and keep drawing while update() says it moves). */
  touch() { this.dirty = true; this.kick(); }
  kick() { if (!this.raf && !this.dead && this.seen && !document.hidden) { this.last = this.tick = 0; this.raf = requestAnimationFrame(this.loop); } }
  loop(now) {
    this.raf = 0;
    if (this.dead || !this.seen || document.hidden) return;
    if (!this.w) { this.size(); if (!this.w) return; }
    // a slow device: fewer pixels first, then no ambient motion (30 fps low-power mode is not «slow»)
    if (this.tick) { const d = now - this.tick; this.slow = d > 42 && d < 400 ? this.slow + 1 : Math.max(0, this.slow - .5); if (this.slow > 30) { this.slow = 0; if (this.maxPr > 1) { this.maxPr -= .5; this.size(); } else this.weak = true; } }
    this.tick = now;
    if (this.rate === 2 && !this.dirty && now - this.last < 30) { this.raf = requestAnimationFrame(this.loop); return; }
    const dt = this.last ? Math.min(.05, (now - this.last) / 1000) : 1 / 60; this.last = now; this.t += dt;
    this.rate = this.update(dt, this.t);
    const draw = this.rate || this.dirty; this.dirty = false;
    if (draw) { this.render(); if (this.onFirst) { const f = this.onFirst; this.onFirst = null; f(); } }
    if (draw && !this.dead) this.raf = requestAnimationFrame(this.loop);
  }
  size() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight; if (!w || !h || this.dead) return; this.w = w; this.h = h;
    const pr = Math.min(devicePixelRatio || 1, this.maxPr); this.gl.setPixelRatio(pr); this.gl.setSize(w, h, false);
    const a = w / h, o = this.o, wide = Math.max(o.width, o.minH * a), D = Math.hypot(o.dist, o.eye - o.look);
    this.cam.aspect = a; this.cam.fov = 2 * Math.atan(wide / a / 2 / D) * 180 / Math.PI; this.cam.updateProjectionMatrix(); this.ppu = w / wide;
    const q = Math.min(1, 900 / (w * pr)); this.floor.rt.setSize(Math.max(1, w * pr * q | 0), Math.max(1, h * pr * q | 0)); this.floor.material.uniforms.asp.value = a; this.touch();
  }
  render() { const s = this.sky.material.uniforms.s, k = s.value; s.value = 0; this.floor.reflect(this.gl, this.scene, this.cam); s.value = k; this.gl.render(this.scene, this.cam); }
  paint(p) { const u = this.sky.material.uniforms; u.a.value.copy(p.a); u.b.value.copy(p.b); u.h.value.copy(p.h); u.s.value = p.s; this.floor.material.uniforms.fade.value.copy(p.h).multiplyScalar(.85); }
  screen(v) { const p = v.clone().project(this.cam); return [(p.x + 1) / 2 * this.w, (1 - p.y) / 2 * this.h]; }
  // pointer → the upright plane z = 0
  plane(x, y) { const r = this.canvas.getBoundingClientRect(), n = new THREE.Vector3((x - r.left) / r.width * 2 - 1, 1 - (y - r.top) / r.height * 2, .5).unproject(this.cam), o = this.cam.position, k = -o.z / (n.z - o.z); return [o.x + (n.x - o.x) * k, o.y + (n.y - o.y) * k]; }
  dispose() {
    if (this.dead) return; this.dead = true;
    cancelAnimationFrame(this.raf); this.ro.disconnect(); this.io.disconnect(); document.removeEventListener('visibilitychange', this.wake);
    this.scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { for (const k in m) if (m[k]?.isTexture) m[k].dispose(); m.dispose(); }); });
    this.scene.environment?.dispose(); this.floor.rt.dispose(); this.gl.dispose(); this.gl.forceContextLoss(); this.canvas.remove();
  }
}

let glowC;
export function glow(color, size) {
  if (!glowC) { const [c, g] = canvas2(256, 256), r = g.createRadialGradient(128, 128, 0, 128, 128, 128); [[0, 1], [.16, .62], [.35, .22], [.65, .05], [1, 0]].forEach(([a, k]) => r.addColorStop(a, `rgba(255,255,255,${k})`)); g.fillStyle = r; g.fillRect(0, 0, 256, 256); glowC = c; }
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex(glowC, true), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true })); s.scale.setScalar(size); return s;
}

// the moon, lit as it really is on this Hijri day
export function moon(r, day) {
  const a = 2 * Math.PI * day / 29.53;
  return new THREE.Mesh(new THREE.SphereGeometry(r, 64, 48), new THREE.ShaderMaterial({ clipping: true, uniforms: { L: { value: new THREE.Vector3(Math.sin(a), .12, -Math.cos(a)).normalize() } },
    vertexShader: `#include <clipping_planes_pars_vertex>
      varying vec3 n,o;void main(){n=normalize(normalMatrix*normal);o=normalize(position);vec4 mvPosition=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mvPosition;
      #include <clipping_planes_vertex>
      }`,
    fragmentShader: `#include <clipping_planes_pars_fragment>
      uniform vec3 L;varying vec3 n,o;${NOISE}
      void main(){
      #include <clipping_planes_fragment>
      float m=fbm(o.xy*2.2+o.z*1.7+4.);float c=fbm(o.xy*9.+o.z*6.);float b=mix(.55,1.05,smoothstep(.34,.6,m))*(.82+.3*c);
      vec3 N=normalize(n+.22*(vec3(fbm(o.xy*9.+.1),fbm(o.yx*9.+5.),.5)-.5));float l=smoothstep(-.06,.34,dot(N,L));
      vec3 k=vec3(1.,.95,.84)*b*(l*1.9)+vec3(.055,.085,.085)*b;gl_FragColor=vec4(k,1.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` }));
}
export const canvas = canvas2;
