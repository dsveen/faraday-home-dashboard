// The 3D page: a live model of the home with every device in its room, and the editor for it.
import { html, svg, nothing } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { ref } from 'lit/directives/ref.js';
import { ic } from './widgets.js';
import * as M from './model.js';
import { uploadPhoto, inUse, headsText } from './pages.js';
import { kind, autoPlan, clash, freeSpot } from './plan.js';
const { dom, isOn, dead, cap } = M;

const LOOK = { walls: 'glass', furnish: true, tall: false, names: false, all: false, spin: false };
const NOT = new Set(['sensor', 'scene', 'script', 'automation', 'button', 'input_button', 'select', 'number', 'input_select', 'input_number', 'person', 'weather']);
const plural = (n, a) => `${n} ${n === 1 ? a : a + 's'}`;
const clean = (v) => (v?.src === 'model' ? !!v.model : !!v?.plan?.some((f) => f.rooms.length));
export const has3d = (p) => clean(p.cfg.view3d);
export const show3d = (p) => p.cfg.sections?.view3d !== false && (has3d(p) || p.admin) && p.home.areas.length > 0;

function base(p) {
  if (p.v3d) return p.v3d; const c = p.cfg.view3d; if (clean(c)) return c;
  const k = p.home.areas.map((a) => a.id + a.name + a.floor).join(); if (p._apk !== k) { p._apk = k; p._ap = { src: 'plan', plan: autoPlan(p.home, p.hass.floors || {}), pins: {}, mpins: {}, marks: {}, hide: [], show: [], look: {}, fresh: true }; } return p._ap;
}
const lookOf = (d) => ({ ...LOOK, ...(d.look || {}) });
const floorsOf = (d) => (d.src === 'model' ? d.levels || [] : d.plan || []);

// ---- Rooms and devices, with a spot for each ------------------------------------------------
function geom(d) { let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const f of d.plan || []) for (const r of f.rooms) { a = Math.min(a, r.x); b = Math.max(b, r.x + r.w); c = Math.min(c, r.y); e = Math.max(e, r.y + r.d); } return [-(a + b) / 2, -(c + e) / 2]; }
function roomsOf(p, d) {
  const by = new Map(p.home.areas.map((a) => [a.id, a]));
  if (d.src === 'model') return Object.entries(d.marks || {}).filter(([id]) => by.has(id)).map(([id, m]) => ({ id, a: by.get(id), at: m.at, n: levelAt(d, m), w: 11, d: 11 }));
  const [ox, oz] = geom(d), out = new Map(); (d.plan || []).forEach((f, n) => f.rooms.forEach((r) => { if (!by.has(r.a)) return; const v = { id: r.a, a: by.get(r.a), at: [r.x + r.w / 2 + ox, 0, r.y + r.d / 2 + oz], n, w: r.w, d: r.d }, o = out.get(r.a); if (!o || r.w * r.d > o.w * o.d) out.set(r.a, v); })); return [...out.values()];
}
const levelAt = (d, m) => { const L = d.levels || []; if (L.length < 2 || m.f == null) return L.length ? 0 : null; const i = L.findIndex((l) => m.f >= l.lo - .001 && m.f <= l.hi + .001); return i < 0 ? 0 : i; };
const TYPE = ['light', 'switch', 'climate', 'fan', 'cover', 'lock', 'media_player', 'camera', 'binary_sensor'];
export function devicesIn(p, d, a, every) { const H = p.home, hide = new Set(d.hide || []), show = new Set(d.show || []); const r = (i) => { const k = TYPE.indexOf(dom(i)); return k < 0 ? 5 : k; }; return a.ents.filter((i) => !H.isGroup(i) && (every || (!hide.has(i) && (!NOT.has(dom(i)) || show.has(i))))).sort((x, y) => r(x) - r(y)); }
function spot(p, d, room, i, k, n) {
  if (d.src === 'model') { const s = d.mpins?.[i]; if (s) return { at: s.at, n: levelAt(d, s), fix: 1 }; const R = n < 2 ? 0 : 1.7 + n * .26, t = k / n * Math.PI * 2 - Math.PI / 2; return { at: [room.at[0] + Math.cos(t) * R, room.at[1] + 1.2, room.at[2] + Math.sin(t) * R], n: room.n }; }
  const s = d.pins?.[i]; if (s) return { at: [room.at[0] + s[0], s[1], room.at[2] + s[2]], n: room.n, fix: 1 };
  const W = Math.max(3, room.w - 3.4), D = Math.max(3, room.d - 3.4), c = Math.max(1, Math.min(n, Math.round(Math.sqrt(n * W / D)))), q = Math.ceil(n / c), y = Math.floor(k / c), m = y === q - 1 ? n - y * c : c, x = k % c; return { at: [room.at[0] + ((x + .5) / m - .5) * W, 2.6, room.at[2] + ((y + .5) / q - .5) * D], n: room.n };
}
const urgent = (p, i) => { const s = p.st(i), H = p.home; if (!s || dead(s)) return 0; if (H.danger.includes(i) && s.state === 'on') return 2; return (H.locks.includes(i) && ['unlocked', 'open', 'jammed'].includes(s.state)) || (H.garage.includes(i) && isOn(s)) || (H.openings.includes(i) && s.state === 'on') ? 1 : 0; };

export const ui3 = (p) => (p.v3 ??= { room: null, floor: null, tab: 'plan', mark: null, sel: null, pf: 0 });
const pct = (p, i) => { const s = p.live(i); return s?.state !== 'on' ? 0 : (s.attributes.brightness ?? 255) / 255; };

