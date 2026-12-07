'use strict';
// SHOP modules, from the user's "MooMoo.io Invisible Hat Shop v8.4" userscript.
// Each part is its own live client setting (SHOP section):
//   shopClear         transparent shop (no background / borders)
//   shopNoNames       hide hat names (images, prices and buttons stay)
//   shopPages         4 hats per page, one page per mouse-wheel notch
//   shopClickThrough  one switch with two states:
//                     off (default) = Lock Aim Over Shop: while the mouse is over the shop list the game keeps
//                                     aiming where it was, and the shop takes clicks as usual;
//                     on            = the whole shop (cards, pictures, names, gaps) lets clicks AND aim through
//                                     to the game; only the Buy / Equip / Unequip buttons stay clickable.
//                     (shopAimLock is no longer read: aim lock is simply "click-through off".)
//   shopRightThrough  right-clicks go through the shop to the game as if it were closed (left clicks still use
//                     the shop's buttons, and its cards unless Click-Through is on)
//   shopMiddleUnequip middle-click the equipped hat / accessory (anywhere on its card) to unequip it; while on,
//                     this is the only way: a left click on the Unequip button does nothing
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
  let holder = null, observer = null, page = 0, positions = [], updating = false, lastWheel = 0, paged = false;

  const style = document.createElement('style');
  const CSS = {
    shopClear: `#storeMenu,#storeHolder{background:transparent!important;background-image:none!important;border:none!important;outline:none!important;box-shadow:none!important}
      #storeHolder .storeItem{background:transparent!important;background-image:none!important;border:none!important;outline:none!important;box-shadow:none!important}`,
    shopNoNames: `#storeHolder .storeItem>span:not(.itemPrice){visibility:hidden!important}
      #storeHolder .hatPreview,#storeHolder .storeItem img{visibility:visible!important;opacity:1!important}`,
    shopPages: `#storeHolder{overflow-x:hidden!important;overflow-y:auto!important;scrollbar-width:none!important;scroll-behavior:auto!important;
      overscroll-behavior:contain!important;box-sizing:border-box!important;position:relative!important;contain:paint!important}
      #storeHolder::-webkit-scrollbar{display:none!important}
      #storeHolder .storeItem.mm-other-page{opacity:0!important;pointer-events:none!important}`,
    // The game's own CSS gives #storeHolder pointer-events:all and each card
    // fills the list's whole width, so "only the gaps" let almost nothing
    // through. Now everything in the list is see-through for the mouse except
    // the Buy / Equip / Unequip buttons (.joinAlBtn).
    shopClickThrough: `#storeMenu,#storeHolder,#storeHolder .storeItem,#storeHolder .storeItem *{pointer-events:none!important}
      #storeHolder .storeItem .joinAlBtn{pointer-events:auto!important}
      #storeHolder .storeItem.mm-other-page .joinAlBtn{pointer-events:none!important}`,
    // Right-Click Through: the whole list, buttons included, is see-through, so
    // right-clicks reach the game as if the shop were closed. Left clicks are
    // handed back to the shop's buttons / cards in the mousedown handler below.
    shopRightThrough: `#storeMenu,#storeHolder,#storeHolder *{pointer-events:none!important}`,
  };
  const on = (k) => cfg.shopMods !== false && !!cfg[k];
  function paintCss() {
    style.textContent = Object.keys(CSS).filter(on).filter((k) => !(k === 'shopClickThrough' && on('shopRightThrough'))).map((k) => CSS[k]).join('\n');
    if (!style.isConnected && (document.head || document.documentElement)) (document.head || document.documentElement).appendChild(style);
  }

  const shown = (el) => !!el && el.getClientRects().length > 0;
  const items = () => (holder ? [...holder.querySelectorAll('.storeItem')].filter(shown) : []);
  const seeThrough = () => on('shopClickThrough') || on('shopRightThrough');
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
    if (!on('shopPages')) { if (paged) unpage(); return; }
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
    goToPage(Math.min(page, positions.length - 1));
  }
  // Batched: at most one update per tick, on a timer (rAF runs thousands of
  // times a second with the FPS unlock).
  function schedule() {
    if (updating) return;
    updating = true;
    setTimeout(() => { updating = false; try { update(); } catch (e) { /* never break the page */ } }, 16);
  }
  function attach(h) {
    if (holder === h) return;
    if (observer) observer.disconnect();
    if (holder) unpage();
    holder = h; page = 0; positions = [];
    observer = new MutationObserver(schedule);
    observer.observe(holder, { childList: true, characterData: true, subtree: true });
    schedule();
  }

  // ---- input (only while the mouse is over the visible shop list) ----
  window.addEventListener('wheel', (e) => {
    if (!on('shopPages') || !positions.length || !inShop(e.clientX, e.clientY)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.deltaY) return;
    const now = performance.now();
    if (now - lastWheel < 160) return;
    lastWheel = now;
    goToPage(page + Math.sign(e.deltaY));
  }, { capture: true, passive: false });
  // See-through shop without 4-Hat Pages: the list no longer gets the wheel
  // itself, so scroll it by hand (as it would without click-through).
  window.addEventListener('wheel', (e) => {
    if (!seeThrough() || on('shopPages') || !holder || !inShop(e.clientX, e.clientY)) return;
    e.preventDefault(); e.stopImmediatePropagation();
    holder.scrollTop += e.deltaMode === 1 ? e.deltaY * 30 : e.deltaY;
  }, { capture: true, passive: false });
  // Lock Aim Over Shop is the "off" state of Click-Through Shop.
  const aimLocked = () => cfg.shopMods !== false && !cfg.shopClickThrough;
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
      if (it.classList.contains('mm-other-page')) continue;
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
    // Middle-Click Unequip on: it is the only way to unequip, so a left click
    // on the Unequip button does nothing (and does not reach the game).
    if (e.button === 0 && cfg.shopMiddleUnequip) {
      const hit = cardAt(x, y, unequipButton);
      if (hit && hit.onButton) { take(e, 0); return; }
    }
    if (e.button !== 0) return;   // right-clicks: Right-Click Through lets them reach the game by itself (CSS)
    if (on('shopRightThrough')) {
      // The whole list is see-through, so left clicks are handed to the shop here.
      if (!inShop(x, y)) return;
      const hit = cardAt(x, y, anyButton);
      if (hit && hit.onButton) { take(e, 0); press(hit, e); return; }   // Buy / Equip / Unequip
      if (on('shopClickThrough')) return;                                // the rest goes to the game
      take(e, 0);                                                        // as the shop would: no attack
      // The game equips a hat you own when you click anywhere on its card.
      if (hit && /^equip$/i.test(hit.button.textContent.trim())) press(hit, e);
      return;
    }
    // Click-Through: a left click on a button that fell through to the
    // game (the button did not get it) still works.
    if (on('shopClickThrough')) {
      const hit = cardAt(x, y, anyButton);
      if (!hit || !hit.onButton || hit.button.contains(e.target)) return;
      take(e, 0);
      press(hit, e);
    }
  }, true);
  for (const t of ['mouseup', 'click', 'auxclick', 'contextmenu']) window.addEventListener(t, swallowRest, true);
  // See-through shop: the cards no longer get mouseover / mouseout, so the
  // game's item info box is shown from here (same handlers, real event).
  // On window (capture), so it runs before Lock Aim stops the event.
  let hovered = null;
  window.addEventListener('mousemove', (e) => {
    if (!e.isTrusted) return;
    const hit = seeThrough() ? cardAt(e.clientX, e.clientY, cardOnly) : null;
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
