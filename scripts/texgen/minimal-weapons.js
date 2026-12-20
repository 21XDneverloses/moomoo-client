'use strict';
// "PvP" weapons: the game's own shapes and canvas sizes (melee hang handle-up,
// head down; bows, crossbows, daggers, musket and arrows point right), drawn
// flat with one outline and a big clean head, so each weapon reads at a glance.
// The skin colours every metal part: steel, Gold, Diamond (ice blue), Ruby
// (red), Emerald (green), each loud and different from the others.
const OUT = '#2b2d31', W = 7;
const SK = { '': ['#b9bec6', '#8a9098'], _g: ['#ffd23a', '#c99a10'], _d: ['#7fdcff', '#2fa8d8'], _r: ['#ff4a55', '#b0202a'], _e: ['#3fe07a', '#1a9a48'] };
const WOOD = '#8a5a2e', WOOD2 = '#b8823e', GRIP = '#3a2a1c';
const svg = (w, h, b) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${b}</svg>`;
const p = (d, f, sw = W, j = 'round') => `<path d="${d}" fill="${f}" stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="${j}"/>`;
const r = (x, y, w, h, f, rx = 8, sw = W) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}" stroke="${OUT}" stroke-width="${sw}"/>`;
const c = (rad, f, x, y, sw = W) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${f}" stroke="${OUT}" stroke-width="${sw}"/>`;
const e = (rx, ry, f, x, y, sw = W) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}" stroke="${OUT}" stroke-width="${sw}"/>`;
const line = (d, col, w) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const flipX = (b, Wd) => b + `<g transform="translate(${Wd} 0) scale(-1 1)">${b}</g>`;
const haft = (x, y0, y1, w) => r(x - w / 2, y0, w, y1 - y0, WOOD, w / 2);
// a skinned part: colour + a darker half for a clean edge
const metal = (d, half, m) => p(d, m[0]) + (half ? `<path d="${half}" fill="${m[1]}"/>` + p(d, 'none') : '');

