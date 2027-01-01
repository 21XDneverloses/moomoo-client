// Settings check (no Electron): every setting the menu uses exists in the
// app's DEFAULTS and PANEL_KEYS, every default passes its own check (so
// it is saved and handed to the page), and the 1.0.26 HUD modules that
// show what the game itself doesn't start switched off.
//   node test/settings-keys-test.js
'use strict';
const fs = require('fs');
const path = require('path');
const main = fs.readFileSync(path.join(__dirname, '../src/main.js'), 'utf8');
const ui = fs.readFileSync(path.join(__dirname, '../src/settings-ui.js'), 'utf8');
const slice = (name) => {
  const i = main.indexOf('const ' + name + ' = {');
  let d = 0, j = main.indexOf('{', i);
  for (; j < main.length; j++) { if (main[j] === '{') d++; else if (main[j] === '}' && --d === 0) break; }
  return main.slice(main.indexOf('{', i), j + 1);
};
const IS_WIN10 = false;   // eslint-disable-line no-unused-vars
const DEFAULTS = eval('(' + slice('DEFAULTS') + ')');
const PANEL_KEYS = eval('(' + slice('PANEL_KEYS') + ')');
let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } };
const valid = (key, value) => {
  const spec = PANEL_KEYS[key];
  if (!spec || typeof value !== spec.type) return false;
  if (spec.values && !spec.values.includes(value)) return false;
  if (spec.pattern && !spec.pattern.test(value)) return false;
  if (spec.type === 'number' && (!Number.isFinite(value) || value < spec.min || value > spec.max)) return false;
  return true;
};
// every control in the menu works on a known setting
const used = new Set();
for (const m of ui.matchAll(/(?<![.\w])(?:toggle|slider|choice|numChoice|colorPick|keyPick|groupChips)\('([a-zA-Z0-9]+)'/g)) used.add(m[1]);
for (const m of ui.matchAll(/spinRow\('[^']*', '[^']*', '([a-zA-Z]+)'\)/g)) { used.add(m[1]); used.add(m[1] + 'Speed'); }
for (const m of ui.matchAll(/\bkey: '([a-zA-Z0-9]+)'/g)) used.add(m[1]);
for (const k of used) {
  if (['statsBox', 'menuKey', 'hudLayout', 'zoom'].includes(k)) continue;
  ok(k in PANEL_KEYS, 'menu setting ' + k + ' missing from PANEL_KEYS');
  ok(k in DEFAULTS, 'menu setting ' + k + ' missing from DEFAULTS');
}
const NEW = ['structAnim', 'spinMills', 'spinMillsSpeed', 'spinSpikes', 'spinSpikesSpeed', 'spinTurrets', 'spinTurretsSpeed', 'spinOther', 'spinOtherSpeed',
  'weaponXp', 'wxpMode', 'wxpColor', 'buildCounts', 'bcFormat', 'bcLayout', 'bcHide', 'ownRings', 'ownFilter', 'hoverInfo', 'ownSelfColor', 'ownTribeColor', 'ownEnemyColor', 'ownOpacity',
  'hitboxes', 'hbSelf', 'hbTribe', 'hbEnemy', 'hbBuild', 'hbHeld', 'hbRes', 'hbAi', 'hbSelfColor', 'hbTribeColor', 'hbEnemyColor', 'hbBuildColor', 'hbResColor', 'hbAiColor',
  'hbPlayerOpacity', 'hbBuildOpacity', 'hbResOpacity', 'turretHatBar', 'turretDots', 'turretColor', 'turretHatStyle', 'mapDetail', 'mapBosses', 'mapGold', 'mapTrees', 'mapRocks', 'mapBushes', 'mapCacti', 'mapExpand', 'mapKey',
  'mapKeyMode', 'mapSize', 'mapBuild', 'mapBuildHide',
  'hurtFlash', 'hurtStyle', 'hurtColor', 'hurtStrength', 'hurtSize', 'hurtDuration', 'hurtScale', 'hurtMin', 'hurtLow', 'hurtLowPct',
  'motionBlur', 'motionBlurAmount', 'motionBlurQuality', 'motionBlurMax', 'motionBlurSelf', 'motionBlurOthers', 'motionBlurSwing', 'motionBlurObjects', 'motionBlurShots', 'motionBlurScenery'];
NEW.push('cursorOn', 'cursorStyle', 'cursorColor', 'cursorSize', 'cursorOutline', 'cursorMenus', 'cursorImage', 'cursorHotspot',
  'hitRange', 'hrSelf', 'hrEnemy', 'hrRanged', 'hrMark', 'hrSelfArc', 'hrMode', 'hrSelfColor', 'hrEnemyColor', 'hrOpacity', 'chatColors', 'chatSelfColor', 'chatTribeColor', 'chatOtherColor',
  'nameColors', 'nameSelfColor', 'nameTeamColor', 'nameEnemyColor',
  'hbarOn', 'hbarLength', 'hbarThick', 'hbarVertical', 'hbarSide', 'hbarWho');
NEW.push('killclipper', 'kcMode', 'kcClips', 'kcKey', 'kcLength', 'kcAfter', 'kcRes', 'kcFps', 'kcMbps', 'kcCodec', 'kcDiskGB', 'kcToast', 'kcMods');
NEW.push('replayOn', 'replayMarkKey', 'replayDiskMB', 'replayAuto', 'replayAutoWho', 'replayAutoHide');
ok(DEFAULTS.replayAuto === false, 'automatic replay markers start off');
const FX = ['fxKill', 'fxKillStyle', 'fxKillColor', 'fxKillSize', 'fxKillAnimals', 'fxSwing', 'fxSwingWho', 'fxSwingMode', 'fxSwingColor', 'fxSwingOpacity', 'fxBreak', 'fxBreakAmount', 'fxBreakAuto', 'fxBreakColor', 'fxPlace', 'fxPlaceStyle', 'fxPlaceWho', 'fxPlaceColor'];
NEW.push(...FX);
for (const k of ['fxKill', 'fxSwing', 'fxBreak', 'fxPlace']) ok(DEFAULTS[k] === false, k + ' must start off');
for (const k of FX) ok(used.has(k), 'the menu has a control for ' + k);
NEW.push('reelOn');
NEW.push('shopEmptyOff', 'quickHats', 'quickHatKey', 'quickHatList', 'quickHatSize', 'quickHatOpacity', 'quickEmpty');
ok(DEFAULTS.shopEmptyOff === 'acc' && DEFAULTS.quickEmpty === 'acc', 'empty space takes off only the accessory');
ok(valid('quickHatList', '') && !valid('quickHatList', 'h1,x2') && !valid('quickHatList', 'h1,h2,h3,h4,h5,h6,h7,h8,h9'), 'Quick Hats: up to 8 known codes');
ok(DEFAULTS.reelOn === false, 'Highlight reels start off');
ok(DEFAULTS.replayOn === false, 'Match Replay starts off');
ok(DEFAULTS.killclipper === false, 'Killclipper starts off');
for (const k of NEW) ok(valid(k, DEFAULTS[k]), 'default of ' + k + ' (' + JSON.stringify(DEFAULTS[k]) + ') fails its own check, so it would not save');
// off by default: every module, and every part that shows what the game doesn't
for (const k of ['structAnim', 'weaponXp', 'buildCounts', 'ownRings', 'hitboxes', 'hbEnemy', 'turretHatBar', 'turretDots', 'mapDetail', 'mapBosses', 'mapGold', 'mapTrees', 'mapRocks', 'mapBushes', 'mapCacti', 'mapExpand', 'hurtFlash', 'motionBlur'])
  ok(DEFAULTS[k] === false, k + ' must start off');
ok(DEFAULTS.ownFilter === 'self', 'Ownership Rings start at Self Only');
// 1.0.37: Custom Mouse Pointer, Weapon Hit Range, Custom Chat Colours start off
for (const k of ['cursorOn', 'hitRange', 'hrEnemy', 'chatColors', 'nameColors', 'hbarOn', 'hbarVertical']) ok(DEFAULTS[k] === false, k + ' must start off');
ok(valid('cursorImage', 'data:image/png;base64,iVBORw0KGgo='), 'a PNG picture is a valid pointer');
ok(!valid('cursorImage', 'data:image/svg+xml;base64,PHN2Zz4='), 'pointer picture: only PNG data (the panel converts)');
ok(!valid('cursorImage', 'https://example.com/a.png'), 'pointer picture: never a web address');
ok(!valid('cursorImage', 'data:image/png;base64,' + 'A'.repeat(60001)), 'pointer picture: size limit');
ok(!valid('cursorSize', 65), 'pointer size: 64 px max (the browser ignores bigger cursors)');
// bad values are refused
ok(!valid('bcHide', 'walls;rm'), 'bcHide refuses anything but names and commas');
ok(!valid('spinMillsSpeed', 9), 'speed above 5x refused');
ok(!valid('mapKey', 'Key M'), 'map key must be a key code');
// 1.0.33: no Visuals master switch (it hid every visual mod); Vignette is its own card
ok(!/toggle\('visualsOn'/.test(ui) && !/key: 'visualsOn'/.test(ui), 'the Visuals switch is gone from the menu');
ok(/id: 'vignette'/.test(ui) && /slider\('vignette'/.test(ui), 'Vignette has its own card');
ok(/saved\.visualsOn = true;/.test(main), 'old configs with Visuals off are switched back on');
// zoom hotkeys: on by default, = zooms in, - zooms out, both rebindable key codes
ok(DEFAULTS.zoomKeys === true, 'zoom hotkeys start on');
ok(DEFAULTS.zoomInKey === 'Equal' && valid('zoomInKey', 'Equal'), 'zoom in key defaults to =');
ok(DEFAULTS.zoomOutKey === 'Minus' && valid('zoomOutKey', 'Minus'), 'zoom out key defaults to -');
ok(valid('zoomInKey', 'KeyZ') && !valid('zoomOutKey', 'Key -'), 'zoom keys must be key codes');
ok(/keyPick\('zoomInKey', 'Equal'\)/.test(ui) && /keyPick\('zoomOutKey', 'Minus'\)/.test(ui), 'zoom keys are rebindable in the Zoom card');
ok(/'mmc:zoom-step'/.test(ui) && /ipcMain\.on\('mmc:zoom-step'/.test(main), 'zoom hotkeys step the zoom in the main process');
ok(!valid('motionBlurQuality', 'ultra'), 'motion blur quality is low / balanced / high');
ok(!('motionBlurStrength' in DEFAULTS), 'the old frame-trail strength is gone');
// every motion blur setting reaches the page (bundle-patch preamble)
for (const k of require('../src/motionblur').MOTION_KEYS) ok(k in DEFAULTS && k in PANEL_KEYS, 'motion blur setting ' + k + ' known');
// hat shop Scroll Speed: rows per wheel step, saved like the other shop settings
ok(DEFAULTS.shopScrollLines === 4 && valid('shopScrollLines', 4), 'Scroll Speed starts at 4 rows and saves');
ok(!valid('shopScrollLines', 0) && !valid('shopScrollLines', 11), 'Scroll Speed is 1-10 rows');
ok(/slider\('shopScrollLines', 1, 10, 1/.test(ui), 'Scroll Speed is a slider in the Shop card');
// hat shop Shop Size: 50-200 %, 100 = the game's own size
ok(DEFAULTS.shopZoom === 100 && valid('shopZoom', 150), 'Shop Size starts at 100 % and saves');
ok(!valid('shopZoom', 40) && !valid('shopZoom', 210) && !valid('shopZoom', 1.5), 'Shop Size is 50-200 %, whole numbers');
ok(/slider\('shopZoom', 50, 200, 5/.test(ui), 'Shop Size is a slider in the Shop card');
// Toggle keybinds: none by default, saved outside profiles, only on/off settings + real key codes
ok(JSON.stringify(DEFAULTS.keybinds) === '{}' && PANEL_KEYS.keybinds.type === 'object', 'keybinds start empty (no key bound)');
ok(/'keybinds', 'discordPresence'/.test(main), 'keybinds stay out of profiles / presets');
{
  const i = main.indexOf('function cleanKeybinds');
  const src = main.slice(i, main.indexOf('\nipcMain.on(\'mmc:settings\'', i));
  const cleanKeybinds = eval('(' + src + ')');
  const r = cleanKeybinds({ weaponXp: 'KeyU', 'card.wxp': 'KeyI', hitboxes: 'KeyU', hpMode: 'KeyH', bogus: 'KeyJ', keystrokes: 'Key K', focusOn: 'Escape', 'card.Bad!': 'KeyL' });
  ok(JSON.stringify(r) === JSON.stringify({ weaponXp: 'KeyU', 'card.wxp': 'KeyI' }), 'cleanKeybinds keeps on/off settings and cards, one per key: ' + JSON.stringify(r));
  ok(cleanKeybinds([]) === null && cleanKeybinds('KeyU') === null, 'cleanKeybinds refuses non-objects');
}
ok(DEFAULTS.wxpNum === 'progress' && valid('wxpNum', 'left') && !valid('wxpNum', 'x'), 'Weapon XP numbers: so far / still needed');
ok(/choice\('wxpNum'/.test(ui), 'Weapon XP has the Numbers choice');
ok(/rows\.unshift\(row\('Toggle Key'/.test(ui), 'every on/off card gets a Toggle Key row');
ok(/if \(!apply\) \{ b\.bindId = key;/.test(ui), 'only switches that apply live get a key chip');
console.log(fails ? fails + ' FAILED' : 'settings: ' + used.size + ' menu settings checked, ' + NEW.length + ' new defaults valid');
process.exit(fails ? 1 : 0);
