// Floor plans: what kind of room a name means, and a first layout made from the home's rooms.
const KINDS = [[/yard|outdoor|outside|garden|lawn|patio|deck|porch|pool|driveway|exterior|balcony|terrace/i, 'yard'], [/garage|carport|shop\b/i, 'garage'], [/kitchen|pantry/i, 'kitchen'], [/dining|breakfast/i, 'dining'], [/theat|media|cinema/i, 'theater'], [/nursery|baby|kid/i, 'nursery'], [/bath|powder|shower|ensuite/i, 'bath'], [/laundry|utility|mud/i, 'laundry'], [/entry|foyer|hall|stair|landing/i, 'entry'], [/gym|workout|fitness/i, 'gym'], [/office|study|library|desk/i, 'office'], [/bed|primary|master|suite|guest/i, 'bed'], [/living|family|great|lounge|den\b|basement|loft|rec\b/i, 'living']];
export const kind = (n) => KINDS.find(([r]) => r.test(n || ''))?.[1] || 'room';
const AREA = { living: 300, kitchen: 200, dining: 170, garage: 440, bed: 200, nursery: 130, office: 140, bath: 80, laundry: 70, entry: 90, theater: 260, gym: 190, room: 150, yard: 0 };
const ORDER = ['garage', 'laundry', 'kitchen', 'dining', 'living', 'entry', 'theater', 'gym', 'office', 'bath', 'bed', 'nursery', 'room'];

export function autoPlan(home, floors = {}) {
  const by = new Map(), yards = []; for (const a of home.areas) { if (kind(a.name) === 'yard') { yards.push(a); continue; } const k = floors[a.floor] ? a.floor : ''; by.set(k, [...(by.get(k) || []), a]); }
  if (by.size > 1 && by.has('')) { const first = [...by.keys()].filter(Boolean).sort((a, b) => (floors[a].level ?? 0) - (floors[b].level ?? 0))[0]; by.set(first, [...by.get(first), ...by.get('')]); by.delete(''); }
  const L = [...by].sort((a, b) => (floors[a[0]]?.level ?? 0) - (floors[b[0]]?.level ?? 0)), sum = (l) => l.reduce((t, a) => t + AREA[kind(a.name)], 0), W = Math.max(18, Math.round(Math.sqrt(Math.max(1, ...L.map(([, l]) => sum(l)))) * 1.22)), out = [];
  for (const [k, l] of L) {
    const s = [...l].sort((a, b) => ORDER.indexOf(kind(a.name)) - ORDER.indexOf(kind(b.name))), n = Math.max(1, Math.round(sum(l) / W / 14)), goal = sum(l) / n, rows = [[]]; let t = 0; for (const a of s) { if (t >= goal * .82 && rows.length < n) { rows.push([]); t = 0; } rows.at(-1).push(a); t += AREA[kind(a.name)]; }
    const w = Math.max(16, Math.min(W, Math.round(Math.max(sum(l) / 26, W * .7)))), rooms = []; let y = 0; for (const r of rows) { const tot = sum(r), d = Math.max(9, Math.round(tot / w)); let x = 0; r.forEach((a, i) => { const v = i === r.length - 1 ? w - x : Math.max(6, Math.round(w * AREA[kind(a.name)] / tot)); rooms.push({ a: a.id, n: a.name, x, y, w: Math.max(4, v), d }); x += v; }); y += d; } out.push({ name: floors[k]?.name || (L.length > 1 ? 'Other rooms' : 'Home'), rooms });
  }
  if (!out.length) out.push({ name: 'Home', rooms: [] });
  if (yards.length) { const f = out[0], b = f.rooms.reduce((m, r) => Math.max(m, r.y + r.d), 0), w = Math.max(20, f.rooms.reduce((m, r) => Math.max(m, r.x + r.w), 0)), e = Math.floor(w / yards.length); yards.forEach((a, i) => f.rooms.push({ a: a.id, n: a.name, x: i * e, y: b, w: i === yards.length - 1 ? w - i * e : e, d: 11 })); }
  return out;
}
export const clash = (rooms, q, skip) => rooms.some((r, i) => i !== skip && r.x < q.x + q.w && q.x < r.x + r.w && r.y < q.y + q.d && q.y < r.y + r.d);
export function freeSpot(rooms, w, d) { if (!rooms.length) return [0, 0]; const x1 = Math.max(...rooms.map((r) => r.x + r.w)), y0 = Math.min(...rooms.map((r) => r.y)); return [x1 + 1, y0]; }