function pinsFor(p, d) {
  const u = ui3(p), L = lookOf(d), edit = !!p.v3d, R = roomsOf(p, d), out = [], placing = edit && u.tab === 'devices';
  for (const r of R) {
    if (placing && u.room && u.room !== r.id) continue;
    const E = devicesIn(p, d, r.a), here = placing ? (u.room ? u.room === r.id : false) : u.room ? u.room === r.id : L.all;
    const chip = !here && !(u.room && !placing); if (edit && u.tab === 'plan' && d.src === 'plan') continue;
    if (chip || (L.all && !u.room && !placing)) out.push({ key: 'r:' + r.id, room: r, small: L.all && !placing, at: [r.at[0], r.at[1] + (d.src === 'model' ? 1.5 : 1.5), r.at[2] + (L.all && !placing ? r.d * .36 : 0)], n: r.n });
    E.forEach((i, k) => { const s = spot(p, d, r, i, k, E.length), al = !edit && !here && !u.room && urgent(p, i); if (here || al) out.push({ key: 'd:' + i, id: i, r, al, ...s }); });
  }
  return out;
}
function roomLights(p, d) {
  return roomsOf(p, d).map((r) => { const on = r.a.ents.filter((i) => p.home.lights.includes(i) && !p.home.isGroup(i) && p.live(i)?.state === 'on'); if (!on.length) return null; const all = r.a.ents.filter((i) => p.home.lights.includes(i) && !p.home.isGroup(i)).length; let w = 0; const c = [0, 0, 0]; for (const i of on) { const v = Math.max(.05, pct(p, i)), k = dom(i) === 'light' ? M.lightRGB(p.st(i)) : [1, .85, .62]; w += v; k.forEach((x, j) => { c[j] += x * v; }); } const m = Math.max(...c); return { id: r.id, at: r.at, n: r.n, rgb: c.map((x) => +(x / m).toFixed(3)), v: +Math.min(1, .25 + .75 * w / all).toFixed(2) }; }).filter(Boolean);
}

// ---- Keeping the drawing in step with the home -----------------------------------------------
const attach = (p) => (p._att3 ??= async (cv) => {
  if (!cv) { p.e3?.destroy(); p.e3 = null; p._k3 = p._m3 = p._f3 = null; clearTimeout(p._sp3); return; }
  p.e3err = null; const tok = (p._tok3 = {});
  try { const b = p.panel?.config, u = new URL(`${b?.assets || '/faraday_static'}/`, document.baseURI).href, m = await import(/* 3D is only fetched here */ `${u}faraday-3d.js?v=${b?.v || ''}`); if (p._tok3 !== tok || !cv.isConnected) return;
    p.e3 = new m.Home3D(cv, { draco: u + 'draco/', still: !!p.bd?.still, ratio: p.glass === 'solid' ? 1.25 : 2, lamps: p.glass === 'solid' ? 4 : 10 }); p.e3.onTouch = () => spinLater(p); sync3d(p); }
  catch (e) { console.warn('Faraday 3D', e); p.e3err = /webgl|context/i.test(e?.message || '') ? 'gl' : 'load'; } p.requestUpdate();
});
const spinLater = (p) => { clearTimeout(p._sp3); if (lookOf(base(p)).spin) p._sp3 = setTimeout(() => { if (p.e3 && !p.v3d && !ui3(p).room) p.e3.rotate(true); }, 25000); };

export async function sync3d(p) {
  const E = p.e3; if (!E || p.path[0] !== '3d') return; const d = base(p), L = lookOf(d), u = ui3(p);
  if (d.src === 'model') { const id = d.model?.id || null; if (id && p._m3 !== id) { p._m3 = id; p._k3 = null; loadModel(p, d); } else if (id && E.mode === 'model') { const k = JSON.stringify([d.turn || 0, d.levels || []]); if (p._k3 !== k) { p._k3 = k; E.turn(d.turn || 0); E.setLevels(d.levels || []); } } }
  else { const k = JSON.stringify([d.plan, L.walls, L.furnish, L.tall]); if (p._k3 !== k) { const first = p._k3 == null; p._k3 = k; p._m3 = null; E.start = d.view || null; E.setPlan(d.plan || [], { look: L.walls, furnish: L.furnish, tall: L.tall }); if (first) E.home(true); } }
  E.start = p.v3d ? p.v3d.view : d.view; const f = shownFloor(p, d); if (E.box && E.floor !== f) { E.setFloor(f, u.room ? f || 1e-9 : 0); if (u.room) focus(p); }
  const e = p.sun(), day = Math.max(p.v3d ? .8 : 0, Math.min(1, (e + 7) / 26)); E.setLight(day * day * (3 - 2 * day), roomLights(p, d)); E.setPeople(p.v3d ? [] : roomsOf(p, d).map((r) => { const w = inUse(p, r.a); return w?.on ? { at: r.at, n: r.n, w: r.w, d: r.d, c: Math.min(6, w.n || 1) } : null; }).filter(Boolean));
  const st = p.renderRoot.querySelector('.v3'); if (!st) return; const S = st.getBoundingClientRect(), pan = st.querySelector('.v3e')?.getBoundingClientRect(), hd = st.querySelector('.v3h')?.offsetHeight || 0; E.inset(p.ui.wide ? 118 : 0, hd + 14, pan && p.ui.wide ? S.right - pan.left : 0, pan && !p.ui.wide ? S.bottom - pan.top + (st.querySelector('.v3t')?.offsetHeight || 0) + 12 : p.ui.wide ? 90 : 150);
  const els = new Map([...st.querySelectorAll('[data-pin]')].map((x) => [x.dataset.pin, x])); E.setPins((p._pins || []).map((x) => ({ key: x.key, el: els.get(x.key), at: x.at, n: x.n, fix: p._pd3?.id ? p._pd3.id === x.id : x.fix })).filter((x) => x.el));
}
async function loadModel(p, d) {
  const E = p.e3, id = d.model.id; p.b3 = 'load'; p.e3err = null; p.requestUpdate();
  try { let b = p._buf3?.id === id ? p._buf3.b : null; if (!b) { const r = await p.hass.fetchWithAuth(`/api/faraday/model/${id}`); if (!r.ok) throw new Error('http ' + r.status); b = await r.arrayBuffer(); } if (p.e3 !== E || p._m3 !== id) return; await E.setModel(b.slice(0), { turn: d.turn || 0, levels: d.levels || [] }); if (p.e3 !== E) return; E.start = d.view || null; E.home(true); }
  catch (e) { console.warn('Faraday 3D model', e); if (p.e3 === E) { p.e3err = 'model'; } } p.b3 = null; p.requestUpdate();
}

