// Photo frame: a slideshow on the home screen, full screen, and when nobody is using a screen.
// The pictures come from Home Assistant's own media sources, so an album is connected once and every screen can show it.
import { html, nothing } from 'lit';
import { repeat } from 'lit/directives/repeat.js';
import { ic } from './widgets.js';
import { frame } from './sheets.js';
import { leave } from './calendar.js';

const MAX = 3000, FOLDERS = 40, FRESH = 30 * 60e3, HUB = 'photo-frame';
const NOT = new Set(['tts', 'camera', 'image', 'radio_browser', 'ai_task', 'reolink', 'unifiprotect', 'nest', 'netatmo', 'motioneye', 'shelly', 'system_bridge', 'xbox', 'image_upload', 'indi_allsky']);
const domain = (id) => /^media-source:\/\/([^/?]+)/.exec(id || '')?.[1] || '';
const isPic = (c) => c.media_class === 'image' || (c.media_content_type || '').startsWith('image/');
const heic = (c) => /hei[cf]/i.test(c.media_content_type || '') || /\.hei[cf]$/i.test(c.title || '');
const plural = (n, a) => `${n.toLocaleString()} ${n === 1 ? a : a + 's'}`;
const browse = (p, id) => p.hass.callWS({ type: 'media_source/browse_media', ...(id ? { media_content_id: id } : {}) });
export const setup = (p) => { const f = p.cfg.frame || {}; return { src: f.src || [], every: f.every || 30, shuffle: f.shuffle !== false }; };
export const ready = (p) => setup(p).src.length > 0;

// ---- Finding and loading the pictures
async function gather(p, src) {
  const out = [], seen = new Set(); let left = FOLDERS, ok = 0;
  const walk = async (id, deep) => { if (left-- <= 0 || out.length >= MAX || seen.has(id)) return; seen.add(id); const r = await browse(p, id), sub = []; ok++; for (const c of r.children || []) { if (isPic(c)) { if (out.length < MAX && !(heic(c) && domain(id) === 'media_source')) out.push({ id: c.media_content_id, th: c.thumbnail }); } else if (c.can_expand) sub.push(c.media_content_id); } if (deep) for (const s of sub) await walk(s, deep - 1).catch(() => {}); };
  for (const s of src) await walk(s.id, 2).catch(() => {}); return { out, ok };
}
async function link(p, c) {
  // iCloud keeps a screen-sized JPEG of every picture. Originals are often HEIC, which most screens can't show.
  if (c.th?.startsWith('/api/icloud/') && !c.big) { const r = await p.hass.callWS({ type: 'auth/sign_path', path: c.th.replace('/serve/thumb/', '/serve/medium/'), expires: 3600 }); return p.url(r.path); }
  const r = await p.hass.callWS({ type: 'media_source/resolve_media', media_content_id: c.id }); return p.url(r.url);
}
const open = (url) => new Promise((ok, no) => { const i = new Image(), t = setTimeout(() => { i.src = ''; no(Error('slow')); }, 25e3); i.onload = () => { clearTimeout(t); (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => (i.naturalWidth ? ok(i.naturalWidth / i.naturalHeight) : no(Error('empty')))); }; i.onerror = () => { clearTimeout(t); no(Error('bad')); }; i.src = url; });
const mix = (a) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };

async function step(p, F) {
  F.tm = 0; const live = () => p.fr === F && wanted(p); if (!live()) return; const S = setup(p);
  if (document.hidden) { F.tm = setTimeout(() => step(p, F), 4000); return; }
  if (!F.list || Date.now() - F.at > FRESH) { F.busy = true; const { out, ok } = await gather(p, S.src); F.busy = false; F.at = Date.now(); if (out.length || !F.list) { F.list = S.shuffle ? mix(out) : out; F.i = -1; } F.err = !ok ? 'gone' : !F.list.length ? 'empty' : null; if (!live()) return; p.requestUpdate(); }
  let got = false; for (let n = 0; n < Math.min(6, F.list.length) && !got; n++) {
    F.i++; if (F.i >= F.list.length) { F.i = 0; if (S.shuffle && F.list.length > 2) mix(F.list); } const c = F.list[F.i];
    for (let tries = 0; tries < 2 && !got; tries++) try { const url = await link(p, c), r = await open(url); if (p.fr !== F) return; got = true; if (F.cur?.id !== c.id) { F.prev = F.cur; F.cur = { id: c.id, url, r, k: ++F.k }; F.err = null; clearTimeout(F.pt); F.pt = setTimeout(() => { F.prev = null; p.requestUpdate(); }, 2600); p.requestUpdate(); } } catch { if (!c.th || c.big) break; c.big = true; }
  }
  if (!got && F.list.length && !F.cur) { F.err = 'bad'; p.requestUpdate(); }
  clearTimeout(F.tm); F.tm = live() ? setTimeout(() => step(p, F), got ? S.every * 1000 : 60e3) : 0;
}
export const resting = (p) => p.ui.idle && ready(p) && (p.ui.photos || p.dev.saver === 'photos');
const onHome = (p) => !p.path[0] && p.cfg.sections?.photos !== false;
const wanted = (p) => p.isConnected && ready(p) && (resting(p) || (onHome(p) && !p.ui.idle));
// Called after every draw. Nothing loads unless a screen is showing photos.
export function run(p) {
  const S = setup(p), key = JSON.stringify([S.src.map((s) => s.id), S.shuffle]); if (!wanted(p)) { if (p.fr?.tm) { clearTimeout(p.fr.tm); p.fr.tm = 0; } return; }
  if (p.fr?.key !== key) { clearTimeout(p.fr?.tm); p.fr = { key, k: 0, i: -1, list: null, cur: null, prev: null, tm: 0 }; p.fr.go = step(p, p.fr).finally(() => { p.fr.go = null; }); }
  else if (!p.fr.tm && !p.fr.go) { const F = p.fr; F.tm = setTimeout(() => { F.tm = 0; F.go = step(p, F).finally(() => { F.go = null; }); }, F.cur ? S.every * 1000 : 0); }
}
export const again = (p) => { clearTimeout(p.fr?.tm); p.fr = null; p.requestUpdate(); };

// ---- Showing them
const layers = (F, w) => repeat([F.prev, F.cur].filter(Boolean), (x) => x.k, (x) => html`<div class="lay9 ${Math.abs(Math.log(x.r / w)) < .34 ? 'fill' : ''}"><img class="bk9" src=${x.url} alt=""><img class="fg9" src=${x.url} alt="" draggable="false"></div>`);
export function card(p) {
  const F = p.fr; if (!ready(p) || p.cfg.sections?.photos === false) return null; if (!F?.cur) return F?.err ? (p.admin ? html`<button class="pf9 glass none" @click=${() => p.sheet({ type: 'photos' })}>${ic('images')}<span>${F.err === 'empty' ? 'No photos in that album yet.' : 'The photos couldn’t be loaded.'}</span></button>` : null) : html`<div class="pf9 glass none" aria-busy="true">${ic('images')}</div>`;
  return html`<button class="pf9 glass" aria-label="Photos. Show full screen" @click=${() => p.playPhotos()}>${layers(F, 1.6)}</button>`;
}
export const saver = (p, clock) => { const F = p.fr; if (!resting(p) || !F?.cur) return null; return html`<div class="saver pho" @click=${() => p.poke()}>${layers(F, innerWidth / innerHeight)}<div class="ck9">${clock}</div></div>`; };

