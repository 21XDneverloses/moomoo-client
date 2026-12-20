'use strict';
// Animals, seen from above with the head at the bottom like the game's.
// Passive animals are round and cute; aggressive ones are dark, bristling
// and sharp, with angry glowing eyes and fangs.
const K = require('./kit');
const { Doc, T, GOLD, OUT, tint, sh, polyD, circ, ell, rrect, star, ngon, blob, smooth, mirrorX, G, spike, eye, angryEye, fangs, ring, band, clip } = K;
const A = {};
const M = 150;
const doc = () => new Doc(300, 300);
const both = (s) => s + mirrorX(s, 300);
function spiky(cx, cy, rx, ry, n, depth) { const p = []; for (let i = 0; i < n * 2; i++) { const a = i * Math.PI / n, k = i % 2 ? 1 - depth : 1; p.push([cx + rx * k * Math.cos(a), cy + ry * k * Math.sin(a)]); } return polyD(p); }
const claws = (d, x, y, w = 28) => d.part(polyD([[x, y], [x + w / 6, y + 16], [x + w / 3, y], [x + w / 2, y + 16], [x + 2 * w / 3, y], [x + 5 * w / 6, y + 16], [x + w, y]]), 'bone', { sw: 5, sharp: true, shade: 2 });

// ---------- passive: cute ----------
function cute(o) { const d = doc();
  const leg = d.part(circ(M - 70, 96, 20), o.leg || o.fur) + d.part(circ(M - 70, 188, 20), o.leg || o.fur);
  d.add(both(leg));
  if (o.tail) d.add(o.tail(d));
  const body = o.body || ell(M, 136, 84, 96); d.add(d.part(body, o.fur));
  if (o.marks) d.add(clip(d, body, o.marks(d)), d.line(body, OUT, 10));
  if (o.ears) d.add(both(o.ears(d)));
  d.add(d.part(o.head || circ(M, 226, 54), o.face || o.fur));
  if (o.snout) d.add(o.snout(d));
  for (const s of [-1, 1]) d.add(eye(d, M + s * 24, o.ey || 222, 9));
  return d.svg(); }
A.cow_1 = () => cute({ fur: tint('wool', '#fbf7ee'),
  marks: (d) => d.flat(blob(110, 96, 36, 9, 0.2, 5), '#5b4636') + d.flat(blob(186, 150, 30, 8, 0.25, 9), '#5b4636') + d.flat(blob(126, 176, 20, 8, 0.25, 4), '#5b4636'),
  ears: (d) => d.part(ell(M - 62, 212, 22, 12), tint('wool', '#e8dcc6')) + d.part('M112 190 C98 182 92 170 96 158 C104 170 114 176 124 178 Z', T.cream),
  snout: (d) => d.part(ell(M, 254, 34, 22), tint('skin', '#f2a7a0')) + both(d.flat(ell(M - 12, 254, 5, 7), OUT)) });
A.pig_1 = () => cute({ fur: tint('skin', '#f4b6bd'), tail: (d) => d.line('M150 40 C160 24 140 16 150 6', OUT, 14) + d.line('M150 40 C160 24 140 16 150 6', '#f4b6bd', 6),
  ears: (d) => d.part('M108 196 L96 166 L128 180 Z', tint('skin', '#ef9fa9')),
  snout: (d) => d.part(ell(M, 256, 26, 18), tint('skin', '#ef8f9c')) + both(d.flat(ell(M - 9, 256, 5, 7), '#a8505d')) });
A.sheep_1 = () => cute({ fur: tint('wool', '#f6f1e4'), leg: tint('skin', '#3d3b3b'), body: blob(M, 132, 96, 16, 0.06, 3), face: tint('skin', '#3d3b3b'), head: ell(M, 230, 44, 50),
  ears: (d) => d.part(ell(M - 54, 216, 20, 11), tint('skin', '#3d3b3b')),
  snout: (d) => d.part(blob(M, 186, 30, 9, 0.12, 2), tint('wool', '#f6f1e4'), { sw: 8 }) + both(d.flat(ell(M - 10, 262, 4, 6), '#f2a7a0')) });
