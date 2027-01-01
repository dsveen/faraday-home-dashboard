import { LitElement, html, svg, nothing } from 'lit';
import ICONS from './icons.gen.js';
import { kelvin } from './model.js';
import * as CAM from './cam.js';

export const ic = (n, c = '') => svg`<svg class="ic ${c}" viewBox="0 0 256 256" aria-hidden="true"><path d=${ICONS[n] || ICONS['info']}/></svg>`;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const fire = (el, t, detail) => el.dispatchEvent(new CustomEvent(t, { detail, bubbles: true }));
class W extends LitElement { createRenderRoot() { return this; } }

// A thick glass column (or bar) that fills as you drag it.
class Slider extends W {
  static properties = { value: { type: Number }, min: { type: Number }, max: { type: Number }, step: { type: Number }, vertical: { type: Boolean }, label: {}, icon: {}, color: {}, unit: {}, track: {}, invert: { type: Boolean }, disabled: { type: Boolean }, d: { state: true } };
  constructor() { super(); this.min = 0; this.max = 100; this.step = 1; this.value = 0; this.unit = '%'; }
  willUpdate(c) { if (c.has('value') && this.hold && Date.now() > this.hold) this.d = undefined; }
  get v() { return this.d ?? this.value ?? 0; }
  at(e) { const b = this.firstElementChild.getBoundingClientRect(); let f = this.vertical ? 1 - (e.clientY - b.top) / b.height : (e.clientX - b.left) / b.width; if (this.invert) f = 1 - f; return clamp(Math.round((this.min + f * (this.max - this.min)) / this.step) * this.step, this.min, this.max); }
  down(e) { if (this.disabled || e.button) return; e.currentTarget.setPointerCapture(e.pointerId); this.act = true; this.d = this.at(e); fire(this, 'slide', this.d); }
  move(e) { if (!this.act) return; const v = this.at(e); if (v !== this.d) { this.d = v; fire(this, 'slide', v); } }
  up(e) { if (!this.act) return; this.act = false; this.commit(this.d); }
  commit(v) { this.d = v; clearTimeout(this.t); this.t = setTimeout(() => { this.d = undefined; }, 3500); fire(this, 'set', v); }
  key(e) { const s = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 10, PageDown: -10 }[e.key]; if (e.key === 'Home') { e.preventDefault(); return this.commit(this.min); } if (e.key === 'End') { e.preventDefault(); return this.commit(this.max); } if (!s) return; e.preventDefault(); this.commit(clamp(this.v + s * Math.max(this.step, (this.max - this.min) / 20), this.min, this.max)); }
  disconnectedCallback() { super.disconnectedCallback(); clearTimeout(this.t); }
  render() {
    let f = (this.v - this.min) / (this.max - this.min || 1); if (this.invert) f = 1 - f;
    const txt = `${Math.round(this.v)}${this.unit}`;
    return html`<div class="sl ${this.vertical ? 'v' : 'h'} ${this.track ? 'tr' : ''}" role="slider" tabindex=${this.disabled ? -1 : 0} aria-label=${this.label || ''} aria-orientation=${this.vertical ? 'vertical' : 'horizontal'} aria-valuemin=${this.min} aria-valuemax=${this.max} aria-valuenow=${Math.round(this.v)} aria-valuetext=${txt} aria-disabled=${!!this.disabled}
      style="--f:${f};${this.color ? `--c:${this.color};` : ''}${this.track ? `--tr:${this.track}` : ''}" @pointerdown=${this.down} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.up} @keydown=${this.key}>
      <i class="fl"></i>${this.track ? html`<i class="kn"></i>` : nothing}${this.icon ? html`<span class="sic">${ic(this.icon)}</span>` : nothing}</div>`;
  }
}
customElements.get('fd-slider') || customElements.define('fd-slider', Slider);

