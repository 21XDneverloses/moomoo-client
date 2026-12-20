'use strict';
// Weapons, black-and-gold MooMoo Client style. Same canvas sizes and the same
// handle / head positions as the game's own pictures (the game stretches each
// into a fixed box by the player's hand). Melee weapons hang handle-up, head
// down; bows, crossbows, guns, daggers and arrows point right.
const K = require('./kit');
const { Doc, T, SKIN, SKINS, GOLD, tint, sh, c0, haft, grip, gem, blade, spike, polyD, lineD, circ, ell, rrect, star, hex, ngon, mirrorX } = K;
const X = 128;
const W = {};

// ---- 256 x 256 ----
W.hammer_1 = (sk) => { const d = new Doc(256, 256);
  haft(d, X, 14, 204, 24, sk);
  d.add(d.part(rrect(78, 166, 100, 74, 16), sk.blade === 'steel' ? 'iron' : sk.blade));
  d.add(d.part(rrect(68, 176, 18, 54, 6), sk.trim, { sw: 7 }), d.part(rrect(170, 176, 18, 54, 6), sk.trim, { sw: 7 }));
  d.add(K.band(d, 'M86 182 L170 182', GOLD, 7), gem(d, X, 206, 10, sk));
  return d.svg(); };
W.axe_1 = (sk) => { const d = new Doc(256, 256);
  haft(d, X, 6, 240, 22, sk);
  d.add(blade(d, 'M136 150 C160 146 182 134 198 110 C230 142 232 210 202 248 C184 230 162 224 136 226 Z', 'M198 110 C230 142 232 210 202 248 C218 206 218 150 198 110 Z', sk.blade));
  d.add(d.part(rrect(110, 146, 36, 88, 12), sk.trim), gem(d, X, 190, 9, sk));
  return d.svg(); };
W.great_axe_1 = (sk) => { const d = new Doc(256, 256);
  haft(d, X, 4, 246, 24, sk);
  const one = blade(d, 'M140 170 C164 164 186 146 204 118 C236 148 242 208 206 246 C188 226 164 212 140 204 Z', 'M204 118 C236 148 242 208 206 246 C224 210 224 158 204 118 Z', sk.blade);
  d.add(one, mirrorX(one, 256));
  d.add(d.part(rrect(110, 160, 36, 56, 10), sk.trim), gem(d, X, 188, 10, sk));
  return d.svg(); };
W.great_hammer_1 = (sk) => { const d = new Doc(256, 256);
  haft(d, X, 4, 196, 26, sk);
  const m = sk.blade === 'steel' ? 'iron' : sk.blade;
  d.add(d.part(rrect(58, 164, 140, 88, 24), m));
  d.add(d.part(rrect(46, 178, 24, 60, 8), sk.trim, { sw: 7 }), d.part(rrect(186, 178, 24, 60, 8), sk.trim, { sw: 7 }));
  d.add(K.band(d, 'M96 168 L96 248', GOLD, 7), K.band(d, 'M160 168 L160 248', GOLD, 7), gem(d, X, 208, 13, sk));
  return d.svg(); };
W.stick_1 = (sk) => { const d = new Doc(256, 256), plain = sk.body === 'wood';
  d.add(d.part('M100 6 C114 4 124 10 124 24 L126 236 C126 248 92 250 90 236 L94 24 C94 14 96 8 100 6 Z', plain ? 'wood' : sk.body));
  if (plain) { d.add(d.line('M100 70 L114 80 M98 150 L112 160 M102 210 L114 218', '#6b4a2f', 5)); d.add(d.part('M124 70 C138 50 162 50 168 58 C156 74 140 78 124 70 Z', 'leaf', { sw: 7 })); }
  else { for (const y of [40, 210]) d.add(d.part(rrect(88, y, 40, 14, 6), T.black, { sw: 6 })); d.add(gem(d, 108, 126, 12, { gem: T.gold })); }
  return d.svg(); };
