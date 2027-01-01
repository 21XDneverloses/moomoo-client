'use strict';

// Focus Mode (its card in the mod menu, HUD; Cmd/Ctrl + Shift + F, or
// Performance > Focus Mode). Runs in the page (serialized into
// the main world, so it must not use anything from outside its own body).
//
// Two parts, both only change what is shown on this screen:
//  - Page HUD (CSS only): one <style>, rules on html.mmc-focus, each element
//    its own setting. Only applies in a match (body.hud), so the main menu is
//    never touched. Hidden elements get visibility:hidden (their space and the
//    game's own code are left alone) and cannot be clicked.
//  - Names and chat bubbles: the game draws them in its own canvas.
//    bundle-patch.js asks window.__mmcNameAs(player, isMe) before drawing a
//    name ('' = hide it with its clan tag / crown, 'anon' = draw that
//    instead, without the clan tag, undefined = as usual) and
//    window.__mmcHideChat(player, isMe) before a chat bubble. If the patch is
//    not in (Visuals off, Plain Mode, or the game changed its code) both stay.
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
    focusMinimap: ['#mapDisplay', '#mmc-minimap'],
    focusAge: ['#ageText', '#ageBarContainer', '#ageBar'],
    focusItems: ['#actionBar', '#mmc-bc-badges'],   // + Building Slots' hotbar counters (hudmods.js)
    focusNetStats: ['#pingDisplay', '#fpsDisplay', '#cpsDisplay'],
    focusClientHud: ['#mmc-stats', '#mmc-net-hud', '#mmks', '.mmks-w', '#mmc-wxp', '#mmc-builds'],
    focusNotices: ['#noticationDisplay'],
  };
  const DEF = {
    focusOn: false, focusNameMode: 'hide', focusKeepOwn: false, focusAnimalNames: true, focusChatBubbles: true,
    focusClans: true, focusSettings: true, focusChat: true, focusFriends: true, focusAutoGather: true,
    focusShop: true, focusShopHide: false, focusLeaderboard: false, focusLeaderNames: true, focusKills: true, focusResources: false, focusMinimap: true,
    focusAge: false, focusItems: false, focusNetStats: true, focusClientHud: true, focusNotices: true,
  };
  const MODES = ['hide', 'anon', 'show'];
  const val = (k, v) => (k === 'focusNameMode' ? (MODES.includes(v) ? v : DEF[k]) : !!v);
  const cfg = {};
  for (const k of Object.keys(DEF)) cfg[k] = initial[k] === undefined ? DEF[k] : val(k, initial[k]);

  // Called by the game's patched drawing, once per player / animal per frame.
  window.__mmcNameAs = function (p, me) {
    if (me) window.__mmcMe = p;   // your own player: what you wear and own (quickhats.js, shop.js)
    if (!cfg.focusOn || !p) return undefined;
    if (!p.isPlayer) return cfg.focusAnimalNames ? '' : undefined;
    if (me && cfg.focusKeepOwn) return undefined;
    return cfg.focusNameMode === 'hide' ? '' : cfg.focusNameMode === 'anon' ? 'anon' : undefined;
  };
  window.__mmcHideChat = function (p, me) {
    return cfg.focusOn && cfg.focusChatBubbles && !(me && cfg.focusKeepOwn);
  };

  const style = document.createElement('style');
  style.id = 'mmc-focus';
  const paint = () => {
    const sel = [];
    for (const [k, list] of Object.entries(PARTS)) if (cfg[k]) for (const s of list) sel.push('html.mmc-focus body.hud ' + s);
    let css = sel.length ? sel.join(',\n') + ' { visibility: hidden !important; pointer-events: none !important; }\n' : '';
    // Leaderboard names (the game's own rows: clan tag + name spans in
    // .leaderboardItem, score beside it). Follows Player Names: Hide = blank
    // name, Anonymous = "anon", no clan tag. Your own row is the one not drawn
    // at 60% white, so Keep My Name can leave it. Rows can't be clicked
    // (a click opens that player's profile).
    if (cfg.focusLeaderNames && cfg.focusNameMode !== 'show') {
      const L = 'html.mmc-focus body.hud #leaderboard ';
      const item = L + '.leaderboardItem' + (cfg.focusKeepOwn ? '[style*="0.6"]' : '');
      css += cfg.focusNameMode === 'anon'
        ? `${item} > span { display: none !important; }\n${item}::before { content: "anon"; }\n`
        : `${item} { visibility: hidden !important; }\n`;
      css += `${L}.leaderHolder { pointer-events: none !important; }\n`;
    }
    // Hide Shop Completely (same as the Shop card's option): the shop is
    // invisible but still works; the item info box is hidden while it is open.
    if (cfg.focusShopHide) {
      css += 'html.mmc-focus body.hud #storeMenu, html.mmc-focus body.hud #storeMenu * { opacity: 0 !important; }\n';
      css += 'html.mmc-focus body.hud:has(#storeMenu[style*="block"]) #itemInfoHolder { display: none !important; }\n';
    }
    style.textContent = css;
    style.disabled = !cfg.focusOn;
    if (document.documentElement) document.documentElement.classList.toggle('mmc-focus', !!cfg.focusOn);
  };
  const mount = () => { (document.head || document.documentElement).appendChild(style); paint(); };
  if (document.documentElement) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
  document.addEventListener('DOMContentLoaded', () => { if (!style.isConnected) mount(); else paint(); }, { once: true });

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__mmc !== 'cfg' || !(e.data.key in DEF)) return;
    cfg[e.data.key] = val(e.data.key, e.data.value);
    paint();
  });
};
