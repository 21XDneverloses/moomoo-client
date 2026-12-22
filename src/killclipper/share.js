'use strict';
// "Share link": uploads one clip, only when its Share button was pressed, to the
// client's own clip host (share/worker.js), and takes it down again on request.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');

const MAX_BYTES = 95e6;         // the host's limit
const MAX_MS = 200000;          // longer (live sessions) can't fit at a decent quality

function call(method, url, { file, bytes, token, onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = (u.protocol === 'http:' ? http : https).request(u, { method, headers: {
      ...(file ? { 'content-type': 'video/mp4', 'content-length': bytes } : {}), ...(token ? { authorization: 'Bearer ' + token } : {}) } }, (res) => {
      let text = ''; res.setEncoding('utf8');
      res.on('data', (d) => { if (text.length < 1e5) text += d; });
      res.on('end', () => {
        let j = {}; try { j = JSON.parse(text); } catch { /* not ours */ }
        if (res.statusCode === 200 && !j.error) resolve(j);
        else reject(Object.assign(new Error(j.error || `The clip host answered ${res.statusCode}.`), { status: res.statusCode, plain: true }));
      });
    });
    req.setTimeout(60000, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    if (!file) { req.end(); return; }
    let sent = 0;
    const s = fs.createReadStream(file);
    s.on('data', (d) => { sent += d.length; if (onProgress) onProgress(sent / bytes); });
    s.on('error', (e) => req.destroy(e));
    s.pipe(req);
  });
}

module.exports = function createShare({ base, BrowserWindow, session, ipcMain, log, testSoftware }) {
  let busy = false;
  // An H.264 copy in the temp folder, made by the graphics card in its own window.
  async function convert(from, onProgress) {
    const to = path.join(os.tmpdir(), `kc-share-${process.pid}-${Date.now()}.mp4`);
    const ses = session.fromPartition('killclipper-convert');
    ses.webRequest.onBeforeRequest((r, cb) => cb({ cancel: !/^(file|devtools|blob|data):/.test(r.url) }));
    const w = new BrowserWindow({ show: false, width: 200, height: 100, skipTaskbar: true, focusable: false, title: 'Killclipper',
      webPreferences: { session: ses, backgroundThrottling: false, nodeIntegration: true, contextIsolation: false, sandbox: false, spellcheck: false } });
    let listen;
    try {
      await new Promise((resolve, reject) => {
        let timer = 0;
        const alive = () => { clearTimeout(timer); timer = setTimeout(() => reject(new Error('converting got stuck')), 30000); };
        listen = (e, what, x) => {
          if (w.isDestroyed() || e.sender !== w.webContents) return;
          alive();
          if (what === 'ready') w.webContents.send('kc:convert', { from, to, maxBytes: MAX_BYTES, testSoftware });
          else if (what === 'progress') onProgress(x);
          else { clearTimeout(timer); if (what === 'done') resolve(x); else reject(new Error(x)); }
        };
        ipcMain.on('kc:convert', listen); alive();
        w.webContents.on('render-process-gone', () => reject(new Error('converting stopped')));
        w.loadFile(path.join(__dirname, 'convert.html')).catch(reject);
      });
      return to;
    } catch (e) { fs.promises.rm(to, { force: true }).catch(() => {}); throw e; } finally { ipcMain.removeListener('kc:convert', listen); if (!w.isDestroyed()) w.destroy(); }
  }
  return {
    on: !!base,
    // -> { url, id, token, expires }
    async upload(clip, file, onProgress) {
      if (busy) throw Object.assign(new Error('Another clip is being shared. Wait for it to finish.'), { plain: true });
      if (clip.durMs > MAX_MS) throw Object.assign(new Error('That recording is too long for a link (3 minutes at most). Share a clip instead.'), { plain: true });
      busy = true;
      let tmp = null;
      try {
        let send = file, bytes = (await fs.promises.stat(file)).size;
        if (clip.codec === 'H.265' || bytes > MAX_BYTES) {
          try { tmp = await convert(file, (p) => onProgress('convert', p)); } catch (e) {
            log('killclipper share convert failed: ' + e.message);
            throw Object.assign(new Error('Couldn\'t make a copy that plays in every browser. Set Format to H.264 for clips you want to share.'), { plain: true });
          }
          send = tmp; bytes = (await fs.promises.stat(tmp)).size;
        }
        if (bytes > MAX_BYTES) throw Object.assign(new Error('That clip is too large for a link.'), { plain: true });
        onProgress('upload', 0);
        const r = await call('POST', `${base}/v1/clip?title=${encodeURIComponent(clip.title)}`, { file: send, bytes, onProgress: (p) => onProgress('upload', p) });
        if (!/^https?:\/\//.test(r.url || '') || new URL(r.url).origin !== new URL(base).origin) throw new Error('bad answer');
        log(`killclipper shared ${(bytes / 1e6).toFixed(1)}MB converted=${tmp ? 1 : 0}`);
        return { url: r.url, id: String(r.id), token: String(r.token), expires: Number(r.expires) || 0 };
      } finally { busy = false; if (tmp) fs.promises.rm(tmp, { force: true }).catch(() => {}); }
    },
    async takeDown(s) {
      try { await call('DELETE', `${base}/v1/clip/${encodeURIComponent(s.id)}`, { token: s.token }); } catch (e) { if (e.status !== 404) throw e; }
    },
  };
};