W.dagger_1 = (sk) => { const d = new Doc(256, 256);
  for (const y of [66, 190]) {
    grip(d, y, 8, 92, 20, sk);
    d.add(d.part(rrect(86, y - 24, 18, 48, 8), sk.trim, { sw: 7 }));
    d.add(blade(d, `M104 ${y - 13} L198 ${y - 12} L240 ${y} L198 ${y + 12} L104 ${y + 13} Z`, `M104 ${y - 13} L198 ${y - 12} L240 ${y} L198 ${y - 3} L104 ${y - 4} Z`, sk.blade));
    d.add(gem(d, 95, y, 6, sk));
  }
  return d.svg(); };
W.shield_1 = (sk) => { const d = new Doc(256, 256), plain = sk.body === 'wood';
  d.add(d.part(rrect(84, 92, 34, 72, 12), sk.wood));
  const face = ell(146, 128, 40, 110);
  d.add(d.part(face, plain ? 'wood' : sk.body));
  if (plain) d.add(K.clip(d, face, d.line('M126 20 L126 236 M146 18 L146 238 M166 20 L166 236', '#6b4a2f', 5)));
  d.add(`<path d="${ell(146, 128, 32, 100)}" fill="none" stroke="${K.OUT}" stroke-width="18"/><path d="${ell(146, 128, 32, 100)}" fill="none" stroke="${GOLD}" stroke-width="8"/>`);
  d.add(d.part(circ(148, 128, 20), sk.trim, { sw: 7 }), gem(d, 148, 128, 9, sk));
  return d.svg(); };
W.shield_2 = () => { const d = new Doc(256, 256);
  d.add(d.part(rrect(84, 92, 34, 72, 12), T.dwood));
  d.add(d.part(ell(150, 128, 52, 112), T.shell));
  d.add(`<path d="${ell(150, 128, 40, 98)}" fill="none" stroke="${K.OUT}" stroke-width="18"/><path d="${ell(150, 128, 40, 98)}" fill="none" stroke="${GOLD}" stroke-width="8"/>`);
  d.add(spike(d, [[136, 112], [176, 128], [136, 144]], T.gold, 7));
  return d.svg(); };
W.bow_1 = (sk) => { const d = new Doc(256, 256), plain = sk.body === 'wood';
  d.add(d.line('M110 22 L110 234', '#efe6cc', 5));
  d.add(d.part('M104 12 C150 22 196 70 200 128 C196 186 150 234 104 244 C112 236 114 232 114 226 C150 210 180 172 182 128 C180 84 150 46 114 30 C114 24 112 20 104 12 Z', plain ? 'wood' : sk.body));
  d.add(spike(d, [[100, 6], [116, 18], [104, 22]], T.gold, 5), spike(d, [[100, 250], [116, 238], [104, 234]], T.gold, 5));
  d.add(d.part(rrect(180, 102, 28, 52, 10), sk.wood), K.band(d, 'M182 116 L206 116', GOLD, 6), K.band(d, 'M182 140 L206 140', GOLD, 6));
  return d.svg(); };
function crossbow(sk, rep) { const d = new Doc(256, 256);
  d.add(d.part(rrect(40, 114, 176, 28, 12), sk.wood));
  d.add(d.part(rrect(70, 138, 26, 44, 10), sk.wood));
  d.add(d.line('M152 18 L104 128 L152 238', '#efe6cc', 4));
  d.add(d.part('M150 6 C176 30 194 80 194 128 C194 176 176 226 150 250 C158 226 170 180 170 128 C170 76 158 30 150 6 Z', sk.blade === 'steel' ? T.shell : sk.blade));
  if (rep) d.add(d.part(rrect(98, 90, 66, 28, 10), T.shell, { sw: 8 }), d.part(rrect(118, 70, 28, 26, 8), T.gold, { sw: 7 }));
  d.add(spike(d, [[204, 114], [234, 128], [204, 142]], 'steel', 7), K.band(d, 'M60 128 L92 128', GOLD, 7), gem(d, 176, 128, 9, sk));
  return d.svg(); }
W.crossbow_1 = (sk) => crossbow(sk, false);
W.crossbow_2 = (sk) => crossbow(sk, true);

