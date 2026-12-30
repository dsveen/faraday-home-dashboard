import { html, nothing } from 'lit';
import { ic } from './widgets.js';
import { frame } from './sheets.js';
import * as M from './model.js';
const { cap } = M;
// Pick something to play: search and browse go through Home Assistant's own media player commands.
const F = { play: 512, browse: 131072, queue: 2097152, search: 4194304, shuffle: 32768, pause: 1 };
const feat = (p, id) => p.st(id)?.attributes.supported_features || 0;
export const canPlay = (p, id) => p.st(id) && p.st(id).state !== 'unavailable' && feat(p, id) & F.play && feat(p, id) & (F.browse | F.search);
const last = { get() { try { return localStorage.getItem('faraday.speaker'); } catch { return null; } }, set(v) { try { localStorage.setItem('faraday.speaker', v); } catch { /* private mode */ } } };
const plat = (p, id) => p.hass.entities?.[id]?.platform;
const isTv = (p, id) => p.st(id)?.attributes.device_class === 'tv';
const twin = (p, id) => `${p.name(id).toLowerCase()}|${p.home.area[id] || ''}`;

// One speaker can show up twice, once from its maker and once from Music Assistant. Keep the one that can search.
export function speakers(p) {
  const by = new Map(); for (const id of p.home.media) if (canPlay(p, id)) { const k = twin(p, id), o = by.get(k); if (!o || (feat(p, id) & F.search && !(feat(p, o) & F.search))) by.set(k, id); }
  return [...by.values()].sort((a, b) => !!(feat(p, b) & F.search) - !!(feat(p, a) & F.search) || isTv(p, a) - isTv(p, b) || p.name(a).localeCompare(p.name(b)));
}
export const searchable = (p) => speakers(p).some((i) => feat(p, i) & F.search);
function best(p, id) {
  const L = speakers(p); if (id) return L.includes(id) ? id : L.find((i) => twin(p, i) === twin(p, id)) || L[0]; const S = L.filter((i) => feat(p, i) & F.search), P = S.length ? S : L;
  return P.find((i) => p.st(i).state === 'playing') || P.find((i) => i === last.get()) || P[0];
}
export function openMusic(p, id) { const s = best(p, id); p.mu = { id: s, q: '', path: [] }; p.sheet({ type: 'music' }); if (s) browse(p); }

