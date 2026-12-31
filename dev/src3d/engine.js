// The 3D home. Kept out of the main file and only fetched when someone opens the 3D page.
// Draws either a customer's own model (.glb) or rooms built from a floor plan, and tells
// the page where each device sits on screen. It only draws when something changes.
import * as T from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { kind } from '../src/plan.js';

const SIZE = 46, GAP = 13, LIGHTS = 10; // widest side of a model, space between floors, lamps the scene can hold
const ease = (t) => (t < .5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const col = (c) => new T.Color(c);

function canvasTex(w, h, draw) { const c = document.createElement('canvas'); c.width = w; c.height = h; draw(c.getContext('2d'), w, h); const t = new T.CanvasTexture(c); t.colorSpace = T.SRGBColorSpace; t.wrapS = t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; }
const rnd = (s) => { let a = s * 7919 + 17; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; };
const FLOORS = {
  wood: () => canvasTex(256, 256, (g) => { const r = rnd(3); for (let y = 0; y < 8; y++) { let x = -r() * 120; while (x < 256) { const w = 90 + r() * 90, l = 58 + r() * 9; g.fillStyle = `hsl(${29 + r() * 4},36%,${l}%)`; g.fillRect(x, y * 32, w, 32); g.fillStyle = 'rgba(70,40,18,.28)'; g.fillRect(x, y * 32, w, 1.2); g.fillRect(x, y * 32, 1.2, 32); x += w; } } }),
  tile: () => canvasTex(128, 128, (g) => { g.fillStyle = '#d8dad6'; g.fillRect(0, 0, 128, 128); g.strokeStyle = '#bcc0bc'; g.lineWidth = 2.4; for (let i = 0; i <= 128; i += 64) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 128); g.moveTo(0, i); g.lineTo(128, i); g.stroke(); } }),
  carpet: () => canvasTex(64, 64, (g) => { const r = rnd(9); g.fillStyle = '#c9c1b4'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 900; i++) { g.fillStyle = `rgba(${r() < .5 ? '255,255,255' : '90,80,66'},.09)`; g.fillRect(r() * 64, r() * 64, 2, 2); } }),
  slab: () => canvasTex(64, 64, (g) => { const r = rnd(5); g.fillStyle = '#a7abab'; g.fillRect(0, 0, 64, 64); for (let i = 0; i < 260; i++) { g.fillStyle = `rgba(${r() < .5 ? '255,255,255' : '60,66,68'},.07)`; g.fillRect(r() * 64, r() * 64, 5, 5); } }),
  grass: () => canvasTex(128, 128, (g) => { const r = rnd(7); g.fillStyle = '#6f8a58'; g.fillRect(0, 0, 128, 128); for (let i = 0; i < 1500; i++) { g.fillStyle = `hsla(${88 + r() * 24},30%,${32 + r() * 24}%,.45)`; g.fillRect(r() * 128, r() * 128, 1.5, 3.5); } }),
};
const FLOOR_OF = { kitchen: 'tile', bath: 'tile', laundry: 'tile', garage: 'slab', yard: 'grass', bed: 'carpet', nursery: 'carpet', theater: 'carpet' };

