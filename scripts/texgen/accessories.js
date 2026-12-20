'use strict';
// Accessories (capes, tails, wings): drawn behind the player, the right side
// of the picture toward the player. Same layout as the game's.
const K = require('./kit');
const { Doc, T, GOLD, OUT, tint, sh, polyD, circ, ell, rrect, star, ngon, blob, smooth, G, spike, eye, ring, band, clip } = K;
// The game's accessory pictures are 200 x 200 and it draws them as they are,
// so every shape keeps the game's own place and size on that canvas.
const X = 100, Y = 100;
const A = {};
const doc = () => new Doc(200, 200);
const flipY = (s) => `<g transform="translate(0 200) scale(1 -1)">${s}</g>`;
const SW = { sw: 8 };
const cape = (d, m, r = 80) => d.part(circ(X, Y, r), m, SW);
const ringS = (r, c, w = 6) => `<path d="${circ(X, Y, r)}" fill="none" stroke="${OUT}" stroke-width="${w + 8}"/><path d="${circ(X, Y, r)}" fill="none" stroke="${c}" stroke-width="${w}"/>`;

A[12] = () => { const d = doc(); d.add(d.part(circ(X, Y, 48), tint('snow', '#f4f8fc'), SW), d.flat(ell(X - 16, Y - 16, 12, 8), '#ffffff')); return d.svg(); }; // Snowball
A[9] = () => { const d = doc(); d.add(d.part(blob(X, Y, 80, 14, 0.06, 4), 'dleaf', SW)); // Tree Cape
  for (const [x, y, r, s] of [[76, 76, 30, 3], [126, 80, 30, 6], [100, 126, 34, 9]]) d.add(d.part(blob(x, y, r, 9, 0.12, s), 'leaf', { sw: 6 }));
  return d.svg(); };
A[10] = () => { const d = doc(); d.add(d.part(blob(X, Y, 80, 9, 0.06, 11), 'stone', SW), d.part(blob(X - 8, Y - 10, 38, 8, 0.14, 7), tint('stone', '#b1b5bc'), { sw: 6 })); return d.svg(); }; // Stone Cape
A[3] = () => { const d = doc(); d.add(d.part(blob(X, Y, 80, 16, 0.025, 2), tint('wood', '#c99a63'), SW)); // Cookie Cape
  for (const [x, y, r] of [[72, 72, 10], [124, 66, 9], [94, 108, 11], [138, 118, 10], [66, 132, 9], [110, 150, 8]]) d.add(d.part(blob(x, y, r, 7, 0.2, x), tint('wood', '#4a2f1d'), { sw: 4, shade: 2 }));
  return d.svg(); };
A[8] = () => { const d = doc(); const b = circ(X, Y, 80); d.add(cape(d, tint('wool', '#fbf7ee'))); // Cow Cape
  d.add(clip(d, b, d.flat(blob(66, 66, 30, 9, 0.2, 5), '#2b2b2e') + d.flat(blob(138, 108, 28, 8, 0.25, 9), '#2b2b2e') + d.flat(blob(78, 148, 22, 8, 0.25, 4), '#2b2b2e')), d.line(b, OUT, 8)); return d.svg(); };
A[11] = () => { const d = doc(); // Monkey Tail: straight to the right, a curl at the lower left (like the game's)
  const p = 'M172 90 L120 90 C80 90 50 112 50 146 C50 172 72 186 94 184 C114 182 124 166 120 150 C116 136 100 132 92 142';
  d.add(d.line(p, OUT, 26), d.line(p, '#8a6440', 15), d.line(p, sh('#8a6440', 0.22), 4, 0.7)); return d.svg(); };
A[17] = () => { const d = doc(); // Apple Basket: a round basket, flat side toward the player (like the game's)
  const b = 'M168 8 L168 192 L100 192 C46 192 8 152 8 100 C8 48 46 8 100 8 Z'; d.add(d.part(b, tint('straw', '#b98a4e'), SW));
  d.add(clip(d, b, d.line('M8 58 L192 58 M8 100 L192 100 M8 142 L192 142', sh('#b98a4e', -0.25), 5)), d.line(b, OUT, 8));
  for (const [x, y] of [[70, 64], [124, 60], [100, 104], [58, 128], [132, 140], [92, 154]]) d.add(d.part(circ(x, y, 24), tint('skin', '#e0353f'), { sw: 6 }), d.part(ell(x + 6, y - 22, 8, 4), 'leaf', { sw: 4 }));
  return d.svg(); };
