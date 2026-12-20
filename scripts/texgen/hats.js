'use strict';
// Hats, seen from above like the game's (front = top of the picture, the
// head is the circle of radius ~75 in the middle). Gear is black and gold;
// animal heads keep their own cute colours.
const K = require('./kit');
const { Doc, T, GOLD, OUT, tint, sh, polyD, circ, ell, rrect, star, ngon, smooth, blob, mirrorX, G, spike, eye, ring, band, clip } = K;
const X = 128, Y = 128;
const H = {};
const doc = () => new Doc(256, 256);
const dome = (d, r = 86, m = T.shell, o) => d.part(circ(X, Y, r), m, o);
const horn = (d, path, m = T.cream) => d.part(path, m, { sharp: true });
const both = (s) => s + mirrorX(s, 256);

// ---------- animal heads (snout to the front) ----------
function animal(d, o) {
  if (o.back) d.add(o.back);
  d.add(d.part(o.head || circ(X, Y + 4, 84), o.fur));
  if (o.marks) d.add(clip(d, o.head || circ(X, Y + 4, 84), o.marks));
  if (o.snout !== null) d.add(d.part(ell(X, Y - 58, o.sw || 44, o.sh || 30), o.snout || tint('skin', '#f2a7a0')));
  if (o.nose) d.add(o.nose); else if (o.snout !== null) for (const s of [-1, 1]) d.add(d.flat(ell(X + s * 15, Y - 58, 6, 9), OUT));
  for (const s of [-1, 1]) d.add(eye(d, X + s * 34, Y - 12, o.er || 10));
  if (o.front) d.add(o.front);
  return d.svg();
}
const ear = (d, x, y, rx, ry, m, inner, rot = 0) => G(`rotate(${rot} ${x} ${y})`, d.part(ell(x, y, rx, ry), m) + (inner ? d.flat(ell(x, y, rx * 0.55, ry * 0.55), inner) : ''));
H[28] = () => { const d = doc(); // Moo Head
  return animal(d, { fur: tint('wool', '#fbf7ee'),
    back: both(horn(d, 'M74 100 C48 94 30 72 30 36 C46 58 64 66 94 72 Z')) + both(ear(d, 44, 128, 28, 16, tint('wool', '#e8dcc6'), '#f2a7a0')),
    marks: d.flat('M40 70 C90 60 120 100 104 132 C90 160 50 150 40 136 Z', '#5b4636') + d.flat('M156 52 C196 54 226 84 226 116 C200 128 168 112 156 88 Z', '#5b4636'),
    sw: 50, sh: 32 }); };
H[29] = () => { const d = doc(); // Pig Head
  return animal(d, { fur: tint('skin', '#f4b6bd'), back: both(G('rotate(-20 70 70)', d.part('M44 96 L60 40 L104 74 Z', tint('skin', '#ef9fa9')))),
    snout: tint('skin', '#ef8f9c'), nose: both(d.flat(ell(X - 14, Y - 58, 7, 10), '#a8505d')) }); };
H[30] = () => { const d = doc(); // Fluff Head (sheep)
  return animal(d, { fur: tint('wool', '#f6f1e4'), head: blob(X, Y + 4, 88, 14, 0.07, 3), back: both(ear(d, 42, 120, 26, 14, tint('skin', '#3d3b3b'), null, -20)),
    snout: tint('skin', '#3d3b3b'), sw: 38, sh: 30, nose: both(d.flat(ell(X - 12, Y - 60, 5, 7), '#f2a7a0')) }); };
H[36] = () => { const d = doc(); // Pandou Head
  return animal(d, { fur: tint('wool', '#f6f4ef'), back: both(d.part(circ(62, 168, 26), tint('fur', '#2b2b2e'))),
    marks: both(G('rotate(-25 94 116)', d.flat(ell(94, 116, 22, 30), '#2b2b2e'))), snout: tint('wool', '#ffffff'), sw: 34, sh: 26,
    nose: d.flat(ell(X, Y - 64, 12, 8), OUT) }); };
