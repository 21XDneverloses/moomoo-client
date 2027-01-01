'use strict';

// Mod menu (client settings) + the in-match Escape menu.
//
// Mod menu: Right Shift (rebindable: menuKey), Cmd/Ctrl + , (or the menu bar, or the gear on the main menu, or
// CLIENT SETTINGS in the Escape menu). Three tabs:
//   MODS      a card per feature: click the bar to switch it on / off,
//             OPTIONS for its settings. Search + filter chips.
//   SETTINGS  the client-wide settings (display, graphics, HUD, updates,
//             experimental, troubleshooting).
//   GAME      the game's own settings card (its switches and key binds),
//             shown inside the menu.
// It lives in a shadow root so the game's styles can't touch it, and runs in
// the preload's own world so the game's scripts can't reach it. Changes apply
// live; the few the game or the app only read when loading keep their own
// Reload / Restart button.
//
// Escape menu: during a match, Escape opens RESUME / EDIT HUD / GAME SETTINGS /
// CLIENT SETTINGS / QUIT.

module.exports = function settingsUI(ipcRenderer, launchCfg) {
  // Plain Mode (as loaded): the main-menu gear stays out of the page; the menu
  // only appears when you open it (Escape, Cmd/Ctrl + , or the menu bar) and
  // is then one hidden element on the page. Its Escape menu has Switch to
  // Client Mode in place of Edit HUD Layout.
  const PLAIN = !!(launchCfg && launchCfg.groups && launchCfg.groups.plain);
  const LOGO = (launchCfg && launchCfg.logoSvg) || '';
  const CAPS = [0, 1000, 500, 360, 240, 165, 144, 120, 60, 30];
  const capLabel = (v) => (v > 0 ? `${v}` : 'No Limit');

  let state = null;   // settings from the app
  let host = null;
  let root = null;
  let ui = null;
  let panelOpen = false;
  let escOpen = false;
  let menuKey = (launchCfg && launchCfg.menuKey) || 'ShiftRight';   // opens / closes the mod menu
  let binding = null;   // the Menu Key button while it waits for a key
  // Stop waiting for a key (menu closed, card closed, tab changed, a click elsewhere).
  function stopBinding() {
    if (!binding) return;
    const b = binding;
    binding = null;
    if (b.paint) b.paint();
    for (const c of bindChips) c.paint();
  }
  // Toggle keybinds: any live on / off setting (or a module card) can get a
  // key of its own in its options. None by default. Saved as keybinds
  // { settingKey | 'card.<id>': KeyboardEvent.code }.
  const BIND_LABEL = {};   // bind id -> name shown when its key is pressed
  const BIND_AFTER = {};   // setting key -> what its switch does after flipping
  const bindChips = [];
  let optCard = null;      // name of the card whose options are being built

  // MooMoo look, laid out like a mod menu: the game's font (Hammersmith One),
  // its dark-green night grass with the grid, the game's green / red / blue /
  // wood buttons with a darker bottom edge.
  const css = `
    :host { all: initial; }
    * { box-sizing: border-box; font-family: "Hammersmith One", "Segoe UI", system-ui, sans-serif; font-weight: 400; }
    button { font-family: inherit; }
    .backdrop { position: fixed; inset: 0; background: rgba(12, 18, 8, .55); z-index: 2147483646;
      display: none; align-items: center; justify-content: center; }
    .backdrop.open { display: flex; }

    /* ---------- mod menu ---------- */
    .mm { width: min(1020px, 96vw); height: min(660px, 92vh); display: flex; flex-direction: column; color: #eef3e6;
      background-color: #1e2817; border-radius: 16px; overflow: hidden;
      background-image: linear-gradient(rgba(0,0,0,.14) 2px, transparent 2px), linear-gradient(90deg, rgba(0,0,0,.14) 2px, transparent 2px);
      background-size: 44px 44px; box-shadow: 0 0 0 2px rgba(255,255,255,.06), 0 9px 0 rgba(0,0,0,.3), 0 30px 70px rgba(0,0,0,.45); }
    .mm-top { flex: 0 0 auto; display: flex; align-items: center; gap: 18px; padding: 12px 14px 12px 16px;
      background: rgba(0,0,0,.22); box-shadow: inset 0 -2px 0 rgba(255,255,255,.05); }
    .brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
    .logo { width: 40px; height: 40px; border-radius: 11px; padding: 3px; flex: 0 0 auto;
      background: linear-gradient(#8fbf5c, #5f8a3c); box-shadow: inset 0 0 0 2px #525252, 0 3px 0 rgba(0,0,0,.3); }
    .logo svg { width: 100%; height: 100%; display: block; }
    .word { font-size: 23px; letter-spacing: .02em; color: #fff; text-shadow: 0 3px 0 rgba(0,0,0,.3); white-space: nowrap; }
    .ver { font-size: 12px; color: #a9b79a; margin-top: 6px; white-space: nowrap; }
    .nav { display: flex; gap: 6px; margin-left: auto; flex: 0 0 auto; }
    /* small windows / big zoom: the tabs never cover the title (it is dropped first) */
    .brand { overflow: hidden; }
    @media (max-width: 900px) { .word, .ver { display: none; } .nav button { padding: 0 11px; letter-spacing: .06em; } .mm-top { gap: 10px; } }
    .nav button { height: 34px; padding: 0 16px; border: 0; border-radius: 9px; background: rgba(255,255,255,.07); color: #cfd9c3;
      font-size: 14px; letter-spacing: .12em; cursor: pointer; box-shadow: inset 0 -3px 0 rgba(0,0,0,.25); }
    .nav button:hover { background: rgba(255,255,255,.13); color: #fff; }
    .nav button.on { background: #7ee559; color: #fff; box-shadow: inset 0 -3px 0 #5fbd44; text-shadow: 0 2px 0 rgba(0,0,0,.15); }
    .x { width: 36px; height: 36px; border: 0; border-radius: 9px; background: rgba(255,255,255,.08); color: #fff; font-size: 22px;
      line-height: 1; cursor: pointer; box-shadow: inset 0 -3px 0 rgba(0,0,0,.25); flex: 0 0 auto; }
    .x:hover { background: #d36060; box-shadow: inset 0 -3px 0 #b04848; }

    .mm-main { flex: 1 1 auto; min-height: 0; display: flex; }
    .side { flex: 0 0 196px; display: flex; flex-direction: column; gap: 8px; padding: 14px 12px; background: rgba(0,0,0,.16);
      box-shadow: inset -2px 0 0 rgba(255,255,255,.04); }
    .side h3 { margin: 4px 4px 2px; font-size: 11px; letter-spacing: .16em; color: #95a687; }
    .cat { display: flex; align-items: center; justify-content: space-between; height: 32px; padding: 0 10px; border: 0; border-radius: 8px;
      background: transparent; color: #d7e0cc; font-size: 14px; cursor: pointer; text-align: left; }
    .cat span:last-child { font-size: 12px; color: #8fa181; }
    .cat:hover { background: rgba(255,255,255,.07); }
    .cat.on { background: rgba(126,229,89,.16); color: #fff; box-shadow: inset 3px 0 0 #7ee559; }
    .side .grow { flex: 1; }
    .sbtn { height: 36px; border: 0; border-radius: 9px; color: #fff; font-size: 13px; letter-spacing: .1em; cursor: pointer;
      background: #58a6e2; box-shadow: inset 0 -4px 0 #3f87c2; text-shadow: 0 2px 0 rgba(0,0,0,.15); }
    .sbtn.wood { background: #a8834f; box-shadow: inset 0 -4px 0 #8a6a3c; }
    .sbtn.ghost { background: rgba(255,255,255,.08); box-shadow: inset 0 -4px 0 rgba(0,0,0,.25); }
    .sbtn:hover { filter: brightness(1.08); }
    .sbtn:active, .bar:active, .opt:active, .tog:active, .step:active, .mini:active, .btn:active { transform: translateY(2px); }

    .content { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; }
    .pane { flex: 1 1 auto; min-height: 0; display: none; flex-direction: column; }
    .pane.on { display: flex; }
    .tools { flex: 0 0 auto; display: flex; align-items: center; gap: 8px; padding: 14px 16px 10px; flex-wrap: wrap; }
    .chip { height: 28px; padding: 0 11px; border: 0; border-radius: 7px; background: rgba(255,255,255,.08); color: #d7e0cc; font-size: 12px;
      letter-spacing: .12em; cursor: pointer; box-shadow: inset 0 -3px 0 rgba(0,0,0,.25); }
    .chip:hover { background: rgba(255,255,255,.14); }
    .chip.on { background: #58a6e2; color: #fff; box-shadow: inset 0 -3px 0 #3f87c2; }
    .search { display: flex; align-items: center; gap: 6px; height: 34px; width: 100%; padding: 0 10px; border-radius: 8px; margin: 2px 0 6px;
      background: rgba(0,0,0,.28); box-shadow: inset 0 0 0 1px rgba(255,255,255,.08); }
    .search svg { width: 15px; height: 15px; flex: 0 0 auto; color: #95a687; }
    .search input { flex: 1; min-width: 0; height: 100%; border: 0; background: transparent; color: #fff; font-size: 14px; outline: none; font-family: inherit; }
    .search input::placeholder { color: #8a9a7d; }
    .scroll { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 4px 16px 16px; scrollbar-width: thin; scrollbar-color: rgba(255,255,255,.18) transparent; }
    .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(176px, 1fr)); gap: 12px; }
    .empty { padding: 40px 10px; text-align: center; color: #a9b79a; font-size: 15px; }

    /* cards (1.0.58 look): icon tile, accent strip + glow while on, one footer row
       with Options and an on / off switch */
    .card { position: relative; display: flex; flex-direction: column; border-radius: 14px; overflow: hidden;
      background: linear-gradient(180deg, rgba(255,255,255,.08), rgba(255,255,255,.035));
      box-shadow: inset 0 0 0 1px rgba(255,255,255,.07), 0 4px 0 rgba(0,0,0,.28); transition: transform .12s ease, box-shadow .12s ease, background .12s ease; }
    .card::before { content: ""; position: absolute; left: 0; right: 0; top: 0; height: 3px; background: transparent; }
    .card.on::before { background: linear-gradient(90deg, #7ee559, #5fd0a8); }
    .card.on { box-shadow: inset 0 0 0 1px rgba(126,229,89,.38), 0 4px 0 rgba(0,0,0,.28), 0 10px 24px rgba(126,229,89,.08); }
    .card:hover { transform: translateY(-2px); background: linear-gradient(180deg, rgba(255,255,255,.11), rgba(255,255,255,.05)); }
    .art { min-height: 136px; flex: 1 0 auto; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 7px; padding: 14px 10px 8px; text-align: center; }
    .ico { width: 40px; height: 40px; color: #fff; filter: drop-shadow(0 3px 0 rgba(0,0,0,.3)); }
    .ico svg { width: 100%; height: 100%; display: block; }
    .art .ico { width: 50px; height: 50px; padding: 11px; border-radius: 14px; background: rgba(255,255,255,.07); filter: none;
      box-shadow: inset 0 -3px 0 rgba(0,0,0,.22); color: #e9f0e1; }
    .card.on .art .ico { background: rgba(126,229,89,.17); color: #a7f28c; box-shadow: inset 0 -3px 0 rgba(0,0,0,.2), 0 0 0 1px rgba(126,229,89,.25); }
    .card.off .art .ico { color: #b9c4ad; }
    .card .name { font-size: 17px; color: #fff; line-height: 1.1; }
    .card .desc { font-size: 11.5px; color: #a9b79a; line-height: 1.25; max-width: 100%; display: -webkit-box; -webkit-line-clamp: 4; min-height: 2.5em; -webkit-box-orient: vertical; overflow: hidden; }
    .cfoot { display: flex; gap: 6px; padding: 2px 8px 8px; }
    .cfoot > .opt, .cfoot > .bar, .cfoot > .slotbar { flex: 1 1 0; min-width: 0; }
    .opts { display: flex; height: 30px; box-shadow: inset 0 1px 0 rgba(255,255,255,.07); }
    .opt { flex: 1; border: 0; background: rgba(0,0,0,.18); color: #e4ebda; font-size: 12px; letter-spacing: .16em; cursor: pointer; }
    .opt:hover { background: rgba(255,255,255,.1); color: #fff; }
    .cfoot .opt { height: 32px; border-radius: 9px; display: flex; align-items: center; justify-content: center; gap: 6px; font-size: 11px; letter-spacing: .12em;
      background: rgba(0,0,0,.24); box-shadow: inset 0 -3px 0 rgba(0,0,0,.22); }
    .cfoot .opt svg { width: 14px; height: 14px; flex: 0 0 auto; }
    .cfoot .opt .ico { width: 14px; height: 14px; filter: none; color: inherit; }
    .opt.gear { flex: 0 0 34px; display: flex; align-items: center; justify-content: center; box-shadow: inset 1px 0 0 rgba(255,255,255,.07); }
    .opt.gear svg { width: 15px; height: 15px; }
    .bar { height: 34px; border: 0; color: #fff; font-size: 13px; letter-spacing: .18em; cursor: pointer; text-shadow: 0 2px 0 rgba(0,0,0,.15);
      background: #7ee559; box-shadow: inset 0 -4px 0 #5fbd44; display: flex; align-items: center; justify-content: center; gap: 8px; }
    .bar.off { background: rgba(255,255,255,.08); color: #f0a3a3; box-shadow: inset 0 -4px 0 rgba(0,0,0,.25); text-shadow: none; }
    .bar.val { background: #58a6e2; box-shadow: inset 0 -4px 0 #3f87c2; }
    .bar:hover { filter: brightness(1.07); }
    .cfoot .bar { height: 32px; border-radius: 9px; font-size: 12px; letter-spacing: .14em; box-shadow: inset 0 -3px 0 #5fbd44; }
    .cfoot .bar.off { box-shadow: inset 0 -3px 0 rgba(0,0,0,.25); }
    .cfoot .bar.val { box-shadow: inset 0 -3px 0 #3f87c2; letter-spacing: .06em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; display: block; padding: 0 6px; }
    /* the switch inside an on / off bar */
    .bar .sw { position: relative; width: 26px; height: 15px; border-radius: 8px; background: rgba(0,0,0,.28); flex: 0 0 auto; }
    .bar .sw::after { content: ""; position: absolute; top: 2px; left: 13px; width: 11px; height: 11px; border-radius: 50%; background: #fff;
      box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: left .14s ease; }
    .bar.off .sw { background: rgba(0,0,0,.35); }
    .bar.off .sw::after { left: 2px; background: #d36060; }
    .cfoot .slotbar ::slotted(*) { height: 32px !important; border-radius: 9px; }
    .slotbar { display: block; }
    .prow .name { display: flex; align-items: center; gap: 8px; }
    .prow.active { box-shadow: inset 3px 0 0 #7ee559; background: rgba(126,229,89,.1); }
    .pico { width: 18px; height: 18px; display: inline-flex; color: #a9b79a; }
    .pico svg { width: 18px; height: 18px; }
    .tag { font-size: 10px; letter-spacing: .16em; padding: 3px 7px; border-radius: 5px; background: #7ee559; color: #1e2817; }
    input.pname { width: 100%; height: 38px; padding: 0 12px; border: 0; border-radius: 8px; background: rgba(0,0,0,.3); color: #fff; font-size: 15px;
      box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); font-family: inherit; }
    .mini.green { background: #7ee559; color: #1e2817; box-shadow: inset 0 -4px 0 #5fbd44; }
    .mini.ghostb { background: rgba(255,255,255,.12); box-shadow: inset 0 -4px 0 rgba(0,0,0,.2); }
    .side select { height: 34px; font-size: 14px; }

    /* options page of one module */
    .ohead { flex: 0 0 auto; display: flex; align-items: center; gap: 12px; padding: 14px 16px 12px; }
    .back { height: 34px; padding: 0 12px; border: 0; border-radius: 8px; background: rgba(255,255,255,.08); color: #fff; font-size: 13px;
      letter-spacing: .12em; cursor: pointer; box-shadow: inset 0 -3px 0 rgba(0,0,0,.25);
      display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; flex: 0 0 auto; }
    .back:hover { background: rgba(255,255,255,.14); }
    .ohead .ico { width: 34px; height: 34px; flex: 0 0 auto; }
    .ohead .t { min-width: 0; }
    .ohead .t b { display: block; font-size: 21px; color: #fff; font-weight: 400; }
    .ohead .t span { display: block; font-size: 12.5px; color: #a9b79a; }
    .ohead .bar { margin-left: auto; width: 150px; border-radius: 9px; }

    /* setting rows (options pages and SETTINGS tab) */
    .section { margin: 0 0 14px; }
    .section h2 { margin: 6px 2px 8px; font-size: 12px; letter-spacing: .18em; color: #95a687; font-weight: 400; display: flex; align-items: center; gap: 8px; }
    .section h2::before { content: ""; width: 8px; height: 8px; border-radius: 2px; background: #7ee559; box-shadow: 0 2px 0 #5fbd44; }
    .row { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 54px;
      padding: 8px 12px; margin: 0 0 6px; background: rgba(255,255,255,.06); border-radius: 10px; color: #eef3e6; font-size: 16px;
      box-shadow: inset 0 -3px 0 rgba(0,0,0,.2); }
    .row:hover { background: rgba(255,255,255,.09); }
    .row .sub { display: block; font-size: 12.5px; color: #a9b79a; margin-top: 2px; line-height: 1.3; }
    .row .sub.warn { color: #e0b46a; }
    .ctl { flex: 0 0 auto; width: 300px; display: flex; justify-content: flex-end; align-items: center; gap: 6px; }
    select { appearance: none; width: 100%; height: 38px; padding: 0 34px 0 12px; border: 0; border-radius: 8px;
      background: rgba(0,0,0,.3) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='9'%3E%3Cpath d='M0 0h14L7 9z' fill='%23ffffff'/%3E%3C/svg%3E") no-repeat right 12px center;
      color: #fff; font-size: 15px; cursor: pointer; box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); font-family: inherit; }
    option { color: #222; }
    select:focus, input:focus { outline: 3px solid rgba(126,229,89,.6); }
    .num { min-width: 54px; height: 38px; padding: 0 6px; display: flex; align-items: center; justify-content: center; border-radius: 8px;
      background: rgba(0,0,0,.3); color: #fff; font-size: 15px; box-shadow: inset 0 0 0 1px rgba(255,255,255,.1); }
    input.num { width: 70px; border: 0; text-align: center; font-family: inherit; }
    .step { width: 32px; height: 38px; border: 0; border-radius: 8px; background: rgba(255,255,255,.12); color: #fff; cursor: pointer; font-size: 12px;
      box-shadow: inset 0 -4px 0 rgba(0,0,0,.25); }
    input[type=range] { -webkit-appearance: none; width: 118px; height: 8px; border-radius: 4px; background: rgba(0,0,0,.35); outline: none; }
    input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 16px; height: 24px; border-radius: 6px; background: #7ee559;
      box-shadow: inset 0 -4px 0 #5fbd44; cursor: pointer; }
    .mmc-color { -webkit-appearance: none; width: 100%; height: 38px; padding: 4px; border: 0; border-radius: 8px; background: rgba(255,255,255,.12);
      box-shadow: inset 0 -4px 0 rgba(0,0,0,.25); cursor: pointer; }
    .mmc-color::-webkit-color-swatch-wrapper { padding: 0; }
    .mmc-color::-webkit-color-swatch { border: 0; border-radius: 5px; }
    .tog { width: 100%; height: 38px; border: 0; border-radius: 8px; background: #d36060; color: #fff; font-size: 13px; letter-spacing: .16em; cursor: pointer;
      box-shadow: inset 0 -4px 0 #b04848; text-shadow: 0 2px 0 rgba(0,0,0,.15); }
    .tog.on { background: #7ee559; box-shadow: inset 0 -4px 0 #5fbd44; }
    .mini { height: 38px; padding: 0 14px; border: 0; border-radius: 8px; background: #58a6e2; color: #fff; font-size: 14px; cursor: pointer;
      box-shadow: inset 0 -4px 0 #3f87c2; white-space: nowrap; }
    .mini.red { background: #d36060; box-shadow: inset 0 -4px 0 #b04848; }
    .mini[hidden] { display: none; }
    .tog.keybind { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
    .tog.keybind.on { background: #58a6e2; box-shadow: inset 0 -4px 0 #4489bf; }
    .tog.keybind.wait { background: #e0a23a; box-shadow: inset 0 -4px 0 #b57f24; }
    .mini.kb { flex: 0 0 auto; width: 84px; padding: 0 6px; font-size: 12px; letter-spacing: .06em; overflow: hidden; text-overflow: ellipsis;
      background: rgba(255,255,255,.12); box-shadow: inset 0 -4px 0 rgba(0,0,0,.2); color: #dfe8d3; }
    .mini.kb.set { background: #58a6e2; box-shadow: inset 0 -4px 0 #4489bf; color: #fff; }
    .mini.kb.wait { background: #e0a23a; box-shadow: inset 0 -4px 0 #b57f24; color: #fff; }
    .kbflash { position: fixed; left: 50%; top: 64px; transform: translateX(-50%); z-index: 2147483644; pointer-events: none; opacity: 0;
      transition: opacity .15s; padding: 7px 14px; border-radius: 9px; background: rgba(20,24,18,.82); color: #7ee559; font-size: 14px; letter-spacing: .08em; white-space: nowrap; }
    .kbflash.off { color: #ff8a8a; }
    .kbflash.show { opacity: 1; }
    .chips { display: flex; flex-wrap: wrap; gap: 4px; justify-content: flex-end; }
    .chips .chip.on { background: #7ee559; box-shadow: inset 0 -3px 0 #5fbd44; }
    .info { font-size: 13px; color: #dfe8d3; background: rgba(126,229,89,.1); border-radius: 9px; padding: 9px 11px; margin: 0 0 6px; line-height: 1.35;
      box-shadow: inset 3px 0 0 #7ee559; }
    kbd { display: inline-block; padding: 1px 6px; border-radius: 5px; background: rgba(0,0,0,.35); color: #fff; font: 12px ui-monospace, Menlo, monospace; }

    /* GAME tab: the game's own settings card is slotted in here */
    .texwrap { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; padding: 14px 16px 12px;
      --tx-accent: #7ee559; --tx-accent-ink: #fff; --tx-muted: #a9b79a; --tx-panel: rgba(0,0,0,.22); --tx-radius: 12px; --tx-tile-w: 82px; --tx-tile-h: 92px; }
    .texwrap .tx { gap: 8px; }
    .texwrap .tx-b { height: 30px; padding: 0 10px; font-size: 12.5px; }
    .texwrap .tx-top h2 { font-size: 17px; }
    .texwrap .tx { flex: 1 1 auto; }
    .gamewrap { flex: 1 1 auto; min-height: 0; overflow: auto; padding: 14px 16px 16px; display: flex; flex-direction: column; align-items: center; gap: 10px; }
    .gamewrap ::slotted(*) { width: min(440px, 100%); }

    .foot { flex: 0 0 auto; display: flex; align-items: center; gap: 10px; padding: 9px 16px; background: rgba(0,0,0,.22);
      box-shadow: inset 0 2px 0 rgba(255,255,255,.04); color: #a9b79a; font-size: 12.5px; min-height: 48px; }
    .foot .msg { flex: 1; min-width: 0; }
    .foot .pend { display: none; align-items: center; gap: 8px; color: #ffe2a8; }
    .foot .pend.show { display: flex; }
    .foot .pend .mini { height: 30px; font-size: 13px; }

    /* ---------- Escape menu (unchanged look) ---------- */
    .esc { width: min(380px, 92vw); background: #768f5a; border-radius: 14px; box-shadow: 0 8px 0 rgba(0,0,0,.25), 0 20px 50px rgba(0,0,0,.35); overflow: hidden;
      background-image: linear-gradient(rgba(0,0,0,.05) 2px, transparent 2px), linear-gradient(90deg, rgba(0,0,0,.05) 2px, transparent 2px);
      background-size: 40px 40px; }
    .esc .top { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 14px 18px 10px; color: #fff; }
    .esc .top h1 { margin: 0; font-size: 30px; letter-spacing: .02em; text-shadow: 0 4px 0 rgba(0,0,0,.22); }
    .esc .x { background: rgba(0,0,0,.2); }
    .esc .list { display: flex; flex-direction: column; gap: 9px; padding: 4px 16px 12px; }
    .esc .list .btn { width: 100%; height: 50px; font-size: 20px; }
    .esc .split { display: flex; gap: 9px; }
    .esc .split .btn { flex: 1; font-size: 17px; }
    .esc .confirm { display: none; padding: 4px 16px 12px; }
    .esc .confirm p { margin: 0 0 12px; padding: 12px 14px; background: #fff; border-radius: 10px; color: #4a4a4a; font-size: 17px; line-height: 1.35;
      box-shadow: 0 4px 0 rgba(0,0,0,.18); }
    .esc.asking .list { display: none; }
    .esc.asking .confirm { display: block; }
    .esc .hint { padding: 0 16px 14px; color: #f4f9ee; font-size: 13px; text-shadow: 0 1px 0 rgba(0,0,0,.2); }
    .btn { height: 44px; padding: 0 22px; border: 0; border-radius: 10px; background: #9a9a9a; color: #fff; font-size: 18px; letter-spacing: .02em;
      cursor: pointer; box-shadow: inset 0 -5px 0 rgba(0,0,0,.18); text-shadow: 0 2px 0 rgba(0,0,0,.12); }
    .btn:hover { filter: brightness(1.06); }
    .btn.primary { background: #7ee559; box-shadow: inset 0 -5px 0 #5fbd44; }
    .btn.blue { background: #58a6e2; box-shadow: inset 0 -5px 0 #3f87c2; }
    .btn.red { background: #d36060; box-shadow: inset 0 -5px 0 #b04848; }
    .btn.wood { background: #a8834f; box-shadow: inset 0 -5px 0 #8a6a3c; }
    .gearbtn { position: fixed; left: 12px; bottom: 12px; z-index: 2147483645; width: 46px; height: 46px; border-radius: 12px;
      border: 0; background: #fff; color: #4a4a4a; font-size: 24px; cursor: pointer; display: none; box-shadow: 0 4px 0 rgba(0,0,0,.25); }
    .gearbtn.show { display: block; }
    .gearbtn:hover { background: #7ee559; color: #fff; }
    /* "N playing on MooMoo Client", beside the gear on the main menu */
    .online { position: fixed; left: 68px; bottom: 21px; z-index: 2147483645; display: none; align-items: center; gap: 8px; height: 28px;
      padding: 0 12px; border-radius: 99px; background: #fff; color: #4a4a4a; font-size: 14px; box-shadow: 0 3px 0 rgba(0,0,0,.25); pointer-events: none; }
    .online.show { display: flex; }
    .online i { width: 9px; height: 9px; border-radius: 50%; background: #7ee559; box-shadow: 0 0 0 3px rgba(126,229,89,.3); }
    /* Update toast */
    .toast { position: fixed; right: 14px; bottom: 14px; z-index: 2147483645; display: none; align-items: center; gap: 12px;
      padding: 10px 12px 10px 16px; background: #fff; color: #4a4a4a; font-size: 15px; border-radius: 10px;
      box-shadow: 0 5px 0 rgba(0,0,0,.25); }
    .toast.show { display: flex; }
    .toast .btn { height: 36px; padding: 0 14px; font-size: 15px; }
    .toast .x { width: 32px; height: 32px; font-size: 20px; background: #e9e9e9; color: #4a4a4a; box-shadow: none; }
    @media (max-width: 760px) { .side { display: none; } .ctl { width: 220px; } }

    /* ---------- Dark theme (THEME settings; colours come from theme.js on <html>) ---------- */
    :host(.th) .mm { background-color: var(--mmc-panel-strong, rgba(20,20,24,.92)); background-image: none; color: var(--mmc-text, #fff);
      border-radius: calc(var(--mmc-radius, 8px) * 2); }
    :host(.th) .word, :host(.th) .card .name, :host(.th) .ohead .t b, :host(.th) .row, :host(.th) .cat, :host(.th) .nav button { color: var(--mmc-text, #fff); }
    :host(.th) .ver, :host(.th) .side h3, :host(.th) .cat span:last-child, :host(.th) .card .desc, :host(.th) .ohead .t span,
      :host(.th) .section h2, :host(.th) .row .sub, :host(.th) .foot, :host(.th) .empty, :host(.th) .search svg { color: var(--mmc-text-dim, #aaa); }
    :host(.th) .row .sub.warn { color: #e0b46a; }
    :host(.th) .search input::placeholder { color: var(--mmc-text-dim, #aaa); }
    :host(.th) .card, :host(.th) .row, :host(.th) .info { border-radius: calc(var(--mmc-radius, 8px) + 2px); }
    :host(.th) .nav button, :host(.th) .x, :host(.th) .chip, :host(.th) .cat, :host(.th) .sbtn, :host(.th) .back, :host(.th) .tog, :host(.th) .mini,
      :host(.th) .step, :host(.th) .num, :host(.th) select, :host(.th) .search, :host(.th) input.pname, :host(.th) .mmc-color, :host(.th) .btn { border-radius: var(--mmc-radius, 8px); }
    :host(.th) .nav button.on, :host(.th) .bar:not(.off):not(.val), :host(.th) .tog.on:not(.keybind), :host(.th) .mini.green, :host(.th) .chips .chip.on,
      :host(.th) .btn.primary { background: var(--mmc-accent, #7ee559); box-shadow: inset 0 -4px 0 var(--mmc-accent-dark, #5fbd44); }
    :host(.th) .cat.on { background: color-mix(in srgb, var(--mmc-accent, #7ee559) 16%, transparent); color: var(--mmc-text, #fff);
      box-shadow: inset 3px 0 0 var(--mmc-accent, #7ee559); }
    :host(.th) .prow.active { background: color-mix(in srgb, var(--mmc-accent, #7ee559) 10%, transparent); box-shadow: inset 3px 0 0 var(--mmc-accent, #7ee559); }
    :host(.th) .tag { background: var(--mmc-accent, #7ee559); color: #141418; }
    :host(.th) .section h2::before { background: var(--mmc-accent, #7ee559); box-shadow: 0 2px 0 var(--mmc-accent-dark, #5fbd44); }
    :host(.th) .info { color: var(--mmc-text, #fff); background: color-mix(in srgb, var(--mmc-accent, #7ee559) 10%, transparent);
      box-shadow: inset 3px 0 0 var(--mmc-accent, #7ee559); }
    :host(.th) input[type=range]::-webkit-slider-thumb { background: var(--mmc-accent, #7ee559); box-shadow: inset 0 -4px 0 var(--mmc-accent-dark, #5fbd44); }
    :host(.th) select:focus, :host(.th) input:focus { outline-color: color-mix(in srgb, var(--mmc-accent, #7ee559) 60%, transparent); }
    :host(.th) .esc { background-color: var(--mmc-panel-strong, rgba(20,20,24,.92)); background-image: none; border-radius: calc(var(--mmc-radius, 8px) * 1.75); }
    :host(.th) .esc .top, :host(.th) .esc .hint { color: var(--mmc-text, #fff); }
    :host(.th) .esc .hint { opacity: .7; }
    :host(.th) .esc .confirm p { background: rgba(255,255,255,.08); color: var(--mmc-text, #fff); box-shadow: none; border-radius: var(--mmc-radius, 8px); }
    :host(.th) .gearbtn, :host(.th) .toast { background: var(--mmc-panel-strong, rgba(20,20,24,.92)); color: var(--mmc-text, #fff); border-radius: calc(var(--mmc-radius, 8px) + 4px); }
    :host(.th) .online { background: var(--mmc-panel-strong, rgba(20,20,24,.92)); color: var(--mmc-text, #fff); }
    :host(.th) .gearbtn:hover { background: var(--mmc-accent, #7ee559); color: #fff; }
    :host(.th) .toast .x { background: rgba(255,255,255,.1); color: var(--mmc-text, #fff); }
    /* a one-click theme is on (looks.js): the last lime parts follow its accent */
    :host(.th.lk) .card.on::before { background: var(--mmc-accent); }
    :host(.th.lk) .card.on { box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--mmc-accent) 45%, transparent), 0 4px 0 rgba(0,0,0,.28); }
    :host(.th.lk) .card.on .art .ico { background: color-mix(in srgb, var(--mmc-accent) 20%, transparent); color: color-mix(in srgb, var(--mmc-accent) 60%, #fff);
      box-shadow: inset 0 -3px 0 rgba(0,0,0,.2), 0 0 0 1px color-mix(in srgb, var(--mmc-accent) 30%, transparent); }
    :host(.th.lk) .cfoot .bar:not(.off):not(.val) { box-shadow: inset 0 -3px 0 var(--mmc-accent-dark); }
    :host(.th.lk) .kbflash:not(.off) { color: var(--mmc-accent); }
    :host(.th.lk) .online i { background: var(--mmc-accent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--mmc-accent) 30%, transparent); }
    :host(.th.lk) .texwrap { --tx-accent: var(--mmc-accent); }
    :host(.th.lk) .search svg, :host(.th.lk) .side h3, :host(.th.lk) .pico { color: var(--mmc-text-dim); }
    :host(.th) .lk { --lk-text: var(--mmc-text, #fff); --lk-muted: var(--mmc-text-dim, #aaa); --lk-accent: var(--mmc-accent, #7ee559); }
  `;
  // Theme defaults (Reset Theme puts back only these; main.js has the same).
  const THEME_DEF = { themeOn: true, themePanel: '#141418', themeOpacity: 75, themeText: '#ffffff', themeAccent: '#7ee559', themeRadius: 8 };
  // The menu follows the dark theme (not in Plain Mode, which adds nothing to the page).
  function paintTheme() {
    if (!host || !state) return;
    host.classList.toggle('th', !PLAIN && !!state.themeOn);
    host.classList.toggle('lk', !PLAIN && !!state.themeOn && !!state.look);
  }

  // Line icons (24 x 24, drawn with the text colour).
  const ICONS = {
    replay: '<path d="M4 12a8 8 0 1 0 2.6-5.9L4 8.5M4 4v4.5h4.5"/><path d="M10.2 9v6l5-3z"/>',
    clip: '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="M15.5 10.5 21.5 7v10l-6-3.5"/>',
    stats: '<path d="M4 20V11M10 20V4M16 20v-8M22 20H2"/>',
    ping: '<path d="M2 9a15 15 0 0 1 20 0M5.5 12.5a10 10 0 0 1 13 0M9 16a5 5 0 0 1 6 0"/><circle cx="12" cy="19.5" r="1" fill="currentColor"/>',
    keys: '<rect x="2" y="6" width="20" height="12" rx="2.5"/><path d="M6 10h1M10 10h1M14 10h1M18 10h0M7 14h10"/>',
    board: '<path d="M8 21h8M12 16v5M7 4h10v5a5 5 0 0 1-10 0V4zM7 6H4a3 3 0 0 0 3 4M17 6h3a3 3 0 0 1-3 4"/>',
    blur: '<circle cx="15" cy="12" r="6"/><path d="M2 8h5M1 12h6M2 16h5"/>',
    river: '<path d="M2 8c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0M2 13c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0M2 18c2.5-2 4.5-2 7 0s4.5 2 7 0 4.5-2 6 0"/>',
    vignette: '<rect x="2.5" y="4.5" width="19" height="15" rx="2.5"/><ellipse cx="12" cy="12" rx="5.5" ry="4"/>',
    sun: '<circle cx="9" cy="10" r="4"/><path d="M9 2v1.5M9 16.5V18M1 10h1.5M3.3 4.3l1.1 1.1M3.3 15.7l1.1-1.1M14.7 4.3l-1.1 1.1"/><path d="M21.5 17.5A6 6 0 0 1 15.5 10a6 6 0 1 0 6 7.5z"/>',
    glow: '<circle cx="12" cy="12" r="3.5"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M18.7 5.3l-2.1 2.1M7.4 16.6l-2.1 2.1"/>',
    rain: '<path d="M7 14.5a4.5 4.5 0 0 1 .3-9A5.5 5.5 0 0 1 17.8 7a3.8 3.8 0 0 1-.3 7.5"/><path d="M8.5 17.5l-1 3M12.5 14.5l-2 6M16.5 17.5l-1 3"/>',
    eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
    heart: '<path d="M12 20s-7.5-4.6-9.3-9.2A5 5 0 0 1 12 7a5 5 0 0 1 9.3 3.8C19.5 15.4 12 20 12 20z"/><path d="M7 12h3l1-2 2 4 1-2h3"/>',
    dots: '<circle cx="7.5" cy="13" r="3.5"/><circle cx="16.5" cy="13" r="3.5"/><path d="M3 7.5a11 11 0 0 1 18 0"/>',
    burst: '<path d="M12 2.5l2.2 5.6 5.8-1.8-3.6 4.9 4.6 3.8-6 .6.6 5.9-3.6-3.8-3.6 3.8.6-5.9-6-.6 4.6-3.8L4 6.3l5.8 1.8z"/>',
    aim: '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><path d="M12 1.5V6M12 18v4.5M1.5 12H6M18 12h4.5"/>',
    sword: '<path d="M20.5 3.5L9 15M14.5 3.5h6v6M6.5 12.5l5 5M3.5 20.5l3.5-3.5"/>',
    hat: '<path d="M2.5 18h19M6 18c0-6.5 2.5-11 6-11s6 4.5 6 11"/><path d="M7.5 13.5h9"/>',
    home: '<path d="M3 11.5L12 4l9 7.5M5.5 9.5V20h13V9.5M10 20v-5h4v5"/>',
    zoom: '<circle cx="10.5" cy="10.5" r="7"/><path d="M21 21l-5.5-5.5M7.5 10.5h6M10.5 7.5v6"/>',
    gauge: '<path d="M3.5 18a8.5 8.5 0 1 1 17 0"/><path d="M12 18l4.5-6.5M7 18h.01M17 18h.01M12 9.5V10"/>',
    feather: '<path d="M20 4c-8 0-13 5-14 14M20 4c0 7-4 12-11 12M6 18l-2 2M10 12h5"/>',
    apple: '<path d="M12 7c-2-1.5-7-1.5-7 4.5 0 4 3 8.5 5 8.5 1 0 1.2-.5 2-.5s1 .5 2 .5c2 0 5-4.5 5-8.5 0-6-5-6-7-4.5z"/><path d="M12 7c0-2 1-3.5 3-4.5"/>',
    shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    search: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.8-4.8"/>',
    screen: '<rect x="2.5" y="4" width="19" height="13" rx="2"/><path d="M8 21h8M12 17v4"/>',
    cursor: '<path d="M5 3l14 7-6 2-2 6z"/><path d="M13 12l6 6"/>',
    grid: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 3v18M15 3v18M3 9h18M3 15h18"/>',
    lock: '<rect x="4.5" y="10.5" width="15" height="10" rx="2"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
    move: '<path d="M12 2v20M2 12h20M12 2l-3 3M12 2l3 3M12 22l-3-3M12 22l3-3M2 12l3-3M2 12l3 3M22 12l-3-3M22 12l-3 3"/>',
    people: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6"/><circle cx="17" cy="9" r="2.5"/><path d="M16 14.2c3 .2 5.5 2.3 5.5 5.8"/>',
    shop: '<path d="M3 9l1.5-5h15L21 9M3 9h18v2.5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM4.5 13.5V20h15v-6.5"/>',
    stack: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4.4 3.6-7.5 8-7.5s8 3.1 8 7.5"/>',
    discord: '<path d="M7 7.5c3.2-1.3 6.8-1.3 10 0 1.6 2.6 2.4 5.4 2.2 8.6-1.4 1.1-2.8 1.8-4.3 2.2l-.9-1.6M7 7.5C5.4 10.1 4.6 12.9 4.8 16.1c1.4 1.1 2.8 1.8 4.3 2.2l.9-1.6M8 15.5c2.6 1 5.4 1 8 0"/><circle cx="9.5" cy="12.5" r="1"/><circle cx="14.5" cy="12.5" r="1"/>',
    brush: '<path d="M14.5 4.5l5 5L10 19H5v-5z"/><path d="M12.5 6.5l5 5M5 19l-2 2"/>',
    layout: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
  };
  function icon(name, cls = 'ico') {
    const d = document.createElement('div');
    d.className = cls;
    d.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + (ICONS[name] || '') + '</svg>';
    return d;
  }

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'class') n.className = v;
      else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
      else if (v !== undefined && v !== null) n.setAttribute(k, v);
    }
    for (const kid of kids) n.append(kid);
    return n;
  }

  function set(key, value) {
    state[key] = value;
    ipcRenderer.send('mmc:set', key, value);
  }

  // Did the game's script get the hook for this live switch? (bundle-patch.js;
  // false only if the game was updated and the code it looks for moved)
  const hooked = (name) => { try { const a = ipcRenderer.sendSync('mmc:patched'); return !a || !!a[name]; } catch (e) { return true; } };

  // ---- "needs a reload / restart" note in the footer ----
  let pending = null;   // 'reload' | 'restart'
  function needs(kind) {
    if (pending === 'restart') return;
    pending = kind;
    if (!ui) return;
    ui.pendText.textContent = kind === 'restart' ? 'A change you made works after the app restarts.' : 'A change you made works after the game reloads' + (inMatch ? ' (you leave this match).' : '.');
    ui.pendBtn.textContent = kind === 'restart' ? 'Restart Now' : 'Reload Now';
    ui.pend.classList.add('show');
  }

  function row(name, sub, control, warn) {
    // A live on / off switch gets a key chip next to it (bind a key to flip it).
    if (control && control.bindId) {
      if (!BIND_LABEL[control.bindId]) BIND_LABEL[control.bindId] = (optCard ? optCard + ' › ' : '') + name;
      control = el('div', { style: 'display:flex;gap:6px;align-items:center;width:100%' }, control, bindChip(control.bindId));
    }
    return el('div', { class: 'row' },
      el('div', {}, el('span', { class: 'name' }, name), sub ? el('span', { class: 'sub' + (warn ? ' warn' : '') }, sub) : ''),
      el('div', { class: 'ctl' }, control));
  }
  const note = (name, sub) => el('div', { class: 'row' }, el('div', {}, el('span', { class: 'name' }, name), el('span', { class: 'sub' }, sub)));
  const section = (title, ...rows) => el('div', { class: 'section' }, el('h2', {}, title), ...rows);

  function capSelect(key, includeUnlimited = true) {
    const s = el('select', { onchange: () => set(key, Number(s.value)) });
    for (const c of CAPS) {
      if (!includeUnlimited && c === 0) continue;
      const o = el('option', { value: String(c) }, capLabel(c));
      if (state[key] === c) o.selected = true;
      s.append(o);
    }
    return s;
  }

  // Unfocused / Minimized Cap: only ever lowers the cap; 0 = Off.
  function bgCapSelect(key) {
    const s = el('select', { onchange: () => set(key, Number(s.value)) });
    for (const c of [0, 120, 60, 30, 15]) {
      const o = el('option', { value: String(c) }, c > 0 ? String(c) : 'Off');
      if (state[key] === c) o.selected = true;
      s.append(o);
    }
    return s;
  }

  // Pick one of a few numbers (a value set elsewhere is kept as its own entry).
  function numChoice(key, options, unit = '') {
    const s = el('select', { onchange: () => set(key, Number(s.value)) });
    const list = options.some(([v]) => v === state[key]) ? options : [...options, [state[key], state[key] + unit]];
    for (const [v, label] of list) {
      const o = el('option', { value: String(v) }, label);
      if (state[key] === v) o.selected = true;
      s.append(o);
    }
    return s;
  }

  // Pick one of a few values (stored as strings), applied live.
  function choice(key, options, after) {
    const s = el('select', { onchange: () => { const from = state[key]; set(key, s.value); if (after) after(from, s.value); } });
    for (const [v, label] of options) {
      const o = el('option', { value: v }, label);
      if (state[key] === v) o.selected = true;
      s.append(o);
    }
    return s;
  }

  // On / off switch. `apply`: 'reload' or 'restart' when the change only
  // takes effect after one.
  // Painters of the switches on screen, so one setting shown in two places
  // (e.g. Discord Status card and Settings > App) stays in step.
  const togglePainters = [];
  let kcPaint = null;   // the open Killclipper card's status line
  function toggle(key, apply, after) {
    const b = el('button', { class: 'tog' });
    const paint = () => { b.textContent = state[key] ? 'ON' : 'OFF'; b.classList.toggle('on', !!state[key]); };
    b.addEventListener('click', () => { set(key, !state[key]); paint(); if (apply) needs(apply); if (after) after(); });
    paint();
    togglePainters.push(paint);
    // Only switches that apply live can be put on a key (a key that needs a
    // restart to do anything would look broken).
    if (!apply) { b.bindId = key; if (after) BIND_AFTER[key] = after; }
    return b;
  }

  // Colour swatch (#rrggbb), applied live.
  function colorPick(key, fallback = '#ffffff') {
    const c = el('input', { type: 'color', class: 'mmc-color', value: /^#[0-9a-f]{6}$/i.test(state[key] || '') ? state[key] : fallback });
    c.addEventListener('input', () => set(key, c.value.toLowerCase()));
    return c;
  }

  // Map Colours: a preset fills every ground colour at once (the swatches follow).
  const MAP_KEYS = ['mapGrass', 'mapSnow', 'mapDesert', 'mapBank', 'mapRiver'];
  const MAP_PRESETS = {
    game: ['#b6db66', '#ffffff', '#dbc666', '#dbc666', '#91b2db'],
    dark: ['#4f6b34', '#9aa3ad', '#8a7c45', '#8a7c45', '#3d5470'],
    winter: ['#cfe3c8', '#e9f2fb', '#e3d8b8', '#e3d8b8', '#8fb7de'],
    autumn: ['#c9a14a', '#f2ede4', '#d9a066', '#d9a066', '#6f9cc4'],
    soft: ['#a7c47e', '#eef1f4', '#cdbf8e', '#cdbf8e', '#8eaecf'],
  };
  const mapSwatches = {};
  function mapColor(key, fallback) { return (mapSwatches[key] = colorPick(key, fallback)); }
  function mapPreset() {
    const s = el('select', { onchange: () => {
      const cols = MAP_PRESETS[s.value];
      if (cols) MAP_KEYS.forEach((k, i) => { set(k, cols[i]); if (mapSwatches[k]) mapSwatches[k].value = cols[i]; });
      s.value = '';
    } });
    for (const [v, label] of [['', 'Pick one…'], ['game', 'Game (default)'], ['dark', 'Dark'], ['winter', 'Winter'], ['autumn', 'Autumn'], ['soft', 'Soft']]) s.append(el('option', { value: v }, label));
    return s;
  }

  let cursorStyleSel = null;
  // Custom Mouse Pointer: pick a picture, shrunk to 64 px PNG before it is saved
  function cursorPicker() {
    const msg = el('span', { class: 'sub', style: 'margin:0 8px 0 0' }, state.cursorImage ? 'Picture set' : 'None');
    const input = el('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', style: 'display:none' });
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      input.value = '';
      if (!f) return;
      if (f.size > 8 * 1024 * 1024) { msg.textContent = 'Too big (8 MB max)'; return; }
      const url = URL.createObjectURL(f), im = new Image();
      im.onload = () => {
        URL.revokeObjectURL(url);
        const k = 64 / Math.max(im.naturalWidth, im.naturalHeight, 1);
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        const g = c.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(im, 0, 0, c.width, c.height);
        const data = c.toDataURL('image/png');
        if (data.length > 60000) { msg.textContent = 'Too detailed, try another'; return; }
        set('cursorImage', data);
        if (state.cursorStyle !== 'image') { set('cursorStyle', 'image'); if (cursorStyleSel) cursorStyleSel.value = 'image'; }
        msg.textContent = 'Picture set';
      };
      im.onerror = () => { URL.revokeObjectURL(url); msg.textContent = 'Not a picture'; };
      im.src = url;
    });
    const pick = el('button', { class: 'btn', onclick: () => input.click() }, 'Choose…');
    const clear = el('button', { class: 'btn', style: 'margin-left:6px', onclick: () => { set('cursorImage', ''); msg.textContent = 'None'; } }, 'Clear');
    return el('div', { style: 'display:flex;align-items:center' }, msg, pick, clear, input);
  }

  // Number slider with ◀ / ▶ steps; sends the value live while dragging.
  function slider(key, min, max, step, fmt = (v) => String(v), after) {
    const num = el('div', { class: 'num' });
    const range = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
    const decimals = (String(step).split('.')[1] || '').length;
    const apply = (v, send) => {
      v = Math.max(min, Math.min(max, Math.round(v / step) * step));
      v = Number(v.toFixed(decimals));
      range.value = String(v);
      num.textContent = fmt(v);
      if (send && v !== state[key]) { set(key, v); if (after) after(); }
    };
    apply(Number(state[key]), false);
    range.addEventListener('input', () => apply(Number(range.value), true));
    const minus = el('button', { class: 'step', onclick: () => apply(Number(state[key]) - step, true) }, '◀');
    const plus = el('button', { class: 'step', onclick: () => apply(Number(state[key]) + step, true) }, '▶');
    return el('div', { style: 'display:flex;gap:6px;align-items:center' }, num, minus, range, plus);
  }

  // ---- Updates (state comes from the app) ----
  let upd = null, updRow = null, toastDismissed = null;
  function updText(u) {
    const v = 'Version ' + (u ? u.version : '?');
    if (!u) return v;
    switch (u.state) {
      case 'checking': return v + ' · checking…';
      case 'waiting': return v + ' · waiting for the encoder';
      case 'none': return v + ' · up to date';
      case 'downloading': return v + ' · downloading ' + u.latest + (u.progress ? ' (' + Math.round(u.progress * 100) + '%)' : '') + '…';
      case 'ready': return v + ' · ' + u.latest + ' is ready, restart to update';
      case 'available': return v + ' · ' + u.latest + ' is available';
      case 'beta': return v + ' · beta ' + u.latest + ' available';
      case 'pinned': return v + ' · pinned (automatic updates paused, see the launcher\'s Versions)';
      case 'error': return v + ' · couldn\'t check (' + (u.error || 'error') + ')';
      default: return v;
    }
  }
  function paintUpdate() {
    if (updRow) {
      updRow.status.textContent = updText(upd);
      updRow.act.textContent = upd && upd.state === 'ready' ? 'Restart' : upd && upd.state === 'available' ? 'Download' : upd && upd.state === 'beta' ? 'Install beta' : 'Check now';
    }
    if (ui) ui.ver.textContent = upd && upd.version ? 'v' + upd.version : '';
    if (ui && upd && (upd.state === 'ready' || upd.state === 'available') && toastDismissed !== upd.latest) {
      ui.toastText.textContent = upd.state === 'ready' ? 'MooMoo Client ' + upd.latest + ' is ready.' : 'MooMoo Client ' + upd.latest + ' is available.';
      ui.toastBtn.textContent = upd.state === 'ready' ? 'Restart to update' : 'Download';
      ui.toast.classList.add('show');
    }
  }
  ipcRenderer.on('mmc:update', (_e, u) => {
    upd = u;
    if ((u.state === 'ready' || u.state === 'available') && !ui && document.documentElement) { try { ensure(); } catch (e) { /* page not ready */ } }
    paintUpdate();
  });
  try { upd = ipcRenderer.sendSync('mmc:update-state'); } catch (e) { upd = null; }

  // Zoom: presets plus any number from 25 to 300 %.
  const ZOOMS = [67, 80, 90, 100, 110, 125, 150];
  let zoomCtl = null;
  function zoomControl() {
    const input = el('input', { class: 'num', type: 'number', min: '25', max: '300', step: '1', title: 'Any zoom from 25 to 300 %' });
    const chips = el('div', { class: 'chips' });
    const paint = () => {
      input.value = String(state.zoom || 100);
      for (const c of chips.children) c.classList.toggle('on', Number(c.dataset.v) === Number(state.zoom || 100));
    };
    const apply = (v) => {
      v = Math.max(25, Math.min(300, Math.round(Number(v))));
      if (!Number.isFinite(v)) { paint(); return; }
      set('zoom', v); paint(); repaintCards();
    };
    for (const z of ZOOMS) chips.append(el('button', { class: 'chip', 'data-v': String(z), onclick: () => apply(z) }, z + '%'));
    input.addEventListener('change', () => apply(input.value));
    zoomCtl = { paint };
    paint();
    return el('div', { style: 'display:flex;flex-direction:column;align-items:flex-end;gap:6px;width:100%' },
      chips, el('div', { style: 'display:flex;align-items:center;gap:6px' }, input, el('span', {}, '%')));
  }

  function gpuText() {
    let g = null;
    try { g = ipcRenderer.sendSync('mmc:gpu-info'); } catch (e) { /* unknown */ }
    if (!g || !g.name) return 'Graphics card: still starting, open this again in a moment.';
    return 'In use now: ' + g.name + ' · ' + g.backend + (g.highPerf ? ' · dedicated GPU requested' : '') +
      '. The game draws with WebGL on the graphics card; Dedicated GPU picks which card.';
  }

  const isMac = /Mac/.test(navigator.platform);
  const kbd = (t) => el('kbd', {}, t);
  const shortcut = (...parts) => el('span', { class: 'sub' }, ...parts);

  // ---- The modules (cards) ----
  // kind 'toggle': the bar switches it; 'value': the bar shows a value and
  // opens the options. Every card works on the same settings keys as before.
  let lastHp = 'percent';
  // ---- The game's own settings as cards ----
  const gameInput = (m) => document.getElementById(m.gameInput);
  function gameMod(id, name, icn, cats, desc, input, row) {
    return { id, name, icon: icn, cats: [...cats, 'game'], desc, gameInput: input, gameRow: row, open: () => showTab('game') };
  }
  function gameLinkMod(id, name, icn, cats, desc, popup) {
    return { id, name, icon: icn, cats: [...cats, 'game'], desc, gameLink: popup, open: () => showTab('game') };
  }
  // Is it on this page (Aim Follows Movement only shows on touch screens)?
  function avail(m) {
    if (m.gameInput) {
      if (!gameInput(m)) return false;
      if (m.gameRow) { const r = document.getElementById(m.gameRow); if (r && r.style.display === 'none') return false; }
    }
    if (m.gameLink && !gameLinks.orig) return !!document.querySelector('.settingsLink[data-popup="' + m.gameLink + '"]');
    return true;
  }
  // The <label for=...> bars live in the page (slotted into the cards).
  const gameBars = {};
  function gameBar(m) {
    let l = gameBars[m.id];
    if (!l && host) {
      l = document.createElement('label');
      l.htmlFor = m.gameInput;
      l.slot = 'gb-' + m.id;
      l.className = 'mmc-gbar';
      host.append(l);
      gameBars[m.id] = l;
    }
    return l;
  }
  // Social / Shop / Keys: the game's own links, moved into the cards while the
  // MODS tab is open, back into the game's card otherwise.
  const gameLinks = { orig: null, parent: null, out: false };
  function linksToCards() {
    if (gameLinks.out || !host) return;
    const parent = document.getElementById('settingsLinks');
    if (!parent) return;
    gameLinks.parent = parent;
    gameLinks.orig = [...parent.childNodes];
    for (const m of MODS) {
      if (!m.gameLink) continue;
      const a = parent.querySelector('.settingsLink[data-popup="' + m.gameLink + '"]');
      if (!a) continue;
      a.slot = 'gb-' + m.id;
      host.append(a);
    }
    gameLinks.out = true;
  }
  function linksHome() {
    if (!gameLinks.out) return;
    gameLinks.out = false;
    const { parent, orig } = gameLinks;
    gameLinks.orig = null;
    for (const n of orig) if (n.removeAttribute) n.removeAttribute('slot');
    if (parent && parent.isConnected) parent.replaceChildren(...orig);
  }
  const GAME_CSS = '#mmc-settings-host > .mmc-gbar, #mmc-settings-host > a.settingsLink[slot]{display:flex!important;align-items:center;justify-content:center;width:100%;height:34px;margin:0!important;padding:0!important;border:0!important;' +
    'color:#fff!important;font:13px "Hammersmith One",sans-serif!important;letter-spacing:.18em;cursor:pointer;text-shadow:0 2px 0 rgba(0,0,0,.15);user-select:none;' +
    'background:#7ee559;box-shadow:inset 0 -4px 0 #5fbd44;text-decoration:none!important}' +
    '#mmc-settings-host > .mmc-gbar, #mmc-settings-host > a.settingsLink[slot]{border-radius:9px;font-size:12px!important;letter-spacing:.14em}' +
    '#mmc-settings-host > .mmc-gbar.off{background:rgba(255,255,255,.08);color:#f0a3a3!important;box-shadow:inset 0 -4px 0 rgba(0,0,0,.25);text-shadow:none}' +
    '#mmc-settings-host > a.settingsLink[slot]{background:#58a6e2;box-shadow:inset 0 -4px 0 #3f87c2}' +
    '#mmc-settings-host > a.settingsLink[slot] > *{display:none!important}' +
    '#mmc-settings-host > a.settingsLink[slot]::after{content:"OPEN"}' +
    '#mmc-settings-host > .mmc-gbar[slot="gb-set-grid"]{height:38px;border-radius:8px}' +
    '#mmc-settings-host > .mmc-gbar:hover, #mmc-settings-host > a.settingsLink[slot]:hover{filter:brightness(1.07)}';

  const fxPreview = (what) => row('Preview', 'Shows it once in the middle of the window.', el('button', { class: 'btn', onclick: () => window.postMessage({ __mmc: 'fx-test', what }, '*') }, 'Play'));

  const MODS = [
    { id: 'stats', name: 'Stats Box', icon: 'stats', cats: ['hud'], desc: 'FPS, frame time, ping, CPU, memory, graphics card.',
      key: 'statsBox',
      options: () => [
        note('Shortcut', isMac ? '⌘I, or fn + F3.' : 'Ctrl+I or F3.'),
        row('Frames', 'FPS, cap, frame time, longest main-thread task.', toggle('statsFrame')),
        row('Input', 'Mouse moves a second, button held, moves batched.', toggle('statsInput')),
        row('Network', 'Ping and server updates a second.', toggle('statsNet')),
        row('CPU', 'Client, page and GPU process CPU (in cores) and the whole computer\'s CPU.', toggle('statsCpu')),
        row('Memory', 'Client memory and the computer\'s free memory.', toggle('statsMem')),
        row('Power', 'Battery or plugged in.', toggle('statsPower')),
        row('Graphics Card', 'Which graphics card and backend draw the game.', toggle('statsGpu')),
        note('Position', 'Drag it any time, or use Edit HUD Layout.')] },
    { id: 'net', name: 'Ping / Updates', icon: 'ping', cats: ['hud'], desc: 'Ping and server updates a second, warns when the server stalls.',
      key: 'netHud',
      options: () => [
        row('Network Monitor', 'Counts server messages for this readout and the log (from outside the page). Off = the readout has no update count.', toggle('netMonitor')),
        note('Position', 'Move it with Edit HUD Layout.')] },
    { id: 'keystrokes', name: 'Keystrokes', icon: 'keys', cats: ['hud'], desc: 'Keys, mouse, CPS and your aim on screen.',
      key: 'keystrokes',
      options: () => [
        note('Shortcut', (isMac ? '⌘⇧K, or fn + F2' : 'Ctrl+Shift+K or F2') + ' hides / shows it while you play. Only shown in a match.'),
        row('Key Grid', 'Number and letter keys, lit while held.', toggle('ksKeys')),
        row('Modifier Keys', 'Tab, Shift, Alt and Space.', toggle('ksMods')),
        row('Mouse Buttons', 'Left, middle, right and side buttons.', toggle('ksMouse')),
        row('FPS / CPS', 'Frames per second, clicks per second and your best CPS.', toggle('ksStats')),
        row('Scroll Counter', 'Mouse wheel up / down count.', toggle('ksScroll')),
        row('Aim Dial', 'Direction and distance of your mouse from your player.', toggle('ksDial')),
        row('Input History', 'Your last keys and clicks, newest on top.', toggle('ksHistory')),
        note('Position', 'Each part can be moved and resized with Edit HUD Layout.')] },
    { id: 'focus', name: 'Focus Mode', icon: 'eye', cats: ['hud', 'visual'], desc: 'Hides names and the HUD you pick, so only the game is left.',
      key: 'focusOn',
      options: () => [
        note('Shortcut', (isMac ? '⌘⇧F' : 'Ctrl+Shift+F') + ', or Performance > Focus Mode. Only in a match; it only changes what you see.'),
        row('Player Names', 'Hide = no name, clan tag or crown. Anonymous = "anon" instead of the name, no clan tag. Drawn inside the game\'s own frame.',
          choice('focusNameMode', [['hide', 'Hide'], ['anon', 'Anonymous'], ['show', 'Show']])),
        row('Keep My Name', 'Your own name and chat bubble stay as they are.', toggle('focusKeepOwn')),
        row('Animal Names', 'Hide the names above cows, wolves and other animals.', toggle('focusAnimalNames')),
        row('Chat Bubbles', 'Hide the chat messages above players.', toggle('focusChatBubbles')),
        row('Clans Button', '', toggle('focusClans')),
        row('Settings Button', 'The game\'s settings button. Escape still opens the client menu.', toggle('focusSettings')),
        row('Chat Button', 'Enter still opens chat.', toggle('focusChat')),
        row('Friends Button', '', toggle('focusFriends')),
        row('Auto-Gather Button', '', toggle('focusAutoGather')),
        row('Shop Button', 'The hat shop button.', toggle('focusShop')),
        row('Hide Shop Completely', 'The shop itself is invisible, and so is the item info box (top left) while it is open. It still opens, scrolls and takes clicks.', toggle('focusShopHide')),
        row('Leaderboard Names', 'Names and clan tags on the leaderboard follow Player Names (Hide or Anonymous); scores stay.', toggle('focusLeaderNames')),
        row('Whole Leaderboard', 'Hide the leaderboard completely.', toggle('focusLeaderboard')),
        row('Clan Requests', 'The pop-up when someone asks to join your clan (shows their name).', toggle('focusNotices')),
        row('Kill Counter', '', toggle('focusKills')),
        row('Minimap', '', toggle('focusMinimap')),
        row('Game Ping / FPS / CPS', 'The game\'s own readouts.', toggle('focusNetStats')),
        row('Client Overlays', 'Stats box, Ping / Updates and Keystrokes.', toggle('focusClientHud')),
        row('Resources', 'Food, wood, stone and gold.', toggle('focusResources')),
        row('Age Bar', 'Age text and XP bar.', toggle('focusAge')),
        row('Item Bar', 'Your weapons and buildings at the bottom, with Building Slots counters on it. Number keys still pick them.', toggle('focusItems'))] },
    { id: 'killclipper', name: 'Killclipper', icon: 'clip', cats: ['hud', 'combat'], desc: 'Records clips of your kills and deaths, with a key to save any moment.',
      key: 'killclipper',
      options: () => {
        const info = el('div', { class: 'info' });
        const paint = (s) => {
          s = s || {};
          info.textContent = (s.state === 'recording' ? `Recording ${s.w}x${s.h}, ${s.fps} FPS, ${s.codec} (${s.encoder}).${s.note ? ' ' + s.note : ''}`
            : s.text || (state.killclipper ? 'Ready. Recording starts when you join a match.' : 'Off.'))
            + (s.format ? ` Graphics card: ${s.card || 'unknown'} (${s.encoder}). Format: ${s.format.name}, ${s.format.auto ? 'picked for this card' : 'your choice'}${s.format.speed ? ` (it made ${s.format.speed} frames a second in a test)` : ''}.` : '')
            + ' Your graphics card\'s video encoder does the work and nothing is recorded with the CPU. Clips stay on this computer. No sound is recorded.';
        };
        try { paint(ipcRenderer.sendSync('kc:state')); } catch (e) { paint(null); }
        kcPaint = paint;
        const secs = (list) => list.map((n) => [n, n + ' s']);
        return [
          info,
          row('Clips', 'Watch, rename, keep or delete them in the launcher.', el('button', { class: 'tog on', onclick: () => ipcRenderer.send('kc:open-library') }, 'OPEN LIBRARY')),
          row('Mode', 'Rolling Buffer keeps only the last seconds and saves clips. Live also writes the whole session to disk (counts towards the disk limit).', choice('kcMode', [['buffer', 'Rolling Buffer'], ['live', 'Live Recording']])),
          row('Save Clips Of', '', choice('kcClips', [['both', 'Kills and Deaths'], ['kill', 'Kills Only'], ['manual', 'Only With the Key']])),
          row('Save Key', 'Saves the last seconds at any time in a match. Click, then press a key or mouse button (Escape cancels).', keyPick('kcKey', 'F9')),
          row('Seconds Before', 'How much of the time before the moment is in the clip. Longer uses more memory.', numChoice('kcLength', secs([10, 15, 20, 30, 45, 60, 90, 120]), ' s')),
          row('Seconds After', 'Another kill in that time goes into the same clip.', numChoice('kcAfter', secs([0, 1, 2, 3, 5, 8, 10, 15]), ' s')),
          row('Resolution', 'Never larger than the game itself.', choice('kcRes', [['native', 'Same as the Game'], ['2160', '2160p'], ['1440', '1440p'], ['1080', '1080p'], ['720', '720p'], ['480', '480p']])),
          row('Frame Rate', 'Match FPS Cap records every frame up to 240. Other rates are rounded to an even share of your cap (cap 144: 144, 72 or 48), so clips don\'t judder. If your encoder can\'t do that, the next lower rate is used.', numChoice('kcFps', [[0, 'Match FPS Cap'], ...[240, 165, 144, 120, 60, 30].map((n) => [n, n + ' FPS'])], ' FPS')),
          row('Bitrate', 'Higher = sharper and larger files.', numChoice('kcMbps', [[0, 'Automatic'], ...[4, 8, 12, 16, 20, 30, 40, 60, 80].map((n) => [n, n + ' Mbps'])], ' Mbps')),
          row('Format', 'Best for This Card tests your graphics card and takes H.265 (sharper for the same size) if the card is fast enough, or else H.264.', choice('kcCodec', [['auto', 'Best for This Card'], ['hevc', 'H.265'], ['h264', 'H.264']])),
          row('Disk Limit', 'The oldest clips in the Killclipper library are deleted first. Clips you move to Saved are never deleted.', numChoice('kcDiskGB', [1, 2, 5, 10, 20, 50, 100].map((n) => [n, n + ' GB']), ' GB')),
          row('Mod Choices in Clips', 'Each clip also keeps its part of the match as data (very small), so the clip editor can switch overlay mods on or off afterwards. That includes the keys the Keystrokes overlay shows, never what you type in chat.', toggle('kcMods')),
          row('Message When Saved', 'A short "Clip saved" at the top of the game.', toggle('kcToast'))];
      } },
    { id: 'replay', name: 'Match Replay', icon: 'replay', cats: ['hud', 'combat'], desc: 'Records every match so you can watch it again: zoom, follow anyone who was on your screen, and add markers.',
      key: 'replayOn',
      options: () => [
        el('div', { class: 'info' }, 'One replay for each life, from your spawn until you die. It writes down positions and events, not video, so it is light and files are small. A replay can only show what the server sent you: players off your screen are not in it. Replays stay on this computer.'),
        row('Replays', 'Watch, rename, keep or delete them in the launcher.', el('button', { class: 'tog on', onclick: () => ipcRenderer.send('rp:library') }, 'OPEN REPLAYS')),
        row('Marker Key', 'Marks this moment while you play. You can add more in the replay. Click, then press a key or mouse button (Escape cancels).', keyPick('replayMarkKey', 'F7')),
        row('Automatic Markers', 'In the replay: finds everyone\'s kills, multi-kills, deaths, close escapes, big hits, big fights, bosses, traps, weapon upgrades and broken bases. Works on old replays too. Choose whose and which ones to show in the replay\'s Markers tab.', toggle('replayAuto')),
        row('Disk Limit', 'The oldest replays are deleted first. Replays you keep are never deleted.', numChoice('replayDiskMB', [100, 250, 500, 1000, 2000, 5000].map((n) => [n, n < 1000 ? n + ' MB' : n / 1000 + ' GB']), ' MB'))] },
    { id: 'wxp', name: 'Weapon XP', icon: 'sword', cats: ['hud'], desc: 'Progress of the weapon you hold to its next material.',
      key: 'weaponXp',
      options: () => [
        el('div', { class: 'info' }, 'The server never sends weapon XP, so this is an estimate: it adds up the resources you gather with each weapon (that is how the game gives weapon XP) and uses the weapon\'s colour the server does send to stay in the right tier. Gold 3,000 · Diamond 7,000 · Ruby 12,000 · Emerald 30,000 (the game\'s own numbers). It starts over when you die, like the game. Set a Toggle Key above to show / hide it with one key while you play.'),
        row('Display', '', choice('wxpMode', [['both', 'Bar + Numbers'], ['bar', 'Progress Bar'], ['text', 'Numbers']])),
        row('Numbers', 'XP So Far = 4,200 / 7,000. XP Still Needed = 2,800 XP to Diamond (what you have left to gather for the next material).',
          choice('wxpNum', [['progress', 'XP So Far'], ['left', 'XP Still Needed']])),
        row('Bar Colour', '', colorPick('wxpColor', '#8bc34a')),
        note('Position', 'Move and resize it with Edit HUD Layout.')] },
    { id: 'builds', name: 'Building Slots', icon: 'stack', cats: ['hud'], desc: 'How many of each building you have placed, out of the limit.',
      key: 'buildCounts',
      options: () => [
        el('div', { class: 'info' }, 'The counts are the server\'s own (the ones it checks when you place), so a building destroyed anywhere on the map is taken off right away.'),
        row('Layout', 'Vertical or Horizontal = a card you can move with Edit HUD Layout. On Hotbar = a small count on each building in the game\'s item bar (the bar itself is not changed).',
          choice('bcLayout', [['vertical', 'Vertical'], ['horizontal', 'Horizontal'], ['hotbar', 'On Hotbar']])),
        row('Format', '', choice('bcFormat', [['max', 'Placed / Limit'], ['placed', 'Placed Only']])),
        row('Show', 'Lit = on the card.', groupChips('bcHide')),
        note('Position', 'Vertical / Horizontal: move and resize it with Edit HUD Layout.')] },
    { id: 'minimap', name: 'Detailed Minimap', icon: 'grid', cats: ['hud', 'visual'], desc: 'Snow, river and desert on the minimap, plus gold ore, bosses, trees, rocks, bushes and cacti.',
      key: 'mapDetail',
      options: () => [
        el('div', { class: 'info' }, 'The biomes are fixed parts of the map. Gold ore and bosses are only places the server has already shown you: ore you came near, and where each boss was last on your screen (bosses move, so their marker can be old).'),
        row('Gold Ore', 'Gold ore you have seen. The game only shows it while it is on your screen.', toggle('mapGold')),
        row('Bosses', 'Where MOOFIE, MOOSTAFA, the Crab King or a treasure was last on your screen. The game only shows them while on screen.', toggle('mapBosses')),
        row('Trees', 'Trees you have come near (green dots). Also on the Expanded Map.', toggle('mapTrees')),
        row('Rocks', 'Stone you have come near (grey dots). Also on the Expanded Map.', toggle('mapRocks')),
        row('Bushes', 'Berry bushes you have come near (light green dots). Also on the Expanded Map.', toggle('mapBushes')),
        row('Cacti', 'Desert cacti you have come near (olive dots). Also on the Expanded Map.', toggle('mapCacti')),
        row('Your Buildings', 'A small dot in each building type\'s colour for everything you have placed.', toggle('miniBuild'))] },
    { id: 'bigmap', name: 'Expanded Map', icon: 'move', cats: ['hud'], desc: 'A big map on a key: your buildings, gold ore and bosses.',
      key: 'mapExpand',
      options: () => [
        el('div', { class: 'info' }, 'The map can\'t be clicked: moving, aiming, clicks and keys keep going to the game while it is open. The key still does whatever the game uses it for, and does nothing while you type in chat. Gold ore, bosses, trees, rocks, bushes and cacti follow the Detailed Minimap\'s switches.'),
        row('Map Key', 'Click, then press a key or mouse button (Escape cancels).', keyPick('mapKey', 'KeyM')),
        row('Key Mode', 'Hold = open while the key is held. Toggle = each press opens / closes it.', choice('mapKeyMode', [['hold', 'Hold'], ['toggle', 'Toggle']])),
        row('Size', 'Share of the window.', slider('mapSize', 30, 95, 5, (v) => v + '%')),
        row('Zoom', 'Whole Map, or a closer window that follows you (buildings show at their real size).', choice('mapZoom', [['1', 'Whole Map'], ['2', '2x'], ['4', '4x'], ['8', '8x']])),
        row('Your Buildings', 'Every building you have placed, anywhere on the map.', toggle('mapBuild')),
        row('Building Look', 'Pictures = the game\'s own picture of each building (your texture pack too), turned the way it was placed. Squares = a coloured square per building.',
          choice('mapBuildLook', [['pics', 'Pictures'], ['squares', 'Squares']])),
        row('Smallest Icon', 'Buildings are never drawn smaller than this, so they stay visible on the whole map.', slider('mapIconSize', 3, 30, 1, (v) => v + ' px')),
        row('Tribe Buildings', 'Your tribe\'s buildings you have seen, with a ring in the Ownership Rings tribe colour.', toggle('mapBuildTribe')),
        row('Enemy Buildings', 'Enemy buildings you have seen (only where you have been), with a ring in the enemy colour.', toggle('mapBuildEnemy')),
        row('Building Types', 'Lit = shown on the map.', groupChips('mapBuildHide')),
        row('View Box', 'A frame around the part of the map on your screen.', toggle('mapViewBox')),
        row('Grid Labels', 'A-H and 1-8 on the map\'s squares, for calling out places to your tribe.', toggle('mapGridLabels')),
        row('Legend', 'How many of each building you have, in the corner.', toggle('mapLegend')),
        row('Background', 'How dark the map\'s background is.', slider('mapOpacity', 0, 90, 5, (v) => v + '%'))] },
    { id: 'leaderboard', name: 'Leaderboard', icon: 'board', cats: ['hud'], desc: 'The game\'s leaderboard, top right.',
      on: () => !state.hideLeaderboard, flip: () => set('hideLeaderboard', !state.hideLeaderboard) },
    { id: 'hoverinfo', name: 'Hover Info', icon: 'board', cats: ['hud', 'shop'], desc: 'The game\'s info box, top left, when the mouse is over a hat or an item.',
      key: 'hoverInfo' },

    { id: 'hp', name: 'HP Bars', icon: 'heart', cats: ['combat', 'visual'], desc: 'HP on every player\'s and mob\'s health bar.',
      on: () => state.hpMode !== 'none',
      flip: () => { if (state.hpMode !== 'none') { lastHp = state.hpMode; set('hpMode', 'none'); } else set('hpMode', lastHp || 'percent'); },
      options: () => [
        el('div', { class: 'info' }, 'Drawn inside the game\'s own frame, right after it draws each health bar, so the labels move with the bars at no extra cost.'),
        row('Show', '% = share of full health. Numbers = exact HP.', choice('hpMode', [['percent', '%'], ['numbers', 'Numbers'], ['none', 'Off']], () => repaintCards())),
        row('Label Offset', 'Only used if the game was updated and the labels fall back to the overlay: distance below the bar (px).', slider('hpLabelOffset', 0, 40, 1)),
        row('Scan Rate', 'Same fallback: scan for bars every N ticks (~60 a second). Higher = lighter.', slider('hpScanEvery', 1, 10, 1))] },
    { id: 'hbar', name: 'Health Bar Size', icon: 'heart', cats: ['visual', 'combat'], desc: 'Longer, thicker or upright health bars, so your HP is easier to read.',
      key: 'hbarOn',
      options: () => [
        el('div', { class: 'info' }, 'Changes how the game draws the health bars (drawn by the game itself, so it needs the in-canvas labels: on unless Plain Mode is on). Only you see it. Upright = a bar standing beside the player that empties from the top down.'),
        row('Length', '100% = the game\'s own bar.', slider('hbarLength', 50, 300, 10, (v) => v + '%')),
        row('Thickness', '', slider('hbarThick', 50, 400, 10, (v) => v + '%')),
        row('Upright', 'Stands the bar up beside the player; the HP label goes under it.', toggle('hbarVertical')),
        row('Side', 'For the upright bar.', choice('hbarSide', [['right', 'Right'], ['left', 'Left']])),
        row('Bars', 'Which health bars change.', choice('hbarWho', [['all', 'Everyone'], ['players', 'Players'], ['self', 'Only Mine']])),
        row('Custom Colours', 'Health bar fill in your own colours (every bar, whatever Bars says).', toggle('hbarColors')),
        row('My Colour', '', colorPick('hbarSelfColor', '#8ecc51')),
        row('Tribe Colour', '', colorPick('hbarTeamColor', '#5a9fd4')),
        row('Enemy Colour', '', colorPick('hbarEnemyColor', '#cc5151')),
        row('Animal Colour', '', colorPick('hbarAnimalColor', '#cc5151')),
        row('Low Health Colour', 'Any bar turns this colour below Low Health At (needs Custom Colours).', toggle('hbarLow')),
        row('Low Health At', '', slider('hbarLowPct', 5, 90, 5, (v) => v + '%')),
        row('Low Colour', '', colorPick('hbarLowColor', '#ffb84a'))] },
    { id: 'reload', name: 'Reload Bars', icon: 'dots', cats: ['combat'], desc: 'Your weapons\' reload as dots, bars or filling clocks, and enemies\' reload too.',
      key: 'reloadDots',
      options: () => [el('div', { class: 'info' }, 'Melee weapons start their reload from the swing the server sends; bows, crossbows and the musket from the shot itself (they send no swing). Samurai Armor\'s faster attacks are counted. Like the game, a weapon only reloads while you hold it. Enemies\' weapons are known once they hold, swing or shoot them.'),
        row('Style', 'Dots = dark while reloading (the classic look). Bars = fill up as the weapon reloads. Clocks = dots that fill from the middle.',
          choice('reloadStyle', [['dots', 'Dots'], ['bars', 'Bars'], ['clock', 'Clocks']])),
        row('Show For', 'Me + Enemies adds a reload over every enemy on screen, so you can see when they can hit again. Tribe members are left out unless Everyone.',
          choice('reloadWho', [['self', 'Me'], ['enemies', 'Me + Enemies'], ['all', 'Everyone']])),
        row('Position', 'Above = between the player and the health bar (where the game draws them). Below = under the health bar.', choice('reloadPos', [['above', 'Above Bar'], ['below', 'Below Bar']])),
        row('Size', '', slider('reloadSize', 50, 250, 10, (v) => v + '%')),
        row('Primary Colour', 'Your first weapon (swords, axes, polearm...).', colorPick('reloadPrimary', '#3399ff')),
        row('Secondary Colour', 'Your second weapon (bows, hammer, shield, musket...).', colorPick('reloadSecondary', '#ff69b4')),
        row('Only While Reloading', 'Hide a weapon\'s dot / bar once it is ready.', toggle('reloadHideReady')),
        row('Only Held Weapon', 'Show just the weapon in hand.', toggle('reloadOnlyHeld'))] },
    { id: 'turret', name: 'Turret Reload', icon: 'aim', cats: ['combat'], desc: 'Turret Gear reload (a bar under Autohit or a circle by your reload dots), and a reload arc on placed turrets.',
      on: () => !!(state.turretHatBar || state.turretDots),
      flip: () => { const v = !(state.turretHatBar || state.turretDots); set('turretHatBar', v); set('turretDots', v); },
      options: () => [
        el('div', { class: 'info' }, 'Timed from the shots the server sends you (Turret Gear every 2.5 s, placed turrets every 2.2 s). Only what you can already see firing.'),
        row('Turret Gear Reload', 'Shown once you own the Turret Gear (dimmed while you wear another hat). Nothing to fill yourself: the hat shoots on its own at enemies within 700, it empties, then fills back up over 2.5 s and turns green / coloured when it can shoot again.', toggle('turretHatBar')),
        row('Style', 'Bar = under the Autohit label. Circle = a third dot next to your weapon reload dots.', choice('turretHatStyle', [['bar', 'Bar'], ['dot', 'Circle']])),
        row('Placed Turrets', 'An arc on every turret on screen that fills until its next shot.', toggle('turretDots')),
        row('Colour', '', colorPick('turretColor', '#f0932b'))] },
    { id: 'hurt', name: 'Hurt Flash', icon: 'burst', cats: ['visual', 'combat'], desc: 'The edges of your screen flash red when you take damage.',
      key: 'hurtFlash',
      options: () => [
        el('div', { class: 'info' }, 'From your own health as the server sends it: any drop flashes (hits, spikes, poison, bosses). Only changes what you see; nothing is sent.'),
        row('Style', 'Edges = a glow around the screen; Full Screen = a tint over everything.', choice('hurtStyle', [['edges', 'Edges'], ['full', 'Full Screen']])),
        row('Colour', '', colorPick('hurtColor', '#ff0000')),
        row('Strength', 'How strong the flash is at its peak.', slider('hurtStrength', 5, 100, 5, (v) => v + '%')),
        row('Edge Size', 'How far the glow reaches in from the edges (Edges style).', slider('hurtSize', 5, 50, 1, (v) => v + '%')),
        row('Length', 'How long the flash takes to fade.', slider('hurtDuration', 0.1, 2, 0.1, (v) => Number(v).toFixed(1) + ' s')),
        row('Scale With Damage', 'Bigger hits flash stronger (a 40+ hit is full strength).', toggle('hurtScale')),
        row('Minimum Damage', 'Ignore drops smaller than this (e.g. poison ticks). 0 = every drop.', slider('hurtMin', 0, 100, 1)),
        row('Low Health Pulse', 'A slow pulse while your health is low.', toggle('hurtLow')),
        row('Low Health Below', 'When the pulse starts.', slider('hurtLowPct', 10, 60, 5, (v) => v + '%')),
        row('Preview', 'Shows one flash with these settings.', el('button', { class: 'btn', onclick: () => window.postMessage({ __mmc: 'hurt-test' }, '*') }, 'Flash'))] },
    { id: 'fxkill', name: 'Kill Effects', icon: 'burst', cats: ['visual', 'combat'], desc: 'An effect where someone you killed stood.',
      key: 'fxKill',
      options: () => [
        el('div', { class: 'info' }, 'For your own kills: the server doesn\'t say when others kill someone. Only you see it, and it is in your clips too.'),
        row('Style', '', choice('fxKillStyle', [['burst', 'Burst'], ['shockwave', 'Shockwave'], ['lightning', 'Lightning'], ['confetti', 'Confetti'], ['stars', 'Stars']])),
        row('Colour', 'Confetti has its own colours.', colorPick('fxKillColor', '#ffd84a')),
        row('Size', '', slider('fxKillSize', 50, 200, 10, (v) => v + '%')),
        row('Animals Too', 'Also for cows, wolves and bosses you kill.', toggle('fxKillAnimals')),
        fxPreview('kill')] },
    { id: 'fxswing', name: 'Swing Trails', icon: 'sword', cats: ['visual', 'combat'], desc: 'A trail behind melee weapons as they swing.',
      key: 'fxSwing',
      options: () => [
        row('Show For', '', choice('fxSwingWho', [['all', 'Everyone'], ['self', 'Only Me']])),
        row('Colour By', 'Weapon Material = white, gold, diamond, ruby or emerald, like the weapon.', choice('fxSwingMode', [['one', 'One Colour'], ['tier', 'Weapon Material']])),
        row('Colour', 'For One Colour.', colorPick('fxSwingColor', '#ffffff')),
        row('Strength', '', slider('fxSwingOpacity', 10, 100, 5, (v) => v + '%')),
        fxPreview('swing')] },
    { id: 'fxbreak', name: 'Break Effects', icon: 'stack', cats: ['visual'], desc: 'Pieces fly when a building is destroyed.',
      key: 'fxBreak',
      options: () => [
        row('Pieces', 'How many.', slider('fxBreakAmount', 50, 200, 10, (v) => v + '%')),
        row('Building Colours', 'Wood, stone, green... like the building. Off = your colour below.', toggle('fxBreakAuto')),
        row('Colour', 'When Building Colours is off.', colorPick('fxBreakColor', '#a5743f')),
        fxPreview('break')] },
    { id: 'fxplace', name: 'Place Effects', icon: 'home', cats: ['visual'], desc: 'A small effect where a building is placed.',
      key: 'fxPlace',
      options: () => [
        row('Style', '', choice('fxPlaceStyle', [['ring', 'Ring'], ['dust', 'Dust'], ['sparks', 'Sparks']])),
        row('Show For', 'Enemy traps never get one.', choice('fxPlaceWho', [['all', 'Everyone'], ['self', 'Only Me']])),
        row('Colour', '', colorPick('fxPlaceColor', '#ffffff')),
        fxPreview('place')] },
    { id: 'damage', name: 'Damage Numbers', icon: 'burst', cats: ['combat'], desc: 'Big floating damage and heal numbers.',
      key: 'damageNumbers',
      options: () => [
        el('div', { class: 'info' }, 'Everything here applies live and only changes what you see.'),
        row('Size', '100% = the normal size.', slider('dmgSize', 50, 200, 10, (v) => v + '%')),
        row('Duration', 'How long each number stays on screen.', slider('dmgDuration', 0.3, 2, 0.1, (v) => v.toFixed(1) + ' s')),
        row('Float Height', 'How high numbers rise while they show. 0 = they stay put.', slider('dmgRise', 0, 3, 0.25, (v) => v.toFixed(2) + '×')),
        row('Colour', 'One colour, or by hit size: 20+ yellow, 40+ orange, 70+ red (smaller hits use Damage Colour).', choice('dmgColorMode', [['fixed', 'One colour'], ['size', 'By hit size']])),
        row('Damage Colour', '', colorPick('dmgColor')),
        row('Show Heals', 'Green numbers when you heal.', toggle('dmgHeals')),
        row('Heal Colour', '', colorPick('dmgHealColor')),
        row('Stack Hits', 'Quick hits on the same target add up in one number that pops again, instead of a new number each hit.', toggle('dmgStack')),
        row('Damage I Take', 'A number over you when your health drops. The game only sends numbers for hits you deal, so other players\' hits on others never show.', toggle('dmgTaken')),
        row('Damage Taken Colour', '', colorPick('dmgTakenColor')),
        row('Outline', 'Dark outline around each number.', toggle('dmgOutline')),
        row('Bold', 'Thicker numbers.', toggle('dmgBold')),
        row('Effect', 'How each number moves. Float = the game\'s own rise. Pop = jumps in big. Bounce = hops to the side and bounces. Fall = drops like it has weight. Shake = shakes in place. Slam = lands from huge. Spin = turns once. Zoom = grows and fades. Wave = weaves as it rises. Still = no movement.',
          choice('dmgEffect', [['float', 'Float'], ['pop', 'Pop'], ['bounce', 'Bounce'], ['fall', 'Fall'], ['shake', 'Shake'], ['slam', 'Slam'], ['spin', 'Spin'], ['zoom', 'Zoom'], ['wave', 'Wave'], ['still', 'Still']])),
        row('Fade Out', 'Numbers fade away at the end instead of vanishing.', toggle('dmgFade')),
        row('Spread', 'Each number starts a little to the side, so quick hits don\'t cover each other.', slider('dmgSpread', 0, 80, 5, (v) => (v ? v + ' px' : 'Off'))),
        row('Signs', '-25 for damage and +10 for heals.', choice('dmgPrefix', [['none', '25'], ['sign', '-25 / +10']])),
        row('Big Hits From', 'Hits at least this big are drawn bigger (and in Big Hit Colour). 0 = off.', slider('dmgCrit', 0, 100, 5, (v) => (v ? v + '+' : 'Off'))),
        row('Big Hit Size', '', slider('dmgCritSize', 100, 300, 10, (v) => v + '%')),
        row('Big Hit Colour', '', colorPick('dmgCritColor', '#ff4a4a')),
        row('Big Hit "!"', 'Adds ! after big hits.', toggle('dmgCritMark'))] },
    { id: 'shots', name: 'Shots While Unfocused', icon: 'aim', cats: ['combat'], desc: 'Arrows, bullets and turret shots still show after you click another window.',
      key: 'keepShots',
      options: () => [el('div', { class: 'info' }, 'The game throws away new projectiles while its window is not focused, so shots fired then never appear. This lets them through. It only changes what you see.')] },
    { id: 'aim', name: 'Aim Line', icon: 'aim', cats: ['combat', 'visual'], desc: 'Short line from your player towards the mouse.',
      key: 'aimLine',
      options: () => [
        row('Colour', '', colorPick('aimColor', '#000000')),
        row('Length', '', slider('aimLength', 4, 400, 4, (v) => v + ' px')),
        row('All The Way To The Mouse', 'The line reaches your pointer (Length is ignored).', toggle('aimToMouse')),
        row('Thickness', '', slider('aimWidth', 1, 10, 1, (v) => v + ' px')),
        row('Opacity', '', slider('aimOpacity', 5, 100, 5, (v) => v + '%')),
        row('End Circle', 'The small circle at the end of the line.', toggle('aimDot'))] },
    { id: 'autohit', name: 'Autohit Label', icon: 'sword', cats: ['combat'], desc: '"Autohit" under you, red while auto-gather (E) is on.',
      key: 'autohitLabel',
      options: () => [
        row('On Colour', 'While auto-gather is on.', colorPick('autohitOnColor', '#ff0000')),
        row('Off Colour', '', colorPick('autohitOffColor', '#000000')),
        row('Size', '', slider('autohitSize', 10, 40, 1, (v) => v + ' px')),
        row('Only While On', 'Hide the label while auto-gather is off.', toggle('autohitHideOff'))] },
    { id: 'resources', name: 'Start Resources', icon: 'apple', cats: ['combat'], desc: 'Spawn with 100 wood, food, stone and gold.',
      key: 'startRes',
      options: () => [el('div', { class: 'info' }, 'Sets the game\'s own follow-unlock flag (the one its "follow us" link sets); the game reports it when you spawn. Off removes it (fully after a reload).')] },

    { id: 'shop', name: 'Shop', icon: 'hat', cats: ['shop'], desc: 'Hat shop tweaks: size, hide, whole hats, click-through, right-click through, names.',
      key: 'shopMods',
      options: () => [
        el('div', { class: 'info' }, 'The bar at the top switches all of these together; each keeps its own setting.'),
        row('Transparent Shop', 'No background, borders or scroll bar on the hat / accessory shop (the mouse wheel still scrolls it). Without it the scroll bar works with every shop setting.', toggle('shopClear')),
        row('Hide Shop Completely', 'The shop is invisible, and so is the item info box (top left) while it is open. It still opens, scrolls and takes clicks as usual.', toggle('shopHide')),
        row('Hat Names', 'Short names and colours for hats in the shop.', toggle('hatNames')),
        row('Hide Hat Names', 'Only the pictures, prices and buttons (overrides Hat Names).', toggle('shopNoNames')),
        row('Scroll Shop Anywhere', 'While the shop is open, the mouse wheel scrolls it wherever your mouse is. Off: only with the mouse over the shop.', toggle('shopScrollAnywhere')),
        row('Shop Size', 'Makes the hat shop bigger or smaller, without changing the game or the rest of the page (that is the Zoom card). 100 % is the game\'s own size.', slider('shopZoom', 50, 200, 5, (v) => v + ' %')),
        row('Scroll Speed', 'Rows of hats the shop moves per mouse-wheel step. The same for everyone, whatever your other shop settings, and never smooth-scrolled.', slider('shopScrollLines', 1, 10, 1, (v) => v + (v === 1 ? ' row' : ' rows'))),
        row('4-Hat Pages', 'The shop shows exactly 4 hats, and each mouse-wheel step turns to the next 4. Hats on other pages are hidden, so nothing is ever cut off. While on, Scroll Speed, No Cut-Off Hats and Hats Shown are not used.', toggle('shopPages')),
        row('No Cut-Off Hats', 'The list is sized to whole hats and every scroll (wheel, scroll bar, its arrows) stops on a row, so no hat is ever cut off at its top or bottom edge, at every Scroll Speed.', toggle('shopNoCut')),
        row('Hats Shown', 'How many rows of hats the list shows. Auto = as many whole hats as the game\'s own box holds.', choice('shopRows', [['0', 'Auto'], ['1', '1'], ['2', '2'], ['3', '3'], ['4', '4'], ['5', '5'], ['6', '6'], ['7', '7'], ['8', '8']])),
        row('Click-Through Shop', 'On: clicking a hat you own equips it and Buy still buys, without hitting. Clicking anywhere on the hat you wear, or between hats, hits in the game. Your aim never turns while the mouse is over the shop.', toggle('shopClickThrough')),
        row('Right-Click Through', 'While Click-Through is off: right-clicks go to the game as if the shop were closed. Left clicks still use the shop.', toggle('shopRightThrough')),
        row('Click Empty Space To Take Off', 'A click on empty space in the shop, or on the card of what you wear, takes it off. Not used while Middle-Click Unequip is on.', choice('shopEmptyOff', EMPTY_OFF)),
        row('Middle-Click Unequip', 'Middle-click anywhere on your equipped hat or accessory to take it off. While this is on, it is the only way: the Unequip button does nothing.', toggle('shopMiddleUnequip'))] },

    { id: 'quickhats', name: 'Quick Hats', icon: 'hat', cats: ['shop', 'combat'], desc: 'Hold a key and your favourite hats show around the mouse. Click one to put it on, without hitting.',
      key: 'quickHats',
      options: () => [
        el('div', { class: 'info' }, 'Hold the key in a match. Click a hat to wear it, or hold the click and slide to switch to every hat you touch. Your aim keeps following the mouse, and right-click still hits. Only the ones you own show.'),
        row('Hold Key', 'Click, then press a key or mouse button (Escape cancels).', keyPick('quickHatKey', 'KeyF')),
        row('Your Hats', 'Up to 8, in the order you pick them, clockwise from the top. Click one to add or remove it.', hatPick('quickHatList')),
        row('Click In The Middle', 'What a click in the middle of the circle takes off.', choice('quickEmpty', EMPTY_OFF)),
        row('Size', '', slider('quickHatSize', 28, 80, 2, (v) => v + ' px')),
        row('Opacity', '', slider('quickHatOpacity', 20, 100, 5, (v) => v + ' %'))] },

    { id: 'structanim', name: 'Structure Animation', icon: 'gauge', cats: ['visual'], desc: 'How fast windmills and spinning spikes turn (only the picture).',
      key: 'structAnim',
      options: () => [
        el('div', { class: 'info' }, 'Only changes how fast they turn on your screen: the server has no turning for them and hits, collisions and gold are not affected. Each kind uses its speed while its switch is on, the game\'s speed while it is off.'),
        ...spinRow('Windmills', 'Windmill, faster windmill and power mill.', 'spinMills'),
        ...spinRow('Spinning Spikes', '', 'spinSpikes'),
        ...spinRow('Turrets', 'In today\'s game turrets don\'t spin: they snap to their target when they fire, so this only matters if the game gives them a spin.', 'spinTurrets'),
        ...spinRow('Other Structures', 'Anything else the game spins, now or after an update.', 'spinOther')] },
    { id: 'owners', name: 'Ownership Rings', icon: 'people', cats: ['visual'], desc: 'A small dot or a ring on placed buildings: yours, your tribe\'s or an enemy\'s.',
      key: 'ownRings',
      options: () => [
        el('div', { class: 'info' }, 'Owners come from the server\'s own data (who placed each building, your tribe and its members), never from names. The game itself does not show who owns a building, so Tribe, Enemies and All show you something the game doesn\'t.'),
        row('Show', '', choice('ownFilter', [['self', 'Self Only'], ['tribe', 'Teammates / Tribe Only'], ['enemy', 'Enemies Only'], ['all', 'All']])),
        row('Your Colour', '', colorPick('ownSelfColor', '#8bc34a')),
        row('Tribe Colour', '', colorPick('ownTribeColor', '#5a9fd4')),
        row('Enemy Colour', '', colorPick('ownEnemyColor', '#eb4d3d')),
        row('Opacity', '', slider('ownOpacity', 5, 100, 5, (v) => v + '%')),
        row('Style', 'A dot in the building\'s middle, a ring around it, or both.', choice('ownStyle', [['dot', 'Dot'], ['ring', 'Ring'], ['both', 'Both']])),
        row('Dot Size', 'Only with Dot or Both.', slider('ownDotSize', 3, 30, 1, (v) => v)),
        row('Dark Outline', 'A thin dark edge around the dots so they stand out on grass, snow and sand.', toggle('ownOutline')),
        row('Thickness', '100% = the normal ring.', slider('ownWidth', 30, 400, 10, (v) => v + '%'))] },
    { id: 'hitboxes', name: 'Hitboxes', icon: 'aim', cats: ['visual', 'combat'], desc: 'Collision circles for players, buildings, resources and animals.',
      key: 'hitboxes',
      options: () => [
        el('div', { class: 'info' }, 'Circles at the game\'s own collision sizes (players 35, buildings by size and collision divider, trees and bushes at 0.6 of their size), drawn inside the game\'s own picture with its camera, so they sit exactly on what you see. Traps, boost pads, healing pads and teleporters never block: their dashed circle is where a player\'s centre sets them off. Platforms, spawn pads and blockers can\'t be touched and have none. Only things already on your screen; players under the invisibility hat stay hidden.'),
        row('Me', '', toggle('hbSelf')), row('My Colour', '', colorPick('hbSelfColor', '#8bc34a')),
        row('Tribe', '', toggle('hbTribe')), row('Tribe Colour', '', colorPick('hbTribeColor', '#5a9fd4')),
        row('Enemies', 'Other players\' collision circles.', toggle('hbEnemy')), row('Enemy Colour', '', colorPick('hbEnemyColor', '#eb4d3d')),
        row('Players Opacity', '', slider('hbPlayerOpacity', 5, 100, 5, (v) => v + '%')),
        row('Buildings', '', toggle('hbBuild')), row('Building Colour', '', colorPick('hbBuildColor', '#f0932b')),
        row('Held Structure', 'While you hold a structure, a circle shows where it would go if you placed it now (follows your aim).', toggle('hbHeld')),
        row('Placement Check', 'While you hold a structure, everything is drawn at the size the game uses to decide if you can place (not the walk-into size): green circle = you can place it there, red = something is in the way, and what blocks it turns red too. Overlapping circles = can\'t place.', toggle('hbPlace')),
        row('Can Place Colour', '', colorPick('hbOkColor', '#4cd964')),
        row('Blocked Colour', '', colorPick('hbNoColor', '#ff3b30')),
        row('Buildings Opacity', '', slider('hbBuildOpacity', 5, 100, 5, (v) => v + '%')),
        row('Resources', 'Trees, bushes, cacti, stone and gold.', toggle('hbRes')), row('Resource Colour', '', colorPick('hbResColor', '#ffffff')),
        row('Animals & Bosses', '', toggle('hbAi')), row('Animal Colour', '', colorPick('hbAiColor', '#ffd84a')),
        row('Resources & Animals Opacity', '', slider('hbResOpacity', 5, 100, 5, (v) => v + '%')),
        row('Line Thickness', '100% = the normal lines.', slider('hbWidth', 30, 400, 10, (v) => v + '%'))] },
    { id: 'hitrange', name: 'Weapon Hit Range', icon: 'sword', cats: ['combat', 'visual'], desc: 'The swing arc of the melee weapon you hold: what it can reach.',
      key: 'hitRange',
      options: () => [
        el('div', { class: 'info' }, 'From the game\'s own hit check: a target is hit when its edge touches the line and its centre is within 69° each side of where you aim. The game reaches players further than buildings, so there are two lines: solid for players, dashed for buildings and resources. The Wooden Shield can\'t hit. Nothing while you hold a building. Only changes what you see.'),
        row('Show', 'Both = solid line for players, dashed for buildings and resources.', choice('hrMode', [['both', 'Both'], ['players', 'Players'], ['objects', 'Buildings & Resources']])),
        row('Me', 'Follows your mouse, like your aim.', toggle('hrSelf')), row('My Colour', '', colorPick('hrSelfColor', '#ffffff')),
        row('Enemies', 'The weapon each enemy on screen holds, where they face. Tribe members are left out.', toggle('hrEnemy')), row('Enemy Colour', '', colorPick('hrEnemyColor', '#eb4d3d')),
        row('Outline What You Can Hit', 'Circles every tree, rock, building, animal and enemy your swing would hit right now, by the game\'s own rule. A tree counts as a circle through its points, so you can hit it in the gaps between them too.', toggle('hrMark')),
        row('My Swing Arc', 'Turn off to see only the circles: nothing is drawn until something is close enough and you are aimed at it.', toggle('hrSelfArc')),
        row('Ranged Weapons', 'Bows, crossbows and the musket: a dashed line as far as their shot flies.', toggle('hrRanged')),
        row('Opacity', '', slider('hrOpacity', 5, 100, 5, (v) => v + '%'))] },
    { id: 'river', name: 'River Reflections', icon: 'river', cats: ['visual'], desc: 'Animated cloud reflections on the water.',
      key: 'riverReflections',
      options: () => [
        row('Strength', '', slider('reflectionStrength', 0, 1, 0.05, (v) => Math.round(v * 100) + '%')),
        row('Speed', '', slider('reflectionSpeed', 0, 3, 0.1, (v) => v.toFixed(1) + '×'))] },
    { id: 'blur', name: 'Motion Blur', icon: 'blur', cats: ['visual'], desc: 'Moving and spinning things are smeared along their movement (the MoomooVisuals blur).',
      key: 'motionBlur',
      options: () => [
        el('div', { class: 'info' }, 'Each moving sprite is blurred by how far it moved since the last frame, inside the game\'s own renderer, so there is no added delay. Everything here, the switch too, applies right away. F1 hides it.'),
        hooked('motion') ? '' : el('div', { class: 'info', style: 'color:#ffb74d' }, 'This version of the game could not be hooked for Motion Blur, so it does nothing right now. The rest of the client works as usual.'),
        row('Strength', 'How long the smear is for the same speed. 10 = the MoomooVisuals default.', slider('motionBlurAmount', 1, 30, 1)),
        row('Quality', 'Samples per pixel: Low 3, Balanced 5, High 9. Higher is smoother and costs more GPU time.',
          choice('motionBlurQuality', [['low', 'Low'], ['balanced', 'Balanced'], ['high', 'High']])),
        row('Longest Trail', 'Caps how far one smear can reach.', slider('motionBlurMax', 10, 80, 5, (v) => v + ' px')),
        row('You', 'Your own player.', toggle('motionBlurSelf')),
        row('Other Players & Animals', '', toggle('motionBlurOthers')),
        row('Weapon Swings', 'Players turning and swinging their weapon.', toggle('motionBlurSwing')),
        row('Structures', 'Windmills, spinning spikes and structures shaking when hit.', toggle('motionBlurObjects')),
        row('Projectiles', 'Arrows, bullets and turret shots.', toggle('motionBlurShots')),
        row('Camera Movement', 'Structures and projectiles also smear while your camera moves.', toggle('motionBlurScenery'))] },
    { id: 'daynight', name: 'Day & Night', icon: 'sun', cats: ['visual'], desc: 'Sunny days, sunsets and dark nights over the map.',
      key: 'lightOn',
      options: () => [
        el('div', { class: 'info' }, 'Names, health bars, the HUD and everything the client draws stay as bright as always, so you can read them at night. Everything applies right away. F1 hides it. Only you see it.'),
        lightHook(),
        row('Time', 'Day And Night changes by itself. My Clock follows the time on this computer.',
          choice('lightTime', [['cycle', 'Day And Night'], ['real', 'My Clock'], ['day', 'Always Day'], ['sunset', 'Always Sunset'], ['night', 'Always Night'], ['sunrise', 'Always Sunrise']])),
        row('Length Of A Day', 'From one morning to the next. Only with Day And Night.', slider('lightCycle', 2, 60, 1, (v) => v + ' min')),
        row('Brighter Days', 'The game always has a dark blue tint over the map. This takes it away by day. 0% = as the game.', slider('lightDay', 0, 100, 5, (v) => v + '%')),
        row('Darker Nights', '', slider('lightDark', 10, 100, 5, (v) => v + '%')),
        row('Sunset & Sunrise', 'Warm light from one side in the evening and in the morning.', toggle('lightSunset')),
        row('Sunset Strength', '', slider('lightSunsetPower', 10, 100, 5, (v) => v + '%'))] },
    { id: 'glow', name: 'Player Glow', icon: 'glow', cats: ['visual'], desc: 'A soft light around players that opens up the dark.',
      key: 'glowOn',
      options: () => [
        el('div', { class: 'info' }, 'Works on its own or with Day & Night, where it lights the ground around each player. Players who are invisible or in disguise never glow. Everything applies right away. F1 hides it. Only you see it.'),
        lightHook(),
        row('Strength', '', slider('glowPower', 10, 100, 5, (v) => v + '%')),
        row('Size', '', slider('glowSize', 30, 300, 10, (v) => v + '%')),
        row('Only At Night', 'Needs Day & Night. The glow comes and goes with the dark.', toggle('glowNight')),
        row('Me', '', toggle('glowSelf')), row('My Colour', '', colorPick('glowSelfColor', '#ffd9a0')),
        row('Tribe', '', toggle('glowTeam')), row('Tribe Colour', '', colorPick('glowTeamColor', '#8ecbff')),
        row('Enemies', '', toggle('glowEnemy')), row('Enemy Colour', '', colorPick('glowEnemyColor', '#ff9a7a'))] },
    { id: 'weather', name: 'Weather', icon: 'rain', cats: ['visual'], desc: 'Rain, storms, snow, fog and sandstorms.',
      key: 'weatherOn',
      options: () => [
        el('div', { class: 'info' }, 'Falls behind names, health bars and the HUD. Everything applies right away. F1 hides it. Only you see it.'),
        lightHook(),
        row('Weather', 'Changes By Itself: something new every 4 minutes that fits the place, like snow in the winter biome and sand in the desert, with clear skies in between.',
          choice('weatherType', [['auto', 'Changes By Itself'], ['rain', 'Rain'], ['storm', 'Thunderstorm'], ['snow', 'Snow'], ['fog', 'Fog'], ['sand', 'Sandstorm']])),
        row('Amount', 'How much of it. Less is easier to see through and costs less.', slider('weatherAmount', 10, 100, 5, (v) => v + '%')),
        row('Lightning', 'A soft flash now and then in a thunderstorm.', toggle('weatherFlash'))] },
    { id: 'vignette', name: 'Vignette', icon: 'vignette', cats: ['visual'], desc: 'Darker screen edges.',
      value: () => (Number(state.vignette) > 0 ? Math.round(Number(state.vignette) * 100) + '%' : 'Off'),
      options: () => [
        row('Strength', 'How dark the screen edges get. 0 = off. Applies right away.', slider('vignette', 0, 1, 0.05, (v) => (v > 0 ? Math.round(v * 100) + '%' : 'Off')))] },
    { id: 'texpacks', name: 'Texture Packs', icon: 'brush', cats: ['visual'], desc: 'Swap any texture: hats, weapons, animals, trees, buildings, food.',
      key: 'texturePacks', open: () => showTab('textures') },
    { id: 'cursor', name: 'Custom Mouse Pointer', icon: 'cursor', cats: ['visual'], desc: 'Crosshair, dot, ring or your own picture.',
      key: 'cursorOn',
      options: () => [
        el('div', { class: 'info' }, 'Only the picture of the pointer changes: where you aim and click is the same. Buttons keep their hand pointer.'),
        row('Style', '', cursorStyleSel = choice('cursorStyle', [['crosshair', 'Crosshair'], ['cross', 'Cross'], ['dot', 'Dot'], ['ring', 'Ring'], ['ringdot', 'Ring + Dot'], ['arrow', 'Arrow'], ['image', 'My Picture']])),
        row('Colour', 'Not used for My Picture.', colorPick('cursorColor', '#ffffff')),
        row('Size', '', slider('cursorSize', 8, 64, 2, (v) => v + ' px')),
        row('Outline', 'A dark edge so it shows on snow and sand.', toggle('cursorOutline')),
        row('My Picture', 'A PNG, JPG, GIF or WebP; it is shrunk to 64 px and kept in your settings.', cursorPicker()),
        row('Click Point', 'For My Picture: where the click lands.', choice('cursorHotspot', [['center', 'Centre'], ['tip', 'Top Left']])),
        row('Also On Menus', 'Off = only in a match.', toggle('cursorMenus'))] },
    { id: 'chatcolors', name: 'Custom Chat Colours', icon: 'people', cats: ['visual'], desc: 'Chat bubble text in your colours.',
      key: 'chatColors',
      options: () => [
        el('div', { class: 'info' }, 'Changes the text colour of chat bubbles over players, by who said it (tribe from the server\'s clan list). Drawn by the game itself, so it needs the in-canvas labels (on unless Plain Mode is on). Only you see it.'),
        row('My Messages', '', colorPick('chatSelfColor', '#7ee559')),
        row('Tribe', '', colorPick('chatTribeColor', '#5a9fd4')),
        row('Everyone Else', '', colorPick('chatOtherColor', '#ffffff'))] },
    { id: 'namecolors', name: 'Custom Name Colours', icon: 'people', cats: ['visual'], desc: 'Player names in your colours.',
      key: 'nameColors',
      options: () => [
        el('div', { class: 'info' }, 'Changes the colour of the names over players: yours, your tribe\'s (from the server\'s clan list) and everyone else\'s. Animal names stay as they are. Drawn by the game itself, so it needs the in-canvas labels (on unless Plain Mode is on). Only you see it.'),
        row('My Name', '', colorPick('nameSelfColor', '#ffffff')),
        row('Team', 'Players in your tribe.', colorPick('nameTeamColor', '#7ee559')),
        row('Enemies', 'Everyone else.', colorPick('nameEnemyColor', '#ff6b6b'))] },
    { id: 'namealpha', name: 'Name Opacity', icon: 'people', cats: ['visual'], desc: 'See-through names over players and animals.',
      key: 'nameAlphaOn',
      options: () => [
        el('div', { class: 'info' }, 'Fades the names over players (clan tag and crown too): yours, your tribe\'s and everyone else\'s, each with its own slider. Health bars stay as they are. Focus Mode still hides the names it hides; turn on its Keep My Name (or set Player Names to Show) to see them faded. Drawn by the game itself, so it needs the in-canvas labels (on unless Plain Mode is on). Only you see it.'),
        row('My Name', '', slider('nameAlphaSelf', 0, 100, 5, (v) => v + '%')),
        row('Team', 'Players in your tribe.', slider('nameAlphaTeam', 0, 100, 5, (v) => v + '%')),
        row('Enemies', 'Everyone else.', slider('nameAlphaEnemy', 0, 100, 5, (v) => v + '%')),
        row('Animals', 'Names over animals.', slider('nameAlphaAnimal', 0, 100, 5, (v) => v + '%'))] },
    { id: 'mapcolors', name: 'Map Colours', icon: 'brush', cats: ['visual'], desc: 'Your own colours for grass, snow, desert and river.',
      key: 'mapColors',
      options: () => [
        el('div', { class: 'info' }, 'Changes the colour of the ground: the grass (forest), the snow (winter) and desert, and the river. Trees, rocks, buildings, players and the river\'s current are drawn as before, and nothing about where things are changes. Drawn by the game itself, so it needs the in-canvas labels (on unless Plain Mode is on). Only you see it.'),
        row('Preset', 'Sets all five at once.', mapPreset()),
        row('Grass', 'The forest in the middle of the map.', mapColor('mapGrass', '#b6db66')),
        row('Snow', 'The winter biome at the top.', mapColor('mapSnow', '#ffffff')),
        row('Desert', 'The desert at the bottom.', mapColor('mapDesert', '#dbc666')),
        row('River Bank', 'The sand along the river.', mapColor('mapBank', '#dbc666')),
        row('River', 'The water.', mapColor('mapRiver', '#91b2db'))] },
    { id: 'menu', name: 'Custom Main Menu', icon: 'home', cats: ['visual'], desc: 'The main menu in the MooMoo Client look.',
      key: 'customMenu' },
    { id: 'zoom', name: 'Zoom', icon: 'zoom', cats: ['visual'], desc: 'Bigger or smaller menus, chat, shop and overlays.',
      value: () => (state.zoom || 100) + '%',
      options: () => [
        row('Zoom', 'Like the browser\'s zoom; you still see the same part of the map. Cmd/Ctrl + / − / 0 work too. Applies right away.', zoomControl()),
        row('Zoom Hotkeys', 'Zoom in and out with one key, no Cmd/Ctrl. Does nothing while you type in chat.', toggle('zoomKeys')),
        row('Zoom In Key', 'Click, then press a key or mouse button (Escape cancels).', keyPick('zoomInKey', 'Equal')),
        row('Zoom Out Key', 'Click, then press a key or mouse button (Escape cancels).', keyPick('zoomOutKey', 'Minus'))] },

    { id: 'fps', name: 'FPS Cap', icon: 'gauge', cats: ['performance'], desc: 'Match, lobby and F8 frame-rate caps.',
      value: () => capLabel(state.fpsCap) + (state.fpsCap > 0 ? ' FPS' : ''),
      options: () => [
        row('Match Cap', 'While you are playing. No Limit finds your computer\'s smooth maximum, between 200 and 600-700 FPS (the top depends on your screen).', capSelect('fpsCap')),
        row('Lobby Cap', 'On the main menu and death screen.', capSelect('lobbyCap')),
        row('F8 Cap', 'F8 switches to this cap and back.', capSelect('altCap', false)),
        row('Unfocused Cap', 'While another app or window has the focus (you are not playing). Saves CPU and battery. Off = keep the normal cap.', bgCapSelect('bgCap')),
        row('Minimized Cap', 'While the game window is minimized or hidden. Off = keep the normal cap.', bgCapSelect('hiddenCap')),
        row('CPU Saver', 'Rests between frames instead of drawing thousands of empty frames a second: the same FPS with far less CPU. Off = the old behaviour.', toggle('cpuSaver')),
        row('FPS Unlock', 'Lifts the browser engine\'s 60 Hz / screen-refresh limit. Off = normal browser frame rate. Restart to apply.', toggle('fpsUnlock', 'restart'), true),
        row('FPS In Title Bar', '', toggle('showFps'))] },
    { id: 'gpu-budget', name: 'GPU Budget', icon: 'gauge', cats: ['performance'], desc: 'How much of your graphics card No Limit may use.',
      value: () => (state.gpuBudget || 85) + '%',
      options: () => {
        let learned = null;
        try { learned = JSON.parse(localStorage.getItem('mmc_gpu1') || 'null'); } catch (e) { learned = null; }
        const info = el('div', { class: 'info' });
        let range = null;
        try { range = JSON.parse(localStorage.getItem('mmc_unlrange') || 'null'); } catch (e) { range = null; }
        const lo = (range && range.min) || 200, hi = (range && range.max) || 700;
        const paint = () => {
          const pct = state.gpuBudget || 85;
          const top = learned && learned.limit >= hi && !learned.matchLimit ? hi
            : learned && learned.limit ? Math.min(hi, Math.max(lo, Math.round(learned.limit * pct / 100))) : 0;
          info.textContent = (learned && learned.limit
            ? `Measured limit: about ${learned.limit} FPS. No Limit runs at up to ${top} FPS${top === hi ? ' (the top of its range)' : ` (${pct}%)`}.`
            : `Not measured yet: it is measured on the main menu a few seconds after the game opens. Until then No Limit stays at ${(range && range.start) || 200} FPS.`)
            + ` On this screen No Limit stays between ${lo} and ${hi} FPS.`;
        };
        paint();
        return [
          info,
          row('GPU Budget', 'Only used with Match Cap No Limit. It sets the frame rate as a share of the most your graphics card can draw; lower leaves headroom and keeps the GPU cooler. It is a frame-rate target, not a hard GPU limit.',
            slider('gpuBudget', 50, 95, 5, (v) => v + '%', paint))];
      } },
    { id: 'light', name: 'Lighter UI', icon: 'feather', cats: ['performance'], desc: 'No animations, shadows or blur in the menus.',
      key: 'lightUI' },
    { id: 'ads', name: 'Ad Blocker', icon: 'shield', cats: ['performance'], desc: 'Blocks the game\'s ads (EasyList + EasyPrivacy).',
      key: 'blockAds',
      options: () => [el('div', { class: 'info' }, 'New ads are blocked right away; ads already on screen go after a reload.')] },
    // Same switch as Settings > App > Discord status and the launcher's (one setting, on by default).
    { id: 'discord', name: 'Discord Status', icon: 'discord', cats: [], desc: 'Shows \'Playing MooMoo Client\' on your Discord profile, and whether you\'re in the menu or a match.',
      key: 'discordPresence',
      options: () => [el('div', { class: 'info' }, 'Only talks to the Discord app on this computer, and does nothing if Discord isn\'t open. Never shows the server or your name.')] },

    // The game's own settings, one card each. Their switches are the game's
    // real checkboxes (worked through a <label>, so the game takes the click
    // as yours); Social / Shop Layout / Keys are the game's own links.
    gameMod('g-native', 'Native Resolution', 'screen', ['performance'], 'The game draws at your screen\'s full resolution. Render Scaling only works while this is on.', 'nativeResolution'),
    gameMod('g-ping', 'Ping Display', 'ping', ['hud'], 'The game\'s own ping readout, top left.', 'showPing'),
    gameMod('g-fps', 'Game FPS Counter', 'gauge', ['hud'], 'The game\'s own FPS readout.', 'showFps'),
    gameMod('g-cps', 'CPS Counter', 'cursor', ['hud'], 'The game\'s clicks-per-second readout.', 'showCps'),
    gameMod('g-grid', 'Map Grid', 'grid', ['visual'], 'The game\'s grid lines on the map.', 'showGrid'),
    gameMod('g-cam', 'Camera Lock', 'lock', ['combat'], 'The camera stays on your player instead of leaning to the mouse.', 'cameraLock'),
    gameMod('g-aimmove', 'Aim Follows Movement', 'move', ['combat'], 'You aim where you move (touch screens).', 'aimFollows', 'aimFollowsRow'),
    gameMod('g-combined', 'Combined Shop', 'stack', ['shop'], 'Hats and accessories in one shop list.', 'shopCombined'),
    gameLinkMod('g-social', 'Social', 'people', [], 'Friend, clan and message settings, and your look.', 'social'),
    gameLinkMod('g-shoplayout', 'Shop Layout', 'shop', ['shop'], 'Order the shop, hide items with the eye.', 'shop'),
    gameLinkMod('g-keys', 'Key Binds', 'keys', [], 'Every game key: move, attack, items, chat.', 'keys'),
    { id: 'game', name: 'Game Settings', icon: 'gear', cats: ['game'], desc: 'The game\'s whole settings card, in this menu.',
      value: () => 'OPEN', open: () => showTab('game') },
  ];
  const CATS = [['all', 'ALL'], ['enabled', 'ENABLED'], ['hud', 'HUD'], ['combat', 'COMBAT'], ['visual', 'VISUAL'], ['shop', 'SHOP'], ['performance', 'PERFORMANCE'], ['game', 'GAME']];
  // SETTINGS > Grid: a second bar on the game's own Show Grid checkbox (a
  // <label>, so the game takes the click as yours and the grid changes live).
  const GRID_ROW = { id: 'set-grid', gameInput: 'showGrid' };
  const isToggle = (m) => !!(m.key || m.flip || m.gameInput);
  const isOn = (m) => (m.gameInput ? !!(gameInput(m) && gameInput(m).checked) : m.on ? m.on() : m.key ? !!state[m.key] : true);
  function flip(m) {
    if (m.flip) m.flip(); else set(m.key, !state[m.key]);
    if (m.apply) needs(m.apply);
    repaintCards();
  }

  let filter = 'all', query = '', cards = [], openMod = null;
  function paintBar(bar, m) {
    if (m.gameInput) {
      const l = gameBar(m);
      if (l) { const on = isOn(m); l.textContent = on ? 'ON' : 'OFF'; l.classList.toggle('off', !on); }
      return;
    }
    if (m.gameLink) return;
    if (isToggle(m)) {
      const on = isOn(m);
      bar.replaceChildren(el('span', { class: 'sw' }), el('span', { class: 'lbl' }, on ? 'ON' : 'OFF'));
      bar.title = on ? 'On: click to switch off' : 'Off: click to switch on';
      bar.className = 'bar' + (on ? '' : ' off');
    } else {
      bar.textContent = m.value();
      bar.className = 'bar val';
    }
  }
  function repaintCards() {
    if (!ui) return;
    paintBar(null, GRID_ROW);
    for (const c of cards) {
      paintBar(c.bar, c.m);
      c.node.classList.toggle('off', isToggle(c.m) && !isOn(c.m));
      c.node.classList.toggle('on', isToggle(c.m) && isOn(c.m));
    }
    if (openMod && ui.optBar) paintBar(ui.optBar, openMod);
    applyFilter();
  }
  function matches(m) {
    if (!avail(m)) return false;
    if (filter === 'enabled' && !(isToggle(m) && isOn(m))) return false;
    if (filter !== 'all' && filter !== 'enabled' && !m.cats.includes(filter)) return false;
    if (query && !(m.name + ' ' + m.desc + ' ' + m.cats.join(' ')).toLowerCase().includes(query)) return false;
    return true;
  }
  function applyFilter() {
    if (!ui) return;
    let n = 0;
    for (const c of cards) { const show = matches(c.m); c.node.style.display = show ? '' : 'none'; if (show) n++; }
    ui.empty.style.display = n ? 'none' : '';
    for (const b of ui.chips) b.classList.toggle('on', b.dataset.f === filter);
    for (const b of ui.cats) {
      b.classList.toggle('on', b.dataset.f === filter);
      const f = b.dataset.f;
      b.lastChild.textContent = String(MODS.filter((m) => avail(m) && (f === 'all' ? true : f === 'enabled' ? isToggle(m) && isOn(m) : m.cats.includes(f))).length);
    }
  }
  // A category, chip or search from another tab (GAME with the Shop open, say)
  // goes back to the cards.
  function toCards() { if (ui && ui.tab !== 'mods') showTab('mods'); }
  function setFilter(f) { filter = f; toCards(); closeOptions(); applyFilter(); }

  function card(m) {
    const bar = (m.gameInput || m.gameLink)
      ? el('div', { class: 'slotbar' }, el('slot', { name: 'gb-' + m.id }))
      : el('button', { class: 'bar', onclick: () => (isToggle(m) ? flip(m) : m.open ? m.open() : openOptions(m)) });
    const hasOpts = !!(m.options || m.open);
    const node = el('div', { class: 'card' },
      el('div', { class: 'art', title: m.name + ': ' + m.desc }, icon(m.icon), el('div', { class: 'name' }, m.name), el('div', { class: 'desc' }, m.desc)),
      el('div', { class: 'cfoot' },
        (() => { const g = el('button', { class: 'opt', title: hasOpts ? 'Options' : 'Toggle key', onclick: () => (m.open ? m.open() : openOptions(m)) }); g.append(icon('gear', 'ico'), el('span', {}, 'OPTIONS')); return g; })(),
        bar));
    cards.push({ m, node, bar });
    paintBar(bar, m);
    if (isToggle(m)) node.classList.add(isOn(m) ? 'on' : 'off');
    return node;
  }

  function openOptions(m) {
    openMod = m;
    const bar = el('button', { class: 'bar', onclick: () => (isToggle(m) ? flip(m) : null) });
    ui.optBar = bar;
    paintBar(bar, m);
    optCard = m.name;
    const rows = m.options ? m.options() : [el('div', { class: 'info' }, 'This module has no other settings: the bar switches it on and off.')];
    optCard = null;
    if (isToggle(m) && !m.gameInput && !m.apply)
      rows.unshift(row('Toggle Key', 'A key that turns ' + m.name + ' on and off while you play. None by default; the key no longer reaches the game. Click, then press a key or mouse button (Backspace clears).',
        el('div', { style: 'display:flex;justify-content:flex-end;width:100%' }, bindChip('card.' + m.id))));
    ui.optPane.replaceChildren(
      el('div', { class: 'ohead' },
        el('button', { class: 'back', onclick: closeOptions }, '‹  BACK'),
        icon(m.icon),
        el('div', { class: 't' }, el('b', {}, m.name), el('span', {}, m.desc)),
        isToggle(m) ? bar : el('span')),
      el('div', { class: 'scroll' }, ...rows));
    ui.gridPane.classList.remove('on');
    ui.optPane.classList.add('on');
  }
  function closeOptions() {
    stopBinding();
    openMod = null;
    if (!ui) return;
    ui.optBar = null;
    ui.optPane.classList.remove('on');
    if (ui.tab === 'mods') ui.gridPane.classList.add('on');
  }

  // Readable name for a KeyboardEvent.code ('ShiftRight' -> 'Right Shift').
  function keyName(code) {
    if (!code) return 'None';
    let m;
    if ((m = /^(Shift|Control|Alt|Meta)(Left|Right)$/.exec(code))) {
      const base = { Shift: 'Shift', Control: 'Ctrl', Alt: isMac ? 'Option' : 'Alt', Meta: isMac ? 'Cmd' : 'Win' }[m[1]];
      return m[2] + ' ' + base;
    }
    if ((m = /^Key([A-Z])$/.exec(code))) return m[1];
    if ((m = /^Digit(\d)$/.exec(code))) return m[1];
    if ((m = /^Numpad(.+)$/.exec(code))) return 'Numpad ' + m[1];
    if ((m = /^Arrow(.+)$/.exec(code))) return m[1] + ' Arrow';
    if ((m = /^Mouse([012])$/.exec(code))) return ['Left', 'Middle', 'Right'][m[1]] + ' Mouse';
    if ((m = /^Mouse([34])$/.exec(code))) return 'Mouse Side ' + (m[1] === '3' ? 1 : 2);
    const named = { Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';',
      Quote: "'", Comma: ',', Period: '.', Slash: '/', Space: 'Space', CapsLock: 'Caps Lock', Enter: 'Enter', Tab: 'Tab',
      Backspace: 'Backspace', Delete: 'Delete', Insert: 'Insert', Home: 'Home', End: 'End', PageUp: 'Page Up', PageDown: 'Page Down' };
    return named[code] || code;
  }
  // "Menu Key": click, then press the key to use. Escape cancels.
  function keyBinder() {
    const b = el('button', { class: 'tog keybind' });
    const paint = () => { b.textContent = binding === b ? 'KEY OR MOUSE…' : keyName(menuKey).toUpperCase(); b.classList.toggle('on', binding !== b); b.classList.toggle('wait', binding === b); };
    b.addEventListener('click', () => { binding = binding === b ? null : b; paint(); });
    b.paint = paint;
    paint();
    const reset = el('button', { class: 'mini', title: 'Back to Right Shift', onclick: () => { binding = null; setMenuKey('ShiftRight'); } }, 'Reset');
    keyBinders.push(b);
    return el('div', { style: 'display:flex;gap:6px;align-items:center;width:100%' }, b, reset);
  }
  const keyBinders = [];
  // The Menu Key can't be a key the game needs (W would stop you moving up) or a zoom key.
  function menuKeyRefused(b, code) {
    const g = gameKeyUse(code);
    const c = state || launchCfg || {};
    const own = /^Mouse/.test(code) && code !== menuKey && (keyTaken(code, 'menuKey') || (Object.values(curBinds()).includes(code) ? 'one of your toggle keys' : ''));
    const zoom = c.zoomKeys !== false && (code === (c.zoomInKey || 'Equal') || code === (c.zoomOutKey || 'Minus'));
    if (!g && !zoom && !own) return false;
    b.textContent = 'IN USE';
    b.title = keyName(code) + ' is ' + (g ? 'the game\'s ' + g + ' key' : own || 'a Zoom key') + '. Pick another key.';
    flashBind(b.title, false);
    setTimeout(() => { b.title = ''; b.paint(); }, 1600);
    return true;
  }
  // The same, for another key setting (Expanded Map hotkey).
  function keyPick(key, def) {
    const b = el('button', { class: 'tog keybind' });
    const paint = () => { b.textContent = binding === b ? 'KEY OR MOUSE…' : keyName(state[key]).toUpperCase(); b.classList.toggle('on', binding !== b); b.classList.toggle('wait', binding === b); };
    b.addEventListener('click', () => { binding = binding === b ? null : b; paint(); });
    b.paint = paint;
    b.onKey = (code) => {
      const taken = key === 'quickHatKey' || /^Mouse/.test(code) ? keyTaken(code, key) || (Object.values(curBinds()).includes(code) ? 'one of your toggle keys' : '') : '';
      if (taken) { b.textContent = 'IN USE'; flashBind(keyName(code) + ' is ' + taken + ': pick another key', false); setTimeout(paint, 1500); return; }
      set(key, code); paint();
    };
    paint();
    const reset = el('button', { class: 'mini', title: 'Back to ' + keyName(def), onclick: () => { binding = null; set(key, def); paint(); } }, 'Reset');
    return el('div', { style: 'display:flex;gap:6px;align-items:center;width:100%' }, b, reset);
  }
  // ---- Toggle keybinds ----
  const curBinds = () => { const k = (state || launchCfg || {}).keybinds; return k && typeof k === 'object' ? k : {}; };
  // Keys the client already uses for something else: the menu key and the
  // zoom keys are checked first, so a toggle bound to them would never fire.
  // Keys the game itself uses (its key binds, saved by the game in moo_keybinds,
  // else its defaults; plus Enter = chat and the arrow keys = moving).
  const GAME_KEYS = { moveUp: [87, 'Move Up'], moveLeft: [65, 'Move Left'], moveDown: [83, 'Move Down'], moveRight: [68, 'Move Right'],
    attack: [32, 'Attack'], autoGather: [69, 'Auto Attack'], food: [81, 'Quick Food'], lockDir: [88, 'Lock Rotation'], mapPing: [82, 'Ping Minimap'],
    mapMarker: [67, 'Map Marker'], menu_store: [66, 'Shop'], menu_tribe: [84, 'Tribes'] };
  for (let i = 0; i < 9; i++) GAME_KEYS['slot' + i] = [49 + i, 'Item ' + (i + 1)];
  function codeToKeyCode(code) {
    let m;
    if ((m = /^Key([A-Z])$/.exec(code))) return m[1].charCodeAt(0);
    if ((m = /^Digit(\d)$/.exec(code))) return 48 + Number(m[1]);
    if ((m = /^Mouse([0-4])$/.exec(code))) return 131 + Number(m[1]);   // the keys that stand for them (mousekeys.js)
    return { Tab: 130, Space: 32, Enter: 13, ArrowLeft: 37, ArrowUp: 38, ArrowRight: 39, ArrowDown: 40 }[code] || 0;
  }
  function gameKeyUse(code) {
    const kc = codeToKeyCode(code);
    if (!kc) return '';
    if (kc === 13) return 'chat';
    if (kc >= 37 && kc <= 40) return 'moving';
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('moo_keybinds') || '{}') || {}; } catch (e) { saved = {}; }
    for (const [id, [def, label]] of Object.entries(GAME_KEYS)) if ((typeof saved[id] === 'number' ? saved[id] : def) === kc) return label;
    for (const [id, v] of Object.entries(saved)) if (v === kc && !GAME_KEYS[id]) return 'a game key bind';
    return '';
  }
  function keyTaken(code, self) {
    const c = state || launchCfg || {};
    if (code === menuKey && self !== 'menuKey') return 'the Menu Key';
    const g = gameKeyUse(code);
    if (g) return 'the game\'s ' + g + ' key';
    if (c.zoomKeys !== false && ((self !== 'zoomInKey' && code === (c.zoomInKey || 'Equal')) || (self !== 'zoomOutKey' && code === (c.zoomOutKey || 'Minus')))) return 'a Zoom key';
    // A mouse button does one thing only.
    if (/^Mouse/.test(code)) for (const [k, label] of Object.entries(PICK_KEYS)) if (k !== self && c[k] === code) return 'your ' + label;
    return '';
  }
  const PICK_KEYS = { mapKey: 'Map Key', kcKey: 'Save Clip key', replayMarkKey: 'replay Marker Key', quickHatKey: 'Quick Hats key' };
  function setBind(id, code) {
    const next = {};
    for (const [k, v] of Object.entries(curBinds())) if (k !== id && v !== code) next[k] = v;   // one key = one switch
    if (code) next[id] = code;
    set('keybinds', next);
    for (const c of bindChips) c.paint();
  }
  // The small key chip: click, then press a key. Backspace / Delete clears it, Escape cancels.
  function bindChip(id) {
    const b = el('button', { class: 'mini kb', title: 'Key that turns this on / off in the game: click, then press a key or mouse button. Backspace or Delete = none. Escape cancels.' });
    let note = '';
    const paint = () => {
      const code = curBinds()[id];
      b.textContent = binding === b ? 'PRESS…' : note || (code ? keyName(code).toUpperCase() : '+ KEY');
      b.classList.toggle('set', !!code && binding !== b && !note);
      b.classList.toggle('wait', binding === b);
    };
    b.addEventListener('click', () => { note = ''; binding = binding === b ? null : b; for (const c of bindChips) c.paint(); });
    b.paint = paint;
    b.onKey = (code) => {
      const taken = keyTaken(code);
      if (taken) {
        note = 'IN USE'; b.title = keyName(code) + ' is ' + taken + '.'; paint(); setTimeout(() => { note = ''; paint(); }, 1500);
        flashBind(keyName(code) + ' is ' + taken + ': pick another key', false);
        return;
      }
      setBind(id, code);
    };
    b.onClear = () => setBind(id, null);
    bindChips.push(b);
    paint();
    return b;
  }
  // Labels of switches whose options haven't been opened yet (for the flash).
  let labelsHarvested = false;
  function bindLabel(id) {
    if (id.startsWith('card.')) { const m = MODS.find((x) => 'card.' + x.id === id); return m ? m.name : id; }
    const card = MODS.find((x) => x.key === id);
    if (card) return card.name;
    if (!BIND_LABEL[id] && !labelsHarvested) {
      labelsHarvested = true;
      for (const m of MODS) if (m.options) { optCard = m.name; try { m.options(); } catch {} }
      optCard = null;
    }
    return BIND_LABEL[id] || id;
  }
  // A bound key was pressed: flip that switch / card.
  function runBind(id) {
    ensure();
    let on;
    if (id.startsWith('card.')) {
      const m = MODS.find((x) => 'card.' + x.id === id);
      if (!m || !isToggle(m) || m.gameInput || m.apply || !avail(m)) return false;
      flip(m);
      on = isOn(m);
    } else {
      if (typeof state[id] !== 'boolean') return false;
      set(id, !state[id]);
      for (const p of togglePainters) p();
      if (BIND_AFTER[id]) BIND_AFTER[id]();
      repaintCards();
      on = state[id];
    }
    flashBind(bindLabel(id) + ': ' + (on ? 'ON' : 'OFF'), on);
    return true;
  }
  let flashTimer = 0;
  function flashBind(text, on) {
    if (!ui || !ui.kbFlash) return;
    ui.kbFlash.textContent = text;
    ui.kbFlash.classList.toggle('off', !on);
    ui.kbFlash.classList.add('show');
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => ui.kbFlash.classList.remove('show'), 1100);
  }
  // Building groups as chips (lit = shown); the setting keeps the hidden ones.
  const BUILD_GROUPS = [['walls', 'Walls'], ['spikes', 'Spikes'], ['mills', 'Mills'], ['mine', 'Mine'], ['traps', 'Traps'], ['boosts', 'Boosters'],
    ['turrets', 'Turrets'], ['platforms', 'Platforms'], ['pads', 'Healing Pads'], ['spawn', 'Spawn Pad'], ['saplings', 'Saplings'], ['blockers', 'Blockers'], ['teleporters', 'Teleporters']];
  function groupChips(key) {
    const chips = el('div', { class: 'chips', style: 'flex-wrap:wrap;justify-content:flex-end' });
    const off = () => String(state[key] || '').split(',').filter(Boolean);
    for (const [name, label] of BUILD_GROUPS) {
      const c = el('button', { class: 'chip' }, label);
      const paint = () => c.classList.toggle('on', !off().includes(name));
      c.addEventListener('click', () => {
        const list = off();
        const i = list.indexOf(name);
        if (i >= 0) list.splice(i, 1); else list.push(name);
        set(key, list.join(','));
        for (const x of chips.children) x.paint();
      });
      c.paint = paint;
      paint();
      chips.append(c);
    }
    return chips;
  }
  // Quick Hats: pictures of every hat and accessory, click to add / remove (up to 8, in the order picked).
  const EMPTY_OFF = [['acc', 'Accessory'], ['both', 'Hat Too'], ['none', 'Nothing']];
  const HAT_NAMES = '56 Assassin Gear|55 Bloodthirster|52 Thief Gear|40 Tank Gear|27 Scavenger Gear|58 Dark Knight|20 Samurai Armor|53 Turret Gear|11 Spike Gear|14 Windmill Hat|46 Bull Mask|21 Plague Mask|61 Crab Shell|60 Frost Helm|26 Barbarian Armor|12 Booster Hat|22 Emp Helmet|7 Bull Helmet|32 Musketeer Hat|9 Miners Helmet|13 Medic Gear|23 Anti Venom Gear|59 Scout Hat|6 Soldier Helmet|48 Halo|10 Bush Gear|1 Marksman Cap|31 Flipper Hat|18 Explorer Hat|4 Ranger Hat|5 Cowboy Hat|15 Winter Cap|2 Straw Hat|8 Bummle Hat|57 Pumpkin|51 Moo Cap|50 Apple Cap|28 Moo Head|29 Pig Head|30 Fluff Head|36 Pandou Head|37 Bear Head|38 Monkey Head|44 Polar Head|35 Fez Hat|42 Enigma Hat|43 Blitz Hat|49 Bob XIII Hat';
  const ACC_NAMES = '21 Corrupt X Wings|18 Blood Wings|19 Shadow Wings|13 Angel Wings|16 Sawblade|20 Devils Tail|15 Blockades|14 Thorns|7 Troll Cape|1 Super Cape|2 Dragon Cape|5 Dash Cape|4 Skull Cape|6 Winter Cape|17 Apple Basket|11 Monkey Tail|8 Cow Cape|3 Cookie Cape|10 Stone Cape|9 Tree Cape|12 Snowball';
  function hatPick(key) {
    const box = el('div', { class: 'chips', style: 'flex-wrap:wrap;justify-content:flex-start;max-height:230px;overflow-y:auto' });
    const cur = () => String(state[key] || '').split(',').filter(Boolean);
    for (const [k, names] of [['h', HAT_NAMES], ['a', ACC_NAMES]]) for (const n of names.split('|')) {
      const i = n.indexOf(' '), id = k + n.slice(0, i), num = el('span', { style: 'position:absolute;right:3px;top:1px;font-size:11px;font-weight:700' });
      const c = el('button', { class: 'chip', title: n.slice(i + 1), 'aria-label': n.slice(i + 1), style: 'position:relative;width:42px;height:42px;padding:4px;overflow:hidden;font-size:9px;letter-spacing:0' },
        el('img', { src: './img/' + (k === 'a' ? 'accessories/access_' : 'hats/hat_') + n.slice(0, i) + (/^h(11|14|53)$/.test(id) ? '_p' : '') + '.png', alt: '', draggable: 'false', style: 'width:100%;height:100%;object-fit:contain' }), num);
      c.paint = () => { const at = cur().indexOf(id); c.classList.toggle('on', at >= 0); num.textContent = at >= 0 ? at + 1 : ''; };
      c.addEventListener('click', () => {
        const list = cur(), at = list.indexOf(id);
        if (at >= 0) list.splice(at, 1);
        else if (list.length >= 8) { flashBind('8 quick hats at most: take one out first', false); return; }
        else list.push(id);
        set(key, list.join(','));
        for (const x of box.children) x.paint();
      });
      c.paint();
      box.append(c);
    }
    return box;
  }
  // Toggle + speed slider for one kind of structure.
  const lightHook = () => (hooked('light') ? '' : el('div', { class: 'info', style: 'color:#ffb74d' }, 'This version of the game could not be hooked for lighting, so this does nothing right now. The rest of the client works as usual.'));
  const spinRow = (name, sub, k) => [row(name, sub, toggle(k)), row(name + ' Speed', '1.0× = the game\'s own speed, 0 = stopped.', slider(k + 'Speed', 0, 5, 0.1, (v) => v.toFixed(1) + '×'))];
  function setMenuKey(code) {
    menuKey = code;
    set('menuKey', code);
    paintKeyHints();
  }
  function paintKeyHints() {
    for (const b of keyBinders) b.paint();
    if (ui && ui.keyHint) ui.keyHint.textContent = keyName(menuKey);
  }

  // ---- PROFILES tab (like Lunar Client): named sets of settings + presets ----
  let profMsg = '';
  let renaming = null;
  function profileAction(action, a, b) {
    const r = ipcRenderer.sendSync('mmc:profile', action, a, b);
    profMsg = r.error || '';
    renaming = null;
    if (!r.error) {
      // every control is redrawn from the new settings
      state = ipcRenderer.sendSync('mmc:settings');
      if (state.hpMode && state.hpMode !== 'none') lastHp = state.hpMode;
      rebuild();
      if (r.needs) needs(r.needs);
      const done = { switch: 'Now using ' + r.active + '.', create: 'Made ' + r.active + ' from your current settings.', duplicate: 'Copied to ' + r.active + '.',
        rename: 'Renamed.', delete: 'Deleted. Now using ' + r.active + '.', preset: 'Preset applied to ' + r.active + '.' }[action];
      profMsg = done || '';
    }
    paintProfiles();
    return r;
  }
  function paintProfiles() {
    if (!ui) return;
    const info = ipcRenderer.sendSync('mmc:profiles');
    ui.profSel.replaceChildren(...info.names.map((n) => { const o = el('option', { value: n }, n); if (n === info.active) o.selected = true; return o; }));
    if (ui.tab !== 'profiles') return;
    const list = info.names.map((n) => {
      const active = n === info.active;
      if (renaming === n) {
        const inp = el('input', { type: 'text', class: 'pname', value: n, maxlength: '24', spellcheck: 'false' });
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') profileAction('rename', n, inp.value); });
        setTimeout(() => { inp.focus(); inp.select(); }, 0);
        return el('div', { class: 'row prow' }, el('div', { style: 'flex:1' }, inp),
          el('div', { class: 'ctl' }, el('button', { class: 'mini', onclick: () => profileAction('rename', n, inp.value) }, 'Save'),
            el('button', { class: 'mini ghostb', onclick: () => { renaming = null; paintProfiles(); } }, 'Cancel')));
      }
      return el('div', { class: 'row prow' + (active ? ' active' : '') },
        el('div', {}, el('span', { class: 'name' }, icon('user', 'pico'), n, active ? el('span', { class: 'tag' }, 'ACTIVE') : ''),
          el('span', { class: 'sub' }, active ? 'Every change you make is saved to this profile.' : 'Click Use to switch to these settings.')),
        el('div', { class: 'ctl' },
          active ? '' : el('button', { class: 'mini green', onclick: () => profileAction('switch', n) }, 'Use'),
          el('button', { class: 'mini ghostb', onclick: () => { renaming = n; paintProfiles(); } }, 'Rename'),
          el('button', { class: 'mini ghostb', onclick: () => { const to = freeName(info.names, n + ' copy'); profileAction('duplicate', n, to); } }, 'Copy'),
          info.names.length > 1 ? el('button', { class: 'mini red', onclick: (e) => confirmBtn(e.currentTarget, () => profileAction('delete', n)) }, 'Delete') : ''));
    });
    const newIn = el('input', { type: 'text', class: 'pname', placeholder: 'New profile name', maxlength: '24', spellcheck: 'false' });
    const create = () => profileAction('create', newIn.value.trim() || freeName(info.names, 'Profile'));
    newIn.addEventListener('keydown', (e) => { if (e.key === 'Enter') create(); });
    const presets = info.presets.map((p) => el('div', { class: 'row' },
      el('div', {}, el('span', { class: 'name' }, p.label), el('span', { class: 'sub' }, p.desc)),
      el('div', { class: 'ctl' }, el('button', { class: 'mini', style: 'width:100%', onclick: (e) => confirmBtn(e.currentTarget, () => profileAction('preset', p.id)) }, 'Apply to ' + info.active))));
    ui.profPane.replaceChildren(el('div', { class: 'scroll', style: 'padding-top:14px' },
      profMsg ? el('div', { class: 'info' }, profMsg) : '',
      section('PROFILES', ...list,
        el('div', { class: 'row' }, el('div', { style: 'flex:1' }, newIn),
          el('div', { class: 'ctl' }, el('button', { class: 'mini green', style: 'width:100%', onclick: create }, '+ New From Current Settings')))),
      section('PRESETS',
        el('div', { class: 'info' }, 'A preset changes a few settings in the profile you are using. Everything else stays as it is. Click Apply twice to confirm.'),
        ...presets),
      el('div', { class: 'info' }, 'Profiles keep every mod, the HUD layout, zoom and FPS caps. Updates, the launcher, Plain Mode, the GPU choice and the menu key are the same for all profiles. The game\'s own settings (GAME tab) are saved by the game.')));
  }
  function freeName(names, base) {
    let n = base.slice(0, 20), i = 2;
    if (!names.includes(n)) return n;
    while (names.includes(n + ' ' + i)) i++;
    return n + ' ' + i;
  }
  // Destructive buttons ask once: the first click turns them into "Sure?".
  function confirmBtn(b, go) {
    if (b.dataset.sure) { go(); return; }
    const old = b.textContent;
    b.dataset.sure = '1';
    b.textContent = 'Sure?';
    setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = old; } }, 2500);
  }
  // Throw the menu away and build it again from `state` (after a profile change).
  function rebuild() {
    if (!ui) return;
    const tab = ui.tab, open = panelOpen;
    unmountGame();
    linksHome();
    for (const k of Object.keys(gameBars)) delete gameBars[k];
    keyBinders.length = 0;
    togglePainters.length = 0;
    zoomCtl = null;
    openMod = null;
    texMgr = null;
    texOnChange = null;
    themesUi = null;
    host.remove();
    host = null; root = null; ui = null;
    ensure();
    if (open) showPanel(tab); else ui.tab = tab;
  }

  function settingsPane() {
    const updatesRow = (() => {
      const status = el('span', { class: 'sub' }, '');
      const act = el('button', { class: 'mini', onclick: () => {
        if (upd && (upd.state === 'ready' || upd.state === 'available' || upd.state === 'beta')) ipcRenderer.send('mmc:update-install');
        else ipcRenderer.send('mmc:update-check');
      } }, 'Check now');
      updRow = { status, act };
      paintUpdate();
      return el('div', { class: 'row' },
        el('div', {}, el('span', { class: 'name' }, 'Auto-update'),
          el('span', { class: 'sub' }, 'Checks for new versions of the client and downloads them in the background.'), status),
        el('div', { class: 'ctl' }, el('div', { style: 'display:flex;gap:6px;align-items:center;width:100%' }, toggle('autoUpdate'), act)));
    })();
    const gpuInfo = el('div', { class: 'info' }, gpuText());
    return {
      gpuInfo,
      node: el('div', { class: 'scroll', style: 'padding-top:14px' },
        section('MOD MENU',
          row('Menu Key', 'Opens and closes this menu. Click, then press any key or mouse button (Escape cancels). Not used while you type in chat or a text box. ' + (isMac ? '⌘,' : 'Ctrl+,') + ' and Escape still work too.', keyBinder())),
        section('DISPLAY',
          row('Render Scaling', '100 = your screen\'s full resolution. Lower = blurrier but lighter for your graphics card. Applies right away.', slider('renderPct', 25, 100, 5, (v) => v + '%', () => { if (!hooked('native')) needs('reload'); })),
          row('Grid', 'The game\'s map grid (the same switch as the Map Grid card). Applies right away.',
            el('div', { class: 'slotbar', style: 'width:100%' }, el('slot', { name: 'gb-' + GRID_ROW.id })))),
        section('THEME',
          row('One-Click Themes', 'Change the whole look at once, and get your own back with one click.', el('button', { class: 'mini', style: 'width:100%', onclick: () => showTab('themes') }, 'Open Themes')),
          row('Dark Theme', 'Dark see-through panels with light text for the game\'s HUD (leaderboard, counters, buttons, minimap, age bar, item bar, chat, shop) and the client\'s own boxes and menus. Off = the game\'s own look. Does not change the game world.', toggle('themeOn', null, paintTheme)),
          row('Panel Colour', '', colorPick('themePanel', THEME_DEF.themePanel)),
          row('Panel Opacity', '0 = fully see-through. The menus stay at least 90% so they are easy to read.', slider('themeOpacity', 0, 100, 5, (v) => v + '%')),
          row('Text Colour', '', colorPick('themeText', THEME_DEF.themeText)),
          row('Accent Colour', 'Highlights, switches, sliders and the age (XP) bar.', colorPick('themeAccent', THEME_DEF.themeAccent)),
          row('Corner Radius', '', slider('themeRadius', 0, 16, 1, (v) => v + ' px')),
          row('Reset Theme', 'Puts only the theme settings back to their defaults.', el('button', { class: 'mini red', style: 'width:100%', onclick: () => {
            for (const [k, v] of Object.entries(THEME_DEF)) if (state[k] !== v) set(k, v);
            rebuild();
          } }, 'Reset'))),
        section('HUD',
          row('Edit HUD Layout', 'Move and resize the Stats box, the Ping / Updates readout, Weapon XP, Building Slots and every Keystrokes part. Snaps to the edges, the centre and each other.',
            el('button', { class: 'mini', style: 'width:100%', onclick: editHud }, 'Edit HUD Layout')),
          row('Snap While Editing', 'Edges, centre lines and other modules pull the module into line (hold Alt to place freely).', toggle('hudSnap')),
          row('Reset HUD Layout', 'Puts every module back where it starts.', el('button', { class: 'mini red', style: 'width:100%', onclick: () => set('hudLayout', {}) }, 'Reset'))),
        section('GRAPHICS',
          gpuInfo,
          row('Dedicated GPU', 'On laptops with two graphics chips (e.g. Intel + NVIDIA), ask for the fast one. Restart to apply. On Windows, if it still uses the Intel chip: Settings > System > Display > Graphics > MooMoo Client > High performance.', toggle('gpuHighPerf', 'restart'), true)),
        section('GAME',
          row('Game Settings', 'The game\'s own settings and key binds, inside this menu.', el('button', { class: 'mini', style: 'width:100%', onclick: () => showTab('game') }, 'Open'))),
        section('APP',
          row('Open Launcher First', 'Show the launcher (Play, news, versions) when the app starts.', toggle('showLauncher')),
          row('Show players online', 'Counts how many people have MooMoo Client open. Sends an anonymous random ID once a minute, nothing else. Turning it off stops it.', toggle('showOnlineCount')),
          row('Discord status', 'Shows \'Playing MooMoo Client\' on your Discord profile, and whether you\'re in the menu or a match. Does nothing if Discord isn\'t open.', toggle('discordPresence')),
          updatesRow),
        section('EXPERIMENTAL',
          row('Smooth Over Server Pauses', 'When a server update is late, other players and mobs slow down gently instead of stopping dead. No added delay while updates are on time. Only covers short pauses. Applies right away.', toggle('smoothNet'))),
        section('TROUBLESHOOTING',
          el('div', { class: 'info' }, 'Turn these off one at a time to find what causes a problem. Plain Mode overrides all of them.'),
          row('Plain Mode', 'Plays exactly like the browser: no FPS unlock, no frame pacing, no resolution change, no map visuals or mods, no lighter UI, no ad blocker, no network monitor, no in-canvas labels. Escape still opens the client menu, with Switch to Client Mode. Restart to apply.', toggle('plainMode', 'restart'), true),
          row('FPS Unlock', 'Lifts the browser engine\'s 60 Hz / screen-refresh limit. Restart to apply.', toggle('fpsUnlock', 'restart'), true),
          row('Network Monitor', 'Counts server messages for the Ping / Updates readout and the log (from outside the page). Applies right away.', toggle('netMonitor')))),
    };
  }

  // ---- GAME tab: the game's own settings card, slotted into the menu ----
  // The card's switches only react to real clicks, so the real card is used
  // (moved here while the tab is open, then put back exactly where it was).
  let gs = null;   // { card, view, parent, next, display }
  function mountGame() {
    if (gs) return;
    const view = document.querySelector('.menuView[data-view="settings"]');
    if (!view) { ui.gameMsg.textContent = 'The game\'s settings aren\'t available right now (the game page is still loading).'; return; }
    ui.gameMsg.textContent = 'The game\'s own settings. Changes here are the game\'s and are saved by the game.';
    const card = document.createElement('div');
    card.className = 'menuCard';
    card.slot = 'game';
    // Slotted into the menu, the card would take the menu's near-white text
    // colour (Keys action names vanished on the white card), so it gets the
    // page's own black back. flex-shrink 0: the card keeps its full height and
    // the GAME tab scrolls it, instead of the card being squeezed to the tab's
    // height and cutting off the Shop / Keys lists.
    card.style.cssText = 'position:relative;flex-shrink:0;color:#000;font-family:"Hammersmith One",sans-serif';
    const style = document.createElement('style');
    style.textContent = '#mmc-settings-host > .menuCard > .menuView .viewBack{display:none}#mmc-settings-host > .menuCard .viewBody{max-height:none}' +
      '#mmc-settings-host > .menuCard > #settingsPopup{position:static;transform:none;width:auto;max-width:none;max-height:none;margin:0;padding:0;box-shadow:none;background:none;z-index:auto}' +
      '#mmc-settings-host > .menuCard:has(> #settingsPopup[style*="block"]) > .menuView{display:none!important}';
    card.addEventListener('click', (e) => e.stopPropagation());
    gs = { card, view, parent: view.parentNode, next: view.nextSibling, display: view.style.display };
    card.append(style, view);
    view.style.display = '';
    // Social / Shop / Keys open the game's own popup card. It normally floats
    // over the page (under this menu), so it comes into the GAME tab too and
    // takes the place of the list while it is open (its X goes back).
    const popup = document.getElementById('settingsPopup');
    if (popup) {
      gs.popup = { node: popup, parent: popup.parentNode, next: popup.nextSibling };
      card.append(popup);
    }
    host.append(card);
  }
  function unmountGame() {
    if (!gs) return;
    const { card, view, parent, next, display, popup } = gs;
    gs = null;
    if (parent && parent.isConnected) parent.insertBefore(view, next && next.parentNode === parent ? next : null);
    view.style.display = display;
    if (popup) {
      popup.node.style.display = 'none';
      if (popup.parent && popup.parent.isConnected) popup.parent.insertBefore(popup.node, popup.next && popup.next.parentNode === popup.parent ? popup.next : null);
    }
    card.remove();
  }

  // ---- TEXTURES tab: the texture pack manager (launcher/texpack-ui.js, shared with the launcher) ----
  let texMgr = null, texOnChange = null;
  ipcRenderer.on('mmc:tex-changed', (_e, st) => { if (texOnChange) texOnChange(st); });
  function showTextures() {
    if (!texMgr) {
      const build = require('./launcher/texpack-ui');
      const sync = (force) => require('./texsync')(ipcRenderer, force);
      texMgr = build({
        api: { call: (a, ...args) => ipcRenderer.invoke('mmc:tex', a, ...args), onChange: (fn) => { texOnChange = fn; }, syncDefaults: sync },
        // the game's own file ("?mmc=d": not your replacement)
        imgSrc: (k) => './img/' + k + '?mmc=d',
      });
      ui.texPane.replaceChildren(el('style', {}, texMgr.css), el('div', { class: 'texwrap' }, texMgr.node));
      texMgr.refresh();
      // the world / building pictures come from the game page: ask for them once, then show them
      sync(false).then((n) => { if (n) texMgr.refresh(); }).catch(() => {});
    } else texMgr.refresh();
  }
  // ---- THEMES tab: one-click themes (launcher/themes-ui.js, shared with the launcher) ----
  let themesUi = null;
  function showThemes() {
    if (!themesUi) {
      themesUi = require('./launcher/themes-ui')({ looks: require('./looks'), look: () => state.look, pick: (id) => ipcRenderer.send('mmc:set', 'look', id) });
      ui.lookPane.replaceChildren(el('style', {}, themesUi.css), el('div', { class: 'scroll', style: 'padding-top:14px' },
        PLAIN ? el('div', { class: 'info' }, 'Plain Mode is on, so themes only show after you switch it off.') : '', themesUi.node));
    } else themesUi.paint();
  }
  function showTab(t) {
    ensure();
    ui.tab = t;
    for (const b of ui.navs) b.classList.toggle('on', b.dataset.t === t);
    if (t !== 'mods') closeOptions();
    ui.gridPane.classList.toggle('on', t === 'mods' && !openMod);
    ui.optPane.classList.toggle('on', t === 'mods' && !!openMod);
    ui.setPane.classList.toggle('on', t === 'settings');
    ui.gamePane.classList.toggle('on', t === 'game');
    ui.profPane.classList.toggle('on', t === 'profiles');
    ui.texPane.classList.toggle('on', t === 'textures');
    ui.lookPane.classList.toggle('on', t === 'themes');
    if (t === 'profiles') paintProfiles();
    if (t === 'textures') showTextures();
    if (t === 'themes') showThemes();
    if (t === 'game') { linksHome(); mountGame(); } else { unmountGame(); linksToCards(); }
    if (!panelOpen) showPanel(t);
  }

  function editHud() { closeAll(); window.postMessage({ __mmc: 'hud-edit', on: true }, '*'); }

  function build() {
    cards = [];
    const keyHint = kbd(keyName(menuKey));
    const navs = [['mods', 'MODS'], ['settings', 'SETTINGS'], ['themes', 'THEMES'], ['profiles', 'PROFILES'], ['textures', 'TEXTURES'], ['game', 'GAME']].map(([t, label]) => el('button', { 'data-t': t, onclick: () => showTab(t) }, label));
    const logo = el('div', { class: 'logo' });
    logo.innerHTML = LOGO;
    const ver = el('div', { class: 'ver' }, '');

    const chips = CATS.map(([f, label]) => el('button', { class: 'chip', 'data-f': f, onclick: () => setFilter(f) }, label));
    const cats = CATS.map(([f, label]) => el('button', { class: 'cat', 'data-f': f, onclick: () => setFilter(f) },
      el('span', {}, label.charAt(0) + label.slice(1).toLowerCase()), el('span', {}, '0')));
    const searchIn = el('input', { type: 'text', placeholder: 'Search mods', spellcheck: 'false' });
    searchIn.addEventListener('input', () => { query = searchIn.value.trim().toLowerCase(); toCards(); closeOptions(); applyFilter(); });
    const searchBox = el('label', { class: 'search' }, icon('search', ''), searchIn);
    const empty = el('div', { class: 'empty', style: 'display:none' }, 'No mods match.');
    const grid = el('div', { class: 'grid' }, ...MODS.map(card));
    const gridPane = el('div', { class: 'pane on' },
      el('div', { class: 'tools' }, ...chips),
      el('div', { class: 'scroll' },
        // Plain Mode loads none of the mods: say so instead of showing switches that do nothing.
        PLAIN ? el('div', { class: 'info', style: 'margin-bottom:12px' }, 'Plain Mode is on, so the client\'s mods are not loaded. Switch back with Escape > Switch to Client Mode (or SETTINGS > Plain Mode) and restart.') : '',
        grid, empty));
    const optPane = el('div', { class: 'pane' });
    const sp = settingsPane();
    const setPane = el('div', { class: 'pane' }, sp.node);
    const gameMsg = el('div', { class: 'info', style: 'width:min(440px,100%);margin:0' }, '');
    const gamePane = el('div', { class: 'pane' }, el('div', { class: 'gamewrap' }, gameMsg, el('slot', { name: 'game' })));
    const profPane = el('div', { class: 'pane' });
    const texPane = el('div', { class: 'pane' });
    const lookPane = el('div', { class: 'pane' });
    const profSel = el('select', { title: 'Profile', onchange: () => profileAction('switch', profSel.value) });

    const pendText = el('span', {}, '');
    const pendBtn = el('button', { class: 'mini', onclick: () => ipcRenderer.send(pending === 'restart' ? 'mmc:restart' : 'mmc:reload') }, 'Reload');
    const pend = el('div', { class: 'pend' }, pendText, pendBtn);

    const panel = el('div', { class: 'mm', onclick: (e) => e.stopPropagation() },
      el('div', { class: 'mm-top' },
        el('div', { class: 'brand' }, logo, el('div', { class: 'word' }, 'MooMoo Client'), ver),
        el('div', { class: 'nav' }, ...navs),
        el('button', { class: 'x', title: 'Close (Esc)', onclick: closeAll }, '×')),
      el('div', { class: 'mm-main' },
        el('div', { class: 'side' },
          searchBox,
          el('h3', {}, 'CATEGORIES'), ...cats,
          el('div', { class: 'grow' }),
          el('h3', {}, 'PROFILE'), profSel,
          el('button', { class: 'sbtn ghost', onclick: () => showTab('game') }, 'GAME SETTINGS'),
          (() => { const b = el('button', { class: 'sbtn', onclick: editHud }, 'EDIT HUD LAYOUT'); return b; })()),
        el('div', { class: 'content' }, gridPane, optPane, setPane, profPane, lookPane, texPane, gamePane)),
      el('div', { class: 'foot' },
        el('span', { class: 'msg' }, 'Changes apply right away. ', keyHint, ' or ', kbd(isMac ? '⌘,' : 'Ctrl+,'), ' opens this · ', kbd('Esc'), ' closes it.'),
        pend));

    const backdrop = el('div', { class: 'backdrop', onclick: closeAll }, panel);

    // Escape menu
    const escNote = el('div', { class: 'hint' }, PLAIN ? 'Plain Mode is on: the client changes nothing in the game. Esc closes this menu.' : 'Esc closes this menu.');
    const askText = el('p', {}, '');
    const askYes = el('button', { class: 'btn red' }, 'Leave');
    let askAction = null;
    askYes.addEventListener('click', () => { const a = askAction; closeAll(); if (a) a(); });
    const ask = (text, yes, action) => { askText.textContent = text; askYes.textContent = yes; askAction = action; esc.classList.add('asking'); };
    const esc = el('div', { class: 'esc', onclick: (e) => e.stopPropagation() },
      el('div', { class: 'top' }, el('h1', {}, 'Menu'), el('button', { class: 'x', title: 'Resume', onclick: closeAll }, '×')),
      el('div', { class: 'list' },
        el('button', { class: 'btn primary', onclick: closeAll }, 'Resume'),
        PLAIN
          ? el('button', { class: 'btn blue', onclick: () => ask('Turn Plain Mode off and restart in client mode? Your mods, HUD and FPS unlock come back.', 'Restart', () => { set('plainMode', false); ipcRenderer.send('mmc:restart'); }) }, 'Switch to Client Mode')
          : el('button', { class: 'btn blue', onclick: editHud }, 'Edit HUD Layout'),
        el('div', { class: 'split' },
          el('button', { class: 'btn wood', onclick: () => { closeEsc(); showPanel('game'); } }, 'Game Settings'),
          el('button', { class: 'btn wood', onclick: () => { closeEsc(); showPanel('mods'); } }, 'Mod Menu')),
        el('div', { class: 'split' },
          el('button', { class: 'btn red', 'data-match': '1', onclick: () => ask('Leave this match and go back to the main menu? You lose this life\'s progress.', 'Leave Match', () => ipcRenderer.send('mmc:quit-match')) }, 'Quit Match'),
          el('button', { class: 'btn', onclick: () => ask('Close MooMoo Client?', 'Quit to Desktop', () => ipcRenderer.send('mmc:quit-app')) }, 'Quit to Desktop')),
        (() => {
          const sb = /^sandbox\.moomoo\.io$/i.test(location.hostname);
          return el('button', { class: 'btn blue', id: 'mmc-switch-site', onclick: () => ask(sb ? 'Leave the sandbox and go to the normal game\'s main menu?' : 'Leave this match and go to the sandbox\'s main menu?', sb ? 'Go to Normal' : 'Go to Sandbox', () => ipcRenderer.send('mmc:switch-site')) }, sb ? 'Switch to Normal' : 'Switch to Sandbox');
        })()),
      el('div', { class: 'confirm' }, askText,
        el('div', { class: 'split', style: 'display:flex;gap:9px' }, askYes,
          el('button', { class: 'btn', style: 'flex:1', onclick: () => esc.classList.remove('asking') }, 'Cancel'))),
      escNote);
    askYes.style.flex = '1';
    const escBackdrop = el('div', { class: 'backdrop', onclick: closeAll }, esc);

    const gear = el('button', { class: 'gearbtn', title: 'Mod menu', onclick: () => (panelOpen ? closeAll() : showPanel()) }, '⚙');

    host = el('div', { id: 'mmc-settings-host' });
    root = host.attachShadow({ mode: 'closed' });
    // a click anywhere but the key button that is waiting for a key stops the wait
    root.addEventListener('mousedown', (e) => { if (binding && !e.composedPath().includes(binding)) stopBinding(); }, true);
    const toastText = el('span', {});
    const toastBtn = el('button', { class: 'btn primary', onclick: () => ipcRenderer.send('mmc:update-install') }, 'Restart');
    const toast = el('div', { class: 'toast' }, toastText, toastBtn,
      el('button', { class: 'x', title: 'Later', onclick: () => { toast.classList.remove('show'); toastDismissed = upd && upd.latest; } }, '×'));
    const onlineText = el('span', {});
    const online = el('div', { class: 'online' }, el('i', {}), onlineText);
    const kbFlash = el('div', { class: 'kbflash' });
    root.append(el('style', {}, css), backdrop, escBackdrop, gear, online, toast, kbFlash);
    const gcss = document.createElement('style');
    gcss.textContent = GAME_CSS;
    host.append(gcss);
    document.documentElement.append(host);
    paintTheme();
    return { backdrop, escBackdrop, esc, gear, online, onlineText, escNote, toast, toastText, toastBtn, gpuInfo: sp.gpuInfo, ver,
      keyHint, kbFlash, profPane, texPane, lookPane, profSel, navs, chips, cats, empty, gridPane, optPane, setPane, gamePane, gameMsg, pend, pendText, pendBtn, optBar: null, tab: 'mods', searchIn };
  }

  function ensure() {
    if (!ui) {
      state = ipcRenderer.sendSync('mmc:settings');
      if (state.hpMode && state.hpMode !== 'none') lastHp = state.hpMode;
      ui = build();
      paintUpdate();
      repaintCards();
      paintProfiles();
      if (pending) needs(pending);
    }
  }
  function releaseInput() {
    if (document.pointerLockElement) document.exitPointerLock();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
  }
  let lookStale = false;
  function showPanel(tab) {
    ensure();
    if (lookStale) { lookStale = false; state = ipcRenderer.sendSync('mmc:settings'); rebuild(); }
    closeEsc();
    ui.gpuInfo.textContent = gpuText();
    if (zoomCtl) zoomCtl.paint();
    panelOpen = true;
    ui.backdrop.classList.add('open');
    host.setAttribute('data-open', '');
    showTab(tab || ui.tab || 'mods');
    repaintCards();
    releaseInput();
  }
  function showEsc() {
    ensure();
    // Quit Match only means something during a match (Plain Mode opens this on the main menu too).
    for (const b of ui.esc.querySelectorAll('[data-match]')) b.style.display = inMatch ? '' : 'none';
    escOpen = true;
    ui.escBackdrop.classList.add('open');
    host.setAttribute('data-open', '');
    releaseInput();
  }
  function closeEsc() {
    escOpen = false;
    if (host && !panelOpen) host.removeAttribute('data-open');
    if (ui) { ui.escBackdrop.classList.remove('open'); ui.esc.classList.remove('asking'); }
  }
  function closeAll() {
    panelOpen = false;
    stopBinding();
    if (ui) ui.backdrop.classList.remove('open');
    // nothing in the closed menu keeps the keyboard (a focused slider or box
    // there would take the arrow keys, or count as typing)
    try { const a = root && root.activeElement; if (a && a.blur) a.blur(); } catch (e) { /* ignore */ }
    if (host) host.removeAttribute('data-open');
    closeEsc();
    unmountGame();
    linksHome();
  }

  // Settings changed elsewhere (zoom shortcuts, Cmd+I / F3, the HUD editor).
  ipcRenderer.on('mmc:kc-state', (_e, s) => { if (kcPaint) kcPaint(s); });
  ipcRenderer.on('mmc:cfg', (_e, key, value) => {
    if (key === 'menuKey' && typeof value === 'string') { menuKey = value; paintKeyHints(); }
    if (!state) return;
    state[key] = value;
    if (key === 'themeOn') paintTheme();
    if (key === 'look') { lookChanged(); return; }
    if (key === 'zoom' && zoomCtl) zoomCtl.paint();
    for (const p of togglePainters) p();
    repaintCards();
  });

  // A theme went on or off (here, in the launcher or with a profile; 'look' is
  // sent last): every control is drawn again with the new colours. A closed
  // menu does that when it is opened next.
  function lookChanged() {
    if (!ui) return;
    if (!panelOpen) { lookStale = true; paintTheme(); return; }
    const sc = ui.lookPane.querySelector('.scroll'), y = sc ? sc.scrollTop : 0;
    state = ipcRenderer.sendSync('mmc:settings');
    rebuild();
    const now = ui.lookPane.querySelector('.scroll');
    if (now) now.scrollTop = y;
  }

  // The game's checkboxes changed (from a card, the GAME tab or the game's own menu).
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (ui && t && t.id && MODS.some((m) => m.gameInput === t.id)) repaintCards();
    // Keep hideGrid in step with the game's own grid switch: the client writes
    // hideGrid into the game's storage at every load, so without this a grid
    // turned on here (or in the game's menu) went off again after a reload.
    if (t && t.id === 'showGrid' && state && !!state.hideGrid === !!t.checked) set('hideGrid', !t.checked);
  }, true);
  // Social / Shop Layout / Keys clicked on a card: the game opened its popup,
  // which is shown in the GAME tab.
  (function watchPopup() {
    const p = document.getElementById('settingsPopup');
    if (!p) { setTimeout(watchPopup, 1000); return; }
    new MutationObserver(() => {
      if (panelOpen && !gs && p.style.display === 'block') showTab('game');
    }).observe(p, { attributes: true, attributeFilter: ['style'] });
  })();

  // ---- Players online (main menu only, next to the gear) ----
  let onlineCount = ipcRenderer.sendSync('mmc:online-get');
  function paintOnline() {
    if (!ui) return;
    const show = !inMatch && !PLAIN && Number.isFinite(onlineCount) && onlineCount > 0 && state.showOnlineCount !== false;
    ui.online.classList.toggle('show', show);
    if (show) ui.onlineText.textContent = onlineCount.toLocaleString('en-US') + ' playing on MooMoo Client';
  }
  ipcRenderer.on('mmc:online', (_e, n) => { onlineCount = n; paintOnline(); });

  ipcRenderer.on('mmc:toggle-settings', () => (panelOpen ? closeAll() : showPanel()));

  // ---- Match / lobby detection ----
  // The game hides its #mainMenu while you are playing.
  let inMatch = null;
  const isShown = (id) => {
    const n = document.getElementById(id);
    return !!n && n.style.display !== 'none' && getComputedStyle(n).display !== 'none';
  };
  setInterval(() => {
    const menu = document.getElementById('mainMenu');
    const now = !menu || getComputedStyle(menu).display === 'none';
    if (now !== inMatch) {
      inMatch = now;
      ipcRenderer.send('mmc:in-match', now);
      if (!now && escOpen) closeEsc();
    }
    if (ui) { ui.gear.classList.toggle('show', !now && !PLAIN); paintOnline(); }
    else if (!now && document.body && !PLAIN) ensure(); // show the gear on the main menu
  }, 500);

  // Would Escape mean something to the game right now? Then leave it alone.
  function gameWantsEscape(e) {
    if (isTextBox(e.target) || isTextBox(document.activeElement)) return true;
    if (gameCapturing()) return true;   // it cancels the key bind
    return ['chatHolder', 'storeMenu', 'allianceMenu', 'settingsPopup'].some(isShown);
  }

  const gameCapturing = () => !!document.querySelector('.keybindBtn.capturing');
  const gamePopupOpen = () => { const p = document.getElementById('settingsPopup'); return !!p && p.style.display === 'block'; };
  // Typing somewhere (game chat, a text box, the menu's search box)?
  // Menu Key tap while a text box has the focus (see the keydown handler).
  const MOD_KEY = /^(Shift|Control|Alt|Meta)(Left|Right)$/;
  let menuTap = false;
  let menuDown = false;   // the Menu Key is down (cleared on its key-up and when the window loses focus)
  // Cmd / Ctrl / Alt held with the Menu Key, not counting the Menu Key itself
  // (a Menu Key of Right Ctrl sets ctrlKey on its own key press).
  // Is this the Menu Key? Some Windows keyboards / key tools send Shift with a
  // blank code (no scan code): 'Right Shift' presses then came as code='' and
  // were ignored. A blank-code Shift counts as the Shift on the side it reports
  // (location 1 = left, 2 = right), or as the Menu Key if the side is unknown
  // (real Left Shift presses keep arriving as ShiftLeft).
  function isMenuKey(e) {
    if (!menuKey) return false;
    if (e.code === menuKey) return true;
    if (e.code || e.key !== 'Shift' || !/^Shift(Left|Right)$/.test(menuKey)) return false;
    if (e.location === 1) return menuKey === 'ShiftLeft';
    if (e.location === 2) return menuKey === 'ShiftRight';
    return true;
  }
  function otherMods(e) {
    const own = (MOD_KEY.exec(e.code) || [])[1] || (e.key === 'Shift' ? 'Shift' : undefined);
    return (e.metaKey && own !== 'Meta') || (e.ctrlKey && own !== 'Control') || (e.altKey && own !== 'Alt');
  }
  // Diagnostics: only Menu Key presses (never any other key), max 40 lines a minute.
  let mkLogN = 0, mkLogT = 0;
  function logMenuKey(type, e) {
    const now = Date.now();
    if (now - mkLogT > 60000) { mkLogT = now; mkLogN = 0; }
    if (++mkLogN > 40) return;
    const a = document.activeElement, r = root && root.activeElement;
    ipcRenderer.send('mmc:diag', 'menukey ' + type + ' code=' + e.code + ' key=' + e.key + ' kc=' + e.keyCode +
      ' loc=' + e.location + ' rep=' + (e.repeat ? 1 : 0) + ' mods=' + (e.ctrlKey ? 'c' : '') + (e.altKey ? 'a' : '') + (e.metaKey ? 'm' : '') + (e.shiftKey ? 's' : '') +
      ' comp=' + (e.isComposing ? 1 : 0) + ' typing=' + (typingIn(e) ? 1 : 0) + ' capt=' + (gameCapturing() ? 1 : 0) +
      ' tap=' + (menuTap ? 1 : 0) + ' bind=' + (binding ? 1 : 0) + ' open=' + (panelOpen ? 1 : 0) + (escOpen ? 'e' : '') +
      ' active=' + (a ? a.tagName + (a.id ? '#' + a.id : '') : '-') + (r ? ' shadow=' + r.tagName : '') +
      ' hidden=' + (document.hidden ? 1 : 0) + ' trusted=' + (e.isTrusted ? 1 : 0));
  }
  // Typing = a box that takes text, by the game's own rule: a text area, a
  // drop-down, an editable element, or an input that is not a checkbox,
  // radio, button, slider, colour or file picker. (Before 1.0.56 any focused
  // input counted: after clicking a card that is one of the game's own
  // checkboxes, or a slider, the Menu Key, toggle keys and zoom keys stopped
  // working until something else was clicked.)
  const NOT_TEXT = { checkbox: 1, radio: 1, button: 1, submit: 1, reset: 1, range: 1, color: 1, file: 1, image: 1 };
  function isTextBox(n) {
    if (!n || !n.tagName) return false;
    if (n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable) return true;
    return n.tagName === 'INPUT' && !NOT_TEXT[(n.type || 'text').toLowerCase()];
  }
  function typingIn(e) {
    const t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (isTextBox(t)) return true;
    if (isTextBox(document.activeElement)) return true;
    // the menu's own text boxes (search, profile names) are inside its closed shadow root
    return isTextBox(root && root.activeElement);
  }

  const onKeyDown = (e) => {
    // A key button left waiting when the menu closed never takes a key from
    // the game (it used to grab your next key, even the Menu Key).
    if (binding && !panelOpen) { const b = binding; binding = null; b.paint(); for (const c of bindChips) c.paint(); }
    // Recording a new Menu Key: the next key press is it (Escape cancels).
    if (binding) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const b = binding;
      binding = null;
      // a Shift without a key code (see isMenuKey): the side it reports, Right if none
      const code = e.code || (e.key === 'Shift' ? (e.location === 1 ? 'ShiftLeft' : 'ShiftRight') : '');
      if (b.onClear && (code === 'Backspace' || code === 'Delete')) b.onClear();
      else if (code !== 'Escape' && /^[A-Za-z0-9]{1,24}$/.test(code)) { if (b.onKey) b.onKey(code); else if (!menuKeyRefused(b, code)) setMenuKey(code); }
      else b.paint();
      if (b.classList.contains('kb')) for (const c of bindChips) c.paint();
      return;
    }
    // The Menu Key (Right Shift by default) opens / closes the menu.
    const isMenu = isMenuKey(e);
    if (isMenu || e.key === 'Shift') logMenuKey('down', e);
    if (!isMenu) menuTap = false;   // another key went down: Shift+letter is typing, not a tap
    // Windows, after a minimize / resize: the first auto-repeat of a held key
    // can arrive without repeat=true, which re-closed the menu ~0.3 s after it
    // opened. A Menu Key press only counts after the key has come back up.
    const menuHeld = isMenu && menuDown;
    if (isMenu) menuDown = true;
    if (isMenu && !e.repeat && !menuHeld && !otherMods(e) && !gameCapturing()) {
      if (!typingIn(e)) {
        menuTap = false;
        e.preventDefault();
        e.stopImmediatePropagation();
        if (panelOpen) closeAll(); else showPanel();
        return;
      }
      // In a text box (the name box on the main menu, chat, the menu's search):
      // a modifier Menu Key (Shift / Ctrl / Alt / Cmd) types nothing by itself,
      // so a tap of it alone still opens / closes the menu, on key-up.
      // Shift + letters for capitals never counts (the letter cancels the tap).
      if (MOD_KEY.test(menuKey)) menuTap = true;
    }
    // Zoom In / Zoom Out hotkeys (= and - by default, rebindable in the Zoom card).
    // (state is only read once the menu has been opened; until then the launch settings hold.)
    const zc = state || launchCfg || {};
    const zIn = zc.zoomInKey || 'Equal', zOut = zc.zoomOutKey || 'Minus';
    if (zc.zoomKeys !== false && (e.code === zIn || e.code === zOut) && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey &&
        !typingIn(e) && !gameCapturing()) {
      e.preventDefault();
      e.stopImmediatePropagation();
      ipcRenderer.send('mmc:zoom-step', e.code === zIn ? 1 : -1);
      return;
    }
    const open = panelOpen || escOpen;
    // Toggle keybinds (none by default; set in each switch's options).
    if (!open && !e.repeat && !e.metaKey && !e.ctrlKey && !e.altKey && !PLAIN && !typingIn(e) && !gameCapturing()) {
      const binds = curBinds();
      for (const id in binds) {
        if (binds[id] !== e.code) continue;
        if (runBind(id)) { e.preventDefault(); e.stopImmediatePropagation(); return; }
        break;
      }
    }
    if ((e.metaKey || e.ctrlKey) && e.key === ',') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (panelOpen) closeAll(); else showPanel();
      return;
    }
    if (e.key === 'Escape') {
      if (open) {
        // The game's own key-bind editor (GAME tab) uses Escape to cancel.
        if (gs && gs.card.contains(document.activeElement) && document.activeElement !== document.body) return;
        if (gs && (gameCapturing() || gamePopupOpen())) return;   // the game cancels the key bind / closes its popup
        e.preventDefault();
        e.stopImmediatePropagation();
        // Escape steps back: a Quit question -> the menu; options -> the cards; anything else -> close all
        if (escOpen && ui && ui.esc.classList.contains('asking')) { ui.esc.classList.remove('asking'); return; }
        if (panelOpen && openMod) { closeOptions(); return; }
        closeAll();
        return;
      }
      // Plain Mode has no gear on the main menu, so there Escape opens this
      // menu on the main menu as well as in a match: it is the way back to
      // client mode.
      if ((inMatch || PLAIN) && !gameWantsEscape(e)) {
        e.preventDefault();
        e.stopImmediatePropagation();
        showEsc();
      }
      return;
    }
    // Keep keys away from the game while a menu is open (but the GAME tab's
    // key binds need them).
    if (open && !gs) e.stopImmediatePropagation();
  };
  window.addEventListener('keydown', onKeyDown, true);
  // Key-up shouldn't reach the game either while a menu is open.
  const onKeyUp = (e) => {
    const isMenu = isMenuKey(e);
    if (isMenu || e.key === 'Shift') logMenuKey('up', e);
    if (isMenu) menuDown = false;
    if (menuTap && isMenu) {
      menuTap = false;
      if (!binding && !gameCapturing()) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (panelOpen) closeAll(); else showPanel();
        return;
      }
    }
    if ((panelOpen && !gs) || escOpen) e.stopImmediatePropagation();
  };
  window.addEventListener('keyup', onKeyUp, true);
  // Mouse buttons work as keys here too (mousekeys.js).
  const onMouseKey = require('./mousekey-listen');
  onMouseKey('down', onKeyDown);
  onMouseKey('up', onKeyUp);
  // The game is about to take a mouse button as a control: not one the mod menu already uses.
  onMouseKey('game', (e) => {
    if (binding) { e.preventDefault(); onKeyDown(e); return; }   // a key button of ours waits too: it is the newer one
    const code = e.code, used = code === menuKey ? 'the Menu Key' : Object.values(curBinds()).includes(code) ? 'one of your toggle keys' : keyTaken(code, 'game');
    if (!used || /^the game/.test(used)) return;
    e.preventDefault();
    ensure();
    flashBind(keyName(code) + ' is ' + used + ' in the mod menu: pick another', false);
  });
  // Toggle keys (and a Menu Key) that landed on a key the game needs: before
  // 1.0.56 a "+ KEY" button left waiting grabbed the next key you pressed, so
  // W, a number key or Space could end up switching a setting instead of
  // moving you. Those are cleared once the game's key binds can be read.
  setTimeout(function cleanBinds() {
    if (PLAIN) return;
    const binds = curBinds(), keep = {};
    let dropped = [];
    const vital = /^(Move |Attack|Auto Attack|Quick Food|Item \d|chat|moving)/;   // only keys you can't play without
    for (const [id, code] of Object.entries(binds)) { if (vital.test(gameKeyUse(code))) dropped.push(keyName(code)); else keep[id] = code; }
    if (dropped.length) {
      if (!state) state = ipcRenderer.sendSync('mmc:settings');
      set('keybinds', keep);
      ipcRenderer.send('mmc:diag', 'keybinds cleared on game keys: ' + dropped.join(' '));
    }
    if (vital.test(gameKeyUse(menuKey))) {
      if (!state) state = ipcRenderer.sendSync('mmc:settings');
      ipcRenderer.send('mmc:diag', 'menu key ' + menuKey + ' was a game key, back to Right Shift');
      setMenuKey('ShiftRight');
    }
  }, 4000);
  // A click (Shift + click selects text) or leaving the window cancels a Menu Key tap.
  window.addEventListener('mousedown', () => { menuTap = false; }, true);
  window.addEventListener('blur', () => { menuTap = false; menuDown = false; });
};