A[6] = () => { const d = doc(); d.add(cape(d, tint('cloth', '#3f6fa8'))); // Winter Cape: snowflake
  for (let i = 0; i < 3; i++) d.add(G(`rotate(${i * 60} 100 100)`, d.line('M100 42 L100 158 M88 54 L100 66 L112 54 M88 146 L100 134 L112 146', '#f4f8fc', 9)));
  d.add(ringS(76, GOLD, 4)); return d.svg(); };
A[4] = () => { const d = doc(); // Skull Cape
  d.add(cape(d, T.shell));
  d.add(d.part('M100 34 C142 34 166 62 166 96 C166 120 152 136 138 142 L138 162 L62 162 L62 142 C48 136 34 120 34 96 C34 62 58 34 100 34 Z', tint('bone', '#efe9dc'), { sw: 7 }));
  for (const s of [-1, 1]) d.add(d.part(ell(X + s * 28, 96, 17, 20), T.black, { sw: 5 }), d.flat(circ(X + s * 28, 96, 5), GOLD));
  d.add(d.part(polyD([[X, 116], [X + 9, 132], [X - 9, 132]]), T.black, { sw: 4, sharp: true }), d.line('M78 150 L78 162 M93 150 L93 162 M108 150 L108 162 M123 150 L123 162', OUT, 4)); return d.svg(); };
A[5] = () => { const d = doc(); d.add(cape(d, T.shell)); // Dash Cape: gold arrows
  for (const x of [52, 100]) d.add(d.part(`M${x} 64 L${x + 44} 100 L${x} 136 Z`, T.gold, { sharp: true, sw: 7 })); return d.svg(); };
A[2] = () => { const d = doc(); d.add(cape(d, tint('leaf', '#2f5a3c'))); // Dragon Cape: gold scales
  for (const [x, y] of [[72, 70], [120, 64], [96, 104], [140, 110], [70, 140], [118, 148]]) d.add(d.part(`M${x - 14} ${y + 7} Q${x} ${y - 18} ${x + 14} ${y + 7} Q${x} ${y} ${x - 14} ${y + 7} Z`, T.gold, { sw: 4, sharp: true, shade: 2 }));
  return d.svg(); };
A[1] = () => { const d = doc(); d.add(cape(d, tint('cloth', '#c8394a')), ringS(76, GOLD, 4)); // Super Cape
  d.add(d.part('M64 100 L100 56 L150 100 L100 144 Z', T.gold, { sharp: true, sw: 7 }), d.part('M84 100 L102 80 L126 100 L102 120 Z', T.black, { sharp: true, sw: 5 })); return d.svg(); };
A[7] = () => { const d = doc(); d.add(d.part(rrect(20, 20, 160, 160, 40), tint('leaf', '#4f8a7e'), SW)); // Troll Cape
  for (const s of [-1, 1]) { const p = `M${X + s * 34} 58 C${X + s * 60} 84 ${X + s * 60} 116 ${X + s * 34} 142`; d.add(d.line(p, OUT, 20), d.line(p, '#f0883a', 11)); }
  d.add(d.part(circ(X, Y, 16), T.gold, { sw: 6 })); return d.svg(); };
A[14] = () => { const d = doc(); // Thorns: two sharp horns, bases to the right, tips out top and bottom
  const t = d.part('M140 84 C120 92 96 86 82 64 C70 46 64 24 62 6 C78 26 92 44 112 54 C128 62 140 66 140 84 Z', T.cream, { sharp: true, sw: 7 });
  d.add(t, flipY(t)); return d.svg(); };
A[15] = () => { const d = doc(); // Blockades: wooden barricade pointing right, sharp gold tips
  const p = 'M26 24 L178 100 L26 176 M16 100 L178 100 M56 40 L56 160';
  d.add(d.line(p, OUT, 22), d.line(p, '#7c5534', 12));
  for (const [x, y] of [[26, 24], [26, 176], [16, 100]]) d.add(spike(d, [[x + 12, y - 11], [x - 12, y], [x + 12, y + 11]], T.gold, 5));
  return d.svg(); };
A[20] = () => { const d = doc(); // Devils Tail: from the right, dips, then up to a sharp arrow at the top left
  const p = 'M194 100 C150 96 122 120 102 140 C86 156 64 150 62 128 C60 106 64 84 70 62';
  d.add(d.line(p, OUT, 30), d.line(p, '#c8394a', 18), spike(d, [[30, 76], [88, 24], [12, 42]], tint('cloth', '#c8394a'), 7)); return d.svg(); };