const say = (e) => (e?.message && e.message.length < 120 ? e.message : 'Check that the speaker and the music service are connected.');
async function browse(p, item) {
  const m = p.mu, n = (m.n = (m.n || 0) + 1); if (!(feat(p, m.id) & F.browse)) { m.list = null; m.busy = false; p.requestUpdate(); return; } m.busy = true; m.err = null; p.requestUpdate();
  try { const r = await p.hass.callWS({ type: 'media_player/browse_media', entity_id: m.id, ...(item ? { media_content_id: item.media_content_id, media_content_type: item.media_content_type } : {}) }); if (p.mu !== m || m.n !== n) return; m.list = (r.children || []).filter((c) => !/^media-source:\/\/(tts|camera|image|image_upload|ai_task)\b/.test(c.media_content_id || '')); }
  catch (e) { if (p.mu !== m || m.n !== n) return; m.list = null; m.err = { t: item ? 'That didn’t open' : 'Couldn’t load this speaker’s music', s: say(e), again: () => browse(p, item) }; }
  m.busy = false; p.requestUpdate();
}
async function find(p) {
  const m = p.mu, q = m.q.trim(), n = (m.n = (m.n || 0) + 1); clearTimeout(m.t); if (q.length < 2) return; m.busy = true; m.err = null; m.path = []; p.requestUpdate();
  const ask = (x = {}) => p.hass.callWS({ type: 'media_player/search_media', entity_id: m.id, search_query: q, ...x });
  try {
    // Sonos looks for one kind at a time, everything else answers with every kind at once
    let R; if (plat(p, m.id) === 'sonos') { const a = await Promise.allSettled(['track', 'artist', 'album', 'playlist'].map((t) => ask({ media_content_type: t, media_content_id: '' }))); if (a.every((x) => x.status === 'rejected')) throw a[0].reason; R = a.flatMap((x) => x.value?.result || []); } else R = (await ask()).result || [];
    if (p.mu !== m || m.n !== n) return; m.res = R; m.for = q; m.more = {};
  } catch (e) { if (p.mu !== m || m.n !== n) return; m.res = null; m.err = { t: 'The search didn’t work', s: say(e), again: () => find(p) }; }
  m.busy = false; p.requestUpdate();
}
function type(p, v) { const m = p.mu; m.q = v; clearTimeout(m.t); if (v.trim().length < 2) { m.n = (m.n || 0) + 1; m.res = null; m.for = null; m.err = null; if (m.path.length || !m.list) { m.path = []; browse(p); } else m.busy = false; } else m.t = setTimeout(() => p.mu === m && find(p), 450); p.requestUpdate(); }
const into = (p, x) => { const m = p.mu; m.path = [...m.path, x]; m.list = null; browse(p, x); p.renderRoot.querySelector('.sbody')?.scrollTo(0, 0); };
function back(p) { const m = p.mu; m.path = m.path.slice(0, -1); m.err = null; m.list = null; if (m.path.length) browse(p, m.path.at(-1)); else if (m.res) { m.n++; m.busy = false; p.requestUpdate(); } else browse(p); }
function use(p, id) { const m = p.mu; if (m.id === id) return; p.mu = { id, q: m.q, path: [] }; last.set(id); if (feat(p, id) & F.search && m.q.trim().length > 1) find(p); else { p.mu.q = feat(p, id) & F.search ? m.q : ''; browse(p); } }

const KIND = [['track', 'Songs', 'music-note'], ['artist', 'Artists', 'microphone-stage'], ['album', 'Albums', 'vinyl-record'], ['playlist', 'Playlists', 'playlist'], ['radio', 'Radio', 'radio'], ['podcast', 'Podcasts', 'microphone'], ['other', 'More', 'music-notes']];
const kind = (x) => { const t = `${x.media_content_id || ''}`, c = x.media_class; if (x.media_content_type === 'radio' || /:\/\/radio\/|radio_browser/.test(t) || c === 'channel') return 'radio'; if (c === 'episode') return 'podcast'; if (['track', 'artist', 'album', 'playlist', 'podcast'].includes(c)) return c; if (c === 'music') return 'track'; if (['contributing_artist', 'composer'].includes(c)) return 'artist'; return 'other'; };
const icon = (x) => { const k = kind(x), c = k === 'other' && x.children_media_class ? kind({ media_class: x.children_media_class, media_content_id: x.media_content_id }) : k; return KIND.find((z) => z[0] === (/radio/i.test(x.title) && k === 'other' ? 'radio' : c))[2]; };
// Music Assistant sends "Artist - Title" as one line
const parts = (p, x) => { const i = x.title.indexOf(' - '); return plat(p, p.mu.id) === 'music_assistant' && i > 0 && ['track', 'album'].includes(kind(x)) ? [x.title.slice(i + 3), x.title.slice(0, i)] : [x.title, '']; };

