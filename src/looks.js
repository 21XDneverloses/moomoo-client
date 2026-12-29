'use strict';
// One-click themes (the THEMES tab in the game's menu, the launcher's Themes
// page). A theme is nothing but colours for settings that already exist: the
// panels, the ground, names, health bars, chat, damage numbers and the aim
// line. The app (main.js setLook) writes them like any other setting, so they
// apply live and keep working with profiles.
//   config.look        '' = no theme, or the id of the one that is on
//   config.lookBackup  your own values of LOOK_KEYS from before the first theme
// Switching from one theme to another keeps that first backup, so My Old Look
// always brings back what you had before any theme.
(function (root) {
  const LOOK_KEYS = ['themeOn', 'themePanel', 'themeOpacity', 'themeText', 'themeAccent', 'themeRadius',
    'mapColors', 'mapGrass', 'mapSnow', 'mapDesert', 'mapBank', 'mapRiver',
    'nameColors', 'nameSelfColor', 'nameTeamColor', 'nameEnemyColor',
    'chatColors', 'chatSelfColor', 'chatTribeColor', 'chatOtherColor',
    'hbarOn', 'hbarLength', 'hbarThick', 'hbarVertical', 'hbarLow',
    'hbarColors', 'hbarSelfColor', 'hbarTeamColor', 'hbarEnemyColor', 'hbarAnimalColor',
    'dmgColorMode', 'dmgColor', 'dmgHealColor', 'dmgTakenColor', 'aimColor', 'wxpColor'];

  // panel, opacity, text, accent, radius | grass, snow, desert, river bank, river | you, tribe, enemy, animal | aim line
  // The river has to stay clearly blue and the rest of the ground must not be:
  // River Reflections finds the water by its colour (visuals.js isWater).
  const T = (id, name, desc, p, map, who, aim) => ({ id, name, desc, panel: p[0], opacity: p[1], text: p[2], accent: p[3], radius: p[4], map, who, aim });
  const THEMES = [
    T('midnight', 'Midnight', 'Dark blue night, soft violet lights.', ['#12142a', 82, '#eef0ff', '#7c8cff', 10],
      ['#3d4a5c', '#8f96a6', '#6b6258', '#5c5548', '#2c4a86'], ['#a9b4ff', '#6fe0c0', '#ff7a7a', '#ffb86b'], '#eef0ff'),
    T('neon', 'Neon', 'Purple dark with bright pink.', ['#160a24', 82, '#f6e9ff', '#d64dff', 4],
      ['#2d2140', '#59476e', '#4a2f4f', '#6b2f6e', '#2a3fb8'], ['#f08bff', '#3df0e0', '#ff4d6d', '#ffd23d'], '#3df0e0'),
    T('ocean', 'Ocean', 'Sea green, sand and deep water.', ['#0c2230', 80, '#e8fbff', '#1fb5a8', 12],
      ['#6fb39a', '#dff1f2', '#e3d3a0', '#ecdcae', '#3f8fd0'], ['#a8fff4', '#8fc8ff', '#ff6b5e', '#ffc24d'], '#0c2230'),
    T('sakura', 'Sakura', 'Cherry blossom pink.', ['#2b1620', 78, '#fff0f5', '#f27aa8', 14],
      ['#e6c3cf', '#fff4f7', '#efd0b0', '#f2dcc4', '#8fb4e6'], ['#ffc2d8', '#9fe3a8', '#e8404f', '#f0a23c'], '#5a2238'),
    T('ember', 'Ember', 'Burnt orange and ash.', ['#24120c', 82, '#ffeee4', '#f2702e', 6],
      ['#8a6a3f', '#b9a9a0', '#b5713f', '#7a4a2c', '#3e5a8c'], ['#ffc08a', '#8fd6ff', '#ff4a3a', '#ffe04d'], '#ffeee4'),
    T('frost', 'Frost', 'A world under snow and ice.', ['#12202e', 78, '#f2faff', '#4fb4e8', 8],
      ['#c8dcde', '#f7fbff', '#d9d6c8', '#e6ebee', '#7fb2e5'], ['#bfe8ff', '#8df0b8', '#f0525f', '#e8a33d'], '#12202e'),
    T('gold', 'Black & Gold', 'Black panels with gold edges.', ['#0f0e0b', 86, '#fff6dc', '#d9a520', 2],
      ['#4a4a38', '#a8a397', '#8a6d34', '#6e5527', '#34466e'], ['#ffd866', '#8fd0ff', '#ff5a4a', '#e8e0c8'], '#ffd866'),
    T('forest', 'Forest', 'Calm greens and warm wood.', ['#14201a', 80, '#f0f8ea', '#5fae4a', 10],
      ['#7fa05a', '#e4ebe0', '#c2a468', '#a88c55', '#5b8fb5'], ['#c4f0a8', '#8fc8ff', '#e8543f', '#f0b04d'], '#14201a'),
  ];
  const themeOf = (id) => THEMES.find((t) => t.id === id) || null;

  // The settings a theme writes. mine: your own look (from before any theme).
  // The health bar colours are part of the Health Bar Size card: if you don't
  // use that card, it goes on at the game's own size.
  function valuesOf(id, mine) {
    const t = themeOf(id);
    if (!t) return null;
    const [grass, snow, desert, bank, river] = t.map, [self, team, enemy, animal] = t.who;
    return {
      themeOn: true, themePanel: t.panel, themeOpacity: t.opacity, themeText: t.text, themeAccent: t.accent, themeRadius: t.radius,
      mapColors: true, mapGrass: grass, mapSnow: snow, mapDesert: desert, mapBank: bank, mapRiver: river,
      nameColors: true, nameSelfColor: self, nameTeamColor: team, nameEnemyColor: enemy,
      chatColors: true, chatSelfColor: self, chatTribeColor: team, chatOtherColor: t.text,
      ...(mine && mine.hbarOn ? {} : { hbarOn: true, hbarLength: 100, hbarThick: 100, hbarVertical: false, hbarLow: false }),
      hbarColors: true, hbarSelfColor: self, hbarTeamColor: team, hbarEnemyColor: enemy, hbarAnimalColor: animal,
      dmgColorMode: 'fixed', dmgColor: t.text, dmgHealColor: team, dmgTakenColor: enemy, aimColor: t.aim, wxpColor: t.accent,
    };
  }
  const pick = (cfg) => { const o = {}; for (const k of LOOK_KEYS) if (cfg && cfg[k] !== undefined) o[k] = cfg[k]; return o; };
  // Your own look right now: the backup while a theme is on (a hole in it is
  // filled with the default), else the settings themselves.
  const mineOf = (cfg, defaults) => (cfg.look ? { ...pick(defaults), ...pick(cfg.lookBackup) } : pick(cfg));
  // Everything to write for "this theme" ('' = back to your own look), or null.
  // look comes last: the menus redraw on it.
  function change(id, cfg, defaults) {
    if (id === '' && !cfg.look) return null;
    const mine = mineOf(cfg, defaults);
    if (id === '') return { ...mine, lookBackup: {}, look: '' };
    const v = valuesOf(id, mine);
    return v && { ...v, lookBackup: mine, look: id };
  }
  // A profile's settings, filled up for a switch: one saved before themes
  // existed knows nothing of them, and must not keep the theme of the last one.
  function forProfile(vals, cfg, defaults) {
    const { lookBackup = {}, look = '', ...rest } = vals || {};
    return { ...(cfg.look ? mineOf(cfg, defaults) : {}), ...rest, lookBackup, look };
  }

  const api = { LOOK_KEYS, THEMES, themeOf, valuesOf, pick, mineOf, change, forProfile };
  if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.mmcLooks = api;
})(typeof window !== 'undefined' ? window : globalThis);
