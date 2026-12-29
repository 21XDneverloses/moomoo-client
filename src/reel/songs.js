'use strict';
// Highlight reel: song search and download. Only libraries whose songs may be
// downloaded and used in videos: Openverse (Jamendo, Wikimedia and others) and the
// Internet Archive's net labels, both without an account. Songs whose licence
// forbids changes ("ND") are left out, because cutting one to a video is a change.
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const OPENVERSE = 'https://api.openverse.org/v1/audio/', ARCHIVE = 'https://archive.org';
const MAX_BYTES = 80e6, MIN_MS = 15000, MAX_MS = 15 * 60000, WAIT = 15000, STALL = 20000;
const text = (v, n = 120) => String(v == null ? '' : Array.isArray(v) ? v.join(', ') : v).replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const plain = (m, code) => Object.assign(new Error(m), { plain: true, code });
const OFFLINE = 'Can\'t reach the song libraries. Check your internet connection and try again.';

// 'https://creativecommons.org/licenses/by-nc/4.0/' or 'by-nc' -> { id, name, note } or null when it may not be used
function licence(v, version) {
  const s = String(v || '').toLowerCase(), m = /licenses\/([a-z-]+)(?:\/([\d.]+))?/.exec(s), id = /publicdomain\/zero|^cc0$/.test(s) ? 'cc0' : /publicdomain|^pdm$/.test(s) ? 'pdm' : m ? m[1] : s;
  if (id === 'cc0' || id === 'pdm') return { id, name: id === 'cc0' ? 'CC0' : 'Public domain', note: 'Free to use' };
  if (!/^by(-nc)?(-sa)?$/.test(id)) return null;
  return { id, name: ('CC ' + id.toUpperCase() + ' ' + (version || (m && m[2]) || '')).trim(), note: ['Name the artist', /nc/.test(id) ? 'not in videos that earn money' : '', /sa/.test(id) ? 'share the video under the same licence' : ''].filter(Boolean).join(', ') };
}
const lengthMs = (v) => { if (v == null || v === '') return 0; const p = String(v).split(':').map(Number); return p.some((x) => !Number.isFinite(x)) ? 0 : p.reduce((a, x) => a * 60 + x, 0) * 1000; };
const secure = (u, allow) => { try { const x = new URL(u); if (x.protocol === 'http:' && !allow) x.protocol = 'https:'; return x.protocol === 'https:' || (allow && x.origin === new URL(allow).origin) ? x.href : ''; } catch { return ''; } };

