// Players' texture packs: upload, check by the owner, list, download.
// A Cloudflare Worker: D1 (DB) holds the list, KV (FILES) the zips and covers,
// the secret ADMIN_KEY is the checker's code. Nothing is public before it is approved.
//
// The client never trusts what it downloads: size, sha256, file names and picture
// types are checked again there (src/gallery.js), so a wrong sha256 in an upload
// only makes that one pack refuse to install.
//
//   GET  /index.json                     approved packs (same format as the GitHub list)
//   GET  /packs/<id>-<v>.zip, /covers/<id>-<v>.png   (not approved yet: checker and maker only)
//   POST /share     x-token, x-meta (JSON, URI encoded), body = cover + zip
//   GET  /mine      x-token              the packs you shared and where they are
//   POST /remove    x-token {id}         take your own pack down
//   POST /report    {id}
//   GET  /review    x-admin              waiting packs, and reported ones
//   POST /review    x-admin {id, version, do: approve | reject | takedown, note}
const MAX_ZIP = 8 * 1024 * 1024, MAX_COVER = 1024 * 1024, MAX_TOTAL = 800 * 1024 * 1024;   // KV free plan: 1 GB
const SHARES_A_DAY = 5, REPORTS_A_DAY = 20, WAITING_EACH = 3, WAITING_ALL = 200, LISTED = 300;
const CATS = ['hats', 'accessories', 'weapons', 'items', 'animals', 'icons', 'resources'];
const ID = /^p-[0-9a-f]{12}$/, TOKEN = /^[0-9a-f]{64}$/;
const FILE = /^\/(packs|covers)\/(p-[0-9a-f]{12})-(\d{1,6})\.(zip|png)$/;

const enc = new TextEncoder();
const hex = (b) => [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', enc.encode(s)));
const json = (o, status = 200, h = {}) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...h } });
class No extends Error { constructor(status, message) { super(message); this.status = status; } }
const clean = (s, max) => (typeof s === 'string' ? s.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : '');

// addresses are only kept as a keyed hash, for the daily limits
async function who(req, env) {
  const k = await crypto.subtle.importKey('raw', enc.encode('ip:' + env.ADMIN_KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(req.headers.get('cf-connecting-ip') || 'none'))).slice(0, 32);
}
async function limit(req, env, kind, max) {
  const day = Math.floor(Date.now() / 86400000), w = await who(req, env);
  const r = await env.DB.prepare('INSERT INTO uses (who, day, kind, n) VALUES (?, ?, ?, 1) ON CONFLICT DO UPDATE SET n = n + 1 RETURNING n').bind(w, day, kind).first();
  if (r.n === 1) await env.DB.prepare('DELETE FROM uses WHERE day < ?').bind(day - 1).run();
  if (r.n > max) throw new No(429, 'That\'s enough for today. Try again tomorrow.');
  return w;
}
async function admin(req, env) {
  const k = req.headers.get('x-admin');
  return !!(k && env.ADMIN_KEY && env.ADMIN_KEY.length >= 32 && await sha('a' + k) === await sha('a' + env.ADMIN_KEY));
}
async function owner(req) {
  const t = req.headers.get('x-token') || '';
  if (!TOKEN.test(t)) throw new No(400, 'This client has no maker code.');
  return sha('owner:' + t);
}
async function body(req, max) {   // never holds more than max
  if (Number(req.headers.get('content-length') || 0) > max) throw new No(413, 'Too big: 8 MB at most.');
  const parts = []; let n = 0;
  if (req.body) for await (const c of req.body) { n += c.length; if (n > max) throw new No(413, 'Too big: 8 MB at most.'); parts.push(c); }
  const out = new Uint8Array(n); let at = 0;
  for (const c of parts) { out.set(c, at); at += c.length; }
  return out;
}
async function small(req) { try { const o = JSON.parse(new TextDecoder().decode(await body(req, 4096))); if (o && typeof o === 'object') return o; } catch (e) { if (e instanceof No) throw e; } throw new No(400, 'Bad request.'); }

const entry = (r) => ({ id: r.id, name: r.name, author: r.author, license: '', about: r.about, version: r.version, date: new Date(r.created).toISOString().slice(0, 10),
  file: `packs/${r.id}-${r.version}.zip`, bytes: r.bytes, sha256: r.sha256, cover: `covers/${r.id}-${r.version}.png`, coverSha256: r.cover_sha256, counts: JSON.parse(r.counts) });
const drop = (env, id, version) => Promise.all([env.FILES.delete(`packs/${id}-${version}.zip`), env.FILES.delete(`covers/${id}-${version}.png`)]);
let kept = null;   // the list, for half a minute