H[37] = () => { const d = doc(); // Bear Head
  return animal(d, { fur: tint('fur', '#8a6440'), back: both(d.part(circ(58, 168, 24), tint('fur', '#7a5636')) + d.flat(circ(58, 168, 12), '#c99a6a')),
    snout: tint('fur', '#c99a6a'), sw: 36, sh: 28, nose: d.flat(ell(X, Y - 66, 12, 8), OUT) }); };
H[38] = () => { const d = doc(); // Monkey Head
  return animal(d, { fur: tint('fur', '#8a6440'), back: both(d.part(circ(46, 128, 26), tint('fur', '#8a6440')) + d.flat(circ(46, 128, 14), '#e6c08f')),
    marks: d.flat(ell(X, Y - 30, 60, 50), '#e6c08f'), snout: tint('skin', '#e6c08f'), sw: 40, sh: 26 }); };
H[44] = () => { const d = doc(); // Polar Head
  return animal(d, { fur: tint('wool', '#f4f7fb'), back: both(d.part(circ(58, 168, 24), tint('wool', '#e6ecf3')) + d.flat(circ(58, 168, 11), '#cfd8e3')),
    snout: tint('wool', '#ffffff'), sw: 36, sh: 28, nose: d.flat(ell(X, Y - 66, 12, 8), OUT) }); };
H[31] = () => { const d = doc(); // Flipper Hat: a cute orange fish
  d.add(both(d.part('M62 150 C30 150 14 176 18 206 C42 196 64 182 80 164 Z', tint('cloth', '#f0883a'))));
  d.add(d.part('M128 214 C150 214 170 232 168 252 L88 252 C86 232 106 214 128 214 Z', tint('cloth', '#e07428')));
  d.add(d.part(blob(X, Y, 86, 12, 0.04, 2), tint('cloth', '#f59a4a')), band(d, 'M70 150 Q128 176 186 150', GOLD, 8));
  for (const s of [-1, 1]) d.add(eye(d, X + s * 32, Y - 30, 12));
  d.add(d.line('M110 78 Q128 90 146 78', OUT, 7));
  return d.svg(); };
H[57] = () => { const d = doc(); // Pumpkin: carved, spooky
  for (const [x, rx] of [[78, 52], [178, 52], [128, 62]]) d.add(d.part(ell(x, Y + 6, rx, 84), tint('cloth', x === 128 ? '#f08a24' : '#e07818')));
  d.add(d.part('M120 22 C120 8 132 4 140 10 L136 32 L120 32 Z', 'dwood', { sw: 7 }));
  for (const s of [-1, 1]) d.add(d.part(polyD([[X + s * 14, Y - 6], [X + s * 52, Y - 18], [X + s * 34, Y + 14]]), T.gold, { sw: 6, sharp: true, shade: 2 }));
  d.add(d.part('M70 150 L92 160 L104 146 L118 162 L128 148 L138 162 L152 146 L164 160 L186 150 C176 190 80 190 70 150 Z', T.gold, { sw: 6, sharp: true, shade: 2 }));
  return d.svg(); };

// ---------- caps and hats ----------
function cap(d, m, brim = T.black, trim = GOLD) { // a round cap with a brim to the front
  d.add(d.part('M58 96 C70 40 186 40 198 96 C178 82 78 82 58 96 Z', brim));
  d.add(dome(d, 78, m), band(d, 'M60 104 C90 86 166 86 196 104', trim, 7));
}
H[51] = () => { const d = doc(); cap(d, tint('wool', '#fbf7ee')); // Moo Cap
  d.add(clip(d, circ(X, Y, 78), d.flat(blob(96, 150, 30, 9, 0.2, 5), '#2b2b2e') + d.flat(blob(166, 130, 24, 8, 0.25, 9), '#2b2b2e') + d.flat(blob(130, 196, 18, 8, 0.25, 4), '#2b2b2e')), d.line(circ(X, Y, 78), OUT, 10));
  d.add(band(d, 'M60 104 C90 86 166 86 196 104', GOLD, 7), d.part(circ(X, Y + 10, 12), T.gold, { sw: 6, shade: 2 })); return d.svg(); };
