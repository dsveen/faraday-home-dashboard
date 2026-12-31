import { html, nothing } from 'lit';
import { ic } from './widgets.js';
import { frame } from './sheets.js';
import { head } from './pages.js';
import { WX } from './model.js';
// Every calendar in Home Assistant, side by side. Events are read through Home Assistant's own calendar commands.
const HUES = ['#8fc7ff', '#ffcf8f', '#9fe3b4', '#f7adc9', '#cbb8ff', '#ffe27a', '#7fe0de', '#ffb29c'];
const DAY = 864e5, FRESH = 3e5;
const day0 = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()), plus = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n), two = (n) => String(n).padStart(2, '0');
const key = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`, unkey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
const h12 = (p) => ({ hour: 'numeric', minute: '2-digit', hour12: p.hass.locale?.time_format === '24' ? false : undefined }), clock = (p, d) => d.toLocaleTimeString([], h12(p)).replace(':00', '');
const ALL = (p) => p.home.calendars, on = (p) => ALL(p).filter((i) => !(p.cfg.calendarsOff || []).includes(i));
const hue = (p, id) => HUES[ALL(p).indexOf(id) % HUES.length], can = (p, id, f) => (p.st(id)?.attributes.supported_features || 0) & f && p.st(id).state !== 'unavailable';
const local = { get() { try { return new Set(JSON.parse(localStorage.getItem('faraday.calhide') || '[]')); } catch { return new Set(); } }, set(s) { try { localStorage.setItem('faraday.calhide', JSON.stringify([...s])); } catch { /* private mode */ } } };
const veiled = (p) => (p.calHide ??= local.get()), seen = (p) => on(p).filter((i) => !veiled(p).has(i));
function weekStart(p) { const w = p.hass.locale?.first_weekday, i = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'].indexOf(w); if (i >= 0) return i; try { const l = new Intl.Locale(p.hass.locale?.language || p.hass.language || 'en-US'), f = (l.getWeekInfo?.() || l.weekInfo)?.firstDay; return f ? f % 7 : 0; } catch { return 0; } }

const parse = (x) => (x?.date ? unkey(x.date) : new Date(x?.dateTime ?? x)), whole = (x) => !!x?.date || /^\d{4}-\d\d-\d\d$/.test(x);
function tidy(e, id) {
  const all = whole(e.start), s = all && !e.start.date ? unkey(e.start) : parse(e.start), z = all && !e.end?.date ? unkey(e.end) : parse(e.end), end = z > s ? z : all ? plus(s, 1) : s;
  return { ...e, id, all, s, e: end, t: (e.summary || '').trim() || 'Busy', last: day0(end > s ? new Date(end - 1) : s) };
}
// Ask for a stretch of days once, then keep it for five minutes
function load(p, a, b) {
  p.cev ??= new Map(); const now = Date.now();
  for (const id of on(p)) { const k = `${id}|${+a}|${+b}`, c = p.cev.get(k) || {}; if (c.t && now - c.t < (c.bad ? 6e4 : FRESH)) continue; p.cev.set(k, { ...c, t: now, busy: !c.list });
    p.hass.callApi('GET', `calendars/${id}?start=${encodeURIComponent(a.toISOString())}&end=${encodeURIComponent(b.toISOString())}`).then((r) => p.cev.set(k, { t: now, list: (r || []).map((e) => tidy(e, id)) }), () => p.cev.set(k, { t: now, list: c.list, bad: true })).then(() => p.requestUpdate()); }
  if (p.cev.size > 90) for (const [k, c] of p.cev) if (now - c.t > FRESH * 2) p.cev.delete(k);
}
function events(p, a, b, ids = seen(p)) {
  const out = []; for (const id of ids) for (const e of p.cev?.get(`${id}|${+a}|${+b}`)?.list || []) out.push(e);
  return out.sort((x, y) => day0(x.s) - day0(y.s) || y.all - x.all || x.s - y.s || x.t.localeCompare(y.t));
}
const state = (p, a, b) => on(p).map((id) => ({ id, ...(p.cev?.get(`${id}|${+a}|${+b}`) || {}) }));
const stale = (p) => { for (const c of p.cev?.values() || []) c.t = 0; p.requestUpdate(); };
const onDay = (L, d) => L.filter((e) => day0(e.s) <= d && e.last >= d);
const when = (p, e, d) => { if (e.all) return 'All day'; const a = +day0(e.s) === +d, z = +e.last === +d; return a && z ? (+e.e > +e.s ? `${clock(p, e.s)} to ${clock(p, e.e)}` : clock(p, e.s)) : a ? `From ${clock(p, e.s)}` : z ? `Until ${clock(p, e.e)}` : 'All day'; };
const nice = (p, d, o = { weekday: 'long', month: 'long', day: 'numeric' }) => { const n = Math.round((day0(d) - day0(p.clock)) / DAY); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : d.toLocaleDateString([], o); };

const row = (p, e, d, label) => html`<button class="row ev7" style="--c:${hue(p, e.id)}" @click=${() => p.sheet({ type: 'event', e })}><i></i><span class="wn2">${e.t}<small>${[label, label ? when(p, e, d).replace(/^(All|From|Until)/, (x) => x.toLowerCase()) : when(p, e, d), e.location?.split('\n')[0]].filter(Boolean).join(', ')}</small></span></button>`;

// ---------------------------------------------------------------- Home screen
export function comingUp(p) {
  if (!on(p).length) return null; const a = day0(p.clock), b = plus(a, 8); load(p, a, b); const now = new Date(), L = events(p, a, b).filter((e) => (e.all ? e.last >= a : e.e > now || (+e.e === +e.s && e.s > now)));
  const L2 = L.slice(0, 4); if (!L2.length) return null;
  return html`<div class="list glass">${L2.map((e) => { const d = day0(e.s) < a ? a : day0(e.s); return row(p, e, d, nice(p, d, { weekday: 'long' })); })}</div>`;
}

// ---------------------------------------------------------------- Page
export function calendar(p) {
  if (!ALL(p).length) return html`${head(p, 'Calendar')}<div class="glass su7">${connect(p)}</div>`;
  const today = day0(p.clock), c = (p.cal ??= { day: key(today), m: new Date(today.getFullYear(), today.getMonth(), 1), auto: key(today) }); if (c.auto !== key(today)) { if (c.day === c.auto) { c.day = key(today); c.m = new Date(today.getFullYear(), today.getMonth(), 1); } c.auto = key(today); }
  c.v ??= view.get(); const V = { month, week, day, list }[c.v] || month, sel = unkey(c.day), R = V.range(p, c, sel, today); load(p, R.a, R.b); p.calR = { a: R.a, b: R.b };
  const L = events(p, R.a, R.b), S = state(p, R.a, R.b), bad = S.filter((x) => x.bad), busy = S.some((x) => x.busy), mk = on(p).filter((i) => can(p, i, 1));
  const pick = (d, v) => { c.day = key(d); c.m = new Date(d.getFullYear(), d.getMonth(), 1); if (v) { c.v = v; view.set(v); } p.requestUpdate(); };
  const go = (k) => { if (c.v !== 'month') return pick(plus(sel, k * (c.v === 'week' ? 7 : 1))); const m = new Date(c.m.getFullYear(), c.m.getMonth() + k, 1); pick(today.getFullYear() === m.getFullYear() && today.getMonth() === m.getMonth() ? today : m); };
  const x = { p, c, sel, today, L, busy, mk, pick, ...R }, unit = { month: 'month', week: 'week', day: 'day' }[c.v];
  return html`${head(p, 'Calendar', '', html`<div class="hb7">${mk.length ? html`<button class="btn" @click=${() => add(p, sel)}>${ic('b:plus')}${p.ui.wide ? 'Add event' : 'Add'}</button>` : nothing}${p.admin ? html`<button class="btn" @click=${() => p.sheet({ type: 'calendars' })}>Calendars</button>` : nothing}</div>`)}
    ${bad.length ? html`<div class="glass er4" role="status">${ic('warning-circle')}<span>${bad.map((q) => p.name(q.id)).join(', ')} couldn’t be loaded. Trying again in a minute.</span></div>` : nothing}
    <div class="tb7"><div class="vb7"><div class="seg glass" role="group" aria-label="View">${[['month', 'Month'], ['week', 'Week'], ['day', 'Day'], ['list', 'List']].map(([k, l]) => html`<button aria-pressed=${c.v === k} @click=${() => { c.v = k; view.set(k); c.m = new Date(sel.getFullYear(), sel.getMonth(), 1); p.requestUpdate(); p.renderRoot.querySelector('.scroll').scrollTop = 0; }}><span>${l}</span></button>`)}</div></div>
    <div class="mh7 ${c.v}"><h2 aria-live="polite">${R.title}</h2>${unit ? html`${(c.v === 'month' ? +c.m === +new Date(today.getFullYear(), today.getMonth(), 1) : R.a <= today && today < R.b) ? nothing : html`<button class="link" @click=${() => pick(today)}>Today</button>`}<button class="ib" aria-label="Previous ${unit}" @click=${() => go(-1)}>${ic('b:caret-left')}</button><button class="ib" aria-label="Next ${unit}" @click=${() => go(1)}>${ic('b:caret-right')}</button>` : nothing}</div></div>
    ${V(x)}${on(p).length > 1 ? html`<div class="lg7" role="group" aria-label="Calendars shown on this screen">${on(p).map((i) => html`<button style="--c:${hue(p, i)}" aria-pressed=${!veiled(p).has(i)} @click=${() => { const h = veiled(p); h.has(i) ? h.delete(i) : h.add(i); local.set(h); p.requestUpdate(); }}><i></i>${p.name(i)}</button>`)}</div>` : nothing}`;
}
const view = { get() { try { return localStorage.getItem('faraday.calview') || 'month'; } catch { return 'month'; } }, set(v) { try { localStorage.setItem('faraday.calview', v); } catch { /* private mode */ } } };
const spoken = (d, E) => `${d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' })}, ${E.length ? `${E.length} ${E.length === 1 ? 'event' : 'events'}` : 'no events'}`;
const none = (busy, t = 'Nothing planned.') => html`<p class="glass no7" role="status">${busy ? 'Loading events' : t}</p>`;

const openDay = (p, d) => p.sheet({ type: 'daysheet', id: key(d) });
function month({ p, c, sel, today, L, busy, pick, a, n }) {
  const D = Array.from({ length: n }, (_, i) => plus(a, i)), k = 3, T = onDay(L, today);
  const keys = (e) => { const q = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]; if (!q) return; e.preventDefault(); pick(plus(sel, q)); p.updateComplete.then(() => p.renderRoot.querySelector('.dc7[tabindex="0"]')?.focus()); };
  return html`<section class="glass mo7" aria-label="Month">
      <div class="wk7" aria-hidden="true">${D.slice(0, 7).map((d) => html`<span>${d.toLocaleDateString([], { weekday: p.ui.wide ? 'short' : 'narrow' })}</span>`)}</div>
      <div class="gr7" @keydown=${keys}>${D.map((d) => { const E = onDay(L, d); return html`<button class="dc7 ${d.getMonth() !== c.m.getMonth() ? 'out' : ''} ${+d === +today ? 'now' : ''}" tabindex=${+d === +sel ? 0 : -1} aria-haspopup="dialog" @click=${() => { c.day = key(d); openDay(p, d); }}><span class="vh">${spoken(d, E)}</span><b aria-hidden="true">${d.getDate()}</b>${p.ui.wide ? html`<span class="pl7" aria-hidden="true">${E.slice(0, E.length > k ? k - 1 : k).map((e) => html`<em style="--c:${hue(p, e.id)}" class=${e.all ? 'all' : ''}>${e.all || +day0(e.s) !== +d ? '' : html`<u>${clock(p, e.s)}</u> `}${e.t}</em>`)}${E.length > k ? html`<em class="mo">${E.length - k + 1} more</em>` : nothing}</span>` : html`<span class="dt7">${[...new Set(E.map((e) => e.id))].slice(0, 4).map((i) => html`<i style="--c:${hue(p, i)}"></i>`)}</span>`}</button>`; })}</div>
    </section>${!p.ui.wide && today >= a && today < plus(a, n) ? html`<section class="dy7" aria-label="Today"><div class="sh"><h2>Today</h2></div>${T.length ? html`<div class="list glass">${T.map((e) => row(p, e, today))}</div>` : none(busy)}</section>` : nothing}`;
}
month.range = (p, c) => { const o = (c.m.getDay() - weekStart(p) + 7) % 7, a = plus(c.m, -o), n = Math.ceil((o + new Date(c.m.getFullYear(), c.m.getMonth() + 1, 0).getDate()) / 7) * 7; return { a, b: plus(a, n), n, title: c.m.toLocaleDateString([], { month: 'long', year: 'numeric' }) }; };

