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
const hex = (rad) => poly([0, 1, 2, 3, 4, 5].map((i) => [X + rad * Math.cos(i * Math.PI / 3), X + rad * Math.sin(i * Math.PI / 3)]));
const oct = (rad) => poly([0, 1, 2, 3, 4, 5, 6, 7].map((i) => [X + rad * Math.cos(Math.PI / 8 + i * Math.PI / 4), X + rad * Math.sin(Math.PI / 8 + i * Math.PI / 4)]));
const rot = (deg, b) => `<g transform="rotate(${deg} ${X} ${X})">${b}</g>`;
const e = (rx, ry, f, x = X, y = X, sw = W) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}"` : ''}/>`;
const r = (x, y, w, h, f, rx = 6, sw = W) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}"` : ''}/>`;
const line = (d, col, w) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const M = {
  // world: solid, flat, one colour each
  'world/tree.png': svg(c(118, '#6fa64a')), 'world/tree_snow.png': svg(c(118, '#d9e8ee')), 'world/tree_desert.png': svg(c(118, '#9aa84e')),
  'world/bush.png': svg(c(110, '#5e8f3e') + c(12, '#d04848', 96, 100, 4) + c(12, '#d04848', 160, 110, 4) + c(12, '#d04848', 124, 164, 4)),
  'world/bush_snow.png': svg(c(110, '#c5d9e0')), 'world/cactus.png': svg(c(80, '#5f9a4c')),
  'world/rock.png': svg(c(118, '#9a9ea4')), 'world/rock_snow.png': svg(c(118, '#b8c2c8')), 'world/rock_desert.png': svg(c(118, '#c2a878')),
  'world/gold.png': svg(c(118, '#e8c33a')),
  // Buildings: recognisable first. Each one fills its real hitbox (the game's
  // circle of radius "scale" = r 98 in these 256 pictures, 81 for windmills,
  // whose sprite has extra room) and keeps what players know it by from the
  // game's own art, drawn cleaner and with more contrast.
  // food (hotbar icons)
  'items/apple.png': svg(c(92, '#d23a3a', X, 136) + c(30, '#ec6a6a', 98, 112, 0) + line('M128 52 C128 40 132 30 140 22', '#5a3a22', 10) + p('M134 40 C150 16 186 16 196 26 C182 50 154 56 134 40 Z', '#5fae3c', 5)),
  'items/cookie.png': svg(c(98, '#d2a05e') + c(82, '#e0b474', X, X, 0) + [[96, 92, 14], [160, 100, 12], [118, 160, 15], [168, 158, 10], [80, 134, 9], [134, 118, 8]].map(([x, y, r]) => c(r, '#5a3a22', x, y, 0)).join('')),
  'items/cheese.png': svg(p('M30 186 L200 186 L200 120 C200 92 150 46 30 150 Z', '#f6d24a') + p('M30 150 C150 46 200 92 200 120 L30 150 Z', '#ffe98a', 0) + [[70, 172, 10], [118, 160, 14], [168, 168, 9], [164, 136, 8]].map(([x, y, r]) => e(r, r * 0.8, '#d4a82a', x, y, 0)).join('')),
  // walls: the game's shapes, filled with what they are made of
  'items/wood_wall.png': svg(p(hex(98), '#8a5a2e', W, 'miter') + `<clipPath id="w"><path d="${hex(76)}"/></clipPath><g clip-path="url(#w)">` + [0, 1, 2, 3, 4].map((i) => r(40, 50 + i * 32, 176, 28, i % 2 ? '#b8823e' : '#c99248', 4, 0)).join('') + line('M60 78 H200 M60 110 H200 M60 142 H200 M60 174 H200', '#6b431f', 4) + '</g>' + p(hex(76), 'none', 4, 'miter')),
  'items/stone_wall.png': svg(p(hex(98), '#7d838b', W, 'miter') + `<clipPath id="s"><path d="${hex(76)}"/></clipPath><g clip-path="url(#s)"><rect x="40" y="40" width="176" height="176" fill="#b4b9c0"/>` + line('M40 92 H216 M40 128 H216 M40 164 H216 M100 56 V92 M156 56 V92 M76 92 V128 M128 92 V128 M180 92 V128 M100 128 V164 M156 128 V164 M76 164 V200 M128 164 V200 M180 164 V200', '#6c727a', 5) + '</g>' + p(hex(76), 'none', 4, 'miter')),
  'items/castle_wall.png': svg(p(oct(98), '#4a4e56', W, 'miter') + [0, 1, 2, 3, 4, 5, 6, 7].map((i) => rot(i * 45 + 22.5, r(X - 15, X - 96, 30, 26, '#6c727a', 3, 4))).join('') + c(62, '#80868e', X, X, 5) + `<clipPath id="k"><circle cx="128" cy="128" r="60"/></clipPath><g clip-path="url(#k)">` + line('M60 104 H196 M60 136 H196 M60 168 H196 M100 72 V104 M156 72 V104 M128 104 V136 M84 104 V136 M172 104 V136 M100 136 V168 M156 136 V168', '#4a4e56', 5) + '</g>'),
  // spikes: one family, the game's own design (grey spikes round a round core,
  // 5 points for Spikes, 6 for the rest), told apart the game's way: Greater is
  // bigger and darker, Poison is green, Spinning has curved blades on its core.
  'items/spikes.png': svg(p(star(5, 98, 46), '#a3a6ab', W, 'miter') + c(46, '#a5974c') + c(26, '#c9b758', X, X, 0)),
  'items/greater_spikes.png': svg(p(star(6, 98, 54), '#7c8087', W, 'miter') + c(52, '#8a7e3c') + c(30, '#b0a04a', X, X, 0)),
  'items/poison_spikes.png': svg(p(star(6, 98, 54), '#7bb34a', W, 'miter') + c(52, '#5e8a3a') + c(30, '#9a3fd0', X, X, 0)),
  'items/spinning_spikes.png': svg(p(star(6, 98, 54), '#a3a6ab', W, 'miter') + c(52, '#a5974c') + [0, 120, 240].map((d) => rot(d, line('M128 128 C148 108 150 90 140 80', '#5a4e1c', 9))).join('') + c(12, '#5a4e1c', X, X, 0)),
  // windmills: the game's cross of blades, tier by colour
  'items/windmill.png': svg(c(60, '#8a5a2e') + blades(4, 81, 30, '#c99248') + c(24, '#6b431f')),
  'items/faster_windmill.png': svg(c(60, '#6c727a') + blades(4, 81, 30, '#e6e8eb') + c(24, '#4a4e56')),
  'items/power_mill.png': svg(c(60, '#b08a1e') + blades(4, 81, 30, '#f6d24a') + c(24, '#6b4a10')),
  // mine: a rock with a dark shaft held up by wooden beams
  'items/mine.png': svg(p(hex(98), '#8a9098', W, 'miter') + p('M86 196 V128 C86 92 170 92 170 128 V196 Z', '#1c1d20', 0) + line('M80 200 V126 C80 82 176 82 176 126 V200', '#a8743c', 14) + line('M60 200 H196', '#6c727a', 6)),
  'items/sapling.png': svg(p(star(7, 100, 70), '#5fae3c') + p(star(7, 62, 42), '#86d45a', 0) + c(14, '#6b431f', X, X, 0)),
  // pit trap: a round hole at the hitbox, hazard ring
  'items/pit_trap.png': svg(c(96, '#f2c832') + `<circle cx="${X}" cy="${X}" r="96" fill="none" stroke="#2b2d31" stroke-width="16" stroke-dasharray="26 24"/>` + c(66, '#141518', X, X, 5)),
  // pads: round at the hitbox, the game's signs, bigger and brighter
  'items/boost_pad.png': svg(c(96, '#80868e') + c(78, '#6c727a', X, X, 0) + p('M88 70 L180 128 L88 186 Z', '#f2e24a', W, 'miter')),
  'items/healing_pad.png': svg(c(96, '#80868e') + c(78, '#6c727a', X, X, 0) + p('M110 62 H146 V110 H194 V146 H146 V194 H110 V146 H62 V110 H110 Z', '#ff5a5a', W, 'miter')),
  'items/spawn_pad.png': svg(c(96, '#80868e') + c(78, '#6c727a', X, X, 0) + c(48, '#5aa8f0')),
  'items/teleporter.png': svg(c(96, '#80868e') + c(78, '#6c727a', X, X, 0) + c(46, '#e070e8') + c(20, '#ffd0ff', X, X, 0)),
  'items/blocker.png': svg(c(96, '#80868e') + c(78, '#6c727a', X, X, 0) + rot(45, p('M110 50 H146 V110 H206 V146 H146 V206 H110 V146 H50 V110 H110 Z', '#ff4a4a', W, 'miter'))),
  // turret: round gold base, grey head, a long gun barrel
  'items/turret.png': svg(c(96, '#a5974c') + c(78, '#8a7e3c', X, X, 0) + r(X, X - 22, 96, 44, '#9aa0a8', 6) + c(56, '#a8acb2') + c(30, '#8a9098', X, X, 0)),
  // platform: a round deck of wooden planks
  'items/platform.png': svg(c(96, '#6b431f') + `<clipPath id="pl"><circle cx="128" cy="128" r="88"/></clipPath><g clip-path="url(#pl)">` + [0, 1, 2, 3, 4, 5].map((i) => r(30, 42 + i * 30, 196, 26, i % 2 ? '#c99248' : '#e0b06a', 3, 0)).join('') + '</g>'),
};
module.exports = () => M;