A.chicken_1 = () => cute({ fur: tint('wool', '#fbf8f2'), leg: tint('gold', '#f0a830'), body: ell(M, 140, 70, 80), head: circ(M, 214, 44),
  tail: (d) => d.part('M120 70 L150 26 L180 70 Z', tint('wool', '#e8e2d6')),
  ears: (d) => d.part(ell(M - 70, 140, 20, 44), tint('wool', '#ece6da')),
  snout: (d) => d.part('M138 248 L162 248 L150 274 Z', tint('gold', '#f0a830'), { sharp: true, sw: 7 }) + d.part(blob(M, 178, 14, 6, 0.2, 2), tint('cloth', '#d8303e'), { sw: 6 }), ey: 214 });
A.duck_1 = () => cute({ fur: tint('wool', '#d8c9a8'), leg: tint('gold', '#f0a830'), body: ell(M, 136, 70, 84), face: tint('leaf', '#3f8a5a'), head: circ(M, 214, 44),
  ears: (d) => d.part(ell(M - 66, 136, 20, 46), tint('wool', '#c8b894')),
  snout: (d) => d.part(rrect(M - 22, 240, 44, 40, 16), tint('gold', '#f0b830'), { sw: 7 }), ey: 208 });
A.fish_1 = () => { const d = doc();
  d.add(d.part('M150 70 L118 24 L182 24 Z', tint('cloth', '#3d86d8'), { sharp: true }));
  d.add(both(d.part('M104 160 L62 190 L100 204 Z', tint('cloth', '#3d86d8'), { sharp: true })));
  d.add(d.part('M150 54 C200 70 210 160 198 210 C190 250 170 276 150 280 C130 276 110 250 102 210 C90 160 100 70 150 54 Z', tint('cloth', '#5aa7ff')));
  for (const y of [110, 140, 170]) d.add(d.line(`M120 ${y} L150 ${y + 14} L180 ${y}`, '#a9d4ff', 5));
  for (const s of [-1, 1]) d.add(eye(d, M + s * 26, 236, 10));
  return d.svg(); };

// ---------- aggressive: scary ----------
function beast(o) { const d = doc(), sharp = { sharp: true };
  const leg = d.part(rrect(M - 104, 92, 34, 46, 12), o.dark) + claws(d, M - 104, 132, 28) + d.part(rrect(M - 104, 186, 34, 46, 12), o.dark) + claws(d, M - 104, 226, 28);
  d.add(both(leg));
  if (o.tail !== false) d.add(d.part('M136 64 L150 4 L164 64 Z', o.dark, sharp));
  d.add(d.part(spiky(M, 140, o.rx || 88, o.ry || 88, o.n || 14, o.depth || 0.16), o.fur, sharp));
  d.add(d.flat(ell(M, 136, 30, 58), sh(K.c0(o.fur), -0.3), 0.6));
  if (o.scar) d.add(d.line('M108 96 L136 124 M118 90 L144 116', '#c94a4a', 5, 0.9));
  if (o.back) d.add(o.back(d));
  d.add(d.part(o.head || 'M150 180 C196 180 220 200 216 230 L186 266 L150 298 L114 266 L84 230 C80 200 104 180 150 180 Z', o.face || o.fur, sharp));
  for (const s of [-1, 1]) d.add(angryEye(d, M, 224, s, 38, o.eyes || GOLD));
  if (o.mouth !== false) { d.add(d.part('M120 256 L180 256 L150 292 Z', tint('leather', '#5a1e24'), { sw: 7, sharp: true }), fangs(d, [128, 142, 158, 172], 256, 20, 6)); }
  if (o.front) d.add(o.front(d));
  return d.svg(); }
