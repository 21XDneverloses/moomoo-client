'use strict';
// 1.0.56: settings that used to need a reload / restart apply live.
//   node test/live-settings-test.js [path/to/index-*.js]
// Checks the new hooks on verbatim snippets of the live game script
// (index-cc1e5a80, 2026-12-20), the live switches in the preamble, and (with
// a saved game script) that the full patch still parses.
const assert = require('assert');
const fs = require('fs');
const { patchBundle, preamble } = require('../src/bundle-patch');
let fails = 0;
const ok = (name, f) => { try { f(); console.log('ok  ', name); } catch (e) { fails++; console.log('FAIL', name, e.message); } };

// --- the game's resolution option and grid switch (live game, 2026-12-20) ---
const NATIVE_SNIP = 'window.addEventListener("resize",function(){y&&Zu()});function er(e){Tl=e,kn=e?Math.min(2,window.devicePixelRatio||1):1,Rr.checked=e,Ye("native_resolution",e.toString()),e0()}function h2(){}';
const GRID_SNIP = 'const n=document.getElementById("showGrid");Uo=Te("show_grid")!="false",n.checked=Uo,n.onchange=f.checkTrusted(function(){Uo=n.checked,Ye("show_grid",Uo?"true":"false")});';
const SRC = 'var healthBarWidth;' + NATIVE_SNIP + GRID_SNIP;

ok('native + grid hooks found once in the live code', () => {
  const r = patchBundle(SRC, { native: true, grid: true });
  assert.strictEqual(r.applied.native, true);
  assert.strictEqual(r.applied.grid, true);
  assert.ok(r.body.includes('window.__mmcNative=function(on){er(!!on||Tl)};function er(e)'));
  assert.ok(r.body.includes('n.checked=Uo,addEventListener("message"'));
});

// run the patched snippet: the hooks work through the game's own function / flag
ok('__mmcNative re-runs the game\'s resolution function with the new devicePixelRatio', () => {
  const r = patchBundle(SRC, { native: true, grid: true });
  const listeners = [];
  const win = { devicePixelRatio: 1, addEventListener: (t, f) => { if (t === 'message') listeners.push(f); } };
  const store = {};
  const code = 'var y=0,Zu=function(){},Tl=true,kn=1,Rr={},Uo,e0=function(){resized++},resized=0;var Ye=function(k,v){store[k]=v},Te=function(k){return store[k]},f={checkTrusted:function(x){return x}};' +
    'var document={getElementById:function(){return box}},box={};' + r.body.replace(/^var healthBarWidth;/, '') + ';return {get kn(){return kn},get Uo(){return Uo},get resized(){return resized},box:box}';
  const g = new Function('window', 'addEventListener', 'store', code)(win, win.addEventListener, store);
  win.devicePixelRatio = 2;
  win.__mmcNative(true);
  assert.strictEqual(g.kn, 2);
  assert.strictEqual(g.resized, 1);
  win.devicePixelRatio = 1.25;
  win.__mmcNative(false);   // keeps the player's own choice (on)
  assert.strictEqual(g.kn, 1.25);
  // grid: hideGrid true -> the game's flag and checkbox off
  for (const f of listeners) f({ source: win, data: { __mmc: 'cfg', key: 'hideGrid', value: true } });
  assert.strictEqual(g.Uo, false);
  assert.strictEqual(g.box.checked, false);
  for (const f of listeners) f({ source: win, data: { __mmc: 'cfg', key: 'hideGrid', value: false } });
  assert.strictEqual(g.Uo, true);
});

ok('nothing changes when the code is not there', () => {
  const r = patchBundle('var healthBarWidth;function x(){}', { native: true, grid: true });
  assert.strictEqual(r.patched, false);
});

// --- live switches in the preamble ---
function runPreamble(o, applied) {
  const ls = [];
  const w = {};
  const fn = new Function('window', 'addEventListener', 'performance', 'document', preamble(o, applied));
  fn(w, (t, f) => { if (t === 'message') ls.push(f); }, { now: () => 0 }, { body: { classList: { contains: () => true } } });
  const send = (key, value) => { for (const f of ls) f({ source: w, data: { __mmc: 'cfg', key, value } }); };
  return { w, send };
}
ok('Skip Redraws When Idle switches live', () => {
  const { w, send } = runPreamble({ skipOn: false }, { skip: true });
  assert.strictEqual(w.__mmcSkip(5), false);           // off: the game draws
  send('skipIdle', true);
  assert.strictEqual(w.__mmcSkipOn, true);
  send('skipIdle', false);
  assert.strictEqual(w.__mmcSkip(5), false);
});
ok('Smooth Over Server Pauses switches live (off = the game\'s own 170 ms / 1.7)', () => {
  const { w, send } = runPreamble({ smoothOn: false }, { smooth: true });
  assert.deepStrictEqual([w.__mmcWin, w.__mmcExt], [170, 1.7]);
  send('smoothNet', true);
  assert.deepStrictEqual([w.__mmcWin, w.__mmcExt], [260, 1.5]);
  send('smoothNet', false);
  assert.deepStrictEqual([w.__mmcWin, w.__mmcExt], [170, 1.7]);
});
ok('the preamble is built from today\'s settings, the body is kept', () => {
  const r = patchBundle(SRC, { native: true, grid: true });
  assert.ok(typeof r.body === 'string' && r.text.endsWith(r.body));
  assert.ok(preamble({ reloadDots: true }, { fx: true }).includes('window.__mmcRel=true'));
  assert.ok(preamble({ reloadDots: false }, { fx: true }).includes('window.__mmcRel=false'));
});

// --- a saved game script: every hook, and the result parses ---
const file = process.argv[2] || process.env.MMC_GAME_JS;
if (file && fs.existsSync(file)) {
  ok('saved game script: all hooks, parses as a module', () => {
    const t = fs.readFileSync(file, 'utf8');
    const all = { hp: 1, fx: 1, skip: 1, smooth: 1, names: 1, chatColor: 1, nameColor: 1, nameAlpha: 1, mapColor: 1, shots: 1, world: 1, bars: 1, spin: 1, native: 1, grid: 1, tex: 1, motion: 1 };
    const r = patchBundle(t, all);
    for (const k of ['native', 'grid', 'skip', 'smooth', 'motion', 'hp', 'fx']) assert.ok(r.applied[k], k + ' not applied');
    const tmp = require('os').tmpdir() + '/mmc-live-' + process.pid + '.mjs';
    fs.writeFileSync(tmp, r.text);
    const c = require('child_process').spawnSync(process.execPath, ['--check', tmp], { encoding: 'utf8' });
    fs.unlinkSync(tmp);
    assert.strictEqual(c.status, 0, c.stderr);
  });
} else console.log('skip saved game script (pass research/index-*.js)');

console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
