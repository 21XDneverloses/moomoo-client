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

// ---- redone after review: traced from the game's own hats (same layout, same
// feature positions, front = top), with a cleaner outline and more contrast.
const eye2 = (x, y, rad = 11) => c(rad, OUT, x, y, 0) + c(rad * 0.38, '#ffffff', x - rad * 0.3, y - rad * 0.35, 0);
const eyes2 = (y, dx, rad) => eye2(X - dx, y, rad) + eye2(X + dx, y, rad);
// game animal heads: round head, face at the front (top), two big ear/paw lobes at the back corners
const head = (fur, lobe, inner, face, back = '') => mir(p('M70 168 C40 170 22 196 30 222 C46 230 76 222 96 196 Z', lobe) + (inner ? `<path d="M64 184 C46 190 40 206 46 216 C60 214 76 204 86 192 Z" fill="${inner}"/>` : '')) + back + c(92, fur, X, 122) + face;
H[29] = () => head('#f9d0d6', '#e8a8b2', null, e(36, 24, '#f2b8c0', X, 44) + e(7, 10, '#c07884', X - 14, 44, 0) + e(7, 10, '#c07884', X + 14, 44, 0) + eyes2(100, 26, 11)); // Pig Head
H[44] = () => head('#f2f2f2', '#f2f2f2', '#c8c8c8', e(24, 34, '#cfcfcf', X, 52, 0) + c(11, OUT, X, 70, 0) + eyes2(106, 26, 11)); // Polar Head
H[38] = () => head('#a07c52', '#f0c870', null, c(36, '#f0c870', X - 30, 84, 0) + c(36, '#f0c870', X + 30, 84, 0) + e(30, 26, '#f0c870', X, 60, 0) + `<path d="M58 84 C58 40 198 40 198 84 C198 118 170 126 128 124 C86 126 58 118 58 84 Z" fill="none" stroke="${OUT}" stroke-width="${W}"/>` + c(6, OUT, X - 12, 50, 0) + c(6, OUT, X + 12, 50, 0) + eyes2(98, 26, 11),
  mir(p('M64 176 C40 186 30 210 40 226 C60 226 80 210 92 192 Z', '#a07c52'))); // Monkey Head
H[36] = () => head('#efefef', '#4a4a4a', null, mir(e(30, 24, '#4a4a4a', X - 34, 92, 0)) + e(16, 10, OUT, X, 58, 0) + eyes2(94, 32, 10)); // Pandou Head
H[37] = () => head('#a5855f', '#a5855f', '#e6e2da', e(18, 28, '#efefef', X, 46, 0) + c(9, OUT, X, 56, 0) + eyes2(100, 26, 11)); // Bear Head
H[28] = () => mir(p('M92 172 C80 190 74 210 82 232 C96 216 106 200 112 184 Z', '#d6c2a2')) + head('#ffffff', '#4a4a4a', null, e(36, 24, '#e8c0c6', X, 44) + e(7, 10, '#b07884', X - 14, 44, 0) + e(7, 10, '#b07884', X + 14, 44, 0) + eyes2(104, 26, 11)); // Moo Head
H[30] = () => head('#ecd0a2', '#ecd0a2', '#f4c8d8', c(16, '#d8a88a', X - 50, 74, 0) + c(16, '#d8a88a', X + 50, 74, 0) + line('M128 32 V58', OUT, 6) + eyes2(106, 22, 10)
  + p('M84 196 C70 176 92 160 108 170 C116 154 140 154 148 170 C164 160 186 176 172 196 C180 214 160 228 146 218 C136 232 120 232 110 218 C96 228 76 214 84 196 Z', '#f4f4f0')); // Fluff Head: face front, wool at the back
