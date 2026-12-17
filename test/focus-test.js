'use strict';
// Focus Mode (focus.js + the name patch in bundle-patch.js):
//   npx electron test/focus-test.js
// Checks: off = nothing hidden; on = the picked HUD parts are hidden, the
// rest kept; only in a match (body.hud); live per-part changes; the name
// check (players / me / animals); and, if research/index-*.js is there, that
// the name patch is found once and the patched script still parses.
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');
const focus = require('../src/focus.js');
const { patchBundle } = require('../src/bundle-patch.js');
app.disableHardwareAcceleration();

const HTML = `<!doctype html><html><head></head><body class=hud>
<div id=gameUI><div id=leaderboard><div id=leaderboardData>
<div class=leaderHolder id=row1><div id=me class=leaderboardItem style="color:#fff"><span id=meName class=leaderName>Francis</span></div><div class=leaderScore>10</div></div>
<div class=leaderHolder><div id=them class=leaderboardItem style="color:rgba(255,255,255,0.6)"><span id=themTag class=leaderTag>[ABC]</span><span id=themName class=leaderName>Bob</span></div><div id=themScore class=leaderScore>5</div></div>
</div></div><div id=killCounter>3</div>
<div id=resDisplay><div id=foodDisplay>100</div></div><div id=ageText>AGE 1</div>
<div id=actionBar></div><canvas id=mapDisplay></canvas>
<div id=allianceButton></div><div id=storeButton></div><div id=chatButton></div><div id=settingsButton></div><div id=menuButton></div>
<div id=pingDisplay>12</div><div id=noticationDisplay></div></div><div id=mmc-stats>STATS</div>
<div id=mmc-bc-badges><span id=bcBadge>2/30</span></div></body></html>`;
const IDS = ['leaderboard', 'killCounter', 'foodDisplay', 'ageText', 'actionBar', 'mapDisplay', 'allianceButton', 'storeButton', 'chatButton', 'settingsButton', 'menuButton', 'pingDisplay', 'mmc-stats', 'noticationDisplay', 'mmc-bc-badges', 'bcBadge'];

