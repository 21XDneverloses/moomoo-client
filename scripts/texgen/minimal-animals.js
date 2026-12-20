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
  pig_1: () => calm(ok.e(80, 100, '#f7b6c2', 131, 118), ok.c(54, '#f7b6c2', 131, 218) + mirror(263, ok.p('M118 172 C96 166 70 172 60 190 C66 204 82 206 96 196 C104 190 112 182 118 172 Z', '#eea2b0')) + ok.e(28, 18, '#e98ea0', 131, 250) + ok.e(6, 9, OUT, 120, 250, 0) + ok.e(6, 9, OUT, 142, 250, 0) + calmEyes(131, 222),
    ok.line('M131 24 C150 8 160 30 140 34', '#e98ea0', 10)),
  sheep_1: () => calm(ok.p('M131 18 C160 14 176 30 190 44 C216 52 222 84 214 104 C232 126 226 160 206 176 C204 196 176 206 131 204 C86 206 58 196 56 176 C36 160 30 126 48 104 C40 84 46 52 72 44 C86 30 102 14 131 18 Z', '#f4f4f0'),
    mirror(263, ok.p('M104 196 C86 180 68 176 56 182 C60 198 76 208 98 210 Z', '#e0bf8c') + `<path d="M96 200 C84 190 72 188 66 190 C70 200 80 204 94 206 Z" fill="#f4c8d8"/>`) + ok.c(48, '#e0bf8c', 131, 226) + calmEyes(131, 222, 18) + ok.p('M124 252 L138 252 L131 260 Z', OUT, 0)),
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

// ---- the bosses and big hostiles, traced from the game's own pictures (same
// layout and features) with fur edges and simple shading; red eyes say "hostile".
const fur = (cx, cy, rx, ry, n, d, a0 = 0, a1 = Math.PI * 2) => { const pts = [], full = a1 - a0 >= Math.PI * 2 - 1e-6;
  for (let i = 0; i <= n * 2; i++) { const t = a0 + (a1 - a0) * i / (n * 2), q = i % 2 ? 1 : 1 + d; pts.push([cx + rx * q * Math.cos(t), cy + ry * q * Math.sin(t)]); }
  return 'M' + pts.map((v) => v[0].toFixed(1) + ' ' + v[1].toFixed(1)).join('L') + (full ? 'Z' : ''); };
const P = (d, f, sw = 8) => `<path d="${d}" fill="${f}" stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="round"/>`;
const F = (d, f, o = 1) => `<path d="${d}" fill="${f}" opacity="${o}"/>`;
const C = (r, f, x, y, sw = 8) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}"` : ''}/>`;
const E = (rx, ry, f, x, y, sw = 8) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}"` : ''}/>`;
const L = (d, col, w) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const redEye = (x, y, r = 9) => C(r + 3, '#1a1b1e', x, y, 0) + C(r * 0.6, RED, x, y, 0);
// Yeti: white fur body, blue-grey face with a frown and teeth, big pale paws
A.yeti_1 = () => svg(263, 300, P(fur(131, 120, 104, 104, 22, 0.07), '#eef3f8') + F('M60 70 C80 40 120 30 150 34 C110 46 84 70 74 110 Z', '#ffffff', 0.9)
  + F(fur(131, 150, 90, 60, 14, 0.06, 0.1, Math.PI - 0.1), '#d3e2ee', 0.8)
  + mirror(263, P(fur(46, 230, 28, 40, 7, 0.12), '#eef3f8') + E(20, 14, '#bcd2e6', 46, 262, 6))
  + P(fur(131, 212, 62, 58, 16, 0.12), '#f4f7fa') + P('M92 200 C92 176 170 176 170 200 L168 244 C160 262 102 262 94 244 Z', '#a9c4de')
  + L('M98 196 L124 206 M164 196 L138 206', OUT, 7) + redEye(112, 212, 8) + redEye(150, 212, 8)
  + E(22, 14, '#7f8f9e', 131, 236, 6) + P('M110 248 H152 L148 262 H114 Z', '#ffffff', 5));
// Boar: brown body with a dark bristle mane down the back, head at the bottom with tusks
A.boar_1 = () => svg(263, 300, P('M131 18 C196 18 214 80 212 136 C210 182 190 206 131 210 C72 206 52 182 50 136 C48 80 66 18 131 18 Z', '#7a5338')
  + F('M80 60 C90 40 110 30 130 28 C104 44 92 70 88 104 Z', '#94694a') + P(fur(131, 104, 20, 86, 12, 0.9, -Math.PI / 2 - 1.2, -Math.PI / 2 + 1.2), '#3e2a20', 0)
  + `<path d="M131 22 L150 50 L140 60 L156 82 L142 92 L156 116 L140 126 L150 150 L131 176 L112 150 L122 126 L106 116 L120 92 L106 82 L122 60 L112 50 Z" fill="#3e2a20" stroke="${OUT}" stroke-width="6" stroke-linejoin="round"/>`
  + mirror(263, P('M82 186 L74 146 L110 168 Z', '#7a5338', 7) + F('M84 178 L80 156 L100 170 Z', '#c99a7a')) + P('M76 222 C76 178 186 178 186 222 C186 262 160 282 131 282 C102 282 76 262 76 222 Z', '#7a5338')
  + mirror(263, P('M98 248 C84 256 78 270 84 282 C94 272 100 264 108 258 Z', '#f1e6cf', 6)) + E(30, 22, '#9a6b4f', 131, 258, 7) + E(6, 8, OUT, 120, 258, 0) + E(6, 8, OUT, 142, 258, 0) + redEye(108, 220, 8) + redEye(154, 220, 8));
