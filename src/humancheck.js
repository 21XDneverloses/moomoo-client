'use strict';

// Records moomoo's own "Just a moment / Checking you're human..." box
// (#verifyDialog, Cloudflare Turnstile) in diagnostics.log: when it opens,
// what it says, when it closes and how long it was up, and Try again presses.
//
// Record only. It runs in the preload's own world and only watches the DOM
// (a MutationObserver and a passive click listener); it never touches the
// game's functions, the Turnstile widget or the check itself, and it sends
// nothing anywhere except the local log. Always on, also in Plain Mode, so a
// stuck check can be traced whatever the settings are.

module.exports = function humanCheckLog(ipcRenderer) {
  const t0 = Date.now();
  const since = () => `${((Date.now() - t0) / 1000).toFixed(1)}s`;
  const log = (s) => { try { ipcRenderer.send('mmc:diag', `human-check ${s}`); } catch (e) { /* ignore */ } };
  const host = () => location.hostname || location.protocol;

  let dialog = null;
  let openAt = 0;
  let lastText = '';

  const text = () => {
    const el = document.getElementById('verifyText');
    return el ? el.textContent.trim().slice(0, 160) : '';
  };
  const widget = () => {
    const w = document.getElementById('turnstileWidget');
    if (!w) return 'none';
    const f = w.querySelector('iframe');
    const r = w.getBoundingClientRect();
    return `${f ? 'iframe' : 'empty'} ${Math.round(r.width)}x${Math.round(r.height)}`;
  };

  function check() {
    if (!dialog) return;
    const open = dialog.classList.contains('showing');
    if (open && !openAt) {
      openAt = Date.now();
      lastText = text();
      log(`open ${host()} at ${since()} after page load text="${lastText}" widget=${widget()}`);
    } else if (open && text() !== lastText) {
      lastText = text();
      log(`text after ${((Date.now() - openAt) / 1000).toFixed(1)}s "${lastText}" widget=${widget()}`);
    } else if (!open && openAt) {
      log(`closed after ${((Date.now() - openAt) / 1000).toFixed(1)}s`);
      openAt = 0;
      lastText = '';
    }
  }

  function attach() {
    dialog = document.getElementById('verifyDialog');
    if (!dialog) return;
    const obs = new MutationObserver(check);
    obs.observe(dialog, { attributes: true, attributeFilter: ['class'], subtree: true, childList: true, characterData: true });
    const retry = document.getElementById('verifyRetry');
    if (retry) retry.addEventListener('click', () => log(`try-again pressed after ${((Date.now() - openAt) / 1000).toFixed(1)}s`), { passive: true });
    window.addEventListener('pagehide', () => { if (openAt) log(`page left with box open for ${((Date.now() - openAt) / 1000).toFixed(1)}s`); });
    check();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', attach, { once: true });
  else attach();
};
