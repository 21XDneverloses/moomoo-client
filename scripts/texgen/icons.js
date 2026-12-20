'use strict';
// Leaderboard / kill icons, 256 x 256.
const K = require('./kit');
const { Doc, T, GOLD, OUT, tint, polyD, circ, ell, rrect } = K;
const X = 128;
const crownM = { crown: T.gold, crown_gold: T.gold, crown_silver: 'silver', crown_bronze: 'bronze' };
function crown(d, m, y = 0, k = 1) {
  const p = (a) => a.map(([x, yy]) => [X + (x - X) * k, y + 128 + (yy - 128) * k]);
  d.add(d.part(polyD(p([[44, 190], [34, 80], [86, 126], [128, 56], [170, 126], [222, 80], [212, 190]])), m, { sharp: true }));
  d.add(d.part(rrect(X - 88 * k, y + 128 + 54 * k, 176 * k, 30 * k, 10 * k), T.black, { sw: 8 }));
  for (const x of [-40, 0, 40]) d.add(d.part(circ(X + x * k, y + 128 + 69 * k, 8 * k), 'ruby', { sw: 5, shade: 2 }));
}
function skull(d, y = 0) {
  d.add(d.part(`M128 ${y + 60} C184 ${y + 60} 214 ${y + 96} 214 ${y + 138} C214 ${y + 168} 196 ${y + 186} 180 ${y + 194} L180 ${y + 222} L76 ${y + 222} L76 ${y + 194} C60 ${y + 186} 42 ${y + 168} 42 ${y + 138} C42 ${y + 96} 72 ${y + 60} 128 ${y + 60} Z`, tint('bone', '#efe9dc')));
  for (const s of [-1, 1]) d.add(d.part(ell(X + s * 38, y + 138, 22, 26), T.black, { sw: 6 }), d.flat(circ(X + s * 38, y + 138, 6), GOLD));
  d.add(d.part(polyD([[X, y + 164], [X + 12, y + 186], [X - 12, y + 186]]), T.black, { sw: 5, sharp: true }), d.line(`M100 ${y + 206} L100 ${y + 222} M120 ${y + 206} L120 ${y + 222} M140 ${y + 206} L140 ${y + 222} M160 ${y + 206} L160 ${y + 222}`, OUT, 5));
}
const Ic = {};
for (const k of Object.keys(crownM)) Ic[k] = () => { const d = new Doc(256, 256); crown(d, crownM[k]); return d.svg(); };
Ic.skull = () => { const d = new Doc(256, 256); skull(d); return d.svg(); };
for (const c of ['gold', 'silver', 'bronze']) Ic['skull_crown_' + c] = () => { const d = new Doc(256, 256); skull(d, 16); crown(d, crownM['crown_' + c], -78, 0.5); return d.svg(); };
Ic.sword = () => { const d = new Doc(256, 256);
  d.add(K.blade(d, 'M118 150 L118 40 L128 14 L138 40 L138 150 Z', 'M128 14 L138 40 L138 150 L128 150 Z', 'steel'));
  d.add(d.part(rrect(80, 146, 96, 20, 9), T.gold), d.part(rrect(116, 166, 24, 60, 10), T.black), d.part(circ(X, 234, 12), T.gold, { sw: 6 })); return d.svg(); };

module.exports = function icons() { const out = {}; for (const k of ['crown', 'crown_gold', 'crown_silver', 'crown_bronze', 'skull', 'skull_crown_gold', 'skull_crown_silver', 'skull_crown_bronze', 'sword']) out['icons/' + k + '.png'] = Ic[k](); return out; };
