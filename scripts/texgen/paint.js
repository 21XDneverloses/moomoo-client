'use strict';
// "Painted" drawing kit for the MooMoo Client pack: the game's chunky
// #525252 outline, but filled with real materials: lit gradients, wood
// grain, stone and fur noise, brushed metal, gem facets, specular
// highlights, inner rim shading and soft contact shadows.
// A Doc collects the gradients / filters / clip paths one SVG needs.

const OUT = '#525252';
const f2 = (n) => Math.round(n * 10) / 10;
function sh(c, f) {
  const n = parseInt(c.slice(1), 16), ch = [n >> 16, (n >> 8) & 255, n & 255];
  return '#' + ch.map((v) => Math.max(0, Math.min(255, Math.round(f > 0 ? v + (255 - v) * f : v * (1 + f))))).map((v) => v.toString(16).padStart(2, '0')).join('');
}

// materials: base colour + how it is lit + its surface texture
const MAT = {
  wood: { c: '#a8794c', tex: 'grain' }, dwood: { c: '#7c5534', tex: 'grain' }, lwood: { c: '#c99a63', tex: 'grain' },
  steel: { c: '#a9b2bc', metal: true, tex: 'brushed' }, iron: { c: '#7a828d', metal: true, tex: 'brushed' }, dark: { c: '#4a4f57', metal: true, tex: 'brushed' },
  gold: { c: '#f2c040', metal: true, tex: 'brushed' }, bronze: { c: '#cf8a46', metal: true, tex: 'brushed' }, silver: { c: '#dfe5ec', metal: true, tex: 'brushed' },
  diamond: { c: '#7cc6ff', gem: true }, ruby: { c: '#e23b4a', gem: true }, emerald: { c: '#2fcf72', gem: true }, amethyst: { c: '#9a6ae0', gem: true },
  stone: { c: '#9b9fa7', tex: 'stone' }, dstone: { c: '#6f747d', tex: 'stone' }, sand: { c: '#d2ad74', tex: 'stone' }, snow: { c: '#eef4fb', tex: 'soft' },
  leaf: { c: '#5aa83a', tex: 'leaf' }, dleaf: { c: '#3e8a2c', tex: 'leaf' }, pine: { c: '#2f7a50', tex: 'leaf' },
  leather: { c: '#8a5a3b', tex: 'soft' }, cloth: { c: '#c8344a', tex: 'cloth' }, fur: { c: '#8a5f3d', tex: 'fur' }, wool: { c: '#f4f0e6', tex: 'fur' },
  bone: { c: '#efe6cc', tex: 'soft' }, skin: { c: '#e8c39e', tex: 'soft' }, straw: { c: '#e8c66a', tex: 'grain' },
};
const mat = (m) => (typeof m === 'string' ? (MAT[m] || { c: m, tex: 'soft' }) : m);
const tint = (m, c) => Object.assign({}, mat(m), { c });   // same surface, other colour

class Doc {
  constructor(w, h) { this.w = w; this.h = h; this.defs = new Map(); this.n = 0; this.body = ''; }
  id(p) { return p + (++this.n); }
  def(key, make) { if (!this.defs.has(key)) this.defs.set(key, make()); return key; }
  // gradients (bounding-box units, so one per colour)
  litGrad(c, metal) {
    const k = 'g' + (metal ? 'm' : 'l') + c.slice(1);
    return this.def(k, () => metal
      ? `<linearGradient id="${k}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${sh(c, 0.55)}"/><stop offset=".28" stop-color="${sh(c, 0.12)}"/><stop offset=".5" stop-color="${sh(c, -0.22)}"/><stop offset=".62" stop-color="${sh(c, 0.3)}"/><stop offset="1" stop-color="${sh(c, -0.35)}"/></linearGradient>`
      : `<radialGradient id="${k}" cx=".34" cy=".28" r=".95"><stop offset="0" stop-color="${sh(c, 0.3)}"/><stop offset=".55" stop-color="${c}"/><stop offset="1" stop-color="${sh(c, -0.32)}"/></radialGradient>`);
  }
  texFilter(t) {
    const k = 'tx' + t;
    const P = { grain: ['0.012 0.16', 3, 0.32], stone: ['0.06', 4, 0.2], leaf: ['0.09', 3, 0.2], fur: ['0.5 0.08', 2, 0.3], brushed: ['0.004 0.6', 2, 0.16], cloth: ['0.35', 2, 0.16], soft: ['0.05', 2, 0.1] }[t];
    if (!P) return null;
    return this.def(k, () => `<filter id="${k}" filterUnits="userSpaceOnUse" x="0" y="0" width="${this.w}" height="${this.h}" color-interpolation-filters="sRGB">` +
      `<feTurbulence type="fractalNoise" baseFrequency="${P[0]}" numOctaves="${P[1]}" seed="${t.length * 7}" result="n"/>` +
      `<feColorMatrix in="n" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  ${-P[2] * 2.2} 0 0 0 ${P[2] * 1.2}" result="d"/>` +
      `<feComposite in="d" in2="SourceAlpha" operator="in" result="dd"/><feMerge><feMergeNode in="SourceGraphic"/><feMergeNode in="dd"/></feMerge></filter>`);
  }
  shadowFilter() { return this.def('dsh', () => `<filter id="dsh" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="5" stdDeviation="4" flood-color="#000" flood-opacity=".32"/></filter>`); }
  glowFilter(c) { const k = 'gl' + c.slice(1); return this.def(k, () => `<filter id="${k}" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="6" result="b"/><feFlood flood-color="${c}"/><feComposite in2="b" operator="in" result="g"/><feMerge><feMergeNode in="g"/><feMergeNode in="g"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`); }