// ---- 256 x 400 ----
W.sword_1 = (sk) => { const d = new Doc(256, 400);
  haft(d, X, 26, 150, 22, sk);
  d.add(d.part(rrect(74, 146, 108, 24, 10), sk.trim));
  d.add(blade(d, 'M106 170 L150 170 L148 330 L128 380 L108 330 Z', 'M128 170 L150 170 L148 330 L128 380 Z', sk.blade));
  d.add(gem(d, X, 158, 8, sk));
  return d.svg(); };
W.samurai_1 = (sk) => { const d = new Doc(256, 400);
  d.add(d.part(rrect(114, 10, 28, 136, 12), tint('leather', '#22252a')));
  for (let y = 22; y < 132; y += 18) d.add(d.part(polyD([[128, y], [139, y + 9], [128, y + 18], [117, y + 9]]), sk.wrap === T.goldc ? T.goldc : tint('cloth', '#c8394a'), { sw: 4, shade: 2 }));
  d.add(d.part(rrect(112, 2, 32, 16, 7), T.gold, { sw: 7 }));
  d.add(d.part(ell(X, 152, 34, 12), T.black, { sw: 8 }), d.flat(ell(X, 150, 26, 6), GOLD, 0.95));
  d.add(d.part(rrect(116, 160, 24, 16, 5), T.gold, { sw: 6 }));
  d.add(blade(d, 'M118 174 L138 174 C144 250 142 318 124 394 C122 330 120 252 118 174 Z', 'M130 174 L138 174 C144 250 142 318 124 394 C134 320 136 250 130 174 Z', sk.blade));
  return d.svg(); };
W.spear_1 = (sk) => { const d = new Doc(256, 400);
  haft(d, X, 8, 306, 18, sk);
  d.add(d.part(rrect(110, 294, 36, 22, 8), sk.trim, { sw: 7 }));
  d.add(blade(d, 'M128 300 L158 338 L128 396 L98 338 Z', 'M128 300 L158 338 L128 396 Z', sk.blade));
  d.add(spike(d, [[110, 304], [84, 288], [102, 318]], T.gold, 6), mirrorX(spike(d, [[110, 304], [84, 288], [102, 318]], T.gold, 6), 256));
  return d.svg(); };
W.bat_1 = (sk) => { const d = new Doc(256, 400), plain = sk.body === 'wood';
  d.add(d.part(rrect(116, 4, 24, 150, 12), sk.wood));
  for (let y = 26; y < 120; y += 14) d.add(d.part(rrect(113, y, 30, 10, 4), sk.wrap, { sw: 5, shade: 2 }));
  d.add(d.part(rrect(110, 0, 36, 16, 8), sk.trim, { sw: 6 }));
  d.add(d.part('M116 148 L140 148 C176 226 180 330 170 360 C164 378 92 378 86 360 C76 330 80 226 116 148 Z', plain ? 'wood' : sk.body));
  d.add(K.band(d, 'M96 250 L160 250', GOLD, 8));
  for (const [x, y, s] of [[84, 300, -1], [172, 300, 1], [82, 340, -1], [174, 340, 1]]) d.add(spike(d, [[x - s * 4, y - 10], [x + s * 20, y], [x - s * 4, y + 10]], 'steel', 5));
  return d.svg(); };
W.grab_1 = (sk) => { const d = new Doc(256, 400), plain = sk.body === 'wood';
  haft(d, X, 8, 268, 20, sk);
  const hand = plain ? tint('skin', '#e8c39e') : sk.body;
  for (const x of [102, 120, 138, 156]) d.add(d.part(rrect(x - 9, 300, 18, 56, 9), hand, { sw: 7 }));
  d.add(d.part(rrect(92, 258, 72, 66, 26), hand), d.part(rrect(156, 270, 46, 20, 10), hand, { sw: 7 }));
  d.add(K.band(d, 'M96 270 L160 270', GOLD, 8));
  return d.svg(); };
