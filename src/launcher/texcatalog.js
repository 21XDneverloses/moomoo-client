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
  // Names from the game's own shop list (in shop order); hats with no shop entry come last.
  const HAT_NAMES = { 45: 'Shame!', 51: 'Moo Cap', 50: 'Apple Cap', 28: 'Moo Head', 29: 'Pig Head', 30: 'Fluff Head', 36: 'Pandou Head',
    37: 'Bear Head', 38: 'Monkey Head', 44: 'Polar Head', 35: 'Fez Hat', 42: 'Enigma Hat', 43: 'Blitz Hat', 49: 'Bob XIII Hat', 57: 'Pumpkin',
    8: 'Bummle Hat', 2: 'Straw Hat', 15: 'Winter Cap', 5: 'Cowboy Hat', 4: 'Ranger Hat', 18: 'Explorer Hat', 31: 'Flipper Hat',
    1: 'Marksman Cap', 10: 'Bush Gear', 48: 'Halo', 6: 'Soldier Helmet', 59: 'Scout Hat', 23: 'Anti Venom Gear', 13: 'Medic Gear',
    9: 'Miners Helmet', 32: 'Musketeer Hat', 7: 'Bull Helmet', 22: 'Emp Helmet', 12: 'Booster Hat', 26: 'Barbarian Armor', 60: 'Frost Helm',
    61: 'Crab Shell', 21: 'Plague Mask', 46: 'Bull Mask', 14: 'Windmill Hat', 11: 'Spike Gear', 53: 'Turret Gear', 20: 'Samurai Armor',
    58: 'Dark Knight', 27: 'Scavenger Gear', 40: 'Tank Gear', 52: 'Thief Gear', 55: 'Bloodthirster', 56: 'Assassin Gear' };
  const ACC_NAMES = { 12: 'Snowball', 9: 'Tree Cape', 10: 'Stone Cape', 3: 'Cookie Cape', 8: 'Cow Cape', 11: 'Monkey Tail', 17: 'Apple Basket',
    6: 'Winter Cape', 4: 'Skull Cape', 5: 'Dash Cape', 2: 'Dragon Cape', 1: 'Super Cape', 7: 'Troll Cape', 14: 'Thorns', 15: 'Blockades',
    20: 'Devils Tail', 16: 'Sawblade', 13: 'Angel Wings', 19: 'Shadow Wings', 18: 'Blood Wings', 21: 'Corrupt X Wings' };
  const WEAPON_NAMES = { hammer_1: 'Tool Hammer', axe_1: 'Hand Axe', great_axe_1: 'Great Axe', sword_1: 'Short Sword', samurai_1: 'Katana',
    spear_1: 'Polearm', bat_1: 'Bat', dagger_1: 'Daggers', stick_1: 'Stick', bow_1: 'Hunting Bow', great_hammer_1: 'Great Hammer',
    shield_1: 'Wooden Shield', crossbow_1: 'Crossbow', crossbow_2: 'Repeater Crossbow', grab_1: 'McGrabby', musket_1: 'Musket',
    arrow_1: 'Arrow', bullet_1: 'Bullet' };
  const SKINS = { _g: 'Gold', _d: 'Diamond', _r: 'Ruby', _e: 'Emerald' };
  // only hats the game has (files on the server with no hat in the game are left out)
  const hatIds = [1, 2, 4, 5, 6, 7, 8, 9, 10, 11, '11_p', '11_top', 12, 13, 14, '14_p', '14_top', 15, 18, 20, 21, 22, 23,
    26, 27, 28, 29, 30, 31, 32, 35, 36, 37, 38, 40, 42, 43, 44, 45, 46, 48, 49, 50, 51, 52, 53, '53_p', '53_top',
    55, 56, 57, 58, 59, 60, 61];
  const shopOrder = [45, 51, 50, 28, 29, 30, 36, 37, 38, 44, 35, 42, 43, 49, 57, 8, 2, 15, 5, 4, 18, 31, 1, 10, 48, 6, 59, 23, 13, 9, 32, 7,
    22, 12, 26, 60, 61, 21, 46, 14, 11, 53, 20, 58, 27, 40, 52, 55, 56]; // the shop's order (object keys would sort by number)
  const hatRank = (h) => { const i = shopOrder.indexOf(parseInt(h, 10)); return i < 0 ? 1000 + parseInt(h, 10) : i; };
  const hats = hatIds.slice().sort((a, b) => hatRank(a) - hatRank(b) || String(a).length - String(b).length)
    .map((h) => 'hats/hat_' + h + '.png');
  const accIds = [12, 9, 10, 3, 8, 11, 17, 6, 4, 5, 2, 1, 7, 14, 15, 20, 16, 13, 19, 18, 21];
  for (let i = 1; i <= 21; i++) if (!accIds.includes(i)) accIds.push(i);
  const acc = accIds.map((i) => 'accessories/access_' + i + '.png');
  // weapons with the gold / diamond / ruby / emerald (_g _d _r _e) skins
  const skinned = ['axe_1', 'bat_1', 'bow_1', 'crossbow_1', 'crossbow_2', 'dagger_1', 'grab_1', 'great_axe_1', 'great_hammer_1', 'hammer_1',
    'musket_1', 'samurai_1', 'shield_1', 'spear_1', 'stick_1', 'sword_1'];
  const weapons = [];
  for (const w of skinned) for (const s of ['', '_g', '_d', '_r', '_e']) weapons.push('weapons/' + w + s + '.png');
  for (const w of ['arrow_1', 'bullet_1']) weapons.push('weapons/' + w + '.png');
  // the game's own names (its kill list); files it has no name for are left out
  const ANIMAL_NAMES = { cow_1: 'Cow', pig_1: 'Pig', sheep_1: 'Sheep', bull_2: 'Bull', bull_1: 'Bully', wolf_1: 'Wolf', wolf_2: 'MOOFIE',
    duck_1: 'Duck', boar_1: 'Boar', yeti_1: 'Yeti', crab_1: 'Crab King', enemy: 'MOOSTAFA', crate_1: 'Treasure' };
  const animals = Object.keys(ANIMAL_NAMES).map((a) => 'animals/' + a + '.png');
  const icons = ['crown', 'crown_gold', 'crown_silver', 'crown_bronze', 'skull', 'skull_crown_gold', 'skull_crown_silver', 'skull_crown_bronze']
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
  const plain = (key) => String(key).split('/').pop().replace(EXT, '').replace(/_/g, ' ');
  // The game's own name ("Bush Gear", "Katana (Gold)"), else the file name.
  // hat_N_top = the part drawn on top (spins with you), hat_N_p = the shop/menu picture.
  const label = (key) => {
    const k = String(key), f = k.split('/').pop().replace(EXT, '');
    let m = /^hats\/hat_(\d+)(_p|_top)?$/.exec(k.replace(EXT, ''));
    if (m) return (HAT_NAMES[m[1]] || 'Hat ' + m[1]) + (m[2] === '_top' ? ' (top)' : m[2] === '_p' ? ' (shop icon)' : '');
    m = /^accessories\/access_(\d+)$/.exec(k.replace(EXT, ''));
    if (m) return ACC_NAMES[m[1]] || 'Accessory ' + m[1];
    if (k.startsWith('weapons/')) {
      const sk = /(_[gdre])$/.exec(f), base = sk ? f.slice(0, -2) : f;
      if (WEAPON_NAMES[base]) return WEAPON_NAMES[base] + (sk ? ' (' + SKINS[sk[1]] + ')' : '');
    }
    if (k.startsWith('animals/') && ANIMAL_NAMES[f]) return ANIMAL_NAMES[f];
    if (OTHER_NAMES[k]) return OTHER_NAMES[k];
    const t = plain(k);
    return t.charAt(0).toUpperCase() + t.slice(1);
  };

  const OTHER_NAMES = { 'world/tree_snow.png': 'Tree (snow)', 'world/tree_desert.png': 'Tree (desert)', 'world/bush_snow.png': 'Bush (snow)',
    'world/rock_snow.png': 'Rock (snow)', 'world/rock_desert.png': 'Rock (desert)', 'icons/crown.png': 'Crown',
    'icons/crown_gold.png': 'Crown (First)', 'icons/crown_silver.png': 'Crown (Second)', 'icons/crown_bronze.png': 'Crown (Third)',
    'icons/skull_crown_gold.png': 'Skull Crown (First)', 'icons/skull_crown_silver.png': 'Skull Crown (Second)',
    'icons/skull_crown_bronze.png': 'Skull Crown (Third)', 'resources/food_ico.png': 'Food', 'resources/wood_ico.png': 'Wood',
    'resources/stone_ico.png': 'Stone', 'resources/gold_ico.png': 'Gold' };
  const LABELS = {};
  for (const k of ALL) LABELS[k] = label(k);
  const api = { CATEGORIES, ALL, ITEM_NAMES, LABELS, keyFor, validKey, drawn, label, EXT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.MMC_TEX_CATALOG = api;
})(typeof window !== 'undefined' ? window : this);
