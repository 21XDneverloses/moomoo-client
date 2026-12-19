'use strict';
// SHOP modules, from the user's "MooMoo.io Invisible Hat Shop v8.4" userscript.
// Each part is its own live client setting (SHOP section):
//   shopClear         transparent shop (no background / borders)
//   shopHide          hide the whole shop: you can't see it (or the item info box, top left, while it is
//                     open), but it still opens, scrolls, and takes clicks as usual
//   shopNoNames       hide hat names (images, prices and buttons stay)
//   shopPages         4 hats per page, one page per mouse-wheel notch
//   shopNoCut         Hide Cut-Off Hats: a hat only partly inside the list (cut by its top or bottom
//                     edge) is hidden and takes no clicks, at every Scroll Speed (4-Hat Pages does
//                     this by itself)
//   The shop's scroll bar is hidden whenever it can't be used or shouldn't show: with Transparent
//   Shop, and with Click-Through / Right-Click Through (the list then takes no mouse, so the bar
//   can't be dragged; the wheel still scrolls it)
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
  const PAGE_SIZE = 4, BOTTOM_CLEARANCE = 18;
  let holder = null, observer = null, page = 0, positions = [], updating = false, paged = false, lastStep = -Infinity;
  const STEP_GAP = 35;   // ms: one step (rows, or a page with 4-Hat Pages) per wheel event, at most one per 35 ms (a trackpad sends dozens a second)

  const style = document.createElement('style');
  const CSS = {
    // Always (while the Shop card is on): the shop never smooth-scrolls.
    shopMods: `#storeHolder{scroll-behavior:auto!important}
      #storeHolder .storeItem.mm-cut{opacity:0!important;pointer-events:none!important}`,
    // No scroll bar (Transparent Shop, or the list can't take the mouse).
    noBar: `#storeHolder{scrollbar-width:none!important}#storeHolder::-webkit-scrollbar{display:none!important}`,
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
    shopPages: `#storeHolder{overflow-x:hidden!important;overflow-y:auto!important;scrollbar-width:none!important;scroll-behavior:auto!important;
      overscroll-behavior:contain!important;box-sizing:border-box!important;position:relative!important;contain:paint!important}
      #storeHolder::-webkit-scrollbar{display:none!important}
      #storeHolder .storeItem.mm-other-page{opacity:0!important;pointer-events:none!important}`,
    // See-through shop (Click-Through or Right-Click Through): the game's CSS
    // gives #storeHolder pointer-events:all and the cards fill it, so the
    // whole list, buttons included, is made see-through and left clicks are
    // handed to the shop in the mousedown handler below.
    seeThrough: `#storeMenu,#storeHolder,#storeHolder *{pointer-events:none!important}`,
    // Click-Through, exactly as in the Invisible Hat Shop script: CSS only.
    // Hats keep taking clicks (the game's own card / button handlers equip
    // and buy), while the gaps, the hat you are wearing and other pages let
    // clicks through to the game.
    clickThrough: `#storeMenu,#storeHolder{pointer-events:none!important}
      #storeHolder .storeItem{pointer-events:auto!important}
      #storeHolder .storeItem.mm-equipped-hat,#storeHolder .storeItem.mm-equipped-hat *,#storeHolder .storeItem.mm-other-page{pointer-events:none!important}`,
  };
  const on = (k) => cfg.shopMods !== false && !!cfg[k];
  const shopZoom = () => { const n = Math.round(Number(cfg.shopZoom)); return Number.isFinite(n) ? Math.max(50, Math.min(200, n)) : 100; };
  function paintCss() {
    const pick = { shopMods: () => cfg.shopMods !== false, seeThrough: rightOnly, clickThrough: () => on('shopClickThrough'),
      noBar: () => on('shopClear') || on('shopClickThrough') || rightOnly() };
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

  function unpage() {
    if (!holder) return;
    for (const p of ['height', 'max-height', 'padding-bottom']) holder.style.removeProperty(p);
    for (const it of holder.querySelectorAll('.mm-other-page')) it.classList.remove('mm-other-page');
    positions = []; paged = false;
  }
  function showPage() {
    const list = items(), start = page * PAGE_SIZE;
    list.forEach((it, i) => it.classList.toggle('mm-other-page', i < start || i >= start + PAGE_SIZE));
  }
  function goToPage(n) {
    if (!holder || !positions.length) return;
    page = Math.max(0, Math.min(n, positions.length - 1));
    holder.scrollTop = positions[page];
    showPage();
  }
  function equipped() {
    if (!holder) return;
    for (const it of holder.querySelectorAll('.storeItem')) it.classList.toggle('mm-equipped-hat', !!unequipButton(it));
  }
  function update() {
    if (!holder) return;
    equipped();
    if (!on('shopPages')) { if (paged) unpage(); markCut(); return; }
    const list = items();
    if (!list.length) return;
    // Size the list to exactly 4 hats (measured with nothing forced first).
    for (const p of ['height', 'max-height', 'padding-bottom']) holder.style.removeProperty(p);
    const first = list[0], fourth = list[Math.min(PAGE_SIZE, list.length) - 1];
    const h = fourth.offsetTop + fourth.offsetHeight - first.offsetTop + BOTTOM_CLEARANCE;
    if (h <= 0) return;
    holder.style.setProperty('height', h + 'px', 'important');
    holder.style.setProperty('max-height', h + 'px', 'important');
    positions = [];
    for (let i = 0; i < list.length; i += PAGE_SIZE) positions.push(list[i].offsetTop - first.offsetTop);
    const lastStart = Math.floor((list.length - 1) / PAGE_SIZE) * PAGE_SIZE, last = list[list.length - 1];
    const finalH = last.offsetTop + last.offsetHeight - list[lastStart].offsetTop;
    holder.style.setProperty('padding-bottom', Math.max(0, h - finalH) + 'px', 'important');
    paged = true;
    markCut();
    goToPage(Math.min(page, positions.length - 1));
  }
  // Hide Cut-Off Hats: hats only partly inside the list are hidden (mm-cut).
  // Measured on screen against the list's inside (between its borders), so
  // it works at any Shop Size. Not while 4-Hat Pages pages the list (it hides
  // other pages itself), and never if no hat at all would fit fully.
  function markCut() {
    if (!holder) return;
    const all = [...holder.querySelectorAll('.storeItem')];
    const cut = new Set();
    if (on('shopNoCut') && !paged && shown(holder)) {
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
  const onScroll = () => { try { markCut(); } catch (e) { /* never break the page */ } };
  function attach(h) {
    if (holder === h) return;
    if (observer) observer.disconnect();
    if (holder) { unpage(); holder.removeEventListener('scroll', onScroll); }
    holder = h; page = 0; positions = [];
    holder.addEventListener('scroll', onScroll, { passive: true });
    observer = new MutationObserver(schedule);
    observer.observe(holder, { childList: true, characterData: true, subtree: true });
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
    if (on('shopPages') && positions.length) {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.deltaY) return;
      // Same rule as Scroll Speed: one page per wheel event, only the 35 ms
      // trackpad gap (no longer a 160 ms lock that dropped fast notches).
      const now = performance.now();
      if (now - lastStep < STEP_GAP) return;
      lastStep = now;
      goToPage(page + Math.sign(e.deltaY));
      return;
    }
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
  const lines = () => { const n = Math.round(Number(cfg.shopScrollLines)); return Number.isFinite(n) ? Math.max(1, Math.min(10, n)) : 4; };
  // The top of each row of hats, as a scrollTop (hats side by side share a row).
  // Measured on screen, then turned into the list's own pixels (scrollTop's),
  // which differ from screen pixels while Shop Size is not 100 %.
  function rowTops() {
    const r = holder.getBoundingClientRect();
    const k = holder.offsetHeight > 0 && r.height > 0 ? r.height / holder.offsetHeight : 1;
    const tops = [];
    for (const it of items()) {
      const t = Math.round((it.getBoundingClientRect().top - r.top) / k + holder.scrollTop);
      if (!tops.some((v) => Math.abs(v - t) < 4)) tops.push(t);
    }
    tops.sort((a, b) => a - b);
    return tops.map((t) => t - tops[0]);
  }
  function scrollRows(n) {
    const tops = rowTops(), max = holder.scrollHeight - holder.clientHeight;
    let top;
    if (tops.length < 2) top = holder.scrollTop + n * 40;
    else {
      // the row now at the top (the last row that starts at or above it)
      let i = 0;
      while (i + 1 < tops.length && tops[i + 1] <= holder.scrollTop + 2) i++;
      // scrolled to the very bottom between two rows: going up starts from the row below
      if (n < 0 && tops[i] < holder.scrollTop - 2 && holder.scrollTop >= max - 2) i++;
      top = tops[Math.max(0, Math.min(tops.length - 1, i + n))];
    }
    holder.scrollTop = Math.max(0, Math.min(max, top));
    markCut();
  }
  // Lock Aim Over Shop: while the shop is see-through (Click-Through or
  // Right-Click Through), mouse moves over it do not turn you, as with the
  // game's own shop (which blocks them).
  const aimLocked = () => cfg.shopMods !== false;   // always, as in the script
  const aimLock = (e) => { if (aimLocked() && inShop(e.clientX, e.clientY)) e.stopImmediatePropagation(); };
  document.addEventListener('mousemove', aimLock, true);
  document.addEventListener('pointermove', aimLock, true);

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
      if (it.classList.contains('mm-other-page') || it.classList.contains('mm-cut')) continue;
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
  // After we handle a press ourselves, the rest of that click (mouseup,
  // click, auxclick, contextmenu) must not reach the game either.
  // Cleared by the next mousedown.
  let swallow = -1;
  const take = (e, button) => { e.preventDefault(); e.stopImmediatePropagation(); swallow = button; };
  const swallowRest = (e) => {
    const mine = e.type === 'contextmenu' ? swallow === 2 : e.button === swallow;
    if (mine) { e.preventDefault(); e.stopImmediatePropagation(); }
  };
  window.addEventListener('mousedown', (e) => {
    if (!e.isTrusted || cfg.shopMods === false) return;
    swallow = -1;
    const x = e.clientX, y = e.clientY;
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
    const hit = rightOnly() ? cardAt(e.clientX, e.clientY, cardOnly) : null;
    const card = hit ? hit.item : null;
    if (card === hovered) return;
    try { if (hovered && hovered.isConnected && typeof hovered.onmouseout === 'function') hovered.onmouseout(e); } catch (err) { /* ignore */ }
    hovered = card;
    try { if (card && typeof card.onmouseover === 'function') card.onmouseover(e); } catch (err) { /* ignore */ }
  }, true);

  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || e.data.__mmc !== 'cfg' || !/^shop/.test(e.data.key)) return;
    cfg[e.data.key] = e.data.value;
    paintCss();
    schedule();
  });
  window.addEventListener('resize', schedule);   // also page zoom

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
