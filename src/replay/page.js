'use strict';
// Match Replay in the game window (the preload's own world, not the game's):
// hands the recording to the app, the marker key, and a short message.
module.exports = function replayPage(ipcRenderer, initial) {
  const cfg = { on: !!initial.replayOn, key: initial.replayMarkKey || 'F7' };
  ipcRenderer.on('mmc:cfg', (_e, k, v) => { if (k === 'replayOn') cfg.on = !!v; if (k === 'replayMarkKey') cfg.key = v; });
  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source === window && d && d.__mmc === 'rp') ipcRenderer.send('mmc:rp', d);
  });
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
    window.postMessage({ __mmc: 'rp-mark' }, '*');
    return true;
  };
  window.addEventListener('keydown', onKey, { capture: true, passive: true });
  require('../mousekey-listen')('down', (e) => { if (onKey(e)) e.preventDefault(); });

  let box = null, timer = 0;
  ipcRenderer.on('mmc:rp-toast', (_e, text, bad) => {
    if (!document.body) return;
    if (!box) {
      box = document.createElement('div');
      box.id = 'mmc-rp-toast';
      box.style.cssText = 'position:fixed;top:78px;left:50%;transform:translateX(-50%);z-index:2147483641;pointer-events:none;padding:7px 14px;border-radius:8px;' +
        'background:rgba(15,15,18,.82);color:#fff;font:600 13px/1.3 "Hammersmith One",system-ui,sans-serif;white-space:nowrap;max-width:80vw;overflow:hidden;text-overflow:ellipsis;display:none';
      document.body.appendChild(box);
    }
    box.textContent = String(text);
    box.style.borderLeft = '3px solid ' + (bad ? '#ff6b6b' : '#f0c94b');
    box.style.display = 'block';
    clearTimeout(timer); timer = setTimeout(() => { box.style.display = 'none'; }, bad ? 4000 : 1500);
  });
};