H[57] = () => rot(180, dome('#f08a24', 90) + line('M128 38 V22', '#4a7a26', 14) + p('M82 98 L106 98 L94 76 Z', '#2b2d31', 0) + p('M150 98 L174 98 L162 76 Z', '#2b2d31', 0) + p('M76 140 L96 156 L112 142 L128 158 L144 142 L160 156 L180 140 C170 176 86 176 76 140 Z', '#2b2d31', 0)); // Pumpkin: stem at the back like the game's
H[49] = () => p('M62 50 H194 C222 50 236 74 236 128 C236 182 222 206 194 206 H62 C34 206 20 182 20 128 C20 74 34 50 62 50 Z', '#6f9a3a') + [...Array(10)].map((_, i) => rot(i * 36 + 18, r(X - 10, 8, 20, 24, '#8a9098', 4, 5))).join('') + p('M62 50 H194 C222 50 236 74 236 128 C236 182 222 206 194 206 H62 C34 206 20 182 20 128 C20 74 34 50 62 50 Z', '#6f9a3a')
  + `<text x="128" y="146" transform="rotate(180 128 128)" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="54" fill="#ffffff" stroke="${OUT}" stroke-width="4" paint-order="stroke">XIII</text>`; // Bob XIII Hat
H[45] = () => mir(p('M92 160 C60 170 30 200 20 236 C44 224 70 214 96 196 Z', '#4f86d8') + p('M150 160 C186 170 214 196 226 230 C200 220 176 212 150 196 Z', 'none', 0)) + p('M164 160 C196 172 222 200 230 236 C206 224 182 214 158 198 Z', '#e8463c') + p('M92 160 C60 170 30 200 20 236 C44 224 70 214 96 196 Z', '#4f86d8')
  + p('M128 168 C150 200 150 230 128 248 C106 230 106 200 128 168 Z', '#f6c832') + c(84, '#f6e3c8', X, 118) + r(116, 6, 24, 56, '#e8463c', 10) + c(14, '#f2a6a0', X - 44, 104, 0) + c(14, '#f2a6a0', X + 44, 104, 0)
  + eyes2(96, 24, 10) + c(16, '#e8302a', X, 124) + p('M84 152 C104 170 152 170 172 152', 'none') + line('M86 152 C106 172 150 172 170 152', '#e8302a', 8); // Shame!: clown face, red nose and smile, rainbow hair
H[46] = () => mir(p('M66 170 C40 176 22 200 26 232 C40 218 60 210 80 204 Z', '#e8dcc4')) + c(92, '#a07c52', X, 122) + e(42, 30, '#d8d2c8', X, 58) + `<path d="M108 58 A20 20 0 0 1 148 58" fill="none" stroke="${OUT}" stroke-width="16"/><path d="M108 58 A20 20 0 0 1 148 58" fill="none" stroke="#f2c832" stroke-width="8"/>` + eyes2(110, 26, 11); // Bull Mask
H[6] = () => p('M60 56 H196 C228 56 244 84 244 128 C244 172 228 200 196 200 H60 C28 200 12 172 12 128 C12 84 28 56 60 56 Z', '#8a9098') + c(66, '#c2c6cc') + c(46, '#8a9098') + r(106, 96, 16, 64, '#e6e8eb', 4, 5) + r(134, 96, 16, 64, '#e6e8eb', 4, 5); // Soldier Helmet
H[11] = () => c(88, '#a8963c') + p('M40 128 C40 60 216 60 216 128 C190 110 160 104 128 104 C96 104 66 110 40 128 Z', '#9aa0a8') + eyes2(76, 26, 10); // Spike Gear (base): grey top, gold face
H['11_top'] = () => p(star(4, 118, 40, X, X, -Math.PI / 2), '#9aa0a8', W, 'miter') + c(54, '#d8c25a'); // the spinning 4-point spike star
H['11_p'] = () => H['11_top']() + `<g transform="translate(128 128) scale(0.62) translate(-128 -128)">${H[11]()}</g>`;
H[53] = () => c(88, '#8a6e50'); // Turret Gear (base): the game's brown
H['53_top'] = () => r(X - 22, 8, 44, 80, '#9aa0a8', 6) + c(50, '#9aa0a8'); // the turret on top
H['53_p'] = () => H[53]() + H['53_top']();
H[40] = () => mir(p('M54 104 C30 92 14 104 8 126 C26 122 42 124 58 132 Z', '#e8dcc4') + p('M96 176 C88 200 92 222 106 240 C112 220 112 200 112 182 Z', '#e8dcc4')) + c(92, '#9aa0a8', X, 122) + p('M48 96 C48 40 208 40 208 96 C180 84 156 80 128 80 C100 80 76 84 48 96 Z', '#6f8c82') + eyes2(64, 22, 9) + `<path d="M100 92 A28 22 0 0 1 156 92" fill="none" stroke="${OUT}" stroke-width="16"/><path d="M100 92 A28 22 0 0 1 156 92" fill="none" stroke="#f0a040" stroke-width="8"/>`
  + mir(p('M100 130 C86 160 92 190 110 206 C112 184 114 160 116 140 Z', '#e8dcc4')); // Tank Gear: grey dome, teal cap, orange visor, tusks