// Weather for a day, when the home has a forecast
function sky(p, d) { const f = (p.fc || []).find((x) => x.is_daytime !== false && key(new Date(x.datetime)) === key(d)); return f ? html`<span class="sk7" title=${(WX[f.condition] || [])[1] || ''}>${ic((WX[f.condition] || ['cloud'])[0])}${Math.round(f.temperature)}°${f.templow != null ? html`<small>${Math.round(f.templow)}°</small>` : nothing}</span>` : nothing; }
const note = (e) => (e.n ??= e.description ? plain(e.description).replace(/\s+/g, ' ').slice(0, 160) : '');
const past = (p, e) => (e.all ? e.last < day0(p.clock) : +e.e < Date.now());
const card = (p, e, d, from) => html`<button class="ec7 ${e.all ? 'all' : ''} ${past(p, e) ? 'past' : ''}" style="--c:${hue(p, e.id)}" @click=${() => p.sheet({ type: 'event', e, from })}><span class="tm7">${when(p, e, d)}</span><b>${e.t}</b>${e.location ? html`<span class="lo7">${ic('map-pin')}<span>${e.location.split('\n')[0]}</span></span>` : nothing}${note(e) ? html`<span class="nt7">${note(e)}</span>` : nothing}<span class="cn7">${p.name(e.id)}</span></button>`;
// Events at the same time share the width of their day
function lanes(E, d) {
  const T = E.map((e) => ({ e, a: Math.max(0, (e.s - d) / 36e5), b: Math.min(24, Math.max((e.e - d) / 36e5, (e.s - d) / 36e5 + .5)) })).sort((x, y) => x.a - y.a || y.b - x.b);
  let G = [], end = -1; const close = () => { const n = Math.max(1, ...G.map((x) => x.l + 1)); G.forEach((x) => { x.n = n; }); G = []; };
  for (const x of T) { if (x.a >= end) { close(); end = -1; } const used = new Set(G.filter((y) => y.b > x.a).map((y) => y.l)); x.l = 0; while (used.has(x.l)) x.l++; G.push(x); end = Math.max(end, x.b); } close(); return T;
}
const span = (T) => [Math.floor(Math.min(7, ...T.map((x) => x.a))), Math.ceil(Math.max(21, ...T.map((x) => x.b)))];
const across = (e, d) => e.all || (day0(e.s) < d && e.last > d);
function week({ p, today, L, busy, mk, a, b }) {
  const wide = p.ui.wide, D = Array.from({ length: 7 }, (_, i) => plus(a, i)), at = (d) => Math.round((d - a) / DAY);
  // All-day and longer events run across the days as bars
  const long = L.filter((e) => e.all || at(e.last) - at(day0(e.s)) > 1 || e.e - e.s >= DAY), B = [], rows = []; for (const e of long) { const x = { e, f: Math.max(0, at(day0(e.s))), t: Math.min(6, at(e.last)) }; if (x.t < 0 || x.f > 6) continue; let r = 0; while (rows[r]?.some((y) => y.f <= x.t && y.t >= x.f)) r++; (rows[r] ??= []).push(x); x.r = r; B.push(x); }
  const T = D.map((d) => lanes(onDay(L, d).filter((e) => !long.includes(e)), d)), [h0, h1] = span(T.flat()), now = new Date(), nh = now.getHours() + now.getMinutes() / 60, H = Array.from({ length: h1 - h0 }, (_, i) => h0 + i), hl = (h) => { const t = clock(p, new Date(2001, 0, 1, h)); return wide ? t : t.replace(/\s?([AP])M/i, (_, x) => x.toLowerCase()); };
  const tap = (e, d) => { if (e.target !== e.currentTarget) return; if (!wide || !mk.length) return openDay(p, d); const r = e.currentTarget.getBoundingClientRect(); add(p, d, Math.min(23, h0 + Math.floor((e.clientY - r.top) / r.height * (h1 - h0)))); };
  return html`<section class="glass wg7" aria-label="Week" aria-busy=${busy} style="--n:${h1 - h0}"><div class="wh7"><span></span>${D.map((d) => html`<button class=${+d === +today ? 'td7' : ''} aria-haspopup="dialog" @click=${() => openDay(p, d)}><span class="vh">${spoken(d, onDay(L, d))}</span><span aria-hidden="true">${d.toLocaleDateString([], { weekday: wide ? 'short' : 'narrow' })}</span><b aria-hidden="true">${d.getDate()}</b>${wide ? sky(p, d) : nothing}</button>`)}</div>
    ${B.length ? html`<div class="wb7">${B.map(({ e, f, t, r }) => html`<button class=${past(p, e) ? 'past' : ''} style="--c:${hue(p, e.id)};grid-area:${r + 1} / ${f + 2} / auto / ${t + 3}" @click=${() => p.sheet({ type: 'event', e })}>${e.t}</button>`)}</div>` : nothing}
    <div class="wt7"><div class="hr7" aria-hidden="true">${H.map((h) => html`<span>${hl(h)}</span>`)}</div>${D.map((d, i) => html`<div class="wc7 ${+d === +today ? 'td7' : ''}" @click=${(e) => tap(e, d)}>${T[i].map((x) => html`<button class="we7 ${past(p, x.e) ? 'past' : ''} ${x.b - x.a < 1 ? 'xs' : x.b - x.a < 1.6 ? 'sm' : ''}" style="--c:${hue(p, x.e.id)};--a:${x.a - h0};--l:${x.b - x.a};left:${x.l / x.n * 100}%;width:calc(${100 / x.n}% - 2px)" @click=${() => p.sheet({ type: 'event', e: x.e })}><b>${x.e.t}</b><span class=${wide ? '' : 'vh'}>${when(p, x.e, d)}</span>${wide && x.e.location ? html`<small>${x.e.location.split('\n')[0]}</small>` : nothing}</button>`)}${+d === +today && nh >= h0 && nh <= h1 ? html`<i class="nl7" style="top:calc(var(--h) * ${nh - h0})"></i>` : nothing}</div>`)}</div></section>`;
}
week.range = (p, c, sel) => { const a = plus(sel, -((sel.getDay() - weekStart(p) + 7) % 7)), z = plus(a, 6), y = a.getFullYear() !== z.getFullYear(), m = { month: 'short', day: 'numeric' }; return { a, b: plus(a, 7), title: `${a.toLocaleDateString([], y ? { ...m, year: 'numeric' } : m)} to ${z.toLocaleDateString([], { ...(a.getMonth() === z.getMonth() ? { day: 'numeric' } : m) })}${y || a.getMonth() !== z.getMonth() ? `, ${z.getFullYear()}` : ''}` }; };