H[50] = () => { const d = doc(); cap(d, tint('cloth', '#d83a40')); // Apple Cap
  d.add(d.part('M124 136 C122 118 126 104 134 96', 'dwood', { sw: 9 }), d.part('M134 112 C150 94 176 94 184 104 C170 118 150 122 134 112 Z', 'leaf', { sw: 7 })); return d.svg(); };
H[1] = () => { const d = doc(); cap(d, T.shell); // Marksman Cap
  d.add(ring(X, Y + 4, 34, GOLD, 8), d.part(circ(X, Y + 4, 20), tint('diamond', '#9fd8ff'), { sw: 6, shade: 3 })); return d.svg(); };
H[2] = () => { const d = doc(); // Straw Hat
  d.add(d.part(circ(X, Y, 116), 'straw'), d.line(circ(X, Y, 96), sh('#e8c66a', -0.25), 5), d.part(circ(X, Y, 64), tint('straw', '#f0d27c')));
  d.add(ring(X, Y, 64, '#2b2e33', 10)); return d.svg(); };
function brimHat(d, brimM, crownM, bandC = GOLD, brimR = 112, crown = 62) {
  d.add(d.part(ell(X, Y, brimR, brimR * 0.9), brimM), d.part(ell(X, Y, crown, crown * 1.05), crownM), ring(X, Y, crown - 2, bandC, 9));
}
H[4] = () => { const d = doc(); brimHat(d, T.black, T.shell); d.add(d.line('M128 70 L128 186', sh('#2f343c', -0.3), 8)); return d.svg(); }; // Ranger Hat
H[5] = () => { const d = doc(); brimHat(d, tint('leather', '#7a4f2e'), tint('leather', '#8f6038'), GOLD, 116, 60); // Cowboy Hat
  d.add(d.line('M128 76 C116 110 116 146 128 180', sh('#8f6038', -0.3), 8)); return d.svg(); };
H[18] = () => { const d = doc(); brimHat(d, tint('cloth', '#c9ad78'), tint('cloth', '#d9bd86'), '#2b2e33', 108, 70); return d.svg(); }; // Explorer Hat
H[32] = () => { const d = doc(); brimHat(d, T.black, T.shell, GOLD, 114, 60); // Musketeer Hat: gold feather
  d.add(d.part('M150 70 C200 60 236 100 232 170 C214 130 188 104 150 92 Z', T.gold, { sharp: true }), d.line('M154 80 C196 86 220 120 228 158', sh(GOLD, -0.35), 4)); return d.svg(); };
H[35] = () => { const d = doc(); d.add(d.part(circ(X, Y, 58), tint('cloth', '#c8394a')), d.part(circ(X, Y, 38), tint('cloth', '#b02f40'), { sw: 6 })); // Fez Hat
  d.add(d.line('M128 128 C150 140 168 170 166 200', OUT, 14), d.line('M128 128 C150 140 168 170 166 200', GOLD, 7), d.part(circ(166, 204, 12), T.gold, { sw: 6, shade: 2 })); return d.svg(); };
H[15] = () => { const d = doc(); // Winter Cap
  d.add(dome(d, 82, T.shell), d.part('M44 150 C70 196 186 196 212 150 C214 176 190 212 128 212 C66 212 42 176 44 150 Z', tint('wool', '#f4f0e6')));
  for (const a of [-50, -25, 0, 25, 50]) d.add(G(`rotate(${a} 128 128)`, d.line('M128 52 L128 96', sh('#2f343c', 0.25), 6)));
  d.add(d.part(blob(X, Y - 6, 22, 9, 0.12, 6), T.gold, { sw: 7 })); return d.svg(); };
H[8] = () => { const d = doc(); // Bummle Hat (bee)
  d.add(both(d.part(ell(66, 170, 34, 20), tint('diamond', '#d9efff'), { sw: 7 })));
  const b = circ(X, Y, 80); d.add(d.part(b, T.gold), clip(d, b, d.line('M30 112 L226 112 M30 160 L226 160', '#25282d', 22)), d.line(b, OUT, 10));
  d.add(both(d.line('M112 56 C104 36 92 26 80 22', OUT, 7) + d.part(circ(78, 22, 9), T.black, { sw: 6 }))); return d.svg(); };