H[52] = () => p(star(30, 116, 104, X, X), '#f4f4f4', 5, 'miter') + mir(c(24, '#e8d2b0', 50, 34)) + c(96, '#6c6e72', X, X) + p('M40 96 C40 40 216 40 216 96 C190 84 160 80 128 80 C96 80 66 84 40 96 Z', '#8a8e94') + p('M128 74 C150 100 164 130 160 168 C154 200 140 214 128 226 C116 214 102 200 96 168 C92 130 106 100 128 74 Z', '#f4f4f4'); // Thief Gear: raccoon mask, white blaze, white fur rim
H[55] = () => mir(p('M44 96 L20 78 L34 112 Z', '#d8c25a', 5, 'miter') + c(20, '#c0464a', 56, 162)) + c(94, '#8a8a3a') + p('M60 60 H112 V40 H144 V60 H196 C196 90 180 100 160 100 H96 C76 100 60 90 60 60 Z', '#5a5a22') + p('M70 110 C90 100 166 100 186 110', 'none') + p('M112 130 C112 180 128 224 128 224 C128 224 144 180 144 130 Z', '#c0464a'); // Bloodthirster
H[58] = () => mir(p('M70 92 C44 82 22 92 10 122 C34 118 52 120 70 128 Z', '#c2c6cc') + p('M56 60 L40 30 L74 50 Z', '#c2c6cc', 5, 'miter') + p('M48 170 L22 182 L52 192 Z', '#c2c6cc', 5, 'miter')) + p(star(10, 100, 84, X, X), '#4a4d52', W, 'miter') + c(80, '#3a3d42') + p('M108 40 H148 V112 H108 Z', '#2b2d31', 0) + p('M128 150 L144 176 L128 232 L112 176 Z', '#c2c6cc'); // Dark Knight: dark spiked helm, horns, crest
H[56] = () => c(92, '#5c5a6c') + p('M44 72 L52 26 L88 50 C110 40 146 40 168 50 L204 26 L212 72 C210 120 170 150 128 196 C86 150 46 120 44 72 Z', '#8a8496') + c(8, '#e0464a', X - 22, 64, 4) + c(8, '#e0464a', X + 22, 64, 4); // Assassin Gear: grey hood V, red eyes

