// A local copy of the players' gallery server (server/gallery/worker.js in the real Workers
// runtime, through wrangler dev), and the whole path through src/gallery.js:
// share, check, approve, install, update, report, take down, limits.
//   WRANGLER=<folder with wrangler installed> node test/players-server.js
'use strict';
const fs = require('fs'), os = require('os'), path = require('path'), { spawn, execFileSync } = require('child_process');
const SRC = path.join(__dirname, '..', 'server', 'gallery'), WR = process.env.WRANGLER || path.join(__dirname, '..');
const KEY = 'test-'.repeat(8);
async function start(port) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-wr-')), bin = path.join(WR, 'node_modules/wrangler/bin/wrangler.js');
  for (const f of fs.readdirSync(SRC)) fs.copyFileSync(path.join(SRC, f), path.join(dir, f));
  fs.writeFileSync(path.join(dir, '.dev.vars'), 'ADMIN_KEY="' + KEY + '"');
  const env = { ...process.env, CI: '1', WRANGLER_SEND_METRICS: 'false' };
  execFileSync(process.execPath, [bin, 'd1', 'execute', 'moomoo-gallery', '--local', '--file', 'schema.sql'], { cwd: dir, env, stdio: 'pipe' });
  const p = spawn(process.execPath, [bin, 'dev', '--local', '--ip', '127.0.0.1', '--port', String(port)], { cwd: dir, env, detached: true, stdio: 'pipe' });
  let out = ''; p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
  const base = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 120; i++) { try { if ((await fetch(base + 'index.json')).ok) return { base, KEY, log: () => out, stop() { try { process.kill(-p.pid); } catch { /* gone */ } } }; } catch { /* not yet */ } await new Promise((r) => setTimeout(r, 250)); }
  throw new Error('the server did not start\n' + out);
}
module.exports = { start, KEY };
if (require.main !== module) return;

