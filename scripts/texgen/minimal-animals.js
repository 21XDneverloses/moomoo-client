'use strict';
// "Minimal PvP" animals, in the game's own file sizes and layout (seen from
// above, head at the bottom; the game squeezes each into a square, so the
// pictures keep the game's shape). Calm animals have the normal dark outline;
// everything that attacks you has a dark-red outline and red eyes, so you know
// at a glance what to run from.
const OUT = '#2b2d31', BAD = '#7a1414', RED = '#ff3b3b';
const svg = (w, h, b) => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">${b}</svg>`;
const mk = (o) => {
  const s = o === 'bad' ? BAD : OUT, w = o === 'bad' ? 9 : 7;
  const c = (r, f, x, y, sw = w) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${sw ? ` stroke="${s}" stroke-width="${sw}"` : ''}/>`;
  const e = (rx, ry, f, x, y, sw = w) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${sw ? ` stroke="${s}" stroke-width="${sw}"` : ''}/>`;
  const p = (d, f, sw = w, j = 'round') => `<path d="${d}" fill="${f}"${sw ? ` stroke="${s}" stroke-width="${sw}" stroke-linejoin="${j}"` : ''}/>`;
  const line = (d, col, lw) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${lw}" stroke-linecap="round" stroke-linejoin="round"/>`;
  return { c, e, p, line, s };
};
const mirror = (W, s) => s + `<g transform="translate(${W} 0) scale(-1 1)">${s}</g>`;
const ok = mk('ok'), bad = mk('bad');
const calmEyes = (C, y, dx = 22) => ok.c(8, OUT, C - dx, y, 0) + ok.c(8, OUT, C + dx, y, 0);
const madEyes = (C, y, dx = 24) => mirror(2 * C, bad.p(`M${C - dx - 14} ${y - 8} L${C - dx + 12} ${y + 2} L${C - dx - 10} ${y + 10} Z`, RED, 0));

// bull / bully: big horns out to the sides, gold nose ring
const bullish = (fur, muzzle) => svg(263, 300, bad.e(86, 106, fur, 131, 120) + bad.c(58, fur, 131, 216)
  + mirror(263, bad.p('M86 196 C56 196 28 178 18 140 C44 156 66 160 92 166 Z', '#f1e6cf')) + bad.e(30, 20, muzzle, 131, 248)
  + `<circle cx="131" cy="266" r="14" fill="none" stroke="#f2c832" stroke-width="7"/>` + madEyes(131, 206));
// wolf: pointed ears on top of the head, long snout
const wolfish = (Wd, fur, snout, back = '') => { const C = Wd / 2; return svg(Wd, 300, back + bad.e(70, 92, fur, C, 124)
  + mirror(Wd, bad.p(`M${C - 50} 206 L${C - 54} 150 L${C - 14} 176 Z`, fur, 9, 'miter')) + bad.c(52, fur, C, 212)
  + bad.e(24, 30, snout, C, 254) + bad.c(9, OUT, C, 278, 0) + madEyes(C, 206, 22)); };
