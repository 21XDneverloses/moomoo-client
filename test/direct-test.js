// Direct to Screen (bundle-patch.js `direct`): the game's own WebGL options
// get desynchronized:!<opts>.overlay, exactly once, or nothing at all.
//   node test/direct-test.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawnSync } = require('child_process');
const { patchBundle } = require('../src/bundle-patch');
let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };

// a small stand-in for the game's renderer factory
const factory = 'function Tf(e,t){t=t||{};const n=Math.max(1,Math.min(qs,t.maxPages||qs)),o=e.getContext("webgl",{alpha:!!t.overlay,antialias:!1,premultipliedAlpha:!0,powerPreference:"high-performance"});return o}';
const mock = 'var healthBarWidth=1;' + factory;
let x = patchBundle(mock, { direct: true });
ok(x.applied.direct && x.patched, 'mock: applies');
ok(x.text.includes('getContext("webgl",{desynchronized:!t.overlay,alpha:!!t.overlay,antialias:!1,'), 'mock: desynchronized added in front of the game\'s own options');
ok((x.text.match(/desynchronized/g) || []).length === 1, 'mock: added once');
x = patchBundle(mock, { direct: false });
ok(!x.applied.direct && !x.patched && x.text === mock, 'off: nothing changes');
const twice = mock + factory.replace('Tf', 'Tg');
x = patchBundle(twice, { direct: true });
ok(!x.applied.direct && x.applied.directFound === 2 && x.text === twice, 'two factories: nothing applied (all or nothing)');
x = patchBundle('var healthBarWidth=1;', { direct: true });
ok(!x.applied.direct && x.applied.directFound === 0, 'no factory: nothing applied');

// the real game scripts kept in research/, if present: applies once and still parses
const files = [];
const research = path.join(__dirname, '..', 'research');
const walk = (d) => { for (const n of fs.existsSync(d) ? fs.readdirSync(d) : []) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else if (/index-[0-9a-f]+\.js$/.test(n)) files.push(f); } };
walk(research);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-direct-'));
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  if (!t.includes('getContext("webgl"')) continue;
  const r = patchBundle(t, { direct: true });
  const n = path.basename(f);
  ok(r.applied.direct, n + ': applies');
  ok((r.text.match(/desynchronized:!/g) || []).length === 1, n + ': added exactly once');
  const out = path.join(tmp, n.replace(/\.js$/, '.mjs'));
  fs.writeFileSync(out, r.text);
  const c = spawnSync(process.execPath, ['--check', out], { encoding: 'utf8' });
  ok(c.status === 0, n + ': patched script parses ' + (c.stderr || '').slice(0, 300));
  console.log('checked ' + n);
}
fs.rmSync(tmp, { recursive: true, force: true });
if (!files.length) console.log('skip the real game scripts (no research/index-*.js here)');
console.log(fails ? fails + ' FAILED' : 'direct to screen: all passed');
process.exit(fails ? 1 : 0);