const http = require('http'), { store } = require('../src/texpacks'), { gallery, sha256, plain } = require('../src/gallery');
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const bad = async (f, re, m) => { try { await f(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(plain(e)), m + ' -> ' + plain(e)); } };
(async () => {
  const S = await start(8791);
  const list = http.createServer((q, s) => s.end(JSON.stringify({ v: 1, packs: [], players: S.base }))); await new Promise((r) => list.listen(0, '127.0.0.1', r));
  const art = path.join(__dirname, '../src/packs/MooMoo Client'), cover = fs.readFileSync(path.join(__dirname, '../src/gallery/covers/frost-1.png'));
  const hat = fs.readFileSync(path.join(art, 'hats/hat_7.png')), axe = fs.readFileSync(path.join(art, 'weapons/axe_1.png'));
  const client = (ip) => { const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-pl-')), st = store(root);
    const g = gallery({ store: st, bundled: root, base: `http://127.0.0.1:${list.address().port}/`, fetch: (u, o) => fetch(u, { ...o, headers: { ...(o && o.headers), 'cf-connecting-ip': ip } }) }); return { st, g, root }; };
  const A = client('1.1.1.1'), B = client('2.2.2.2'), M = client('3.3.3.3');
  try {
    A.st.create('Mine'); A.st.put('Mine', 'hats/hat_7.png', hat); A.st.put('Mine', 'world/tree.png', axe);
    for (const c of [A, B, M]) await c.g.refresh();
    ok(A.g.list().share && !A.g.list().packs.length, 'sharing is on when the list names a server; no packs yet');
    const o = { pack: 'Mine', name: 'Cool <b>Pack</b>', author: 'Player One', about: 'hi', cover };
    await A.g.share(o);
    await B.g.refresh(); ok(!B.g.list().packs.length, 'not checked yet: others don\'t see it');
    ok((await A.g.mine())[0].status === 'pending', 'the maker sees it is waiting');
    const id = (await A.g.mine())[0].id;
    ok((await fetch(S.base + `packs/${id}-1.zip`)).status === 404 && (await fetch(S.base + `covers/${id}-1.png`)).status === 404, 'nor by guessing its address');
    await bad(() => B.g.setChecker('nope'), /isn't right/, 'a wrong checker code');
    await bad(() => B.g.unshare(id), /isn't there/, 'nobody else can take it down');
    await bad(() => B.g.share({ ...o, pack: (B.st.create('B'), B.st.put('B', 'hats/hat_7.png', hat), 'B'), id }), /isn't yours/, 'nor put a new version over it');
    await M.g.setChecker(KEY); const w = M.g.list().packs.find((p) => p.waiting);
    ok(w && w.name === 'Cool <b>Pack</b>' && Object.keys(await M.g.preview(w.id)).join() === 'hats/hat_7.png' && /^data:image\/png/.test(await M.g.cover(w.id)), 'the checker sees every picture; trees stayed out');
    await M.g.review(w.id, 'approve');
    await B.g.refresh(); const p = B.g.list().packs[0];
    ok(p && p.id === id && p.player && p.author === 'Player One', 'approved: in everyone\'s gallery');
    const r = await B.g.install(id); ok(B.st.read(r.name).has('hats/hat_7.png') && sha256(B.st.read(r.name).get('hats/hat_7.png')).length === 64, 'another player installs it as ' + r.name);
    await bad(() => B.g.share({ ...o, pack: r.name }), /came from the gallery/, 'and can\'t share it as their own');
    // new version
    A.st.put('Mine', 'weapons/axe_1.png', axe); await A.g.share({ ...o, id }); await B.g.refresh();
    ok(B.g.list().packs[0].version === 1, 'a new version waits too, the old one stays');
    await M.g.refresh(); const w2 = M.g.list().packs.find((q) => q.waiting); ok(w2 && w2.isUpdate, 'the checker sees it is a new version'); await M.g.review(w2.id, 'approve');
    await new Promise((q) => setTimeout(q, 300)); await B.g.refresh(); ok(B.g.list().packs[0].update, 'installed packs offer the update'); await B.g.install(id); ok(B.st.read(r.name).size === 2, 'updated');
    ok((await fetch(S.base + `packs/${id}-1.zip`)).status === 404, 'the old version\'s file is gone');
    // report, take down
    await B.g.report(id); await B.g.report(id); await M.g.refresh(); ok(M.g.list().packs.find((q) => q.id === id).reports === 1, 'reported twice by one player counts once');
    await M.g.review(id, 'takedown', 'Stolen'); await B.g.refresh(); ok(!B.g.list().packs.length && B.st.exists(r.name), 'taken down: out of the gallery, installed copies stay');
    ok((await A.g.mine())[0].note === 'Stolen', 'the maker sees why');
    // limits
    for (let i = 0; i < 3; i++) await A.g.share({ ...o, name: 'Pack ' + i });
    await bad(() => A.g.share({ ...o, name: 'Pack 3' }), /waiting to be checked/, 'three waiting packs at most');
    const q = (await A.g.mine()).filter((x) => x.status === 'pending'); await M.g.refresh();
    await M.g.review(M.g.list().packs.find((x) => x.waiting).id, 'reject', 'Too dark');
    ok((await A.g.mine()).some((x) => x.status === 'rejected' && x.note === 'Too dark'), 'turned down, with the reason');
    await A.g.unshare(q.find((x) => x.name === 'Pack 1').id); ok((await A.g.mine()).filter((x) => x.status === 'pending').length === 1, 'the maker can take a pack back');
    await bad(() => A.g.share({ ...o, name: 'Six' }), /enough for today/, 'five a day at most');
    for (const [m, body, head] of [['no code', 'x', {}], ['junk', 'x', { 'x-token': 'a'.repeat(64), 'x-meta': '%' }], ['not a zip', Buffer.alloc(500), { 'x-token': 'a'.repeat(64), 'x-meta': encodeURIComponent(JSON.stringify({ name: 'aa', author: 'bb', sha256: 'a'.repeat(64), coverSha256: 'a'.repeat(64), coverBytes: 30, counts: { hats: 1 } })) }]])
      ok((await fetch(S.base + 'share', { method: 'POST', body, headers: { ...head, 'cf-connecting-ip': '9.9.9.' + m.length } })).status === 400, 'refused: ' + m);
    ok((await fetch(S.base + 'share', { method: 'POST', body: Buffer.alloc(10e6), headers: { 'x-token': 'b'.repeat(64), 'cf-connecting-ip': '8.8.8.8', 'x-meta': encodeURIComponent(JSON.stringify({ name: 'aa', author: 'bb', sha256: 'a'.repeat(64), coverSha256: 'a'.repeat(64), coverBytes: 30, counts: { hats: 1 } })) } })).status === 413, 'refused: too big');
    ok((await fetch(S.base + 'review', { method: 'POST', body: '{}' })).status === 403, 'checking needs the code');
  } catch (e) { ok(false, e.stack + '\n' + S.log().slice(-1500)); }
  S.stop(); list.close(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