const F = {
  hammer_1: (m) => svg(256, 256, haft(128, 14, 200, 24) + r(78, 164, 100, 76, m[0], 14) + `<rect x="78" y="208" width="100" height="32" rx="14" fill="${m[1]}"/>` + r(78, 164, 100, 76, 'none', 14)),
  axe_1: (m) => svg(256, 256, haft(128, 6, 242, 22) + metal('M136 146 C164 144 188 130 202 106 C236 142 238 212 204 250 C186 230 162 224 136 226 Z', 'M202 106 C236 142 238 212 204 250 C220 206 220 150 202 106 Z', m) + r(112, 146, 32, 84, GRIP, 10)),
  great_axe_1: (m) => svg(256, 256, haft(128, 4, 248, 24) + flipX(metal('M140 166 C166 160 190 142 206 112 C242 146 246 212 208 250 C188 228 164 212 140 204 Z', 'M206 112 C242 146 246 212 208 250 C226 210 226 156 206 112 Z', m), 256) + r(110, 156, 36, 60, GRIP, 10)),
  great_hammer_1: (m) => svg(256, 256, haft(128, 4, 196, 26) + r(46, 160, 164, 92, m[0], 22) + `<rect x="46" y="214" width="164" height="38" rx="20" fill="${m[1]}"/>` + r(46, 160, 164, 92, 'none', 22) + r(112, 150, 32, 22, GRIP, 6)),
  stick_1: (m, plain) => svg(256, 256, p('M100 6 C114 4 124 10 124 24 L126 236 C126 248 92 250 90 236 L94 24 C94 14 96 8 100 6 Z', plain ? WOOD2 : m[0]) + (plain ? p('M124 70 C138 50 162 50 168 58 C156 74 140 78 124 70 Z', '#5fae3c', 6) : '')),
  dagger_1: (m) => svg(256, 256, [66, 190].map((y) => r(8, y - 10, 88, 20, GRIP, 8) + r(86, y - 24, 16, 48, m[1], 6) + metal(`M102 ${y - 14} L196 ${y - 13} L244 ${y} L196 ${y + 13} L102 ${y + 14} Z`, `M102 ${y + 2} L196 ${y + 2} L244 ${y} L196 ${y + 13} L102 ${y + 14} Z`, m)).join('')),
  shield_1: (m, plain) => svg(256, 256, r(84, 92, 34, 72, GRIP, 12) + e(44, 112, plain ? WOOD2 : m[0], 148, 128) + (plain ? line('M128 30 V226 M148 18 V238 M168 30 V226', '#8a5a2e', 5) : '') + `<ellipse cx="148" cy="128" rx="34" ry="100" fill="none" stroke="${plain ? '#b9bec6' : m[1]}" stroke-width="10"/>` + c(18, plain ? '#b9bec6' : m[1], 150, 128, 6)),
  bow_1: (m, plain) => svg(256, 256, line('M110 22 L110 234', '#f1e6cf', 5) + p('M104 12 C150 22 196 70 200 128 C196 186 150 234 104 244 C112 236 114 232 114 226 C150 210 180 172 182 128 C180 84 150 46 114 30 C114 24 112 20 104 12 Z', plain ? WOOD2 : m[0]) + r(180, 104, 26, 48, GRIP, 10)),
  musket_1: (m, plain) => svg(400, 400, p('M14 186 C60 182 110 180 124 182 L152 196 L150 214 L110 222 C70 224 30 226 22 220 C12 212 10 194 14 186 Z', WOOD) + r(140, 186, 248, 20, plain ? '#5d636b' : m[0], 8) + r(150, 180, 44, 30, plain ? '#8a9098' : m[1], 9) + p('M156 208 C160 224 172 232 168 238 C158 238 148 226 148 212 Z', GRIP, 6)),
  sword_1: (m) => svg(256, 400, haft(128, 26, 150, 22) + r(72, 144, 112, 26, m[1], 10) + metal('M104 170 L152 170 L150 330 L128 384 L106 330 Z', 'M128 170 L152 170 L150 330 L128 384 Z', m)),
  samurai_1: (m) => svg(256, 400, r(114, 10, 28, 138, GRIP, 12) + line('M118 30 L138 48 M118 60 L138 78 M118 90 L138 108 M118 120 L138 138', '#c8394a', 5) + e(34, 12, m[1], 128, 152) + metal('M116 166 L140 166 C148 250 146 320 124 396 C122 330 118 252 116 166 Z', 'M130 166 L140 166 C148 250 146 320 124 396 C136 320 138 250 130 166 Z', m)),
  spear_1: (m) => svg(256, 400, haft(128, 8, 306, 18) + r(108, 292, 40, 22, m[1], 8) + metal('M128 300 L162 340 L128 398 L94 340 Z', 'M128 300 L162 340 L128 398 Z', m)),
  bat_1: (m, plain) => svg(256, 400, r(116, 4, 24, 160, GRIP, 12) + p('M114 150 C102 190 86 220 84 262 C80 300 86 340 98 362 C110 382 146 382 158 362 C170 340 176 300 172 262 C170 220 154 190 142 150 Z', plain ? WOOD2 : m[0])
    + (plain ? line('M108 210 C104 240 104 280 108 320 M146 230 C150 260 150 300 146 340', '#8a5a2e', 5) : '') + [[86, 250], [170, 250], [84, 310], [172, 310], [128, 372]].map(([x, y]) => c(9, '#6c727a', x, y, 5)).join('')), // a heavy club with iron studs
  grab_1: (m, plain) => { const h = plain ? '#e8c39e' : m[0]; return svg(256, 400, haft(128, 8, 268, 20) + [102, 120, 138, 156].map((x) => r(x - 9, 300, 18, 58, h, 9)).join('') + r(90, 256, 76, 68, h, 26) + r(156, 268, 48, 20, h, 10)); },
};
// crossbows, flat like the game's: a stock across, the string, and the bow bent to the right
function crossbow(m, rep) { return svg(256, 256, line('M84 12 L84 244', '#f1e6cf', 5)
  + p(rep ? 'M76 6 C150 24 214 74 232 128 C214 182 150 232 76 250 L84 232 C140 214 190 172 206 128 C190 84 140 42 84 24 Z' : 'M80 10 C150 30 208 78 224 128 C208 178 150 226 80 246 L86 230 C140 212 186 170 200 128 C186 86 140 44 86 26 Z', m[0])
  + p(rep ? 'M4 118 H236 L252 128 L236 138 H4 Z' : 'M14 116 H226 V140 H14 Z', WOOD, W, 'miter')); }
F.crossbow_1 = (m) => crossbow(m, false);
F.crossbow_2 = (m) => crossbow(m, true);
const PLAIN = new Set(['stick_1', 'shield_1', 'bow_1', 'musket_1', 'bat_1', 'grab_1']); // these are wood (or a hand) without a skin

module.exports = () => {
  const out = {};
  for (const w of Object.keys(F)) for (const k of Object.keys(SK)) out['weapons/' + w + k + '.png'] = F[w](SK[k], !k && PLAIN.has(w));
  out['weapons/arrow_1.png'] = svg(256, 256, r(20, 122, 190, 12, WOOD, 6, 6) + p('M14 110 L62 116 L54 128 L62 140 L14 146 L30 128 Z', '#e03a3a', 6) + p('M196 106 L254 128 L196 150 L210 128 Z', '#b9bec6', 6, 'miter'));
  out['weapons/bullet_1.png'] = svg(256, 256, c(13, '#ffd23a', 128, 128, 5));
  return out;
};