const PX = 58;
function day({ p, sel, today, L, busy, mk }) {
  const E = onDay(L, sel), W = E.filter((e) => across(e, sel)), T = lanes(E.filter((e) => !W.includes(e)), sel), [h0, h1] = span(T), now = new Date(), nh = (now - sel) / 36e5, live = +sel === +today && nh >= h0 && nh <= h1;
  const tap = (e) => { if (e.target !== e.currentTarget || !mk.length) return; add(p, sel, Math.min(23, h0 + Math.floor((e.clientY - e.currentTarget.getBoundingClientRect().top) / PX))); };
  return html`<div class="da7">${W.length ? html`<section class="wa7" aria-label="All day">${W.map((e) => card(p, e, sel))}</section>` : nothing}${!E.length ? none(busy) : nothing}
    <section class="glass tl7" aria-label="Hour by hour"><div class="hr7" aria-hidden="true">${Array.from({ length: h1 - h0 }, (_, i) => html`<span style="height:${PX}px">${clock(p, new Date(2001, 0, 1, h0 + i))}</span>`)}</div><div class="tr7" style="height:${(h1 - h0) * PX}px;--h:${PX}px" @click=${tap}>${T.map((x) => html`<div class="sl7 ${x.b - x.a < .8 ? 'xs' : x.b - x.a < 1.4 ? 'sm' : ''}" style="top:${(x.a - h0) * PX}px;height:${(x.b - x.a) * PX - 3}px;left:${x.l / x.n * 100}%;width:calc(${100 / x.n}% - 4px)">${card(p, x.e, sel)}</div>`)}${live ? html`<i class="nl7" style="top:${(nh - h0) * PX}px"></i>` : nothing}</div></section></div>`;
}
day.range = (p, c, sel) => ({ a: sel, b: plus(sel, 1), title: html`${nice(p, sel)}${sky(p, sel)}` });