// Thermostat ring. One handle, or two for heat/cool ranges.
class Dial extends W {
  static properties = { lo: { type: Number }, hi: { type: Number }, cur: { type: Number }, min: { type: Number }, max: { type: Number }, step: { type: Number }, mode: {}, action: {}, unit: {}, label: {}, off: { type: Boolean }, small: { type: Boolean }, d: { state: true } };
  constructor() { super(); this.min = 45; this.max = 95; this.step = 1; }
  get vals() { return this.d || (this.hi != null && !isNaN(this.hi) ? [this.lo, this.hi] : [this.lo]); }
  ang(v) { return 135 + 270 * clamp((v - this.min) / (this.max - this.min || 1), 0, 1); }
  pt(a, r) { const q = a * Math.PI / 180; return [150 + Math.cos(q) * r, 150 + Math.sin(q) * r]; }
  arc(a, b, r) { if (b < a) [a, b] = [b, a]; const [x, y] = this.pt(a, r), [X, Y] = this.pt(b, r); return `M${x} ${y}A${r} ${r} 0 ${b - a > 180 ? 1 : 0} 1 ${X} ${Y}`; }
  at(e) { const b = this.querySelector('svg').getBoundingClientRect(); const x = e.clientX - b.left - b.width / 2, y = e.clientY - b.top - b.height / 2; let a = Math.atan2(y, x) * 180 / Math.PI; if (a < 90) a += 360; a = clamp(a, 135, 405); return { v: this.snap(this.min + (a - 135) / 270 * (this.max - this.min)), r: Math.hypot(x, y) / b.width * 300 }; }
  snap(v) { return +(Math.round(v / this.step) * this.step).toFixed(2); }
  down(e) { if (this.off || this.small || e.button) return; const p = this.at(e); if (p.r < 92) return; const v = [...this.vals]; this.k = v.length > 1 && Math.abs(v[1] - p.v) < Math.abs(v[0] - p.v) ? 1 : 0; e.currentTarget.setPointerCapture(e.pointerId); this.act = true; this.put(p.v); }
  put(x) { const v = [...this.vals]; v[this.k] = x; if (v.length > 1) { if (this.k === 0) v[0] = Math.min(v[0], v[1] - 2); else v[1] = Math.max(v[1], v[0] + 2); } this.d = v; }
  move(e) { if (this.act) this.put(this.at(e).v); }
  up() { if (!this.act) return; this.act = false; this.commit(); }
  nudge(k, s) { this.k = k; this.put(clamp(this.snap(this.vals[k] + s * this.step), this.min, this.max)); clearTimeout(this.q); this.q = setTimeout(() => this.commit(), 500); }
  commit() { fire(this, 'set', this.d); clearTimeout(this.t); this.t = setTimeout(() => { this.d = undefined; }, 4000); }
  disconnectedCallback() { super.disconnectedCallback(); clearTimeout(this.t); clearTimeout(this.q); }
  render() {
    const v = this.vals, two = v.length > 1, has = v[0] != null && !isNaN(v[0]) && !this.off, cur = isNaN(this.cur) ? null : this.cur;
    const f = (x) => (x == null || isNaN(x) ? '––' : Number.isInteger(+x) ? x : (+x).toFixed(1));
    const a0 = has ? this.ang(v[0]) : 135, a1 = two ? this.ang(v[1]) : cur != null ? this.ang(cur) : a0;
    const doing = { heating: 'Heating', cooling: 'Cooling', drying: 'Drying', fan: 'Fan on', preheating: 'Heating', defrosting: 'Defrosting' }[this.action];
    return html`<div class="dial ${this.mode || ''} ${this.action || ''} ${this.off ? 'off' : ''}">
      <svg viewBox="0 0 300 300" role="img" aria-label="${this.label || 'Thermostat'}: ${this.off ? 'off' : `set to ${v.map(f).join(' to ')}`}, currently ${f(cur)}" @pointerdown=${this.down} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.up}>
        <path class="t0" d=${this.arc(135, 405, 128)}/>
        ${has ? svg`<path class="t1" d=${this.arc(a0, a1, 128)}/>` : nothing}
        ${cur != null ? svg`<circle class="cu" cx=${this.pt(this.ang(cur), 128)[0]} cy=${this.pt(this.ang(cur), 128)[1]} r="4.5"/>` : nothing}
        ${has ? v.map((x, i) => svg`<circle class="hn ${two ? (i ? 'cool' : 'heat') : ''}" cx=${this.pt(this.ang(x), 128)[0]} cy=${this.pt(this.ang(x), 128)[1]} r="13"/>`) : nothing}
      </svg>
      <div class="dc"><span class="ds">${this.off ? 'Off' : doing || (cur != null ? 'Set to' : '')}</span>
        <b class=${two ? 'two' : ''}>${this.off ? `${f(cur)}°` : two ? `${f(v[0])}–${f(v[1])}°` : `${f(v[0])}°`}</b>
        <span class="ds">${this.off ? 'inside now' : cur != null ? `${f(cur)}° inside` : ''}</span></div>
      ${this.off || !has ? nothing : html`<div class="db">${v.map((x, k) => html`<span class="nb ${two ? (k ? 'cool' : 'heat') : ''}"><button @click=${() => this.nudge(k, -1)} aria-label="${two ? (k ? 'Cool to' : 'Heat to') : 'Temperature'} down">${ic('b:minus')}</button><button @click=${() => this.nudge(k, 1)} aria-label="${two ? (k ? 'Cool to' : 'Heat to') : 'Temperature'} up">${ic('b:plus')}</button></span>`)}</div>`}
    </div>`;
  }
}
customElements.get('fd-dial') || customElements.define('fd-dial', Dial);