A[16] = () => { const d = doc(); // Sawblade
  const pts = []; for (let i = 0; i < 32; i++) { const a = i * Math.PI / 16, r = i % 2 ? 70 : 86; pts.push([X + r * Math.cos(a), Y + r * Math.sin(a)]); }
  d.add(d.part(polyD(pts), 'steel', { sharp: true, sw: 7 }), d.part(circ(X, Y, 56), T.shell, { sw: 7 }), ringS(34, GOLD, 6), d.part(circ(X, Y, 12), T.black, { sw: 5 })); return d.svg(); };
// wings: flat side to the left, feathers fanning right, one up and one down (the game's layout)
// the game's angel and shadow wings have the straight side toward the player
const mir = (svg) => svg.replace(/(<svg[^>]*>)([\s\S]*)(<\/svg>)/, (m, a, b, c) => `${a}<g transform="translate(200 0) scale(-1 1)">${b}</g>${c}`);
function wings(f1, f2, x0, x1, sharp) { const d = doc(), w = x1 - x0;
  const top = sharp
    ? `M${x0} 96 L${x0} 8 C${x0 + w * 0.7} 20 ${x1} 50 ${x1} 74 L${x0 + w * 0.72} 70 L${x1 - 2} 90 Z`
    : `M${x0 + w * 0.5} 96 C${x0 + w * 0.2} 90 ${x0 + w * 0.25} 70 ${x0 + w * 0.4} 60 C${x0} 40 ${x0} 20 ${x0 + 4} 8 C${x0 + w * 0.5} 14 ${x1} 34 ${x1} 64 C${x1} 82 ${x0 + w * 0.8} 96 ${x0 + w * 0.5} 96 Z`;
  let s = d.part(top, f1, { sharp, sw: 7 });
  for (let i = 1; i < 4; i++) s += d.line(sharp ? `M${x0 + 6} ${8 + i * 18} L${x1 - 10} ${40 + i * 12}` : `M${x0 + w * 0.45} ${20 + i * 18} C${x0 + w * 0.7} ${30 + i * 16} ${x1 - 10} ${50 + i * 10} ${x1 - 6} ${56 + i * 8}`, sh(K.c0(f2), -0.15), 4);
  d.add(s, flipY(s)); return d.svg(); }
A[13] = () => mir(wings(tint('wool', '#f6f4ef'), tint('wool', '#d9d4c6'), 57, 143, false)); // Angel Wings
A[19] = () => mir(wings(tint('fur', '#2f3238'), tint('fur', '#4a4f57'), 56, 143, false)); // Shadow Wings
A[18] = () => wings(tint('cloth', '#a8242f'), tint('cloth', '#e2a0a6'), 68, 130, false); // Blood Wings
A[21] = () => wings(T.shell, T.gold, 72, 128, true); // Corrupt X Wings


// soft feathered wings like the game's: each wing runs straight out to the side
// (up and down in the picture), feathers scalloped on the back edge
function featherWings(f1, f2, x0, x1) { const d = doc(), w = x1 - x0, X0 = (t) => (x0 + w * t).toFixed(1);
  const top = `M${X0(0.62)} 98 C${X0(0.35)} 80 ${X0(0.05)} 46 ${X0(0)} 16 C${X0(0)} 6 ${X0(0.2)} 4 ${X0(0.35)} 8 C${X0(0.55)} 2 ${X0(0.8)} 4 ${X0(0.92)} 14 C${X0(1.04)} 22 ${X0(1.04)} 34 ${X0(0.94)} 40 C${X0(1.04)} 48 ${X0(1.02)} 62 ${X0(0.9)} 66 C${X0(0.98)} 76 ${X0(0.92)} 90 ${X0(0.8)} 92 C${X0(0.74)} 98 ${X0(0.68)} 100 ${X0(0.62)} 98 Z`;
  let s = d.part(top, f1, { sw: 7 });
  for (const [a, b] of [[0.3, 20], [0.45, 44], [0.58, 68]]) s += d.line(`M${X0(a)} ${b} C${X0(a + 0.15)} ${b - 2} ${X0(0.75)} ${b - 4} ${X0(0.88)} ${b - 2}`, sh(K.c0(f2), -0.15), 4);
  d.add(s, flipY(s)); return d.svg(); }
A[13] = () => featherWings(tint('wool', '#f6f4ef'), tint('wool', '#d9d4c6'), 57, 143); // Angel Wings
A[19] = () => featherWings(tint('fur', '#2f3238'), tint('fur', '#4a4f57'), 56, 143); // Shadow Wings
A[18] = () => featherWings(tint('cloth', '#a8242f'), tint('cloth', '#e2a0a6'), 68, 130); // Blood Wings
module.exports = function accessories() { const out = {}; for (let i = 1; i <= 21; i++) out['accessories/access_' + i + '.png'] = A[i](); return out; };