H[9] = () => { const d = doc(); // Miners Helmet
  d.add(dome(d, 84, T.shell), band(d, 'M50 150 C80 176 176 176 206 150', GOLD, 9));
  d.add(d.part(rrect(98, 34, 60, 40, 14), T.black), d.part(circ(X, 54, 16), tint('gold', '#ffe27a'), { sw: 6, shade: 3 })); return d.svg(); };
H[59] = () => { const d = doc(); // Scout Hat: goggles
  d.add(dome(d, 82, tint('leather', '#5a4030')), band(d, 'M48 100 C80 80 176 80 208 100', '#2b2e33', 12));
  for (const s of [-1, 1]) d.add(d.part(circ(X + s * 30, 92, 22), T.gold, { sw: 8 }), d.part(circ(X + s * 30, 92, 12), tint('diamond', '#9fd8ff'), { sw: 5, shade: 2 })); return d.svg(); };
H[10] = () => { const d = doc(); // Bush Gear
  d.add(d.part(blob(X, Y, 112, 16, 0.08, 7), 'dleaf'));
  for (const [x, y, r, s] of [[90, 90, 46, 3], [168, 92, 44, 6], [92, 168, 44, 9], [166, 166, 46, 2], [128, 128, 50, 5]]) d.add(d.part(blob(x, y, r, 10, 0.12, s), 'leaf', { sw: 8 }));
  for (const [x, y] of [[86, 96], [170, 104], [120, 172], [176, 168], [132, 116]]) d.add(d.part(circ(x, y, 9), tint('ruby', '#d8303e'), { sw: 5, shade: 2 }));
  return d.svg(); };
H[48] = () => { const d = doc(); d.add(ring(X, Y, 44, GOLD, 16)); return d.svg(); }; // Halo
H[12] = () => { const d = doc(); d.add(dome(d, 84, T.shell)); // Booster Hat
  d.add(d.part('M128 58 L174 110 L146 110 L146 176 L110 176 L110 110 L82 110 Z', T.gold, { sharp: true })); return d.svg(); };
H[43] = () => { const d = doc(); d.add(dome(d, 84, T.shell), ring(X, Y, 64, '#3c424b', 8)); // Blitz Hat
  d.add(d.part('M140 50 L96 136 L124 136 L108 206 L164 112 L134 112 L154 50 Z', T.gold, { sharp: true })); return d.svg(); };
H[13] = () => { const d = doc(); d.add(dome(d, 84, T.shell), ring(X, Y, 50, GOLD, 9)); // Medic Gear
  d.add(d.part(circ(X, Y, 40), tint('wool', '#f6f4ef'), { sw: 7 }), d.part('M118 102 H138 V118 H154 V138 H138 V154 H118 V138 H102 V118 H118 Z', tint('cloth', '#d8303e'), { sw: 6 }));
  return d.svg(); };
H[23] = () => { const d = doc(); d.add(dome(d, 84, T.shell)); // Anti Venom Gear: gas mask
  d.add(d.part(rrect(84, 52, 88, 58, 26), T.shell2));
  for (const s of [-1, 1]) d.add(d.part(circ(X + s * 50, 82, 22), T.gold, { sw: 8 }), d.part(circ(X + s * 50, 82, 9), T.black, { sw: 5 }));
  d.add(d.part(circ(X, 80, 14), tint('emerald', '#5fcf7a'), { sw: 6, shade: 2 })); return d.svg(); };
H[22] = () => { const d = doc(); d.add(dome(d, 84, T.shell)); // Emp Helmet: gold crest to the front
  d.add(d.part('M112 40 C112 26 144 26 144 40 L140 200 C140 210 116 210 116 200 Z', T.gold), d.line('M128 44 L128 196', sh(GOLD, -0.35), 5));
  d.add(d.part('M118 40 C110 20 128 2 128 2 C128 2 146 20 138 40 Z', tint('cloth', '#c8394a'), { sharp: true, sw: 7 })); return d.svg(); };