async function play(p, x, how) {
  const m = p.mu, id = m.id, q = feat(p, id) & F.queue; p.buzz(); m.wait = x.media_content_id; p.requestUpdate(); if (how === 'shuffle') await p.call('media_player', 'shuffle_set', { shuffle: true }, id);
  const ok = await p.call('media_player', 'play_media', { media_content_id: x.media_content_id, media_content_type: x.media_content_type, ...(q ? { enqueue: how === 'add' ? 'add' : kind(x) === 'track' ? 'play' : 'replace' } : {}) }, id); m.wait = null; last.set(id);
  if (ok && how === 'add') p.toast(`Added ${parts(p, x)[0]} to the queue`, 'check-circle'); if (ok && how !== 'add') { m.start = parts(p, x)[0]; setTimeout(() => { m.start = null; p.requestUpdate(); }, 9000); } p.requestUpdate();
}
const Art = (p, x) => { const u = x.thumbnail, s = u && (u.startsWith('/') && p.hass.hassUrl ? p.hass.hassUrl(u) : u); p.noArt ??= new Set(); return s && !p.noArt.has(s) ? html`<img class="th6" src=${s} alt="" loading="lazy" referrerpolicy="no-referrer" @error=${() => { p.noArt.add(s); p.requestUpdate(); }}>` : html`<span class="th6">${ic(icon(x))}</span>`; };
function row(p, x) {
  const f = feat(p, p.mu.id), [t, s] = parts(p, x), k = kind(x), open = x.can_expand, w = p.mu.wait === x.media_content_id;
  return html`<div class="row mr6"><button class="mb6" ?disabled=${!open && !x.can_play} aria-label=${open ? `Open ${t}` : `Play ${t}${s ? ` by ${s}` : ''}`} @click=${() => (open ? into(p, x) : play(p, x))}>${w ? html`<span class="th6 wt6"><i></i></span>` : Art(p, x)}<span class="wn2">${t}${s ? html`<small>${s}</small>` : nothing}</span>${open && !x.can_play ? ic('b:caret-right', 'cr') : nothing}</button>
    ${x.can_play && open ? html`<button class="ib" aria-label="Play ${t}" ?disabled=${w} @click=${() => play(p, x)}>${ic('play')}</button>` : x.can_play && f & F.queue && k !== 'radio' ? html`<button class="ib" aria-label="Add ${t} to the queue" ?disabled=${w} @click=${() => play(p, x, 'add')}>${ic('b:plus')}</button>` : nothing}</div>`;
}
const wait = html`<div class="wt6" role="status"><i></i>Looking for music</div>`;
function results(p) {
  const m = p.mu, G = KIND.map(([k, l]) => [k, l, m.res.filter((x) => kind(x) === k)]).filter((g) => g[2].length);
  if (!G.length) return html`<p class="hint" role="status">Nothing found for “${m.for}”. ${plat(p, m.id) === 'sonos' ? 'On this speaker, search only covers the music library saved in Sonos. Add Music Assistant to search streaming services.' : 'Check the spelling, or try just the artist.'}</p>`;
  return G.map(([k, l, L]) => html`<section><h3>${l}</h3><div class="list in">${(m.more[k] ? L.slice(0, 200) : L.slice(0, 6)).map((x) => row(p, x))}</div>${L.length > 6 && !m.more[k] ? html`<button class="link" @click=${() => { m.more[k] = true; p.requestUpdate(); }}>Show all ${L.length}</button>` : nothing}</section>`);
}
const leave = (p, url) => { p.sheet(null); if (p.hass.demo) return; history.pushState(null, '', url); window.dispatchEvent(new CustomEvent('location-changed', { detail: { replace: false } })); };
const setup = (p) => html`<div class="su6"><b>Turn on music search</b>${p.admin ? html`<p>Home Assistant searches music through Music Assistant, which is free. It connects your music services to your speakers.</p><ol><li>Add <b>Music Assistant</b> in Home Assistant.</li><li>In Music Assistant, sign in to your music service and turn on your kind of speaker.</li><li>Come back here. The speakers appear with search.</li></ol><button class="btn pri" @click=${() => leave(p, '/config/integrations/dashboard/add?domain=music_assistant')}>Add Music Assistant</button>` : html`<p>The person who looks after this home can add it in Home Assistant.</p>`}</div>`;

