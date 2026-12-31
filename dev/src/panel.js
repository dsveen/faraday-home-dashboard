import { LitElement, html, svg, nothing, adoptStyles } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { styles, installFonts } from './style.js';
import { Backdrop, placePhoto } from './backdrop.js';
import { Refractor } from './refract.js';
import { ic, tempTrack } from './widgets.js';
import * as M from './model.js';
import * as pages from './pages.js';
import { sheetView } from './sheets.js';
import { calendar } from './calendar.js';
import * as T from './themes.js';
import * as PH from './photos.js';
import { view3d, show3d, sync3d, ui3 } from './home3d.js';

const { dom, nameOf, isOn, dead, cap } = M;
const ls = { get(k, d) { try { const v = localStorage.getItem('faraday.' + k); return v == null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('faraday.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };

export const LOGO = svg`<path d="M0 131.25L35 53C49 21 74 0 110 0H240L214 28H113C84 28 66 42 62 68C72 56 86 50.5 106 50.5H194L168 78.5H104C79 78.5 64 87 55 107L44 131.25Z"/>`;

// The address this code was loaded from carries its fingerprint. After an update the hub announces a new one.
let LOADED = null; try { LOADED = new URL(import.meta.url).searchParams.get('v'); } catch { /* preview */ }

export class FaradayPanel extends LitElement {
  static styles = styles;
  static properties = { narrow: { type: Boolean }, route: { attribute: false }, panel: { attribute: false }, ui: { state: true } };

  constructor() {
    super();
    this.ui = { sheet: null, toasts: [], wide: innerWidth >= 860, scrolled: false, idle: false };
    this.cfg = {}; this.pending = {}; this.drag = null; this.fc = null; this.notes = {}; this.hist = {};
    this.dev = { glass: 'auto', idle: 0, awake: false, ...ls.get('screen', {}) };
    this.autoGlass = ls.get('autoglass', null);
    this.clock = new Date();
  }

  // --- Home Assistant -------------------------------------------------------
  get hass() { return this._hass; }
  set hass(h) {
    const o = this._hass; this._hass = h; if (!h) return;
    if (!o || o.connection !== h.connection) this.subscribe();
    if (o && o.connected !== h.connected) this.requestUpdate();
    if (!o || o.states !== h.states || o.entities !== h.entities || o.areas !== h.areas || o.devices !== h.devices) this.later();
  }
  later() { this._t ??= setTimeout(() => { this._t = null; this.requestUpdate(); }, this.hasUpdated ? 60 : 0); }
  get home() {
    const h = this._hass, n = Object.keys(h.states).length, k = this._hk;
    if (!k || k[0] !== h.entities || k[1] !== h.devices || k[2] !== h.areas || k[3] !== this.cfg || k[4] !== n || k[5] !== h.floors) { this._home = M.build(h, this.cfg); this._hk = [h.entities, h.devices, h.areas, this.cfg, n, h.floors]; }
    return this._home;
  }
  st(id) { return this._hass.states[id]; }
  name(id, area) {
    let n = nameOf(this._hass, this.st(id)); const a = area && this._hass.areas?.[area]?.name;
    if (a && n.toLowerCase().startsWith(a.toLowerCase() + ' ')) n = cap(n.slice(a.length + 1)); return n;
  }
  areaName(id) { return this._hass.areas?.[this.home.area[id]]?.name || ''; }
  fmt(st) {
    if (!st) return ''; if (st.state === 'unavailable') return 'Not responding'; if (st.state === 'unknown') return 'No reading yet';
    try { const s = this._hass.formatEntityState?.(st); if (s) return s; } catch { /* fall through */ }
    return cap(st.state.replace(/_/g, ' ')) + (st.attributes.unit_of_measurement ? ' ' + st.attributes.unit_of_measurement : '');
  }
  num(id) { const v = parseFloat(this.st(id)?.state); return isNaN(v) ? null : v; }
  get admin() { return !!this._hass.user?.is_admin; }

  async subscribe() {
    const c = this._hass.connection; this.unsubs?.forEach((u) => u()); this.unsubs = [];
    const add = async (msg, cb) => { try { const u = await c.subscribeMessage(cb, msg); this.unsubs.push(u); } catch { /* not available on this home */ } };
    add({ type: 'faraday/subscribe' }, (v) => { this.cfg = v || {}; this.applyPhoto(); this.requestUpdate(); });
    add({ type: 'persistent_notification/subscribe' }, (m) => { const n = m.type === 'current' ? {} : { ...this.notes }; for (const [k, v] of Object.entries(m.notifications || {})) { if (m.type === 'removed') delete n[k]; else n[k] = v; } this.notes = n; this.requestUpdate(); });
    this.wxFor = null; this.requestUpdate();
  }
  async forecast() {
    const id = this.home.weather; if (!id || this.wxFor === id) return; this.wxFor = id; this.fc = null; this.fch = null;
    const f = this.st(id).attributes.supported_features || 0, c = this._hass.connection;
    const sub = async (t, k) => { try { this.unsubs.push(await c.subscribeMessage((m) => { this[k] = m.forecast; this.requestUpdate(); }, { type: 'weather/subscribe_forecast', forecast_type: t, entity_id: id })); } catch { /* no forecast */ } };
    if (f & 1) sub('daily', 'fc'); else if (f & 4) sub('twice_daily', 'fc'); if (f & 2) sub('hourly', 'fch');
  }
  async call(d, s, data = {}, id) {
    try { await this._hass.callService(d, s, data, id ? { entity_id: id } : undefined); return true; }
    catch (e) { this.toast(`${id && !Array.isArray(id) ? this.name(id) : 'That'} didn’t respond. ${e?.message && e.message.length < 90 ? e.message : 'Try again in a moment.'}`, 'warning-circle', true); return false; }
  }
  async save(patch) {
    const next = { ...this.cfg, ...patch }; this.cfg = next; this.requestUpdate();
    try { await this._hass.callWS({ type: 'faraday/save', config: next }); return true; } catch { this.toast('Couldn’t save that. Only an admin of this home can change the dashboard.', 'warning-circle', true); return false; }
  }
  setDev(p) { this.dev = { ...this.dev, ...p }; ls.set('screen', this.dev); if ('awake' in p) this.keepAwake(); if ('idle' in p) this.poke(); this.requestUpdate(); }

  // What tapping a tile does
  tap(id) {
    const st = this.st(id), d = dom(id); if (!st) return; if (dead(st)) return this.open(id);
    switch (d) {
      case 'light': case 'switch': case 'fan': case 'input_boolean': case 'humidifier': this.buzz(); this.expect(id, st.state === 'on' ? 'off' : 'on'); return this.call(d, 'toggle', {}, id);
      case 'automation': this.buzz(); return this.call(d, 'toggle', {}, id);
      case 'lock': if (st.state === 'unlocked' || st.state === 'open') { this.buzz(); return this.call('lock', 'lock', {}, id); } return this.open(id);
      case 'cover': if (this.home.garage.includes(id)) return this.open(id); this.buzz(); return this.call('cover', 'toggle', {}, id);
      case 'scene': case 'script': return this.runScene(id);
      case 'button': case 'input_button': this.buzz(); this.toast(`${this.name(id)} pressed`, 'check-circle'); return this.call(d, 'press', {}, id);
      case 'vacuum': this.buzz(); return this.call('vacuum', st.state === 'cleaning' ? 'return_to_base' : 'start', {}, id);
      case 'lawn_mower': this.buzz(); return this.call(d, st.state === 'mowing' ? 'dock' : 'start_mowing', {}, id);
      case 'media_player': if (['playing', 'paused'].includes(st.state)) { this.buzz(); return this.call(d, 'media_play_pause', {}, id); } return this.open(id);
      default: return this.open(id);
    }
  }
  expect(id, state) { this.pending = { ...this.pending, [id]: { state, t: Date.now() } }; this.requestUpdate(); setTimeout(() => this.requestUpdate(), 2600); }
  live(id) { const st = this.st(id), p = this.pending[id]; return p && st && st.state !== p.state && Date.now() - p.t < 2500 ? { ...st, state: p.state } : st; }
  buzz() { navigator.vibrate?.(8); }
  async runScene(id) { this.buzz(); this.flash = id; this.requestUpdate(); if (await this.call(dom(id), 'turn_on', {}, id)) this.toast(`${this.name(id)} is on`, M.sceneIcon(this.name(id))); setTimeout(() => { if (this.flash === id) { this.flash = null; this.requestUpdate(); } }, 1600); }
  lightsSet(ids, on, data = {}) { const by = {}; ids.filter((i) => !dead(this.st(i))).forEach((i) => { (by[dom(i)] ??= []).push(i); this.expect(i, on ? 'on' : 'off'); }); for (const d in by) this.call(d, on ? 'turn_on' : 'turn_off', d === 'light' && on ? data : {}, by[d]); }

  // Roofline looks ------------------------------------------------------------
  roofSig() { return JSON.stringify(this.home.roof.map((i) => { const s = this.st(i); return s ? [s.state, s.attributes.rgb_color, s.attributes.effect] : 0; })); }
  get lookNow() {
    const R = this.home.roof, on = R.filter((i) => this.st(i)?.state === 'on'); if (!on.length) return null;
    const fx = this.st(on[0]).attributes.effect; if (fx) { const l = M.LOOKS.find((x) => x.alt?.test(fx)); if (l) return l; }
    const k = this.cfg.look; if (k?.at && on.every((i) => new Date(this.st(i).last_updated) <= new Date(k.at).getTime() + 9e4)) return M.LOOKS.find((l) => l.id === k.id) || null; if (k?.sig && k.sig === this.roofSig()) return M.LOOKS.find((l) => l.id === k.id) || null; return null;
  }
  async applyLook(l) {
    const R = this.home.roof.filter((i) => !dead(this.st(i))); if (!R.length) return; this.buzz();
    let how = 'color'; const scene = l.alt && [...this.home.scenes, ...this.home.scripts].find((i) => l.alt.test(this.name(i)) && /roof|house|light|eave|outdoor|exterior/i.test(this.name(i)));
    if (scene) { how = 'full'; await this.call(dom(scene), 'turn_on', {}, scene); }
    else {
      const jobs = R.map((id, i) => {
        const st = this.st(id); if (dom(id) !== 'light') return this.call(dom(id), 'turn_on', {}, id);
        const fx = l.alt && (st.attributes.effect_list || []).find((e) => l.alt.test(e)); if (fx) { how = 'full'; return this.call('light', 'turn_on', { effect: fx }, id); }
        const d = {}; if (l.id === 'warm' && M.canTemp(st)) d.color_temp_kelvin = Math.max(2700, st.attributes.min_color_temp_kelvin || 2700); else if (l.id === 'cool' && M.canTemp(st)) d.color_temp_kelvin = Math.min(5500, st.attributes.max_color_temp_kelvin || 5500); else if (M.canColor(st)) d.rgb_color = M.hex(l.colors[i % l.colors.length]);
        if (st.attributes.effect && (st.attributes.effect_list || []).includes('None')) d.effect = 'None';
        return this.call('light', 'turn_on', d, id);
      }); await Promise.all(jobs); if (R.length >= l.colors.length) how = 'full';
    }
    this.toast(`Roofline set to ${l.name}`, 'house-line');
    clearTimeout(this.lk); this.lk = setTimeout(() => { if (this.admin && how === 'full') this.save({ look: { id: l.id, sig: this.roofSig() } }); else this.requestUpdate(); }, 1200);
  }

  // Roofline schedule --------------------------------------------------------
  get sched() { return { on: false, at: 'sunset', offset: 0, off: '23:00', look: 'auto', base: 'warm', days: {}, ...(this.cfg.schedule || {}) }; }
  clockText(v) { const [h, m] = v.split(':'); return new Date(2020, 0, 1, +h, +m).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }); }
  schedText() {
    const s = this.sched; if (!s.on) return 'Off'; const n = this.st('sun.sun')?.attributes.next_setting; let on = 'sunset';
    if (s.at !== 'sunset') on = this.clockText(s.at); else if (n) on = new Date(new Date(n).getTime() + (s.offset || 0) * 6e4).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const l = M.lookFor(s, this.clock); return `On at ${on}, off at ${s.off === 'sunrise' ? 'sunrise' : this.clockText(s.off)}${l ? `, ${l.name}` : ''}`;
  }

  // Phone alerts and home health (admins) --------------------------------------
  async loadAlerts() { try { this.alertInfo = await this._hass.callWS({ type: 'faraday/alerts' }); } catch { this.alertInfo = { phones: [], recent: [] }; } this.requestUpdate(); }
  async testAlert() { this.testing = true; this.requestUpdate(); try { const r = await this._hass.callWS({ type: 'faraday/alerts/test' }); this.toast(!r.sent ? 'The test couldn’t be sent. Check that the app is signed in and allowed to notify.' : r.sent < r.of ? `Sent to ${r.sent} of ${r.of} phones` : `Sent to ${r.sent} phone${r.sent > 1 ? 's' : ''}. Check that ${r.sent > 1 ? 'each one' : 'it'} got it.`, r.sent ? 'bell' : 'warning-circle', r.sent < r.of || !r.sent); } catch { this.toast('The test couldn’t be sent. Try again.', 'warning-circle', true); } this.testing = false; this.requestUpdate(); }
  async loadHealth() { this.hlT = 1; this.hlBusy = true; this.hlErr = false; this.requestUpdate(); try { this.hl = await this._hass.callWS({ type: 'faraday/health' }); } catch { this.hlErr = true; } this.hlBusy = false; this.requestUpdate(); }
  async copyReport(t) {
    let ok = false; try { await navigator.clipboard.writeText(t); ok = true; } catch { const a = document.createElement('textarea'); a.value = t; a.style.cssText = 'position:fixed;opacity:0'; document.body.append(a); a.select(); try { ok = document.execCommand('copy'); } catch { /* blocked */ } a.remove(); }
    this.toast(ok ? 'Report copied' : 'This browser blocked copying. Take a screenshot instead.', ok ? 'check-circle' : 'warning-circle', !ok);
  }

  // Vacation mode -------------------------------------------------------------
  async vac(o) {
    const was = this.cfg.vacation; this.cfg = { ...this.cfg, vacation: { ...pages.vacOf(this), ...o } }; this.requestUpdate();
    try { this.cfg = { ...this.cfg, vacation: await this._hass.callWS({ type: 'faraday/vacation', set: o }) }; this.requestUpdate(); return true; } catch { this.cfg = { ...this.cfg, vacation: was }; this.requestUpdate(); this.toast('Couldn’t reach the hub, so nothing changed. Try again.', 'warning-circle', true); return false; }
  }
  async vacGo(on) { this.buzz(); this.vd = null; if (await this.vac({ on })) { const v = pages.vacOf(this); this.toast(!on ? 'Vacation mode is off' : v.state === 'planned' ? 'Trip planned' : 'Vacation mode is on', 'airplane-tilt'); this.top(); } }

  // House check ---------------------------------------------------------------
  check() {
    const H = this.home, on = (l) => l.filter((i) => !dead(this.st(i)));
    return { lights: on([...H.indoor, ...H.outdoor]).filter((i) => !H.isGroup(i) && this.live(i).state === 'on'), locks: on(H.locks).filter((i) => isOn(this.st(i)) && this.st(i).state !== 'locking'), garage: on(H.garage).filter((i) => isOn(this.st(i)) && this.st(i).state !== 'closing'), open: H.openings.filter((i) => this.st(i).state === 'on'), media: on(H.media).filter((i) => this.st(i).state === 'playing') };
  }
  closeUp() { const c = this.check(); this.buzz(); if (c.lights.length) this.lightsSet(c.lights, false); if (c.locks.length) this.call('lock', 'lock', {}, c.locks); if (c.media.length) this.call('media_player', 'media_pause', {}, c.media); if (c.garage.length) this.call('cover', 'close_cover', {}, c.garage); }

  // Arrange favorites by dragging ----------------------------------------------
  arrange(groups, room = null) { this.ed = { room, g: groups.map(([n, l]) => [n, [...l]]), was: JSON.stringify(groups.map((x) => x[1])) }; this.edDrag = null; this.requestUpdate(); }
  async arranged() {
    const e = this.ed; if (!e) return; this.edUp(); this.ed = null; this.requestUpdate(); if (JSON.stringify(e.g.map((x) => x[1])) === e.was) return;
    await this.save(e.room ? { deviceOrder: { ...(this.cfg.deviceOrder || {}), [e.room]: e.g.flatMap((x) => x[1]) } } : { favorites: e.g[0][1] });
  }
  async unarrange(room) { const o = { ...(this.cfg.deviceOrder || {}) }; delete o[room]; this.edUp(); this.ed = null; await this.save({ deviceOrder: o }); }
  edGroup(id) { return this.ed?.g.find((x) => x[1].includes(id)); }
  // A finger that moves right away is scrolling; one that rests a moment picks the tile up.
  edDown(e, id) {
    if (e.button || e.target.closest('.rmv') || this.edDrag) return; const el = e.currentTarget, x = e.clientX, y = e.clientY, pid = e.pointerId; clearTimeout(this.edT); this.edWait = { x, y };
    if (e.pointerType === 'touch') this.edT = setTimeout(() => this.edLift(el, id, x, y, pid), 170); else this.edLift(el, id, x, y, pid);
  }
  edLift(el, id, x, y, pid) {
    const g = this.edGroup(id); if (!g || !el.isConnected) return; const box = this.renderRoot.querySelector('.scroll'), slots = [...el.parentElement.querySelectorAll('.edt')].map((n) => { const r = n.getBoundingClientRect(); return [r.left, r.top, r.width, r.height]; }), k = g[1].indexOf(id); this.edWait = null;
    try { el.setPointerCapture(pid); } catch { return; } this.buzz(); this.edDrag = { id, slots, gx: x - slots[k][0], gy: y - slots[k][1], x, y, y0: y, top: box.scrollTop }; this.requestUpdate();
    // Swapping places moves the tile in the page, which can drop the pointer, so follow it on the window.
    const mv = (n) => n.pointerId === pid && this.edMove(n), end = (n) => n.pointerId === pid && this.edUp(); window.addEventListener('pointermove', mv); window.addEventListener('pointerup', end); window.addEventListener('pointercancel', end);
    this.edOff = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', end); window.removeEventListener('pointercancel', end); };
    this.edHold = (t) => { if (t.cancelable) t.preventDefault(); }; el.addEventListener('touchmove', this.edHold, { passive: false }); this.edEl = el;
    const step = () => { const d = this.edDrag; if (!d) return; const r = box.getBoundingClientRect(), up = d.y < d.y0 - 12 ? r.top + 90 - d.y : 0, dn = d.y > d.y0 + 12 ? d.y - (r.bottom - (this.ui.wide ? 60 : 130)) : 0, v = up > 0 ? -Math.min(12, up / 6) : dn > 0 ? Math.min(12, dn / 6) : 0; if (v) { const b = box.scrollTop; box.scrollTop += v; if (box.scrollTop !== b) this.edPlace(); } requestAnimationFrame(step); }; requestAnimationFrame(step);
  }
  edMove(e) {
    const w = this.edWait; if (w && Math.hypot(e.clientX - w.x, e.clientY - w.y) > 8) { clearTimeout(this.edT); this.edWait = null; }
    const d = this.edDrag; if (!d) return; d.x = e.clientX; d.y = e.clientY; this.edPlace();
  }
  edPlace() {
    const d = this.edDrag, g = this.edGroup(d.id); if (!g) return this.edUp(); const dy = this.renderRoot.querySelector('.scroll').scrollTop - d.top, cx = d.x - d.gx + d.slots[0][2] / 2, cy = d.y - d.gy + dy + d.slots[0][3] / 2; let to = 0, best = 1e9; d.slots.forEach((s, i) => { const q = Math.hypot(s[0] + s[2] / 2 - cx, s[1] + s[3] / 2 - cy); if (q < best) { best = q; to = i; } });
    if (to !== g[1].indexOf(d.id)) this.edTo(d.id, to, d.slots); else this.requestUpdate();
  }
  edTo(id, to, slots) {
    const g = this.edGroup(id), old = [...g[1]], l = old.filter((i) => i !== id); l.splice(to, 0, id); g[1] = l; this.buzz(); this.requestUpdate(); if (!slots || this.bd?.still) return;
    this.updateComplete.then(() => { for (const el of this.renderRoot.querySelectorAll('.edt')) { const i = el.dataset.id; if (i === this.edDrag?.id) continue; const a = slots[old.indexOf(i)], b = slots[l.indexOf(i)]; if (a && b && a !== b) el.animate([{ transform: `translate(${a[0] - b[0]}px,${a[1] - b[1]}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' }); } });
  }
  edUp() { clearTimeout(this.edT); this.edOff?.(); this.edOff = null; this.edWait = null; this.edEl?.removeEventListener('touchmove', this.edHold); this.edEl = null; if (this.edDrag) { this.edDrag = null; this.requestUpdate(); } }
  edKey(e, id) { const m = { ArrowLeft: -1, ArrowUp: -1, ArrowRight: 1, ArrowDown: 1 }[e.key]; if (!m) return; e.preventDefault(); const l = this.edGroup(id)[1], k = l.indexOf(id), to = Math.max(0, Math.min(l.length - 1, k + m)); if (to !== k) { this.edTo(id, to); this.updateComplete.then(() => this.renderRoot.querySelector(`.edt[data-id="${id}"]`)?.focus()); } }

  url(u) { return u.startsWith('data:') || !this._hass.hassUrl ? u : this._hass.hassUrl(u); }
  editPhoto() { this.pd = structuredClone(this.cfg.photo?.off ? this.cfg.photo : {}); this.pt = 'pos'; this.pl = null; this.sheet({ type: 'photo' }); }

  // Navigation ----------------------------------------------------------------
  get path() { return (this.route?.path || '/').split('/').filter(Boolean); }
  go(p, replace) {
    if (this.ed) this.arranged();
    if (this.path[0] === '3d' && !p.startsWith('/3d')) Object.assign(ui3(this), { room: null, mark: null }); if (p === '/vacation') this.vd = null; if (p === '/alerts') this.aiT = this.alertInfo = null; if (p === '/health') this.hlT = this.hl = null;
    const url = (this.route?.prefix || '/faraday') + p; this.ui = { ...this.ui, sheet: null };
    if (this._hass.demo) { this.route = { prefix: this.route?.prefix || '', path: p }; } else { history[replace ? 'replaceState' : 'pushState'](null, '', url); window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: !!replace } })); }
    this.top();
  }
  top() { const m = this.renderRoot.querySelector('.scroll'); if (m) m.scrollTop = 0; this.ui = { ...this.ui, scrolled: false }; }
  open(id) { this.sheet({ type: 'entity', id }); }
  sheet(s) { if (s) { this.back_ = this.renderRoot.activeElement; } this.ui = { ...this.ui, sheet: s }; if (!s) setTimeout(() => this.back_?.isConnected && this.back_.focus?.({ preventScroll: true }), 30); }
  toast(text, icon = 'info', bad) { const t = { text, icon, bad, k: Math.random() }; this.ui = { ...this.ui, toasts: [...this.ui.toasts.slice(-1), t] }; setTimeout(() => { this.ui = { ...this.ui, toasts: this.ui.toasts.filter((x) => x !== t) }; }, bad ? 5200 : 2600); }
  more(id) { this.sheet(null); this.dispatchEvent(new CustomEvent('hass-more-info', { detail: { entityId: id }, bubbles: true, composed: true })); }
  menu() { this.dispatchEvent(new CustomEvent('hass-toggle-menu', { bubbles: true, composed: true })); }

  tabs() {
    const H = this.home, t = [['', 'house', 'Home'], ['rooms', 'squares-four', 'Rooms']], d3 = show3d(this), tight = !this.ui.wide && this.offsetWidth < 360; if (d3 && !tight) t.push(['3d', 'cube', '3D']);
    if (H.lights.length) t.push(['lights', 'lightbulb', 'Lights']); const sec = H.alarm || H.locks.length || H.cameras.length || H.openings.length || H.garage.length || H.danger.length;
    const rest = d3 && tight ? [['3d', 'cube', '3D home']] : []; if (H.climate.length || H.shades.length || H.temps.length || H.fans.length) rest.push(['climate', 'thermometer-simple', 'Climate']); if (H.calendars.length) rest.push(['calendar', 'calendar-blank', 'Calendar']); if (H.media.length) rest.push(['media', 'music-notes', 'Media']); if (H.power.length || this.energyOn) rest.push(['energy', 'lightning', 'Energy']);
    if (this.ui.wide) { if (rest[0]?.[0] === 'climate') t.push(rest.shift()); if (sec) t.push(['security', 'shield-check', 'Security']); t.push(...rest, ['settings', 'gear-six', 'Settings']); return t; }
    if (sec) t.push(['security', 'shield-check', 'Security']); this.restTabs = rest; t.push(['more', 'dots-three-circle', 'More']); return t;
  }

  // Lifecycle -----------------------------------------------------------------
  connectedCallback() {
    super.connectedCallback(); installFonts(this.panel?.config?.assets, this.panel?.config?.v);
    if (this._hass && !this.unsubs?.length && this.hasUpdated) this.subscribe();
    this.ck = setInterval(() => { this.clock = new Date(); this.requestUpdate(); }, 20000);
    this._vis = () => { if (!document.hidden) { this.clock = new Date(); this.bd?.kick(); this.keepAwake(); this.requestUpdate(); } }; document.addEventListener('visibilitychange', this._vis);
    this._poke = () => this.poke(); ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach((e) => this.addEventListener(e, this._poke, { passive: true })); this.poke(); this.keepAwake();
    this._key = (e) => { if (e.key === 'Escape' && this.ui.sheet) { this.sheet(null); e.stopPropagation(); } else if (e.key === '/' && !this.ui.sheet && !/INPUT|TEXTAREA/.test(this.renderRoot.activeElement?.tagName || '') && this.isConnected && !document.querySelector('ha-more-info-dialog[open]')) { e.preventDefault(); this.sheet({ type: 'search' }); } }; window.addEventListener('keydown', this._key);
    if (this.hasUpdated) this.start();
  }
  disconnectedCallback() {
    super.disconnectedCallback(); clearInterval(this.ck); clearTimeout(this.idleT); document.removeEventListener('visibilitychange', this._vis); window.removeEventListener('keydown', this._key); ['pointerdown', 'keydown', 'wheel', 'touchmove'].forEach((e) => this.removeEventListener(e, this._poke));
    this.unsubs?.forEach((u) => { try { u(); } catch { /* connection closed */ } }); this.unsubs = []; this.wxFor = null; this.ro?.disconnect(); this.lens?.destroy(); this.lens = null; this.lock?.release?.(); this.lock = null; this.bd?.destroy(); this.bd = null; const c = this.renderRoot?.querySelector('canvas.bd'); if (c) c.replaceWith(Object.assign(document.createElement('canvas'), { className: 'bd' }));
  }
  firstUpdated() { this.start(); }
  start() {
    const r = this.renderRoot, a = this.panel?.config, c = r.querySelector('canvas.bd');
    this.bd = new Backdrop(c, a?.house || `${a?.assets || '/faraday_static'}/house.jpg?v=${a?.v || ''}`); this.bd.still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.bd.layout((w, h, asp) => this.placeHouse(w, h, asp)); this.applyPhoto(); this.lens = new Refractor(r);
    this.ro = new ResizeObserver(() => { const w = this.offsetWidth, h = this.offsetHeight, wide = w >= 860 && h >= 480; if (wide !== this.ui.wide) this.ui = { ...this.ui, wide }; this.bd?.resize(); }); this.ro.observe(this);
    this.energyCheck(); this.requestUpdate();
  }
  placeHouse(w, h, asp) {
    if (this.bd?.mode === 1) return placePhoto(w, h, asp, this.ui.wide, this.cfg.photo?.pos);
    if (this.ui.wide) { const iw = Math.max(w * .80, Math.min(w * .92, h * 1.28)); const ih = iw / 1.6; return [w - iw, h * .60 - ih * .84, iw]; }
    const iw = w * 1.13, ih = iw / 1.6; return [-(iw - w) * .42, Math.min(h * .475, 408) - ih * .84, iw];
  }
  applyPhoto() { const p = this.cfg.photo; if (!this.bd) return; const k = JSON.stringify(p?.off ? [p.off, p.on, p.lines, p.shot] : {}), pk = JSON.stringify(p?.pos || 0); if (this._pos !== pk) { this._pos = pk; this.bd.resize(); } if (k !== this._pk) { const first = this._pk === undefined; this._pk = k; if (!first || p?.off) this.bd.load(p?.off ? p : {}); } }
  get hero() { return ['', 'lights'].includes(this.path[0] || ''); }
  poke() { if (this.ui.idle) this.ui = { ...this.ui, idle: false, photos: false }; clearTimeout(this.idleT); if (this.dev.idle > 0) this.idleT = setTimeout(() => { this.ui = { ...this.ui, idle: true, sheet: null }; if (this.path[0]) this.go('/', true); }, this.dev.idle * 60000); }
  async keepAwake() { try { if (this.dev.awake && !document.hidden && this.isConnected) this.lock ??= await navigator.wakeLock?.request('screen'), this.lock?.addEventListener('release', () => { this.lock = null; }); else { this.lock?.release(); this.lock = null; } } catch { /* needs https */ } }
  onScroll(e) {
    const s = e.target.scrollTop > (this.ui.wide ? 70 : 90); if (s !== this.ui.scrolled) this.ui = { ...this.ui, scrolled: s };
    this.sample();
  }
  // Measures real frame times and steps the glass down on slow wall tablets. Two bad readings in a row are needed.
  sample() {
    if (this.dev.glass !== 'auto' || this.sampling || this.sampled || document.hidden) return; this.sampling = true; let n = 0, last = 0; const f = [];
    const go = (t) => { if (last) f.push(t - last); last = t; if (++n < 50) return requestAnimationFrame(go); f.sort((a, b) => a - b); const m = f[24], lv = m > 48 ? 'solid' : m > 27 ? 'soft' : 'clear'; this.sampling = false;
      if (lv === 'clear') { this.sampled = true; this.slow = 0; } else if ((this.slow = (this.slow || 0) + 1) >= 2) { const o = ['clear', 'soft', 'solid'], cur = o.indexOf(this.autoGlass || 'clear'); this.autoGlass = o[Math.min(2, Math.max(cur + 1, 1))]; ls.set('autoglass', this.autoGlass); this.slow = 0; this.requestUpdate(); } };
    requestAnimationFrame(go);
  }
  get glass() { if (matchMedia('(prefers-reduced-transparency: reduce)').matches) return 'solid'; return this.dev.glass === 'auto' ? this.autoGlass || 'clear' : this.dev.glass; }

  // The home's color, unless this screen picked its own. Remembered here so the next visit opens in the right color.
  get color() { return this.trying || this.dev.color || (this.cfg.support ? this.cfg.color : ls.get('color', null)); }
  paint() {
    const c = this.color, t = this.theme = T.resolve(c); if (this.cfg.support && !this.trying) { const k = JSON.stringify(c || null); if (k !== this._ck) { this._ck = k; ls.set('color', c || null); } }
    const s = T.sheetFor(t); if (s !== this._sheet && (this._sheet || t.id !== 'green')) adoptStyles(this.renderRoot, [s]); this._sheet = s;
  }
  pickColor(c, mine = !!this.dev.color || !this.admin) { this.trying = null; const t = T.resolve(c), v = { id: t.id, tint: t.tint, accent: t.accent, soft: t.soft, deep: t.deep, ...(t.pick ? { pick: t.pick } : {}) }; if (mine) this.setDev({ color: v }); else this.save({ color: v.id === 'green' ? null : v }); }
  tryColor(hex) { this.trying = { id: 'own', pick: hex }; clearTimeout(this.tryT); this.tryT = setTimeout(() => this.requestUpdate(), 60); }
  willUpdate(c) { if (this._hass) this.paint(); const k = this.route?.path; if (c.has('route') && this._rp !== undefined && this._rp !== k && this.ui.sheet) this.ui = { ...this.ui, sheet: null }; this._rp = k; }
  // A page that stayed open through an update still runs the old code: load the new one, once, and never in the middle of something.
  fresh() {
    const v = this.panel?.config?.v; if (!LOADED || !v || v === LOADED || this._re) return; if (this.ui.sheet || this.ed || (this.path[0] === 'automations' && this.ad) || this.v3d || this.drag || !this._hass.connected || /INPUT|TEXTAREA|SELECT/.test(this.renderRoot.activeElement?.tagName || '')) return;
    try { if (sessionStorage.getItem('faraday.fresh') === v) return; sessionStorage.setItem('faraday.fresh', v); } catch { return; } this._re = true; location.reload();
  }
  playPhotos() { this.ui = { ...this.ui, sheet: null, idle: true, photos: true }; clearTimeout(this.idleT); this.requestUpdate(); }
  updated() {
    if (this._hass?.states) PH.run(this);
    if (!this._hass) return; this.fresh(); this.syncBackdrop(); sync3d(this); this.lens?.sync(this.glass === 'clear'); this.forecast();
    const nav = this.renderRoot.querySelector('.bar'), act = nav?.querySelector('[aria-current=page]');
    if (act) { const v = [act.offsetLeft, act.offsetTop, act.offsetWidth, act.offsetHeight].map((x) => x + 'px'); nav.style.setProperty('--dx', v[0]); nav.style.setProperty('--dy', v[1]); nav.style.setProperty('--dw', v[2]); nav.style.setProperty('--dh', v[3]); }
    const s = this.ui.sheet, el = this.renderRoot.querySelector('.sheet'); if (s && el && this._sh !== s.type + (s.id || '')) { this._sh = s.type + (s.id || ''); (el.querySelector('[autofocus]') || el).focus({ preventScroll: true }); } if (!s) this._sh = null;
    if (this.ui.sheet?.type === 'entity') this.loadHistory(this.ui.sheet.id);
  }

  sun() { const a = this.st('sun.sun')?.attributes; if (a?.elevation != null) return a.elevation; const h = this.clock.getHours() + this.clock.getMinutes() / 60; return 45 * Math.cos((h - 13) / 12 * Math.PI) - 5; }
  syncBackdrop() {
    if (!this.bd) return; const H = this.home, on = (i) => this.live(i)?.state === 'on', w = this.st(H.weather), ws = w?.state || '';
    const win = [0, 0, 0, 0, 0, 0], up = [0, 2, 3], down = [1, 4]; let u = 0, d = 0;
    for (const a of H.areas) { const lit = a.ents.some((i) => H.indoor.includes(i) && on(i)); let k; if (/bed|bath|office|nursery|guest|study|suite|upstair|loft/i.test(a.name)) k = up[u++ % 3]; else if (/garage|entry|foyer|hall|mud|laundry/i.test(a.name)) k = 5; else k = down[d++ % 2]; if (lit) win[k] = 1; }
    if (H.indoor.some((i) => !H.area[i] && on(i))) win[1] = 1;
    const ron = H.roof.filter(on), look = this.lookNow; let col = [[1, .78, .5]], br = 0;
    if (ron.length) { col = look ? look.colors.map((c) => M.hex(c).map((v) => v / 255)) : [...new Map(ron.map((i) => { const c = M.lightRGB(this.st(i)); return [c.join(), c]; })).values()].slice(0, 6); br = Math.max(...ron.map((i) => (this.drag?.id === i ? this.drag.v / 100 : (this.st(i).attributes.brightness ?? 255) / 255))); }
    const porch = H.outdoor.length ? +H.outdoor.some(on) : +(this.sun() < -2), hero = this.hero && !this.ui.scrolled;
    const cc = w?.attributes.cloud_coverage; const cloud = cc != null ? cc / 100 : { cloudy: .92, partlycloudy: .5, fog: 1, rainy: 1, pouring: 1, snowy: 1, 'snowy-rainy': 1, lightning: 1, 'lightning-rainy': 1, hail: 1, windy: .3, 'windy-variant': .5 }[ws] ?? .12;
    this.bd.precip = /rain|pour/.test(ws) && !/snowy/.test(ws) ? 1 : /snow|hail/.test(ws) ? 2 : 0; this.bd.anim = this.glass !== 'solid' && !this.bd.still; if (this.bd.precip && this.bd.anim && hero) this.sample();
    const g = Math.max(0, ...H.garage.map((i) => { const s = this.st(i); return s.attributes.current_position != null ? s.attributes.current_position / 100 : isOn(s) ? 1 : 0; }));
    this.bd.set({ elev: this.sun(), cloud, win, roof: br ? .35 + .65 * br : 0, col, porch, garage: g, wet: this.bd.precip ? 1 : 0, blur: this.ui.idle || hero ? 0 : 1, dim: this.ui.idle ? .22 : hero ? 0 : .30, ...T.sky(this.theme) });
    if (this._w !== this.ui.wide) { this._w = this.ui.wide; this.bd.resize(); }
  }

  // Data that isn't in live states ---------------------------------------------
  async loadHistory(id) {
    const st = this.st(id); if (!st) return; const isNum = dom(id) === 'sensor' && !isNaN(parseFloat(st.state)); const cl = dom(id) === 'climate'; if (!isNum && !cl) return; const c = this.hist[id]; if (c && Date.now() - c.t < 120000) return;
    this.hist[id] = { t: Date.now(), p: c?.p }; const start = new Date(Date.now() - 864e5).toISOString();
    try { const r = await this._hass.callWS({ type: 'history/history_during_period', start_time: start, entity_ids: [id], minimal_response: !cl, no_attributes: !cl, significant_changes_only: false }); const now = Date.now();
      let p = (r[id] || []).map((s) => [Math.max((s.lu ?? s.lc) * 1000, now - 864e5), parseFloat(cl ? s.a?.current_temperature : s.s)]).filter((x) => !isNaN(x[1])); if (p.length > 400) { const k = Math.ceil(p.length / 400); p = p.filter((_, i) => i % k === 0 || i === p.length - 1); } if (p.length) p.push([now, p.at(-1)[1]]); this.hist[id] = { t: now, p }; }
    catch { this.hist[id] = { t: Date.now(), p: [] }; } this.requestUpdate();
  }
  async energyCheck() { try { const p = await this._hass.callWS({ type: 'energy/get_prefs' }); this.prefs = p; this.energyOn = !!p?.energy_sources?.length; } catch { this.energyOn = false; } this.requestUpdate(); }
  async loadEnergy() {
    if (!this.energyOn || (this.enT && Date.now() - this.enT < 300000)) return; this.enT = Date.now(); const S = { from: [], to: [], sol: [], bf: [], bt: [] };
    for (const s of this.prefs.energy_sources) { if (s.type === 'grid') { if (s.flow_from) { S.from.push(...s.flow_from.map((f) => f.stat_energy_from)); S.to.push(...(s.flow_to || []).map((f) => f.stat_energy_to)); } else { if (s.stat_energy_from) S.from.push(s.stat_energy_from); if (s.stat_energy_to) S.to.push(s.stat_energy_to); } } else if (s.type === 'solar') S.sol.push(s.stat_energy_from); else if (s.type === 'battery') { if (s.stat_energy_from) S.bf.push(s.stat_energy_from); if (s.stat_energy_to) S.bt.push(s.stat_energy_to); } }
    const devs = (this.prefs.device_consumption || []).map((d) => ({ id: d.stat_consumption, name: d.name })); const ids = [...new Set([...Object.values(S).flat(), ...devs.map((d) => d.id)])].filter(Boolean); if (!ids.length) return;
    const d0 = new Date(); d0.setHours(0, 0, 0, 0); try { const r = await this._hass.callWS({ type: 'recorder/statistics_during_period', start_time: d0.toISOString(), statistic_ids: ids, period: 'hour', types: ['change'], units: { energy: 'kWh' } });
      const hr = (l) => { const o = Array(24).fill(0); for (const i of l) for (const x of r[i] || []) o[new Date(x.start).getHours()] += x.change || 0; return o; }; const E = Object.fromEntries(Object.entries(S).map(([k, l]) => [k, hr(l)]));
      this.en = { ...E, use: E.from.map((v, i) => Math.max(0, v + E.sol[i] + E.bf[i] - E.to[i] - E.bt[i])), has: Object.fromEntries(Object.entries(S).map(([k, l]) => [k, l.length > 0])), devs: devs.map((d) => ({ name: d.name || nameOf(this._hass, this.st(d.id)) || d.id, v: (r[d.id] || []).reduce((a, x) => a + (x.change || 0), 0) })).sort((a, b) => b.v - a.v) }; } catch { this.en = null; } this.requestUpdate();
  }
  async loadLog() {
    if (this.logT && Date.now() - this.logT < 60000) return; this.logT = Date.now(); const H = this.home, ids = [...H.locks, ...H.garage, ...H.openings, ...(H.alarm ? [H.alarm] : []), ...H.danger]; if (!ids.length) return;
    try { const r = await this._hass.callWS({ type: 'logbook/get_events', start_time: new Date(Date.now() - 864e5).toISOString(), entity_ids: ids }); this.log = r.filter((x) => x.entity_id && x.state && !['unavailable', 'unknown'].includes(x.state)).slice(-12).reverse(); } catch { this.log = []; } this.requestUpdate();
  }

  // Things that need a person -------------------------------------------------
  attention() {
    const H = this.home, A = [];
    for (const id of H.danger) if (this.st(id)?.state === 'on') { const c = this.st(id).attributes.device_class; A.push({ sev: 3, id, icon: { moisture: 'drop', smoke: 'fire', gas: 'flame' }[c] || 'warning', title: `${M.DANGER[c]} detected`, sub: `${this.name(id)}. ${c === 'moisture' ? 'Check it now.' : 'Get everyone out, then call 911.'}`, act: c === 'moisture' && H.valves.some((v) => isOn(this.st(v))) ? ['Shut off water', () => this.call('valve', 'close_valve', {}, H.valves)] : null }); }
    if (H.alarm && this.st(H.alarm).state === 'triggered') A.push({ sev: 3, id: H.alarm, icon: 'siren', title: 'Alarm is going off', sub: 'Open the keypad to turn it off.', act: ['Keypad', () => this.open(H.alarm)] });
    for (const id of H.locks) { const s = this.st(id); if (s?.state === 'jammed') A.push({ sev: 2, id, icon: 'lock-key-open', title: `${this.name(id)} is jammed`, sub: 'Check that the door is fully closed, then lock it again.', act: ['Lock', () => this.call('lock', 'lock', {}, id)] }); else if (s?.state === 'unlocked' || s?.state === 'open') A.push({ sev: 1, id, icon: 'lock-key-open', title: `${this.name(id)} is unlocked`, sub: this.since(s), act: ['Lock', () => { this.buzz(); this.call('lock', 'lock', {}, id); }] }); }
    for (const id of H.garage) { const s = this.st(id); if (isOn(s) && s.state !== 'closing') A.push({ sev: 1, id, icon: 'garage', title: `${this.name(id)} is open`, sub: this.since(s), act: ['Close', () => this.open(id)] }); }
    const v = pages.vacOf(this); if (v.state !== 'off' && v.state !== 'planned') A.push({ sev: 2, icon: 'airplane-tilt', title: v.state === 'paused' ? 'Welcome home' : 'Vacation mode is on', sub: v.state === 'paused' ? 'Vacation mode is paused. Is the trip over?' : v.state === 'waiting' ? 'Starts once everyone has left.' : v.until ? `Back around ${pages.vacDay(v.until, true)}` : 'Lights and thermostats are looked after.', act: v.state === 'paused' ? ['End it', () => this.vacGo(false)] : ['Open', () => this.go('/vacation')] });
    if (H.batteries.length) A.push({ sev: 0, icon: 'battery-warning', title: H.batteries.length === 1 ? `${this.name(H.batteries[0]).replace(/ battery( level)?$/i, '')} needs a battery` : `${H.batteries.length} devices need batteries`, sub: 'Swap it soon so it keeps working.', act: ['View', () => this.sheet({ type: 'batteries' })] });
    for (const [k, n] of Object.entries(this.notes)) A.push({ sev: 0, icon: 'bell', title: n.title || 'Message from your home', sub: (n.message || '').replace(/[#*_`]|\[([^\]]+)\]\([^)]+\)/g, '$1').slice(0, 140), act: ['Dismiss', () => this.call('persistent_notification', 'dismiss', { notification_id: k })] });
    return A.sort((a, b) => b.sev - a.sev);
  }
  since(s) { const m = Math.round((Date.now() - new Date(s.last_changed)) / 60000); return m < 1 ? 'Just now' : m < 60 ? `For ${m} minute${m > 1 ? 's' : ''}` : m < 1440 ? `For ${Math.round(m / 60)} hour${m >= 90 ? 's' : ''}` : `For ${Math.round(m / 1440)} day${m >= 2160 ? 's' : ''}`; }

  // Tiles ---------------------------------------------------------------------
  sub(st) {
    const id = st.entity_id, d = dom(id), a = st.attributes; if (st.state === 'unavailable') return 'Not responding';
    if (d === 'light' && st.state === 'on') return this.drag?.id === id ? `${this.drag.v}%` : a.brightness != null ? `${Math.max(1, Math.round(a.brightness / 2.55))}%` : 'On';
    if (d === 'cover') { const p = a.current_position; return p != null && p > 0 && p < 100 && st.state === 'open' ? `${p}% open` : cap(st.state); }
    if (d === 'fan' && st.state === 'on' && a.percentage) return `${a.percentage}%`; if (d === 'climate') { const t = a.current_temperature; return t != null ? `${Math.round(t)}° inside` : this.fmt(st); }
    if (d === 'media_player' && st.state === 'playing') return a.media_title || 'Playing'; if (d === 'media_player' && ['idle', 'standby', 'off', 'on'].includes(st.state)) return st.state === 'on' ? 'On' : 'Not playing';
    if (['scene', 'button', 'input_button'].includes(d)) return 'Tap to run'; if (d === 'script') return st.state === 'on' ? 'Running' : 'Tap to run'; if (d === 'camera') return 'View'; return this.fmt(st);
  }
  tint(st) {
    const d = dom(st.entity_id), c = st.attributes.device_class; if (d === 'light') { const [r, g, b] = M.lightRGB(st).map((v) => v * 255), l = (r * .3 + g * .59 + b * .11); const k = l > 150 ? 150 / l : 1; return (st.attributes.color_mode && !['brightness', 'onoff', 'color_temp', 'white'].includes(st.attributes.color_mode)) ? `rgb(${[r, g, b].map((v) => Math.round(v * k))})` : 'var(--amber)'; }
    if (d === 'lock' || d === 'alarm_control_panel') return st.state === 'triggered' ? 'var(--red)' : d === 'lock' && isOn(st) ? 'var(--red)' : 'var(--green)'; if (d === 'climate') return st.attributes.hvac_action === 'cooling' || st.state === 'cool' ? 'var(--blue)' : 'var(--heat)'; if (d === 'cover' && c === 'garage') return 'var(--red)';
    if (d === 'binary_sensor' && M.DANGER[c]) return 'var(--red)'; if (['fan', 'humidifier', 'valve', 'cover', 'vacuum'].includes(d)) return 'var(--blue)'; if (d === 'media_player') return 'var(--plum)'; return 'var(--amber)';
  }
  tile(id, { area } = {}) {
    const st = this.live(id); if (!st) return nothing; const d = dom(id), on = isOn(st) && !dead(st), off = st.state === 'unavailable', dim = d === 'light' && M.canDim(st), pct = this.drag?.id === id ? this.drag.v : on && dim ? (st.attributes.brightness ?? 255) / 2.55 : on ? 100 : 0;
    const n = this.name(id, area), s = this.sub(st), simple = ['scene', 'script', 'button', 'input_button'].includes(d), lit = on || this.drag?.id === id || this.flash === id, secure = d === 'lock' && !isOn(st) && !dead(st);
    const act = { light: on ? 'turn off' : 'turn on', switch: on ? 'turn off' : 'turn on', fan: on ? 'turn off' : 'turn on', lock: on ? 'lock' : 'open controls', cover: this.home.garage.includes(id) ? 'open controls' : on ? 'close' : 'open' }[d] || (simple ? 'run' : 'open');
    return html`<div class="tile glass ${lit ? 'lit' : ''} ${off ? 'dead' : ''} ${secure ? 'safe' : ''}" style="--c:${this.tint(st)};--f:${pct}%">
      <button class="tm" aria-label="${n} ${s}. Tap to ${act}" aria-pressed=${['light', 'switch', 'fan', 'input_boolean'].includes(d) ? on : nothing} @click=${(e) => this.tileClick(e, id)} @contextmenu=${(e) => { e.preventDefault(); }}
        @pointerdown=${(e) => this.tDown(e, id, dim)} @pointermove=${(e) => this.tMove(e)} @pointerup=${(e) => this.tUp(e)} @pointercancel=${() => this.tCancel()}>
        <span class="ti ${d === 'fan' && on ? 'spin' : ''}">${st.attributes.icon && customElements.get('ha-icon') ? html`<ha-icon .icon=${st.attributes.icon}></ha-icon>` : ic(M.entIcon(st))}</span><span class="tn">${n}</span> <span class="ts">${s}</span></button>
      ${simple ? nothing : html`<button class="tx" aria-label="${n} controls" @click=${() => this.open(id)}>${ic('b:dots-three')}</button>`}</div>`;
  }
  // Drag sideways on a dimmable light to dim it; press and hold any tile for its controls.
  tDown(e, id, dim) { if (e.button) return; const el = e.currentTarget; const r = el.getBoundingClientRect(); el.parentElement.style.setProperty('--mx', `${e.clientX - r.left}px`); el.parentElement.style.setProperty('--my', `${e.clientY - r.top}px`); this.press = { id, dim, x: e.clientX, y: e.clientY, w: r.width, el, pid: e.pointerId, v0: this.st(id).state === 'on' ? (this.st(id).attributes.brightness ?? 255) / 2.55 : 0 }; const me = this.press; this.lp = setTimeout(() => requestAnimationFrame(() => setTimeout(() => { if (this.press === me && !this.drag) { this.ate = true; this.buzz(); this.press = null; this.open(id); } }, 40)), 480); }
  tMove(e) { const p = this.press; if (!p) return; const dx = e.clientX - p.x, dy = e.clientY - p.y; if (!this.drag) { if (Math.abs(dy) > 10) return this.tCancel(); if (Math.abs(dx) > 9) { clearTimeout(this.lp); if (!p.dim) return this.tCancel(); p.moved = true; p.el.setPointerCapture(p.pid); } else return; } const v = Math.round(Math.max(0, Math.min(100, p.v0 + dx / p.w * 100))); if (v !== this.drag?.v) { this.drag = { id: p.id, v }; this.requestUpdate(); } }
  tUp() { clearTimeout(this.lp); const g = this.drag; this.press = null; if (g) { this.ate = true; setTimeout(() => { this.ate = false; }, 60); this.dimTo(g.id, g.v); setTimeout(() => { if (this.drag === g) { this.drag = null; this.requestUpdate(); } }, 900); } }
  tCancel() { clearTimeout(this.lp); this.press = null; if (this.drag) { this.drag = null; this.requestUpdate(); } }
  tileClick(e, id) { if (this.ate) { this.ate = false; return; } clearTimeout(this.lp); this.tap(id); }
  dimTo(id, v) { this.expect(id, v > 0 ? 'on' : 'off'); return v > 0 ? this.call('light', 'turn_on', { brightness_pct: v }, id) : this.call('light', 'turn_off', {}, id); }

  // Render --------------------------------------------------------------------
  render() {
    const h = this._hass; if (!h?.states) return html`<div class="fd"><canvas class="bd"></canvas></div>`;
    const p = this.path, T = this.tabs(), cur = p[0] || '', known = T.some((t) => t[0] === cur), { wide, sheet, idle, scrolled } = this.ui;
    const V = { '3d': view3d, calendar, vacation: pages.vacation, alerts: pages.alerts, health: pages.health, '': pages.home, rooms: p[1] ? pages.room : pages.rooms, lights: pages.lights, climate: pages.climate, security: pages.security, media: pages.media, energy: pages.energy, automations: pages.automations, settings: pages.settings, more: pages.more }[cur] || pages.home;
    return html`<div class="fd ${wide ? 'wide' : 'phone'} g-${this.glass} ${this.hero && !scrolled ? 'hero' : 'calm'} ${idle ? 'idle' : ''} p-${cur || 'home'} ${this.v3d && cur === '3d' ? 'ed3' : ''}">
      <canvas class="bd" aria-hidden="true"></canvas><div class="shade" aria-hidden="true"></div>
      <main class="scroll" @scroll=${this.onScroll} ?inert=${!!sheet || idle}><div class="page" id="page">${V(this, p[1])}</div></main>
      <nav class="bar glass" data-lens="26" data-bend="58" data-soft="5" aria-label="Main" ?inert=${!!sheet || idle}>
        ${wide ? html`<span class="mark" aria-hidden="true"><svg viewBox="-4 -4 248 140">${LOGO}</svg></span>` : nothing}<i class="drop" aria-hidden="true"></i>
        ${T.map(([k, i, l]) => html`<button aria-current=${cur === k || (!known && k === (wide ? 'settings' : 'more')) ? 'page' : nothing} @click=${() => (cur === k && !p[1] ? this.renderRoot.querySelector('.scroll').scrollTo({ top: 0, behavior: 'smooth' }) : this.go('/' + k))}>${ic(cur === k ? i.replace('dots-three-circle', 'b:dots-three-circle') : (['house', 'squares-four', 'cube', 'lightbulb', 'thermometer-simple', 'shield-check', 'music-notes', 'lightning', 'gear-six', 'dots-three-circle', 'calendar-blank'].includes(i) ? 'b:' + i : i))}<span>${l}</span></button>`)}</nav>
      ${sheet ? html`<div class="veil" @click=${() => this.sheet(null)}></div>${sheetView(this, sheet)}` : nothing}
      <div class="toasts" role="status" aria-live="polite">${repeat(this.ui.toasts, (t) => t.k, (t) => html`<div class="toast glass ${t.bad ? 'bad' : ''}">${ic(t.icon === 'check-circle' ? 'b:check' : t.icon)}<span>${t.text}</span></div>`)}</div>
      ${h.connected === false ? html`<div class="offline glass" role="alert">${ic('wifi-slash')}<span>Reconnecting to your home…</span></div>` : nothing}
      ${idle ? ((clock) => PH.saver(this, clock) || html`<div class="saver" @click=${() => this.poke()}>${clock}</div>`)(html`<b>${this.time()}</b><span>${this.clock.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}${h.states[this.home.weather] ? `, ${Math.round(h.states[this.home.weather].attributes.temperature)}°` : ''}</span>`) : nothing}
    </div>`;
  }
  time() { return this.clock.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit', hour12: this._hass.locale?.time_format === '24' ? false : undefined }).replace(/\s?[AP]M/i, ''); }
}
export { tempTrack };
if (!customElements.get('faraday-panel')) customElements.define('faraday-panel', FaradayPanel);
