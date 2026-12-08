'use strict';
// Dark theme (theme.js) in a real Chromium page with the game's HUD markup and
// a few of its own CSS rules:
//   npx electron test/theme-test.js
// Checks: on = panel colour / text / radius / accent on the HUD; live changes;
// off = every computed style exactly as without the theme module.
const { app, BrowserWindow } = require('electron');
const theme = require('../src/theme.js');
app.disableHardwareAcceleration();

const HTML = `<!doctype html><html><head><style>
#leaderboard{color:#fff;background-color:#00000040;border-radius:4px}
.uiElement,.resourceDisplay{background-color:#00000040;border-radius:4px;color:#fff}
.actionBarItem{background-color:#00000040;border-radius:4px}
.actionBarItem.skillItem{background-color:#1e3c6e73}
#mapDisplay{background-color:#00000040;border-radius:4px}
#ageText{color:#fff}#ageBar{background-color:#00000040;border-radius:5px}#ageBarBody{background-color:#fff}
#pingDisplay,#fpsDisplay{background-color:#00000040;border-radius:8px}
#storeHolder{background-color:#00000040;border-radius:4px}
</style><style id=clear>#storeMenu,#storeHolder{background:transparent!important}</style></head><body class=hud>
<div id=gameUI><div id=topInfoHolder><div id=leaderboard>Leaderboard<div id=leaderboardData></div></div><div id=killCounter class=resourceDisplay>3</div></div>
<div id=resDisplay><div id=foodDisplay class=resourceDisplay>100</div><div id=scoreDisplay class=resourceDisplay>0</div></div>
<div id=bottomContainer><div id=ageText>AGE 1</div><div id=ageBarContainer><div id=ageBar><div id=ageBarBody></div></div></div>
<div id=actionBar><div id=actionBarItem0 class=actionBarItem></div><div id=sk class="actionBarItem skillItem"></div></div></div>
<div id=storeButton class="uiElement gameButton"></div><canvas id=mapDisplay></canvas>
<div id=netStats><span id=pingDisplay>12</span><span id=fpsDisplay>60</span></div>
<div id=storeMenu><div id=storeHolder></div></div></div>
<div id=mmc-stats style="background:rgba(10,12,14,.78);color:#e8f0e8;border-radius:8px"><div style="color:#8fe08f">STATS</div></div>
</body></html>`;

const IDS = ['leaderboard', 'killCounter', 'foodDisplay', 'scoreDisplay', 'ageText', 'ageBar', 'ageBarBody', 'actionBarItem0', 'sk', 'storeButton', 'mapDisplay', 'pingDisplay', 'fpsDisplay', 'storeHolder', 'mmc-stats'];

