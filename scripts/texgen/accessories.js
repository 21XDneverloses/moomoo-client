'use strict';
// Accessories (capes, tails, wings): drawn behind the player, the right side
// of the picture toward the player. Same layout as the game's.
const K = require('./kit');
const { Doc, T, GOLD, OUT, tint, sh, polyD, circ, ell, rrect, star, ngon, blob, smooth, G, spike, eye, ring, band, clip } = K;
const X = 128, Y = 128;
const A = {};
const doc = () => new Doc(256, 256);
const flipY = (s) => `<g transform="translate(0 256) scale(1 -1)">${s}</g>`;
const cape = (d, m, r = 84) => d.part(circ(X, Y, r), m);

A[12] = () => { const d = doc(); d.add(d.part(circ(X, Y, 44), tint('snow', '#f4f8fc')), d.flat(ell(X - 14, Y - 14, 12, 8), '#ffffff')); return d.svg(); }; // Snowball
A[9] = () => { const d = doc(); d.add(d.part(blob(X, Y, 92, 14, 0.12, 4), 'dleaf')); // Tree Cape
  for (const [x, y, r, s] of [[100, 100, 40, 3], [158, 104, 38, 6], [124, 160, 42, 9]]) d.add(d.part(blob(x, y, r, 9, 0.12, s), 'leaf', { sw: 8 }));
  return d.svg(); };
A[10] = () => { const d = doc(); d.add(d.part(blob(X, Y, 90, 9, 0.1, 11), 'stone'), d.part(blob(X - 10, Y - 14, 46, 8, 0.14, 7), tint('stone', '#b1b5bc'), { sw: 7 })); return d.svg(); }; // Stone Cape
A[3] = () => { const d = doc(); d.add(d.part(blob(X, Y, 88, 16, 0.03, 2), tint('wood', '#c99a63'))); // Cookie Cape
  for (const [x, y, r] of [[96, 96, 12], [156, 92, 10], [120, 140, 13], [170, 150, 11], [92, 168, 10], [140, 186, 9]]) d.add(d.part(blob(x, y, r, 7, 0.2, x), tint('wood', '#4a2f1d'), { sw: 5, shade: 2 }));
  return d.svg(); };
A[8] = () => { const d = doc(); const b = circ(X, Y, 86); d.add(cape(d, tint('wool', '#fbf7ee'), 86)); // Cow Cape
  d.add(clip(d, b, d.flat(blob(92, 92, 34, 9, 0.2, 5), '#2b2b2e') + d.flat(blob(170, 140, 32, 8, 0.25, 9), '#2b2b2e') + d.flat(blob(104, 186, 24, 8, 0.25, 4), '#2b2b2e')), d.line(b, OUT, 10)); return d.svg(); };
A[11] = () => { const d = doc(); // Monkey Tail
  const p = 'M236 128 C190 128 140 132 104 150 C64 170 52 214 86 222 C112 228 120 196 100 190';
  d.add(d.line(p, OUT, 34), d.line(p, '#8a6440', 22), d.line(p, sh('#8a6440', 0.2), 6, 0.7)); return d.svg(); };
A[17] = () => { const d = doc(); // Apple Basket
  d.add(d.part(rrect(40, 40, 176, 176, 40), tint('straw', '#b98a4e')));
  d.add(clip(d, rrect(40, 40, 176, 176, 40), d.line('M40 90 L216 90 M40 140 L216 140 M40 190 L216 190', sh('#b98a4e', -0.25), 6)), d.line(rrect(40, 40, 176, 176, 40), OUT, 10));
  for (const [x, y] of [[100, 100], [156, 104], [128, 150], [92, 166], [166, 164]]) d.add(d.part(circ(x, y, 24), tint('skin', '#e0353f'), { sw: 7 }), d.part(ell(x + 6, y - 22, 8, 4), 'leaf', { sw: 4 }));
  return d.svg(); };
A[6] = () => { const d = doc(); d.add(cape(d, tint('cloth', '#3f6fa8'))); // Winter Cape: snowflake
  for (let i = 0; i < 3; i++) d.add(G(`rotate(${i * 60} 128 128)`, d.line('M128 64 L128 192 M116 76 L128 88 L140 76 M116 180 L128 168 L140 180', '#f4f8fc', 10)));
  d.add(ring(X, Y, 84, GOLD, 6)); return d.svg(); };
A[4] = () => { const d = doc(); // Skull Cape
  d.add(d.part('M128 44 C182 44 214 80 214 124 C214 156 196 176 178 184 L178 210 L78 210 L78 184 C60 176 42 156 42 124 C42 80 74 44 128 44 Z', tint('bone', '#efe9dc')));
  for (const s of [-1, 1]) d.add(d.part(ell(X + s * 36, 124, 22, 26), T.black, { sw: 6 }), d.flat(circ(X + s * 36, 124, 6), GOLD));
  d.add(d.part(polyD([[X, 150], [X + 12, 172], [X - 12, 172]]), T.black, { sw: 5, sharp: true }), d.line('M100 196 L100 210 M120 196 L120 210 M140 196 L140 210 M160 196 L160 210', OUT, 5)); return d.svg(); };
A[5] = () => { const d = doc(); d.add(cape(d, T.shell)); // Dash Cape: gold arrows
  for (const x of [70, 128]) d.add(d.part(`M${x} 86 L${x + 52} 128 L${x} 170 Z`, T.gold, { sharp: true, sw: 8 })); return d.svg(); };
