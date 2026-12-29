'use strict';

// Dark theme (THEME section in Client Settings > SETTINGS). Runs in the page
// (serialized into the main world, so it must not use anything from outside
// its own body). CSS only: one <style> element driven by CSS custom
// properties on <html>, rebuilt when a theme setting changes. It never touches
// the game's scripts or its canvas world; it only restyles the game's own
// page HUD (leaderboard, resource / kill counters, buttons, minimap box, age
// text + XP bar, action bar, ping / FPS / CPS boxes, chat, shop and clan
// lists) and the client's own overlays (Stats box, Ping / Updates readout,
// Keystrokes, HUD editor bar). The mod menu and the Escape menu live in a
// shadow root: they read the same custom properties (they inherit into it)
// and switch with their own class (settings-ui.js).
//
// Off: the style element is disabled and the <html> class removed, so the page
// is exactly as without it.

module.exports = function themePage(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.theme');
  if (window[KEY]) return;
  window[KEY] = true;

  const DEF = { themeOn: true, themePanel: '#141418', themeOpacity: 75, themeText: '#ffffff', themeAccent: '#7ee559', themeRadius: 8, look: '' };
  const cfg = {};
  for (const k of Object.keys(DEF)) cfg[k] = initial[k] === undefined ? DEF[k] : initial[k];

  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(String(v)) ? String(v).toLowerCase() : d);
  const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const num = (v, lo, hi, d) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : d; };

  function vars() {
    const [r, g, b] = rgb(hex(cfg.themePanel, DEF.themePanel));
    const a = num(cfg.themeOpacity, 0, 100, DEF.themeOpacity) / 100;
    const [hr, hg, hb] = [r, g, b].map((c) => Math.min(255, c + 28));
    const rad = Math.round(num(cfg.themeRadius, 0, 16, DEF.themeRadius));
    return `html.mmc-theme{
      --mmc-panel:rgba(${r},${g},${b},${a.toFixed(2)});
      --mmc-panel-hover:rgba(${hr},${hg},${hb},${Math.min(1, a + 0.08).toFixed(2)});
      --mmc-panel-strong:rgba(${r},${g},${b},${Math.max(a, 0.9).toFixed(2)});
      --mmc-text:${hex(cfg.themeText, DEF.themeText)};
      --mmc-text-dim:color-mix(in srgb, var(--mmc-text) 62%, transparent);
      --mmc-accent:${hex(cfg.themeAccent, DEF.themeAccent)};
      --mmc-accent-dark:color-mix(in srgb, var(--mmc-accent) 76%, #000);
      --mmc-radius:${rad}px;
    }`;
  }

  // Every rule starts with html.mmc-theme, so it outranks the game's own
  // single-id rules without !important. The few !important ones are only for
  // the client's overlays that are styled inline. Transparent Shop (its rules
  // are !important) still wins over the panel colour on the hat shop.
  const T = 'html.mmc-theme ';
  const RULES = `
  ${T}#leaderboard, ${T}#killCounter, ${T}.resourceDisplay, ${T}.uiElement,
  ${T}#mapDisplay, ${T}#ageBar, ${T}#pingDisplay, ${T}#fpsDisplay, ${T}#cpsDisplay,
  ${T}#chatBox, ${T}.chatToast, ${T}#storeHolder, ${T}#allianceHolder, ${T}.storeTab {
    background-color: var(--mmc-panel); color: var(--mmc-text); border-radius: var(--mmc-radius);
  }
  ${T}.actionBarItem:not(.skillItem) { background-color: var(--mmc-panel); border-radius: var(--mmc-radius); }
  ${T}.actionBarItem.skillItem { border-radius: var(--mmc-radius); }
  ${T}.actionBarItem:not(.skillItem):hover, ${T}.gameButton:hover, ${T}.storeTab:hover { background-color: var(--mmc-panel-hover); }
  ${T}#leaderboardData, ${T}.leaderboardItem, ${T}.leaderScore, ${T}#netStats,
  ${T}.storeItem, ${T}.allianceItem, ${T}#upgradeCounter { color: var(--mmc-text); }
  ${T}#ageText { color: var(--mmc-text); }
  ${T}#ageBar { border-radius: calc(var(--mmc-radius) * .75); }
  ${T}#ageBarBody { background-color: var(--mmc-accent); border-radius: calc(var(--mmc-radius) * .4); }
  ${T}#chatBox::placeholder { color: var(--mmc-text-dim); }
  ${T}.storeItem:hover { background-color: rgba(255,255,255,.08); }

  /* the client's own overlays */
  ${T}#mmc-stats, ${T}#mmc-net-hud {
    background: var(--mmc-panel) !important; color: var(--mmc-text) !important; border-radius: var(--mmc-radius) !important;
  }
  ${T}#mmc-stats > div:first-child { color: var(--mmc-accent) !important; }
  ${T}.mmks .panel, ${T}.mmks-w.float { background: var(--mmc-panel); border-radius: var(--mmc-radius); }
  ${T}#mmks, ${T}.mmks-w.float { color: color-mix(in srgb, var(--mmc-text) 85%, transparent); }
  ${T}.mmks .nums, ${T}.mmks-w.nums { color: var(--mmc-accent); }
  ${T}#mmc-hud-editor .bar { background: var(--mmc-panel-strong); color: var(--mmc-text); border-radius: var(--mmc-radius); }
  ${T}#mmc-hud-editor .bar span { color: var(--mmc-text-dim); }
  ${T}#mmc-hud-editor button.go { background: var(--mmc-accent); }
  ${T}#mmc-hud-editor .fr:hover, ${T}#mmc-hud-editor .fr.act { border-color: var(--mmc-accent); }
  /* the game's switches shown as bars in the mod menu (they live in the page) */
  ${T}#mmc-settings-host > .mmc-gbar:not(.off) { background: var(--mmc-accent); box-shadow: inset 0 -4px 0 var(--mmc-accent-dark); }
  `;

  // With a one-click theme (looks.js) the main menu's own title and buttons follow it too.
  const L = 'html.mmc-theme.mmc-look.mmc-menu ';
  const LOOK = `
  ${L}#gameName { color: color-mix(in srgb, var(--mmc-accent) 45%, #fff) !important; }
  ${L}#menuDialog::after { background: var(--mmc-accent); box-shadow: inset 0 -3px 0 var(--mmc-accent-dark), 0 3px 0 rgba(0,0,0,.15); }
  ${L}#enterGame { background-color: var(--mmc-accent) !important; }
  `;

  const style = document.createElement('style');
  style.id = 'mmc-theme';
  const paint = () => {
    style.textContent = vars() + RULES + LOOK;
    style.disabled = !cfg.themeOn;
    if (document.documentElement) document.documentElement.classList.toggle('mmc-theme', !!cfg.themeOn);
    if (document.documentElement) document.documentElement.classList.toggle('mmc-look', !!cfg.themeOn && !!cfg.look);
  };
  const mount = () => {
    (document.head || document.documentElement).appendChild(style);
    paint();
  };
  if (document.documentElement) mount(); else document.addEventListener('DOMContentLoaded', mount, { once: true });
  // The page may replace <head> children while loading: keep the style last-ish and present.
  document.addEventListener('DOMContentLoaded', () => { if (!style.isConnected) mount(); else paint(); }, { once: true });

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__mmc !== 'cfg' || !(e.data.key in DEF)) return;
    cfg[e.data.key] = e.data.value;
    paint();
  });
};
