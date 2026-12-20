'use strict';
// HUD resource icons (food, wood, stone, gold), 256 x 256.
const K = require('./kit');
const { Doc, T, tint, circ, ell, rrect, blob, hex, star } = K;
const X = 128;
const R = {};
R.food_ico = () => { const d = new Doc(256, 256);
  d.add(d.part('M128 78 C150 58 206 56 216 112 C226 170 186 222 150 214 C140 212 134 208 128 208 C122 208 116 212 106 214 C70 222 30 170 40 112 C50 56 106 58 128 78 Z', tint('skin', '#e0353f')));
  d.add(d.part('M124 80 C122 60 126 44 134 34', 'dwood', { sw: 9 }), d.part('M134 50 C150 30 178 30 188 40 C172 56 152 60 134 50 Z', 'leaf', { sw: 7 })); return d.svg(); };
R.wood_ico = () => { const d = new Doc(256, 256);
  d.add(d.part(rrect(30, 92, 180, 76, 38), 'wood'), d.part(ell(204, 130, 30, 38), 'lwood'), d.line('M204 130 m-16 0 a16 20 0 1 0 32 0 a16 20 0 1 0 -32 0', '#8a6440', 5));
  d.add(d.line('M60 116 L150 116 M74 146 L170 146', '#6b4628', 5)); return d.svg(); };
R.stone_ico = () => { const d = new Doc(256, 256);
  d.add(d.part(blob(X, X + 10, 92, 9, 0.1, 11), 'stone'), d.part(blob(X - 14, X - 6, 46, 8, 0.14, 7), tint('stone', '#b1b5bc'), { sw: 7 })); return d.svg(); };
R.gold_ico = () => { const d = new Doc(256, 256);
  for (const [x, y, r, rot] of [[104, 110, 52, 0.3], [164, 140, 44, -0.2], [118, 178, 36, 0.5]]) d.add(d.part(hex(x, y, r, rot), T.gold, { sw: 9 }));
  d.add(d.flat(star(96, 100, 14, 4, 4), '#fffbe0')); return d.svg(); };
module.exports = function resources() { const out = {}; for (const k of Object.keys(R)) out['resources/' + k + '.png'] = R[k](); return out; };