A[2] = () => { const d = doc(); d.add(cape(d, tint('leaf', '#2f5a3c'))); // Dragon Cape: scales and sharp spines
  for (const [x, y] of [[96, 96], [150, 90], [120, 140], [172, 146], [96, 178], [146, 190]]) d.add(d.part(`M${x - 16} ${y + 8} Q${x} ${y - 20} ${x + 16} ${y + 8} Q${x} ${y} ${x - 16} ${y + 8} Z`, T.gold, { sw: 5, sharp: true, shade: 2 }));
  for (const y of [70, 128, 186]) d.add(spike(d, [[200, y - 14], [236, y], [200, y + 14]], T.gold, 7)); return d.svg(); };
A[1] = () => { const d = doc(); d.add(cape(d, tint('cloth', '#c8394a')), ring(X, Y, 84, GOLD, 6)); // Super Cape
  d.add(d.part('M88 128 L128 76 L188 128 L128 180 Z', T.gold, { sharp: true }), d.part('M112 128 L132 104 L160 128 L132 152 Z', T.black, { sharp: true, sw: 6 })); return d.svg(); };
A[7] = () => { const d = doc(); d.add(d.part(rrect(48, 40, 160, 176, 50), tint('leaf', '#4f8a7e'))); // Troll Cape
  for (const s of [-1, 1]) d.add(d.part(`M${X + s * 40} 80 C${X + s * 70} 110 ${X + s * 70} 146 ${X + s * 40} 176`, T.gold, { sw: 0 }), d.line(`M${X + s * 40} 80 C${X + s * 70} 110 ${X + s * 70} 146 ${X + s * 40} 176`, OUT, 22), d.line(`M${X + s * 40} 80 C${X + s * 70} 110 ${X + s * 70} 146 ${X + s * 40} 176`, '#f0883a', 12));
  d.add(d.part(circ(X, Y, 18), T.gold, { sw: 7 })); return d.svg(); };
A[14] = () => { const d = doc(); // Thorns: two sharp curved thorns
  d.add(d.part('M150 120 C120 110 104 80 124 30 C134 70 150 90 178 100 Z', T.cream, { sharp: true }));
  d.add(flipY(d.part('M150 120 C120 110 104 80 124 30 C134 70 150 90 178 100 Z', T.cream, { sharp: true }))); return d.svg(); };
A[15] = () => { const d = doc(); // Blockades: wooden barricade with sharp gold points
  d.add(d.part('M60 40 L200 128 L60 216', 'dwood', { sw: 0 }), d.line('M60 40 L200 128 L60 216 M80 128 L200 128', OUT, 24), d.line('M60 40 L200 128 L60 216 M80 128 L200 128', '#7c5534', 14));
  for (const [x, y] of [[60, 40], [60, 216], [80, 128]]) d.add(spike(d, [[x + 10, y - 12], [x - 24, y], [x + 10, y + 12]], T.gold, 6));
  d.add(d.part(circ(200, 128, 14), T.gold, { sw: 7 })); return d.svg(); };
A[20] = () => { const d = doc(); // Devils Tail: red tail, sharp arrow tip
  const p = 'M236 140 C200 150 170 170 140 150 C110 130 90 120 60 130';
  d.add(d.line(p, OUT, 30), d.line(p, '#c8394a', 18), spike(d, [[66, 108], [16, 120], [66, 152]], tint('cloth', '#c8394a'), 8)); return d.svg(); };
A[16] = () => { const d = doc(); // Sawblade
  const pts = []; for (let i = 0; i < 32; i++) { const a = i * Math.PI / 16, r = i % 2 ? 80 : 98; pts.push([X + r * Math.cos(a), Y + r * Math.sin(a)]); }
  d.add(d.part(polyD(pts), 'steel', { sharp: true }), d.part(circ(X, Y, 64), T.shell, { sw: 8 }), ring(X, Y, 40, GOLD, 8), d.part(circ(X, Y, 14), T.black, { sw: 6 })); return d.svg(); };
function wings(f1, f2, edge, sharp) { const d = doc();
  const one = (m) => { let s = ''; for (let i = 0; i < 4; i++) { const y = 112 - i * 22, x = 150 - i * 8; s += d.part(sharp ? `M${x} ${y + 10} C${x + 20} ${y - 30} ${x + 30} ${y - 50} ${x + 46} ${y - 70} C${x + 40} ${y - 30} ${x + 30} ${y} ${x + 20} ${y + 14} Z` : `M${x} ${y + 10} C${x + 4} ${y - 30} ${x + 30} ${y - 50} ${x + 50} ${y - 58} C${x + 48} ${y - 26} ${x + 34} ${y} ${x + 20} ${y + 14} Z`, i % 2 ? f2 : m, { sharp }); } return s; };
  const w = one(f1) + d.part(rrect(140, 104, 40, 24, 12), edge, { sw: 7 });
  d.add(w, flipY(w)); return d.svg(); }
A[13] = () => wings(tint('wool', '#f6f4ef'), tint('wool', '#e6e2d6'), T.gold, false); // Angel Wings
A[19] = () => wings(tint('fur', '#2f3238'), tint('fur', '#3c4047'), T.gold, true); // Shadow Wings
A[18] = () => wings(tint('cloth', '#a8242f'), tint('cloth', '#c8394a'), T.black, true); // Blood Wings
A[21] = () => wings(T.shell, 'steel', T.gold, true); // Corrupt X Wings

module.exports = function accessories() { const out = {}; for (let i = 1; i <= 21; i++) out['accessories/access_' + i + '.png'] = A[i](); return out; };
