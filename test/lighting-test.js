'use strict';
// Lighting (1.0.71): the patch, the day, the weather and the settings.
//   node test/lighting-test.js [path/to/index-*.js]
// (the drawing itself: test/lighting/app-test.js, in the real client)
const fs = require('fs'), path = require('path');
const { patchBundle } = require('../src/bundle-patch');
const lighting = require('../src/lighting');
const { DRAW } = require('./lighting/game');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

const r = patchBundle(DRAW, { light: true, clean: true });
ok(r.applied.light && r.applied.clean, 'both hooks found');
ok(r.body.includes('A.fillStyle=(window.__mmcNightTint&&window.__mmcNightTint()||"rgba(0, 0, 70, 0.35)"),A.fillRect(0,0,W,H)'), 'the tint asks for its colour');
const l = r.body.indexOf('window.__mmcLight(A,P,l,t,W,H);'), c = r.body.indexOf('window.__mmcClean(A);');
ok(l > 0 && c > l && c < r.body.indexOf('for(var i=0;i<P.length+B.length'), 'drawn before the clean video copies the picture, and before the names');
try { new Function(r.text); ok(true, 'the patched code parses'); } catch (e) { ok(false, e.message); }
const other = patchBundle(DRAW.replace('0, 0, 70, 0.35', '0, 0, 90, 0.5'), { light: true });
ok(!other.applied.light && !other.patched, 'a game update that changes the tint: nothing is touched');
const file = process.argv[2] || process.env.MMC_GAME_JS;
if (file && fs.existsSync(file)) ok(patchBundle(fs.readFileSync(file, 'utf8'), { light: true }).applied.light, 'found in the saved game script');

const main = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');
const slice = (n) => { const i = main.indexOf('{', main.indexOf('const ' + n + ' = {')); let d = 0, j = i; for (; j < main.length; j++) { if (main[j] === '{') d++; else if (main[j] === '}' && --d === 0) break; } return main.slice(i, j + 1); };
const IS_WIN10 = false; void IS_WIN10;
const DEF = eval('(' + slice('DEFAULTS') + ')'), KEYS = eval('(' + slice('PANEL_KEYS') + ')');
for (const k of lighting.LIGHT_KEYS) { const s = KEYS[k], v = DEF[k]; ok(s && typeof v === s.type && (!s.values || s.values.includes(v)) && (!s.pattern || s.pattern.test(v)) && (s.type !== 'number' || (v >= s.min && v <= s.max)), 'setting ' + k + ' saves'); }
ok(!DEF.lightOn && !DEF.glowOn && !DEF.weatherOn, 'all three start off');

// the page script, without a graphics card
const listeners = [];
global.window = { addEventListener: (t, f) => listeners.push(f), postMessage() {} };
lighting({ ...DEF });
const L = window[Symbol.for('mmc.lighting')], set = (key, value) => listeners.forEach((f) => f({ source: window, data: { __mmc: 'cfg', key, value } }));
ok(window.__mmcNightTint() === null && !L.busy && L.over() === null, 'off: the game\'s own tint, nothing runs');
let jump = 0; for (let i = 0, was = L.sky(0); i <= 2000; i++) { const s = L.sky((i / 2000) % 1); jump = Math.max(jump, Math.abs(s.dark - was.dark), Math.abs(s.sun - was.sun)); was = s; }
ok(jump < 0.03, 'a whole day goes by without a jump (' + jump.toFixed(3) + ')');
set('lightTime', 'real');
const at = (h, m = 0) => L.sky(L.phase(new Date(2026, 0, 1, h, m)));
ok(at(12).dark === 0 && at(0).dark === 1 && at(3).dark === 1 && at(23, 59).dark === 1 && at(19).sun > 0.9 && at(6, 45).sun > 0.8, 'My Clock: noon is day, midnight is night, sunset at 19:00');
const seen = { snow: new Set(), sand: new Set(), grass: new Set() };
for (let i = 0; i < 400; i++) { seen.snow.add(L.autoWeather(i * 240000, 1000)); seen.sand.add(L.autoWeather(i * 240000, 13500)); seen.grass.add(L.autoWeather(i * 240000, 7000)); }
ok([...seen.snow].sort().join() === 'clear,fog,snow' && [...seen.sand].sort().join() === 'clear,sand' && [...seen.grass].sort().join() === 'clear,fog,rain,storm', 'weather that changes by itself fits the place');
set('weatherOn', true); ok(L.busy, 'switched on live');
ok(window.__mmcNightTint() === null, 'the game keeps its tint until ours is ready');
console.log(fails ? fails + ' FAILED' : 'lighting: all passed');
process.exit(fails ? 1 : 0);
