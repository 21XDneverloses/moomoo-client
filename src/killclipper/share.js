'use strict';
// "Share link": uploads one clip, only after Share was pressed and confirmed, to
// catbox.moe, a public file host that needs no account and keeps files for
// good. Without an account an upload can't be deleted again, so the page says
// that first. Only the video is sent: a neutral file name, no title, no names.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const https = require('https');
const crypto = require('crypto');

const MAX_BYTES = 195e6;        // the host takes 200 MB
const MAX_MS = 200000;          // longer (live sessions) can't fit at a decent quality

// -> the link the host answers with (plain text)
function post(api, file, bytes, onProgress) {
  return new Promise((resolve, reject) => {
    const u = new URL(api), mark = '----mmc' + crypto.randomBytes(12).toString('hex');
    const head = Buffer.from(`--${mark}\r\ncontent-disposition: form-data; name="reqtype"\r\n\r\nfileupload\r\n--${mark}\r\ncontent-disposition: form-data; name="fileToUpload"; filename="clip.mp4"\r\ncontent-type: video/mp4\r\n\r\n`);
    const tail = Buffer.from(`\r\n--${mark}--\r\n`);
    const req = (u.protocol === 'http:' ? http : https).request(u, { method: 'POST', headers: {
      'content-type': 'multipart/form-data; boundary=' + mark, 'content-length': head.length + bytes + tail.length, 'user-agent': 'MooMooClient' } }, (res) => {
      let text = ''; res.setEncoding('utf8');
      res.on('data', (d) => { if (text.length < 1e4) text += d; });
      res.on('end', () => {
        text = text.trim();
        // only a link to a file on the host itself is ever copied
        if (res.statusCode === 200 && /^https?:\/\/[a-z0-9.:-]+\/[a-z0-9]+\.mp4$/i.test(text) && fromHost(text, u)) resolve(text);
        else reject(Object.assign(new Error(`The file host refused the clip (${res.statusCode}). Try again later.`), { plain: true }));
      });
    });
    req.setTimeout(60000, () => req.destroy(new Error('timeout')));
    req.on('error', reject);
    req.write(head);
    let sent = 0;
    const s = fs.createReadStream(file);
    s.on('data', (d) => { sent += d.length; onProgress(sent / bytes); });
    s.on('error', (e) => req.destroy(e));
    s.on('end', () => req.end(tail));
    s.pipe(req, { end: false });
  });
}
const fromHost = (link, api) => { const h = new URL(link).hostname; return h === api.hostname || h.endsWith('.' + api.hostname); };

module.exports = function createShare({ api, BrowserWindow, session, ipcMain, log }) {
  let busy = false, held = false, converter = null;
  // An H.264 copy in the temp folder, made in its own window: by the graphics card,
  // or by the processor if the card can't.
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
          if (what === 'ready') { converter = w; w.webContents.send('kc:hold', held); }
          if (what === 'ready') w.webContents.send('kc:convert', { from, to, maxBytes: MAX_BYTES, ways: process.env.MMC_KC_WAYS ? process.env.MMC_KC_WAYS.split(',') : undefined });
          else if (what === 'progress') onProgress(x);
          else { clearTimeout(timer); if (what === 'done') { log(`killclipper share copy ${x.by} ${x.codec} ${x.fps}fps frames=${x.frames}/${x.of}${x.why.length ? ' (' + x.why.join('; ') + ')' : ''}`); resolve(x); } else reject(new Error(x)); }
        };
        ipcMain.on('kc:convert', listen); alive();
        w.webContents.on('render-process-gone', () => reject(new Error('converting stopped')));
        w.loadFile(path.join(__dirname, 'convert.html')).catch(reject);
      });
      return to;
    } catch (e) { await fs.promises.rm(to, { force: true }).catch(() => {}); throw e; } finally { converter = null; ipcMain.removeListener('kc:convert', listen); if (!w.isDestroyed()) w.destroy(); }
  }
  return {
    on: !!api,
    // a match started or ended: converting on the processor waits for its end
    hold(v) { held = v; if (converter && !converter.isDestroyed()) converter.webContents.send('kc:hold', v); },
    // -> { url, original }; original: the clip's own H.265 file was sent
    async upload(clip, file, onProgress) {
      if (busy) throw Object.assign(new Error('Another clip is being shared. Wait for it to finish.'), { plain: true });
      if (clip.durMs > MAX_MS) throw Object.assign(new Error('That recording is too long for a link (3 minutes at most). Share a clip instead.'), { plain: true });
      busy = true;
      let tmp = null, original = false;
      try {
        let send = file, bytes = (await fs.promises.stat(file)).size;
        if (clip.codec === 'H.265' || bytes > MAX_BYTES) {
          try { tmp = await convert(file, (p) => onProgress('convert', p)); } catch (e) {
            log('killclipper share convert failed: ' + e.message);
            original = clip.codec === 'H.265';          // still a link: most browsers play it
          }
          if (tmp) { send = tmp; bytes = (await fs.promises.stat(tmp)).size; }
        }
        if (bytes > MAX_BYTES) throw Object.assign(new Error('That clip is too large for a link.'), { plain: true });
        onProgress('upload', 0);
        const url = await post(api, send, bytes, (p) => onProgress('upload', p));
        log(`killclipper shared ${(bytes / 1e6).toFixed(1)}MB converted=${tmp ? 1 : 0}`);
        return { url, original };
      } finally { busy = false; if (tmp) fs.promises.rm(tmp, { force: true }).catch(() => {}); }
    },
  };
};
