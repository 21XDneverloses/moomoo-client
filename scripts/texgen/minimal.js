'use strict';
// "Minimal" world and buildings: flat colours, one thin outline, no detail,
// each shape inside the game's own size for it (256 x 256, centred like the
// game's sprites). Trees and bushes stay solid so they hide players like the game's.
const X = 128, OUT = '#2b2d31', W = 6;
const svg = (b) => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${b}</svg>`;
const c = (r, f, x = X, y = X, sw = W) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}" stroke="${OUT}" stroke-width="${sw}"/>`;
const p = (d, f, sw = W, j = 'round') => `<path d="${d}" fill="${f}" stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="${j}"/>`;
const poly = (pts) => 'M' + pts.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z';
const star = (n, ro, ri) => { const a = []; for (let i = 0; i < n * 2; i++) { const t = -Math.PI / 2 + i * Math.PI / n, r = i % 2 ? ri : ro; a.push([X + r * Math.cos(t), X + r * Math.sin(t)]); } return poly(a); };
const sq = (s, f, r = 14) => `<rect x="${X - s}" y="${X - s}" width="${s * 2}" height="${s * 2}" rx="${r}" fill="${f}" stroke="${OUT}" stroke-width="${W}"/>`;
const blades = (n, len, w, f) => { let s = ''; for (let i = 0; i < n; i++) s += `<g transform="rotate(${i * 360 / n} ${X} ${X})">${p(`M${X - w / 2} ${X} L${X - w / 2} ${X - len} L${X + w / 2} ${X - len} L${X + w / 2} ${X} Z`, f, 5, 'miter')}</g>`; return s; };
const M = {
  // world: solid, flat, one colour each
  'world/tree.png': svg(c(118, '#6fa64a')), 'world/tree_snow.png': svg(c(118, '#d9e8ee')), 'world/tree_desert.png': svg(c(118, '#9aa84e')),
  'world/bush.png': svg(c(110, '#5e8f3e') + c(12, '#d04848', 96, 100, 4) + c(12, '#d04848', 160, 110, 4) + c(12, '#d04848', 124, 164, 4)),
  'world/bush_snow.png': svg(c(110, '#c5d9e0')), 'world/cactus.png': svg(c(80, '#5f9a4c')),
  'world/rock.png': svg(c(118, '#9a9ea4')), 'world/rock_snow.png': svg(c(118, '#b8c2c8')), 'world/rock_desert.png': svg(c(118, '#c2a878')),
  'world/gold.png': svg(c(118, '#e8c33a')),
  // food
  'items/apple.png': svg(c(100, '#d23c3c')), 'items/cookie.png': svg(c(100, '#c99a5a')), 'items/cheese.png': svg(c(100, '#f0d44a')),
  // walls: flat by material
  'items/wood_wall.png': svg(sq(92, '#a2733f', 22)), 'items/stone_wall.png': svg(sq(92, '#9a9ea4', 22)), 'items/castle_wall.png': svg(sq(92, '#5d6168', 22)),
  // spikes: plain sharp stars (5 points, 6 for the others), points out to the game's size
  'items/spikes.png': svg(p(star(5, 100, 60), '#a0a4aa', W, 'miter')), 'items/greater_spikes.png': svg(p(star(6, 100, 62), '#7d8288', W, 'miter')),
  'items/poison_spikes.png': svg(p(star(6, 100, 62), '#6f9a4a', W, 'miter')), 'items/spinning_spikes.png': svg(p(star(6, 100, 62), '#a0a4aa', W, 'miter') + c(26, '#5d6168')),
  // windmills: three plain blades, colour by tier
  'items/windmill.png': svg(blades(3, 110, 30, '#c9a870') + c(26, '#7a5a34')), 'items/faster_windmill.png': svg(blades(3, 110, 30, '#d8d8d8') + c(26, '#6a6e74')),
  'items/power_mill.png': svg(blades(3, 110, 30, '#e8c33a') + c(26, '#4a4d52')),
  'items/mine.png': svg(c(100, '#8a8e94') + c(36, '#5d6168')),
  'items/sapling.png': svg(c(60, '#6fa64a')),
  'items/pit_trap.png': svg(sq(84, '#1c1d20', 6)),
  'items/boost_pad.png': svg(sq(84, '#4a8fd8', 10) + `<path d="M98 ${X + 34} L${X} ${X - 6} L158 ${X + 34} M98 ${X - 6} L${X} ${X - 46} L158 ${X - 6}" fill="none" stroke="#ffffff" stroke-width="12" stroke-linejoin="round" stroke-linecap="round"/>`),
  'items/healing_pad.png': svg(sq(84, '#4caf6a', 10) + `<path d="M${X} 88 V168 M88 ${X} H168" stroke="#ffffff" stroke-width="22" stroke-linecap="round"/>`),
  'items/spawn_pad.png': svg(sq(84, '#8a6fd0', 10)), 'items/platform.png': svg(sq(92, '#b08a5a', 8)),
  'items/turret.png': svg(`<rect x="${X}" y="${X - 14}" width="96" height="28" rx="6" fill="#4a4d52" stroke="${OUT}" stroke-width="${W}"/>` + c(90, '#6a6e74')),
  'items/blocker.png': svg(c(84, '#4a4d52')), 'items/teleporter.png': svg(c(84, '#3fc7d6')),
};
module.exports = () => M;