export function music(p) {
  const m = p.mu || (p.mu = { id: best(p), q: '', path: [] }), L = speakers(p); if (!L.length || !m.id) return frame(p, 'Play music', '', 'music-notes', setup(p), null, 'srch k-music');
  const f = feat(p, m.id), st = p.st(m.id), a = st?.attributes || {}, S = f & F.search, top = m.path.at(-1), on = ['playing', 'paused'].includes(st?.state), any = searchable(p);
  const body = html`${L.length > 1 ? html`<div class="chips sp6" role="group" aria-label="Play on"><h3>Play on</h3><div>${L.map((i) => html`<button aria-pressed=${i === m.id} @click=${() => use(p, i)}>${p.name(i)}</button>`)}</div></div>` : nothing}
    ${S ? html`<form class="find" role="search" @submit=${(e) => { e.preventDefault(); find(p); e.target.querySelector('input').blur(); }}>${ic('b:magnifying-glass')}<input autofocus type="text" enterkeyhint="search" autocomplete="off" aria-label="Search for music" placeholder="Song, artist, album or playlist" .value=${m.q} @input=${(e) => type(p, e.target.value)}>${m.q ? html`<button type="button" class="orb" aria-label="Clear" @click=${(e) => { const i = e.currentTarget.parentElement.querySelector('input'); type(p, ''); i.focus(); }}>${ic('b:x')}</button>` : nothing}</form>` : nothing}
    ${top ? html`<div class="tp6"><button class="ib" aria-label="Back" @click=${() => back(p)}>${ic('b:caret-left')}</button><h3>${parts(p, top)[0]}</h3>${top.can_play ? html`${f & F.shuffle && f & F.queue ? html`<button class="ib" aria-label="Shuffle ${parts(p, top)[0]}" @click=${() => play(p, top, 'shuffle')}>${ic('shuffle')}</button>` : nothing}<button class="btn" @click=${() => play(p, top)}>${ic('play')}Play</button>` : nothing}</div>` : nothing}
    ${m.err ? html`<div class="gone" role="alert">${ic('warning-circle')}<b>${m.err.t}</b><p>${m.err.s}</p><button class="btn" @click=${m.err.again}>Try again</button></div>` : m.busy && (!m.res || top) ? wait : top ? (m.list?.length ? html`<div class="list in">${m.list.slice(0, 300).map((x) => row(p, x))}</div>${m.list.length > 300 ? html`<p class="hint">Showing the first 300. Search to find the rest.</p>` : nothing}` : html`<p class="hint">Nothing in here.</p>`) : m.res && m.q.trim().length > 1 ? html`<div class="rs6 ${m.busy ? 'old' : ''}" aria-busy=${!!m.busy}>${results(p)}</div>` : m.list?.length ? html`<section><h3>${S ? 'Or browse' : 'Browse'}</h3><div class="list in">${m.list.slice(0, 300).map((x) => row(p, x))}</div></section>` : S ? nothing : html`<p class="hint">This speaker has nothing to browse.</p>`}
    ${!S && !top && !m.busy ? (any ? html`<p class="hint">${p.name(m.id)} can’t search. Pick another speaker above to search.</p>` : setup(p)) : nothing}`;
  const foot = on ? html`<button class="nw6" @click=${() => p.open(m.id)}><b aria-live="polite">${a.media_title || 'Playing'}</b><span>${[a.media_artist, p.name(m.id)].filter(Boolean).join(', ')}</span></button><button class="ib pl6" aria-label=${st.state === 'playing' ? 'Pause' : 'Play'} @click=${() => p.call('media_player', 'media_play_pause', {}, m.id)}>${ic(st.state === 'playing' ? 'pause' : 'play')}</button>` : m.start ? html`<div class="nw6" role="status"><b>Starting ${m.start}</b><span>${p.name(m.id)}</span></div>` : null;
  return frame(p, 'Play music', L.length === 1 ? `On ${p.name(m.id)}` : '', 'music-notes', body, foot, 'srch k-music');
}
