'use strict';
// World resources the game draws itself (no file on its server): trees,
// bushes, cacti, rocks and gold, by biome. Seen from above, 256 x 256.
const K = require('./kit');
const { Doc, T, GOLD, tint, polyD, circ, ell, hex, star, blob, spike } = K;
const X = 128;
const W = {};
const doc = () => new Doc(256, 256);
function tree(base, top, hi) { const d = doc();
  d.add(d.part(blob(X, X, 118, 14, 0.07, 4), base));
  for (const [x, y, r, s] of [[86, 90, 50, 3], [170, 92, 48, 6], [92, 170, 48, 9], [168, 166, 52, 2], [128, 128, 56, 5]]) d.add(d.part(blob(x, y, r, 10, 0.12, s), top, { sw: 8 }));
  for (const [x, y] of [[76, 76], [156, 80], [116, 112], [82, 160], [160, 150]]) d.add(d.flat(ell(x, y, 14, 8), hi, 0.6));
  return d; }
W.tree = () => tree('dleaf', 'leaf', '#a7e07a').svg();
W.tree_snow = () => { const d = tree('pine', tint('leaf', '#3f8a62'), '#ffffff');
  for (const [x, y, r, s] of [[96, 96, 22, 1], [160, 100, 20, 2], [128, 140, 24, 3], [100, 168, 18, 4], [166, 164, 20, 5]]) d.add(d.part(blob(x, y, r, 8, 0.15, s), 'snow', { sw: 6 }));
  return d.svg(); };
W.tree_desert = () => { const d = doc(); // a dry palm
  for (let i = 0; i < 7; i++) d.add(K.G(`rotate(${i * 360 / 7} 128 128)`, d.part('M128 128 C148 102 162 66 156 24 C138 50 120 82 116 124 Z', tint('leaf', '#8aa83a'), { sharp: true })));
  d.add(d.part(circ(X, X, 26), tint('wood', '#8a6440'), { sw: 8 })); return d.svg(); };
function bush(leaf, extra) { const d = doc();
  d.add(d.part(blob(X, X, 96, 12, 0.1, 8), leaf));
  for (const [x, y, r, s] of [[98, 104, 40, 3], [158, 108, 38, 6], [128, 160, 40, 9]]) d.add(d.part(blob(x, y, r, 9, 0.12, s), extra || 'leaf', { sw: 8 }));
  return d; }
W.bush = () => { const d = bush('dleaf');
  for (const [x, y] of [[96, 100], [164, 112], [126, 166], [140, 92]]) d.add(d.part(circ(x, y, 10), tint('ruby', '#d8303e'), { sw: 5, shade: 2 }));
  return d.svg(); };
W.bush_snow = () => { const d = bush('pine', tint('leaf', '#3f8a62'));
  for (const [x, y, r, s] of [[100, 100, 18, 1], [160, 106, 16, 2], [128, 158, 18, 3]]) d.add(d.part(blob(x, y, r, 8, 0.15, s), 'snow', { sw: 6 }));
  return d.svg(); };
W.cactus = () => { const d = doc();
  d.add(d.part(blob(X, X, 92, 10, 0.06, 4), tint('leaf', '#4f9a4a')));
  for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; d.add(d.line(`M${X} ${X} L${X + 84 * Math.cos(a)} ${X + 84 * Math.sin(a)}`, '#3c7a38', 6)); }
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6 + 0.2, r = 96; d.add(spike(d, [[X + (r - 12) * Math.cos(a - 0.05), X + (r - 12) * Math.sin(a - 0.05)], [X + (r + 14) * Math.cos(a), X + (r + 14) * Math.sin(a)], [X + (r - 12) * Math.cos(a + 0.05), X + (r - 12) * Math.sin(a + 0.05)]], T.cream, 4)); }
  d.add(d.part(blob(X, X, 26, 8, 0.2, 2), tint('cloth', '#f08aa8'), { sw: 7 })); return d.svg(); };
function rock(m, top, snow) { const d = doc();
  d.add(d.part(blob(X, X, 112, 9, 0.1, 11), m));
  d.add(d.part(blob(X - 16, X - 18, 60, 8, 0.14, 7), top, { sw: 7 }));
  d.add(d.line('M70 176 L110 150 L132 168 L176 146', '#5d6168', 6, 0.8), d.line('M168 84 L186 110', '#5d6168', 5, 0.7));
  if (snow) d.add(d.part(blob(X - 22, X - 26, 34, 8, 0.2, 3), 'snow', { sw: 6 }));
  return d.svg(); }
W.rock = () => rock('stone', tint('stone', '#b1b5bc'));
W.rock_snow = () => rock(tint('stone', '#8f9aa6'), tint('stone', '#a9b4c0'), true);
W.rock_desert = () => rock('sand', tint('sand', '#e0bf8a'));
W.gold = () => { const d = doc();
  d.add(d.part(blob(X, X, 110, 9, 0.1, 21), T.shell));
  for (const [x, y, r, rot] of [[100, 104, 34, 0.3], [160, 120, 30, -0.2], [124, 168, 26, 0.5], [164, 72, 18, 0.1]]) d.add(d.part(hex(x, y, r, rot), T.gold, { sw: 8 }));
  d.add(d.flat(star(96, 96, 10, 3, 4), '#fffbe0')); return d.svg(); };

module.exports = function world() { const out = {}; for (const k of Object.keys(W)) out['world/' + k + '.png'] = W[k](); return out; };
