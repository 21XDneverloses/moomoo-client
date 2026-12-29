'use strict';
// One-click themes (looks.js), no Electron:  node test/looks-test.js
const fs = require('fs'), path = require('path');
const L = require('../src/looks');
let fails = 0;
const ok = (c, m, got) => { console.log((c ? 'ok   ' : 'FAIL ') + m + (c || got === undefined ? '' : '  ' + JSON.stringify(got))); if (!c) fails++; };
const main = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');
const slice = (name) => { const i = main.indexOf('const ' + name + ' = {'); let d = 0, j = main.indexOf('{', i); for (; j < main.length; j++) { if (main[j] === '{') d++; else if (main[j] === '}' && --d === 0) break; } return main.slice(main.indexOf('{', i), j + 1); };
const IS_WIN10 = false;   // eslint-disable-line no-unused-vars
const DEFAULTS = eval('(' + slice('DEFAULTS') + ')'), PANEL_KEYS = eval('(' + slice('PANEL_KEYS') + ')');
const valid = (k, v) => { const s = PANEL_KEYS[k]; return !!s && typeof v === s.type && (!s.values || s.values.includes(v)) && (!s.pattern || s.pattern.test(v)) && (s.type !== 'number' || (v >= s.min && v <= s.max && (!s.int || v === Math.round(v)))); };
const same = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const dist = (a, b) => Math.hypot(...rgb(a).map((v, i) => v - rgb(b)[i]));
const lum = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contrast = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

// --- off by default, only colour settings ---
ok(DEFAULTS.look === '' && same(DEFAULTS.lookBackup, {}), 'no theme by default');
ok(L.LOOK_KEYS.every((k) => k in DEFAULTS && k in PANEL_KEYS), 'every setting a theme writes exists');
ok(new Set(L.THEMES.map((t) => t.id)).size === L.THEMES.length && L.THEMES.every((t) => valid('look', t.id) && t.id), 'theme ids are unique and valid');
// the visuals' own water test, read from the source, so a change there is noticed
const m = /const isWater = (\(r, g, b\) => [^;]+);/.exec(fs.readFileSync(path.join(__dirname, '../src/visuals.js'), 'utf8'));
const isWater = eval(m[1]);
for (const t of L.THEMES) {
  const v = L.valuesOf(t.id, L.pick(DEFAULTS));
  const bad = Object.entries(v).filter(([k, x]) => !valid(k, x) || !L.LOOK_KEYS.includes(k));
  ok(!bad.length && L.LOOK_KEYS.every((k) => k in v), t.id + ': sets every colour, all valid', bad);
  ok(isWater(...rgb(v.mapRiver)) && ![v.mapGrass, v.mapSnow, v.mapDesert, v.mapBank].some((c) => isWater(...rgb(c))), t.id + ': River Reflections still finds only the river');
  ok(contrast(v.themeText, v.themePanel) >= 7, t.id + ': panel text is easy to read', contrast(v.themeText, v.themePanel));
  ok(contrast(v.themeAccent, v.themePanel) >= 3 && contrast('#ffffff', v.themeAccent) >= 1.55, t.id + ': accent stands out, and white text on it', [contrast(v.themeAccent, v.themePanel), contrast('#ffffff', v.themeAccent)]);
  const who = [v.nameSelfColor, v.nameTeamColor, v.nameEnemyColor];
  ok(dist(who[0], who[2]) > 90 && dist(who[1], who[2]) > 90 && dist(who[0], who[1]) > 60, t.id + ': you, tribe and enemies look different');
  ok(dist(v.aimColor, v.mapGrass) > 110, t.id + ': the aim line shows on the ground', dist(v.aimColor, v.mapGrass));
}

// --- one click on, one click back ---
const run = (cfg, id) => { const v = L.change(id, cfg, DEFAULTS); if (v) Object.assign(cfg, v); return v; };
const own = { ...DEFAULTS, themeOn: false, themeAccent: '#123456', mapColors: true, mapGrass: '#010203', hbarOn: true, hbarLength: 220, hbarVertical: true, dmgColorMode: 'size', fpsCap: 77 };
{
  const c = { ...own };
  run(c, 'neon');
  ok(c.look === 'neon' && c.themeOn && c.mapGrass !== '#010203' && c.hbarLength === 220 && c.hbarVertical, 'a theme changes colours, your Health Bar Size stays');
  run(c, 'ocean'); run(c, 'ocean'); run(c, 'gold');
  c.themeAccent = '#ffffff';            // changed by hand while a theme is on
  const last = run(c, '');
  ok(same(c, own), 'three themes and a hand-made change later, My Old Look is exactly the old look');
  ok(Object.keys(last).pop() === 'look', 'look is written last');
  ok(run(c, '') === null && same(c, own), 'My Old Look twice changes nothing');
}
{ const c = { ...DEFAULTS }; run(c, 'frost'); ok(c.hbarOn && c.hbarLength === 100 && c.hbarThick === 100 && !c.hbarVertical, 'Health Bar Size off: it goes on at the game\'s size'); run(c, ''); ok(same(c, DEFAULTS), 'and off again'); }
ok(L.change('nope', own, DEFAULTS) === null && L.change('__proto__', own, DEFAULTS) === null, 'an unknown theme does nothing');
{ // a theme that no longer exists, or a damaged backup, can still be left
  const c = { ...own, look: 'gone', lookBackup: { themeAccent: '#abcdef' } }; run(c, '');
  ok(c.look === '' && c.themeAccent === '#abcdef' && c.mapGrass === DEFAULTS.mapGrass, 'a hole in the backup is filled with the default');
  const d = { ...own, look: 'neon', lookBackup: null }; run(d, ''); ok(d.themeAccent === DEFAULTS.themeAccent, 'no backup at all: the defaults');
}
// --- profiles ---
{
  const c = { ...own }; run(c, 'ember');
  const older = { fpsCap: 60 };          // saved long before themes and Map Colours
  const v = L.forProfile(older, c, DEFAULTS); Object.assign(c, v);
  ok(c.look === '' && c.mapGrass === '#010203' && c.fpsCap === 60 && same(c.lookBackup, {}), 'an old profile doesn\'t get the theme of the last one');
  const d = { ...own }; run(d, 'ember'); const saved = { ...d }; run(d, '');
  Object.assign(d, L.forProfile(saved, d, DEFAULTS));
  ok(d.look === 'ember' && d.lookBackup.mapGrass === '#010203', 'a profile with a theme brings its theme and its old look');
  run(d, ''); ok(d.mapGrass === '#010203', 'and My Old Look works there');
  ok(Object.keys(L.forProfile({ look: 'neon', mapGrass: '#111111' }, own, DEFAULTS)).pop() === 'look', 'look stays last');
}
// the app cleans what it keeps
{
  const i = main.indexOf('function cleanLook'), looks = L;   // eslint-disable-line no-unused-vars
  const cleanLook = eval('(' + main.slice(i, main.indexOf('\n}\n', i) + 2) + ')');
  ok(same(cleanLook({ themeAccent: '#00ff00', mapGrass: 'red;', themeRadius: 99, fpsCap: 1, hbarOn: 'yes' }), { themeAccent: '#00ff00' }), 'the backup keeps only valid colour settings');
  ok(cleanLook([]) === null && cleanLook('x') === null, 'and nothing but an object');
}
console.log(fails ? fails + ' failed' : 'all passed');
process.exit(fails ? 1 : 0);