// Hue and saturation disc.
class Wheel extends W {
  static properties = { h: { type: Number }, s: { type: Number }, d: { state: true } };
  get p() { return this.d || [this.h || 0, this.s || 0]; }
  at(e) { const b = this.firstElementChild.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 2 - 1, y = (e.clientY - b.top) / b.height * 2 - 1; return [Math.round((Math.atan2(y, x) * 180 / Math.PI + 360) % 360), Math.round(clamp(Math.hypot(x, y) / .94, 0, 1) * 100)]; }
  down(e) { e.currentTarget.setPointerCapture(e.pointerId); this.act = true; this.d = this.at(e); }
  move(e) { if (this.act) { this.d = this.at(e); const n = Date.now(); if (n - (this.l || 0) > 350) { this.l = n; fire(this, 'set', this.d); } } }
  up() { if (!this.act) return; this.act = false; fire(this, 'set', this.d); clearTimeout(this.t); this.t = setTimeout(() => { this.d = undefined; }, 3500); }
  key(e) { const [h, s] = this.p, m = { ArrowRight: [10, 0], ArrowLeft: [-10, 0], ArrowUp: [0, 10], ArrowDown: [0, -10] }[e.key]; if (!m) return; e.preventDefault(); this.d = [(h + m[0] + 360) % 360, clamp(s + m[1], 0, 100)]; fire(this, 'set', this.d); }
  render() { const [h, s] = this.p, a = h * Math.PI / 180, r = s / 100 * 47; return html`<div class="wheel" tabindex="0" role="slider" aria-label="Color. Left and right change hue, up and down change strength" aria-valuemin="0" aria-valuemax="360" aria-valuenow=${h} aria-valuetext="Hue ${h}, ${s}% strength" @pointerdown=${this.down} @pointermove=${this.move} @pointerup=${this.up} @pointercancel=${this.up} @keydown=${this.key}><i style="left:${50 + Math.cos(a) * r}%;top:${50 + Math.sin(a) * r}%;background:hsl(${h} 100% ${100 - s / 2}%)"></i></div>`; }
}
customElements.get('fd-wheel') || customElements.define('fd-wheel', Wheel);

// For things you never want to do by accident: unlock, open the garage, disarm.
class Hold extends W {
  static properties = { label: {}, icon: {}, tone: {}, compact: { type: Boolean }, h: { state: true }, done: { state: true } };
  start(e) { if (e.type === 'keydown' && (e.repeat || ![' ', 'Enter'].includes(e.key))) return; if (e.button) return; e.preventDefault(); this.h = true; this.done = false; this.t = setTimeout(() => { this.h = false; this.done = true; navigator.vibrate?.(12); fire(this, 'held'); setTimeout(() => { this.done = false; }, 1400); }, 750); }
  stop() { if (!this.h) return; clearTimeout(this.t); this.h = false; this.hint = true; this.requestUpdate(); clearTimeout(this.u); this.u = setTimeout(() => { this.hint = false; this.requestUpdate(); }, 1600); }
  disconnectedCallback() { super.disconnectedCallback(); clearTimeout(this.t); clearTimeout(this.u); }
  render() { return html`<button class="btn hold ${this.tone || ''} ${this.h ? 'go' : ''} ${this.done ? 'ok' : ''}" aria-label="${this.label}. Press and hold." @pointerdown=${this.start} @pointerup=${this.stop} @pointerleave=${this.stop} @pointercancel=${this.stop} @keydown=${this.start} @keyup=${this.stop} @contextmenu=${(e) => e.preventDefault()}><i></i><span>${this.done ? ic('b:check') : this.icon ? ic(this.icon) : nothing}<em>${this.hint ? 'Keep holding' : this.h && !this.compact ? 'Keep holding…' : this.label}</em></span></button>`; }
}
customElements.get('fd-hold') || customElements.define('fd-hold', Hold);