W.morningstar_1 = () => { const d = new Doc(256, 400), sk = SKIN[''];
  haft(d, X, 4, 250, 22, sk);
  for (let y = 254; y < 290; y += 14) d.add(d.part(ell(X, y, 7, 9), 'iron', { sw: 5 }));
  const pts = []; for (let i = 0; i < 16; i++) { const a = i * Math.PI / 8 - Math.PI / 2, r = i % 2 ? 42 : 66; pts.push([X + r * Math.cos(a), 334 + r * Math.sin(a)]); }
  d.add(d.part(polyD(pts), T.shell, { sharp: true }), d.part(circ(X, 334, 38), T.shell2, { sw: 8 }), K.ring(X, 334, 22, GOLD, 7));
  return d.svg(); };

// ---- 400 x 400 guns (stock left, barrel right) ----
W.musket_1 = (sk) => { const d = new Doc(400, 400), plain = sk.body === 'wood';
  d.add(d.part('M14 186 C60 182 110 180 124 182 L152 196 L150 214 L110 222 C70 224 30 226 22 220 C12 212 10 194 14 186 Z', plain ? T.dwood : sk.wood));
  d.add(d.part(rrect(140, 186, 248, 20, 8), plain ? T.shell : sk.blade));
  d.add(d.part(rrect(150, 180, 44, 30, 9), T.gold, { sw: 7 }), d.part(rrect(360, 180, 26, 32, 7), T.gold, { sw: 7 }));
  d.add(d.line('M200 192 L350 192', sh(c0(plain ? T.shell : sk.blade), 0.45), 4));
  d.add(d.part('M156 208 C160 224 172 232 168 238 C158 238 148 226 148 212 Z', T.black, { sw: 6 }), gem(d, 172, 195, 8, sk));
  return d.svg(); };
W.shotgun_1 = () => { const d = new Doc(400, 400);
  d.add(d.part('M14 186 C60 180 120 178 132 180 L152 194 L150 216 L110 224 C70 226 30 228 22 222 C12 214 10 194 14 186 Z', T.dwood));
  d.add(d.part(rrect(140, 180, 206, 18, 7), T.shell), d.part(rrect(140, 200, 206, 18, 7), T.shell));
  d.add(d.part(rrect(148, 174, 56, 50, 12), T.shell2), K.band(d, 'M160 199 L192 199', GOLD, 7), d.part(rrect(330, 176, 20, 46, 6), T.gold, { sw: 7 }));
  return d.svg(); };

// ---- arrows / bullet (256 x 256, pointing right) ----
function arrow(head, fl) { const d = new Doc(256, 256);
  d.add(d.part(rrect(20, 122, 192, 12, 6), T.dwood, { sw: 6 }));
  d.add(d.part('M14 110 L62 116 L54 128 L62 140 L14 146 L30 128 Z', fl, { sw: 6, sharp: true }));
  d.add(blade(d, 'M198 108 L252 128 L198 148 L210 128 Z', null, head));
  return d.svg(); }
W.arrow_1 = () => arrow('steel', T.goldc);
W.arrow_2 = () => arrow(T.gold, tint('cloth', '#2b2e33'));
W.arrow_3 = () => arrow('diamond', T.goldc);
W.bullet_1 = () => { const d = new Doc(256, 256); d.add(d.part(ell(X, X, 24, 18), T.gold, { sw: 7 })); return d.svg(); };

const SKINNED = ['axe_1', 'bat_1', 'bow_1', 'crossbow_1', 'crossbow_2', 'dagger_1', 'grab_1', 'great_axe_1', 'great_hammer_1', 'hammer_1',
  'musket_1', 'samurai_1', 'shield_1', 'spear_1', 'stick_1', 'sword_1'];
module.exports = function weapons() {
  const out = {};
  for (const w of SKINNED) for (const k of SKINS) out['weapons/' + w + k + '.png'] = W[w](SKIN[k]);
  for (const w of ['morningstar_1', 'shield_2', 'shotgun_1', 'arrow_1', 'arrow_2', 'arrow_3', 'bullet_1']) out['weapons/' + w + '.png'] = W[w]();
  return out;
};