app.whenReady().then(async () => {
  let fails = 0;
  const check = (name, ok, got) => { if (!ok) fails++; console.log((ok ? 'ok   ' : 'FAIL ') + name + (ok ? '' : '  (got ' + JSON.stringify(got) + ')')); };

  // the name patch on the saved game script
  const dir = path.join(__dirname, '..', 'research');
  const f = fs.existsSync(dir) && fs.readdirSync(dir).find((n) => /^index-.*\.js$/.test(n));
  if (f) {
    const r = patchBundle(fs.readFileSync(path.join(dir, f), 'utf8'), { hp: true, fx: true, names: true });
    check('name + chat patch applied once', r.applied.names && r.applied.chat && r.text.split('__mmcNameAs(').length === 2 && r.text.split('__mmcHideChat(').length === 2, r.applied);
    const sh = patchBundle(fs.readFileSync(path.join(dir, f), 'utf8'), { hp: true, fx: true, shots: true });
    check('shots-while-unfocused patch applied once', sh.applied.shots && sh.text.split('||window.__mmcKeepShots)').length === 2, sh.applied);
    check('anon name drawn without clan tag', r.text.indexOf('window.__mmcNm===void 0&&') > 0 && r.text.indexOf('(window.__mmcNm===void 0?') > 0);
    const off = patchBundle(fs.readFileSync(path.join(dir, f), 'utf8'), { hp: true, fx: true });
    check('no name patch when not asked', !off.applied.names && off.text.indexOf('__mmcNameAs') < 0);
  } else console.log('skip name patch (no research/index-*.js)');

  const win = new BrowserWindow({ width: 1280, height: 720, show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(HTML));
  const js = (c) => win.webContents.executeJavaScript(c);
  const vis = () => js(`Object.fromEntries(${JSON.stringify(IDS)}.map((id) => [id, getComputedStyle(document.getElementById(id)).visibility]))`);
  const send = (key, value) => js(`window.postMessage({ __mmc: 'cfg', key: ${JSON.stringify(key)}, value: ${JSON.stringify(value)} }, '*'); new Promise((r) => setTimeout(r, 30))`);
  const hidden = (v) => Object.keys(v).filter((k) => v[k] === 'hidden').sort().join(',');
  // other player, me, animal (u = drawn as usual), then chat bubbles: other, me
  const named = () => js(`[__mmcNameAs({isPlayer:true}, false), __mmcNameAs({isPlayer:true}, true), __mmcNameAs({}, false)].map((v) => v === undefined ? 'u' : JSON.stringify(v)).join(',') + '|' + [__mmcHideChat({isPlayer:true}, false), __mmcHideChat({isPlayer:true}, true)].join(',')`);

  await js(`(${focus.toString()})({}); 1`);
  check('off: nothing hidden', hidden(await vis()) === '', await vis());
  check('off: names + chat drawn', (await named()) === 'u,u,u|false,false', await named());

  await send('focusOn', true);
  check('on: default parts hidden', hidden(await vis()) === 'allianceButton,chatButton,killCounter,mapDisplay,menuButton,mmc-stats,noticationDisplay,pingDisplay,settingsButton,storeButton', hidden(await vis()));
  check('on: every name + chat bubble hidden', (await named()) === '"","",""|true,true', await named());
  check('hidden parts cannot be clicked', (await js(`getComputedStyle(document.getElementById('allianceButton')).pointerEvents`)) === 'none');

  const lb = () => js(`['me','them','themName','themTag','themScore'].map((id) => { const e = document.getElementById(id), s = getComputedStyle(e);
    return id + ':' + (s.visibility === 'hidden' ? 'H' : s.display === 'none' ? 'N' : 'V') + (getComputedStyle(e, '::before').content.replace(/"/g, '') || '') ; }).join(' ')`);
  check('leaderboard shown, names hidden, scores kept', (await lb()) === 'me:Hnone them:Hnone themName:Hnone themTag:Hnone themScore:Vnone', await lb());
  check('leaderboard rows not clickable', (await js(`getComputedStyle(document.getElementById('row1')).pointerEvents`)) === 'none');
  await send('focusNameMode', 'anon');
  check('leaderboard anon', (await lb()) === 'me:Vanon them:Vanon themName:Nnone themTag:Nnone themScore:Vnone', await lb());
  check('anonymous names', (await named()) === '"anon","anon",""|true,true', await named());
  await send('focusKeepOwn', true); await send('focusAnimalNames', false);
  check('keep my name + animal names shown', (await named()) === '"anon",u,u|true,false', await named());
  check('leaderboard keeps my name', (await lb()) === 'me:Vnone them:Vanon themName:Nnone themTag:Nnone themScore:Vnone', await lb());
  await send('focusNameMode', 'show'); await send('focusChatBubbles', false);
  check('names Show + chat bubbles off = drawn', (await named()) === 'u,u,u|false,false', await named());
  await send('focusNameMode', 'bogus');
  check('bad name mode falls back to Hide', (await named()).startsWith('""'), await named());

  await send('focusClans', false); await send('focusMinimap', false); await send('focusShop', false); await send('focusResources', true); await send('focusItems', true);
  check('live per-part changes (Item Bar hides the hotbar counters too)', hidden(await vis()) === 'actionBar,bcBadge,chatButton,foodDisplay,killCounter,menuButton,mmc-bc-badges,mmc-stats,noticationDisplay,pingDisplay,settingsButton', hidden(await vis()));
  await send('focusItems', false);
  check('Item Bar off: hotbar counters shown', !hidden(await vis()).includes('bcBadge') && !hidden(await vis()).includes('actionBar'), hidden(await vis()));
  await send('focusItems', true);

  await js(`document.body.classList.remove('hud'); 1`);
  check('main menu (no body.hud): nothing hidden', hidden(await vis()) === '', hidden(await vis()));
  await js(`document.body.classList.add('hud'); 1`);

  await send('focusOn', false);
  check('off again: nothing hidden', hidden(await vis()) === '', await vis());
  check('off again: no html class', (await js(`document.documentElement.classList.contains('mmc-focus')`)) === false);

  console.log(fails ? `${fails} FAILED` : 'all passed');
  app.exit(fails ? 1 : 0);
});