H[21] = () => { const d = doc(); // Plague Mask: long beak to the front
  d.add(d.part(circ(X, Y + 10, 82), T.black));
  d.add(d.part('M96 110 C100 70 116 30 128 6 C140 30 156 70 160 110 C148 124 108 124 96 110 Z', tint('leather', '#3c3430'), { sharp: true }));
  d.add(band(d, 'M100 98 C116 106 140 106 156 98', GOLD, 7));
  for (const s of [-1, 1]) d.add(d.part(circ(X + s * 44, 112, 16), T.gold, { sw: 7 }), d.part(circ(X + s * 44, 112, 8), tint('ruby', '#d8303e'), { sw: 4, shade: 2 }));
  return d.svg(); };
H[26] = () => { const d = doc(); // Barbarian Armor: big sideways horns
  d.add(both(horn(d, 'M62 120 C30 114 12 86 16 40 C30 72 50 90 80 96 Z')));
  d.add(dome(d, 80, T.shell), band(d, 'M48 128 C80 100 176 100 208 128', GOLD, 10), d.part(ngon(X, Y + 18, 26, 6), T.shell2, { sw: 8 })); return d.svg(); };
H[46] = () => { const d = doc(); // Bull Mask: angry bull face, sharp horns, gold nose ring
  d.add(both(horn(d, 'M70 104 C40 96 22 70 22 26 C38 56 58 70 92 74 Z')));
  d.add(d.part(blob(X, Y + 6, 82, 12, 0.04, 8), tint('fur', '#6b4630')), d.part(ell(X, Y - 54, 48, 32), tint('fur', '#a3785a')));
  for (const s of [-1, 1]) d.add(d.flat(ell(X + s * 16, Y - 54, 6, 9), OUT), K.angryEye(d, X, Y - 10, s, 34));
  d.add(`<path d="M106 82 A22 22 0 0 0 150 82" fill="none" stroke="${OUT}" stroke-width="14"/><path d="M106 82 A22 22 0 0 0 150 82" fill="none" stroke="${GOLD}" stroke-width="7"/>`); return d.svg(); };
H[40] = () => { const d = doc(); // Tank Gear: heavy helmet, sharp tusks
  d.add(both(horn(d, 'M88 90 C70 70 66 44 76 18 C86 44 98 60 112 70 Z')));
  d.add(d.part(rrect(40, 44, 176, 172, 70), T.shell), d.part(rrect(70, 70, 116, 34, 14), T.black, { sw: 8 }), d.flat(rrect(82, 82, 92, 10, 5), GOLD));
  for (const [x, y] of [[64, 150], [192, 150], [96, 196], [160, 196]]) d.add(d.part(circ(x, y, 8), T.gold, { sw: 5, shade: 2 })); return d.svg(); };
H[60] = () => { const d = doc(); // Frost Helm: ice spikes
  for (let i = 0; i < 7; i++) { const a = -Math.PI / 2 + (i - 3) * 0.42; d.add(spike(d, [[X + 74 * Math.cos(a - 0.14), Y + 74 * Math.sin(a - 0.14)], [X + 116 * Math.cos(a), Y + 116 * Math.sin(a)], [X + 74 * Math.cos(a + 0.14), Y + 74 * Math.sin(a + 0.14)]], tint('diamond', '#bfe6ff'), 7)); }
  d.add(dome(d, 82, tint('diamond', '#8fc8ef')), ring(X, Y, 58, GOLD, 9), d.part(circ(X, Y, 36), tint('diamond', '#d6f0ff'), { sw: 7 })); return d.svg(); };
H[61] = () => { const d = doc(); // Crab Shell
  for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5; d.add(spike(d, [[X + 76 * Math.cos(a - 0.16), Y + 76 * Math.sin(a - 0.16)], [X + 104 * Math.cos(a), Y + 104 * Math.sin(a)], [X + 76 * Math.cos(a + 0.16), Y + 76 * Math.sin(a + 0.16)]], tint('cloth', '#b8303a'), 7)); }
  d.add(dome(d, 84, tint('cloth', '#d8423f')), d.part(circ(X, Y, 50), tint('cloth', '#e8625a'), { sw: 7 }));
  for (const [x, y] of [[106, 104], [152, 112], [122, 156]]) d.add(d.flat(circ(x, y, 8), '#b8303a')); return d.svg(); };
