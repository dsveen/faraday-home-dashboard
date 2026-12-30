// The color of the dashboard. Everything is drawn in Faraday evergreen; another color re-tints the same parts at the same brightness, so text stays as readable.
import { styles } from './style.js';

// tint: the glass, the pages and the evening sky. accent: links and highlights. soft: a lighter accent. deep: below 1 makes it darker.
export const THEMES = [
  { id: 'green', name: 'Green', tint: '#263b32', accent: '#dcc398', soft: '#ead9b8', deep: 1 },
  { id: 'blue', name: 'Blue', tint: '#22344f', accent: '#dcc398', soft: '#ead9b8', deep: 1 },
  { id: 'black', name: 'Black', tint: '#2b2b2b', accent: '#dcc398', soft: '#ead9b8', deep: .5 },
  { id: 'gold', name: 'Gold', tint: '#4a3818', accent: '#f2cd7c', soft: '#f8e2b0', deep: 1 },
  { id: 'red', name: 'Burgundy', tint: '#4a2229', accent: '#efc1ae', soft: '#f7dacd', deep: 1 },
  { id: 'purple', name: 'Purple', tint: '#382b50', accent: '#d6c3f0', soft: '#e6daf7', deep: 1 },
  { id: 'teal', name: 'Teal', tint: '#143e45', accent: '#aadbd8', soft: '#cbeae8', deep: 1 },
  { id: 'gray', name: 'Gray', tint: '#333639', accent: '#d5d9dd', soft: '#e6e9eb', deep: 1 },
];
const HEX = /^#[0-9a-f]{6}$/i;
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const luma = (c) => c[0] * .3 + c[1] * .59 + c[2] * .11;
const hsl = (h, s, l) => '#' + [0, 8, 4].map((n) => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); }).join('');

// Any color a customer picks: keep its hue, and choose shades that white text can sit on.
export function fromColor(hex) {
  const [r, g, b] = rgb(hex).map((v) => v / 255), x = Math.max(r, g, b), n = Math.min(r, g, b), d = x - n, l = (x + n) / 2;
  const s = d < .03 ? 0 : d / (1 - Math.abs(2 * l - 1)), h = !d ? 0 : 60 * (x === r ? ((g - b) / d + 6) % 6 : x === g ? (b - r) / d + 2 : (r - g) / d + 4);
  return { id: 'own', name: 'Your color', pick: hex, tint: hsl(h, Math.min(s, .55), .2), accent: hsl(h, Math.min(s, .7), .82), soft: hsl(h, Math.min(s, .7), .89), deep: l < .13 ? .5 : 1 };
}
export function resolve(c) { return THEMES.find((t) => t.id === c?.id) || (c?.id === 'own' && HEX.test(c.pick) ? fromColor(c.pick) : THEMES[0]); }

// How much red, green and blue a tint gives to a gray of the same brightness. Greens look brighter than they measure, so nothing goes past evergreen.
export function ratio(hex, max = 1.7) { const c = rgb(hex), l = luma(c), q = c.map((v) => (l ? v / l : 1)), m = Math.max(...q), k = m > max ? (max - 1) / (m - 1) : 1, o = q.map((v) => 1 + (v - 1) * k); const y = Math.min(1, (1.13 / (.2126 * o[0] ** 2.2 + .7152 * o[1] ** 2.2 + .0722 * o[2] ** 2.2)) ** (1 / 2.2)); return o.map((v) => v * y); }

// Is this one of the dark evergreens? Status greens are far stronger, and stay as they are.
const ever = (r, g, b) => luma([r, g, b]) < 110 && g - r >= 4 && g >= b && (g - r) / g < .6;
export function recolor(text, t) {
  const q = ratio(t.tint), A = rgb(t.accent), to = (c) => { const l = luma(c) * (t.deep + (1 - t.deep) * Math.min(1, luma(c) / 160)); return q.map((v) => Math.min(255, Math.round(l * v))); };
  return text.replace(/#dcc398\b/gi, t.accent).replace(/#ead9b8\b/gi, t.soft).replace(/220,195,152/g, A.join(','))
    .replace(/#([0-9a-f]{6})\b/gi, (m) => { const c = rgb(m); return m.toLowerCase() !== '#1d2120' && ever(...c) ? '#' + to(c).map((v) => v.toString(16).padStart(2, '0')).join('') : m; })
    .replace(/(rgba?\()(\d+),(\d+),(\d+)/g, (m, f, ...c) => { c = c.slice(0, 3).map(Number); return ever(...c) ? f + to(c).join(',') : m; });
}
const made = new Map();
export function sheetFor(t) {
  if (t.id === 'green') return styles; const k = t.tint + t.accent + t.deep;
  if (!made.has(k)) { if (made.size > 12) made.clear(); const s = new CSSStyleSheet(); s.replaceSync(recolor(styles.cssText, t)); made.set(k, s); } return made.get(k);
}
export const sky = (t) => ({ tint: ratio(t.tint), glow: t.id === 'green' ? [1.18, .985, .60] : ratio(t.accent, 1.25), deep: t.deep });