async function index(env) {
  if (!kept || Date.now() - kept.at > 30000) {
    const { results } = await env.DB.prepare('SELECT * FROM packs WHERE status = \'live\' ORDER BY created DESC LIMIT ?').bind(LISTED).all();
    kept = { at: Date.now(), text: JSON.stringify({ v: 1, packs: results.map(entry) }) };
  }
  return new Response(kept.text, { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=30' } });
}
async function file(req, env, m) {
  const [, dir, id, v, ext] = m;
  if ((dir === 'packs') !== (ext === 'zip')) throw new No(404, 'Not found.');
  const r = await env.DB.prepare('SELECT status, owner FROM packs WHERE id = ? AND version = ?').bind(id, Number(v)).first();
  const live = r && r.status === 'live';
  if (!r || !(live || (r.status === 'pending' && (await admin(req, env) || (req.headers.get('x-token') && await owner(req) === r.owner))))) throw new No(404, 'Not found.');
  const f = await env.FILES.get(`${dir}/${id}-${v}.${ext}`, { type: 'stream' });
  if (!f) throw new No(404, 'Not found.');
  return new Response(f, { headers: { 'content-type': ext === 'zip' ? 'application/zip' : 'image/png', 'x-content-type-options': 'nosniff', 'cache-control': live ? 'max-age=3600' : 'no-store' } });
}
async function share(req, env) {
  const me = await owner(req);
  let m; try { m = JSON.parse(decodeURIComponent(req.headers.get('x-meta') || '')); } catch { m = null; }
  if (!m || typeof m !== 'object') throw new No(400, 'Bad request.');
  const name = clean(m.name, 34), author = clean(m.author, 24), about = clean(m.about, 240), cb = m.coverBytes;
  if (name.length < 2) throw new No(400, 'Give the pack a name.');
  if (author.length < 2) throw new No(400, 'Give a maker name.');
  if (!TOKEN.test(m.sha256) || !TOKEN.test(m.coverSha256) || !Number.isInteger(cb) || cb < 24 || cb > MAX_COVER) throw new No(400, 'Bad request.');
  const counts = {};
  for (const c of CATS) { const n = m.counts && m.counts[c]; if (Number.isInteger(n) && n > 0) counts[c] = Math.min(n, 999); }
  if (!Object.keys(counts).length) throw new No(400, 'There are no textures in that pack.');
  // an update of your own pack keeps its id
  let id = 'p-' + hex(crypto.getRandomValues(new Uint8Array(6))), version = 1;
  if (m.id != null) {
    if (!ID.test(m.id)) throw new No(400, 'Bad request.');
    const old = await env.DB.prepare('SELECT MAX(version) AS v, MIN(owner) AS o FROM packs WHERE id = ?').bind(m.id).first();
    if (!old || old.o !== me) throw new No(403, 'That pack isn\'t yours.');
    id = m.id; version = old.v + 1;
  }
  const q = await env.DB.prepare('SELECT (SELECT COUNT(*) FROM packs WHERE status = \'pending\' AND owner = ?1 AND id <> ?2) AS mine, (SELECT COUNT(*) FROM packs WHERE status = \'pending\') AS waiting, (SELECT COALESCE(SUM(bytes), 0) FROM packs WHERE status IN (\'pending\', \'live\')) AS total').bind(me, id).first();
  if (q.mine >= WAITING_EACH) throw new No(429, `You have ${WAITING_EACH} packs waiting to be checked already.`);
  if (q.waiting >= WAITING_ALL || q.total >= MAX_TOTAL) throw new No(503, 'The gallery is full right now. Try again later.');
  await limit(req, env, 'share', SHARES_A_DAY);
  const b = await body(req, MAX_ZIP + cb), cover = b.subarray(0, cb), zip = b.subarray(cb);
  const at = (a, l) => l.every((x, i) => a[i] === x);
  if (zip.length < 100 || !at(zip, [0x50, 0x4b, 3, 4]) || !at(cover, [0x89, 0x50, 0x4e, 0x47])) throw new No(400, 'The upload came out broken. Try again.');
  await env.FILES.put(`packs/${id}-${version}.zip`, zip);
  await env.FILES.put(`covers/${id}-${version}.png`, cover);
  // an older upload of this pack that nobody checked yet is replaced
  const { results: old } = await env.DB.prepare('SELECT version FROM packs WHERE id = ? AND status = \'pending\'').bind(id).all();
  await env.DB.batch([
    env.DB.prepare('UPDATE packs SET status = \'removed\' WHERE id = ? AND status = \'pending\'').bind(id),
    env.DB.prepare('INSERT INTO packs (id, version, owner, status, name, author, about, counts, bytes, sha256, cover_sha256, created) VALUES (?, ?, ?, \'pending\', ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(id, version, me, name, author, about, JSON.stringify(counts), zip.length, m.sha256, m.coverSha256, Date.now())]);
  for (const o of old) await drop(env, id, o.version);
  return json({ id, version });
}
async function mine(req, env) {
  const { results } = await env.DB.prepare('SELECT id, version, status, name, note, created FROM packs WHERE owner = ? AND (status <> \'removed\' OR note <> \'\') ORDER BY created DESC LIMIT 100').bind(await owner(req)).all();
  return json({ packs: results });
}
async function remove(req, env) {
  const me = await owner(req), { id } = await small(req);
  const { results } = await env.DB.prepare('SELECT version FROM packs WHERE id = ? AND owner = ?').bind(String(id), me).all();
  if (!results.length) throw new No(404, 'That pack isn\'t there any more.');
  await env.DB.prepare('UPDATE packs SET status = \'removed\', note = \'\' WHERE id = ? AND owner = ?').bind(id, me).run();
  kept = null;
  for (const r of results) await drop(env, id, r.version);
  return json({ ok: true });
}
async function report(req, env) {
  const { id } = await small(req);
  if (!ID.test(id) || !await env.DB.prepare('SELECT 1 FROM packs WHERE id = ? AND status = \'live\'').bind(id).first()) throw new No(404, 'That pack isn\'t there any more.');
  const w = await limit(req, env, 'report', REPORTS_A_DAY);
  await env.DB.prepare('INSERT OR IGNORE INTO reports (id, who, created) VALUES (?, ?, ?)').bind(id, w, Date.now()).run();
  return json({ ok: true });
}
async function queue(env) {
  const a = await env.DB.prepare('SELECT p.*, EXISTS (SELECT 1 FROM packs l WHERE l.id = p.id AND l.status = \'live\') AS had FROM packs p WHERE status = \'pending\' ORDER BY created LIMIT 200').all();
  const r = await env.DB.prepare('SELECT r.id, COUNT(*) AS n FROM reports r JOIN packs p ON p.id = r.id AND p.status = \'live\' GROUP BY r.id').all();
  return json({ waiting: a.results.map((x) => ({ ...entry(x), isUpdate: !!x.had })), reports: Object.fromEntries(r.results.map((x) => [x.id, x.n])) });
}
async function review(req, env) {
  const o = await small(req), note = clean(o.note, 200) || (o.do === 'takedown' ? 'Taken down by the gallery.' : '');
  const r = await env.DB.prepare('SELECT status FROM packs WHERE id = ? AND version = ?').bind(String(o.id), Number(o.version) || 0).first();
  const want = o.do === 'takedown' ? 'live' : 'pending';
  if (!['approve', 'reject', 'takedown'].includes(o.do)) throw new No(400, 'Bad request.');
  if (!r || r.status !== want) throw new No(409, 'That pack changed in the meantime. Press Refresh.');
  const set = (s) => env.DB.prepare('UPDATE packs SET status = ?, note = ? WHERE id = ? AND version = ? AND status = ?').bind(s, note, o.id, o.version, want);
  if (o.do === 'approve') {
    const { results: old } = await env.DB.prepare('SELECT version FROM packs WHERE id = ? AND status = \'live\'').bind(o.id).all();
    await env.DB.batch([env.DB.prepare('UPDATE packs SET status = \'removed\' WHERE id = ? AND status = \'live\'').bind(o.id), set('live'), env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(o.id)]);
    for (const x of old) await drop(env, o.id, x.version);
  } else {
    await set(o.do === 'reject' ? 'rejected' : 'removed').run();
    if (o.do === 'takedown') await env.DB.prepare('DELETE FROM reports WHERE id = ?').bind(o.id).run();
    await drop(env, o.id, o.version);
  }
  kept = null;
  return json({ ok: true });
}

export default {
  async fetch(req, env) {
    try {
      const p = new URL(req.url).pathname, go = req.method + ' ' + p;
      if (req.method === 'GET') { const m = FILE.exec(p); if (m) return await file(req, env, m); }
      if (go === 'GET /index.json') return await index(env);
      if (go === 'POST /share') return await share(req, env);
      if (go === 'GET /mine') return await mine(req, env);
      if (go === 'POST /remove') return await remove(req, env);
      if (go === 'POST /report') return await report(req, env);
      if (p === '/review') {
        if (!await admin(req, env)) throw new No(403, 'That checker code isn\'t right.');
        if (req.method === 'GET') return await queue(env);
        if (req.method === 'POST') return await review(req, env);
      }
      throw new No(404, 'Not found.');
    } catch (e) {
      if (e instanceof No) return json({ error: e.message }, e.status);
      console.error(e.stack || e);
      return json({ error: 'The gallery has a problem right now. Try again later.' }, 500);
    }
  },
};
