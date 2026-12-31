// The last picture each camera sent, kept on this screen so a slow or offline camera isn't a blank box.
// IndexedDB works on plain http too, which is how many homes open the dashboard.
const MEM = new Map(), WAIT = 6e4, WEEK = 7 * 864e5; let db;
const base = () => (db ??= new Promise((ok, no) => { const r = indexedDB.open('faraday-cameras', 1); r.onupgradeneeded = () => r.result.createObjectStore('last'); r.onsuccess = () => ok(r.result); r.onerror = r.onblocked = () => no(r.error); }).then((d) => { d.onversionchange = () => { d.close(); db = null; }; sweep(d); return d; }));
const run = (d, mode, f) => new Promise((ok, no) => { const t = d.transaction('last', mode), r = f(t.objectStore('last')); t.oncomplete = () => ok(r?.result); t.onerror = t.onabort = () => no(t.error); });
function sweep(d) { run(d, 'readwrite', (s) => { s.openCursor().onsuccess = (e) => { const c = e.target.result; if (!c) return; if (Date.now() - c.value.at > WEEK) c.delete(); c.continue(); }; }).catch(() => {}); }

export const last = (id) => MEM.get(id);
export async function recall(id) {
  if (MEM.has(id)) return MEM.get(id);
  try { const v = await run(await base(), 'readonly', (s) => s.get(id)); if (v?.blob && Date.now() - v.at < WEEK && !MEM.has(id)) MEM.set(id, { url: URL.createObjectURL(v.blob), at: v.at, saved: v.at }); } catch { /* private mode: this visit only */ }
  return MEM.get(id);
}
// from: a loaded image, or the picture itself. Saved small, at most once a minute.
export async function keep(id, from) {
  const now = Date.now(), old = MEM.get(id); if (old && now - (old.saved || 0) < WAIT) return;
  const mark = { url: old?.url, at: old?.at, saved: now }; if (old) MEM.set(id, mark);
  try {
    const im = from instanceof Blob ? await createImageBitmap(from) : from, w = im.naturalWidth || im.width, h = im.naturalHeight || im.height; if (!w || !h) return; const k = Math.min(1, 960 / w), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); im.close?.();
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', .72)); if (!blob) return; MEM.set(id, { url: URL.createObjectURL(blob), at: now, saved: now }); if (old?.url) setTimeout(() => URL.revokeObjectURL(old.url), 4000);
    await run(await base(), 'readwrite', (s) => s.put({ blob, at: now }, id));
  } catch { /* keep the one we have */ }
}
export const age = (at) => { const m = (Date.now() - at) / 6e4; return m < 1 ? 'moments ago' : m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} hr ago` : Math.round(m / 1440) === 1 ? 'yesterday' : `${Math.round(m / 1440)} days ago`; };