// caps the game draws as a bowl over the back of the head
const bowl = 'M34 96 C34 44 222 44 222 96 C222 168 176 214 128 214 C80 214 34 168 34 96 Z';
H[15] = () => p(bowl, '#5a8ae0') + c(30, '#ffffff', X, 176); // Winter Cap: white pompom at the back
H[8] = () => p(bowl, '#d65a4c') + c(30, '#f2a66a', X, 176); // Bummle Hat
H[22] = () => p(bowl, '#8a9098') + `<path d="M60 92 C60 62 196 62 196 92" fill="none" stroke="#c2c6cc" stroke-width="12"/><path d="M84 100 C84 80 172 80 172 100" fill="none" stroke="#c2c6cc" stroke-width="10"/>` + p('M108 104 C108 96 148 96 148 104 L144 190 C140 214 116 214 112 190 Z', '#d84a4a'); // Emp Helmet: red drop at the back
H[51] = () => p('M44 160 C30 110 70 70 128 70 C196 70 230 110 214 160 C204 200 160 214 128 214 C92 214 52 200 44 160 Z', '#ffffff') + c(24, '#2b2d31', 80, 172, 0) + c(18, '#2b2d31', 190, 150, 0) + p('M110 96 H172 C192 96 196 140 172 144 H110 C90 140 90 96 110 96 Z', '#f2b8c0') + e(6, 9, '#b07884', 124, 120, 0) + e(6, 9, '#b07884', 156, 120, 0); // Moo Cap
H[50] = () => p('M40 160 C30 110 70 76 128 76 C190 76 228 110 216 160 C206 200 164 212 128 212 C90 212 50 200 40 160 Z', '#d0484a') + p('M40 140 C60 96 190 90 220 130 C190 112 70 116 40 140 Z', '#a8343a', 0) + c(26, '#ffffff', 150, 118) + c(10, '#d0484a', 154, 118, 0); // Apple Cap
H[31] = () => mir(p('M62 120 C30 132 14 160 18 186 C40 176 62 168 80 160 Z', '#f8a04a') + p('M86 190 C70 210 66 232 74 248 C94 236 106 222 112 206 Z', '#f8a04a')) + p('M168 46 C176 20 200 18 206 34 C196 48 184 54 168 56 Z', '#c0464a') + e(86, 78, '#f8a04a', X, 116) + eyes2(70, 26, 10); // Flipper Hat
H[27] = () => mir(p('M70 92 C40 70 14 76 4 96 C30 98 48 104 64 116 Z', '#f0b030') + p('M70 160 C40 182 14 176 4 156 C30 154 48 148 64 136 Z', '#f0b030')) + e(80, 66, '#6c6e72', X, X) + r(112, 74, 32, 108, '#f0b030', 6); // Scavenger Gear: gold claws out to the sides

// ---- second review: traced on a grid from the game's own hats, nothing added ----
const G = '#4d4f53'; // the game's outline grey
const q = (d, f, sw = 8) => `<path d="${d}" fill="${f}" stroke="${G}" stroke-width="${sw}" stroke-linejoin="round"/>`;
const qc = (rad, f, x = X, y = X, sw = 8) => `<circle cx="${x}" cy="${y}" r="${rad}" fill="${f}"${sw ? ` stroke="${G}" stroke-width="${sw}"` : ''}/>`;
const eyeG = (x, y, rad = 11) => qc(rad, G, x, y, 0) + qc(rad * 0.36, '#ffffff', x - rad * 0.28, y - rad * 0.32, 0);
const helm = 'M60 68 C100 58 156 58 196 68 C222 74 228 110 222 140 C212 190 172 222 128 222 C84 222 44 190 34 140 C28 110 34 74 60 68 Z';
const visor = (body, ring, bars) => qc(56, ring, X, 146) + qc(38, body, X, 146) + `<rect x="108" y="116" width="14" height="60" rx="3" fill="${bars}" stroke="${G}" stroke-width="5"/><rect x="134" y="116" width="14" height="60" rx="3" fill="${bars}" stroke="${G}" stroke-width="5"/>`;
const snow = q('M52 84 C62 56 92 52 108 60 C118 46 140 46 150 58 C168 50 196 56 204 82 C194 78 186 84 178 80 C168 88 156 80 148 86 C136 78 122 86 110 80 C98 88 86 80 76 86 C66 80 60 88 52 84 Z', '#f6f9fc', 6)
  + `<path d="M36 128 C30 140 36 150 44 148 C42 140 44 134 36 128 Z M220 128 C226 140 220 150 212 148 C214 140 212 134 220 128 Z" fill="#f6f9fc"/>`;
