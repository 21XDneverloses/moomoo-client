'use strict';
// "Minimal PvP" hats: seen from above like the game's (front = top of the
// picture, the head is the circle of radius ~75 in the middle). Flat colours,
// one outline, no shading, but each keeps the one thing players know it by
// (Bull Helmet's horns, Soldier's stripes, Booster's arrow ...) and gets its
// own colour, so it can be told apart at a glance in a fight.
const X = 128, OUT = '#2b2d31', W = 6;
const svg = (b) => `<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256" viewBox="0 0 256 256">${b}</svg>`;
const c = (r, f, x = X, y = X, sw = W) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}"` : ''}/>`;
const e = (rx, ry, f, x = X, y = X, sw = W) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}"` : ''}/>`;
const p = (d, f, sw = W, j = 'round') => `<path d="${d}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}" stroke-linejoin="${j}"` : ''}/>`;
const line = (d, col, w) => `<path d="${d}" fill="none" stroke="${col}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
const r = (x, y, w, h, f, rx = 6, sw = W) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${f}"${sw ? ` stroke="${OUT}" stroke-width="${sw}"` : ''}/>`;
const poly = (pts) => 'M' + pts.map((q) => q.map((v) => v.toFixed(1)).join(' ')).join('L') + 'Z';
const ngon = (n, rad, rot = 0, x = X, y = X) => poly([...Array(n)].map((_, i) => [x + rad * Math.cos(rot + i * 2 * Math.PI / n), y + rad * Math.sin(rot + i * 2 * Math.PI / n)]));
const star = (n, ro, ri, x = X, y = X, rot = -Math.PI / 2) => poly([...Array(n * 2)].map((_, i) => { const t = rot + i * Math.PI / n, q = i % 2 ? ri : ro; return [x + q * Math.cos(t), y + q * Math.sin(t)]; }));
const mir = (s) => s + `<g transform="translate(256 0) scale(-1 1)">${s}</g>`;
const rot = (deg, s) => `<g transform="rotate(${deg} ${X} ${X})">${s}</g>`;
// pieces
const dome = (f, rad = 84) => c(rad, f);
const brim = (f, band, top, rb = 94) => c(rb, f) + c(62, band) + c(48, top);
const ears = (f, inner, y = 66, dx = 66, rad = 26) => mir(c(rad, f, X - dx, y) + (inner ? c(rad * 0.5, inner, X - dx, y, 0) : ''));
const eyes = (y = 96, dx = 30, rad = 9) => mir(c(rad, OUT, X - dx, y, 0));
const horn = (d, f = '#f1e6cf') => mir(p(d, f, W, 'miter'));