// Camera: a still that refreshes itself, or the live stream. Until there is a picture from right now, the last one is shown and labeled as old.
const SLOW = 15e3, STALE = 25e3, EVERY = 1e4;
class Cam extends W {
  static properties = { hass: { attribute: false }, id: {}, live: { type: Boolean }, src: { state: true }, bad: { state: true }, on: { state: true }, now: { state: true } };
  connectedCallback() { super.connectedCallback(); this.io = new IntersectionObserver(([e]) => { this.vis = e.isIntersecting; if (this.vis && !this.busy) this.tick(); }); this.io.observe(this); }
  disconnectedCallback() { super.disconnectedCallback(); this.io.disconnect(); this.stop(); this.src = undefined; this.on = false; }
  stop() { clearTimeout(this.t); clearInterval(this.look); this.look = 0; this.ab?.abort(); this.ab = null; this.busy = false; if (this.blob) { const u = this.blob; this.blob = null; setTimeout(() => URL.revokeObjectURL(u), 4000); } }
  get st() { return this.hass?.states[this.id]; }
  url(live) { const a = this.st?.attributes; if (!a || this.st.state === 'unavailable') return; const u = (p) => (this.hass.hassUrl ? this.hass.hassUrl(p) : p); if (live && a.access_token && !a.faraday_demo) return u(`/api/camera_proxy_stream/${this.id}?token=${a.access_token}`); const p = a.entity_picture; if (!p) return; return p.startsWith('data:') ? p : u(p) + (p.includes('?') ? '&' : '?') + `_t=${Date.now()}`; }
  willUpdate(c) { if (c.has('id') || c.has('live')) { this.stop(); this.src = undefined; this.on = false; this.bad = false; this.at = 0; } const gone = this.st?.state === 'unavailable'; if (gone !== this.gone) { this.gone = gone; if (gone) { this.stop(); this.on = false; this.bad = true; this.src = undefined; } } }
  updated(c) { if (c.has('id') || c.has('live')) { const id = this.id; CAM.recall(id).then(() => { if (this.id === id) { this.requestUpdate(); this.tick(); } }); } else if (this._g !== this.gone) this.tick(); this._g = this.gone; }
  next(ms) { clearTimeout(this.t); if (this.isConnected) this.t = setTimeout(() => this.tick(), ms); }
  got() { this.at = Date.now(); this.on = true; this.bad = false; }
  tick() {
    clearTimeout(this.t); if (!this.isConnected || this.busy) return; this.now = Date.now(); const seen = CAM.last(this.id)?.at || 0; // a camera further down the page still saves a picture now and then
    if (!this.vis && !this.live && Date.now() - seen < 36e5 || document.hidden) return this.next(this.live ? 2000 : EVERY);
    if (this.live) return this.stream(); if (this.on && Date.now() - this.at > STALE) this.on = false; const s = this.url(); if (!s) { this.bad = true; this.on = false; return this.next(EVERY); } this.still(s);
  }
  async still(s) {
    const id = this.id, ab = (this.ab = new AbortController()), k = setTimeout(() => ab.abort(), SLOW); this.busy = true; let ok = false;
    try { if (s.startsWith('data:')) { const i = new Image(); i.src = s; await i.decode(); if (this.ab !== ab) return; this.src = s; CAM.keep(id, i); } else { const r = await fetch(s, { signal: ab.signal, cache: 'no-store' }); if (!r.ok) throw 0; const b = await r.blob(); if (!b.type.startsWith('image/') || !b.size) throw 0; const u = URL.createObjectURL(b), i = new Image(); i.src = u; try { await i.decode(); } catch (e) { URL.revokeObjectURL(u); throw e; } if (this.ab !== ab) { URL.revokeObjectURL(u); return; } const o = this.blob; this.blob = this.src = u; if (o) setTimeout(() => URL.revokeObjectURL(o), 1500); CAM.keep(id, b); } ok = true; } catch { /* below */ }
    clearTimeout(k); if (this.ab !== ab) return; this.ab = null; this.busy = false; if (ok) this.got(); else { this.bad = true; if (Date.now() - (this.at || 0) > STALE) this.on = false; } this.next(ok ? EVERY : 5000);
  }
  // A live stream never finishes loading, so watch for its first frame instead.
  stream() {
    const s = this.url(true); if (!s) { this.bad = true; this.on = false; return this.next(5000); } const id = this.id, t0 = Date.now(); this.busy = true; this.src = s; clearInterval(this.look);
    this.look = setInterval(() => { const i = this.querySelector('img.nw9'); if (!i || this.id !== id) return; if (i.naturalWidth) { if (!this.on) this.got(); this.moving(i, id); } else if (Date.now() - t0 > SLOW) this.lost(); }, 300);
  }
  // When a feed dies the browser leaves its last frame up, looking live. If nothing at all changes for a while, ask the camera for a picture before trusting it.
  moving(i, id) {
    const n = Date.now(); if (i.src.startsWith('data:') || n - (this.sm || 0) < 2000) { if (i.src.startsWith('data:')) CAM.keep(id, i); return; } this.sm = n; let h = 0;
    try { const c = (this.cv ??= Object.assign(document.createElement('canvas'), { width: 48, height: 27 })), x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(i, 0, 0, 48, 27); const d = x.getImageData(0, 0, 48, 27).data; for (let k = 0; k < d.length; k += 4) h = (h * 31 + d[k] * 7 + d[k + 1] * 3 + d[k + 2]) | 0; } catch { return; }
    if (h !== this.fr) { this.fr = h; this.at = n; CAM.keep(id, i); } else if (n - this.at > 8000 && !this.ask && n - (this.ok || 0) > 20e3) this.probe(id);
  }
  async probe(id) {
    const u = this.url(), ab = new AbortController(), k = setTimeout(() => ab.abort(), 8000); this.ask = true; let ok = false;
    try { if (u) { const r = await fetch(u, { signal: ab.signal, cache: 'no-store' }), b = await r.blob(); ok = r.ok && b.size > 0 && b.type.startsWith('image/'); } } catch { /* not there */ }
    clearTimeout(k); this.ask = false; if (!this.live || this.id !== id || !this.look) return; if (!ok) return this.lost(); this.ok = Date.now(); this.src = this.url(true) + `&_r=${this.ok}`; // the camera is fine, so pick the feed up again
  }
  lost() { if (!this.live) return; clearInterval(this.look); this.look = 0; this.busy = false; this.on = false; this.bad = true; this.src = undefined; this.next(5000); }
  render() {
    const old = this.on ? null : CAM.last(this.id), off = this.gone || this.bad, word = off ? 'Offline' : 'Connecting';
    return html`${this.src ? html`<img class="nw9 ${this.on ? '' : 'wt9'}" src=${this.src} alt="" @error=${() => this.lost()}>` : nothing}${this.on ? nothing : old?.url ? html`<img class="ol9" src=${old.url} alt="Last picture, ${CAM.age(old.at)}. ${off ? 'The camera isn’t responding' : 'Connecting to the camera'}"><span class="cs9 ${off ? 'off' : ''}" aria-hidden="true"><i></i><span>${off ? `${word}, ${CAM.age(old.at)}` : word}</span></span>` : html`<div class="nocam">${ic('video-camera')}<span>${word}</span></div>`}`;
  }
}
customElements.get('fd-cam') || customElements.define('fd-cam', Cam);