function list({ p, L, a, b, busy }) {
  const D = []; for (let d = a; d < b; d = plus(d, 1)) { const E = L.filter((e) => +day0(e.s) === +d || (+d === +a && e.s < a && e.last >= a)); if (E.length) D.push([d, E]); }
  return D.length ? html`<div class="li7">${D.map(([d, E]) => html`<section><h3>${nice(p, d)}${sky(p, d)}</h3><div class="list glass">${E.map((e) => row(p, e, d, +e.last > +day0(e.s) ? `Until ${e.last.toLocaleDateString([], { month: 'long', day: 'numeric' })}` : ''))}</div></section>`)}</div>` : none(busy, 'Nothing planned in the next 60 days.');
}
list.range = (p, c, sel, today) => ({ a: today, b: plus(today, 60), title: 'Next 60 days' });

// ---------------------------------------------------------------- One day, as a pop-up
export function daysheet(p, { id }) {
  const d = unkey(id), a = p.calR?.a <= d && d < p.calR?.b ? p.calR.a : d, b = a === d ? plus(d, 1) : p.calR.b; load(p, a, b); const E = onDay(events(p, a, b), d), busy = state(p, a, b).some((x) => x.busy), mk = on(p).filter((i) => can(p, i, 1)), n = nice(p, d), full = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
  return frame(p, n, [n === full ? '' : full, E.length ? `${E.length}\u00a0${E.length === 1 ? 'event' : 'events'}` : ''].filter(Boolean).join(', '), 'calendar-blank', E.length ? html`<div class="ds8">${E.map((e) => card(p, e, d, id))}</div>` : html`<p class="hint" role="status">${busy ? 'Loading events' : 'Nothing planned.'}</p>`,
    html`<button class="link" @click=${() => { p.cal && Object.assign(p.cal, { day: id, m: new Date(d.getFullYear(), d.getMonth(), 1), v: 'day' }); view.set('day'); p.sheet(null); }}>See it by the hour</button>${mk.length ? html`<button class="btn pri" @click=${() => add(p, d)}>${ic('b:plus')}Add event</button>` : nothing}`);
}