app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 720, show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML));
  const js = (c) => win.webContents.executeJavaScript(c);
  const snap = () => js(`(${JSON.stringify(IDS)}).map((id) => { const s = getComputedStyle(document.getElementById(id));
    return [id, s.backgroundColor, s.color, s.borderTopLeftRadius].join('|'); })`);
  const css = (id, p) => js(`getComputedStyle(document.getElementById(${JSON.stringify(id)}))[${JSON.stringify(p)}]`);
  const send = (key, value) => js(`window.postMessage({ __mmc: 'cfg', key: ${JSON.stringify(key)}, value: ${JSON.stringify(value)} }, '*'); new Promise((r) => setTimeout(r, 30))`);
  let fails = 0;
  const check = (name, ok, got) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  (got ' + JSON.stringify(got) + ')')); };

  const before = await snap();
  await js(`(${theme.toString()})({ themeOn: true }); 1`);
  const panel = 'rgba(20, 20, 24, 0.75)';
  for (const id of ['leaderboard', 'killCounter', 'foodDisplay', 'scoreDisplay', 'storeButton', 'mapDisplay', 'pingDisplay', 'ageBar', 'actionBarItem0', 'mmc-stats']) {
    const bg = await css(id, 'backgroundColor');
    check(id + ' panel colour', bg === panel, bg);
  }
  check('leaderboard text white', (await css('leaderboard', 'color')) === 'rgb(255, 255, 255)', await css('leaderboard', 'color'));
  check('radius 8px', (await css('leaderboard', 'borderTopLeftRadius')) === '8px', await css('leaderboard', 'borderTopLeftRadius'));
  check('XP bar fill = accent', (await css('ageBarBody', 'backgroundColor')) === 'rgb(126, 229, 89)', await css('ageBarBody', 'backgroundColor'));
  check('skill slot keeps its colour', (await css('sk', 'backgroundColor')) === 'rgba(30, 60, 110, 0.45)', await css('sk', 'backgroundColor'));
  check('Transparent Shop still wins', (await css('storeHolder', 'backgroundColor')) === 'rgba(0, 0, 0, 0)', await css('storeHolder', 'backgroundColor'));
  check('stats header = accent', (await js(`getComputedStyle(document.querySelector('#mmc-stats > div')).color`)) === 'rgb(126, 229, 89)');

  await send('themePanel', '#ff0000'); await send('themeOpacity', 50); await send('themeRadius', 0);
  await send('themeText', '#ffee00'); await send('themeAccent', '#3366ff');
  check('live panel colour + opacity', (await css('leaderboard', 'backgroundColor')) === 'rgba(255, 0, 0, 0.5)', await css('leaderboard', 'backgroundColor'));
  check('live radius', (await css('foodDisplay', 'borderTopLeftRadius')) === '0px', await css('foodDisplay', 'borderTopLeftRadius'));
  check('live text', (await css('ageText', 'color')) === 'rgb(255, 238, 0)', await css('ageText', 'color'));
  check('live accent', (await css('ageBarBody', 'backgroundColor')) === 'rgb(51, 102, 255)', await css('ageBarBody', 'backgroundColor'));
  await send('themeOpacity', 0);
  check('opacity 0 = see-through', (await css('leaderboard', 'backgroundColor')) === 'rgba(255, 0, 0, 0)', await css('leaderboard', 'backgroundColor'));

  await send('themeOpacity', 100); await send('themeRadius', 16);
  check('opacity 100', (await css('leaderboard', 'backgroundColor')) === 'rgb(255, 0, 0)', await css('leaderboard', 'backgroundColor'));
  check('radius 16', (await css('leaderboard', 'borderTopLeftRadius')) === '16px', await css('leaderboard', 'borderTopLeftRadius'));
  await send('themePanel', 'garbage'); await send('themeAccent', ''); await send('themeOpacity', 'x'); await send('themeRadius', 99);
  check('bad colour -> default panel', (await css('leaderboard', 'backgroundColor')) === 'rgba(20, 20, 24, 0.75)', await css('leaderboard', 'backgroundColor'));
  check('bad accent -> default', (await css('ageBarBody', 'backgroundColor')) === 'rgb(126, 229, 89)', await css('ageBarBody', 'backgroundColor'));
  check('radius clamped to 16', (await css('leaderboard', 'borderTopLeftRadius')) === '16px', await css('leaderboard', 'borderTopLeftRadius'));
  for (let i = 0; i < 10; i++) await send('themeOn', i % 2 === 1);
  check('toggled 10x ends on', await js(`document.documentElement.classList.contains('mmc-theme') && !document.getElementById('mmc-theme').disabled`));
  check('one style element', (await js(`document.querySelectorAll('#mmc-theme').length`)) === 1);
  await js(`document.getElementById('clear').disabled = true; 1`);
  check('Transparent Shop off -> shop gets panel', (await css('storeHolder', 'backgroundColor')) === 'rgba(20, 20, 24, 0.75)', await css('storeHolder', 'backgroundColor'));
  await js(`document.getElementById('clear').disabled = false; 1`);
  await send('themeOn', false);
  const after = await snap();
  const diff = after.filter((v, i) => v !== before[i]);
  check('theme off = exactly the page without it', diff.length === 0, diff);
  check('theme off: no html class', !(await js(`document.documentElement.classList.contains('mmc-theme')`)));
  await send('themeOn', true);
  check('back on', (await css('leaderboard', 'backgroundColor')) === 'rgba(20, 20, 24, 0.75)');

  console.log(fails ? fails + ' failed' : 'all passed');
  app.exit(fails ? 1 : 0);
});
