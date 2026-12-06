'use strict';
// SHOP modules, from the user's "MooMoo.io Invisible Hat Shop v8.4" userscript.
// Each part is its own live client setting (SHOP section):
//   shopClear         transparent shop (no background / borders)
//   shopNoNames       hide hat names (images, prices and buttons stay)
//   shopPages         4 hats per page, one page per mouse-wheel notch
//   shopClickThrough  the shop's empty space (and the equipped hat's picture) let clicks through to the game;
//                     the buttons stay clickable, so a left-click on Unequip works at once
//   shopAimLock       while the mouse is over the shop list, the game keeps aiming where it was
//   shopMiddleUnequip middle-click the equipped hat / accessory (anywhere on its card) to unequip it
//   shopMods          master switch (the Shop card in the mod menu): off = none of the above, sub-settings kept
// CSS / DOM only. The only thing that can reach the server is what the game's
// own Unequip button sends (window.storeEquip(0, isAccessory), the function
// that button calls).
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
    shopClickThrough: `#storeMenu,#storeHolder{pointer-events:none!important}
      #storeHolder .storeItem{pointer-events:auto!important}
      #storeHolder .storeItem.mm-equipped-hat{pointer-events:none!important}
      #storeHolder .storeItem.mm-equipped-hat .joinAlBtn,#storeHolder .storeItem.mm-equipped-hat button,#storeHolder .storeItem.mm-equipped-hat [role="button"]{pointer-events:auto!important}
      #storeHolder .storeItem.mm-other-page{pointer-events:none!important}`,
  };
  const on = (k) => cfg.shopMods !== false && !!cfg[k];
  function paintCss() {
    style.textContent = Object.keys(CSS).filter(on).map((k) => CSS[k]).join('\n');
    if (!style.isConnected && (document.head || document.documentElement)) (document.head || document.documentElement).appendChild(style);
  }

  const shown = (el) => !!el && el.getClientRects().length > 0;
  const items = () => (holder ? [...holder.querySelectorAll('.storeItem')].filter(shown) : []);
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
  const aimLock = (e) => { if (on('shopAimLock') && inShop(e.clientX, e.clientY)) e.stopImmediatePropagation(); };
  document.addEventListener('mousemove', aimLock, true);
  document.addEventListener('pointermove', aimLock, true);

  function unequipButton(item) {
    return [...item.querySelectorAll('.joinAlBtn, button, [role="button"]')].find((b) => /^unequip$/i.test(b.textContent.trim())) || null;
  }
  // Hat (0) or accessory (1): the game builds accessory cards from
  // accessories/access_*.png and hats from hats/hat_*.png.
  const flagOf = (item) => { const img = item.querySelector('img'); return img && /access/i.test(img.getAttribute('src') || '') ? 1 : 0; };
  const within = (r, x, y, vis) => x >= Math.max(r.left, vis.left) && x <= Math.min(r.right, vis.right) && y >= Math.max(r.top, vis.top) && y <= Math.min(r.bottom, vis.bottom);
  // The equipped card under (x, y), with its Unequip button. Found by position,
  // because with Click-Through the card itself takes no clicks.
  function equippedAt(x, y) {
    if (!holder || !inShop(x, y)) return null;
    const vis = holder.getBoundingClientRect();
    for (const it of holder.querySelectorAll('.storeItem')) {
      if (it.classList.contains('mm-other-page')) continue;
      const b = unequipButton(it);
      if (b && within(it.getBoundingClientRect(), x, y, vis)) return { item: it, button: b, flag: flagOf(it), onButton: within(b.getBoundingClientRect(), x, y, vis) };
    }
    return null;
  }
  // What the game's Unequip button runs: storeEquip(0, isAccessory).
  function unequip(hit) {
    if (typeof window.storeEquip === 'function') window.storeEquip(0, hit.flag);
    else if (typeof hit.button.onclick === 'function') hit.button.onclick.call(hit.button, new MouseEvent('click'));
    schedule();
  }
  let swallowAux = false;
  window.addEventListener('mousedown', (e) => {
    if (!e.isTrusted || cfg.shopMods === false) return;
    // middle-click anywhere on the equipped card
    if (e.button === 1 && cfg.shopMiddleUnequip) {
      const hit = equippedAt(e.clientX, e.clientY);
      if (!hit) return;
      e.preventDefault(); e.stopImmediatePropagation();
      swallowAux = true;
      unequip(hit);
      return;
    }
    // Click-Through: a left click on the Unequip button that fell through to
    // the game (the button did not get it) still unequips.
    if (e.button === 0 && cfg.shopClickThrough) {
      const hit = equippedAt(e.clientX, e.clientY);
      if (!hit || !hit.onButton || hit.button.contains(e.target)) return;
      e.preventDefault(); e.stopImmediatePropagation();
      unequip(hit);
    }
  }, true);
  window.addEventListener('auxclick', (e) => {
    if (e.button === 1 && swallowAux) { swallowAux = false; e.preventDefault(); e.stopImmediatePropagation(); }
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