// ---------------------------------------------------------------- One event
const plain = (s) => { const d = new DOMParser().parseFromString(String(s).replace(/<br\s*\/?>|<\/p>/gi, '\n'), 'text/html'); return (d.body.textContent || '').trim().slice(0, 1500); };
export function event(p, { e, ask, from }) {
  const one = +day0(e.s) === +e.last, dl = (d) => d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' }), t = e.all ? (one ? dl(e.s) : `${dl(e.s)} to ${dl(e.last)}`) : one ? `${dl(e.s)}, ${when(p, e, day0(e.s))}` : `${dl(e.s)}, ${clock(p, e.s)} to ${dl(e.last)}, ${clock(p, e.e)}`, rep = !!(e.recurrence_id || e.rrule), del = can(p, e.id, 2) && e.uid;
  const backTo = from ? html`<button class="btn" @click=${() => p.sheet({ type: 'daysheet', id: from })}>Back to the day</button>` : html`<span></span>`;
  const kill = async () => { try { await p.hass.callWS({ type: 'calendar/event/delete', entity_id: e.id, uid: e.uid, ...(e.recurrence_id ? { recurrence_id: e.recurrence_id } : {}) }); p.sheet(from ? { type: 'daysheet', id: from } : null); p.toast('Event deleted', 'check-circle'); stale(p); } catch (x) { p.toast(`Couldn’t delete it. ${x?.message && x.message.length < 90 ? x.message : 'Try again in a moment.'}`, 'warning-circle', true); } };
  return frame(p, e.t, '', 'calendar-blank', html`<div class="list in"><div class="row"><span class="wi">${ic('clock')}</span><span class="wn2">${t}${e.all ? html`<small>All day</small>` : nothing}${rep ? html`<small>Repeats</small>` : nothing}</span></div>${e.location ? html`<div class="row"><span class="wi">${ic('map-pin')}</span><span class="wn2">${e.location}</span></div>` : nothing}<div class="row"><span class="wi"><i class="cd7" style="--c:${hue(p, e.id)}"></i></span><span class="wn2">${p.name(e.id)}</span></div></div>${e.description ? html`<p class="ds7">${plain(e.description)}</p>` : nothing}${ask ? html`<p class="hint" role="alert">Delete ${rep ? 'this one from' : 'it from'} ${p.name(e.id)}? It’s removed for everyone who shares that calendar.</p>` : nothing}`,
    del ? (ask ? html`<button class="link" @click=${() => p.sheet({ type: 'event', e, from })}>Keep it</button><button class="btn red4" @click=${kill}>Delete</button>` : html`<button class="link" @click=${() => p.sheet({ type: 'event', e, ask: true, from })}>Delete event</button>${backTo}`) : from ? html`<span></span>${backTo}` : null);
}