H[6] = () => q(helm, '#8f9094') + visor('#8f9094', '#c9cacd', '#c9cacd'); // Soldier Helmet
H[60] = () => q(helm, '#9dbcdc') + visor('#9dbcdc', '#d2e4f6', '#eef6ff') + snow + q('M128 20 L140 40 L134 62 H122 L116 40 Z', '#9fe0ff', 5) + q('M100 40 L108 52 L104 66 L94 64 L92 50 Z', '#9fe0ff', 4) + q('M156 40 L148 52 L152 66 L162 64 L164 50 Z', '#9fe0ff', 4); // Frost Helm: Soldier Helmet, iced over
H[21] = () => q(helm, '#6c6d71') + visor('#6c6d71', '#8f9094', '#8f9094') + snow; // Plague Mask: the dark helmet with a white top
H[40] = () => qc(92, '#8f9094', X, 132) + q('M44 104 C50 58 86 38 128 38 C170 38 206 58 212 104 C190 92 160 86 128 86 C96 86 66 92 44 104 Z', '#6f8f86')
  + eyeG(100, 72) + eyeG(156, 72) + `<path d="M106 112 A22 20 0 0 1 150 112" fill="none" stroke="${G}" stroke-width="18" stroke-linecap="round"/><path d="M106 112 A22 20 0 0 1 150 112" fill="none" stroke="#f6a04d" stroke-width="8" stroke-linecap="round"/>`
  + q('M58 122 C40 104 18 100 10 112 C22 124 40 136 62 142 Z', '#e2d1b0') + q('M198 122 C216 104 238 100 246 112 C234 124 216 136 194 142 Z', '#e2d1b0')
  + q('M98 136 C80 156 78 190 88 214 C100 196 108 170 112 146 Z', '#e2d1b0') + q('M158 136 C176 156 178 190 168 214 C156 196 148 170 144 146 Z', '#e2d1b0'); // Tank Gear
H[55] = () => [[40, 82], [216, 82], [34, 120], [222, 120]].map(([x, y]) => q(`M${x} ${y - 8} L${x + (x < X ? -14 : 14)} ${y} L${x} ${y + 8} Z`, '#e3c84a', 4)).join('')
  + q('M92 44 L118 52 V40 H138 V52 L164 44 L212 80 L218 140 C214 180 176 210 128 222 C80 210 42 180 38 140 L44 80 Z', '#a89c44')
  + `<path d="M70 86 L100 64 V100 H156 V64 L186 86 V122 C164 112 92 112 70 122 Z" fill="#7d7434"/><path d="M118 52 V100 H138 V52 Z" fill="#3e3a2a"/>`
  + `<ellipse cx="64" cy="172" rx="22" ry="14" fill="#c4534f" stroke="${G}" stroke-width="6"/><ellipse cx="192" cy="172" rx="22" ry="14" fill="#c4534f" stroke="${G}" stroke-width="6"/>`
  + q('M108 146 C108 136 148 136 148 146 L144 214 C140 240 116 240 112 214 Z', '#c4534f'); // Bloodthirster
H[56] = () => qc(92, '#555366', X, 138) + q('M44 74 C40 52 62 38 82 50 C104 40 152 40 174 50 C194 38 216 52 212 74 C200 122 152 160 128 198 C104 160 56 122 44 74 Z', '#7e7b8f')
  + `<ellipse cx="128" cy="78" rx="50" ry="24" fill="#90909a"/>` + qc(10, G, 110, 82, 0) + qc(4, '#d8545a', 110, 80, 0) + qc(10, G, 148, 80, 0) + qc(4, '#d8545a', 148, 78, 0); // Assassin Gear
