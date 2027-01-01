'use strict';
// Killclipper in the game window (the preload's own world, not the game's):
// the save hotkey and a short message when a clip was saved.
module.exports = function killclipperPage(ipcRenderer, initial) {
  const cfg = { on: !!initial.killclipper, key: initial.kcKey || 'F9' };
  ipcRenderer.on('mmc:cfg', (_e, k, v) => { if (k === 'killclipper') cfg.on = !!v; if (k === 'kcKey') cfg.key = v; });
  const typing = (e) => {
    if (/^F\d+$/.test(e.code)) return false;       // F keys never type
    const t = (e.composedPath && e.composedPath()[0]) || e.target;
    if (t && (t.isContentEditable || t.tagName === 'TEXTAREA' || (t.tagName === 'INPUT' && !/^(checkbox|radio|button|range|color|file)$/.test(t.type)))) return true;
    const chat = document.getElementById('chatHolder');
    return !!chat && getComputedStyle(chat).display !== 'none';
  };
  // Passive: a key still reaches the game (a mouse button doesn't).
  const onKey = (e) => {
    if (!cfg.on || e.repeat || e.code !== cfg.key || e.ctrlKey || e.metaKey || e.altKey || typing(e)) return;
    if (document.querySelector('#mmc-settings-host[data-open]')) return;   // the menu may be picking a key
    ipcRenderer.send('mmc:kc-save');
    return true;
  };
  window.addEventListener('keydown', onKey, { capture: true, passive: true });
  require('../mousekey-listen')('down', (e) => { if (onKey(e)) e.preventDefault(); });

  let box = null, timer = 0;
  ipcRenderer.on('mmc:kc-toast', (_e, text, bad) => {
    if (!document.body) return;
    if (!box) {
      box = document.createElement('div');
      box.id = 'mmc-kc-toast';
      box.style.cssText = 'position:fixed;top:44px;left:50%;transform:translateX(-50%);z-index:2147483641;pointer-events:none;padding:7px 14px;border-radius:8px;' +
        'background:rgba(15,15,18,.82);color:#fff;font:600 13px/1.3 "Hammersmith One",system-ui,sans-serif;white-space:nowrap;max-width:80vw;overflow:hidden;text-overflow:ellipsis;display:none';
      document.body.appendChild(box);
    }
    box.textContent = String(text);
    box.style.borderLeft = '3px solid ' + (bad ? '#ff6b6b' : '#7ee559');
    box.style.display = 'block';
    clearTimeout(timer); timer = setTimeout(() => { box.style.display = 'none'; }, bad ? 4500 : 2200);
  });
};
