'use strict';
// Mouse buttons (and Tab) as controls, in the game's own key list and in the
// mod menu. Runs in the game page's world.
//
// The mod menu's keys: a button goes out as an 'mmc-key' event, 'down Mouse3'
// / 'up Mouse3'. Whoever uses it calls preventDefault(), and the click then
// never reaches the game (see onMouseKey in mousekey-listen.js).
//
// The game's own controls: the game only takes keyboard keys and saves them as
// key numbers (moo_keybinds). Each button stands for a key no keyboard has
// (F20-F24, F19 for Tab, which the game refuses): one press of the button is
// one press of that key, held as long as the button is. The app makes the key
// press (mmc:game-key), so no game code is changed.
module.exports = function mouseKeys(initial, sendKey) {
  'use strict';
  const KEY = Symbol.for('mmc.mousekeys');
  if (window[KEY]) return;
  window[KEY] = true;
  const TAB = 19, F = (button) => 20 + button, num = (f) => f + 111;   // F20 is key number 131
  const NAMES = { 130: 'Tab', 131: 'Left Mouse', 132: 'Middle Mouse', 133: 'Right Mouse', 134: 'Mouse Side 1', 135: 'Mouse Side 2' };

  // ---- what the game has on these keys ----
  let raw = null, bound = new Set();
  const isBound = (f) => {
    let s = null;
    try { s = localStorage.getItem('moo_keybinds'); } catch (e) { /* none */ }
    if (s !== raw) {
      raw = s;
      try { bound = new Set(Object.values(JSON.parse(s || '{}') || {})); } catch (e) { bound = new Set(); }
    }
    return bound.has(num(f));
  };
  const textBox = (n) => !!n && (n.tagName === 'TEXTAREA' || n.tagName === 'SELECT' || n.isContentEditable ||
    (n.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|reset|range|color|file|image)$/i.test(n.type || 'text')));
  const playing = () => !!document.body && document.body.classList.contains('hud') && !window[Symbol.for('mmc.hudEdit')] &&
    !document.querySelector('#mmc-settings-host[data-open]') && !textBox(document.activeElement);
  const onGame = (t) => !!t && (t.id === 'gameCanvas' || t.id === 'touch-controls-fullscreen');
  const waiting = () => document.querySelector('.keybindBtn.capturing');   // the game waits for a new key
  const stop = (e) => { e.preventDefault(); e.stopImmediatePropagation(); };
  const tell = (what, code) => !window.dispatchEvent(new CustomEvent('mmc-key', { detail: what + ' ' + code, cancelable: true }));
  const press = (f) => { sendKey(f, true); sendKey(f, false); };

  // ---- mouse ----
  const told = new Set();    // buttons whose press went to the mod menu's keys
  const eaten = new Set();   // buttons whose press the game never saw: nor their release and click
  let held = 0;              // buttons (MouseEvent.buttons bits) holding a game key down
  const BIT = [1, 4, 2, 8, 16];
  const release = (b) => { if (held & BIT[b]) { held &= ~BIT[b]; sendKey(F(b), false); } };
  const letGo = () => {
    for (let b = 0; b < 5; b++) release(b);
    for (const b of told) tell('up', 'Mouse' + b);
    told.clear(); eaten.clear();
  };

  window.addEventListener('mousedown', (e) => {
    const b = e.button;
    if (!e.isTrusted || b > 4) return;
    eaten.delete(b);
    const wait = waiting();
    if (wait) {
      // Left still clicks around; it is only taken on the waiting button itself,
      // and not by the second half of a double click.
      if (b === 0 && (!wait.contains(e.target) || performance.now() - waitFrom < 400)) return;
      eaten.add(b); stop(e);
      if (!tell('game', 'Mouse' + b)) press(F(b));
      return;
    }
    if (b !== 0) {
      told.add(b);
      if (tell('down', 'Mouse' + b)) { eaten.add(b); stop(e); return; }
    }
    if (!isBound(F(b)) || !playing() || (b === 0 && !onGame(e.target))) return;
    eaten.add(b); stop(e);
    held |= BIT[b];
    sendKey(F(b), true);
  }, true);
  window.addEventListener('mouseup', (e) => {
    const b = e.button;
    if (!e.isTrusted || b > 4) return;
    release(b);
    if (told.delete(b)) tell('up', 'Mouse' + b);
    if (eaten.has(b)) { stop(e); return; }
    // The game keeps hitting until no button is down: one it never saw go down doesn't count.
    let mask = 0;
    for (const x of eaten) mask |= BIT[x];
    if (e.buttons & mask) Object.defineProperty(e, 'buttons', { value: e.buttons & ~mask, configurable: true });
  }, true);
  // (after the release; cleared by the button's next press)
  for (const t of ['click', 'auxclick', 'contextmenu']) window.addEventListener(t, (e) => {
    if (e.isTrusted && eaten.has(t === 'contextmenu' ? 2 : e.button)) stop(e);
  }, true);
  window.addEventListener('mousemove', (e) => {   // let go where the page couldn't see it
    if (held && e.isTrusted) for (let b = 0; b < 5; b++) if (held & BIT[b] && !(e.buttons & BIT[b])) release(b);
  }, { capture: true, passive: true });
  window.addEventListener('blur', letGo);

  // ---- Tab ----
  let tab = false;
  window.addEventListener('keydown', (e) => {
    if (!e.isTrusted || e.code !== 'Tab') return;
    if (tab) { stop(e); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (waiting()) { stop(e); if (!e.repeat) press(TAB); return; }
    if (!isBound(TAB) || !playing()) return;
    stop(e); tab = true; sendKey(TAB, true);
  }, true);
  window.addEventListener('keyup', (e) => { if (tab && e.code === 'Tab') { stop(e); tab = false; sendKey(TAB, false); } }, true);
  window.addEventListener('blur', () => { if (tab) { tab = false; sendKey(TAB, false); } });

  // ---- their names in the game's key list ("Key 134" -> "Mouse Side 1") ----
  let waitFrom = 0;
  const name = () => {
    for (const n of document.querySelectorAll('.keybindBtn')) {
      const m = /^Key (13[0-5])$/.exec(n.textContent);
      if (m) n.textContent = NAMES[m[1]];
      else if (n.textContent === 'Press a key') { n.textContent = 'Key or mouse'; waitFrom = performance.now(); }
    }
  };
  const watch = () => {
    const list = document.getElementById('keybindHolder');
    if (!list) return;
    new MutationObserver(name).observe(list, { childList: true, subtree: true });
    name();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', watch, { once: true }); else watch();
};
