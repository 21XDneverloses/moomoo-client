'use strict';
// Texture Packs: every texture the client can swap, by category.
//
// Image textures are the game's own files under moomoo.io/img/ (the same
// folders and names moomoo's own dev texture pack manager uses, so a pack
// zipped for dev.moomoo.io works here too). World and Buildings are drawn by
// the game's code (no file on the server): the client gives them a file name
// of its own (world/tree.png, items/spikes.png ...).
//
// Shared by the main process, the in-game menu and the launcher page (plain
// script there: window.MMC_TEX_CATALOG).
(function (root) {
  const hats = [0, 1, 2, 4, 5, 6, 7, 8, 9, 10, 11, '11_p', '11_top', 12, 13, 14, '14_p', '14_top', 15, 16, 17, 18, 19, 20, 21, 22, 23, 24,
    26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44, 45, 46, 47, 48, 49, 50, 51, 52, 53, '53_p', '53_top',
    54, 55, 56, 57, 58, 59, 60, 61].map((h) => 'hats/hat_' + h + '.png');
  const acc = [];
  for (let i = 1; i <= 21; i++) acc.push('accessories/access_' + i + '.png');
  // weapons with the gold / diamond / ruby / emerald (_g _d _r _e) skins
  const skinned = ['axe_1', 'bat_1', 'bow_1', 'crossbow_1', 'crossbow_2', 'dagger_1', 'grab_1', 'great_axe_1', 'great_hammer_1', 'hammer_1',
    'musket_1', 'samurai_1', 'shield_1', 'spear_1', 'stick_1', 'sword_1'];
  const weapons = [];
  for (const w of skinned) for (const s of ['', '_g', '_d', '_r', '_e']) weapons.push('weapons/' + w + s + '.png');
  for (const w of ['morningstar_1', 'shield_2', 'shotgun_1', 'arrow_1', 'arrow_2', 'arrow_3', 'bullet_1']) weapons.push('weapons/' + w + '.png');
  const animals = ['cow_1', 'pig_1', 'sheep_1', 'bull_1', 'bull_2', 'wolf_1', 'wolf_2', 'chicken_1', 'duck_1', 'fish_1', 'crab_1', 'boar_1',
    'yeti_1', 'enemy', 'sid', 'vince', 'crate_1'].map((a) => 'animals/' + a + '.png');
  const icons = ['crown', 'crown_gold', 'crown_silver', 'crown_bronze', 'skull', 'skull_crown_gold', 'skull_crown_silver', 'skull_crown_bronze', 'sword']
    .map((a) => 'icons/' + a + '.png');
  const hud = ['food_ico', 'wood_ico', 'stone_ico', 'gold_ico'].map((a) => 'resources/' + a + '.png');
  // drawn by the game: resources by biome (snow = top of the map, desert = bottom)
  const world = ['tree', 'tree_snow', 'tree_desert', 'bush', 'bush_snow', 'cactus', 'rock', 'rock_snow', 'rock_desert', 'gold']
    .map((a) => 'world/' + a + '.png');
  // drawn by the game: everything you can place or eat (item names with _ for spaces)
  const ITEM_NAMES = ['apple', 'cookie', 'cheese', 'wood wall', 'stone wall', 'castle wall', 'spikes', 'greater spikes', 'poison spikes',
    'spinning spikes', 'windmill', 'faster windmill', 'power mill', 'mine', 'sapling', 'pit trap', 'boost pad', 'turret', 'platform',
    'healing pad', 'spawn pad', 'blocker', 'teleporter'];
  const items = ITEM_NAMES.map((n) => 'items/' + n.replace(/ /g, '_') + '.png');

  const CATEGORIES = [
    { id: 'hats', label: 'Hats', keys: hats },
    { id: 'accessories', label: 'Accessories', keys: acc },
    { id: 'weapons', label: 'Weapons', keys: weapons },
    { id: 'world', label: 'World', keys: world, drawn: true, note: 'Trees, bushes, cacti, rocks and gold. _snow = the snow at the top of the map, _desert = the desert at the bottom; without one the plain texture is used there too.' },
    { id: 'items', label: 'Buildings & Food', keys: items, drawn: true, note: 'Draw them the way they look on your hotbar; in the world the game turns them like its own.' },
    { id: 'animals', label: 'Animals', keys: animals },
    { id: 'icons', label: 'Icons', keys: icons },
    { id: 'resources', label: 'HUD', keys: hud },
  ];
  const ALL = [].concat(...CATEGORIES.map((c) => c.keys));
  const KNOWN = new Set(ALL);
  const FOLDERS = CATEGORIES.map((c) => c.id);
  const EXT = /\.(png|jpe?g|webp|gif)$/i;
  // a texture this list doesn't have yet (a new hat after a game update): same folders, simple names
  const LOOKS_OK = new RegExp('^(' + FOLDERS.join('|') + ')/[a-z0-9_]{1,40}\\.(png|jpe?g|webp|gif)$');
  const drawn = (key) => /^(world|items)\//.test(key);

  // A file name from a zip / folder / drop -> the texture it replaces, or null.
  // Like moomoo's dev manager: the last folder + the file name ("img/hats/hat_7.png",
  // "My Pack/hats/hat_7.png"), or a file name only one texture has. A .jpg / .webp
  // for a .png texture counts too.
  function keyFor(name) {
    const parts = String(name || '').replace(/\\/g, '/').split('/').filter(Boolean);
    if (!parts.length) return null;
    const file = parts[parts.length - 1].toLowerCase();
    if (!EXT.test(file) || file.startsWith('.')) return null;
    const stem = file.replace(EXT, '');
    if (parts.length >= 2) {
      const two = parts[parts.length - 2].toLowerCase() + '/' + file;
      if (KNOWN.has(two)) return two;
      const asPng = parts[parts.length - 2].toLowerCase() + '/' + stem + '.png';
      if (KNOWN.has(asPng)) return asPng;
      if (LOOKS_OK.test(two)) return two;
    }
    const one = ALL.filter((k) => k.split('/')[1] === stem + '.png');
    return one.length === 1 ? one[0] : null;
  }
  const validKey = (key) => typeof key === 'string' && (KNOWN.has(key) || LOOKS_OK.test(key));
  const label = (key) => String(key).split('/').pop().replace(EXT, '').replace(/_/g, ' ');

  const api = { CATEGORIES, ALL, ITEM_NAMES, keyFor, validKey, drawn, label, EXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MMC_TEX_CATALOG = api;
})(typeof window !== 'undefined' ? window : this);
