'use strict';
// Buildings and food the game draws itself, as they sit on the hotbar
// (in the world the game turns them like its own). 256 x 256. Spikes stay
// clean hexagons that keep inside their hitbox.
const K = require('./kit');
const { Doc, T, GOLD, OUT, tint, sh, polyD, circ, ell, rrect, ngon, hex, star, blob, G, spike, ring, band, clip } = K;
const X = 128;
const I = {};
const doc = () => new Doc(256, 256);
const wallHex = ngon(X, X, 96, 6, Math.PI / 6);

I.apple = () => { const d = doc();
  d.add(d.part('M128 78 C150 58 206 56 216 112 C226 170 186 222 150 214 C140 212 134 208 128 208 C122 208 116 212 106 214 C70 222 30 170 40 112 C50 56 106 58 128 78 Z', tint('skin', '#e0353f')));
  d.add(d.part('M124 80 C122 60 126 44 134 34', 'dwood', { sw: 9 }) + d.line('M124 80 C122 60 126 44 134 34', '#6b4a2f', 6));
  d.add(d.part('M134 50 C150 30 178 30 188 40 C172 56 152 60 134 50 Z', 'leaf', { sw: 7 })); return d.svg(); };
I.cookie = () => { const d = doc(); d.add(d.part(blob(X, X, 96, 16, 0.03, 2), tint('wood', '#c99a63')));
  for (const [x, y, r] of [[96, 96, 13], [156, 90, 11], [120, 136, 14], [170, 146, 12], [90, 166, 11], [140, 184, 10]]) d.add(d.part(blob(x, y, r, 7, 0.2, x), tint('wood', '#4a2f1d'), { sw: 5, shade: 2 }));
  return d.svg(); };
I.cheese = () => { const d = doc(); const s = 'M34 186 L210 70 C226 100 230 150 222 186 Z';
  d.add(d.part(s, tint('gold', '#f2cf4a'), { sharp: true }), d.part(rrect(34, 186, 188, 30, 6), tint('gold', '#e0b23c')));
  for (const [x, y, r] of [[150, 150, 14], [190, 128, 10], [110, 172, 9], [196, 166, 8]]) d.add(d.flat(circ(x, y, r), '#c99a2a'));
  return d.svg(); };
I.wood_wall = () => { const d = doc();
  d.add(d.part(wallHex, 'wood')); let planks = '';
  for (let y = 40; y < 230; y += 34) planks += d.line(`M20 ${y} L236 ${y}`, '#6b4628', 5, 0.75) + d.flat(circ(60 + (y % 68), y + 17, 4), '#5a3a20') + d.flat(circ(196 - (y % 68), y + 17, 4), '#5a3a20');
  d.add(clip(d, wallHex, planks), d.line(wallHex, OUT, 10), d.part(circ(X, X, 30), 'lwood', { sw: 8 })); return d.svg(); };
function bricks(d, base, c, gold) { d.add(d.part(wallHex, base)); let b = '';
  for (let r = 0; r < 6; r++) for (let q = -1; q < 5; q++) { const x = 30 + q * 52 + (r % 2) * 26, y = 38 + r * 32; b += d.part(rrect(x, y, 48, 28, 7), tint('stone', sh(c, ((r * 7 + q * 3) % 5 - 2) * 0.04)), { sw: 4 }); }
  d.add(clip(d, wallHex, b), d.line(wallHex, OUT, 10)); if (gold) d.add(`<path d="${ngon(X, X, 84, 6, Math.PI / 6)}" fill="none" stroke="${OUT}" stroke-width="16"/><path d="${ngon(X, X, 84, 6, Math.PI / 6)}" fill="none" stroke="${GOLD}" stroke-width="7"/>`); }
I.stone_wall = () => { const d = doc(); bricks(d, 'dstone', '#a3a7ae'); return d.svg(); };
I.castle_wall = () => { const d = doc(); bricks(d, T.black, '#5d636c', true); return d.svg(); };
// spikes: a sharp star like the game's (5 points, 6 for the others), points out to
// the hitbox, a round black centre with a gold boss
const starP = (n, ro, ri, rot = -Math.PI / 2) => { const p = []; for (let i = 0; i < n * 2; i++) { const a = rot + i * Math.PI / n, r = i % 2 ? ri : ro; p.push([X + r * Math.cos(a), X + r * Math.sin(a)]); } return polyD(p); };
const spikeStar = (d, n, metal, core, boss, extra) => { d.add(d.part(starP(n, 98, 58), metal, { sharp: true }), d.part(circ(X, X, 56), core, { sw: 9 })); if (extra) d.add(extra); d.add(d.part(circ(X, X, 26), boss, { sw: 7 })); return d.svg(); };
I.spikes = () => { const d = doc(); return spikeStar(d, 5, 'steel', T.shell, T.gold); };
I.greater_spikes = () => { const d = doc(); return spikeStar(d, 6, 'steel', T.black, T.gold, d.line(circ(X, X, 42), GOLD, 5)); };
I.poison_spikes = () => { const d = doc(); return spikeStar(d, 6, tint('leaf', '#6f9a4a'), tint('leaf', '#2f4a24'), tint('emerald', '#9fd84a')); };
I.spinning_spikes = () => { const d = doc(); let sw = ''; for (let k = 0; k < 3; k++) sw += G(`rotate(${k * 120} ${X} ${X})`, d.line(`M${X} ${X - 44} A44 44 0 0 1 ${X + 38} ${X + 22}`, GOLD, 6)); return spikeStar(d, 6, 'steel', T.shell, T.gold, sw); };
function mill(sail1, sail2, hub, arm = 'dwood') { const d = doc();
  for (let i = 0; i < 4; i++) d.add(G(`rotate(${i * 90 + 45} 128 128)`, d.part(rrect(122, 22, 12, 100, 5), arm, { sw: 6 }) + d.part(polyD([[134, 30], [170, 40], [160, 112], [134, 112]]), i % 2 ? sail1 : sail2, { sw: 7 })));
  d.add(d.part(ngon(X, X, 30, 8), hub), d.part(circ(X, X, 12), T.gold, { sw: 6, shade: 2 })); return d.svg(); }