const H = {
  // ---- animal heads: the animal's colours, snout to the front ----
  28: () => horn('M70 82 C52 64 46 40 54 18 C64 42 80 56 98 64 Z') + ears('#ffffff', '#f4a6a0', 104, 92, 22) + dome('#ffffff') + c(28, '#2b2d31', 82, 150, 0) + c(22, '#2b2d31', 176, 120, 0) + e(40, 26, '#f4a6a0', X, 64) + mir(c(6, OUT, X - 16, 64, 0)) + eyes(), // Moo Head
  29: () => ears('#f7b6c2', '#e98ea0', 66, 62, 24) + dome('#f7b6c2') + e(36, 24, '#e98ea0', X, 62) + mir(c(7, OUT, X - 14, 62, 0)) + eyes(), // Pig Head
  30: () => ears('#d9b88a', null, 86, 78, 22) + dome('#d9b88a') + p('M70 70 C70 30 186 30 186 70 C200 80 180 98 166 92 C156 104 100 104 90 92 C76 98 56 80 70 70 Z', '#ffffff') + eyes(110), // Fluff Head
  36: () => ears('#2b2d31', null, 66, 60, 26) + dome('#ffffff') + mir(e(18, 24, '#2b2d31', X - 32, 92, 0) + c(6, '#ffffff', X - 32, 88, 0)) + e(20, 14, '#2b2d31', X, 58, 0), // Pandou Head
  37: () => ears('#9a6b43', '#d7b48a', 66, 62, 26) + dome('#9a6b43') + e(34, 24, '#d7b48a', X, 64) + c(9, OUT, X, 56, 0) + eyes(), // Bear Head
  38: () => mir(c(24, '#9a6b43', 36, 112) + c(13, '#e0bf8c', 36, 112, 0)) + dome('#9a6b43') + p('M68 104 C64 60 104 44 128 62 C152 44 192 60 188 104 C188 130 68 130 68 104 Z', '#e0bf8c') + eyes(88, 24) + mir(c(5, OUT, X - 10, 110, 0)), // Monkey Head
  44: () => ears('#f4f7fa', '#c9d3dc', 64, 62, 24) + dome('#f4f7fa') + e(32, 22, '#c9d3dc', X, 62) + c(9, OUT, X, 54, 0) + eyes(), // Polar Head
  // ---- caps & small hats ----
  45: () => dome('#e8c79a', 78) + mir(p('M128 78 C100 86 70 72 48 40 C80 52 100 56 128 62 Z', '#e8463c') + p('M128 92 C96 104 62 104 30 86 C64 80 96 82 128 80 Z', '#3f7fe0')) + p(star(4, 26, 10, X, 72), '#f2c832', W, 'miter') + c(14, '#e8463c', X, 120), // Shame! (clown: coloured moustache, red nose)
  51: () => e(76, 62, '#ffffff', X, 120) + c(22, '#2b2d31', 100, 140, 0) + c(16, '#2b2d31', 158, 120, 0) + e(34, 22, '#f4a6a0', X, 60), // Moo Cap
  50: () => e(76, 62, '#d6383a', X, 124) + e(40, 20, '#d6383a', X, 60) + p('M128 64 C140 38 168 32 182 38 C172 60 150 68 128 64 Z', '#5fae3c'), // Apple Cap
  35: () => c(44, '#c8353a') + line('M128 128 C150 140 172 128 178 110', '#f2c832', 10) + c(12, '#f2c832', 178, 108), // Fez Hat
  8: () => dome('#d64a3c') + c(40, '#f29a2e') + line('M100 128 H156', OUT, 8), // Bummle Hat
  15: () => dome('#4f86d8') + c(26, '#ffffff', X, 58), // Winter Cap
  9: () => dome('#f2c832') + r(104, 30, 48, 30, '#fff4b0', 10) + r(114, 22, 28, 12, '#2b2d31', 4, 0), // Miners Helmet: the lamp at the front
  48: () => `<circle cx="${X}" cy="${X}" r="46" fill="none" stroke="${OUT}" stroke-width="26"/><circle cx="${X}" cy="${X}" r="46" fill="none" stroke="#f7d84a" stroke-width="16"/>`, // Halo
  // ---- brims (the hat is wider than the head) ----
  2: () => brim('#e3c77a', '#c49a46', '#ecd592'), // Straw Hat
  5: () => brim('#8a5a32', '#3d2a1c', '#a36d40'), // Cowboy Hat
  4: () => brim('#6f7a3a', '#3e4422', '#87924a'), // Ranger Hat
  18: () => brim('#cdb48a', '#7a5a34', '#ddc69e') + p('M150 40 C200 24 226 46 222 66 C200 58 174 56 150 54 Z', '#d6383a'), // Explorer Hat: red feather
  32: () => brim('#3a3d4a', '#22242b', '#4a4e5e') + p('M120 30 C150 4 204 18 214 56 C190 40 160 40 136 52 Z', '#d6383a'), // Musketeer Hat: red plume
  // ---- gear & helmets ----
  31: () => p('M128 30 C150 30 158 62 170 76 C196 70 230 84 238 104 C212 112 186 112 176 124 C186 150 190 196 170 220 C158 196 146 176 128 168 C110 176 98 196 86 220 C66 196 70 150 80 124 C70 112 44 112 18 104 C26 84 60 70 86 76 C98 62 106 30 128 30 Z', '#f59a3c') + eyes(84, 22, 8), // Flipper Hat
  1: () => dome('#4a4d55') + c(44, '#8bc34a') + p('M84 88 A60 60 0 0 1 172 88', 'none', 0) + line('M80 92 A62 62 0 0 1 176 92', '#f2c832', 10), // Marksman Cap: the green lens
  10: () => p('M128 26 C160 24 168 44 188 50 C214 58 224 86 216 108 C232 130 222 162 198 170 C196 196 170 218 144 210 C128 230 96 226 86 206 C58 208 38 184 44 160 C22 144 24 108 46 96 C40 66 66 42 96 46 C104 32 112 26 128 26 Z', '#5e9a3e') + c(14, '#d6383a', 96, 92) + c(14, '#d6383a', 168, 104) + c(14, '#d6383a', 118, 170), // Bush Gear
  6: () => dome('#9aa0a8') + c(54, '#6c727a') + r(96, 80, 16, 96, '#e6e8eb', 6, 0) + r(120, 74, 16, 108, '#e6e8eb', 6, 0) + r(144, 80, 16, 96, '#e6e8eb', 6, 0), // Soldier Helmet: the stripes
  59: () => dome('#6f7a3a') + c(54, '#87924a') + line('M96 110 L128 146 L160 110', '#2b2d31', 14), // Scout Hat: the chevron
  23: () => dome('#5d636b') + e(16, 58, '#8bd43a'), // Anti Venom Gear: green slit
  13: () => dome('#6a5f8e') + c(48, '#ffffff') + r(118, 92, 20, 72, '#e03a3a', 4, 0) + r(92, 118, 72, 20, '#e03a3a', 4, 0), // Medic Gear: red cross
  42: () => dome('#3c4f8e') + p('M44 128 C44 190 90 224 128 224 C166 224 212 190 212 128 C190 150 166 158 128 158 C90 158 66 150 44 128 Z', '#c9ccd2') + mir(e(26, 18, '#ff59d6', 98, 50)), // Enigma Hat: beard + pink goggles
  43: () => dome('#2f5fb8') + p('M140 40 L96 136 H126 L112 214 L164 112 H132 Z', '#f2c832', W, 'miter'), // Blitz Hat: lightning
  49: () => p(star(12, 100, 86, X, X, 0), '#5e9a3e', W, 'miter') + c(70, '#5e9a3e', X, X, 0) + `<text x="128" y="146" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="52" fill="#ffffff" stroke="${OUT}" stroke-width="4" paint-order="stroke">XIII</text>`, // Bob XIII Hat: the cog
  57: () => dome('#f08a24', 90) + line('M128 38 V22', '#4a7a26', 14) + p('M82 98 L106 98 L94 76 Z', '#2b2d31', 0) + p('M150 98 L174 98 L162 76 Z', '#2b2d31', 0) + p('M76 140 L96 156 L112 142 L128 158 L144 142 L160 156 L180 140 C170 176 86 176 76 140 Z', '#2b2d31', 0), // Pumpkin
  // ---- PvP gear: the loud ones ----
  7: () => horn('M84 76 C64 64 34 58 18 30 C10 64 30 98 66 110 Z') + dome('#4a4d55') + p(ngon(6, 40, -Math.PI / 2), '#e03a3a', W, 'miter'), // Bull Helmet: big horns, red
  26: () => horn('M70 84 C60 60 58 34 66 6 C80 30 94 52 102 74 Z') + dome('#8a5a32') + p(ngon(6, 40, -Math.PI / 2), '#c9ccd2', W, 'miter'), // Barbarian Armor: horns up, bronze
  46: () => horn('M76 120 C46 124 22 150 18 186 C44 166 64 158 88 152 Z') + dome('#9a6b43') + `<circle cx="${X}" cy="70" r="22" fill="none" stroke="${OUT}" stroke-width="18"/><circle cx="${X}" cy="70" r="22" fill="none" stroke="#f2c832" stroke-width="9"/>` + eyes(110, 28, 8), // Bull Mask: tusks + gold nose ring
  22: () => dome('#5d636b') + c(56, '#7d838b') + p('M104 40 C104 20 152 20 152 40 L148 150 C146 176 110 176 108 150 Z', '#e03a3a'), // Emp Helmet: the red strip
  12: () => dome('#5d636b') + p('M128 34 L184 98 H152 V186 H104 V98 H72 Z', '#d7f05a', W, 'miter'), // Booster Hat: the arrow
  60: () => p(star(10, 104, 86, X, X), '#bfe6ff', W, 'miter') + dome('#7fc4ec', 80) + r(96, 80, 16, 96, '#ffffff', 6, 0) + r(120, 74, 16, 108, '#ffffff', 6, 0) + r(144, 80, 16, 96, '#ffffff', 6, 0), // Frost Helm: icy, spiky rim
  61: () => p(star(14, 100, 84, X, X), '#d6383a', W, 'miter') + dome('#e8463c', 80) + line('M128 70 V186 M80 96 L176 160 M176 96 L80 160', '#b02a2a', 8), // Crab Shell
  21: () => dome('#3a3d42') + p('M60 128 C60 60 196 60 196 128 C176 110 156 104 128 104 C100 104 80 110 60 128 Z', '#f1f1ee') + p('M128 108 L148 40 L108 40 Z', '#2b2d31', 0), // Plague Mask: white hood + beak
  20: () => dome('#5d636b') + c(56, '#4a4d55') + p(star(5, 50, 22, X, 60), '#f2c832', W, 'miter'), // Samurai Armor: gold crest
  58: () => horn('M80 86 C56 72 34 46 34 14 C58 40 82 50 104 58 Z', '#c9ccd2') + p(star(8, 102, 78, X, X), '#1f2024', W, 'miter') + dome('#2b2d31', 80) + p('M128 52 L150 128 L128 200 L106 128 Z', '#e03a3a', 0), // Dark Knight: black, spikes, red visor
  27: () => mir(p('M70 60 C40 60 18 84 14 112 L50 100 L26 140 L62 124 L46 166 C80 150 96 120 96 96 Z', '#f2c832', W, 'miter')) + dome('#3a3d42', 74) + r(112, 60, 32, 136, '#f2c832', 6), // Scavenger Gear: gold claws
  40: () => horn('M86 70 C70 50 66 28 74 6 C90 28 100 44 108 60 Z', '#f1e6cf') + dome('#6c727a', 92) + c(46, '#4aa3a0') + r(100, 152, 56, 22, '#4a4d55', 6), // Tank Gear: heavy, teal hatch
  52: () => mir(p('M66 64 L42 48 L54 80 L30 82 L56 102 L36 124 L66 124 Z', '#c9ccd2', W, 'miter')) + dome('#3a3d42') + p('M128 40 C150 70 170 90 170 130 C170 170 150 196 128 206 C106 196 86 170 86 130 C86 90 106 70 128 40 Z', '#f1f1ee'), // Thief Gear: white face, grey fur
  55: () => mir(p('M54 66 L28 42 L36 82 Z', '#b08d2a', W, 'miter')) + dome('#8a7a2a', 88) + p('M128 40 L180 80 L160 120 L96 120 L76 80 Z', '#5a5022') + p('M112 112 C112 170 128 210 128 210 C128 210 144 170 144 112 Z', '#e03a3a'), // Bloodthirster: red tongue
  56: () => p('M128 22 C196 22 224 82 216 140 C210 196 172 226 128 226 C84 226 46 196 40 140 C32 82 60 22 128 22 Z', '#3a2f52') + p('M70 70 C100 90 156 90 186 70 C180 110 158 128 128 128 C98 128 76 110 70 70 Z', '#5b4a80') + mir(e(12, 7, '#e03a3a', 104, 92, 0)), // Assassin Gear: dark hood, red eyes
  // ---- hats with a part that spins on top (base / top / shop icon) ----
  11: () => dome('#5d636b', 80), // Spike Gear (base)
  '11_top': () => p(star(10, 116, 82), '#c2c6cc', W, 'miter') + `<circle cx="${X}" cy="${X}" r="82" fill="none" stroke="#e03a3a" stroke-width="10"/>`, // the spinning spike ring
  14: () => dome('#5d636b', 80), // Windmill Hat (base)
  '14_top': () => [0, 90, 180, 270].map((a) => rot(a, r(X - 15, 10, 30, 118, '#f2c832', 4))).join('') + c(24, '#6b4a2a'), // the spinning blades
  53: () => dome('#e0532a', 80), // Turret Gear (base): orange-red like the turret
  '53_top': () => r(X - 20, 4, 40, 110, '#2b2d31', 8) + c(44, '#4a4d55'), // the barrel that turns
};
H['11_p'] = () => H['11_top']() + H[11]();
H['14_p'] = () => H[14]() + H['14_top']();
H['53_p'] = () => H[53]() + H['53_top']();

module.exports = () => {
  const out = {};
  for (const k of Object.keys(H)) out['hats/hat_' + k + '.png'] = svg(H[k]());
  return out;
};
