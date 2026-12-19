'use strict';
// Texture Packs: hands the game's own textures to the app (preload world), so
// the launcher can show them and Export Default Pack can save them. Image
// files are read from the game's server ("?mmc=d" so a pack's replacement is
// not what comes back); world and building pictures are drawn by the game's
// own code in the page (texpage.js). Only what the app doesn't have yet.
let running = null;
module.exports = function syncDefaults(ipcRenderer, force) {
  if (running) return running;
  running = (async () => {
    const missing = force ? require('./launcher/texcatalog').ALL : await ipcRenderer.invoke('mmc:tex', 'missingDefaults');
    if (!Array.isArray(missing) || !missing.length) return 0;
    const out = {};
    const files = missing.filter((k) => !/^(world|items)\//.test(k));
    for (let i = 0; i < files.length; i += 8) {
      await Promise.all(files.slice(i, i + 8).map(async (k) => {
        try {
          const r = await fetch('./img/' + k + '?mmc=d', { cache: 'no-store' });
          if (r.ok) out[k] = new Uint8Array(await r.arrayBuffer());
        } catch (e) { /* not on the server */ }
      }));
    }
    if (missing.some((k) => /^(world|items)\//.test(k))) {
      const id = Math.random().toString(36).slice(2);
      const drawn = await new Promise((done) => {
        const t = setTimeout(() => { window.removeEventListener('message', on); done({}); }, 3000);
        function on(e) {
          const d = e.data;
          if (e.source !== window || !d || d.__mmc !== 'tex-defaults' || d.id !== id) return;
          clearTimeout(t); window.removeEventListener('message', on); done(d.images || {});
        }
        window.addEventListener('message', on);
        window.postMessage({ __mmc: 'tex-defaults-req', id }, '*');
      });
      for (const [k, url] of Object.entries(drawn)) {
        if (!missing.includes(k) || typeof url !== 'string') continue;
        const b64 = url.split(',')[1] || '';
        out[k] = Uint8Array.from(Buffer.from(b64, 'base64'));
      }
    }
    if (!Object.keys(out).length) return 0;
    const r = await ipcRenderer.invoke('mmc:tex', 'saveDefaults', out);
    return (r && r.saved) || 0;
  })().finally(() => { running = null; });
  return running;
};