  // a solid part: material fill, texture, inner rim shade, gloss, outline
  part(d, m, o = {}) {
    // game style: flat colour, one cel-shade band on the lower right, a thin
    // light edge on the upper left, the game's thick #525252 outline
    const M = mat(m), c = M.c, sw = o.sw === undefined ? 10 : o.sw;
    const cid = this.id('c'), k = o.shade === undefined ? 7 : o.shade;
    let s = `<clipPath id="${cid}"><path d="${d}"/></clipPath><g clip-path="url(#${cid})">` +
      `<path d="${d}" fill="${sh(c, M.metal ? -0.24 : -0.2)}"/>` +
      `<path d="${d}" transform="translate(${-k} ${-k})" fill="${c}"/>` +
      (M.gem ? `<path d="${d}" transform="translate(${-k * 2.2} ${-k * 2.2}) scale(1)" fill="${sh(c, 0.28)}" opacity=".0"/>` : '') +
      (M.metal || M.gem ? `<path d="${d}" transform="translate(${k * 0.6} ${k * 0.6})" fill="none" stroke="${sh(c, 0.55)}" stroke-width="5" opacity=".8"/>` : '') +
      `</g>`;
    if (sw) s += `<path d="${d}" fill="none" stroke="${o.stroke || OUT}" stroke-width="${sw}" stroke-linejoin="${o.sharp ? 'miter' : 'round'}" stroke-miterlimit="14" stroke-linecap="round"/>`;
    return s;
  }
  facets(d, c, cid) { // gem: light / dark triangular facets from the middle of its box
    return `<g clip-path="url(#${cid})" opacity=".55"><path d="${d}" fill="url(#${this.def('fct', () => `<linearGradient id="fct" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#fff" stop-opacity=".6"/><stop offset=".5" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#000" stop-opacity=".25"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>`)})"/></g>`;
  }
  gloss(d, cid) { // a soft white streak across the upper-left
    const g = this.def('gls', () => `<linearGradient id="gls" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".3" stop-color="#fff" stop-opacity=".55"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/></linearGradient>`);
    return `<g clip-path="url(#${cid})"><path d="${d}" fill="url(#${g})"/></g>`;
  }
  line(d, c = OUT, w = 10, op = 1) { return `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"${op < 1 ? ` stroke-opacity="${op}"` : ''}/>`; }
  flat(d, c, op = 1) { return `<path d="${d}" fill="${c}"${op < 1 ? ` opacity="${op}"` : ''}/>`; }
  glow(inner) { return inner; }
  shadow(inner) { return inner; }
  add(...s) { this.body += s.join(''); return this; }
  svg() { return `<svg xmlns="http://www.w3.org/2000/svg" width="${this.w}" height="${this.h}" viewBox="0 0 ${this.w} ${this.h}"><defs>${[...this.defs.values()].join('')}</defs>${this.body}</svg>`; }
}

