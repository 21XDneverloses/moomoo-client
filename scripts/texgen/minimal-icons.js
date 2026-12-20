'use strict';
// PvP set: leaderboard crowns, kill skulls and resource icons, traced from the
// game's own 256 x 256 pictures (same shapes and colours, cleaner outline).
const X = 128, G = '#3e4044';
const svg = (b) => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${b}</svg>`;
const q = (d, f, sw = 12) => `<path d="${d}" fill="${f}" stroke="${G}" stroke-width="${sw}" stroke-linejoin="round"/>`;
const dot = (x, y, f, rad = 9) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${f}" stroke="${G}" stroke-width="6"/>`;
// crown: three points with balls on the tips, flat base (game: 30..226 wide)
const crown = (f, s = 1, dy = 0) => `<g transform="translate(${X} ${X + dy}) scale(${s}) translate(-128 -128)">`
  + q('M40 120 L86 150 L128 74 L170 150 L216 120 L196 186 H60 Z', f) + dot(40, 118, f) + dot(128, 66, f) + dot(216, 118, f) + '</g>';
const skull = (s = 1, dy = 0) => `<g transform="translate(${X} ${X + dy}) scale(${s}) translate(-128 -128)">`
  + q('M128 34 C186 34 214 72 210 122 C208 148 196 160 182 166 L180 196 C180 212 166 222 150 222 H106 C90 222 76 212 76 196 L74 166 C60 160 48 148 46 122 C42 72 70 34 128 34 Z', '#f2f2f2')
  + `<path d="M84 128 C82 110 104 102 118 116 C122 132 100 146 84 128 Z M172 128 C174 110 152 102 138 116 C134 132 156 146 172 128 Z" fill="${G}"/>`
  + `<path d="M128 150 L118 170 H138 Z" fill="${G}"/><path d="M104 196 V212 M128 196 V214 M152 196 V212" stroke="${G}" stroke-width="7" stroke-linecap="round"/>` + '</g>';
const C = { '': '#e6c74e', _bronze: '#de8a3a', _gold: '#fcd22c', _silver: '#d4dbe4' };
const poly = (n, rad, a0 = 0) => 'M' + [...Array(n)].map((_, i) => { const t = a0 + i * 2 * Math.PI / n; return (X + rad * Math.cos(t)).toFixed(1) + ' ' + (X + rad * Math.sin(t)).toFixed(1); }).join('L') + 'Z';
const starP = (n, ro, ri) => 'M' + [...Array(n * 2)].map((_, i) => { const t = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? ri : ro; return (X + r * Math.cos(t)).toFixed(1) + ' ' + (X + r * Math.sin(t)).toFixed(1); }).join('L') + 'Z';
module.exports = () => {
  const out = {};
  for (const [k, f] of Object.entries(C)) {
    out['icons/crown' + k + '.png'] = svg(crown(f));
    if (k) out['icons/skull_crown' + k + '.png'] = svg(crown(f, 0.56, -74) + skull(0.74, 30));
  }
  out['icons/skull.png'] = svg(skull(0.95));
  out['resources/food_ico.png'] = svg(`<circle cx="128" cy="134" r="104" fill="#c94c50" stroke="${G}" stroke-width="12"/>` + q('M130 72 C130 40 168 20 206 36 C200 64 166 86 130 72 Z', '#7aa046', 12));
  out['resources/gold_ico.png'] = svg(q(poly(9, 110, -Math.PI / 2), '#d4ab32') + `<path d="${poly(9, 74, -Math.PI / 2)}" fill="#e6cc7a"/>`);
  out['resources/stone_ico.png'] = svg(q(poly(9, 110, -Math.PI / 2), '#7c7f96') + `<path d="${poly(9, 74, -Math.PI / 2)}" fill="#9a9cb0"/>`);
  out['resources/wood_ico.png'] = svg(q(starP(8, 116, 80), '#6f9a4e') + `<path d="${starP(8, 74, 50)}" fill="#86ad62"/>`);
  return out;
};
