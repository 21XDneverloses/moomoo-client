'use strict';
// SHOP modules, from the user's "MooMoo.io Invisible Hat Shop v8.4" userscript.
// Each part is its own live client setting (SHOP section):
//   shopClear         transparent shop (no background / borders)
//   shopHide          hide the whole shop: you can't see it (or the item info box, top left, while it is
//                     open), but it still opens, scrolls, and takes clicks as usual
//   shopNoNames       hide hat names (images, prices and buttons stay)
//   shopNoCut         No Cut-Off Hats (1.0.55): the list's height is fitted to whole rows of hats
//                     and every scroll (wheel, scroll bar, its arrows) stops on a row, so no hat is
//                     ever cut by the list's top or bottom edge, at every Scroll Speed. A hat left
//                     partly in view (only while the scroll bar is being dragged) is hidden and
//                     takes no clicks.
//   shopRows          Hats Shown: 0 = as many whole rows as the game's box holds, 1-8 = that many
//                     (fits the list like No Cut-Off Hats).
//   shopPages         4-Hat Pages (back in 1.0.59): exactly 4 hats, one page of 4 per wheel step,
//                     no scroll bar, hats of other pages hidden. Wins over Scroll Speed, No Cut-Off
//                     Hats and Hats Shown while on.
//   1.0.59: the list is refitted in the same frame as any change (the game rebuilding it, a hat
//   picture loading, a name changing), never a frame later, so a cut hat never flashes and the
//   list never jumps between two sizes; after the game rebuilds the same list it keeps its place.
//   The shop's scroll bar is hidden with Transparent Shop. Otherwise it works with every setting:
//   with Click-Through / Right-Click Through the list takes no mouse, so while the mouse is on the
//   bar (or dragging it) the list takes the mouse again, and only the bar.
//   shopClickThrough  off (default): the shop works as in the game.
//                     on (as in the Invisible Hat Shop script): a left click on a hat you own equips it (no hit),
//                     Buy still buys (no hit); a left click anywhere on the hat you are wearing (Unequip button
//                     included), or between hats, goes to the game.
//                     Aim never turns while the mouse is over the shop (Lock Aim, always on as in the script;
//                     shopAimLock is not read).
//   shopRightThrough  while Click-Through is off: right-clicks go through the shop to the game as if it were
//                     closed (left clicks still use the shop's hats and buttons)
//   shopMiddleUnequip middle-click the equipped hat / accessory (anywhere on its card) to unequip it; while on,
//                     this is the only way: a left click on the Unequip button does nothing
//   shopEmptyOff      a left click on empty space in the shop (between hats, or the card of the one you wear)
//                     takes it off: 'acc' = accessories only, 'both' = hats too, 'none' = off (as the game)
//   shopScrollAnywhere while the shop is open, the mouse wheel scrolls it wherever the mouse is
//                     (off: only with the mouse over the shop, as before)
//   shopScrollLines   Scroll Speed: rows of hats per mouse-wheel step (1-10, default 4). Every wheel step
//                     moves exactly that many rows, instantly (no smooth scroll), whatever the other shop
//                     settings are; 4-Hat Pages turns pages instead
//   shopZoom          Shop Size: 50-200 % (default 100), CSS zoom on the shop only, so the
//                     hats, buttons and the space it takes all scale (the Zoom card zooms the page)
//   shopMods          master switch (the Shop card in the mod menu): off = none of the above, sub-settings kept
// CSS / DOM only. The only thing that can reach the server is what the game's
// own Buy / Equip / Unequip button sends: we call that button's own onclick with the
// user's real (trusted) mouse event. The game wraps onclick in its trusted-event
// check, so it must be the real event: a synthetic one does nothing and is
// counted by the game as an untrusted event.
module.exports = function shopModules(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.shop');
  if (window[KEY]) return;
  window[KEY] = true;
  const cfg = Object.assign({}, initial);
  let holder = null, observer = null, updating = false, lastStep = -Infinity;
  let fit = null;        // while the list is fitted to whole rows: { snaps: [scrollTop of each stop], pages: [[top, end)] (4-Hat Pages) }
  let page = 0;          // 4-Hat Pages: the page shown
  let lastTop = 0, lastSig = '';   // where the list was, and which list it was (kept when the game rebuilds it)
  const PAGE = 4;
  // Every row is kept at least as tall as the tallest hat seen in this list
  // (rowMin, CSS px): when the game rebuilds the list its pictures arrive a
  // moment later, and rows that shrink for those frames made the fitted
  // list jump smaller and back. Equal rows also make every stop exact.
  let rowMin = 0;
  const rowStyle = document.createElement('style');
  function paintRowMin() {
    rowStyle.textContent = rowMin > 0 && wantFit() ? `#storeHolder.mm-fit .storeItem{box-sizing:border-box!important;min-height:${rowMin}px!important}` : '';
    if (!rowStyle.isConnected && (document.head || document.documentElement)) (document.head || document.documentElement).appendChild(rowStyle);
  }
  let barHot = false, barDrag = false;
  const STEP_GAP = 35;   // ms: one step (rows) per wheel event, at most one per 35 ms (a trackpad sends dozens a second)

  const style = document.createElement('style');
  const CSS = {
    // Always (while the Shop card is on): the shop never smooth-scrolls.
    shopMods: `#storeHolder{scroll-behavior:auto!important}
      #storeHolder .storeItem.mm-cut{opacity:0!important;pointer-events:none!important}`,
    // No scroll bar (Transparent Shop).
    noBar: `#storeHolder{scrollbar-width:none!important}#storeHolder::-webkit-scrollbar{display:none!important}`,
    // The fitted list keeps the scroll bar's room whether or not the bar
    // shows, so the hats never change width (and height) when it comes and goes.
    shopClear: `#storeMenu,#storeHolder{background:transparent!important;background-image:none!important;border:none!important;outline:none!important;box-shadow:none!important}
      #storeHolder .storeItem{background:transparent!important;background-image:none!important;border:none!important;outline:none!important;box-shadow:none!important}`,
    // Hide Shop Completely: invisible, but it still works (opacity, not
    // visibility, so its clicks and wheel behave exactly as when it shows).
    // The item info box (top left) is only hidden while the shop is open:
    // it is also the one the item bar uses.
    shopHide: `#storeMenu,#storeMenu *{opacity:0!important}
      body:has(#storeMenu[style*="block"]) #itemInfoHolder{display:none!important}`,
    shopNoNames: `#storeHolder .storeItem>span:not(.itemPrice){visibility:hidden!important}
      #storeHolder .hatPreview,#storeHolder .storeItem img{visibility:visible!important;opacity:1!important}`,
    // Fitted list (No Cut-Off Hats / Hats Shown): its height and bottom
    // padding are set inline.
    fitted: `#storeHolder.mm-fit{overscroll-behavior:contain!important;scrollbar-gutter:stable!important;overflow-x:hidden!important}`,
    // See-through shop (Click-Through or Right-Click Through): the game's CSS
    // gives #storeHolder pointer-events:all and the cards fill it, so the
    // whole list, buttons included, is made see-through and left clicks are
    // handed to the shop in the mousedown handler below.
    seeThrough: `#storeMenu,#storeHolder,#storeHolder *{pointer-events:none!important}`,
    // The mouse is on the scroll bar (or dragging it): the list takes the
    // mouse again so the bar works; its hats stay see-through.
    barHot: `#storeMenu #storeHolder.mm-bar-hot{pointer-events:auto!important}`,
    // Click-Through, exactly as in the Invisible Hat Shop script: CSS only.
    // Hats keep taking clicks (the game's own card / button handlers equip
    // and buy), while the gaps, the hat you are wearing and other pages let
    // clicks through to the game.
    clickThrough: `#storeMenu,#storeHolder{pointer-events:none!important}
      #storeHolder .storeItem{pointer-events:auto!important}
      #storeHolder .storeItem.mm-equipped-hat,#storeHolder .storeItem.mm-equipped-hat *,#storeHolder .storeItem.mm-cut{pointer-events:none!important}`,
  };
  const on = (k) => cfg.shopMods !== false && !!cfg[k];
  const shopZoom = () => { const n = Math.round(Number(cfg.shopZoom)); return Number.isFinite(n) ? Math.max(50, Math.min(200, n)) : 100; };
  function paintCss() {
    const pick = { shopMods: () => cfg.shopMods !== false, seeThrough: rightOnly, clickThrough: () => on('shopClickThrough'),
      noBar: () => on('shopClear') || paged(), fitted: wantFit, barHot: () => cfg.shopMods !== false };
    const z = shopZoom();
    style.textContent = Object.keys(CSS).filter((k) => (pick[k] ? pick[k]() : on(k))).map((k) => CSS[k])
      .concat(cfg.shopMods !== false && z !== 100 ? [`#storeMenu{zoom:${z / 100}!important}`] : []).join('\n');
    if (!style.isConnected && (document.head || document.documentElement)) (document.head || document.documentElement).appendChild(style);
  }

  const shown = (el) => !!el && el.getClientRects().length > 0;
  const items = () => (holder ? [...holder.querySelectorAll('.storeItem')].filter(shown) : []);
  // Right-Click Through applies while Click-Through is off (Click-Through
  // keeps the script's own rule: hats you can equip still take clicks).
  function rightOnly() { return on('shopRightThrough') && !on('shopClickThrough'); }
  const inShop = (x, y) => {
    if (!holder || !shown(holder)) return false;
    const r = holder.getBoundingClientRect();
    return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
  };

  // ---- No Cut-Off Hats / Hats Shown: fit the list to whole rows ----
  const paged = () => on('shopPages');
  const rowsWanted = () => { if (paged()) return PAGE; const n = Math.round(Number(cfg.shopRows)); return Number.isFinite(n) && n > 0 ? Math.min(8, n) : 0; };
  function wantFit() { return paged() || on('shopNoCut') || (cfg.shopMods !== false && rowsWanted() > 0); }
  // screen px per list px (Shop Size zooms the shop)
  const scaleOf = () => { const r = holder.getBoundingClientRect(); return holder.offsetHeight > 0 && r.height > 0 ? r.height / holder.offsetHeight : 1; };
  // Rows of hats: [{ top, bottom }] in the list's own content pixels (scrollTop's), top to bottom.
  function rows() {
    const r = holder.getBoundingClientRect(), k = scaleOf(), base = r.top + (holder.clientTop || 0) * k;
    const out = [];
    for (const it of items()) {
      const b = it.getBoundingClientRect();
      const top = (b.top - base) / k + holder.scrollTop, bottom = (b.bottom - base) / k + holder.scrollTop;
      const row = out.find((w) => Math.abs(w.top - top) < 4);
      if (row) row.bottom = Math.max(row.bottom, bottom); else out.push({ top, bottom });
    }
    return out.sort((a, b) => a.top - b.top);
  }
  const PROPS = ['height', 'max-height', 'min-height', 'padding-bottom'];
  function unfit() {
    if (!holder) return;
    if (!wantFit()) { rowMin = 0; paintRowMin(); }
    for (const p of PROPS) holder.style.removeProperty(p);
    holder.classList.remove('mm-fit');
    fit = null;
  }
  // Height = whole rows (the game's own height rounded down, or Hats Shown),
  // with half of the gap between rows above and below; extra bottom padding
  // so the very bottom of the list is a row stop too. Each row's stop puts
  // that row at the top, with nothing of the row above or n rows below.
  function doFit() {
    const keep = holder.scrollTop;
    unfit();
    // rows never shrink below the tallest hat seen (see rowMin)
    let tallest = 0;
    for (const it of items()) tallest = Math.max(tallest, it.offsetHeight);
    if (tallest > rowMin) rowMin = tallest;
    paintRowMin();
    holder.classList.add('mm-fit');
    const list = rows();
    if (!shown(holder) || list.length < 1) return;
    const h = list[0].bottom - list[0].top;
    const pitch = list.length > 1 ? list[1].top - list[0].top : h;
    if (!(h > 0) || !(pitch >= h)) return;
    const gap = pitch - h, above = Math.min(Math.max(0, list[0].top), Math.floor(gap / 2)), below = Math.floor(gap / 2);
    const cs = getComputedStyle(holder), border = cs.boxSizing === 'border-box';
    const pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
    const frame = holder.offsetHeight - holder.clientHeight;          // borders (+ a horizontal bar)
    const roomRows = Math.max(1, Math.floor((holder.clientHeight - above - below - h) / pitch) + 1);
    const n = Math.min(list.length, rowsWanted() || roomRows);
    const inner = above + (n - 1) * pitch + h + below;
    // the CSS height for a given bottom padding (the game's box is content-box)
    const setH = (padB) => {
      const v = Math.max(0, border ? inner + frame : inner - pt - padB);
      holder.style.setProperty('height', v + 'px', 'important');
      holder.style.setProperty('max-height', v + 'px', 'important');
    };
    holder.classList.add('mm-fit');
    holder.style.setProperty('min-height', '0px', 'important');
    setH(pb);
    const snaps = list.map((w) => Math.max(0, w.top - above));
    // the stops: every row (the last one that still fills the list), or with
    // 4-Hat Pages the first row of every page (the last page may be short)
    const stopRows = [];
    if (paged()) for (let i = 0; i < list.length; i += PAGE) stopRows.push(i);
    else for (let i = 0; i <= Math.max(0, list.length - n); i++) stopRows.push(i);
    const last = snaps[stopRows[stopRows.length - 1]];
    const max = holder.scrollHeight - holder.clientHeight;
    if (max < last) { holder.style.setProperty('padding-bottom', (pb + last - max) + 'px', 'important'); setH(pb + last - max); }
    fit = { snaps: stopRows.map((i) => snaps[i]), pages: null };
    // 4-Hat Pages: each page's hats, by where they sit in the list
    if (paged()) fit.pages = stopRows.map((i) => [list[i].top - 2, i + PAGE < list.length ? list[i + PAGE].top - 2 : Infinity]);
    holder.scrollTop = nearest(keep);
    page = stopIndex(holder.scrollTop);
  }
  const stopIndex = (t) => {
    if (!fit || !fit.snaps.length) return 0;
    let b = 0;
    for (let i = 1; i < fit.snaps.length; i++) if (Math.abs(fit.snaps[i] - t) < Math.abs(fit.snaps[b] - t)) b = i;
    return b;
  };
  // the row stop closest to scrollTop t (the list's own top / bottom without a fit)
  function nearest(t) {
    if (!fit || !fit.snaps.length) return t;
    let best = fit.snaps[0];
    for (const v of fit.snaps) if (Math.abs(v - t) < Math.abs(best - t)) best = v;
    return best;
  }
  function equipped() {
    if (!holder) return;
    for (const it of holder.querySelectorAll('.storeItem')) it.classList.toggle('mm-equipped-hat', !!unequipButton(it));
  }
  // Which list is in the shop (hats or accessories, how many): when the game
  // rebuilds the same list it starts again at the top; it is put back where
  // it was. A different list (other tab) starts at the top as in the game.
  function signature() {
    const all = holder.querySelectorAll('.storeItem');
    if (!all.length) return '';
    const name = (it) => { const img = it.querySelector('img'); return (img && img.getAttribute('src')) || it.textContent.slice(0, 40); };
    return all.length + '|' + name(all[0]) + '|' + name(all[all.length - 1]);
  }
  function update() {
    if (!holder) return;
    equipped();
    const sig = signature();
    if (sig) {
      if (sig === lastSig) { if (shown(holder) && holder.scrollTop < 1 && lastTop > 0) holder.scrollTop = lastTop; }   // the game rebuilt the same list
      else { page = 0; lastTop = 0; rowMin = 0; }
      lastSig = sig;
    }
    if (wantFit()) doFit(); else if (fit || holder.classList.contains('mm-fit')) unfit();
    markCut();
    observeSizes();
    if (shown(holder)) lastTop = holder.scrollTop;
  }
  // Any hat changing size (its picture loading, a name or font changing)
  // refits the list before that frame is drawn. The list's own width never
  // changes with it (scrollbar-gutter), so this can't feed itself.
  let sizeObs = null;
  const watched = new WeakSet();
  const sizes = new WeakMap();
  const heightOf = (it) => it.offsetHeight;
  function observeSizes() {
    if (typeof ResizeObserver !== 'function' || !holder) return;
    if (!sizeObs) {
      sizeObs = new ResizeObserver((entries) => {
        let changed = false;
        for (const en of entries) {
          const h = heightOf(en.target), was = sizes.get(en.target);
          if (was !== h) { sizes.set(en.target, h); if (was != null) changed = true; }
        }
        if (changed) refit();
      });
    }
    // The height it was fitted with, so a picture that loads before the
    // observer first looks counts as a change too.
    for (const it of holder.querySelectorAll('.storeItem')) if (!watched.has(it)) { watched.add(it); sizes.set(it, heightOf(it)); sizeObs.observe(it); }
  }
  // Hats only partly inside the list are hidden (mm-cut): with the list fitted
  // that only happens between row stops (while the scroll bar is dragged).
  // Measured on screen against the list's inside (between its borders), so
  // it works at any Shop Size; never if no hat at all would fit fully.
  function markCut() {
    if (!holder) return;
    const all = [...holder.querySelectorAll('.storeItem')];
    const cut = new Set();
    if (fit && fit.pages && shown(holder)) {
      // 4-Hat Pages: only this page's hats show (the rest can't peek in)
      const [from, to] = fit.pages[Math.max(0, Math.min(fit.pages.length - 1, stopIndex(holder.scrollTop)))];
      const r = holder.getBoundingClientRect(), k = scaleOf(), base = r.top + (holder.clientTop || 0) * k;
      for (const it of all) {
        if (!shown(it)) continue;
        const t = (it.getBoundingClientRect().top - base) / k + holder.scrollTop;
        if (t < from || t >= to) cut.add(it);
      }
    } else if (wantFit() && shown(holder)) {
      const r = holder.getBoundingClientRect();
      const k = holder.offsetHeight > 0 && r.height > 0 ? r.height / holder.offsetHeight : 1;
      const top = r.top + (holder.clientTop || 0) * k, bottom = top + holder.clientHeight * k;
      let whole = 0;
      for (const it of all) {
        if (!shown(it)) continue;
        const b = it.getBoundingClientRect();
        if (b.bottom <= top + 1 || b.top >= bottom - 1) continue;           // fully outside: the list hides it anyway
        if (b.top < top - 1 || b.bottom > bottom + 1) cut.add(it); else whole++;
      }
      if (!whole) cut.clear();
    }
    for (const it of all) it.classList.toggle('mm-cut', cut.has(it));
  }
  // Batched: at most one update per tick, on a timer (rAF runs thousands of
  // times a second with the FPS unlock).
  function schedule() {
    if (updating) return;
    updating = true;
    setTimeout(() => { updating = false; try { update(); } catch (e) { /* never break the page */ } }, 16);
  }
  // Right now, before the next frame is drawn: the game changed the list
  // (MutationObserver runs before painting), a hat changed size, or the
  // shop opened. One frame late was enough to flash a cut hat or the list
  // at the game's own size in between.
  let inUpdate = false;
  function refit() {
    if (inUpdate) return;
    inUpdate = true;
    try { update(); } catch (e) { /* never break the page */ } finally { inUpdate = false; }
  }
  const onScroll = () => { try { if (!inUpdate) lastTop = holder.scrollTop; markCut(); } catch (e) { /* never break the page */ } };
  // A scroll that ends between row stops (the scroll bar's arrows or track,
  // keyboard) settles on the nearest row; not while the bar is held.
  const onScrollEnd = () => {
    try {
      if (!fit || barDrag) return;
      const t = nearest(holder.scrollTop);
      if (Math.abs(t - holder.scrollTop) > 1) holder.scrollTop = t;
      markCut();
    } catch (e) { /* never break the page */ }
  };
  let menuObserver = null;
  function attach(h) {
    if (holder === h) return;
    if (observer) observer.disconnect();
    if (holder) { unfit(); holder.removeEventListener('scroll', onScroll); holder.removeEventListener('scrollend', onScrollEnd); }
    lastSig = ''; lastTop = 0; page = 0;
    holder = h;
    holder.addEventListener('scroll', onScroll, { passive: true });
    holder.addEventListener('scrollend', onScrollEnd, { passive: true });
    observer = new MutationObserver(refit);
    observer.observe(holder, { childList: true, characterData: true, subtree: true });
    // (A picture that loads and changes its row's height is seen by observeSizes.
    // Until 1.0.77 every picture's load refitted the whole list: about 50 refits
    // of 5-8 ms each time the shop opened, a 100-280 ms freeze on the owner's PC.)
    // the shop opening / closing (the game shows #storeMenu with display:block)
    if (menuObserver) menuObserver.disconnect();
    const menu = document.getElementById('storeMenu');
    if (menu) { menuObserver = new MutationObserver(refit); menuObserver.observe(menu, { attributes: true, attributeFilter: ['style', 'class'] }); }
    schedule();
  }

  // ---- input ----
  // Mouse wheel: while the shop is open it scrolls the shop, wherever the
  // mouse is (Scroll Shop Anywhere; off = only over the shop). Wheels over the
  // game's other menus (chat, clans) and the client's own panels are left alone.
  const OTHER_SCROLLERS = '#chatHolder,#allianceMenu,#settingsPopup,#mmc-settings-host,input,textarea,select';
  const gameSurface = (t) => !(t && t.closest && t.closest(OTHER_SCROLLERS));
  window.addEventListener('wheel', (e) => {
    if (cfg.shopMods === false || !holder || !shown(holder) || !gameSurface(e.target)) return;
    if (!on('shopScrollAnywhere') && !inShop(e.clientX, e.clientY)) return;
    // Scroll Speed: the browser never scrolls the shop itself (its step size
    // and smooth scrolling differ by OS, mouse and whether the list takes the
    // mouse); every wheel step moves the same number of rows, instantly.
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.deltaY) return;
    const now = performance.now();
    if (now - lastStep < STEP_GAP) return;
    lastStep = now;
    scrollRows(Math.sign(e.deltaY) * lines());
  }, { capture: true, passive: false });
  // (4-Hat Pages: one page per step; its stops are the pages)
  const lines = () => { if (paged() && fit && fit.pages) return 1; const n = Math.round(Number(cfg.shopScrollLines)); return Number.isFinite(n) ? Math.max(1, Math.min(10, n)) : 4; };
  // Every wheel step moves to the row stop n rows away: the fitted list's
  // stops, or else the top of each row of hats (so a fitted list never
  // shows a cut hat).
  function scrollRows(n) {
    const max = holder.scrollHeight - holder.clientHeight;
    const stops = fit ? fit.snaps : rows().map((w) => w.top - rows()[0].top);
    let top;
    if (stops.length < 2) top = holder.scrollTop + n * 40;
    else {
      // the row now at the top (the last stop at or above it)
      let i = 0;
      while (i + 1 < stops.length && stops[i + 1] <= holder.scrollTop + 2) i++;
      // scrolled to the very bottom between two rows: going up starts from the row below
      if (n < 0 && stops[i] < holder.scrollTop - 2 && holder.scrollTop >= max - 2) i++;
      top = stops[Math.max(0, Math.min(stops.length - 1, i + n))];
    }
    holder.scrollTop = Math.max(0, Math.min(max, top));
    lastTop = holder.scrollTop;
    page = stopIndex(holder.scrollTop);
    markCut();
  }
  // Lock Aim Over Shop: while the shop is see-through (Click-Through or
  // Right-Click Through), mouse moves over it do not turn you, as with the
  // game's own shop (which blocks them).
  const aimLocked = () => cfg.shopMods !== false;   // always, as in the script
  const aimLock = (e) => { if (aimLocked() && inShop(e.clientX, e.clientY)) e.stopImmediatePropagation(); };
  document.addEventListener('mousemove', aimLock, true);
  document.addEventListener('pointermove', aimLock, true);

  // ---- the scroll bar ----
  // With Click-Through / Right-Click Through the list takes no mouse, so its
  // scroll bar could not be used. While the mouse is on the bar's strip (the
  // list's right edge) or a drag that started there is held, the list gets
  // the mouse back (mm-bar-hot) and the browser's own bar works as usual:
  // drag, arrows, track. Its hats stay see-through. Hidden with Transparent
  // Shop (noBar).
  function inBar(x, y) {
    if (!holder || cfg.shopMods === false || on('shopClear') || paged() || !inShop(x, y)) return false;
    if (holder.scrollHeight <= holder.clientHeight + 1) return false;
    const r = holder.getBoundingClientRect(), k = scaleOf();
    const cs = getComputedStyle(holder), bl = parseFloat(cs.borderLeftWidth) || 0, br = parseFloat(cs.borderRightWidth) || 0;
    const w = holder.offsetWidth - holder.clientWidth - bl - br;   // the bar's width (0 = overlay bars, macOS)
    const strip = Math.max(w, 12) * k, right = r.right - br * k;
    return x >= right - strip && x <= right;
  }
  function setBarHot(v) {
    if (v === barHot && (!holder || holder.classList.contains('mm-bar-hot') === v)) return;
    barHot = v;
    if (holder) holder.classList.toggle('mm-bar-hot', v);
  }
  window.addEventListener('mousemove', (e) => {
    if (!e.isTrusted || !holder) return;
    // the browser does not always send mouseup after a scroll bar drag
    if (barDrag && !(e.buttons & 1)) { barDrag = false; onScrollEnd(); }
    setBarHot(barDrag || inBar(e.clientX, e.clientY));
  }, true);
  window.addEventListener('mouseup', (e) => {
    if (!barDrag) return;
    barDrag = false;
    setBarHot(inBar(e.clientX, e.clientY));
    onScrollEnd();
  }, true);
  window.addEventListener('blur', () => { if (barDrag) { barDrag = false; setBarHot(false); onScrollEnd(); } });

  // A card's buttons: Equip / Unequip on things you own, Buy on the rest.
  const buttonOf = (item, re) => [...item.querySelectorAll('.joinAlBtn, button, [role="button"]')].find((b) => re.test(b.textContent.trim())) || null;
  const unequipButton = (item) => buttonOf(item, /^unequip$/i);
  const toggleButton = (item) => buttonOf(item, /^(un)?equip$/i);
  const anyButton = (item) => buttonOf(item, /^((un)?equip|buy)$/i);
  const cardOnly = (item) => item;
  const within = (r, x, y, vis) => x >= Math.max(r.left, vis.left) && x <= Math.min(r.right, vis.right) && y >= Math.max(r.top, vis.top) && y <= Math.min(r.bottom, vis.bottom);
  // The card under (x, y) that has a matching button. Found by position,
  // because with Click-Through / Right-Click Through the card takes no clicks.
  function cardAt(x, y, pick) {
    if (!holder || !inShop(x, y)) return null;
    const vis = holder.getBoundingClientRect();
    for (const it of holder.querySelectorAll('.storeItem')) {
      if (it.classList.contains('mm-cut')) continue;
      const b = pick(it);
      if (b && within(it.getBoundingClientRect(), x, y, vis)) return { item: it, button: b, onButton: b !== it && within(b.getBoundingClientRect(), x, y, vis) };
    }
    return null;
  }
  // Run the game's own handler for that button (Buy, Equip, or Unequip =
  // equip 0) with the user's real mouse event: the game only acts on
  // trusted events.
  function press(hit, e) {
    if (!e.isTrusted || typeof hit.button.onclick !== 'function') return false;
    hit.button.onclick(e);
    schedule();
    return true;
  }
  // Hat (0) or accessory (1), by the card's picture (a texture pack's picture is a blob: address).
  function kindOf(item) {
    const img = item.querySelector('img'), src = (img && img.getAttribute('src')) || '';
    if (/accessories\//.test(src)) return 1;
    if (/hats\//.test(src)) return 0;
    const p = window.__mmcMe;
    try { if (p && p.tailIndex && window.__mmcTexUrl && window.__mmcTexUrl('accessories/access_' + p.tailIndex + '.png') === src) return 1; } catch (e) { /* a hat */ }
    return 0;
  }
  // What a click on empty space at (x, y) takes off: the worn one whose own card (not its button)
  // is there, or between cards the worn one in the list. null = nothing, the click is as usual.
  function emptyOff(x, y) {
    if (cfg.shopEmptyOff !== 'acc' && cfg.shopEmptyOff !== 'both') return null;
    const allowed = (it) => !!it && !!unequipButton(it) && (cfg.shopEmptyOff === 'both' || kindOf(it) === 1);
    const card = cardAt(x, y, cardOnly);
    if (card) {
      if (!allowed(card.item)) return null;
      const hit = cardAt(x, y, unequipButton);
      return hit && !hit.onButton ? hit : null;
    }
    const all = [...holder.querySelectorAll('.storeItem')].filter(allowed);
    const it = all.find((i) => kindOf(i) === 1) || all[0];
    return it ? { item: it, button: unequipButton(it) } : null;
  }
  // The game ignores its button's click for 0.7 s after the last one, so its own equip function is asked first.
  function takeOff(hit, e) {
    if (typeof window.storeEquip === 'function') { window.storeEquip(0, kindOf(hit.item)); schedule(); } else press(hit, e);
  }
  // After we handle a press ourselves, the rest of that click (mouseup,
  // click, auxclick, contextmenu) must not reach the game either.
  // Cleared by the next mousedown.
  let swallow = -1;
  const take = (e, button) => { e.preventDefault(); e.stopImmediatePropagation(); swallow = button; };
  const swallowRest = (e) => {
    const mine = e.type === 'contextmenu' ? swallow === 2 : e.button === swallow;
    if (mine) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  // A press on the client's own menu (open on top of the shop) is never a
  // press on a hat under it: the hats are found by position.
  const overOther = (e) => {
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    if (path.some((n) => n && n.id === 'mmc-settings-host')) return true;
    const t = e.target;
    return !!(t && t.closest && t.closest('#mmc-settings-host'));
  };
  window.addEventListener('mousedown', (e) => {
    if (!e.isTrusted || cfg.shopMods === false) return;
    swallow = -1;
    if (overOther(e)) return;
    const x = e.clientX, y = e.clientY;
    // a press on the scroll bar is the bar's: the browser drags / steps it
    if (e.button === 0 && inBar(x, y)) { barDrag = true; setBarHot(true); return; }
    // middle-click anywhere on the equipped card
    if (e.button === 1 && cfg.shopMiddleUnequip) {
      const hit = cardAt(x, y, unequipButton);
      if (hit) { take(e, 1); press(hit, e); }
      return;
    }
    if (e.button !== 0) return;   // right-clicks: Right-Click Through lets them reach the game by itself (CSS)
    // Middle-Click Unequip on: it is the only way to unequip, so the Unequip
    // button does nothing on a left click.
    const middleOnly = (hit) => !!(cfg.shopMiddleUnequip && hit && hit.onButton && /^unequip$/i.test(hit.button.textContent.trim()));
    // Empty space takes off what you wear. Not with Middle-Click Unequip (then that is the only way).
    if (!cfg.shopMiddleUnequip && inShop(x, y)) {
      const off = emptyOff(x, y);
      if (off) { take(e, 0); takeOff(off, e); return; }
    }
    if (!rightOnly()) {
      // The game's own shop (or Click-Through's CSS) takes the click; only block the Unequip button if needed.
      // (With Click-Through the worn hat is see-through, so its click goes to the game anyway.)
      if (!on('shopClickThrough') && middleOnly(cardAt(x, y, unequipButton))) take(e, 0);
      return;
    }
    if (!inShop(x, y)) return;
    const hit = cardAt(x, y, anyButton);
    // Right-Click Through only: left clicks stay in the shop, as in the game.
    take(e, 0);
    if (hit && !middleOnly(hit)) {
      if (hit.onButton) press(hit, e);                                              // Buy / Equip / Unequip
      else if (/^equip$/i.test(hit.button.textContent.trim())) press(hit, e);       // a click on a hat you own equips it
    }
  }, true);
  for (const t of ['mouseup', 'click', 'auxclick', 'contextmenu']) window.addEventListener(t, swallowRest, true);
  // Right-Click Through: the cards no longer get mouseover / mouseout, so the
  // game's item info box is shown from here (same handlers, real event).
  // On window (capture), so it runs before Lock Aim stops the event.
  let hovered = null;
  window.addEventListener('mousemove', (e) => {
    if (!e.isTrusted) return;
    const hit = rightOnly() && !overOther(e) ? cardAt(e.clientX, e.clientY, cardOnly) : null;
    const card = hit ? hit.item : null;
    if (card === hovered) return;
    try { if (hovered && hovered.isConnected && typeof hovered.onmouseout === 'function') hovered.onmouseout(e); } catch (err) { /* ignore */ }
    hovered = card;
    try { if (card && typeof card.onmouseover === 'function') card.onmouseover(e); } catch (err) { /* ignore */ }
  }, true);

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__mmc !== 'cfg' || !/^shop/.test(e.data.key)) return;
    cfg[e.data.key] = e.data.value;
    rowMin = 0;   // Shop Size, Hat Names ...: measure the rows again
    paintCss();
    schedule();
  });
  window.addEventListener('resize', () => { rowMin = 0; refit(); });   // also page zoom and fullscreen

  paintCss();
  const init = () => {
    paintCss();
    const h = document.getElementById('storeHolder');
    if (h) attach(h);
    new MutationObserver(() => {
      const f = document.getElementById('storeHolder');
      if (f && f !== holder) attach(f);
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init, { once: true }); else init();
};