H[42] = () => { const d = doc(); // Enigma Hat: dark hood, glowing gold eyes
  d.add(d.part('M128 18 C196 30 220 90 214 150 C206 206 170 230 128 230 C86 230 50 206 42 150 C36 90 60 30 128 18 Z', tint('cloth', '#2b2440')));
  d.add(d.part(ell(X, Y - 18, 54, 42), T.black, { sw: 8 }));
  for (const s of [-1, 1]) d.add(d.part(ell(X + s * 22, Y - 22, 11, 7), T.gold, { sw: 4, shade: 1 }));
  d.add(band(d, 'M50 170 C90 200 166 200 206 170', GOLD, 7)); return d.svg(); };
H[49] = () => { const d = doc(); // Bob XIII Hat: a cog crown
  const pts = []; for (let i = 0; i < 24; i++) { const a = i * Math.PI / 12, r = i % 2 ? 84 : 100; pts.push([X + r * Math.cos(a), Y + r * Math.sin(a)]); }
  d.add(d.part(polyD(pts), T.shell), d.part(circ(X, Y, 64), T.shell2, { sw: 8 }), d.part(rrect(80, 108, 96, 40, 12), T.gold, { sw: 7 }));
  d.add(d.line('M96 116 L96 140 M108 116 L108 140 M118 116 L132 140 M132 116 L118 140 M144 116 L144 140 M156 116 L156 140', OUT, 5)); return d.svg(); };
H[45] = () => { const d = doc(); // Shame!: a black-and-gold striped cone, seen from the top
  const b = circ(X, Y, 84); let s = '';
  for (let i = 0; i < 12; i += 2) s += d.flat(polyD([[X, Y], [X + 130 * Math.cos(i * Math.PI / 6), Y + 130 * Math.sin(i * Math.PI / 6)], [X + 130 * Math.cos((i + 1) * Math.PI / 6), Y + 130 * Math.sin((i + 1) * Math.PI / 6)]]), GOLD);
  d.add(d.part(b, T.black), clip(d, b, s), d.line(b, OUT, 10), d.part(circ(X, Y, 18), tint('cloth', '#d8303e'), { sw: 7, shade: 3 })); return d.svg(); };
H[52] = () => { const d = doc(); // Thief Gear: hood and mask band
  d.add(both(d.part('M60 180 C40 200 36 224 44 238 C60 222 72 206 80 190 Z', tint('cloth', '#2b2e33'))));
  d.add(dome(d, 86, tint('cloth', '#2b2e33')), band(d, 'M44 104 C80 80 176 80 212 104', '#141619', 26));
  for (const s of [-1, 1]) d.add(d.part(ell(X + s * 30, 94, 12, 7), T.gold, { sw: 4, shade: 1 }));
  return d.svg(); };
H[56] = () => { const d = doc(); // Assassin Gear: pointed hood
  d.add(d.part('M128 6 C150 40 214 70 214 140 C214 196 176 226 128 226 C80 226 42 196 42 140 C42 70 106 40 128 6 Z', T.black, { sharp: true }));
  d.add(d.part('M128 40 C146 64 184 86 184 132 C184 166 160 184 128 184 C96 184 72 166 72 132 C72 86 110 64 128 40 Z', T.shell2, { sharp: true }));
  d.add(band(d, 'M72 150 C100 170 156 170 184 150', GOLD, 7)); return d.svg(); };
H[55] = () => { const d = doc(); // Bloodthirster: dark crown of sharp gold spikes, red eyes
  for (let i = 0; i < 5; i++) { const a = -Math.PI / 2 + (i - 2) * 0.5; d.add(spike(d, [[X + 70 * Math.cos(a - 0.2), Y + 70 * Math.sin(a - 0.2)], [X + 118 * Math.cos(a), Y + 118 * Math.sin(a)], [X + 70 * Math.cos(a + 0.2), Y + 70 * Math.sin(a + 0.2)]], T.gold, 7)); }
  d.add(dome(d, 82, T.black), d.part('M76 130 L128 92 L180 130 L162 170 L94 170 Z', tint('cloth', '#7a1f2a'), { sharp: true }));
  for (const s of [-1, 1]) d.add(K.angryEye(d, X, Y - 6, s, 30, '#e5343f'));
  return d.svg(); };