// ------------------------------------------------------------------ Furniture, so rooms read at a glance
function furniture(k, w, d) {
  const out = [], s = Math.min(1, w / 13, d / 12), W = w / 2 - .5, D = d / 2 - .5;
  const box = (x, y, z, bw, h, bd, c, r = .16) => { const g = new RoundedBoxGeometry(bw * s, h * s, bd * s, 2, Math.min(r, bw / 2.2, h / 2.2, bd / 2.2) * s); g.translate(x, (y + h / 2) * s, z); paint(g, c); out.push(g); };
  const cyl = (x, y, z, r, h, c, r2 = r) => { const g = new T.CylinderGeometry(r2 * s, r * s, h * s, 20).toNonIndexed(); g.translate(x, (y + h / 2) * s, z); paint(g, c); out.push(g); };
  const ball = (x, y, z, r, c) => { const g = new T.IcosahedronGeometry(r * s, 2); g.translate(x, y * s, z); paint(g, c); out.push(g); };
  const top = -D, u = (v) => v * s;
  switch (k) {
    case 'living': box(0, .02, 0, 9, .08, 6.5, '#d9cdb8', .04); box(0, 0, top + u(1.6), 7.4, 1.3, 2.9, '#6d7f86'); box(0, 1.1, top + u(.5), 7.4, 1.5, .8, '#61737a'); box(-u(3.4), 1, top + u(1.6), .8, .9, 2.9, '#61737a'); box(u(3.4), 1, top + u(1.6), .8, .9, 2.9, '#61737a'); box(0, 0, 0, 3.6, 1.1, 1.9, '#8d6844'); box(0, 0, D - u(.8), 6, 1.3, 1.3, '#4c4a47'); box(0, 1.5, D - u(.7), 5, 2.7, .22, '#15191c', .05); if (w > 15) box(-W + u(1.8), 0, u(.6), 2.6, 2, 2.6, '#b98d5b'); break;
    case 'kitchen': box(0, 0, top + u(1), (w - 1.4) / s, 2.9, 2, '#e9e6df', .06); box(0, 2.9, top + u(1), (w - 1.2) / s, .2, 2.2, '#5a5e60', .05); box(-W + u(1.6), 0, top + u(1.2), 2.8, 5.6, 2.5, '#c4c9cb', .08); box(u(1.6), 3.12, top + u(1), 2.4, .06, 1.5, '#1b1e20', .02); if (d > 9.5) { box(0, 0, u(1.8), 6, 2.9, 2.6, '#3f5a63', .08); box(0, 2.9, u(1.8), 6.4, .22, 3, '#efece5', .06); for (const x of [-2, 0, 2]) { cyl(u(x), 0, u(4), .5, 2, '#8d6844', .55); } } break;
    case 'dining': box(0, .02, 0, 8.6, .07, 6.4, '#8fa0a0', .04); box(0, 2.3, 0, 6.4, .25, 3.2, '#8a5f3c', .08); for (const [x, z] of [[-2.6, -1.1], [2.6, -1.1], [-2.6, 1.1], [2.6, 1.1]]) box(u(x), 0, u(z), .3, 2.3, .3, '#70492b', .05); for (const x of [-1.9, 0, 1.9]) for (const z of [-1, 1]) { box(u(x), 0, u(z * 2.4), 1.3, 1.5, 1.3, '#d8c9ae'); box(u(x), 1.5, u(z * 2.95), 1.3, 1.7, .25, '#d8c9ae', .1); } break;
    case 'bed': case 'nursery': { const b = k === 'bed' ? 5.2 : 3; box(0, .02, u(.5), 9, .07, 8, '#ddd3c4', .04); box(0, 0, top + u(3.6), b, 1, 6.6, '#7b5a3e', .08); box(0, .9, top + u(3.7), b - .2, .85, 6.4, '#f3efe8', .3); box(0, 1.2, top + u(4.8), b, .75, 4.3, k === 'bed' ? '#7c93a6' : '#e6b9a6', .3); box(0, 0, top + u(.2), b + .4, 3.5, .4, '#6b4c33', .1); for (const x of k === 'bed' ? [-1.25, 1.25] : [0]) box(u(x), 1.7, top + u(1.3), 1.9, .5, 1.2, '#ffffff', .22); if (w > 11) for (const x of [-1, 1]) box(u(x * (b / 2 + 1.2)), 0, top + u(.9), 1.5, 1.9, 1.4, '#8d6844', .08); break; }
    case 'office': box(0, 2.3, top + u(1.4), 5.4, .22, 2.4, '#8a5f3c', .06); for (const x of [-2.4, 2.4]) box(u(x), 0, top + u(1.4), .25, 2.3, 2.1, '#3b3f42', .05); box(0, 2.6, top + u(.8), 2.6, 1.5, .16, '#15191c', .05); cyl(0, 0, top + u(3.6), .9, .3, '#3b3f42'); box(0, 1.2, top + u(3.6), 1.7, .5, 1.7, '#40575f'); box(0, 1.7, top + u(4.4), 1.7, 1.9, .3, '#40575f', .12); box(W - u(.6), 0, u(1), 1.1, 5.4, 4, '#a5845d', .05); break;
    case 'garage': { const n = w > 19 ? 2 : 1; for (let i = 0; i < n; i++) { const x = n === 2 ? (i ? 1 : -1) * w * .235 : 0, c = i ? '#39525f' : '#b9402d', L = Math.min(15, d - 3) / s; box(x, .8, 0, 6 , 1.7, L, c, .5); box(x, 2.3, u(.6), 5.2, 1.6, L * .52, '#1d2429', .5); for (const a of [-1, 1]) for (const b of [-1, 1]) { const g = new T.CylinderGeometry(1.1 * s, 1.1 * s, .7 * s, 18).toNonIndexed(); g.rotateZ(Math.PI / 2); g.translate(x + u(a * 2.75), u(1.1), u(b * L * .31)); paint(g, '#16191b'); out.push(g); } } break; }
    case 'theater': box(0, 1.4, top + u(.3), Math.min(10, (w - 2) / s), 4, .2, '#e9eef0', .04); for (const z of [.5, 4.4]) if (u(z) < D - 1) for (const x of [-2.9, 0, 2.9]) if (Math.abs(u(x)) < W - .8) { box(u(x), 0, u(z), 2.5, 1.4, 2.5, '#5d3338'); box(u(x), 1.3, u(z + 1.1), 2.5, 1.9, .6, '#6d3d42', .2); } break;
    case 'bath': box(-W + u(1.5), 0, 0, 2.7, 1.8, Math.min(5.4, (d - 1) / s), '#f7f7f5', .4); box(u(1), 0, top + u(.9), 3.4, 2.7, 1.7, '#7d8f93', .06); box(u(1), 2.7, top + u(.9), 3.6, .2, 1.9, '#f7f7f5', .06); cyl(W - u(1.2), 0, u(1.4), .75, 1.5, '#f7f7f5', .85); break;
    case 'laundry': for (const x of [-1.5, 1.5]) { box(u(x), 0, top + u(1.4), 2.6, 3.2, 2.5, '#eceeee', .12); } break;
    case 'entry': box(0, .02, 0, 4.4, .07, 2.8, '#94604a', .04); box(-W + u(.8), 0, 0, 1.2, 2.7, 3.6, '#8d6844', .06); cyl(W - u(1), 0, top + u(1), .6, 1.3, '#d9d4c9', .75); ball(W - u(1), 2.4, top + u(1), 1.25, '#56774f'); break;
    case 'gym': box(-u(2.4), 0, 0, 2.6, .7, 5.6, '#2a2f33'); box(-u(2.4), .7, -u(2.5), 2.6, 3.2, .4, '#3b4247', .1); box(u(2.6), .8, 0, 1.4, .5, 4.4, '#7d3a34'); break;
    case 'yard': { const r = rnd(Math.round(w * 13 + d)); for (let i = 0; i < Math.min(9, w * d / 46); i++) { const x = (r() - .5) * (w - 3), z = (r() - .5) * (d - 3), h = 1.6 + r() * 1.6; if (r() < .6) { cyl(x, 0, z, .22, h, '#6a4c33'); ball(x, h + 1.2, z, 1.5 + r() * .7, ['#5b7f4f', '#4c7046', '#6c8f58'][i % 3]); } else ball(x, .7, z, 1, '#58794d'); } break; }
    default: box(0, .02, 0, Math.min(7, w * .55) / s, .07, Math.min(5, d * .5) / s, '#cfc3ae', .04); if (w > 7 && d > 7) box(-W + u(1), 0, 0, 1.5, 2.8, 4, '#8d6844', .06);
  }
  return out;
}
function paint(g, c) { const k = col(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) k.toArray(a, i * 3); g.setAttribute('color', new T.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; }

// Models come with heavy materials. A simple one looks the same at this size and runs far better on a wall tablet.
const plains = new WeakMap(); function plain(m) { if (!m.isMeshStandardMaterial) return m; let k = plains.get(m); if (!k) { k = new T.MeshLambertMaterial({ name: m.name, color: m.color, map: m.map, transparent: m.transparent, opacity: m.opacity, alphaTest: m.alphaTest, side: m.side, vertexColors: m.vertexColors, emissive: m.emissive, emissiveMap: m.emissiveMap, emissiveIntensity: m.emissiveIntensity }); plains.set(m, k); } return k; }

export class Home3D {
  constructor(canvas, { draco = '', still = false, ratio = 2, lamps = LIGHTS } = {}) {
    this.cv = canvas; this.draco = draco; this.still = still; this.anchors = new Map(); this.lit = new Map(); this.floor = null; this.day = 1;
    const r = this.r = new T.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); r.setPixelRatio(Math.min(devicePixelRatio || 1, ratio)); r.toneMapping = T.NeutralToneMapping; r.toneMappingExposure = 1; r.localClippingEnabled = false; r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap; r.shadowMap.autoUpdate = false;
    const s = this.s = new T.Scene(); this.cam = new T.PerspectiveCamera(34, 1, 1, 1500); this.hemi = new T.HemisphereLight('#dfeaf5', '#5a5348', 1.5); this.sun = new T.DirectionalLight('#fff1dc', 2.4); this.sun.position.set(28, 52, 24); this.sun.castShadow = true; this.sun.shadow.mapSize.set(2048, 2048); this.sun.shadow.radius = 5; this.sun.shadow.bias = -.0006; this.sun.shadow.normalBias = .06; s.add(this.hemi, this.sun, this.sun.target);
    this.lamps = Array.from({ length: lamps }, () => { const l = new T.PointLight('#ffd9a0', 0, 26, 1.7); s.add(l); return l; });
    this.root = new T.Group(); s.add(this.root); this.tex = {};
    const c = this.ctl = new OrbitControls(this.cam, canvas); c.enableDamping = !still; c.dampingFactor = .09; c.minDistance = 9; c.maxDistance = 420; c.maxPolarAngle = 1.46; c.zoomSpeed = .8; c.rotateSpeed = .7; c.autoRotateSpeed = .45; c.addEventListener('start', () => { this.fly = null; this.touched = true; c.autoRotate = false; this.onTouch?.(); }); c.addEventListener('change', () => this.kick());
    canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); canvas.addEventListener('webglcontextrestored', () => { this.lost = false; r.shadowMap.needsUpdate = true; this.kick(); });
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(canvas.parentElement); this.size();
  }
  size() { const p = this.cv.parentElement, w = p.clientWidth, h = p.clientHeight; if (!w || !h) return; const first = !this.w; this.w = w; this.h = h; this.r.setSize(w, h, false); this.offset(); if (first && this.box) this.home(true); this.kick(); }
  // Room taken by the bar and any open panel, so the home sits in the middle of what is left.
  inset(l = 0, t = 0, r = 0, b = 0) { const k = [l, t, r, b].join(); if (k === this._in) return; this._in = k; this.in = [l, t, r, b]; this.offset(); if (!this.touched && this.box) this.home(true); this.kick(); }
  offset() { const [l, t, r, b] = this.in || [0, 0, 0, 0]; if (!this.w) return; this.cam.aspect = this.w / this.h; this.cam.setViewOffset(this.w, this.h, (r - l) / 2, (b - t) / 2, this.w, this.h); this.cam.updateProjectionMatrix(); }

  // ---- What to draw ------------------------------------------------------------
  clear() { this.root.traverse((o) => { o.geometry?.dispose(); for (const m of [].concat(o.material || [])) { for (const k in m) if (m[k]?.isTexture && !Object.values(this.tex).includes(m[k])) m[k].dispose(); m.dispose(); } }); this.root.clear(); this.folk = null; this._fk = null; this.floors = []; this.rooms = new Map(); this.model = null; }
  floorTex(k) { return (this.tex[k] ??= FLOORS[k]()); }

  setPlan(floors, { look = 'glass', furnish = true, tall = false } = {}) {
    this.clear(); this.mode = 'plan'; let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const f of floors) for (const q of f.rooms) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x + q.w); z0 = Math.min(z0, q.y); z1 = Math.max(z1, q.y + q.d); }
    if (x0 > x1) { this.box = null; this.kick(); return; } const ox = -(x0 + x1) / 2, oz = -(z0 + z1) / 2, wh = tall ? 8.5 : 4.2; this.org = [ox, oz];
    this.all = floors.flatMap((f, n) => f.rooms.map((q) => ({ n, x: q.x + ox, z: q.y + oz, w: q.w, d: q.d })));
    floors.forEach((f, n) => {
      const g = new T.Group(); g.userData.n = n; this.floors.push(g); this.root.add(g); const pieces = [];
      const wall = look === 'glass' ? new T.MeshLambertMaterial({ color: '#e8f3fb', transparent: true, opacity: .30, depthWrite: false, side: T.DoubleSide }) : new T.MeshLambertMaterial({ color: '#f1ece3' }), cap = new T.MeshBasicMaterial({ color: look === 'glass' ? '#ffffff' : '#fbf8f2', transparent: look === 'glass', opacity: .85 });
      for (const q of f.rooms) {
        const k = kind(q.n), yard = k === 'yard', t = FLOOR_OF[k] || 'wood', tx = this.floorTex(t).clone(); tx.needsUpdate = true; const u = { wood: 8, tile: 4, carpet: 6, slab: 8, grass: 9 }[t]; tx.repeat.set(q.w / u, q.d / u);
        const m = new T.Mesh(new T.BoxGeometry(q.w - .02, yard ? .3 : .6, q.d - .02), new T.MeshLambertMaterial({ map: tx })); const cx = q.x + q.w / 2 + ox, cz = q.y + q.d / 2 + oz; m.position.set(cx, yard ? -.45 : -.3, cz); m.receiveShadow = true; m.userData.room = q.a || q.n; g.add(m);
        const gl = new T.Mesh(new T.PlaneGeometry(q.w - .3, q.d - .3), new T.MeshBasicMaterial({ map: this.glowTex(), transparent: true, opacity: 0, blending: T.AdditiveBlending, depthWrite: false })); gl.rotation.x = -Math.PI / 2; gl.position.set(cx, yard ? -.27 : .13, cz); gl.renderOrder = 2; g.add(gl);
        const e = this.rooms.get(q.a || q.n), big = q.w * q.d; if (!e) this.rooms.set(q.a || q.n, { n, c: [cx, 0, cz], w: q.w, d: q.d, big, glow: [gl], parts: 1 }); else { e.glow.push(gl); e.parts++; if (big > e.big) Object.assign(e, { c: [cx, 0, cz], w: q.w, d: q.d, big }); }
        if (furnish && !(e && !yard)) for (const p of furniture(k, q.w, q.d)) { p.translate(cx, yard ? -.3 : 0, cz); pieces.push(p.index ? p.toNonIndexed() : p); }
      }
      for (const [ax, at, a, b] of walls(f.rooms.filter((q) => kind(q.n) !== 'yard'))) { const L = b - a; if (L < .1) continue; const w = ax ? L : .36, d = ax ? .36 : L, x = (ax ? (a + b) / 2 : at) + ox, z = (ax ? at : (a + b) / 2) + oz; const m = new T.Mesh(new T.BoxGeometry(w + (ax ? .36 : 0), wh, d + (ax ? 0 : .36)), wall); m.position.set(x, wh / 2, z); m.renderOrder = 3; m.castShadow = look !== 'glass'; m.receiveShadow = look !== 'glass'; g.add(m); const c = new T.Mesh(new T.BoxGeometry(w + (ax ? .36 : 0), .09, d + (ax ? 0 : .36)), cap); c.position.set(x, wh + .04, z); c.renderOrder = 4; g.add(c); }
      if (pieces.length) { const m = new T.Mesh(mergeGeometries(pieces), new T.MeshLambertMaterial({ vertexColors: true })); m.castShadow = m.receiveShadow = true; g.add(m); pieces.forEach((p) => p.dispose()); }
    });
    this.ext = [x1 - x0, z1 - z0]; this.stack(); this.kick();
  }
  glowTex() { return (this.tex.glow ??= canvasTex(128, 128, (g) => { const a = g.createRadialGradient(64, 64, 4, 64, 64, 84); a.addColorStop(0, 'rgba(255,255,255,1)'); a.addColorStop(.55, 'rgba(255,255,255,.55)'); a.addColorStop(1, 'rgba(255,255,255,.18)'); g.fillStyle = a; g.fillRect(0, 0, 128, 128); })); }
  stack() {
    if (this.mode === 'plan') { this.floors.forEach((g, n) => { g.visible = this.floor == null || this.floor === n; g.position.y = this.floor == null ? n * GAP : 0; }); const n = this.floor == null ? this.floors.length : 1; this.box = new T.Box3(new T.Vector3(-this.ext[0] / 2, 0, -this.ext[1] / 2), new T.Vector3(this.ext[0] / 2, (n - 1) * GAP + 4, this.ext[1] / 2)); }
    else if (this.model) { const L = this.levels || [], H = this.high, l = this.floor == null ? null : L[this.floor], cut = l ? l.hi : L.length ? L[L.length - 1].hi : 1; const pl = []; if (cut < .999) pl.push(new T.Plane(new T.Vector3(0, -1, 0), cut * H)); if (l && l.lo > .001) pl.push(new T.Plane(new T.Vector3(0, 1, 0), -l.lo * H)); this.r.clippingPlanes = pl; this.clip = [l ? l.lo * H : 0, cut * H]; if (this.box) { this.box.min.y = this.clip[0]; this.box.max.y = this.clip[1]; } }
    if (this.mode === 'plan') { this.r.clippingPlanes = []; this.clip = null; }
    const s = this.sun.shadow.camera, e = Math.max(30, Math.hypot(...(this.ext || [40, 40])) * .62 + GAP * (this.floors.length || 1) * .5); Object.assign(s, { left: -e, right: e, top: e, bottom: -e, near: 1, far: 190 }); s.updateProjectionMatrix(); this.sun.position.set(e * .7, e * 1.3 + 20, e * .55); this.r.shadowMap.needsUpdate = true;
  }
  async setModel(buf, { turn = 0, levels = [] } = {}) {
    const L = new GLTFLoader(); L.setMeshoptDecoder(MeshoptDecoder); if (this.draco) { this.dl ??= new DRACOLoader().setDecoderPath(this.draco); L.setDRACOLoader(this.dl); }
    const g = await L.parseAsync(buf, ''); if (this.dead) return; this.clear(); this.mode = 'model'; const o = g.scene; let tri = 0;
    o.traverse((m) => { if (m.isLight || m.isCamera) m.visible = false; if (m.isMesh || m.isPoints) { tri += (m.geometry.index?.count ?? m.geometry.attributes.position.count) / 3; m.castShadow = false; m.receiveShadow = false; m.material = Array.isArray(m.material) ? m.material.map(plain) : plain(m.material); if (!m.geometry.attributes.normal && m.isMesh) m.geometry.computeVertexNormals(); } });
    const b = new T.Box3().setFromObject(o), z = b.getSize(new T.Vector3()); if (!isFinite(z.x) || !Math.max(z.x, z.z)) throw new Error('empty'); const k = SIZE / Math.max(z.x, z.z), c = b.getCenter(new T.Vector3());
    const h = new T.Group(); o.position.sub(new T.Vector3(c.x, b.min.y, c.z)); h.add(o); h.scale.setScalar(k); this.model = h; this.high = z.y * k; this.tri = Math.round(tri); this.root.add(h); this.ext0 = [z.x * k, z.z * k]; this.levels = levels; this.turn(turn); this.kick(); return { tri: this.tri, high: this.high, levels: this.findLevels() };
  }
  // Finds floors and ceilings by how much flat surface sits at each height, so the home opens with its insides showing.
  findLevels() {
    const N = 150, bin = new Float64Array(N + 1), M = new T.Matrix4(), inv = this.root.matrixWorld.clone().invert(), a = new T.Vector3(), b = new T.Vector3(), c = new T.Vector3(); this.model.updateWorldMatrix(true, true); const step = Math.max(1, Math.ceil(this.tri / 300000));
    this.model.traverse((m) => { if (!m.isMesh) return; const q = m.geometry.attributes.position, ix = m.geometry.index, n = (ix ? ix.count : q.count) / 3 | 0; M.multiplyMatrices(inv, m.matrixWorld); for (let i = 0; i < n; i += step) { const g = (k) => (ix ? ix.getX(i * 3 + k) : i * 3 + k); a.fromBufferAttribute(q, g(0)).applyMatrix4(M); b.fromBufferAttribute(q, g(1)).applyMatrix4(M); c.fromBufferAttribute(q, g(2)).applyMatrix4(M); const y = (a.y + b.y + c.y) / 3; b.sub(a); c.sub(a); const x = b.cross(c), l = x.length(); if (!l || Math.abs(x.y) / l < .3) continue; bin[Math.max(0, Math.min(N, Math.round(y / this.high * N)))] += Math.abs(x.y) / 2 * step; } });
    const foot = this.ext0[0] * this.ext0[1], near = (i) => (bin[i - 1] || 0) + bin[i] + (bin[i + 1] || 0), slabs = []; for (let i = 0; i <= N; i++) if (near(i) > foot * .4) { const e = slabs.at(-1); if (e && i - e[1] <= 7) e[1] = i; else slabs.push([i, i]); }
    if (!slabs.length || slabs[0][0] > N * .25) slabs.unshift([0, 0]); const L = [];
    slabs.forEach((s, i) => { const nx = slabs[i + 1], lo = i ? Math.max(0, s[0] / N - .005) : 0; let hi = nx ? nx[0] / N : 1; if (!nx) { let t = 0, k = N; while (k > s[1] + 4 && t < foot * .75) t += bin[k--]; hi = t >= foot * .5 ? k / N : 1; } if (hi - lo < .14) return; L.push({ lo: +lo.toFixed(3), hi: +(hi < 1 ? lo + (hi - lo) * .86 : 1).toFixed(3) }); });
    return L.slice(0, 5);
  }
  turn(d) { if (!this.model) return; this.model.rotation.y = d * Math.PI / 180; const c = Math.abs(Math.cos(d * Math.PI / 180)), s = Math.abs(Math.sin(d * Math.PI / 180)), [w, l] = this.ext0; this.ext = [w * c + l * s, w * s + l * c]; this.box = new T.Box3(new T.Vector3(-this.ext[0] / 2, 0, -this.ext[1] / 2), new T.Vector3(this.ext[0] / 2, this.high, this.ext[1] / 2)); this.stack(); this.kick(); }
  setLevels(l) { this.levels = l; if (this.floor != null && !l[this.floor]) this.floor = null; this.stack(); this.kick(); }
  setFloor(n, stay) { if (n === this.floor) return; const o = this.floor; this.floor = n; this.stack(); if (!stay) this.home(); else if (this.mode === 'plan') { const y = (o == null ? stay * GAP : 0) - (n == null ? stay * GAP : 0); this.cam.position.y -= y; this.ctl.target.y -= y; } this.kick(); }
  lift(n) { return this.mode === 'plan' && this.floor == null ? (n || 0) * GAP : 0; }

  // ---- Light ---------------------------------------------------------------------
  // rooms: [{ id, at:[x,y,z], n, rgb:[r,g,b], v:0..1 }]
  setLight(day, rooms) {
    const k = day.toFixed(2) + JSON.stringify(rooms); if (k === this._lk) return; this._lk = k; this.day = day; this.hemi.intensity = 1.05 + .85 * day; this.hemi.color.set(day < .35 ? '#9db6dc' : '#e6eef6'); this.sun.intensity = .75 + 1.9 * day; this.sun.color.set(day < .35 ? '#a9c0ea' : day < .75 ? '#ffd9b0' : '#fff2df');
    const on = new Map(rooms.map((r) => [r.id, r])); if (this.mode === 'plan') for (const [id, r] of this.rooms) { const l = on.get(id); for (const g of r.glow) { g.material.opacity = l ? (.12 + .34 * l.v) * (1.1 - .45 * day) : 0; g.visible = !!l; if (l) g.material.color.setRGB(...l.rgb, T.SRGBColorSpace); } }
    const top = [...rooms].sort((a, b) => b.v - a.v).slice(0, this.lamps.length); this.lamps.forEach((l, i) => { const r = top[i]; l.userData = r || {}; l.intensity = r ? (34 + 86 * r.v) * (1.1 - .45 * day) : 0; if (r) l.color.setRGB(...r.rgb, T.SRGBColorSpace); }); this.kick();
  }

  // ---- People ------------------------------------------------------------------------
  // rooms: [{ at:[x,y,z], n, w, d, c }]. One figure for each person counted. The room is real; where they stand in it is not known.
  setPeople(rooms) {
    const k = JSON.stringify(rooms); if (k === this._fk) return; this._fk = k; this.folk?.traverse((o) => { o.geometry?.dispose(); o.material?.dispose(); }); this.folk?.removeFromParent(); const g = (this.folk = new T.Group()); this.root.add(g); if (!rooms.length) return this.kick();
    const body = mergeGeometries([new T.CapsuleGeometry(.78, 2.5, 6, 16).translate(0, 2.05, 0), new T.SphereGeometry(.74, 20, 14).translate(0, 4.95, 0)]), m = new T.MeshLambertMaterial({ color: '#dff5e7', emissive: '#5fc793', emissiveIntensity: .55 }), ring = new T.RingGeometry(1.15, 1.6, 36).rotateX(-Math.PI / 2), rm = new T.MeshBasicMaterial({ color: '#8fe0b4', transparent: true, opacity: .75, depthWrite: false, side: T.DoubleSide });
    for (const r of rooms) { const gap = Math.min(2.9, Math.max(1.7, (r.w - 2.6) / r.c)); for (let i = 0; i < r.c; i++) { const f = new T.Group(), a = new T.Mesh(body, m), b = new T.Mesh(ring, rm); b.position.y = .2; b.renderOrder = 4; f.add(a, b); f.userData = { x: r.at[0] + (i - (r.c - 1) / 2) * gap, y: r.at[1], z: r.at[2] + r.d * .24 + (i % 2 ? -.5 : .3), n: r.n }; g.add(f); } }
    this.kick();
  }

  // ---- Where things are --------------------------------------------------------------
  // items: [{ key, el, at:[x,y,z], n, tag }]
  setPins(items) { this.pins = items; this.kick(); }
  place(cx, cy, y) { // where a finger points: on the model, or on a flat plane at height y
    const r = this.cv.getBoundingClientRect(), v = new T.Vector2((cx - r.left) / r.width * 2 - 1, -((cy - r.top) / r.height * 2 - 1)), k = this.ray ??= new T.Raycaster(); k.setFromCamera(v, this.cam);
    if (y != null) { const p = k.ray.intersectPlane(new T.Plane(new T.Vector3(0, 1, 0), -y), new T.Vector3()); return p && { at: p.toArray() }; }
    const hits = k.intersectObjects(this.mode === 'plan' ? this.floors.filter((g) => g.visible) : [this.model], true); const h = hits.find((q) => (this.mode !== 'plan' || q.object.userData.room) && (!this.clip || (q.point.y <= this.clip[1] + .01 && q.point.y >= this.clip[0] - .01))); if (!h) return null;
    let g = h.object; while (g && g.userData.n == null) g = g.parent; const n = this.mode === 'plan' ? g?.userData.n ?? 0 : this.floor ?? 0; const p = h.point.clone(); p.y -= this.lift(n); return { at: p.toArray(), n, room: h.object.userData.room, up: h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld).toArray() : [0, 1, 0] };
  }

  // ---- Camera --------------------------------------------------------------------------
  fit(box, dir, pts) { const c = box.getCenter(new T.Vector3()), [l, t, r, b] = this.in || [0, 0, 0, 0], fw = Math.max(.2, (this.w - l - r) / this.w), fh = Math.max(.2, (this.h - t - b) / this.h), v = Math.tan(this.cam.fov * Math.PI / 360), d = dir.clone().normalize(), right = new T.Vector3(0, 1, 0).cross(d).normalize(), up = d.clone().cross(right); pts ??= Array.from({ length: 8 }, (_, i) => new T.Vector3(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z)); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9; for (const q of pts) { const p = q.clone().sub(c), x = p.dot(right), y = p.dot(up); a0 = Math.min(a0, x); a1 = Math.max(a1, x); b0 = Math.min(b0, y); b1 = Math.max(b1, y); } c.addScaledVector(right, (a0 + a1) / 2).addScaledVector(up, (b0 + b1) / 2); let dist = 0; for (const q of pts) { const p = q.clone().sub(c); const z = p.dot(d); dist = Math.max(dist, Math.abs(p.dot(right)) / (v * this.cam.aspect * fw) + z, Math.abs(p.dot(up)) / (v * fh) + z); } return { p: c.clone().addScaledVector(d, dist * 1.07), t: c }; }
  to(v, now) { if (now || this.still || !this.w) { this.cam.position.copy(v.p); this.ctl.target.copy(v.t); this.ctl.update(); this.fly = null; } else this.fly = { a: { p: this.cam.position.clone(), t: this.ctl.target.clone() }, b: v, s: performance.now() }; this.kick(); }
  home(now) { if (!this.box) return; const v = this.floor == null && this.start; this.to(v ? { p: new T.Vector3(...v.p), t: new T.Vector3(...v.t) } : this.fit(this.box, new T.Vector3(.62, this.w > this.h * 1.2 ? .86 : 1.02, 1), this.corners()), now); this.touched = false; }
  corners() { if (this.mode !== 'plan') return; const o = []; for (const r of this.all || []) if (this.floor == null || r.n === this.floor) for (const x of [r.x, r.x + r.w]) for (const z of [r.z, r.z + r.d]) for (const y of [0, 4]) o.push(new T.Vector3(x, y + this.lift(r.n), z)); return o.length ? o : undefined; }
  focus(at, n, span = 18) { const y = at[1] + this.lift(n), h = span / 2, b = new T.Box3(new T.Vector3(at[0] - h, y, at[2] - h * .8), new T.Vector3(at[0] + h, y + 3, at[2] + h * .8)); this.to(this.fit(b, new T.Vector3(.35, 1.15, .95))); this.touched = true; }
  zoom(k) { const v = this.cam.position.clone().sub(this.ctl.target); v.setLength(Math.max(this.ctl.minDistance, Math.min(this.ctl.maxDistance, v.length() * k))); this.touched = true; this.to({ p: this.ctl.target.clone().add(v), t: this.ctl.target.clone() }); }
  spinBy(a) { const v = this.cam.position.clone().sub(this.ctl.target).applyAxisAngle(new T.Vector3(0, 1, 0), a); this.touched = true; this.to({ p: this.ctl.target.clone().add(v), t: this.ctl.target.clone() }); }
  view() { return { p: this.cam.position.toArray().map((v) => +v.toFixed(2)), t: this.ctl.target.toArray().map((v) => +v.toFixed(2)) }; }
  rotate(on) { this.ctl.autoRotate = !!on && !this.still; this.kick(); }

  // ---- Drawing, only when needed ---------------------------------------------------------
  kick() { if (this.dead || this.raf || this.lost) return; this.raf = requestAnimationFrame((t) => this.tick(t)); }
  tick(t) {
    this.raf = 0; if (this.dead || document.hidden) return; let more = false; const gap = t - (this._t || 0); this._t = t; if (gap < 400 && gap > 0) { this.pace = (this.pace || 16) * .9 + gap * .1; if (this.pace > 48 && this.r.getPixelRatio() > 1) { this.r.setPixelRatio(Math.max(1, this.r.getPixelRatio() * .75)); this.pace = 24; } } const f = this.fly;
    if (f) { const k = Math.min(1, (t - f.s) / 850), e = ease(Math.max(0, k)); this.cam.position.lerpVectors(f.a.p, f.b.p, e); this.ctl.target.lerpVectors(f.a.t, f.b.t, e); this.cam.lookAt(this.ctl.target); if (k < 1) more = true; else { this.fly = null; this.ctl.update(); } } else if (this.ctl.update()) more = true;
    if (this.ctl.autoRotate) more = true;
    if (this.box) { const m = Math.max(...this.ext) * .75 + 6; this.ctl.target.x = Math.max(-m, Math.min(m, this.ctl.target.x)); this.ctl.target.z = Math.max(-m, Math.min(m, this.ctl.target.z)); this.ctl.target.y = Math.max(-4, Math.min(this.box.max.y + 6, this.ctl.target.y)); }
    this.lamps.forEach((l) => { const r = l.userData; if (r.at) { l.position.set(r.at[0], r.at[1] + 5.5 + this.lift(r.n), r.at[2]); l.visible = true; if (this.floor != null && r.n !== this.floor) l.position.y = -999; } });
    this.folk?.children.forEach((f) => { const u = f.userData; f.visible = this.floor == null || u.n == null || u.n === this.floor; f.position.set(u.x, u.y + this.lift(u.n), u.z); });
    if (this.w) { this.r.render(this.s, this.cam); this.labels(); } this.frames = (this.frames || 0) + 1; if (more) this.kick();
  }
  labels() {
    const P = this.pins || [], v = this._v ??= new T.Vector3(), L = []; const [l, t, r, b] = this.in || [0, 0, 0, 0];
    for (const p of P) { if (!p.el?.isConnected) continue; const vis = this.floor == null || p.n == null || p.n === this.floor; v.set(p.at[0], p.at[1] + this.lift(p.n), p.at[2]).project(this.cam); const x = (v.x + 1) / 2 * this.w, y = (1 - v.y) / 2 * this.h, ok = vis && v.z < 1 && x > l - 40 && x < this.w - r + 40 && y > t * .72 && y < this.h - b + (b > 200 ? -18 : 40); p.el.classList.toggle('off', !ok); if (ok) { if (p.w === undefined || p.txt !== p.el.textContent) { p.w = p.el.offsetWidth; p.h = p.el.offsetHeight; p.txt = p.el.textContent; } L.push({ p, x, y, ax: x, ay: y, z: v.z, w: p.w + 6, h: p.h + 6 }); } }
    // Nudge overlapping labels apart, keeping each close to where it belongs.
    if (L.length < 90) for (let i = 0; i < 10; i++) { let moved = false; for (let a = 0; a < L.length; a++) for (let c = a + 1; c < L.length; c++) { const A = L[a], B = L[c], dx = B.x - A.x, dy = B.y - A.y, ox = (A.w + B.w) / 2 - Math.abs(dx), oy = (A.h + B.h) / 2 - Math.abs(dy); if (ox > 0 && oy > 0) { moved = true; const fa = !!A.p.fix === !!B.p.fix ? .5 : A.p.fix ? 0 : 1; if (oy < ox) { const s = (dy < 0 || (dy === 0 && a % 2) ? -1 : 1) * oy; A.y -= s * fa; B.y += s * (1 - fa); } else { const s = (dx < 0 ? -1 : 1) * ox; A.x -= s * fa; B.x += s * (1 - fa); } } } if (!moved) break; }
    for (const q of L) { q.p.el.style.transform = `translate(-50%,-50%) translate(${Math.max(l + q.w / 2, Math.min(this.w - r - q.w / 2, q.x)).toFixed(1)}px,${q.y.toFixed(1)}px)`; q.p.el.style.zIndex = Math.round((1 - q.z) * 4000) + 1; }
  }
  destroy() { this.dead = true; cancelAnimationFrame(this.raf); this.ro.disconnect(); this.ctl.dispose(); this.clear(); Object.values(this.tex).forEach((t) => t.dispose()); this.dl?.dispose(); this.r.dispose(); this.r.forceContextLoss?.(); }
}

