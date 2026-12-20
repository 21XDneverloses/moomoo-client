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
// pinwheel: n hooked points that read as spinning
const swirl = (n, ro, ri, f) => { let d = ''; for (let i = 0; i < n; i++) { const t = (k) => -Math.PI / 2 + (i + k) * 2 * Math.PI / n;
  const P = (r, k) => (X + r * Math.cos(t(k))).toFixed(1) + ' ' + (X + r * Math.sin(t(k))).toFixed(1);
  d += (i ? 'L' : 'M') + P(ri, 0) + 'Q' + P(ro * 0.95, 0.15) + ' ' + P(ro, 0.55) + 'L' + P(ri, 1); }
  return p(d + 'Z', f, W, 'miter'); };
const M = {
  // world: solid, flat, one colour each
  'world/tree.png': svg(c(118, '#6fa64a')), 'world/tree_snow.png': svg(c(118, '#d9e8ee')), 'world/tree_desert.png': svg(c(118, '#9aa84e')),
  'world/bush.png': svg(c(110, '#5e8f3e') + c(12, '#d04848', 96, 100, 4) + c(12, '#d04848', 160, 110, 4) + c(12, '#d04848', 124, 164, 4)),
  'world/bush_snow.png': svg(c(110, '#c5d9e0')), 'world/cactus.png': svg(c(80, '#5f9a4c')),
  'world/rock.png': svg(c(118, '#9a9ea4')), 'world/rock_snow.png': svg(c(118, '#b8c2c8')), 'world/rock_desert.png': svg(c(118, '#c2a878')),
  'world/gold.png': svg(c(118, '#e8c33a')),
  // Buildings, made to be told apart in a split second in a fight: each its own
  // shape AND colour. Things that hurt (spikes, turret) are loud (red, orange,
  // toxic green); harmless ones (pads, platform) are calm.
  // food: three shapes
  'items/apple.png': svg(c(92, '#d6383a') + p('M128 36 C150 14 182 22 186 30 C170 48 146 50 128 36 Z', '#5fae3c', 5)),
  'items/cookie.png': svg(c(100, '#c99a5a') + c(13, '#5a3a22', 96, 98, 0) + c(13, '#5a3a22', 160, 108, 0) + c(13, '#5a3a22', 118, 164, 0)),
  'items/cheese.png': svg(p(poly([[X, 26], [X + 104, X + 84], [X - 104, X + 84]]), '#f3d548')),
  // walls: one shape per material
  'items/wood_wall.png': svg(sq(92, '#a8743c', 26)),
  'items/stone_wall.png': svg(p(poly([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [X + 100 * Math.cos(Math.PI / 8 + i * Math.PI / 4), X + 100 * Math.sin(Math.PI / 8 + i * Math.PI / 4)])), '#a3a8af', W, 'miter')),
  'items/castle_wall.png': svg(p('M36 36 H92 V58 H164 V36 H220 V92 H198 V164 H220 V220 H164 V198 H92 V220 H36 V164 H58 V92 H36 Z', '#565a62', W, 'miter')),
  // spikes: a red heart marks all of them as "hurts"; the star tells which
  'items/spikes.png': svg(p(star(5, 102, 52), '#c2c6cc', W, 'miter') + c(26, '#e03a3a')),
  'items/greater_spikes.png': svg(p(star(8, 104, 60), '#6c7179', W, 'miter') + c(32, '#e03a3a')),
  'items/poison_spikes.png': svg(p(star(6, 102, 56), '#86d43a', W, 'miter') + c(30, '#7a2fb0')),
  'items/spinning_spikes.png': svg(swirl(6, 104, 52, '#f08a24') + c(30, '#e03a3a')),
  // windmills: more blades and a brighter colour each tier
  'items/windmill.png': svg(blades(3, 106, 34, '#b98a52') + c(26, '#6b4a2a')),
  'items/faster_windmill.png': svg(blades(4, 106, 30, '#e6e8eb') + c(26, '#5d6168')),
  'items/power_mill.png': svg(blades(5, 106, 26, '#f2c832') + c(26, '#3a3d42')),
  'items/mine.png': svg(p(poly([0, 1, 2, 3, 4, 5].map((i) => [X + 100 * Math.cos(i * Math.PI / 3), X + 100 * Math.sin(i * Math.PI / 3)])), '#7d838b', W, 'miter') + c(34, '#43474d')),
  'items/sapling.png': svg(c(34, '#58a838', X, 84) + c(34, '#58a838', 88, 150) + c(34, '#58a838', 168, 150) + c(20, '#3d7a26', X, X + 6, 0)),
  // a hazard border so your own trap is never mistaken for a pad
  'items/pit_trap.png': svg(sq(86, '#f2c832', 8) + `<rect x="${X - 58}" y="${X - 58}" width="116" height="116" rx="4" fill="#141518"/>`),
  'items/boost_pad.png': svg(sq(86, '#3f8ae0', 14) + `<path d="M84 ${X + 44} L${X} ${X - 4} L172 ${X + 44} M84 ${X - 4} L${X} ${X - 52} L172 ${X - 4}" fill="none" stroke="#ffffff" stroke-width="16" stroke-linejoin="round" stroke-linecap="round"/>`),
  'items/healing_pad.png': svg(sq(86, '#45b866', 14) + `<path d="M${X} 78 V178 M78 ${X} H178" stroke="#ffffff" stroke-width="26" stroke-linecap="round"/>`),
  'items/spawn_pad.png': svg(sq(86, '#8c68d8', 14) + `<circle cx="${X}" cy="${X}" r="40" fill="none" stroke="#ffffff" stroke-width="16"/>`),
  'items/platform.png': svg(sq(94, '#c9a774', 6) + `<rect x="${X - 60}" y="${X - 60}" width="120" height="120" rx="4" fill="#b08d5c"/>`),
  'items/turret.png': svg(`<rect x="${X - 14}" y="10" width="28" height="${X - 10}" rx="6" fill="#2b2d31"/>` + c(86, '#e0532a') + c(44, '#2b2d31', X, X, 0) + c(16, '#f2c832', X, X, 0)),
  'items/blocker.png': svg(c(86, '#2e3a5c') + `<path d="M${X - 50} ${X - 50} L${X + 50} ${X + 50}" stroke="#ffffff" stroke-width="22" stroke-linecap="round"/>`),
  'items/teleporter.png': svg(c(86, '#22c3d6') + `<circle cx="${X}" cy="${X}" r="44" fill="#e9fbff" stroke="${OUT}" stroke-width="5"/>` + c(18, '#22c3d6', X, X, 0)),
};
module.exports = () => M;
