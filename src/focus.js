'use strict';

// Focus Mode (FOCUS MODE section in Client Settings > SETTINGS; Cmd/Ctrl +
// Shift + F, or Performance > Focus Mode). Runs in the page (serialized into
// the main world, so it must not use anything from outside its own body).
//
// Two parts, both only change what is shown on this screen:
//  - Page HUD (CSS only): one <style>, rules on html.mmc-focus, each element
//    its own setting. Only applies in a match (body.hud), so the main menu is
//    never touched. Hidden elements get visibility:hidden (their space and the
//    game's own code are left alone) and cannot be clicked.
//  - Names: the game draws names (with clan tags, crown and icons) in its own
//    canvas. bundle-patch.js adds one check before that drawing; it asks
//    window.__mmcNameHidden(player, isMe) here. If the patch is not in (Visuals
//    off, Plain Mode, or the game changed its code) names stay visible.
//
// Off: the style element is disabled, the <html> class removed and every name
// is drawn, so the page is exactly as without it.

module.exports = function focusPage(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.focus');
  if (window[KEY]) return;
  window[KEY] = true;

  // setting -> selectors it hides (main.js and settings-ui.js list the same keys)
  const PARTS = {
    focusClans: ['#allianceButton'],
    focusSettings: ['#settingsButton'],
    focusChat: ['#chatButton'],
    focusFriends: ['#menuButton'],
    focusAutoGather: ['#autoGatherButton'],
    focusShop: ['#storeButton'],
    focusLeaderboard: ['#leaderboard'],
    focusKills: ['#killCounter'],
    focusResources: ['#resDisplay', '#foodDisplay', '#woodDisplay', '#stoneDisplay', '#scoreDisplay'],
    focusMinimap: ['#mapDisplay'],
    focusAge: ['#ageText', '#ageBarContainer', '#ageBar'],
    focusItems: ['#actionBar'],
    focusNetStats: ['#pingDisplay', '#fpsDisplay', '#cpsDisplay'],
    focusClientHud: ['#mmc-stats', '#mmc-net-hud', '#mmks', '.mmks-w'],
  };
  const DEF = {
    focusOn: false, focusNames: true, focusKeepOwn: false, focusAnimalNames: false,
    focusClans: true, focusSettings: true, focusChat: true, focusFriends: true, focusAutoGather: true,
    focusShop: false, focusLeaderboard: true, focusKills: false, focusResources: false, focusMinimap: false,
    focusAge: false, focusItems: false, focusNetStats: false, focusClientHud: false,
  };
  const cfg = {};
  for (const k of Object.keys(DEF)) cfg[k] = initial[k] === undefined ? DEF[k] : !!initial[k];

  // Called by the game's patched name drawing, once per player / animal per frame.
  window.__mmcNameHidden = function (p, me) {
    if (!cfg.focusOn || !p) return false;
    if (!p.isPlayer) return cfg.focusAnimalNames;
    return cfg.focusNames && !(me && cfg.focusKeepOwn);
  };

  const style = document.createElement('style');
  style.id = 'mmc-focus';
  const paint = () => {
    const sel = [];
    for (const [k, list] of Object.entries(PARTS)) if (cfg[k]) for (const s of list) sel.push('html.mmc-focus body.hud ' + s);
    style.textContent = sel.length ? sel.join(',\n') + ' { visibility: hidden !important; pointer-events: none !important; }' : '';
    style.disabled = !cfg.focusOn;
    if (document.documentElement) document.documentElement.classList.toggle('mmc-focus', !!cfg.focusOn);
  };
  const mount = () => { (document.head || document.documentElement).appendChild(style); paint(); };
  if (document.documentElement) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
  document.addEventListener('DOMContentLoaded', () => { if (!style.isConnected) mount(); else paint(); }, { once: true });

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__mmc !== 'cfg' || !(e.data.key in DEF)) return;
    cfg[e.data.key] = !!e.data.value;
    paint();
  });
};