// ---- The page ----------------------------------------------------------------------------------
export function view3d(p) {
  const d = base(p), u = ui3(p), edit = !!p.v3d, L = lookOf(d), F = floorsOf(d), room = u.room && p.home.areas.find((a) => a.id === u.room); if (u.floor != null && u.floor >= F.length) u.floor = null;
  if (!p.home.areas.length) return html`<div class="v3x"><h1>3D home</h1><p>Put devices into areas in Home Assistant first. Each one becomes a room here.</p></div>`;
  const P = (p._pins = p.e3 && !p.e3err ? pinsFor(p, d) : []), planning = edit && u.tab === 'plan' && d.src === 'plan';
  return html`<div class="v3 ${edit ? 'ed' : ''} ${u.mark ? 'mk' : ''} ${room ? 'in' : ''}" @keydown=${(e) => keys(p, e)}>
    <canvas ${ref(attach(p))} role="img" aria-label="3D model of this home. Use the buttons to turn and zoom." @pointerdown=${(e) => down(p, e)} @pointerup=${(e) => up(p, e)}></canvas>
    <div class="pins">${repeat(P, (x) => x.key, (x) => (x.room ? chip(p, d, x) : pin(p, d, x, L)))}</div>
    ${planning ? planner(p, d) : nothing}
    <header class="v3h"><div><h1>${edit ? 'Edit 3D home' : room ? room.name : '3D home'}</h1>${u.mark ? html`<p class="hintp">${ic('b:push-pin')}Tap the spot for ${u.mark.name}. <button class="link" @click=${() => { u.mark = null; p.requestUpdate(); }}>Cancel</button></p>` : edit ? nothing : html`<p>${room ? roomLine(p, d, room) : d.fresh ? 'A starting layout from your rooms. Edit it to match the real home.' : line(p)}</p>`}</div>
      ${edit || !p.admin ? nothing : html`<button class="btn" @click=${() => begin(p)}>${d.fresh ? 'Set up' : 'Edit'}</button>`}</header>
    ${p.e3err ? html`<div class="empty glass v3m">${ic('cube')}<b>${{ gl: 'This screen can’t show 3D', model: 'The 3D model didn’t load' }[p.e3err] || '3D didn’t load'}</b><p>${p.e3err === 'gl' ? 'Its browser has no 3D graphics. Everything else on the dashboard still works here.' : 'Check the connection, then try again.'}</p>${p.e3err === 'gl' ? nothing : html`<button class="btn" @click=${() => { p._m3 = null; p.e3err = null; if (p.e3) { p.requestUpdate(); } else p.go('/'); }}>${p.e3 ? 'Try again' : 'Go home'}</button>`}</div>` : !p.e3 || p.b3 ? html`<div class="v3l" role="status"><i></i>${p.b3 === 'up' ? 'Uploading the model…' : p.b3 === 'read' ? 'Reading the model…' : 'Loading 3D…'}</div>` : nothing}
    ${edit ? editor(p, d, L) : html`<div class="v3b">${room ? roomCard(p, d, room) : floorSeg(p, F, u)}${tools(p)}</div>`}
    ${edit && !planning ? html`<div class="v3t">${room ? nothing : floorSeg(p, F, u)}${tools(p)}</div>` : nothing}</div>`;
}
const floorSeg = (p, F, u) => (F.length > 1 ? html`<div class="seg glass" role="group" aria-label="Floor">${[['All', null], ...F.map((f, i) => [f.name, i])].map(([n, i]) => html`<button aria-pressed=${u.floor === i} @click=${() => { u.floor = i; p.requestUpdate(); }}><span>${n}</span></button>`)}</div>` : html`<span></span>`);
const tools = (p) => html`<div class="tls glass" role="group" aria-label="Camera">${[['b:minus', 'Zoom out', () => p.e3?.zoom(1.25)], ['b:plus', 'Zoom in', () => p.e3?.zoom(.8)], ['b:arrow-clockwise', 'Turn', () => p.e3?.spinBy(Math.PI / 4)], ['b:corners-out', 'Whole home', () => leave(p)]].map(([i, l, f]) => html`<button aria-label=${l} title=${l} @click=${f}>${ic(i)}</button>`)}</div>`;
function line(p) { const H = p.home, on = H.lights.filter((i) => !H.isGroup(i) && p.live(i)?.state === 'on').length; return `${on ? plural(on, 'light') + ' on.' : 'All lights are off.'} Tap a room to go in.`; }
function roomLine(p, d, a) { const n = devicesIn(p, d, a).length; return n ? `${plural(n, 'device')}. Tap to use, hold for more.` : 'No devices to show here.'; }
function roomCard(p, d, a) { const L = a.ents.filter((i) => p.home.lights.includes(i) && !p.home.isGroup(i)), on = L.some((i) => p.live(i)?.state === 'on'); return html`<div class="v3r glass"><button class="btn bk" aria-label="Whole home" @click=${() => leave(p)}>${ic('b:caret-left')}<span>Whole home</span></button>${L.length ? html`<button class="btn" aria-pressed=${on} @click=${() => { p.buzz(); p.lightsSet(L, !on); }}>${on ? 'Lights off' : 'Lights on'}</button>` : nothing}<button class="btn" @click=${() => p.go(`/rooms/${a.id}`)}>All controls</button></div>`; }
export function leave(p) { ui3(p).room = null; p.requestUpdate(); p.updateComplete.then(() => p.e3?.home()); }
function focus(p) { const r = roomsOf(p, base(p)).find((x) => x.id === ui3(p).room); if (r) p.e3?.focus(r.at, r.n, Math.max(r.w, r.d) + 5); }
// A room you are in shows its own floor, so nothing above gets in the way.
function shownFloor(p, d) { const u = ui3(p); if (floorsOf(d).length < 2) return null; return u.room ? roomsOf(p, d).find((x) => x.id === u.room)?.n ?? null : u.floor; }
export function enter(p, id) { const u = ui3(p), r = roomsOf(p, base(p)).find((x) => x.id === id); if (!r) return; p.buzz(); u.room = id; p.e3?.rotate(false); if (p.e3?.floor === shownFloor(p, base(p))) focus(p); p.requestUpdate(); }

