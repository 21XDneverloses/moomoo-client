// npm test: the logic tests that need no Electron. (scripts/ui-test.sh and
// the Electron tests, e.g. npx electron test/focus-test.js, run the real app.)
'use strict';
const { spawnSync } = require('child_process');
const path = require('path');
const T = [
  ['hudmods-test.js', (out) => /all passed/.test(out)],
  ['motionblur-test.js', (out) => /all passed/.test(out)],
  ['settings-keys-test.js', (out) => !/FAIL/.test(out)],
  ['shop-scroll-test.js', (out) => /all passed/.test(out)],
  ['dmg-test.js', (out) => !/FAIL/.test(out)],
  ['gd-test.js', (out) => /extra clears: 0 /.test(out)],
  ['shot-owner-test.js', (out) => /all passed/.test(out)],
  ['discord-presence-test.js', (out) => /all tests passed/.test(out)],
  ['online-test.js', (out) => /all tests passed/.test(out)],
  ['counter-test.mjs', (out) => /all tests passed/.test(out)],
  ['new-settings-test.js', (out) => /all passed/.test(out)],
  ['healthbar-test.js', (out) => /all passed/.test(out)],
  ['servers-test.js', (out) => /all passed/.test(out)],
  ['texpacks-test.js', (out) => /all passed/.test(out)],
  ['looks-test.js', (out) => /all passed/.test(out)],
  ['gallery-test.js', (out) => /all passed/.test(out)],
  ['name-map-test.js', (out) => /all passed/.test(out)],
  ['live-settings-test.js', (out) => /all passed/.test(out)],
  ['killclipper-test.js', (out) => /all passed/.test(out)],
  ['clipedit-test.js', (out) => /all passed/.test(out)],
  ['reel-test.js', (out) => /all passed/.test(out)],
  ['clipturns-test.js', (out) => /all passed/.test(out)],
  ['replay-test.js', (out) => /all passed/.test(out)],
  ['replay-moments-test.js', (out) => /all passed/.test(out)],
  ['pacer-drift-test.js', (out) => /all passed/.test(out)],
  ['frametrace-test.js', (out) => /all passed/.test(out)],
  ['framereset-test.js', (out) => /all passed/.test(out)],
  ['experimental-test.js', (out) => /all passed/.test(out)],
  ['lighting-test.js', (out) => /all passed/.test(out)],
  ['extras-1058-test.js', (out) => /all passed/.test(out)],
  ['effects-test.js', (out) => /all passed/.test(out)],
];
let hasJsdom = true;
try { require.resolve('jsdom'); } catch (e) { hasJsdom = false; }
if (hasJsdom) T.push(['ks-test.js', (out) => !/FAIL/.test(out)]);
let bad = 0;
for (const [f, pass] of T) {
  const r = spawnSync(process.execPath, [path.join(__dirname, f)], { encoding: 'utf8', timeout: 60000 });
  const out = (r.stdout || '') + (r.stderr || '');
  const good = r.status === 0 && pass(out);
  if (!good) bad++;
  console.log((good ? 'PASS ' : 'FAIL ') + f + (good ? '' : '\n' + out));
}
if (!hasJsdom) console.log('skip ks-test.js (npm i --no-save jsdom to run it)');
process.exit(bad ? 1 : 0);
