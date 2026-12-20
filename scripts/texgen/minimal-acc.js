'use strict';
// "Minimal PvP" accessories, laid out like the game's own 200 x 200 files (the
// player's front is to the right; the game draws them behind the player, so
// capes sit at the back and wings reach out to both sides). Flat colours, one
// outline, the one thing each is known by.
const X = 100, OUT = '#2b2d31', W = 5;
const svg = (b) => `<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200" viewBox="0 0 200 200">${b}</svg>`;
const c = (r, f, x = X, y = X, sw = W) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}"` : ''}/>`;
const p = (d, f, sw = W, j = 'round') => `<path d="${d}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="${j}"` : ''}/>`;
const line = (d, col, w) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const poly = (pts) => 'M' + pts.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z';
const star = (n, ro, ri, x = X, y = X, rot = -Math.PI / 2) => poly([...Array(n * 2)].map((_, i) => { const t = rot + i * Math.PI / n, q = i % 2 ? ri : ro; return [x + q * Math.cos(t), y + q * Math.sin(t)]; }));
const flipY = (s) => s + `<g transform="translate(0 200) scale(1 -1)">${s}</g>`;
// a cape: a rounded square with its sign on it
const cape = (f, sign = '') => `<rect x="28" y="28" width="144" height="144" rx="34" fill="${f}" stroke="${OUT}" stroke-width="${W}"/>` + sign;
// a wing (the top one; flipY adds the bottom one): leaves the player's side and fans out
const wing = (f, edge) => flipY(p('M112 96 C104 70 92 40 98 6 C120 10 150 26 150 52 C136 50 128 52 124 60 C140 64 146 78 138 90 C128 86 120 90 116 98 Z', f) + (edge ? line('M108 80 C104 60 102 36 104 18', edge, 6) : ''));

const A = {
  12: () => svg(c(40, '#f4f7fa')), // Snowball
  9: () => svg(cape('#5e9a3e', p(star(7, 52, 34), '#3d7a26', 0))), // Tree Cape
  10: () => svg(cape('#8a9098', p('M60 62 H120 L152 100 L120 138 H60 Z', '#5d636b', 0))), // Stone Cape
  3: () => svg(cape('#c99a5a', c(12, '#5a3a22', 70, 66, 0) + c(14, '#5a3a22', 132, 80, 0) + c(11, '#5a3a22', 84, 130, 0) + c(9, '#5a3a22', 140, 138, 0))), // Cookie Cape
  8: () => svg(cape('#ffffff', c(24, '#2b2d31', 70, 70, 0) + c(20, '#2b2d31', 138, 112, 0) + c(14, '#2b2d31', 80, 140, 0))), // Cow Cape
  11: () => svg(line('M160 100 H84 C30 100 22 166 64 172 C96 176 102 132 76 128', OUT, 24) + line('M160 100 H84 C30 100 22 166 64 172 C96 176 102 132 76 128', '#9a6b43', 13)), // Monkey Tail
  17: () => svg(p('M36 24 H112 C176 24 184 100 184 100 C184 100 176 176 112 176 H36 Z', '#a8743c') + c(26, '#d6383a', 84, 70) + c(26, '#d6383a', 130, 100) + c(26, '#d6383a', 80, 132)), // Apple Basket
  6: () => svg(cape('#4f86d8', line('M100 52 V148 M58 76 L142 124 M58 124 L142 76', '#ffffff', 12))), // Winter Cape
  4: () => svg(cape('#f1f1ee', c(22, '#2b2d31', 82, 76, 0) + c(22, '#2b2d31', 82, 124, 0))), // Skull Cape
  5: () => svg(cape('#d6383a', p('M50 66 L96 100 L50 134 Z', '#2f3e6a', 0) + p('M104 66 L150 100 L104 134 Z', '#2f3e6a', 0))), // Dash Cape
  2: () => svg(cape('#3a3d42', p(star(5, 22, 9, 72, 70), '#f2c832', 0) + p(star(5, 22, 9, 130, 100), '#f2c832', 0) + p(star(5, 22, 9, 76, 134), '#f2c832', 0))), // Dragon Cape
  1: () => svg(cape('#d6383a', p('M52 100 L106 54 L156 100 L106 146 Z', '#f2c832', 0))), // Super Cape
  7: () => svg(cape('#4aa3a0', line('M70 60 C50 80 50 120 70 140 M130 60 C150 80 150 120 130 140', '#f08a24', 12))), // Troll Cape
  14: () => svg(flipY(p('M124 94 C90 80 70 46 84 4 C104 30 128 50 142 86 Z', '#f1e6cf', W, 'miter'))), // Thorns
  15: () => svg(p('M60 30 L170 100 L60 170 Z', 'none') + line('M60 30 L170 100 L60 170 M60 30 V170 M60 100 H170', '#8a5a32', 10) + p('M46 22 L66 22 L56 40 Z', '#f2c832', 4) + p('M46 178 L66 178 L56 160 Z', '#f2c832', 4)), // Blockades
  20: () => svg(line('M120 100 C80 100 70 140 40 140 C20 140 14 120 22 108', '#8a1d1d', 20) + line('M120 100 C80 100 70 140 40 140 C20 140 14 120 22 108', '#d6383a', 10) + p('M8 112 L22 84 L36 112 Z', '#d6383a', 4, 'miter')), // Devils Tail
  16: () => svg(p(star(16, 74, 64), '#a0a4aa', W, 'miter') + c(12, '#2b2d31', X, X, 0)), // Sawblade
  13: () => svg(wing('#ffffff')), // Angel Wings
  19: () => svg(wing('#2b2d31', '#4a4d55')), // Shadow Wings
  18: () => svg(wing('#d6383a', '#8a1d1d')), // Blood Wings
  21: () => { let lobe = ''; const cx = 70, cy = 100, RX = 46, RY = 92; const pt = (a, k = 1) => (cx + RX * k * Math.cos(a)).toFixed(1) + ' ' + (cy + RY * k * Math.sin(a)).toFixed(1);
    lobe += p(`M${cx} ${cy - 12} L${pt(-Math.PI / 2)} A${RX} ${RY} 0 0 1 ${pt(-0.06)} L${cx + 18} ${cy - 6} L${cx + 6} ${cy - 12} Z`, '#b9bcc2');
    for (let i = 1; i < 7; i++) { const a = -Math.PI / 2 + i * Math.PI * 0.46 / 7; lobe += line(`M${pt(a, 0.35)} L${pt(a, 0.9)}`, '#6c6e74', 4); }
    return svg(flipY(lobe)); }, // Corrupt X Wings: a ribbed fan behind you, curved edge toward you like the game's
// Corrupt X Wings: a ribbed fan spread out behind you, like the game's
};

module.exports = () => {
  const out = {};
  for (const k of Object.keys(A)) out['accessories/access_' + k + '.png'] = A[k]();
  return out;
};