module.exports = function createSongs({ dir, fetch, log = () => {}, test = '' }) {      // test: a stand-in server's address
  const openverse = test ? test + '/openverse' : OPENVERSE, archive = test || ARCHIVE;
  let found = new Map(), search = null, getting = null;
  async function json(url, signal) {
    const c = new AbortController(), t = setTimeout(() => c.abort(), WAIT), stop = () => c.abort(); signal.addEventListener('abort', stop);
    try { const r = await fetch(url, { signal: c.signal, headers: { accept: 'application/json' } }); if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status }); return await r.json(); } finally { clearTimeout(t); signal.removeEventListener('abort', stop); }
  }
  async function fromOpenverse(q, signal) {
    const p = new URLSearchParams({ q, license: 'by,by-sa,by-nc,by-nc-sa,cc0,pdm', excluded_source: 'freesound', page_size: '20' }), r = await json(openverse + '?' + p, signal);
    return (r.results || []).map((x) => ({ title: text(x.title), by: text(x.creator), ms: Number(x.duration) || 0, lic: licence(x.license, x.license_version), url: secure(x.url, test), page: secure(x.foreign_landing_url || '', test), from: ({ jamendo: 'Jamendo', wikimedia_audio: 'Wikimedia Commons', ccmixter: 'ccMixter' })[x.source] || text(x.source, 30) || 'Openverse' }));
  }
  async function fromArchive(q, signal) {
    const words = q.match(/[\p{L}\p{N}]+/gu) || []; if (!words.length) return [];
    const u = new URL(archive + '/advancedsearch.php'); u.search = new URLSearchParams([['q', `mediatype:audio AND collection:netlabels AND licenseurl:*creativecommons* AND -licenseurl:*nd* AND (${words.map((w) => w.toLowerCase()).join(' AND ')})`], ...['identifier', 'title', 'creator', 'licenseurl'].map((f) => ['fl[]', f]), ['sort[]', 'downloads desc'], ['rows', '8'], ['output', 'json']]);
    const docs = ((await json(u.href, signal)).response || {}).docs || [];
    const albums = await Promise.all(docs.filter((d) => /^[\w.-]+$/.test(d.identifier) && licence(d.licenseurl)).map((d) => json(`${archive}/metadata/${d.identifier}`, signal).then((m) => {
      const seen = new Set(), list = (m.files || []).filter((f) => /\.mp3$/i.test(f.name) && !/_64kb\.mp3$/i.test(f.name)).filter((f) => { const k = (f.title || f.name).toLowerCase(); return !seen.has(k) && seen.add(k); });
      const hit = list.filter((f) => words.some((w) => String(f.title || '').toLowerCase().includes(w.toLowerCase())));
      return [...new Set([...hit, ...list])].slice(0, 3).map((f) => ({ title: text(f.title || f.name.replace(/^.*\//, '').replace(/\.mp3$/i, '')), by: text(f.artist || f.creator || d.creator), ms: lengthMs(f.length), bytes: Number(f.size) || 0, lic: licence(d.licenseurl), url: secure(`${archive}/download/${d.identifier}/${f.name.split('/').map(encodeURIComponent).join('/')}`, test), page: secure(`${archive}/details/${d.identifier}`, test), from: 'Internet Archive' }));
    }).catch(() => [])));
    return albums.flat();
  }
  // -> { songs: [{ id, title, by, ms, licence, note, page, from }] } or { error }
  async function find(q) {
    q = text(q, 100); if (search) search.abort(); const mine = search = new AbortController();
    if (!q) return { error: 'Type a song, an artist or a style first.' };
    const got = await Promise.allSettled([fromOpenverse(q, mine.signal), fromArchive(q, mine.signal)]);
    if (mine.signal.aborted) return { stale: true };
    search = null; got.forEach((g, i) => { if (g.status === 'rejected') log(`song search ${['openverse', 'archive'][i]}: ${g.reason && (g.reason.cause && g.reason.cause.code || g.reason.message)}`); });
    if (got.every((g) => g.status === 'rejected')) return { error: got.some((g) => g.reason.status === 429) ? 'The song libraries are busy. Wait a minute and search again.' : got.every((g) => g.reason.status) ? 'The song libraries have a problem right now. Try again later.' : OFFLINE };
    const seen = new Set(), list = []; found = new Map();
    for (const x of got.flatMap((g) => g.value || [])) {
      const k = (x.title + '|' + x.by).toLowerCase(); if (!x.url || !x.lic || !x.title || seen.has(k) || (x.ms && (x.ms < MIN_MS || x.ms > MAX_MS)) || x.bytes > MAX_BYTES) continue; seen.add(k);
      const id = crypto.createHash('sha1').update(x.url).digest('hex').slice(0, 16), s = { id, title: x.title, by: x.by || 'Unknown artist', ms: x.ms, licence: x.lic.name, note: x.lic.note, page: x.page, from: x.from };
      found.set(id, { ...s, url: x.url }); list.push(s);
    }
    if (list.length) return { songs: list };
    return { error: got.some((g) => g.status === 'rejected') ? `No songs found for "${q}", but one library didn't answer. Try again in a moment.` : `No songs found for "${q}". Try fewer words, or a style like "phonk" or "drum and bass".` };
  }
  // The sound of a result, to listen to it
  async function listen(id, range, signal) { const s = found.get(id); if (!s) return null; return fetch(s.url, { signal, headers: range ? { range } : {} }); }

  // Downloads a result -> { song: { file, title, by, licence, note, page, from } }. Throws plain errors.
  async function get(id, progress) {
    const s = found.get(id); if (!s) throw plain('Search for that song again first.');
    if (getting) getting.abort(); const c = getting = new AbortController(), file = id + '.song', to = path.join(dir, file), part = `${to}.${Date.now()}.part`;
    if (fs.existsSync(to)) { getting = null; return { ...s, file, url: undefined }; }
    await fs.promises.mkdir(dir, { recursive: true });
    let slow = false, timer = 0, fh = null; const alive = () => { clearTimeout(timer); timer = setTimeout(() => { slow = true; c.abort(); }, STALL * (test ? 0.1 : 1)); };
    try {
      alive(); const r = await fetch(s.url, { signal: c.signal });
      if (!r.ok || !r.body) throw plain(r.status === 404 || r.status === 403 ? 'That song isn\'t available any more. Pick another one.' : 'The song library didn\'t send that song. Try again or pick another one.');
      if (/^text\/|json/i.test(r.headers.get('content-type') || '')) throw plain('That song can\'t be downloaded. Pick another one.');
      const all = Number(r.headers.get('content-length')) || 0; if (all > MAX_BYTES) throw plain('That song is too large. Pick a shorter one.');
      fh = await fs.promises.open(part, 'w'); let n = 0; const rd = r.body.getReader();
      for (;;) { const { done, value } = await rd.read(); if (done) break; alive(); n += value.length; if (n > MAX_BYTES) { c.abort(); throw plain('That song is too large. Pick a shorter one.'); } await fh.write(value); progress(all ? Math.min(1, n / all) : 0, n); }
      if (!n || (all && n < all && !r.headers.get('content-encoding'))) throw plain('The download stopped halfway. Try again.');
      await fh.close(); fh = null; await fs.promises.rename(part, to); return { ...s, file, url: undefined };
    } catch (e) {
      if (e.plain) throw e; if (slow) throw plain('The download stopped halfway. Try again.'); if (c.signal.aborted) throw plain('', 'cancelled');
      if (e.code === 'ENOSPC') throw plain('The disk is full, so the song could not be saved.');
      log('song download: ' + (e.cause && e.cause.code || e.message)); throw plain('The download failed. Check your internet connection and try again.');
    } finally { clearTimeout(timer); if (fh) await fh.close().catch(() => {}); await fs.promises.rm(part, { force: true }).catch(() => {}); if (getting === c) getting = null; }
  }
  // A song file of your own is copied, so the reel still has it when yours moves.
  async function own(from) {
    const st = await fs.promises.stat(from); if (!st.size) throw plain('That file is empty.'); if (st.size > 200e6) throw plain('That file is too large (200 MB at most).');
    await fs.promises.mkdir(dir, { recursive: true }); const file = 'own-' + crypto.createHash('sha1').update(from + st.size + st.mtimeMs).digest('hex').slice(0, 16) + '.song', to = path.join(dir, file);
    if (!fs.existsSync(to)) { try { await fs.promises.copyFile(from, to + '.part'); await fs.promises.rename(to + '.part', to); } catch (e) { await fs.promises.rm(to + '.part', { force: true }).catch(() => {}); throw e.code === 'ENOSPC' ? plain('The disk is full, so the song could not be copied.') : e; } }
    return { file, title: text(path.basename(from).replace(/\.[^.]+$/, '')) || 'My song', by: '', licence: '', note: '', page: '', from: 'Your own file' };
  }
  const drop = (file) => fs.promises.rm(path.join(dir, path.basename(file)), { force: true }).catch(() => {});
  async function sweep(keep) { for (const f of await fs.promises.readdir(dir).catch(() => [])) if (f !== keep) await drop(f); }
  return { find, listen, get, own, drop, sweep, cancel() { if (getting) getting.abort(); }, stop() { if (search) search.abort(); if (getting) getting.abort(); }, busy: () => !!getting };
};
module.exports.licence = licence;
