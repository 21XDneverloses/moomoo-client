'use strict';
// Texture Packs: the page script (runs in the game page's own world from
// document start; preload.js hands it the active pack). The game's script
// asks it first through the hooks texpatch.js adds:
//   window.__mmcTexUrl(path)               image textures -> a blob: URL of your file
//   window.__mmcTexRes(type, biome, size)  trees / bushes / cacti / rocks / gold -> a canvas
//   window.__mmcTexItem(name, icon, size)  buildings and food -> a canvas
// Each answers null (the game draws its own) unless the pack replaces that
// texture. Changes come in as messages ({__mmc:'tex', files, all}) and apply
// live: the game's own "textures changed" function clears its image caches,
// the hotbar icons are drawn again.
// No browser or game function is wrapped; this only answers when asked.

module.exports = function texPage(init) {
  if (window.__mmcTexOn !== undefined) return;
  window.__mmcTexOn = true;
  const urls = Object.create(null);     // key -> blob: URL (image textures)
  const imgs = Object.create(null);     // key -> loaded <img> (world / items)
  const busted = Object.create(null);   // key -> n: put back this session ("./img/x?mmc=n", so the browser loads the game's file again)
  const sprites = new Map();            // cached canvases for the world / item hooks
  let drawnCount = 0, bypass = false, ids = 0, timer = 0;
  // world/<row[biome]>.png by resource type (0 tree, 1 bush, 2 rock, 3 gold); biome 0 grass, 1 snow, 2 desert
  const RES = [['tree', 'tree_snow', 'tree_desert'], ['bush', 'bush_snow', 'cactus'], ['rock', 'rock_snow', 'rock_desert'], ['gold', 'gold', 'gold']];
  // images the game's stylesheet uses (resource counters, kill counter)
  const CSS = { 'resources/food_ico.png': '#foodDisplay', 'resources/wood_ico.png': '#woodDisplay', 'resources/stone_ico.png': '#stoneDisplay',
    'resources/gold_ico.png': '#scoreDisplay', 'icons/skull.png': '#killCounter' };
  const isDrawn = (k) => /^(world|items)\//.test(k);

  window.__mmcTexUrl = function (path) {
    const u = urls[path];
    if (u) return u;
    const b = busted[path];
    return b ? './img/' + path + '?mmc=' + b : null;
  };
  function sprite(img, size, rot) {
    size = Math.max(1, Math.round(size));
    const k = img.__mmcId + '|' + size + '|' + (rot ? 1 : 0);
    let c = sprites.get(k);
    if (c) return c;
    c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.translate(size / 2, size / 2);
    if (rot) g.rotate(rot);
    const w0 = img.naturalWidth || img.width || 1, h0 = img.naturalHeight || img.height || 1;
    // any size of picture fits the game's own sprite size: whole, centred, shape kept
    const s = Math.min(size / w0, size / h0);
    let src = img, sw = w0, sh = h0;
    // a big shrink in one go looks rough: halve it step by step first
    const tw = w0 * s, th = h0 * s;
    while (sw / 2 >= tw && sh / 2 >= th && sw > 2 && sh > 2) {
      const h = document.createElement('canvas');
      h.width = Math.max(1, Math.round(sw / 2)); h.height = Math.max(1, Math.round(sh / 2));
      const hg = h.getContext('2d'); hg.imageSmoothingQuality = 'high';
      hg.drawImage(src, 0, 0, sw, sh, 0, 0, h.width, h.height);
      src = h; sw = h.width; sh = h.height;
    }
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(src, 0, 0, sw, sh, -w0 * s / 2, -h0 * s / 2, w0 * s, h0 * s);
    sprites.set(k, c);
    return c;
  }
  window.__mmcTexRes = function (type, biome, size) {
    if (!drawnCount || bypass) return null;
    const row = RES[type];
    if (!row) return null;
    let img = imgs['world/' + row[biome | 0] + '.png'];
    // _snow / _desert fall back to the plain one (a cactus is not a bush)
    if (!img && !(type === 1 && biome === 2)) img = imgs['world/' + row[0] + '.png'];
    return img ? sprite(img, size, 0) : null;
  };
  window.__mmcTexItem = function (name, icon, size) {
    if (!drawnCount || bypass) return null;
    const img = imgs['items/' + String(name).replace(/ /g, '_') + '.png'];
    // the game draws buildings turned a quarter in the world and upright on the hotbar
    return img ? sprite(img, size, icon ? 0 : Math.PI / 2) : null;
  };

  let style = null;
  function paintCss() {
    let s = '';
    for (const k in CSS) { const u = window.__mmcTexUrl(k); if (u) s += CSS[k] + '{background-image:url("' + u + '")!important}'; }
    if (!style && !s) return;
    if (!style) { style = document.createElement('style'); style.id = 'mmc-tex'; (document.head || document.documentElement).appendChild(style); }
    style.textContent = s;
  }
  const later = (u) => setTimeout(() => URL.revokeObjectURL(u), 15000);
  function drop(k) {
    if (urls[k]) { later(urls[k]); delete urls[k]; busted[k] = (busted[k] || 0) + 1; }
    if (imgs[k]) { later(imgs[k].src); delete imgs[k]; }
  }
  function refresh() {
    clearTimeout(timer);
    timer = 0;
    sprites.clear();
    drawnCount = Object.keys(imgs).length;
    paintCss();
    // the game's own "textures changed": clears its hat / weapon / animal image caches, reloads the crowns, redraws the shop
    try { if (window.__mmcTexReset) window.__mmcTexReset(); } catch (e) { /* game not ready yet */ }
    try { if (window.__mmcTexBar && document.getElementById('actionBarItem0')) window.__mmcTexBar(); } catch (e) { /* hotbar not built yet */ }
  }
  function apply(files, all) {
    if (all) { for (const k of Object.keys(urls)) if (!(files && files[k])) drop(k); for (const k of Object.keys(imgs)) if (!(files && files[k])) drop(k); }
    const waits = [];
    for (const k of Object.keys(files || {})) {
      const bytes = files[k];
      if (!bytes) { drop(k); continue; }
      const url = URL.createObjectURL(new Blob([bytes]));
      if (isDrawn(k)) {
        waits.push(new Promise((done) => {
          const img = new Image();
          img.onload = () => { const old = imgs[k]; if (old && old !== img) later(old.src); img.__mmcId = k + '#' + (++ids); imgs[k] = img; done(); };
          img.onerror = () => { URL.revokeObjectURL(url); done(); };
          img.src = url;
        }));
      } else {
        if (urls[k]) later(urls[k]);
        urls[k] = url;
      }
    }
    // one refresh for the whole change (images first, so nothing flickers back to the game's)
    Promise.all(waits).then(() => { if (!timer) timer = setTimeout(refresh, 0); });
  }

  // The game's own world / building pictures, for thumbnails and Export
  // Default Pack (only what the client draws itself; image files come from the server).
  function drawnDefaults() {
    const out = {};
    const f = window.__mmcTexFns && window.__mmcTexFns();
    if (!f) return out;
    bypass = true;
    try {
      if (f.res && f.cfg) {
        const C = f.cfg, ms = C.mapScale || 14400, top = C.snowBiomeTop || 2400;
        const ys = [ms / 2, top / 2, ms - top / 2];
        const scales = [C.treeScales, C.bushScales, C.rockScales, C.rockScales];
        const cache = f.resCache || {};
        // the game keeps every sprite it draws. One drawn here for Export must not stay
        // in its cache: the bush code reads the game's own render state (the object it
        // is drawing), so a bush drawn from here can come out the wrong size and, kept,
        // would show cut off in the world. Only what was already there stays.
        const had = new Set(Object.keys(cache));
        RES.forEach((row, type) => row.forEach((name, biome) => {
          const key = 'world/' + name + '.png';
          if (out[key] || (type === 3 && biome)) return;
          // the biggest one the game has drawn already, else draw one (some kinds need the game's state and are skipped)
          let best = null, bs = 0;
          for (const ck of Object.keys(cache)) { const p = ck.split('_'); if (+p[0] === type && +p[2] === biome && +p[1] > bs && cache[ck]) { bs = +p[1]; best = cache[ck]; } }
          // a bush (not the cactus) the game hasn't drawn yet: skipped, it needs the game's state
          if (!best && type === 1 && biome !== 2) return;
          if (!best) {
            const sc = scales[type], scale = Array.isArray(sc) && sc.length ? sc[sc.length - 1] : 90;
            try { best = f.res({ type, scale, x: ms / 2, y: ys[biome], sid: 1 }); } catch (e) { best = null; }
          }
          if (best && best.width) try { out[key] = best.toDataURL('image/png'); } catch (e) { /* skip */ }
        }));
        for (const ck of Object.keys(cache)) if (!had.has(ck)) delete cache[ck];
      }
      if (f.item && f.list) {
        const ic = f.itemCache || [], hadI = new Set(Object.keys(ic));
        for (const it of f.list) {
          if (!it || !it.name) continue;
          const key = 'items/' + String(it.name).replace(/ /g, '_') + '.png';
          if (out[key]) continue;
          try {
            const w = f.item(it, false);
            // stored upright (as on the hotbar): the world sprite turned back a quarter
            const c = document.createElement('canvas');
            c.width = c.height = w.width;
            const g = c.getContext('2d');
            g.translate(w.width / 2, w.width / 2);
            g.rotate(-Math.PI / 2);
            g.drawImage(w, -w.width / 2, -w.height / 2);
            out[key] = c.toDataURL('image/png');
          } catch (e) { /* skip */ }
        }
        for (const id of Object.keys(ic)) if (!hadI.has(id)) delete ic[id];
      }
    } finally { bypass = false; }
    return out;
  }

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d) return;
    if (d.__mmc === 'tex' && d.files && typeof d.files === 'object') apply(d.files, !!d.all);
    else if (d.__mmc === 'tex-defaults-req') window.postMessage({ __mmc: 'tex-defaults', id: d.id, images: drawnDefaults(), ready: !!window.__mmcTexFns }, '*');
  });
  if (init && init.files) apply(init.files, true);
};