H[52] = () => p(star(34, 116, 106, X, 126), '#f4f4f4', 5, 'miter') + qc(26, '#e8d2b0', 72, 42) + qc(26, '#e8d2b0', 184, 42) + qc(98, '#6c6d71', X, 128)
  + q('M36 116 C40 62 82 34 128 34 C174 34 216 62 220 116 C196 100 162 92 128 92 C94 92 60 100 36 116 Z', '#8f9094')
  + q('M128 74 C148 96 152 122 146 142 C142 160 160 170 162 190 L172 220 H84 L94 190 C96 170 114 160 110 142 C104 122 108 96 128 74 Z', '#f2f2f2'); // Thief Gear
H[58] = () => q('M68 84 L58 52 L88 70 Z', '#b9babd', 6) + q('M188 84 L198 52 L168 70 Z', '#b9babd', 6)
  + q('M62 140 C40 124 18 106 8 92 C14 128 34 154 60 164 Z', '#b9babd') + q('M194 140 C216 124 238 106 248 92 C242 128 222 154 196 164 Z', '#b9babd')
  + q('M54 206 L62 224 L76 214 Z', '#b9babd', 5) + q('M202 206 L194 224 L180 214 Z', '#b9babd', 5)
  + q('M92 44 L118 52 V40 H138 V52 L164 44 L210 80 L214 150 C206 196 170 216 128 222 C86 216 50 196 42 150 L46 80 Z', '#636468')
  + `<path d="M70 86 L100 64 V100 H156 V64 L186 86 V120 C164 110 92 110 70 120 Z" fill="#48494d"/><path d="M118 52 V100 H138 V52 Z" fill="#323336"/>`
  + q('M128 150 C140 160 140 172 128 178 C116 172 116 160 128 150 Z', '#b9babd', 5) + q('M128 178 C140 188 140 200 128 206 C116 200 116 188 128 178 Z', '#b9babd', 5) + q('M128 206 C140 216 138 228 128 238 C118 228 116 216 128 206 Z', '#b9babd', 5); // Dark Knight
// Monkey Head without the stray line
H[38] = () => head('#a07c52', '#f0c870', null, c(36, '#f0c870', X - 30, 84, 0) + c(36, '#f0c870', X + 30, 84, 0) + e(30, 26, '#f0c870', X, 60, 0) + c(6, OUT, X - 12, 50, 0) + c(6, OUT, X + 12, 50, 0) + eyes2(98, 26, 11),
  mir(p('M64 176 C40 186 30 210 40 226 C60 226 80 210 92 192 Z', '#a07c52')));
// Shame!: the clown's face points to the front (top) like the game's faces; rainbow hair at the back
H[45] = () => p('M164 160 C196 172 222 200 230 236 C206 224 182 214 158 198 Z', '#e8463c') + p('M92 160 C60 170 30 200 20 236 C44 224 70 214 96 196 Z', '#4f86d8')
  + p('M128 168 C150 200 150 230 128 248 C106 230 106 200 128 168 Z', '#f6c832') + c(84, '#f6e3c8', X, 118)
  + rot(180, c(14, '#f2a6a0', X - 44, 104, 0) + c(14, '#f2a6a0', X + 44, 104, 0) + eyes2(96, 24, 10) + line('M86 152 C106 172 150 172 170 152', '#e8302a', 8)) + c(16, '#e8302a', X, 112);