// 24-hour line. Drag across it to read any moment.
class Graph extends W {
  static properties = { points: { attribute: false }, unit: {}, label: {}, color: {}, step: { type: Boolean }, w: { state: true }, hx: { state: true } };
  connectedCallback() { super.connectedCallback(); this.ro = new ResizeObserver(() => { this.w = this.clientWidth; }); this.ro.observe(this); }
  disconnectedCallback() { super.disconnectedCallback(); this.ro.disconnect(); }
  render() {
    const P = this.points, w = this.w || 320, h = 132; if (!P) return html`<div class="gr load"></div>`; if (P.length < 2) return html`<div class="gr none">Not enough history yet. Check back in an hour.</div>`;
    let lo = Math.min(...P.map((p) => p[1])), hi = Math.max(...P.map((p) => p[1])); if (hi - lo < 1) { hi += .5; lo -= .5; } const pad = (hi - lo) * .12; const a = P[0][0], b = Math.max(P.at(-1)[0], a + 1);
    const X = (t) => (t - a) / (b - a) * w, Y = (v) => 10 + (1 - (v - lo + pad) / (hi - lo + 2 * pad)) * (h - 30);
    const d = P.map((p, i) => (i ? (this.step ? `H${X(p[0]).toFixed(1)}V${Y(p[1]).toFixed(1)}` : `L${X(p[0]).toFixed(1)} ${Y(p[1]).toFixed(1)}`) : `M0 ${Y(p[1]).toFixed(1)}`)).join('');
    let q; if (this.hx != null) { const t = a + this.hx * (b - a); q = P.reduce((m, p) => (Math.abs(p[0] - t) < Math.abs(m[0] - t) ? p : m)); }
    const tm = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), n = (v) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString() : +v.toFixed(1));
    return html`<div class="gr" style="--c:${this.color || 'var(--gold)'}"><div class="grh">${q ? html`<b>${n(q[1])}${this.unit}</b> ${tm(q[0])}` : html`Low <b>${n(lo)}${this.unit}</b>, high <b>${n(hi)}${this.unit}</b>`}</div>
      <svg width=${w} height=${h} role="img" aria-label="${this.label || 'History'}, last 24 hours. Low ${n(lo)}${this.unit}, high ${n(hi)}${this.unit}" @pointermove=${(e) => { this.hx = clamp(e.offsetX / w, 0, 1); }} @pointerleave=${() => { this.hx = null; }}>
      <path class="ga" d="${d}V${h - 18}H0Z"/><path class="gl" d=${d}/>${q ? svg`<line class="gx" x1=${X(q[0])} x2=${X(q[0])} y1="0" y2=${h - 18}/><circle class="gd" cx=${X(q[0])} cy=${Y(q[1])} r="4.5"/>` : nothing}
      <text x="0" y=${h - 2}>${tm(a)}</text><text x=${w} y=${h - 2} text-anchor="end">Now</text></svg></div>`;
  }
}
customElements.get('fd-graph') || customElements.define('fd-graph', Graph);