function chip(p, d, x) {
  const a = x.room.a, L = a.ents.filter((i) => p.home.lights.includes(i) && !p.home.isGroup(i)), on = L.filter((i) => p.live(i)?.state === 'on').length;
  const w = inUse(p, a), who = w?.on; return html`<button class="rc ${on ? 'lit' : ''} ${x.small ? 'sm' : ''} ${who ? 'in9' : ''}" data-pin=${x.key} aria-label="${a.name}. ${on ? plural(on, 'light') + ' on' : 'Lights off'}.${who ? ` ${headsText(w)}.` : ''} Go in" @click=${() => enter(p, a.id)}>${x.small ? nothing : ic(a.icon)}<span>${a.name}${who ? html`<small>${ic(w.n > 1 ? 'users' : 'user')}${headsText(w)}</small>` : nothing}</span></button>`;
}
function pin(p, d, x, L) {
  const s = p.live(x.id); if (!s) return nothing; const n = p.name(x.id, x.r.id), on = isOn(s) && !dead(s), t = p.sub(s), al = urgent(p, x.id), edit = !!p.v3d;
  return html`<button class="pn ${on ? 'lit' : ''} ${dead(s) ? 'dead' : ''} ${al ? 'al' + al : ''} ${p._pd3?.id === x.id ? 'up' : ''}" data-pin=${x.key} style="--c:${p.tint(s)}" aria-label="${n}, ${t}${edit ? '. Drag to move, or use the arrow keys' : ''}" @contextmenu=${(e) => { e.preventDefault(); }}
    @pointerdown=${(e) => pdown(p, e, x)} @pointermove=${(e) => pmove(p, e, x)} @pointerup=${() => pend(p)} @pointercancel=${() => pend(p)} @keydown=${(e) => (edit ? pkey(p, e, x) : 0)} @click=${() => { if (p._ate3) { p._ate3 = false; return; } if (!edit) p.tap(x.id); }}><i>${ic(M.entIcon(s))}</i>${L.names || edit ? html`<span>${n}</span>` : nothing}</button>`;
}

// ---- Touch: taps on rooms, holding a device, dragging one while editing -------------------------
function down(p, e) { p._dn3 = [e.clientX, e.clientY, performance.now()]; }
function up(p, e) {
  const s = p._dn3; p._dn3 = null; if (!s || Math.hypot(e.clientX - s[0], e.clientY - s[1]) > 7 || performance.now() - s[2] > 500 || !p.e3) return; const u = ui3(p), h = p.e3.place(e.clientX, e.clientY);
  if (u.mark) { if (h) put(p, u.mark, h); return; }
  if (h?.room && roomsOf(p, base(p)).some((r) => r.id === h.room)) { if (u.room !== h.room) enter(p, h.room); } else if (u.room && !p.v3d) leave(p);
}
function pdown(p, e, x) { if (e.button) return; if (p.v3d) { e.currentTarget.setPointerCapture(e.pointerId); const b = e.currentTarget.getBoundingClientRect(); p._pd3 = { ox: e.clientX - b.left - b.width / 2, oy: e.clientY - b.top - b.height / 2, id: x.id, x: e.clientX, y: e.clientY, h: x.at[1] + (p.e3?.lift(x.n) || 0) }; return; } clearTimeout(p._lp3); p._ate3 = false; p._hp3 = [e.clientX, e.clientY]; p._lp3 = setTimeout(() => { p._ate3 = true; p.buzz(); p.open(x.id); }, 480); }
function pmove(p, e, x) {
  if (!p.v3d) { const h = p._hp3; if (h && Math.hypot(e.clientX - h[0], e.clientY - h[1]) > 9) clearTimeout(p._lp3); return; }
  const g = p._pd3; if (!g || (!g.on && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 5)) return; g.on = true; const h = p.e3?.place(e.clientX - g.ox, e.clientY - g.oy, g.h); if (h) movePin(p, x, h.at);
}
function pend(p) { clearTimeout(p._lp3); p._hp3 = null; if (p._pd3) { p._pd3 = null; p.requestUpdate(); } }
function movePin(p, x, at) { const d = p.v3d, r = (v) => +v.toFixed(2); if (d.src === 'model') { const o = d.mpins?.[x.id]; set(p, { mpins: { ...d.mpins, [x.id]: { at: [r(at[0]), r(o?.at[1] ?? x.at[1]), r(at[2])], f: o?.f ?? d.marks[x.r.id]?.f } } }); } else { const w = x.r.w / 2, l = x.r.d / 2, c = (v, m) => Math.max(-m, Math.min(m, v)); set(p, { pins: { ...d.pins, [x.id]: [r(c(at[0] - x.r.at[0], w)), d.pins?.[x.id]?.[1] ?? 2.6, r(c(at[2] - x.r.at[2], l))] } }); } }
function pkey(p, e, x) { const m = { ArrowLeft: [-.5, 0], ArrowRight: [.5, 0], ArrowUp: [0, -.5], ArrowDown: [0, .5] }[e.key]; if (!m) return; e.preventDefault(); e.stopPropagation(); movePin(p, x, [x.at[0] + m[0], x.at[1], x.at[2] + m[1]]); }
function put(p, m, h) { // a tapped spot on the customer's model
  const d = p.v3d, u = ui3(p), f = +(h.at[1] / (p.e3.high || 1)).toFixed(4), at = h.at.map((v) => +v.toFixed(2)); if (m.room) set(p, { marks: { ...d.marks, [m.room]: { at, f } } }); else set(p, { mpins: { ...d.mpins, [m.dev]: { at: [at[0] + +(h.up[0] * .4).toFixed(2), at[1] + .5, at[2] + +(h.up[2] * .4).toFixed(2)], f } } }); p.buzz(); u.mark = null;
  if (m.room && m.next) { const n = p.home.areas.find((a) => !p.v3d.marks[a.id]); if (n) u.mark = { room: n.id, name: n.name, next: true }; else p.toast('Every room is marked', 'check-circle'); } p.requestUpdate();
}
function keys(p, e) { if (e.key !== 'Escape') return; const u = ui3(p); if (u.mark) { u.mark = null; e.stopPropagation(); p.requestUpdate(); } else if (u.room && !p.v3d) { e.stopPropagation(); leave(p); } }

