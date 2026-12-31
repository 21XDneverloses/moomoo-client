'use strict';
// The two switches under EXPERIMENTAL, as patched into the game's script (bundle-patch.js).
const { patchBundle } = require('../src/bundle-patch');
let bad = 0; const ok = (c, m) => { if (!c) bad++; console.log((c ? 'ok   ' : 'FAIL ') + m); };
const GAME = 'var healthBarWidth=1;function up(p){p.t=Math.min(p.settle?1:1.7,p.dt/170)}function Lp(){dT=Date.now(),vE=dT-b0,b0=dT,Dr(),Fp(),requestAnimFrame(Lp)}';
function load(o) {
  let now = 1000; const L = [];
  const w = { performance: { now: () => now }, document: { body: { classList: { contains: () => true } } }, addEventListener: (k, f) => L.push([k, f]) };
  const r = patchBundle(GAME, o);
  w.up = new Function('window', 'performance', 'document', 'addEventListener', 'requestAnimFrame', r.text + ';return up')(w, w.performance, w.document, w.addEventListener, () => {});
  return { w, r, at: (t) => { now = t; }, send: (d) => L.filter((x) => x[0] === 'message').forEach((x) => x[1]({ source: w, data: d })) };
}
const t = (g, dt, sid = 7, settle) => { const p = { dt, sid, settle }; g.w.up(p); return p.t; };
let g = load({ smooth: true, smoothOn: true });
ok(g.r.applied.smooth, 'smooth: applied'); g.w.__mmcSelfSid = 5;
ok([20, 111, 170].every((d) => Math.abs(t(g, d) - d / 170) < 1e-9), 'updates on time: exactly like the game, no delay added');
ok(t(g, 400) > t(g, 300) + 0.05 && t(g, 5000) <= 2, 'a late update: still gliding after 0.4 s, and it ends');
ok(Math.abs((t(g, 171) - t(g, 170)) - (t(g, 170) - t(g, 169))) < 1e-3, 'no jump where the slowing starts');
ok(t(g, 5000, 5) === 1.7 && t(g, 5000, 7, true) === 1, 'you, and things at rest: as in the game');
g.send({ __mmc: 'cfg', key: 'smoothNet', value: false }); ok(t(g, 5000) === 1.7 && t(g, 250) === 250 / 170, 'switched off live: the game\'s own');

g = load({ skip: true, skipOn: true }); ok(g.r.applied.skip, 'skip: applied');
let n = 0; for (let ms = 1000; ms < 11000; ms += 7) { g.at(ms); if ((ms - 1000) % 252 === 0) g.send({ __mmc: 'net', count: 2 }); if (g.w.__mmcSkip(7)) n++; }
ok(n === 0, 'a match with normal updates: no frame left out');
n = 0; let last = 0; for (let ms = 1000; ms < 20000; ms += 7) { g.at(ms); if (ms - last >= 340) { last = ms; g.send({ __mmc: 'net', count: 2 }); } if (g.w.__mmcSkip(7)) n++; }
ok(n === 0, 'and none when the reports come a bit late (before: dropped frames)');
g.at(20000); g.send({ __mmc: 'net', count: 1 }); g.at(20700); ok(g.w.__mmcSkip(7) === true && g.w.__mmcSkip(101) === false, 'server silent for 0.7 s: left out, at most 0.1 s');
g.at(24000); ok(!g.w.__mmcSkip(7), 'no reports at all (Network Monitor off): everything is drawn');
console.log(bad ? bad + ' failed' : 'all passed'); process.exit(bad ? 1 : 0);