const wolfEar = (dark) => (d) => both(d.part(polyD([[M - 62, 204], [M - 84, 150], [M - 24, 188]]), dark, { sharp: true }) + d.flat(polyD([[M - 58, 196], [M - 74, 166], [M - 36, 190]]), '#7a3b3f'));
A.wolf_1 = () => beast({ fur: tint('fur', '#4b5058'), dark: tint('fur', '#3a3e45'), face: tint('fur', '#5a5f68'), scar: true, back: wolfEar(tint('fur', '#3a3e45')), n: 14 });
A.wolf_2 = () => beast({ fur: tint('fur', '#5b4434'), dark: tint('fur', '#3f2e22'), face: tint('fur', '#6b5040'), back: wolfEar(tint('fur', '#3f2e22')), n: 14, eyes: '#e5343f' });
const bullHorns = (big) => (d) => both(d.part(big ? 'M96 214 C56 214 26 190 18 140 C42 170 70 180 104 186 Z' : 'M100 212 C70 210 48 192 42 160 C60 178 80 184 106 188 Z', T.cream, { sharp: true }));
const bullHead = 'M150 178 C200 178 216 206 212 236 C208 266 186 290 150 292 C114 290 92 266 88 236 C84 206 100 178 150 178 Z';
const nose = (d) => d.part(ell(M, 270, 32, 18), tint('fur', '#a3785a'), { sw: 7 }) + both(d.flat(ell(M - 12, 270, 5, 7), OUT)) +
  `<path d="M134 280 A16 14 0 0 0 166 280" fill="none" stroke="${OUT}" stroke-width="13"/><path d="M134 280 A16 14 0 0 0 166 280" fill="none" stroke="${GOLD}" stroke-width="6"/>`;
A.bull_1 = () => beast({ fur: tint('fur', '#5e3e2a'), dark: tint('fur', '#432b1d'), head: bullHead, face: tint('fur', '#6b4630'), back: bullHorns(false), mouth: false, front: nose, depth: 0.08, n: 18 });
A.bull_2 = () => beast({ fur: tint('fur', '#2f2a28'), dark: tint('fur', '#1f1b1a'), head: bullHead, face: tint('fur', '#3a3330'), back: bullHorns(true), mouth: false, front: nose, depth: 0.1, n: 18, eyes: '#e5343f', scar: true });
A.boar_1 = () => beast({ fur: tint('fur', '#6b4a33'), dark: tint('fur', '#4a3222'), head: 'M150 182 C192 182 210 206 206 236 C204 262 182 280 150 282 C118 280 96 262 94 236 C90 206 108 182 150 182 Z', face: tint('fur', '#7a5640'), mouth: false, n: 20, depth: 0.2,
  back: (d) => both(d.part(polyD([[M - 50, 200], [M - 70, 160], [M - 22, 188]]), tint('fur', '#4a3222'), { sharp: true })),
  front: (d) => d.part(ell(M, 266, 28, 18), tint('skin', '#c98a7a'), { sw: 7 }) + both(d.flat(ell(M - 10, 266, 5, 7), OUT)) + both(d.part('M126 262 C110 258 104 240 108 222 C116 240 124 248 136 252 Z', T.cream, { sharp: true })) });
A.yeti_1 = () => beast({ fur: tint('wool', '#e6eef6'), dark: tint('wool', '#c6d4e2'), face: tint('skin', '#8fa3b8'), eyes: '#5ad0ff', tail: false, n: 22, depth: 0.14, rx: 100, ry: 96,
  head: 'M150 176 C194 176 214 200 212 232 C210 262 186 288 150 290 C114 288 90 262 88 232 C86 200 106 176 150 176 Z' });