// ---- Editing -------------------------------------------------------------------------------------
const set = (p, o) => { p.v3d = { ...p.v3d, ...o }; p.requestUpdate(); }, setLook = (p, o) => set(p, { look: { ...(p.v3d.look || {}), ...o } });
export function begin(p) { const d = structuredClone(base(p)); delete d.fresh; p.v3d = { pins: {}, mpins: {}, marks: {}, hide: [], show: [], levels: [], ...d }; Object.assign(ui3(p), { room: null, floor: null, tab: d.src === 'model' ? 'devices' : 'plan', mark: null, sel: null, pf: 0, vb: null }); p.e3?.rotate(false); p.requestUpdate(); }
function stop(p) { p.v3d = null; p._buf3 = p._buf3 && p._buf3.id === p.cfg.view3d?.model?.id ? p._buf3 : null; Object.assign(ui3(p), { room: null, mark: null, sel: null }); p.requestUpdate(); setTimeout(() => p.e3?.home(), 60); }
async function done(p) { const d = p.v3d; if (!clean(d)) { p.toast(d.src === 'model' ? 'Upload a model first' : 'Add at least one room first', 'warning-circle', true); return; } p.sv3 = true; const ok = await p.save({ view3d: d }); p.sv3 = false; if (ok) { stop(p); p.toast('3D home saved', 'cube'); } else p.requestUpdate(); }

function editor(p, d, L) {
  const u = ui3(p), T = [['plan', d.src === 'model' ? 'Model' : 'Rooms'], ['devices', 'Devices'], ['look', 'Look']];
  return html`<section class="v3e glass" aria-label="Edit 3D home"><div class="seg" role="group" aria-label="What to edit">${T.map(([k, n]) => html`<button aria-pressed=${u.tab === k} @click=${() => { u.tab = k; u.mark = null; u.sel = null; if (k !== 'devices') { if (u.room) p.e3?.home(); u.room = null; } p.requestUpdate(); }}><span>${n}</span></button>`)}</div>
    <div class="v3s">${{ plan: d.src === 'model' ? modelTab : planTab, devices: devTab, look: lookTab }[u.tab](p, d, L)}</div>
    <footer><button class="link" @click=${() => stop(p)}>Cancel</button><button class="btn pri" ?disabled=${p.sv3 || p.b3 === 'up'} @click=${() => done(p)}>${p.sv3 ? 'Saving…' : 'Save'}</button></footer></section>`;
}
const srcSeg = (p, d) => html`<div class="seg" role="group" aria-label="Where the 3D home comes from">${[['plan', 'Draw the rooms'], ['model', 'Upload a model']].map(([k, n]) => html`<button aria-pressed=${d.src === k} @click=${() => { const o = { src: k, view: null }; if (k === 'plan' && !d.plan?.length) o.plan = autoPlan(p.home, p.hass.floors || {}); set(p, o); Object.assign(ui3(p), { mark: null, sel: null, floor: null, room: null, vb: null }); }}><span>${n}</span></button>`)}</div>`;
const tg = (l, s, on, f) => html`<div class="row set"><span class="wn2">${l}${s ? html`<small>${s}</small>` : nothing}</span><button class="sw" role="switch" aria-checked=${!!on} aria-label=${l} @click=${f}><i></i></button></div>`;

function planTab(p, d) {
  const u = ui3(p), F = d.plan || [], f = F[u.pf] || F[0], used = new Set(F.flatMap((x) => x.rooms.map((r) => r.a))), left = p.home.areas.filter((a) => !used.has(a.id)), q = u.sel != null ? f?.rooms[u.sel] : null, put = (rooms) => set(p, { plan: F.map((x, i) => (i === u.pf ? { ...x, rooms } : x)) }), upd = (o) => put(f.rooms.map((r, i) => (i === u.sel ? { ...r, ...o } : r)));
  const step = (l, v, k) => html`<div class="stp"><span>${l}</span><button aria-label="${l} smaller" @click=${() => upd({ [k]: Math.max(4, v - 1) })}>${ic('b:minus')}</button><b>${v} ft</b><button aria-label="${l} larger" @click=${() => upd({ [k]: Math.min(80, v + 1) })}>${ic('b:plus')}</button></div>`;
  const add = (a) => { const k = kind(a.name), w = { garage: 22, living: 18, yard: 30, bath: 9, laundry: 8, entry: 9 }[k] || 13, dd = { garage: 20, living: 16, yard: 11, bath: 8, laundry: 8, entry: 9 }[k] || 12, [x, y] = freeSpot(f.rooms, w, dd); put([...f.rooms, { a: a.id, n: a.name, x, y, w, d: dd }]); u.sel = f.rooms.length; u.vb = null; };
  return html`${srcSeg(p, d)}
    ${q ? html`<div class="card in3"><b>${q.n}</b>${step('Width', q.w, 'w')}${step('Depth', q.d, 'd')}<div class="bts"><button class="btn" @click=${() => upd({ w: q.d, d: q.w })}>Turn</button><button class="btn" @click=${() => { put([...f.rooms, { ...q, x: q.x + q.w, y: q.y, w: Math.max(5, Math.round(q.w / 2)), d: Math.max(5, Math.round(q.d / 2)) }]); u.sel = f.rooms.length; u.vb = null; }}>Add a part</button><button class="btn" @click=${() => { u.sel = null; put(f.rooms.filter((r) => r !== q)); }}>Remove</button></div>
      ${F.length > 1 ? html`<div class="bts">${F.map((x, i) => (i === u.pf ? nothing : html`<button class="btn" @click=${() => { set(p, { plan: F.map((y, j) => (j === u.pf ? { ...y, rooms: y.rooms.filter((r) => r !== q) } : j === i ? { ...y, rooms: [...y.rooms, q] } : y)) }); u.pf = i; u.sel = F[i].rooms.length; }}>Move to ${x.name}</button>`))}</div>` : nothing}<p class="fine">For an L-shaped room, add a part and place it against the first.</p></div>`
    : html`<p class="fine">Drag rooms into place and pull a corner to resize. One square is 5 feet.</p>`}
    ${left.length ? html`<h2>Not placed yet</h2><div class="chs">${left.map((a) => html`<button class="btn" @click=${() => add(a)}>${ic('b:plus')}${a.name}</button>`)}</div>` : nothing}
    <h2>Floors</h2><div class="list in">${F.map((x, i) => html`<div class="row set"><input class="nm" aria-label="Floor name" .value=${x.name} maxlength="24" @change=${(e) => set(p, { plan: F.map((y, j) => (j === i ? { ...y, name: e.target.value.trim() || y.name } : y)) })}><button class="btn" aria-pressed=${u.pf === i} @click=${() => { u.pf = i; u.sel = null; u.vb = null; p.requestUpdate(); }}>${u.pf === i ? 'Editing' : 'Edit'}</button>${F.length > 1 && !x.rooms.length ? html`<button class="ib" aria-label="Remove ${x.name}" @click=${() => { u.pf = 0; u.vb = null; set(p, { plan: F.filter((_, j) => j !== i) }); }}>${ic('b:trash')}</button>` : nothing}</div>`)}</div>
    <div class="bts"><button class="btn" @click=${() => { set(p, { plan: [...F, { name: ['Main floor', 'Upstairs', 'Third floor'][F.length] || `Floor ${F.length + 1}`, rooms: [] }] }); u.pf = F.length; u.sel = null; u.vb = null; }}>Add a floor</button><button class="btn" @click=${() => { set(p, { plan: autoPlan(p.home, p.hass.floors || {}) }); u.pf = 0; u.sel = null; u.vb = null; }}>Arrange for me</button></div>
    <h2>Trace a floor plan</h2>${f?.img ? html`<div class="rg"><label>Picture width <b>${f.img.w} ft</b><input type="range" min="15" max="150" .value=${String(f.img.w)} @input=${(e) => { u.vb = null; set(p, { plan: F.map((x, i) => (i === u.pf ? { ...x, img: { ...x.img, w: +e.target.value } } : x)) }); }}></label></div><p class="fine">Set the width so one square matches 5 feet on the plan.</p><button class="link" @click=${() => set(p, { plan: F.map((x, i) => (i === u.pf ? { ...x, img: null } : x)) })}>Remove picture</button>` : html`<label class="btn fl5">${ic('b:image')}${p.b3 === 'img' ? 'Adding…' : 'Add a picture'}<input class="vh" type="file" accept="image/*" @change=${(e) => trace(p, e)}></label><p class="fine">A photo or scan of the plan shows behind the grid while you draw. Only you see it.</p>`}`;
}
async function trace(p, e) { const f = e.target.files[0]; e.target.value = ''; if (!f) return; p.b3 = 'img'; p.requestUpdate(); const url = await uploadPhoto(p, f); p.b3 = null; if (url && p.v3d) { const im = new Image(); im.src = p.url(url); await im.decode().catch(() => 0); const u = ui3(p), F = p.v3d.plan, R = F[u.pf].rooms, x = R.length ? Math.min(...R.map((r) => r.x)) : 0, y = R.length ? Math.min(...R.map((r) => r.y)) : 0; u.vb = null; set(p, { plan: F.map((v, i) => (i === u.pf ? { ...v, img: { u: url, x, y, w: 50, r: im.naturalWidth ? im.naturalHeight / im.naturalWidth : .7 } } : v)) }); } p.requestUpdate(); }