// ---------------------------------------------------------------- Add
function add(p, d, at) { const L = on(p).filter((i) => can(p, i, 1)), n = new Date(), h = Math.min(22, at ?? (+d === +day0(n) ? n.getHours() + 1 : 9)); p.nev = { id: L.includes(p.lastCal) ? p.lastCal : L[0], t: '', all: false, d: key(d), z: key(d), a: `${two(h)}:00`, b: `${two(h + 1)}:00`, w: '' }; p.sheet({ type: 'newevent' }); }
export function newevent(p) {
  const v = p.nev, set = (o) => { Object.assign(v, o, { err: null }); p.requestUpdate(); }, L = on(p).filter((i) => can(p, i, 1)); if (!v) return nothing; const f = (l, i) => html`<label class="in4">${l}${i}</label>`;
  const save = async () => {
    const bad = (m, q) => { v.err = m; p.requestUpdate(); p.renderRoot.querySelector(q)?.focus(); }; if (v.busy) return; if (!v.t.trim()) return bad('Give the event a name.', '.n7'); if (!v.d || (v.all && !v.z)) return bad('Pick a day.', '.d7'); if (!v.all && (!v.a || !v.b)) return bad('Pick a start and an end time.', '.d7');
    let s, e; if (v.all) { if (v.z < v.d) return bad('The last day is before the first day.', '.d7'); s = v.d; e = key(plus(unkey(v.z), 1)); } else { const at = (t, n) => { const [h, m] = t.split(':').map(Number), x = plus(unkey(v.d), n); x.setHours(h, m); return x.toISOString(); }; if (v.a === v.b) return bad('The end time is the same as the start.', '.d7'); s = at(v.a, 0); e = at(v.b, v.b < v.a ? 1 : 0); }
    v.busy = true; p.requestUpdate(); try { await p.hass.callWS({ type: 'calendar/event/create', entity_id: v.id, event: { summary: v.t.trim(), dtstart: s, dtend: e, ...(v.w.trim() ? { location: v.w.trim() } : {}) } }); p.lastCal = v.id; if (p.cal) { const d = unkey(v.d); p.cal.day = v.d; p.cal.m = new Date(d.getFullYear(), d.getMonth(), 1); } p.sheet(null); p.toast(`Added to ${p.name(v.id)}`, 'check-circle'); stale(p); setTimeout(() => stale(p), 4000); }
    catch (x) { v.err = `The calendar didn’t accept it. ${x?.message && x.message.length < 120 ? x.message : 'Check the connection and try again.'}`; } v.busy = false; p.requestUpdate();
  };
  return frame(p, 'Add event', '', 'calendar-blank', html`<div class="fm7">${f('Name', html`<input class="n7" autofocus type="text" maxlength="200" .value=${v.t} @input=${(e) => set({ t: e.target.value })} @keydown=${(e) => e.key === 'Enter' && save()}>`)}
    <div class="list in"><div class="row set"><span class="wn2">All day</span><button class="sw" role="switch" aria-checked=${v.all} aria-label="All day" @click=${() => set({ all: !v.all })}><i></i></button></div></div>
    <div class="g7">${f(v.all ? 'First day' : 'Day', html`<input class="d7" type="date" .value=${v.d} @change=${(e) => set({ d: e.target.value, z: v.z < e.target.value ? e.target.value : v.z })}>`)}${v.all ? f('Last day', html`<input type="date" .value=${v.z} min=${v.d} @change=${(e) => set({ z: e.target.value })}>`) : html`${f('Starts', html`<input type="time" .value=${v.a} @change=${(e) => { const [h, m] = (e.target.value || v.a).split(':').map(Number); set({ a: e.target.value, b: `${two((h + 1) % 24)}:${two(m)}` }); }}>`)}${f('Ends', html`<input type="time" .value=${v.b} @change=${(e) => set({ b: e.target.value })}>`)}`}</div>${!v.all && v.b && v.b < v.a ? html`<p class="hint">Ends the next day.</p>` : nothing}
    ${f('Place (optional)', html`<input type="text" maxlength="200" .value=${v.w} @input=${(e) => set({ w: e.target.value })}>`)}
    ${L.length > 1 ? html`<div class="chips" role="group" aria-label="Calendar"><h3>Calendar</h3><div>${L.map((i) => html`<button aria-pressed=${v.id === i} @click=${() => set({ id: i })}>${p.name(i)}</button>`)}</div></div>` : nothing}${v.err ? html`<p class="warn4" role="alert">${ic('warning-circle')}<span>${v.err}</span></p>` : nothing}</div>`, html`<span></span><button class="btn pri" ?disabled=${v.busy} @click=${save}>${v.busy ? 'Adding…' : 'Add event'}</button>`);
}

