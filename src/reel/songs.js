'use strict';
// Highlight reel: the song file you add. It is copied, so the reel still has it when yours moves.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const plain = (m) => Object.assign(new Error(m), { plain: true });

module.exports = function createSongs({ dir }) {
  async function own(from) {
    const st = await fs.promises.stat(from).catch(() => { throw plain('That file can\'t be opened.'); }); if (!st.size) throw plain('That file is empty.'); if (st.size > 200e6) throw plain('That file is too large (200 MB at most).');
    await fs.promises.mkdir(dir, { recursive: true }); const file = 'own-' + crypto.createHash('sha1').update(from + st.size + st.mtimeMs).digest('hex').slice(0, 16) + '.song', to = path.join(dir, file);
    if (!fs.existsSync(to)) { try { await fs.promises.copyFile(from, to + '.part'); await fs.promises.rename(to + '.part', to); } catch (e) { await fs.promises.rm(to + '.part', { force: true }).catch(() => {}); throw e.code === 'ENOSPC' ? plain('The disk is full, so the song could not be copied.') : e; } }
    return { file, title: path.basename(from).replace(/\.[^.]+$/, '').replace(/\s+/g, ' ').trim().slice(0, 120) || 'My song', by: '', licence: '', note: '', page: '', from: 'Your own file' };
  }
  const drop = (file) => fs.promises.rm(path.join(dir, path.basename(file)), { force: true }).catch(() => {});
  async function sweep(keep) { for (const f of await fs.promises.readdir(dir).catch(() => [])) if (f !== keep) await drop(f); }
  return { own, drop, sweep };
};