const LV = ['Main floor', 'Upstairs', 'Third floor'];
function modelTab(p, d) {
  const L = d.levels || [], lv = (i, o) => set(p, { levels: L.map((x, j) => (j === i ? { ...x, ...o } : x)) }), turned = d.turn || 0, left = p.home.areas.filter((a) => !d.marks?.[a.id]), u = ui3(p);
  const pickB = (l, c) => html`<label class="btn ${c}">${ic('b:upload-simple')}${l}<input class="vh" type="file" accept=".glb,model/gltf-binary" ?disabled=${!!p.b3} @change=${(e) => upload(p, e)}></label>`;
  if (!d.model) return html`${srcSeg(p, d)}<div class="up3">${ic('cube')}<b>Add a 3D model of this home</b><p>A <b>.glb</b> file, up to 80 MB. Scanning apps and design programs can export one.</p>${pickB('Choose file', 'pri')}</div>`;
  const rot = (v) => { const a = (v - turned) * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), r = ([x, y, z]) => [+(x * c + z * s).toFixed(2), y, +(-x * s + z * c).toFixed(2)], m = (o) => Object.fromEntries(Object.entries(o || {}).map(([k, x]) => [k, { ...x, at: r(x.at) }])); set(p, { turn: v, marks: m(d.marks), mpins: m(d.mpins), view: null }); };
  return html`${srcSeg(p, d)}<div class="card in3"><b>${d.model.name}</b><p class="fine">${d.model.size < 1e6 ? Math.ceil(d.model.size / 1024) + ' KB' : (d.model.size / 1048576).toFixed(1) + ' MB'}${d.model.tri ? `, ${d.model.tri > 9e5 ? (d.model.tri / 1e6).toFixed(1) + ' million' : d.model.tri.toLocaleString()} triangles` : ''}</p>${d.model.size > 3e7 || d.model.tri > 12e5 ? html`<p class="fine miss">This is a heavy model. Wall tablets may be slow with it. A simpler export will feel better.</p>` : nothing}${pickB('Replace', '')}</div>
    <h2>Rooms</h2><p class="fine">${left.length ? 'Show where each room is, and its devices gather there.' : 'Every room is marked. Drag devices to exact spots under Devices.'}</p>${left.length ? html`<button class="btn wideb pri" @click=${() => { u.mark = { room: left[0].id, name: left[0].name, next: true }; p.requestUpdate(); }}>Mark ${left.length === p.home.areas.length ? 'the rooms' : `${left.length} more`}</button>` : nothing}
    <div class="chs">${p.home.areas.filter((a) => d.marks?.[a.id]).map((a) => html`<button class="btn" @click=${() => { u.mark = { room: a.id, name: a.name }; p.requestUpdate(); }}>${ic('b:push-pin')}${a.name}</button>`)}</div>
    <h2>Floors</h2><p class="fine">If the model has a roof or ceilings, lower the cut until you can see inside. A basement counts as a floor too.</p>${(L.length ? L : [{ name: 'Main floor', lo: 0, hi: 1 }]).map((x, i) => html`<div class="card in3"><input class="nm" aria-label="Floor name" .value=${x.name} maxlength="24" @change=${(e) => (L.length ? lv(i, { name: e.target.value.trim() || x.name }) : set(p, { levels: [{ ...x, name: e.target.value.trim() || x.name }] }))}><div class="rg"><label>Cut at <b>${Math.round(x.hi * 100)}%</b><input type="range" min="5" max="100" .value=${String(Math.round(x.hi * 100))} @input=${(e) => { const hi = +e.target.value / 100; if (L.length > 1 && u.floor !== i) u.floor = i; if (L.length) set(p, { levels: L.map((y, j) => (j === i ? { ...y, hi, lo: Math.min(y.lo, hi - .03) } : y)) }); else set(p, { levels: [{ ...x, hi }] }); }}></label>${L.length > 1 && i ? html`<label>Starts at <b>${Math.round(x.lo * 100)}%</b><input type="range" min="0" max="95" .value=${String(Math.round(x.lo * 100))} @input=${(e) => { u.floor = i; lv(i, { lo: Math.min(+e.target.value / 100, x.hi - .03) }); }}></label>` : nothing}</div>${L.length > 1 ? html`<button class="link" @click=${() => { u.floor = null; set(p, { levels: L.filter((_, j) => j !== i) }); }}>Remove</button>` : nothing}</div>`)}
    <button class="btn" @click=${() => { const b = L.length ? L : [{ name: LV[0], lo: 0, hi: .5 }], t = b.at(-1); const lo = Math.min(.9, t.hi >= 1 ? .5 : t.hi); set(p, { levels: [...b.slice(0, -1), { ...t, hi: Math.min(t.hi, lo) }, { name: LV[b.length] || `Floor ${b.length + 1}`, lo, hi: 1 }] }); u.floor = b.length; }}>Add a floor</button>
    <h2>Direction</h2><div class="rg"><label>Turn <b>${turned}°</b><input type="range" min="-180" max="180" step="5" .value=${String(turned)} @input=${(e) => rot(+e.target.value)}></label></div>`;
}
const WHY = { not_glb: 'That isn’t a .glb file. Export the model again and choose GLB.', old_glb: 'That file uses an old format. Export it again as GLB, version 2.', cut_short: 'The file arrived incomplete. Try the upload again.', too_large: 'That file is over 80 MB. Export a smaller or simplified version.', disk: 'The hub couldn’t save the file. Check its free space.', admin: 'Only an admin can add a model.', read: 'That model couldn’t be opened. Try exporting it again as GLB.' };
async function upload(p, e) {
  const f = e.target.files[0]; e.target.value = ''; if (!f || !p.e3) return; const bad = (k) => { p.b3 = null; p.toast(WHY[k] || 'The upload didn’t finish. Check the connection and try again.', 'warning-circle', true); p._m3 = null; p.requestUpdate(); };
  if (f.size > 80 * 1048576) return bad('too_large'); const b = await f.arrayBuffer(); if (new TextDecoder().decode(b.slice(0, 4)) !== 'glTF') return bad('not_glb');
  p.b3 = 'read'; p.requestUpdate(); let info; try { info = await p.e3.setModel(b.slice(0)); p.e3.home(true); } catch (x) { console.warn('Faraday 3D', x); p._k3 = null; return bad('read'); }
  p.b3 = 'up'; p.requestUpdate(); let r; try { const q = await p.hass.fetchWithAuth('/api/faraday/model', { method: 'POST', headers: { 'Content-Type': 'model/gltf-binary' }, body: f }); r = await q.json(); if (!q.ok) return bad(r.error); } catch { return bad(); }
  if (!p.v3d) { p.b3 = null; p._m3 = p._k3 = null; p.requestUpdate(); return; } p._buf3 = { id: r.id, b }; p.b3 = null; p._m3 = r.id; p._k3 = null; const keep = p.v3d.model?.name === f.name; set(p, { model: { id: r.id, name: f.name.slice(0, 60), size: f.size, tri: info.tri }, view: null, ...(keep ? {} : { marks: {}, mpins: {}, levels: (info.levels || []).map((l, i) => ({ name: LV[i] || `Floor ${i + 1}`, ...l })), turn: 0 }) }); ui3(p).floor = info.levels?.length > 1 ? 0 : null; p.toast(info.levels?.length > 1 ? `Model added. ${info.levels.length} floors found` : 'Model added', 'cube'); p.requestUpdate();
}