H[58] = () => { const d = doc(); // Dark Knight: spiked helmet, gold visor
  d.add(both(horn(d, 'M66 112 C40 98 28 70 34 30 C46 62 64 80 90 86 Z', T.shell2)));
  d.add(d.part('M128 30 C186 34 214 80 214 128 C214 186 176 222 128 222 C80 222 42 186 42 128 C42 80 70 34 128 30 Z', T.black));
  d.add(d.part('M128 4 L142 44 L114 44 Z', T.shell2, { sharp: true }), d.part(rrect(76, 92, 104, 24, 10), T.gold, { sw: 8 }), d.flat(rrect(88, 100, 80, 8, 4), '#25282d'));
  d.add(d.line('M128 130 L128 200', sh('#24282e', 0.3), 6)); return d.svg(); };
H[27] = () => { const d = doc(); // Scavenger Gear: sharp side fins
  d.add(both(d.part('M64 96 L6 72 L30 120 L64 128 Z', T.gold, { sharp: true }) + d.part('M64 150 L10 168 L40 186 L70 172 Z', T.gold, { sharp: true })));
  d.add(dome(d, 80, T.shell), d.part(rrect(116, 50, 24, 156, 10), T.gold, { sw: 8 })); return d.svg(); };
const turret = (d) => d.part(rrect(110, 6, 36, 110, 12), T.black) + d.part(rrect(106, 4, 44, 20, 8), T.gold, { sw: 7 }) + d.part(circ(X, Y, 44), T.shell2) + d.part(circ(X, Y, 18), T.gold, { sw: 7 });
H[53] = () => { const d = doc(); d.add(dome(d, 84, T.shell), ring(X, Y, 58, GOLD, 9)); return d.svg(); }; // Turret Gear (base)
H['53_top'] = () => { const d = doc(); d.add(turret(d)); return d.svg(); };
H['53_p'] = () => { const d = doc(); d.add(dome(d, 84, T.shell), ring(X, Y, 58, GOLD, 9), turret(d)); return d.svg(); };
const spikeRing = (d) => { let s = ''; for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; s += spike(d, [[X + 70 * Math.cos(a - 0.22), Y + 70 * Math.sin(a - 0.22)], [X + 122 * Math.cos(a), Y + 122 * Math.sin(a)], [X + 70 * Math.cos(a + 0.22), Y + 70 * Math.sin(a + 0.22)]], T.gold, 7); } return s + ring(X, Y, 72, '#3c424b', 10); };
H[11] = () => { const d = doc(); d.add(dome(d, 84, T.shell), d.part(circ(X, Y, 40), T.shell2, { sw: 8 }), d.part(circ(X, Y, 14), T.gold, { sw: 6 })); return d.svg(); }; // Spike Gear (base)
H['11_top'] = () => { const d = doc(); d.add(spikeRing(d)); return d.svg(); };
H['11_p'] = () => { const d = doc(); d.add(spikeRing(d), dome(d, 74, T.shell), d.part(circ(X, Y, 34), T.shell2, { sw: 8 }), d.part(circ(X, Y, 12), T.gold, { sw: 6 })); return d.svg(); };
const sails = (d) => { let s = ''; for (let i = 0; i < 4; i++) s += G(`rotate(${i * 90 + 45} 128 128)`, d.part(rrect(122, 10, 12, 110, 5), 'dwood', { sw: 6 }) + d.part(polyD([[134, 18], [172, 30], [162, 108], [134, 108]]), tint('cloth', i % 2 ? '#f2ede2' : '#d9c9a3'), { sw: 7 })); return s; };
H[14] = () => { const d = doc(); d.add(dome(d, 84, T.shell), ring(X, Y, 58, GOLD, 9)); return d.svg(); }; // Windmill Hat (base)
H['14_top'] = () => { const d = doc(); d.add(sails(d), d.part(circ(X, Y, 22), T.gold, { sw: 7 })); return d.svg(); };
H['14_p'] = () => { const d = doc(); d.add(dome(d, 84, T.shell), sails(d), d.part(circ(X, Y, 22), T.gold, { sw: 7 })); return d.svg(); };
H[20] = () => { const d = doc(); // Samurai Armor
  for (let i = 3; i >= 0; i--) d.add(d.part(ell(X, Y + 22 + i * 16, 98 - i * 6, 44), i % 2 ? T.shell : T.shell2, { sw: 8 }), d.line(`M${X - 86 + i * 6} ${Y + 40 + i * 16} Q${X} ${Y + 80 + i * 16} ${X + 86 - i * 6} ${Y + 40 + i * 16}`, GOLD, 5, 0.9));
  d.add(d.part(circ(X, Y - 4, 72), T.shell));
  d.add(d.part('M128 74 C100 54 78 26 78 2 C98 26 114 36 128 42 C142 36 158 26 178 2 C178 26 156 54 128 74 Z', T.gold, { sharp: true }));
  d.add(d.part(circ(X, Y - 4, 16), T.gold, { sw: 7, shade: 3 })); return d.svg(); };