// ---- Choosing them
async function go(p, at) {
  const N = (p.frN = { path: at, busy: true, owner: p.frN?.owner }); p.requestUpdate(); const top = at.at(-1);
  try { const r = await browse(p, top?.id); if (p.frN !== N) return; const C = r.children || []; N.dirs = C.filter((c) => c.can_expand && (top || !NOT.has(domain(c.media_content_id)))).map((c) => ({ id: c.media_content_id, t: c.title })); N.pics = C.filter(isPic); N.heic = domain(top?.id) === 'media_source' ? N.pics.filter(heic).length : 0; } catch { if (p.frN !== N) return; N.err = true; N.dirs = []; N.pics = []; }
  N.busy = false; p.requestUpdate(); for (const c of N.pics.filter((c) => !(N.heic && heic(c))).slice(0, mine(top?.id) ? 60 : 9)) { try { const u = await (c.thumbnail ? p.hass.callWS({ type: 'auth/sign_path', path: c.thumbnail, expires: 3600 }).then((r) => p.url(r.path)) : link(p, { id: c.media_content_id })); if (p.frN !== N) return; c.u = u; p.requestUpdate(); } catch { /* the name is enough */ } }
}
const mine = (id) => new RegExp(`^media-source://media_source/[^/]+/${HUB}$`).test(id || '');
async function hub(p) { let d = 'local'; try { const r = await browse(p, 'media-source://media_source'), s = (r.children || []).map((c) => /^media-source:\/\/media_source\/([^/]+)/.exec(c.media_content_id)?.[1]).filter(Boolean); if (s.length && !s.includes('local') && !(r.media_content_id || '').includes('/local/')) d = s[0]; } catch { /* no photos on it yet */ } return `media-source://media_source/${d}/${HUB}`; }
const put = (p, f) => p.save({ frame: { ...setup(p), ...f } });
async function add(p, files) {
  const L = [...files]; if (!L.length) return; const id = await hub(p), U = (p.frU = { n: 0, of: L.length, bad: 0 }); p.requestUpdate();
  for (const f of L) { try { const im = await createImageBitmap(f, { imageOrientation: 'from-image' }), m = Math.min(1, 2048 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = Math.round(im.width * m); c.height = Math.round(im.height * m); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.close?.(); const b = await new Promise((r) => c.toBlob(r, 'image/jpeg', .86)); if (!b) throw 0;
      const name = `${f.name.replace(/\.[^.]*$/, '').replace(/[^\w-]+/g, '-').replace(/^[-.]+/, '').slice(0, 50) || 'photo'}-${(f.size + (f.lastModified || 0)).toString(36)}.jpg`; if (p.hass.demo) p.hass.demoPhoto(name, c.toDataURL('image/jpeg', .8)); else { const d = new FormData(); d.append('media_content_id', id); d.append('file', b, name); const r = await p.hass.fetchWithAuth('/api/media_source/local_source/upload', { method: 'POST', body: d }); if (!r.ok) throw 0; } } catch { U.bad++; } U.n++; p.requestUpdate(); }
  p.frU = null; const ok = U.of - U.bad; if (U.bad) p.toast(ok ? `${plural(ok, 'photo')} added. ${U.bad} couldn’t be used.` : 'Those photos couldn’t be added. Try JPEG or PNG.', 'warning-circle', true); else p.toast(`${plural(ok, 'photo')} added`);
  if (ok) { const S = setup(p); if (!S.src.some((s) => s.id === id)) await put(p, { src: [...S.src, { id, t: 'Photos on this hub' }] }); again(p); } go(p, p.frN?.path || []);
}
async function drop(p, c) { if (p.frD !== c) { p.frD = c; p.requestUpdate(); return; } p.frD = null; try { await p.hass.callWS({ type: 'media_source/local_source/remove', media_content_id: c.media_content_id }); again(p); } catch { p.toast('That photo couldn’t be deleted.', 'warning-circle', true); } go(p, p.frN.path); }
const NAMES = { media_source: 'Photos on this hub', icloud: 'Apple iCloud', google_photos: 'Google Photos' };
const pickBtn = (p, cls = '') => html`<label class="btn ${cls} up9">${ic('b:plus')}${p.frU ? `Adding ${Math.min(p.frU.n + 1, p.frU.of)} of ${p.frU.of}` : 'Add photos'}<input type="file" accept="image/*" multiple ?disabled=${!!p.frU} @change=${(e) => { const f = [...e.target.files]; e.target.value = ''; add(p, f); }}></label>`;
export function photosSheet(p) {
  if (!p.frN || p.frN.owner !== p.ui.sheet) { const s = p.ui.sheet; Promise.resolve().then(() => { if (p.ui.sheet === s && p.frN?.owner !== s) { go(p, []); p.frN.owner = s; } }); if (!p.frN) return frame(p, 'Photo frame', '', 'images', html`<p class="fine">Loading…</p>`); }
  const N = p.frN, S = setup(p), top = N.path.at(-1), to = (at) => go(p, at), used = top && S.src.some((s) => s.id === top.id), have = new Set((N.dirs || []).map((d) => domain(d.id)));
  const rows = (N.dirs || []).map((d) => html`<button class="row" @click=${() => to([...N.path, top ? d : { ...d, t: NAMES[domain(d.id)] || d.t }])}>${ic('folder-simple')}<span class="wn2">${top ? (mine(d.id) ? 'Added from Faraday' : d.t) : NAMES[domain(d.id)] || d.t}${S.src.some((s) => s.id === d.id) ? html`<small>In the slideshow</small>` : nothing}</span>${ic('b:caret-right', 'cr')}</button>`);
  if (top) return frame(p, mine(top.id) ? 'Added from Faraday' : top.t, N.busy ? 'Looking for photos…' : N.pics?.length ? plural(N.pics.length, 'photo') : '', 'images', html`<button class="link bk9b" @click=${() => to(N.path.slice(0, -1))}>${ic('b:caret-left')}Back</button>
    ${N.err ? html`<p class="warn4" role="alert">${ic('warning-circle')}<span>This couldn’t be opened. Check that it’s still connected in Home Assistant.</span></p>` : nothing}
    ${N.pics?.length ? html`<div class="th9">${N.pics.filter((c) => c.u).map((c) => html`<div><img src=${c.u} alt=${c.title}>${mine(top.id) && p.admin ? html`<button class=${p.frD === c ? 'sure' : ''} aria-label=${p.frD === c ? `Delete ${c.title}? Tap again to delete` : `Delete ${c.title}`} @click=${() => drop(p, c)}>${p.frD === c ? 'Delete?' : ic('b:x')}</button>` : nothing}</div>`)}</div>` : nothing}
    ${N.heic ? html`<p class="hint">${plural(N.heic, 'photo')} in Apple’s HEIC format will be skipped, because most screens can’t show it. Use Add photos to convert them.</p>` : nothing}
    ${rows.length ? html`<div class="list in">${rows}</div>` : nothing}${!N.busy && !N.err && !rows.length && !N.pics.length ? html`<p class="fine">Nothing in here yet.</p>` : nothing}`,
    html`${mine(top.id) ? pickBtn(p) : html`<span></span>`}${used || N.pics?.length || rows.length ? html`<button class="btn ${used ? '' : 'pri'}" ?disabled=${N.busy} @click=${async () => { await put(p, { src: used ? S.src.filter((s) => s.id !== top.id) : [...S.src, { id: top.id, t: mine(top.id) ? 'Photos on this hub' : top.t }] }); again(p); if (!used) to([]); }}>${used ? 'Stop showing these' : N.pics?.length ? 'Show this album' : 'Show everything in here'}</button>` : nothing}`);
  return frame(p, 'Photo frame', 'Everyone who can see a screen sees these.', 'images', html`
    ${S.src.length ? html`<b class="ct7">In the slideshow</b><div class="list in">${S.src.map((s) => html`<div class="row set">${ic('images')}<span class="wn2">${s.t}</span><button class="btn" aria-label="Remove ${s.t} from the slideshow" @click=${async () => { await put(p, { src: S.src.filter((x) => x.id !== s.id) }); again(p); }}>Remove</button></div>`)}
      <div class="row set col"><span class="wn2">Change the photo every</span><div class="seg" role="group" aria-label="Change the photo every">${[[10, '10 sec'], [30, '30 sec'], [60, '1 min'], [300, '5 min']].map(([v, l]) => html`<button aria-pressed=${S.every === v} @click=${() => put(p, { every: v }).then(() => again(p))}><span>${l}</span></button>`)}</div></div>
      <div class="row set"><span class="wn2">Shuffle</span><button class="sw" role="switch" aria-checked=${S.shuffle} aria-label="Shuffle" @click=${() => put(p, { shuffle: !S.shuffle }).then(() => again(p))}><i></i></button></div></div>` : nothing}
    <b class="ct7">${S.src.length ? 'Add more' : 'Choose photos'}</b><p class="fine">Pick photos from this phone or computer. They’re copied to this home’s hub.</p>${pickBtn(p, S.src.length ? '' : 'pri')}
    ${N.busy ? html`<p class="fine">Looking for albums…</p>` : rows.length ? html`<p class="fine">Or open an album that’s already connected.</p><div class="list in">${rows}</div>` : nothing}
    ${have.has('icloud') && have.has('immich') ? nothing : html`<b class="ct7">Connect an album</b><div class="list in">${[['icloud', 'Apple iCloud', 'Your albums and shared albums. Home Assistant asks for the Apple sign-in.'], ['immich', 'Immich', 'For photos kept on your own server.']].filter(([d]) => !have.has(d)).map(([d, l, s]) => html`<button class="row" @click=${() => leave(p, d)}><span class="wn2">${l}<small>${s}</small></span>${ic('b:caret-right', 'cr')}</button>`)}</div>`}
    <p class="hint">Google Photos and Amazon Photos don’t let Home Assistant open your albums. Save the photos to your phone or computer, then use Add photos.</p>`,
    S.src.length ? html`<span></span><button class="btn pri" @click=${() => { p.sheet(null); p.playPhotos(); }}>Show full screen</button>` : undefined);
}