// calm (263 x 300): body, then the head at the bottom
const calm = (body, head, extra = '') => svg(263, 300, extra + body + head);
const A = {
  cow_1: () => calm(ok.e(86, 104, '#ffffff', 131, 120) + ok.c(26, OUT, 100, 90, 0) + ok.c(22, OUT, 160, 140, 0),
    mirror(263, ok.p('M96 196 C80 190 70 178 66 162 C80 168 92 172 104 176 Z', '#f1e6cf')) + ok.c(56, '#ffffff', 131, 218) + ok.e(32, 20, '#f4a6a0', 131, 250) + calmEyes(131, 212)),
  pig_1: () => calm(ok.e(80, 100, '#f7b6c2', 131, 118), ok.c(54, '#f7b6c2', 131, 218) + ok.e(28, 18, '#e98ea0', 131, 250) + calmEyes(131, 212),
    ok.line('M131 24 C150 8 160 30 140 34', '#e98ea0', 10)),
  sheep_1: () => calm(ok.p('M131 18 C160 14 176 30 190 44 C216 52 222 84 214 104 C232 126 226 160 206 176 C204 196 176 206 131 204 C86 206 58 196 56 176 C36 160 30 126 48 104 C40 84 46 52 72 44 C86 30 102 14 131 18 Z', '#f4f4f0'),
    ok.c(48, '#e0bf8c', 131, 226) + calmEyes(131, 222, 18)),
  duck_1: () => calm(ok.e(70, 92, '#f6d84a', 131, 126), ok.c(44, '#f6d84a', 131, 214) + ok.e(24, 18, '#f08a24', 131, 256) + calmEyes(131, 206, 18)),
  // hostile: dark-red outline, red eyes, horns / tusks / spikes
  bull_2: () => bullish('#7a4a2a', '#c9a27a'), // Bull
  bull_1: () => bullish('#5d636b', '#9aa0a8'), // Bully
  wolf_1: () => wolfish(300, '#6c727a', '#9aa0a8'), // Wolf
  wolf_2: () => wolfish(263, '#2f5a5a', '#4f8a8a', bad.p('M131 10 L150 40 L180 30 L176 64 L210 70 L192 98 L222 120 L190 134 L206 166 L170 166 L131 186 L92 166 L56 166 L72 134 L40 120 L70 98 L52 70 L86 64 L82 30 L112 40 Z', '#e03a3a', 9, 'miter')), // MOOFIE: boss wolf, red spiky mane
  boar_1: () => svg(263, 300, bad.e(76, 104, '#6b4a2a', 131, 124) + bad.p('M131 26 L146 60 L140 100 L148 140 L131 170 L114 140 L122 100 L116 60 Z', '#3a2616', 0)
    + bad.c(52, '#6b4a2a', 131, 218) + mirror(263, bad.p('M108 254 C96 270 92 284 100 292 C108 280 116 270 120 260 Z', '#f1e6cf')) + bad.e(26, 18, '#9a6b43', 131, 252) + madEyes(131, 206)), // Boar
  yeti_1: () => svg(263, 300, mirror(263, bad.e(30, 46, '#eef4f8', 50, 206)) + bad.e(96, 110, '#eef4f8', 131, 132) + bad.c(54, '#bfe6ff', 131, 220) + madEyes(131, 212, 20)
    + bad.p('M108 244 H154 L146 262 L138 250 L131 264 L124 250 L116 262 Z', '#ffffff', 5, 'miter')), // Yeti
};
// Crab King (640 x 640, drawn twice the size of a crab): red shell, gold crown, big claws
A.crab_1 = () => { const s = 2; const g = (x) => `<g transform="scale(${s})">${x}</g>`;
  return svg(640, 640, g(mirror(320, bad.p('M110 200 C70 210 40 240 38 280 C60 272 80 272 96 276 C80 296 84 316 100 322 C116 300 124 270 128 236 Z', '#e8463c'))
    + mirror(320, bad.line('M110 150 L60 120 M106 170 L50 170 M110 130 L74 90', BAD, 9))
    + bad.c(84, '#e8463c', 160, 160) + bad.p('M120 108 L132 76 L146 100 L160 68 L174 100 L188 76 L200 108 Z', '#f2c832', 7, 'miter') + madEyes(160, 196, 26))); };
// MOOSTAFA (256 x 256): a raider in a dark hood with a spiked club
A.enemy = () => svg(256, 256, bad.line('M150 150 L214 214', '#6b4a2a', 16) + bad.p('M232 196 L244 214 L232 232 L214 244 L196 232 L184 214 L196 196 L214 184 Z', '#8a9098', 7, 'miter')
  + bad.c(64, '#3a3d42', 112, 128) + mirror(224, bad.p('M70 90 L56 52 L92 74 Z', '#c9ccd2', 7, 'miter')) + madEyes(112, 138, 22));
// Treasure (128 x 128): a chest, gold lock
A.crate_1 = () => svg(128, 128, ok.p('M14 30 H114 V104 H14 Z', '#9a6b43', 6, 'miter') + ok.line('M14 54 H114', OUT, 6) + ok.p('M54 46 H74 V72 H54 Z', '#f2c832', 5, 'miter'));

module.exports = () => {
  const out = {};
  for (const k of Object.keys(A)) out['animals/' + k + '.png'] = A[k]();
  return out;
};