// ---------------------------------------------------------------- Connect and choose
export const leave = (p, d) => { p.sheet(null); if (p.hass.demo) return; history.pushState(null, '', `/config/integrations/dashboard/add?domain=${d}`); window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } })); };
const HOW = [['google', 'Google Calendar', 'Shows events and can add them. Needs a one-time Google key.'], ['caldav', 'Apple Calendar, with sign-in', 'Shows events and can add them. Choose CalDAV with the address https://caldav.icloud.com and an app-specific password from Apple.'], ['remote_calendar', 'Calendar link: Apple, Outlook, school or team', 'Paste the sharing link. It starts with webcal:// or ends in .ics. View only.'], ['local_calendar', 'A new family calendar', 'Kept on this hub, with nothing to sign in to.']];
const connect = (p) => html`<b class="ct7">${ALL(p).length ? 'Connect another' : 'Connect a calendar'}</b>${p.admin ? html`<p class="fine">Home Assistant asks for the sign-in. The calendar then appears here by itself.</p><div class="list in">${HOW.map(([d, l, s]) => html`<button class="row" @click=${() => leave(p, d)}><span class="wn2">${l}<small>${s}</small></span>${ic('b:caret-right', 'cr')}</button>`)}</div>` : html`<p class="fine">The person who looks after this home can connect one in Home Assistant.</p>`}`;
export function calendars(p) {
  const off = new Set(p.cfg.calendarsOff || []); return frame(p, 'Calendars', 'What everyone sees on the dashboard.', 'calendar-blank', html`<div class="list in">${ALL(p).map((i) => html`<div class="row set"><i class="cd7" style="--c:${hue(p, i)}"></i><span class="wn2">${p.name(i)}<small>${p.st(i).state === 'unavailable' ? 'Not responding' : can(p, i, 1) ? 'Events can be added here' : 'View only'}</small></span><button class="sw" role="switch" aria-checked=${!off.has(i)} aria-label=${p.name(i)} @click=${() => { off.has(i) ? off.delete(i) : off.add(i); p.save({ calendarsOff: [...off] }); }}><i></i></button></div>`)}</div><p class="hint">Anyone who can see a wall screen can read these. Turn off anything private.</p><div>${connect(p)}</div>`);
}
