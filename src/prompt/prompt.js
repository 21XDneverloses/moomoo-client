'use strict';
(() => {
  const info = window.mmcPrompt.init();
  if (!info) { window.mmcPrompt.done(null); return; }
  const msg = document.getElementById('msg');
  const val = document.getElementById('val');
  const show = document.getElementById('show');
  msg.textContent = info.message;
  if (!info.message) msg.hidden = true;
  val.value = info.def;
  if (/^#[0-9a-f]{3,8}$/i.test(info.accent || '')) {
    document.documentElement.style.setProperty('--accent', info.accent);
    document.documentElement.style.setProperty('--accent-dark', `color-mix(in srgb, ${info.accent} 75%, #000)`);
  }
  // A password stays hidden while typing, with a Show button.
  if (/pass(word|code)?|\bpin\b/i.test(info.message)) {
    val.type = 'password';
    show.hidden = false;
    show.addEventListener('click', () => {
      val.type = val.type === 'password' ? 'text' : 'password';
      show.textContent = val.type === 'password' ? 'Show' : 'Hide';
      val.focus();
    });
  }
  let sent = false;
  const done = (v) => { if (!sent) { sent = true; window.mmcPrompt.done(v); } };
  document.getElementById('ok').addEventListener('click', () => done(val.value));
  document.getElementById('cancel').addEventListener('click', () => done(null));
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); done(val.value); }
    else if (e.key === 'Escape') { e.preventDefault(); done(null); }
  });
  window.mmcPrompt.size(document.documentElement.scrollHeight);
  val.focus();
  val.select();
})();