I.windmill = () => mill(tint('cloth', '#f2ede2'), tint('cloth', '#d9c9a3'), 'wood');
I.faster_windmill = () => mill(tint('cloth', '#f2ede2'), T.goldc, T.shell, T.black);
I.power_mill = () => mill(T.goldc, tint('cloth', '#2f343c'), T.black, T.black);
I.mine = () => { const d = doc(); d.add(d.part(ngon(X, X, 100, 8, Math.PI / 8), 'dstone'), d.part(ngon(X, X, 66, 8, Math.PI / 8), 'stone', { sw: 8 }));
  d.add(d.part(circ(X, X, 34), T.black, { sw: 8 }), ring(X, X, 34, GOLD, 7)); return d.svg(); };
I.sapling = () => { const d = doc(); for (let i = 0; i < 5; i++) d.add(G(`rotate(${i * 72} 128 128)`, d.part('M128 124 C108 96 108 60 128 34 C148 60 148 96 128 124 Z', 'leaf', { sw: 8 })));
  d.add(d.part(circ(X, X, 20), 'wood', { sw: 7 })); return d.svg(); };
I.pit_trap = () => { const d = doc(); d.add(d.part(hex(X, X, 100), T.shell2), d.part(hex(X, X, 76), tint('iron', '#15171a'), { sw: 8 }));
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; d.add(spike(d, [[X + 20 * Math.cos(a - 0.5), X + 20 * Math.sin(a - 0.5)], [X + 62 * Math.cos(a), X + 62 * Math.sin(a)], [X + 20 * Math.cos(a + 0.5), X + 20 * Math.sin(a + 0.5)]], T.gold, 5)); }
  return d.svg(); };
I.boost_pad = () => { const d = doc(); d.add(d.part(rrect(28, 28, 200, 200, 30), T.shell));
  for (const y of [70, 128]) d.add(d.part(`M70 ${y + 46} L128 ${y} L186 ${y + 46} L162 ${y + 46} L128 ${y + 20} L94 ${y + 46} Z`, T.gold, { sharp: true, sw: 7 })); return d.svg(); };
I.turret = () => { const d = doc(); d.add(d.part(ngon(X, X, 100, 8, Math.PI / 8), T.shell), d.part(rrect(112, 14, 32, 110, 10), T.black), d.part(rrect(106, 10, 44, 20, 8), T.gold, { sw: 7 }));
  d.add(d.part(circ(X, X, 46), T.shell2), ring(X, X, 30, GOLD, 8)); return d.svg(); };
I.platform = () => { const d = doc(); const s = rrect(28, 28, 200, 200, 22); d.add(d.part(s, 'wood'), clip(d, s, d.line('M28 78 L228 78 M28 128 L228 128 M28 178 L228 178', '#6b4628', 6)), d.line(s, OUT, 10));
  for (const [x, y] of [[48, 48], [208, 48], [48, 208], [208, 208]]) d.add(d.part(circ(x, y, 9), T.gold, { sw: 5, shade: 2 })); return d.svg(); };
I.healing_pad = () => { const d = doc(); d.add(d.part(rrect(28, 28, 200, 200, 30), T.shell), ring(X, X, 70, GOLD, 8), d.part(circ(X, X, 56), tint('wool', '#f6f4ef'), { sw: 7 }));
  d.add(d.part('M114 88 H142 V114 H168 V142 H142 V168 H114 V142 H88 V114 H114 Z', tint('cloth', '#d8303e'), { sw: 7 })); return d.svg(); };
I.spawn_pad = () => { const d = doc(); d.add(d.part(rrect(28, 28, 200, 200, 30), T.shell), ring(X, X, 70, GOLD, 9), ring(X, X, 40, GOLD, 9), d.part(circ(X, X, 16), T.gold, { sw: 6 })); return d.svg(); };
I.blocker = () => { const d = doc(); d.add(d.part(circ(X, X, 96), T.shell), ring(X, X, 72, GOLD, 8));
  d.add(band(d, 'M92 92 L164 164 M164 92 L92 164', GOLD, 14)); return d.svg(); };
I.teleporter = () => { const d = doc(); d.add(d.part(circ(X, X, 96), T.shell), ring(X, X, 76, GOLD, 8), d.part(circ(X, X, 60), tint('diamond', '#5aa7ff'), { sw: 8 }));
  d.add(d.line('M128 128 m-36 0 a36 36 0 1 1 36 36 a22 22 0 1 1 -22 -22 a10 10 0 1 1 10 10', '#d9efff', 7)); return d.svg(); };

module.exports = function items() { const out = {}; for (const n of require('../../src/launcher/texcatalog.js').ITEM_NAMES) { const k = n.replace(/ /g, '_'); out['items/' + k + '.png'] = I[k](); } return out; };