// MOOFIE: brown fur mane behind, dark body, a spiked tail on top, teal wolf head with a red gem
A.wolf_2 = () => svg(263, 300, P(fur(131, 140, 112, 112, 22, 0.08, Math.PI, Math.PI * 2), '#7a6040') + P('M24 140 H238 C238 210 200 236 131 236 C62 236 24 210 24 140 Z', '#7a6040', 0)
  + C(92, '#4a4d52', 131, 150) + P('M131 20 C150 20 158 40 150 60 C162 72 160 94 146 104 L131 150 L116 104 C102 94 100 72 112 60 C104 40 112 20 131 20 Z', '#3f5f55', 7)
  + mirror(263, P('M78 210 L70 156 L112 182 Z', '#3f5f55', 8) + F('M82 200 L78 170 L102 186 Z', '#2a403a'))
  + P(fur(131, 226, 64, 52, 14, 0.1), '#3f5f55') + P('M98 236 C98 212 164 212 164 236 L150 284 C144 294 118 294 112 284 Z', '#6f9a90', 7)
  + P('M131 188 L140 200 L131 212 L122 200 Z', '#e03a3a', 5) + redEye(108, 228, 8) + redEye(154, 228, 8) + E(9, 7, OUT, 131, 282, 0));
// Crab King (640 x 640, drawn at 2x): spiky red shell, gold crown, jointed legs, big claws
A.crab_1 = () => { const leg = (a) => P(`M${160 + 70 * Math.cos(a)} ${150 + 70 * Math.sin(a)} L${160 + 112 * Math.cos(a)} ${150 + 104 * Math.sin(a)} L${160 + 134 * Math.cos(a + (Math.cos(a) > 0 ? 0.35 : -0.35))} ${150 + 140 * Math.sin(a + (Math.cos(a) > 0 ? 0.35 : -0.35))}`, 'none', 0)
  + L(`M${160 + 70 * Math.cos(a)} ${150 + 70 * Math.sin(a)} L${160 + 112 * Math.cos(a)} ${150 + 104 * Math.sin(a)} L${160 + 134 * Math.cos(a + (Math.cos(a) > 0 ? 0.35 : -0.35))} ${150 + 140 * Math.sin(a + (Math.cos(a) > 0 ? 0.35 : -0.35))}`, OUT, 18)
  + L(`M${160 + 70 * Math.cos(a)} ${150 + 70 * Math.sin(a)} L${160 + 112 * Math.cos(a)} ${150 + 104 * Math.sin(a)} L${160 + 134 * Math.cos(a + (Math.cos(a) > 0 ? 0.35 : -0.35))} ${150 + 140 * Math.sin(a + (Math.cos(a) > 0 ? 0.35 : -0.35))}`, '#e8563a', 9);
  const claw = (s) => P(`M${160 + s * 34} 214 C${160 + s * 70} 216 ${160 + s * 90} 250 ${160 + s * 82} 290 L${160 + s * 64} 274 L${160 + s * 60} 296 C${160 + s * 30} 292 ${160 + s * 18} 262 ${160 + s * 24} 236 Z`, '#e8563a', 8) + F(`M${160 + s * 44} 226 C${160 + s * 64} 232 ${160 + s * 74} 252 ${160 + s * 72} 270 C${160 + s * 60} 258 ${160 + s * 50} 244 ${160 + s * 44} 226 Z`, '#ff8a6a', 0.9);
  const legs = [-0.5, -0.15, 0.2, 0.55].map((t) => leg(t) + leg(Math.PI - t)).join('');
  return svg(640, 640, `<g transform="scale(2)">${legs + claw(-1) + claw(1) + P(fur(160, 140, 84, 80, 16, 0.12), '#e0482e')
    + F('M98 106 C116 76 150 64 178 66 C140 80 118 104 110 140 Z', '#ff7a5a', 0.85) + [[120, 130], [196, 126], [150, 180], [176, 160], [132, 100]].map(([x, y]) => F(`M${x} ${y - 8} L${x + 8} ${y + 6} L${x - 8} ${y + 6} Z`, '#ff8a6a')).join('')
    + P('M130 82 L136 56 L148 74 L160 48 L172 74 L184 56 L190 82 Z', '#f6cf3a', 6) + mirror(320, L('M146 206 L140 180', OUT, 8) + C(9, '#f6cf3a', 140, 178, 5) + C(4, OUT, 140, 178, 0))}</g>`); };
// MOOSTAFA (256 x 256): horned helmet, fur collar, teal face with red eyes, spiked club to the right
A.enemy = () => svg(256, 256, P('M40 176 H190 L194 190 H40 Z', '#6b4a2a', 6) + P(fur(214, 184, 30, 34, 10, 0.25), '#8a8e9a', 6) + C(10, '#6a6e7a', 214, 184, 0)
  + P(fur(112, 128, 76, 70, 22, 0.1), '#9a7a52', 7) + mirror(224, P('M60 80 L50 46 L84 68 Z', '#6c727a', 7))
  + P('M48 118 C48 70 176 70 176 118 C176 140 160 150 112 150 C64 150 48 140 48 118 Z', '#6c727a', 7) + P('M112 60 L132 96 L120 140 L112 150 L104 140 L92 96 Z', '#3a3d42', 5)
  + P('M70 140 C70 120 154 120 154 140 L150 172 C140 186 84 186 74 172 Z', '#5f9a8a', 7) + redEye(94, 154, 8) + redEye(130, 154, 8));

module.exports = () => {
  const out = {};
  for (const k of Object.keys(A)) out['animals/' + k + '.png'] = A[k]();
  return out;
};
