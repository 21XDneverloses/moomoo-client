// How trees and spinning things are turned, read from a picture (src/clipedit/turns.js),
// and where a hit pushes things (src/replay/engine.js).
const T = require('../src/clipedit/turns'), E = require('../src/replay/engine'), C = require('../src/replay/compact');
const fails = []; let n = 0; const ok = (what, x) => { n++; if (!x) { fails.push(what); console.log('FAIL', what); } };
const S = 200, MID = 100, R = 60, rad = Math.PI / 180;
// a star with uneven arms, so only one turn fits; `noise` in colour steps, `hide` = a part that is covered
function picture(turn, { noise = 0, hide = null, even = 0 } = {}) {
  const d = new Uint8ClampedArray(S * S * 4); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2 * noise;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const a = Math.atan2(y + 0.5 - MID, x + 0.5 - MID) - turn * rad, r = Math.hypot(x + 0.5 - MID, y + 0.5 - MID);
    const edge = even ? R * (0.75 + 0.25 * Math.cos(even * a)) : R * (0.7 + 0.2 * Math.cos(3 * a) + 0.1 * Math.cos(a + 1)), i = (y * S + x) * 4;
    const c = hide && hide(x, y) ? [240, 240, 240] : r < edge ? [90, 120, 60] : [140, 170, 100];
    for (let k = 0; k < 3; k++) d[i + k] = c[k] + rnd(); d[i + 3] = 255;
  }
  return d;
}
const rings = (d, see) => T.rings(d, S, S, MID, MID, R, see), apart = (a, b) => Math.abs(((a - b) % 360 + 540) % 360 - 180);
const drawn = rings(picture(0)), look = (list, by = []) => T.best(list.reduce((s, d, i) => T.add(s, T.compare(drawn, d, undefined, by[i] || 0)), undefined));
for (const turn of [0, 37, 181, 359]) { const b = look([rings(picture(turn, { noise: 8 }))]); ok('turn ' + turn, b && b.sure && apart(b.turn / rad, turn) < 1.5); }
{ const hide = (x, y) => y < 80, b = look([rings(picture(120, { hide }), (x, y) => !hide(x, y))]); ok('a third of it covered', b && b.sure && apart(b.turn / rad, 120) < 3); }
{ const by = [0, 40, 95], b = look(by.map((q) => rings(picture(20 + q))), by); ok('spinning, three moments', b && b.sure && apart(b.turn / rad, 20) < 1.5); }
{ const plain = new Uint8ClampedArray(S * S * 4).fill(130), b = look([rings(plain)]); ok('nothing there: not sure', !b || !b.sure); }
{ const b = look([rings(picture(120), () => false)]); ok('all covered: nothing', !b || !b.sure); }
// the river
for (const start of [0, 1500, 4210]) { const l = [0, 700, 1500, 2600, 3900, 5200].map((t) => [t, T.waveAt(t, start) + (t % 3) - 1]); const f = T.wave(l); ok('wave ' + start, f != null && [100, 1900, 4400].every((t) => Math.abs(T.waveAt(t, f) - T.waveAt(t, start)) < 3)); }
ok('no wave in noise', T.wave([[0, 724], [100, 799], [200, 724], [300, 799], [400, 724], [500, 799]]) == null); ok('two are too few', T.wave([[0, 730], [900, 750]]) == null);
{ const d = new Uint8ClampedArray(S * S * 4); for (let i = 0; i < S * S; i++) d.set(i < S * 71 ? [200, 180, 100, 255] : [145, 178, 219, 255], i * 4); ok('edge', T.edge(d, S, 50, 40, 110) === 71); ok('no edge', T.edge(d, S, 50, 80, 110) === -1); }
// what the editor sends for saving
{ const c = T.clean({ late: 999, flow: 'x', things: [[1, 2, 5], [2, NaN, 7], ['a', 1], null, [3, 1, 9]] }); ok('clean', c.late === 30 && c.flow === null && JSON.stringify(c.things) === '[[1,2,5],[3,1,0]]'); ok('clean nothing', T.clean(undefined) === null && T.clean('x') === null); }
// the open shop: which places are its letters
{
  const W = 1000, H = 700, shop = (rows, more = []) => { const d = new Uint8ClampedArray(W * H * 4), put = (x, y, w, h, c) => { for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) d.set([...c, 255], (j * W + i) * 4); };
    put(0, 0, W, H, [118, 144, 94]); for (const m of more) put(...m); rows.forEach((wide, i) => { put(360, 270 + i * 50, 80, 14, [255, 255, 255]); put(660 - wide, 270 + i * 50, wide, 14, [128, 238, 238]); }); return T.shop(d, W, H, 1, 1); };
  const at = (m, x, y) => m[((y - (H / 2 - T.ROWS)) >> 1) * T.COLS + ((x - (W / 2 - T.COLS)) >> 1)], open = shop([50, 75, 50]);
  ok('shop: hat and button', open && at(open, 400, 276) && at(open, 640, 276) && at(open, 640, 326)); ok('shop: not between them', !at(open, 520, 276) && !at(open, 400, 300));
  ok('shop closed', shop([]) === null); ok('one button is no shop', shop([50]) === null);
  const over = shop([50, 75, 50], [[450, 268, 100, 18, [200, 200, 196]], [380, 262, 40, 6, [142, 204, 81]]]); ok('shop: a name and a bar behind it are not kept', !at(over, 500, 276) && !at(over, 400, 264));
  ok('same shop', !T.unlike(open, over) && T.unlike(null, null) === false); ok('another button', T.unlike(open, shop([75, 75, 50]))); ok('opened', T.unlike(null, open));
  const z = T.zip(open); ok('shop packed', T.unzip(z).every((v, i) => v === open[i]));
  const c = T.clean({ masks: [z], shops: [[0, -1], [400, 0], [800, 3], ['x', 0]] }); ok('clean keeps the shop', c.masks[0] === z && JSON.stringify(c.shops) === '[[0,-1],[400,0]]');
  const e = T.clean({ masks: [z, '<b>'], shops: [[0, 1]] }); ok('clean: one bad mask, no shop', !e.shops.length);
}
// a hit pushes what it reaches 10 away, and that fades
{
  const O = { x: 100, y: 0, scale: 50, from: 0, to: 1e9 }, far = { ...O, x: 900 }, behind = { ...O, x: -100 };
  const q = (hit) => ({ hits: { t: [1000], weapon: [4], hit: [hit] }, track: { seenAt: () => true, at: (t, p) => Object.assign(p, { x: 0, y: 0, d: 0 }) } });
  const W = { objects: [O, far, behind], players: [q(1)] }, at = (o, t) => [...E.pushAt(W, o, t)];
  ok('push', Math.abs(at(O, 1000)[0] - 10) < 0.01 && Math.abs(at(O, 1000)[1]) < 0.01); ok('fades', Math.abs(at(O, 1100)[0] - 10 * Math.pow(0.99, 100)) < 0.01 && at(O, 2500)[0] === 0);
  ok('not before', at(O, 999)[0] === 0); ok('out of reach', at(far, 1000)[0] === 0); ok('behind', at(behind, 1000)[0] === 0);
  ok('a miss', E.pushAt({ objects: [O], players: [q(0)] }, O, 1000)[0] === 0);
}
console.log(fails.length ? `${fails.length} of ${n} failed` : `all passed (${n})`); process.exit(fails.length ? 1 : 0);
