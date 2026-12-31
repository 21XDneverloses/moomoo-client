'use strict';
// Highlight reel: fetches a model once, only when you ask for it, and checks that it is complete.
const fs = require('fs'), crypto = require('crypto');
const plain = (m, more) => Object.assign(new Error(m), { plain: true, ...more });
// model: { url, sha256, mb }; mine: { cancelled, stop }; tell(0..1)
module.exports = async function get({ file, model, fetch, mine, tell, log = () => {}, what }) {
  if (fs.existsSync(file)) return; await fs.promises.mkdir(require('path').dirname(file), { recursive: true }); const part = file + '.part'; let fh = null;
  try {
    const ctl = new AbortController(); mine.stop = () => ctl.abort(); let r; let idle = 0; const alive = () => { clearTimeout(idle); idle = setTimeout(() => ctl.abort(), 45000); };
    try { alive(); r = await fetch(model.url, { signal: ctl.signal }); if (!r.ok || !r.body) throw new Error('HTTP ' + r.status);
      const total = Number(r.headers.get('content-length')) || model.mb * 1e6, sum = crypto.createHash('sha256'); let n = 0, last = 0; fh = await fs.promises.open(part, 'w');
      const rd = r.body.getReader(); for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); if (mine.cancelled) throw new Error('cancelled'); const b = Buffer.from(value.buffer, value.byteOffset, value.byteLength); await fh.writeFile(b); sum.update(b); n += b.length; if (n > model.mb * 2e6) throw new Error('too long'); if (Date.now() - last > 200) { last = Date.now(); tell(Math.min(1, n / total)); } }
      await fh.close(); fh = null; if (sum.digest('hex') !== model.sha256) throw plain('The download is damaged. Try again.');
    } catch (e) { if (mine.cancelled || e.plain) throw e; log(`download of ${what}: ${e.message}`); throw e.code === 'ENOSPC' ? plain(`The disk is full. ${what[0].toUpperCase() + what.slice(1)} needs ${model.mb} MB.`) : plain('The download didn\'t work. Check your internet connection and try again.'); } finally { clearTimeout(idle); }
    await fs.promises.rename(part, file);
  } finally { mine.stop = null; if (fh) await fh.close().catch(() => {}); await fs.promises.rm(part, { force: true }).catch(() => {}); }
};
module.exports.plain = plain;