A.crab_1 = () => { const d = doc();
  const legs = [0, 1, 2].map((i) => d.part(polyD([[M - 70, 90 + i * 28], [M - 128, 70 + i * 36], [M - 136, 84 + i * 36], [M - 74, 112 + i * 28]]), tint('cloth', '#a8302a'), { sw: 7, sharp: true })).join('');
  const claw = d.part('M96 196 C70 210 52 236 54 270 L80 250 L74 290 C108 280 120 246 112 214 Z', tint('cloth', '#c8392f'), { sharp: true });
  d.add(both(legs), both(claw));
  d.add(d.part(spiky(M, 150, 92, 82, 16, 0.1), tint('cloth', '#d2463a'), { sharp: true }), d.part(ell(M, 146, 58, 50), tint('cloth', '#e0594c'), { sw: 7 }));
  for (const s of [-1, 1]) d.add(d.line(`M${M + s * 20} 210 L${M + s * 30} 240`, OUT, 8), angryEye(d, M, 244, s, 30, GOLD));
  d.add(fangs(d, [136, 150, 164], 206, 16, 6)); return d.svg(); };
A.enemy = () => { const d = new Doc(256, 256), C = 128; // a hostile raider: dark hood, red eyes, spiked club
  d.add(d.part(rrect(150, 116, 90, 24, 10), T.dwood), d.part(spiky(232, 128, 22, 22, 7, 0.4), 'iron', { sharp: true, sw: 7 }));
  d.add(d.part(circ(C, C, 72), tint('cloth', '#3a3c40')), d.part(ell(C, C + 24, 54, 34), T.black, { sw: 8 }));
  for (const s of [-1, 1]) d.add(angryEye(d, C, C + 22, s, 26, '#e5343f'));
  return d.svg(); };
A.sid = () => beast({ fur: tint('iron', '#4b5058'), dark: tint('iron', '#363a40'), face: tint('iron', '#5d636c'), eyes: '#e5343f', n: 10, depth: 0.22, rx: 96, ry: 92,
  back: (d) => both(d.part('M92 206 C56 196 40 170 40 130 C58 160 76 172 104 180 Z', T.gold, { sharp: true })) + d.part(ngon(M, 130, 40, 6), T.shell2, { sw: 8 }) + ring(M, 130, 22, GOLD, 8) });
A.vince = () => { const d = doc(); // a giant spider
  for (let i = 0; i < 4; i++) { const leg = `M${M - 40} ${96 + i * 30} L${M - 110} ${64 + i * 44} L${M - 132} ${100 + i * 50}`; d.add(both(d.line(leg, OUT, 18) + d.line(leg, '#3b3550', 8))); }
  d.add(d.part(spiky(M, 120, 70, 76, 16, 0.12), tint('fur', '#3b3550'), { sharp: true }), d.part(ell(M, 120, 34, 40), tint('fur', '#2a2540'), { sw: 0 }), d.flat(polyD([[M, 96], [M + 14, 120], [M, 144], [M - 14, 120]]), GOLD));
  d.add(d.part(circ(M, 222, 50), tint('fur', '#4a4363')));
  for (const [x, y] of [[-22, 216], [22, 216], [-12, 236], [12, 236]]) d.add(d.part(circ(M + x, y, 8), tint('ruby', '#e5343f'), { sw: 4, shade: 2 }));
  d.add(both(d.part('M136 262 C130 276 132 290 142 298 C144 284 146 276 148 266 Z', T.cream, { sharp: true }))); return d.svg(); };
A.crate_1 = () => { const d = new Doc(128, 128); // treasure crate
  d.add(d.part(rrect(10, 10, 108, 108, 14), 'wood'), d.line('M10 46 L118 46 M10 82 L118 82', '#6b4628', 5));
  for (const [x, y] of [[10, 10], [94, 10], [10, 94], [94, 94]]) d.add(d.part(rrect(x, y, 24, 24, 6), T.gold, { sw: 6 }));
  d.add(d.part(circ(64, 64, 12), T.gold, { sw: 6 })); return d.svg(); };

module.exports = function animals() {
  const keys = ['cow_1', 'pig_1', 'sheep_1', 'bull_1', 'bull_2', 'wolf_1', 'wolf_2', 'chicken_1', 'duck_1', 'fish_1', 'crab_1', 'boar_1', 'yeti_1', 'enemy', 'sid', 'vince', 'crate_1'];
  const out = {}; for (const k of keys) out['animals/' + k + '.png'] = A[k](); return out; };