function devTab(p, d) {
  const u = ui3(p), R = roomsOf(p, d), sel = R.find((r) => r.id === u.room), own = d.src === 'model' ? d.mpins : d.pins, key = d.src === 'model' ? 'mpins' : 'pins';
  if (!R.length) return html`<p class="fine">${d.src === 'model' ? 'Mark the rooms first, under Model.' : 'Add rooms first, under Rooms.'}</p>`;
  if (!sel) return html`<p class="fine">Choose a room, then drag its devices where they really are.</p><div class="list in">${R.map((r) => html`<button class="row set" @click=${() => enter(p, r.id)}><span class="wi">${ic(r.a.icon)}</span><span class="wn2">${r.a.name}</span><span class="wv">${plural(devicesIn(p, d, r.a).length, 'device')}</span>${ic('b:caret-right', 'cr')}</button>`)}</div>`;
  const all = devicesIn(p, d, sel.a, true), vis = new Set(devicesIn(p, d, sel.a)), flip = (i) => { const on = vis.has(i), n = NOT.has(dom(i)); set(p, n ? { show: on ? d.show.filter((x) => x !== i) : [...(d.show || []), i] } : { hide: on ? [...(d.hide || []), i] : d.hide.filter((x) => x !== i) }); };
  return html`<button class="back" @click=${() => leave(p)}>${ic('b:caret-left')}<span>Rooms</span></button><h2>${sel.a.name}</h2><p class="fine">Drag a device in the 3D view to move it. Switch off anything that’s clutter.</p>
    <div class="list in">${all.map((i) => html`<div class="row set"><span class="wi">${ic(M.entIcon(p.st(i)))}</span><span class="wn2">${p.name(i, sel.id)}${own?.[i] ? html`<small><button class="link" @click=${() => { const o = { ...own }; delete o[i]; set(p, { [key]: o }); }}>Back to automatic spot</button></small>` : nothing}</span>${d.src === 'model' && vis.has(i) ? html`<button class="ib" aria-label="Place ${p.name(i)}" @click=${() => { u.mark = { dev: i, name: p.name(i, sel.id) }; p.requestUpdate(); }}>${ic('b:push-pin')}</button>` : nothing}<button class="sw" role="switch" aria-checked=${vis.has(i)} aria-label="Show ${p.name(i)}" @click=${() => flip(i)}><i></i></button></div>`)}</div>`;
}
function lookTab(p, d, L) {
  const seg = (l, o, k) => html`<h2>${l}</h2><div class="seg" role="group" aria-label=${l}>${o.map(([v, n]) => html`<button aria-pressed=${L[k] === v} @click=${() => setLook(p, { [k]: v })}><span>${n}</span></button>`)}</div>`;
  return html`<h2>Opening view</h2><p class="fine">Turn and zoom the home how you like it, then keep that view.</p><div class="bts"><button class="btn" @click=${() => { set(p, { view: p.e3.view() }); p.toast('That’s the opening view now', 'check-circle'); }}>Use this view</button>${d.view ? html`<button class="btn" @click=${() => { set(p, { view: null }); setTimeout(() => p.e3?.home(), 40); }}>Automatic</button>` : nothing}</div>
    ${d.src === 'plan' ? html`${seg('Walls', [['glass', 'Glass'], ['clay', 'Solid']], 'walls')}${seg('Wall height', [[false, 'Low'], [true, 'Full']], 'tall')}` : nothing}
    <div class="list in gap">${d.src === 'plan' ? tg('Furniture', 'Makes each room easy to recognize.', L.furnish, () => setLook(p, { furnish: !L.furnish })) : nothing}${tg('Show device names', 'Under each icon.', L.names, () => setLook(p, { names: !L.names }))}${tg('Always show every device', 'Instead of only when you go into a room.', L.all, () => setLook(p, { all: !L.all }))}${tg('Turn slowly when idle', 'Nice on a wall screen. Uses more power.', L.spin, () => setLook(p, { spin: !L.spin }))}</div>`;
}