// geometry
const polyD = (a) => 'M' + a.map((p) => f2(p[0]) + ' ' + f2(p[1])).join('L') + 'Z';
const lineD = (a) => 'M' + a.map((p) => f2(p[0]) + ' ' + f2(p[1])).join('L');
const ngonP = (cx, cy, r, n, rot = 0) => Array.from({ length: n }, (_, i) => { const a = rot + i * 2 * Math.PI / n - Math.PI / 2; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; });
const ngon = (cx, cy, r, n, rot = 0) => polyD(ngonP(cx, cy, r, n, rot));
const hex = (cx, cy, r, rot = 0) => ngon(cx, cy, r, 6, rot);
const star = (cx, cy, ro, ri, n, rot = 0) => polyD(Array.from({ length: 2 * n }, (_, i) => { const a = rot + i * Math.PI / n - Math.PI / 2, r = i % 2 ? ri : ro; return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }));
const circ = (cx, cy, r) => `M${f2(cx - r)} ${f2(cy)}a${f2(r)} ${f2(r)} 0 1 0 ${f2(2 * r)} 0a${f2(r)} ${f2(r)} 0 1 0 ${f2(-2 * r)} 0Z`;
const ell = (cx, cy, rx, ry) => `M${f2(cx - rx)} ${f2(cy)}a${f2(rx)} ${f2(ry)} 0 1 0 ${f2(2 * rx)} 0a${f2(rx)} ${f2(ry)} 0 1 0 ${f2(-2 * rx)} 0Z`;
const rrect = (x, y, w, h, r) => { r = Math.min(r, w / 2, h / 2); return `M${f2(x + r)} ${f2(y)}H${f2(x + w - r)}A${r} ${r} 0 0 1 ${f2(x + w)} ${f2(y + r)}V${f2(y + h - r)}A${r} ${r} 0 0 1 ${f2(x + w - r)} ${f2(y + h)}H${f2(x + r)}A${r} ${r} 0 0 1 ${f2(x)} ${f2(y + h - r)}V${f2(y + r)}A${r} ${r} 0 0 1 ${f2(x + r)} ${f2(y)}Z`; };
const blob = (cx, cy, r, n, wob, seed = 1, rot = 0) => { // smooth irregular closed curve
  let s = seed; const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };
  const p = Array.from({ length: n }, (_, i) => { const a = rot + i * 2 * Math.PI / n, rr = r * (1 - wob + 2 * wob * rnd()); return [cx + rr * Math.cos(a), cy + rr * Math.sin(a)]; });
  return smooth(p);
};
function smooth(p) { // closed Catmull-Rom through the points
  let d = `M${f2(p[0][0])} ${f2(p[0][1])}`;
  for (let i = 0; i < p.length; i++) {
    const p0 = p[(i - 1 + p.length) % p.length], p1 = p[i], p2 = p[(i + 1) % p.length], p3 = p[(i + 2) % p.length];
    d += `C${f2(p1[0] + (p2[0] - p0[0]) / 6)} ${f2(p1[1] + (p2[1] - p0[1]) / 6)} ${f2(p2[0] - (p3[0] - p1[0]) / 6)} ${f2(p2[1] - (p3[1] - p1[1]) / 6)} ${f2(p2[0])} ${f2(p2[1])}`;
  }
  return d + 'Z';
}
// the MooMoo Client badge: the launcher logo's cow head, tiny, on a lime ring
function badge(d, x, y, r) {
  const k = r / 40;
  const horn = (sx) => `<path d="M${x + sx * 18 * k} ${y - 22 * k} C${x + sx * 28 * k} ${y - 30 * k} ${x + sx * 32 * k} ${y - 40 * k} ${x + sx * 30 * k} ${y - 50 * k} C${x + sx * 22 * k} ${y - 40 * k} ${x + sx * 14 * k} ${y - 36 * k} ${x + sx * 6 * k} ${y - 32 * k} Z" fill="#f1e6c8" stroke="${OUT}" stroke-width="${Math.max(3, 6 * k)}" stroke-linejoin="miter"/>`;
  return `<circle cx="${x}" cy="${y}" r="${r}" fill="#7ee559" stroke="${OUT}" stroke-width="${Math.max(4, 8 * k)}"/>` + horn(-1) + horn(1) +
    `<ellipse cx="${x}" cy="${y - 2 * k}" rx="${26 * k}" ry="${28 * k}" fill="#fbf7ee" stroke="${OUT}" stroke-width="${Math.max(3, 6 * k)}"/>` +
    `<ellipse cx="${x}" cy="${y + 12 * k}" rx="${17 * k}" ry="${11 * k}" fill="#f2a7a0" stroke="${OUT}" stroke-width="${Math.max(2.5, 5 * k)}"/>` +
    `<circle cx="${x - 9 * k}" cy="${y - 8 * k}" r="${4 * k}" fill="${OUT}"/><circle cx="${x + 9 * k}" cy="${y - 8 * k}" r="${4 * k}" fill="${OUT}"/>`;
}
const LIME = '#e0b23c'; // accent: black and gold theme
const mirrorX = (s, w) => `<g transform="translate(${w} 0) scale(-1 1)">${s}</g>`;
const G = (tr, s) => `<g transform="${tr}">${s}</g>`;

module.exports = { badge, LIME, OUT, sh, MAT, mat, tint, Doc, polyD, lineD, ngonP, ngon, hex, star, circ, ell, rrect, blob, smooth, mirrorX, G, f2 };
