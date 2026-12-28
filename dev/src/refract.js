// Liquid Glass edges: bends what is behind an element, the way a thick lens does.
// Chromium can run an SVG displacement map as a backdrop filter; elsewhere the glass stays blur + highlights.
export const canRefract = (() => { const u = navigator.userAgent; return /Chrom(e|ium)\//.test(u) && !/Firefox|FxiOS|CriOS/.test(u) && CSS.supports('backdrop-filter', 'url(#a)'); })();
let n = 0; const cache = new Map();
function map(w, h, r, bezel) {
  const key = [w, h, r, bezel].join(); if (cache.has(key)) return cache.get(key);
  const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'), im = x.createImageData(w, h), d = im.data; r = Math.min(r, w / 2, h / 2);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) {
    const px = i + .5 - w / 2, py = j + .5 - h / 2, qx = Math.abs(px) - (w / 2 - r), qy = Math.abs(py) - (h / 2 - r);
    let nx = 0, ny = 0, dist; if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy) || 1; nx = qx / l; ny = qy / l; dist = r - l; } else if (qx > qy) { nx = 1; dist = r - qx; } else { ny = 1; dist = r - qy; }
    nx *= Math.sign(px); ny *= Math.sign(py); const t = Math.max(0, Math.min(1, dist / bezel)); const m = (1 - t) ** 2.4; const k = (j * w + i) * 4;
    d[k] = 128 - nx * m * 127; d[k + 1] = 128 - ny * m * 127; d[k + 2] = 128; d[k + 3] = 255;
  }
  x.putImageData(im, 0, 0); const u = c.toDataURL(); if (cache.size > 24) cache.delete(cache.keys().next().value); cache.set(key, u); return u;
}
export class Refractor {
  constructor(root) { this.root = root; this.items = new Map(); this.ro = new ResizeObserver((es) => es.forEach((e) => this.paint(e.target))); }
  sync(on) {
    const els = on && canRefract ? new Set(this.root.querySelectorAll('[data-lens]')) : new Set();
    for (const [el, it] of this.items) if (!els.has(el)) { this.ro.unobserve(el); it.svg.remove(); el.style.removeProperty('--lens'); this.items.delete(el); }
    for (const el of els) if (!this.items.has(el)) { const id = `fdl${++n}`; const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('style', 'position:absolute;width:0;height:0'); s.setAttribute('aria-hidden', 'true'); this.root.append(s); this.items.set(el, { svg: s, id }); this.ro.observe(el); }
  }
  paint(el) {
    const it = this.items.get(el); if (!it) return; const w = Math.round(el.offsetWidth), h = Math.round(el.offsetHeight); if (!w || !h || it.k === w + 'x' + h) return;
    if (w * h > 700000) { it.k = ''; el.style.removeProperty('--lens'); return; } // too big to bend: plain blur, never a lens sized for before
    it.k = w + 'x' + h;
    const r = parseFloat(getComputedStyle(el).borderTopLeftRadius) || 20, b = Math.min(+el.dataset.lens || 22, h / 2), sc = Math.min(1, 420 / Math.max(w, h)), u = map(Math.max(8, Math.round(w * sc)), Math.max(8, Math.round(h * sc)), r * sc, b * sc), s = +el.dataset.bend || 46;
    it.svg.innerHTML = `<filter id="${it.id}" x="0" y="0" width="${w}" height="${h}" filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" color-interpolation-filters="sRGB"><feImage href="${u}" x="0" y="0" width="${w}" height="${h}" preserveAspectRatio="none" result="m"/><feGaussianBlur in="SourceGraphic" stdDeviation="${el.dataset.soft || 3}" result="b"/><feDisplacementMap in="b" in2="m" scale="${s}" xChannelSelector="R" yChannelSelector="G"/></filter>`;
    el.style.setProperty('--lens', `url(#${it.id})`);
  }
  destroy() { this.sync(false); this.ro.disconnect(); }
}