// ---- Floor plan drawing ------------------------------------------------------------------------------
function planner(p, d) {
  const u = ui3(p), F = d.plan || [], f = F[u.pf] || { rooms: [] }, R = f.rooms, im = f.img; if (!u.vb) { let a = Math.min(...R.map((r) => r.x), im ? im.x : 1e9), b = Math.max(...R.map((r) => r.x + r.w), im ? im.x + im.w : -1e9), c = Math.min(...R.map((r) => r.y), im ? im.y : 1e9), e = Math.max(...R.map((r) => r.y + r.d), im ? im.y + im.w * im.r : -1e9); if (a > b) { a = c = 0; b = 40; e = 30; } u.vb = [a - 6, c - 6, b - a + 12, e - c + 12]; } const [vx, vy, vw, vh] = u.vb;
  const mv = (i, o) => { const rooms = R.map((r, j) => (j === i ? { ...r, ...o } : r)); set(p, { plan: F.map((x, j) => (j === u.pf ? { ...x, rooms } : x)) }); };
  const pt = (e) => { const m = p.renderRoot.querySelector('.pl svg').getScreenCTM().inverse(); return new DOMPoint(e.clientX, e.clientY).matrixTransform(m); };
  const dn = (e, i, how) => { if (e.button) return; e.stopPropagation(); e.preventDefault(); const q = pt(e), r = R[i], id = e.pointerId; u.sel = i; p._pl3 = { how }; p.requestUpdate(); const m = (v) => { if (v.pointerId !== id) return; const n = pt(v), dx = Math.round(n.x - q.x), dy = Math.round(n.y - q.y); const o = how === 'size' ? { w: Math.max(4, Math.min(80, r.w + dx)), d: Math.max(4, Math.min(80, r.d + dy)) } : { x: r.x + dx, y: r.y + dy }; const c = p.v3d.plan[u.pf].rooms[i]; if (Object.keys(o).some((k) => c[k] !== o[k])) { const rooms = p.v3d.plan[u.pf].rooms.map((z, j) => (j === i ? { ...z, ...o } : z)); set(p, { plan: p.v3d.plan.map((x, j) => (j === u.pf ? { ...x, rooms } : x)) }); } }, x = (v) => { if (v.pointerId !== id) return; window.removeEventListener('pointermove', m); window.removeEventListener('pointerup', x); window.removeEventListener('pointercancel', x); p._pl3 = null; p.requestUpdate(); }; window.addEventListener('pointermove', m); window.addEventListener('pointerup', x); window.addEventListener('pointercancel', x); };
  const kd = (e, i) => { const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); u.sel = i; return p.requestUpdate(); } if (!m) return; e.preventDefault(); u.sel = i; const r = R[i]; mv(i, e.shiftKey ? { w: Math.max(4, r.w + m[0]), d: Math.max(4, r.d + m[1]) } : { x: r.x + m[0], y: r.y + m[1] }); };
  const hs = Math.max(1.1, vw / 34);
  return html`<div class="pl" @pointerdown=${() => { if (u.sel != null) { u.sel = null; p.requestUpdate(); } }}><svg viewBox="${vx} ${vy} ${vw} ${vh}" preserveAspectRatio="xMidYMid meet" role="group" aria-label="Floor plan of ${f.name}"><defs><pattern id="g5" width="5" height="5" patternUnits="userSpaceOnUse"><path d="M5 0H0V5" fill="none" stroke="rgba(255,255,255,.15)" stroke-width=".08"/></pattern></defs><rect x=${vx - 200} y=${vy - 200} width=${vw + 400} height=${vh + 400} fill="url(#g5)"/>${im ? svg`<image href=${p.url(im.u)} x=${im.x} y=${im.y} width=${im.w} height=${im.w * im.r} opacity=".62"/>` : nothing}
    ${R.map((r, i) => { const on = u.sel === i, over = clash(R, r, i), fs = Math.max(.9, Math.min(1.7, r.w / Math.max(5, r.n.length) * 1.5)); return svg`<g class="rm3 ${on ? 'on' : ''} ${over ? 'bad' : ''} ${im ? 'th' : ''}" tabindex="0" role="button" aria-pressed=${on} aria-label="${r.n} ${r.w} × ${r.d} ft. Arrow keys move, shift and arrows resize." @pointerdown=${(e) => dn(e, i, 'move')} @keydown=${(e) => kd(e, i)}><rect x=${r.x} y=${r.y} width=${r.w} height=${r.d} rx=".35"/><text x=${r.x + r.w / 2} y=${r.y + r.d / 2 + (r.d > 5 ? -.1 : fs * .35)} font-size=${fs}>${r.n}</text>${r.d > 5 ? svg`<text class="dm" x=${r.x + r.w / 2} y=${r.y + r.d / 2 + fs * 1.05} font-size=${Math.max(.8, fs * .72)}>${r.w} × ${r.d} ft</text>` : nothing}${on ? svg`<circle class="hd3" cx=${r.x + r.w} cy=${r.y + r.d} r=${hs} @pointerdown=${(e) => dn(e, i, 'size')}/>` : nothing}</g>`; })}</svg></div>`;
}
export { cap };