// Walls: every room's edges, drawn once where rooms touch, with a doorway between neighbors.
function walls(rooms) {
  const lines = new Map(), add = (ax, at, a, b, q) => { const k = ax + ':' + (Math.round(at * 4) / 4); if (!lines.has(k)) lines.set(k, []); lines.get(k).push({ a, b, q }); };
  for (const q of rooms) { add(1, q.y, q.x, q.x + q.w, q); add(1, q.y + q.d, q.x, q.x + q.w, q); add(0, q.x, q.y, q.y + q.d, q); add(0, q.x + q.w, q.y, q.y + q.d, q); }
  const out = [], OPEN = new Set(['living', 'kitchen', 'dining', 'entry']);
  for (const [k, l] of lines) {
    const ax = +k[0], at = +k.slice(2); l.sort((x, y) => x.a - y.a); const u = []; for (const s of l) { const e = u.at(-1); if (e && s.a <= e[1] + .05) e[1] = Math.max(e[1], s.b); else u.push([s.a, s.b]); }
    const gaps = []; for (let i = 0; i < l.length; i++) for (let j = i + 1; j < l.length; j++) { const A = l[i], B = l[j], a = Math.max(A.a, B.a), b = Math.min(A.b, B.b); if (b - a < 4 || A.q === B.q) continue; if (A.q.a && A.q.a === B.q.a) { gaps.push([a, b]); continue; } const ka = kind(A.q.n), kb = kind(B.q.n), w = OPEN.has(ka) && OPEN.has(kb) ? (b - a) * .62 : 3.1, m = (a + b) / 2; gaps.push([m - w / 2, m + w / 2]); }
    for (let [a, b] of u) { const g = gaps.filter((x) => x[1] > a && x[0] < b).sort((x, y) => x[0] - y[0]); for (const [x, y] of g) { if (x > a) out.push([ax, at, a, x]); a = Math.max(a, y); } if (b > a) out.push([ax, at, a, b]); }
  }
  return out;
}