// Spike Gear, traced: grey cap with eyes over a gold face; the spinning star on top;
// the shop icon has the star turned to the diagonals over the hat
const sgBase = (rad) => qc(rad, '#a5974c') + q(`M${X - rad + 6} ${X - 6} C${X - rad + 6} ${X - rad * 1.1} ${X + rad - 6} ${X - rad * 1.1} ${X + rad - 6} ${X - 6} C${X + rad * 0.5} ${X - rad * 0.42} ${X - rad * 0.5} ${X - rad * 0.42} ${X - rad + 6} ${X - 6} Z`, '#8f9094', 6) + eyeG(X - rad * 0.36, X - rad * 0.58, rad * 0.14) + eyeG(X + rad * 0.36, X - rad * 0.58, rad * 0.14);
H[11] = () => sgBase(78);
H['11_top'] = () => q(star(4, 102, 36, X, X, -Math.PI / 2), '#a8abb0', 7) + qc(46, '#d2bf58');
H['11_p'] = () => sgBase(94) + q(star(4, 120, 40, X, X, -Math.PI / 4), '#a8abb0', 7) + qc(52, '#d2bf58');

// third review: Pig and Fluff hats get the game's ears (big lobes over the back corners of the head)
const earsOn = (fill, inner) => mir(q('M96 154 C66 128 34 130 24 148 C28 176 52 204 84 216 C88 192 90 172 96 154 Z', fill, 8) + (inner ? `<path d="M80 168 C60 152 42 152 38 160 C42 178 58 196 76 202 Z" fill="${inner}"/>` : ''));
H[29] = () => qc(92, '#f9d0d6', X, 128) + q('M92 60 C92 34 164 34 164 60 C164 82 92 82 92 60 Z', '#f2b8c0', 7) + e(8, 12, '#4a3a3e', X - 16, 60, 0) + e(8, 12, '#4a3a3e', X + 16, 60, 0) + eyeG(100, 104) + eyeG(156, 104) + earsOn('#eab0b6'); // Pig Head
H[30] = () => qc(92, '#ecd0a2', X, 126) + qc(16, '#d8a88a', X - 50, 74, 0) + qc(16, '#d8a88a', X + 50, 74, 0) + `<path d="M128 36 V66" stroke="${G}" stroke-width="6"/>` + q('M112 68 L144 68 L128 80 Z', G, 0) + eyeG(106, 112, 10) + eyeG(150, 112, 10)
  + earsOn('#ecd0a2', '#f4c8d8') + q('M84 196 C70 176 92 160 108 170 C116 154 140 154 148 170 C164 160 186 176 172 196 C180 214 160 228 146 218 C136 232 120 232 110 218 C96 228 76 214 84 196 Z', '#ecebe8', 7); // Fluff Head: wool on the back
// Bob XIII: rounded green body inside a full ring of gear teeth, text reads IIIX like the game's
H[49] = () => [...Array(11)].map((_, i) => rot(i * (360 / 11), `<rect x="116" y="22" width="24" height="30" rx="4" fill="#a5a7ab" stroke="${G}" stroke-width="7"/>`)).join('')
  + q('M50 92 C58 62 94 54 128 54 C162 54 198 62 206 92 C216 140 186 198 128 200 C70 198 40 140 50 92 Z', '#7e9a3a', 9)
  + `<text x="128" y="148" text-anchor="middle" font-family="Arial Black,Arial,sans-serif" font-weight="900" font-size="52" fill="#ffffff" stroke="${G}" stroke-width="9" paint-order="stroke">IIIX</text>`;
// Marksman Cap: olive brim, light green crown off to the side, yellow band, red feather at the back left
H[1] = () => q('M50 168 C30 176 22 194 30 200 C44 198 64 186 76 174 Z', '#c4534f', 7)
  + q('M40 110 C40 72 90 54 140 58 C196 62 222 90 214 140 C206 186 168 214 120 210 C70 206 40 160 40 110 Z', '#73923a', 9)
  + `<path d="M98 94 A62 62 0 0 1 200 126" fill="none" stroke="#f2c832" stroke-width="9" stroke-linecap="round"/>` + qc(56, '#9cbb58', 150, 148, 10);

module.exports = () => {
  const out = {};
  for (const k of Object.keys(H)) out['hats/hat_' + k + '.png'] = svg(H[k]());
  return out;
};