H[6] = () => { const d = doc(); // Soldier Helmet
  d.add(both(d.part(ell(44, 128, 28, 16), tint('wool', '#e8dcc6')) + d.flat(ell(46, 128, 16, 8), '#f2a7a0')));
  const shell = circ(X, Y, 86); d.add(d.part(shell, T.shell), clip(d, shell, `<path d="M${X - 16} 30 H${X + 16} V240 H${X - 16} Z" fill="${GOLD}" stroke="${OUT}" stroke-width="8"/>`), d.line(shell, OUT, 10));
  return d.svg(); };
H[7] = () => { const d = doc(); // Bull Helmet
  d.add(both(horn(d, 'M74 98 C54 90 44 68 50 40 C62 60 78 70 100 74 Z')));
  d.add(d.part(smooth([[128, 62], [196, 72], [224, 128], [204, 196], [128, 222], [52, 196], [32, 128], [60, 72]]), T.shell));
  d.add(d.part('M78 116 Q128 88 178 116 L168 180 Q128 202 88 180 Z', T.shell2, { sw: 9 }), band(d, 'M82 110 Q128 82 174 110', GOLD, 9)); return d.svg(); };

// hats with no shop entry: simple client caps, each with its own gold mark
const PLAIN = { 0: null, 16: 'dot', 17: 'stripe', 19: 'ring', 24: 'cross', 33: 'star', 34: 'chev', 39: 'twin', 41: 'diamond', 47: 'rim', 54: 'tri' };
function plain(mark) { const d = doc(); if (!mark) return d.svg();
  d.add(dome(d, 80, T.shell));
  const M = { dot: () => d.part(circ(X, Y, 22), T.gold, { sw: 7 }), stripe: () => d.part(rrect(116, 50, 24, 156, 10), T.gold, { sw: 7 }), ring: () => ring(X, Y, 48, GOLD, 10),
    cross: () => d.part('M118 70 H138 V118 H186 V138 H138 V186 H118 V138 H70 V118 H118 Z', T.gold, { sw: 7 }), star: () => d.part(star(X, Y, 42, 18, 5), T.gold, { sw: 7, sharp: true }),
    chev: () => band(d, 'M84 140 L128 96 L172 140', GOLD, 14), twin: () => band(d, 'M100 60 L100 196', GOLD, 9) + band(d, 'M156 60 L156 196', GOLD, 9),
    diamond: () => d.part(polyD([[X, 76], [168, Y], [X, 180], [88, Y]]), T.gold, { sw: 7, sharp: true }), rim: () => ring(X, Y, 66, GOLD, 10),
    tri: () => d.part(polyD([[X, 70], [176, 164], [80, 164]]), T.gold, { sw: 7, sharp: true }) }[mark];
  d.add(M()); return d.svg(); }
for (const [k, m] of Object.entries(PLAIN)) H[k] = () => plain(m);

module.exports = function hats() {
  const ids = require('../../src/launcher/texcatalog.js').ALL.filter((k) => k.startsWith('hats/')).map((k) => k.slice(9, -4));
  const out = {};
  for (const id of ids) { if (!H[id]) throw new Error('no hat ' + id); out['hats/hat_' + id + '.png'] = H[id](); }
  return out;
};
