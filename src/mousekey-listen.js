'use strict';
// For the preload's own key handlers: fn(e) gets a mouse button (mousekeys.js)
// the way it gets a key, with e.code 'Mouse1' (middle), 'Mouse2' (right),
// 'Mouse3' / 'Mouse4' (side). e.preventDefault() keeps the click from the game.
// what: 'down' | 'up' | 'game' (the game is about to take this button as a control)
module.exports = function onMouseKey(what, fn) {
  window.addEventListener('mmc-key', (ev) => {
    const [w, code] = String(ev.detail).split(' ');
    if (w !== what || !/^Mouse[0-4]$/.test(code)) return;
    const target = document.activeElement || document.body;
    fn({ type: what === 'up' ? 'keyup' : 'keydown', code, key: code, keyCode: 0, location: 0, repeat: false, isTrusted: true, isComposing: false,
      ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, target, composedPath: () => [target],
      preventDefault: () => ev.preventDefault(), stopImmediatePropagation() {}, stopPropagation() {} });
  });
};