class Keypad extends W {
  static properties = { text: { type: Boolean }, code: { state: true }, prompt: {} };
  constructor() { super(); this.code = ''; }
  go() { if (this.code) fire(this, 'code', this.code); this.code = ''; }
  render() {
    if (this.text) return html`<form class="kf" @submit=${(e) => { e.preventDefault(); this.go(); }}><input type="password" autocomplete="off" aria-label=${this.prompt || 'Code'} .value=${this.code} @input=${(e) => { this.code = e.target.value; }}><button class="btn">Enter</button></form>`;
    const k = (x, b = x, l = x) => html`<button @click=${() => { this.code += x; }} aria-label=${l}>${b}</button>`;
    return html`<div class="kp"><div class="kd" role="status" aria-label="${this.code.length} digits entered">${this.code ? [...this.code].map(() => html`<i></i>`) : html`<span>${this.prompt || 'Enter code'}</span>`}</div><div class="kg">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => k(String(n)))}<button @click=${() => { this.code = this.code.slice(0, -1); }} aria-label="Delete">${ic('b:backspace')}</button>${k('0')}<button class="go" ?disabled=${!this.code} @click=${this.go} aria-label="Enter code">${ic('b:check')}</button></div></div>`;
  }
}
customElements.get('fd-keypad') || customElements.define('fd-keypad', Keypad);

export const tempTrack = (lo, hi) => `linear-gradient(90deg,${[0, .25, .5, .75, 1].map((f) => { const c = kelvin(lo + (hi - lo) * f).map((v) => Math.round(v * 255)); return `rgb(${c})`; }).join()})`;
