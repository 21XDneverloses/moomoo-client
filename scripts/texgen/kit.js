'use strict';
// Shared pieces for the MooMoo Client pack: the black-and-gold theme on top
// of the game-style drawing kit in paint.js. Flat colours, one shade step,
// the game's thick #525252 outline, round shapes, very sharp points only on
// blades, horns, spikes, claws and fangs.
const P = require('./paint');
const { tint, Doc, rrect, circ, ell, polyD, mirrorX, sh, mat } = P;

const GOLD = '#e0b23c';
const T = {
  gold: tint('gold', GOLD), goldc: tint('cloth', GOLD),
  shell: tint('iron', '#2f343c'), shell2: tint('iron', '#3c424b'), black: tint('iron', '#24282e'),
  dwood: tint('wood', '#5a3d27'), cream: tint('bone', '#efe6cc'), red: tint('cloth', '#c8394a'),
};
// weapon skins: '' steel and dark wood with gold wraps (the client look),
// then gold / diamond / ruby / emerald, each on a black grip with gold trim
const SKIN = {
  '': { blade: 'steel', wood: T.dwood, wrap: T.goldc, trim: 'iron', gem: T.gold, body: 'wood' },
  _g: { blade: T.gold, wood: tint('wood', '#2b2e33'), wrap: tint('cloth', '#1d2024'), trim: T.black, gem: 'ruby', body: T.gold },
  _d: { blade: 'diamond', wood: tint('wood', '#27324a'), wrap: T.goldc, trim: 'silver', gem: 'diamond', body: 'diamond' },
  _r: { blade: 'ruby', wood: tint('wood', '#2b2124'), wrap: T.goldc, trim: T.black, gem: T.gold, body: 'ruby' },
  _e: { blade: 'emerald', wood: tint('wood', '#1f2a24'), wrap: T.goldc, trim: T.black, gem: T.gold, body: 'emerald' },
};
const SKINS = ['', '_g', '_d', '_r', '_e'];
const c0 = (m) => mat(m).c;

// a wrapped handle from y0 to y1 centred on x (vertical melee weapons)
function haft(d, x, y0, y1, w, sk) {
  d.add(d.part(rrect(x - w / 2, y0, w, y1 - y0, w / 2), sk.wood));
  for (let y = y0 + 22; y < y0 + 90 && y < y1 - 14; y += 14) d.add(d.part(rrect(x - w / 2 - 3, y, w + 6, 11, 4), sk.wrap, { sw: 5, shade: 2 }));
  d.add(d.part(rrect(x - w / 2 - 5, y0 - 4, w + 10, 16, 6), sk.trim, { sw: 6 }));
}
// a horizontal grip from x0 to x1 at y (weapons that point right)
function grip(d, y, x0, x1, h, sk) {
  d.add(d.part(rrect(x0, y - h / 2, x1 - x0, h, h / 2), sk.wood));
  for (let x = x0 + 14; x < x1 - 14; x += 14) d.add(d.part(rrect(x, y - h / 2 - 3, 10, h + 6, 4), sk.wrap, { sw: 5, shade: 2 }));
}
const gem = (d, x, y, r, sk) => d.part(circ(x, y, r), sk.gem, { sw: Math.max(4, r * 0.6), shade: Math.max(1, r / 4) });
// a sharp blade: fill, a lighter cutting edge, the outline with miter corners
function blade(d, path, edge, m) {
  return d.part(path, m, { sharp: true }) + (edge ? d.flat(edge, sh(c0(m), 0.45), 0.9) +
    `<path d="${path}" fill="none" stroke="${P.OUT}" stroke-width="10" stroke-linejoin="miter" stroke-miterlimit="14"/>` : '');
}
const spike = (d, pts, m = T.cream, sw = 6) => d.part(polyD(pts), m, { sharp: true, sw, shade: 2 });
const eye = (d, x, y, r = 9) => d.flat(circ(x, y, r), P.OUT) + d.flat(circ(x + r * 0.3, y - r * 0.35, r * 0.36), '#fff');
// angry slanted glowing eye with a heavy brow; s = -1 left, 1 right
function angryEye(d, cx, y, s, w = 40, col = GOLD) {
  return d.part(polyD([[cx + s * 10, y + 8], [cx + s * (10 + w), y - 10], [cx + s * (2 + w), y + 18]]), tint('gold', col), { sw: 5, sharp: true, shade: 2 }) +
    d.line(`M${cx + s * 6} ${y - 6} L${cx + s * (14 + w)} ${y - 22}`, '#1f2124', 7);
}
function fangs(d, xs, y, len = 18, w = 6) {
  return xs.map((x) => d.part(polyD([[x - w, y], [x + w, y], [x, y + len]]), 'bone', { sw: 4, sharp: true, shade: 2 })).join('');
}
const ring = (x, y, r, c = GOLD, w = 9) => `<path d="${circ(x, y, r)}" fill="none" stroke="${P.OUT}" stroke-width="${w + 10}"/><path d="${circ(x, y, r)}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
const band = (d, path, c = GOLD, w = 9) => d.line(path, P.OUT, w + 10) + d.line(path, c, w);
function clip(d, shape, inner) { const id = d.id('k'); return `<clipPath id="${id}"><path d="${shape}"/></clipPath><g clip-path="url(#${id})">${inner}</g>`; }

module.exports = Object.assign({}, P, { GOLD, T, SKIN, SKINS, c0, haft, grip, gem, blade, spike, eye, angryEye, fangs, ring, band, clip });
