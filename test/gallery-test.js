// Texture pack Gallery (src/gallery.js) against a real local web server:
// the list, covers, previews, installs, updates, and everything that can go
// wrong (no internet, slow, cut off, broken, too big, full disk, cancelling).
//   node test/gallery-test.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const zlib = require('zlib');
const cat = require('../src/launcher/texcatalog');
const { store, writeZip, readZip, crc32, upgradeOldBuiltin } = require('../src/texpacks');
const { gallery, parseIndex, unpack, plain, sha256 } = require('../src/gallery');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const err = async (p, re, m) => { try { await (typeof p === 'function' ? p() : p); ok(false, m + ' (no error)'); return null; } catch (e) { ok(re.test(plain(e)), m + ' -> ' + plain(e)); return e; } };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tmpdir = (n) => fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-gal-' + n + '-'));
const BUNDLED = path.join(__dirname, '..', 'src', 'gallery');

function png(w, h, seed) {   // a real PNG of one colour
  const chunk = (t, d) => { const b = Buffer.alloc(12 + d.length); b.writeUInt32BE(d.length, 0); b.write(t, 4, 'latin1'); d.copy(b, 8); b.writeUInt32BE(crc32(b.subarray(4, 8 + d.length)), 8 + d.length); return b; };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(w, 0); ih.writeUInt32BE(h, 4); ih[8] = 8; ih[9] = 6;
  const row = Buffer.concat([Buffer.from([0]), Buffer.alloc(w * 4, seed)]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}
const A = png(4, 4, 10), B = png(4, 4, 20), C = png(4, 4, 30), D = png(4, 4, 40);
const zipOf = (o) => writeZip(Object.entries(o).map(([name, data]) => ({ name, data })));

// ---- the web server: site[path] = Buffer | function(req, res) ----
const site = {};
const hits = [];
const server = http.createServer((q, s) => { hits.push(q.url); const x = site[q.url.slice(1)]; if (typeof x === 'function') return x(q, s); if (!x) { s.statusCode = 404; return s.end('no'); } s.end(x); });
function entry(id, version, files, over) {
  const z = files.length === undefined ? zipOf(files) : files, cover = png(16, 9, version);
  const e = { id, name: id.replace(/-/g, ' ').replace(/^./, (c) => c.toUpperCase()), author: 'Tester', license: 'CC0', about: 'About ' + id, version, date: '2026-12-29',
    file: `packs/${id}-${version}.zip`, bytes: z.length, sha256: sha256(z), cover: `covers/${id}-${version}.png`, coverSha256: sha256(cover), counts: { hats: 2 }, ...over };
  if (!site[e.file]) site[e.file] = z;
  site[e.cover] = cover;
  return e;
}
const publish = (...packs) => { site['index.json'] = Buffer.from(JSON.stringify({ v: 1, packs })); };

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}/`;
  const make = (over) => {
    const root = tmpdir('root'), st = store(root), jobs = [], done = [];
    const opts = { store: st, bundled: BUNDLED, base, fetch, onJob: (id, j) => jobs.push([id, j]), onInstalled: (n, u) => done.push([n, u]), stallMs: 400, ...over };
    return { root, st, jobs, done, opts, g: gallery(opts) };
  };
  const get = (g, id) => g.list().packs.find((p) => p.id === id);
  const left = (root) => fs.readdirSync(root).filter((f) => f.startsWith('.gallery-tmp-'));

  // ---- the packs that come with the client ----
  {
    const raw = JSON.parse(fs.readFileSync(path.join(BUNDLED, 'index.json'), 'utf8')), l = parseIndex(raw);
    ok(l && l.length === raw.packs.length && l.length >= 5, 'bundled list: every pack is valid (' + l.length + ')');
    const builtin = store(tmpdir('b'), { M: path.join(__dirname, '..', 'src', 'packs', 'MooMoo Client') }).read('M');
    for (const p of l) {
      const z = fs.readFileSync(path.join(BUNDLED, p.file)), f = unpack(z), n = Object.values(p.counts).reduce((a, b) => a + b, 0);
      ok(sha256(z) === p.sha256 && z.length === p.bytes && f.size === n && f.size === readZip(z).length && [...f.keys()].every((k) => cat.ALL.includes(k)) && sha256(fs.readFileSync(path.join(BUNDLED, p.cover))) === p.coverSha256,
        p.name + ': file, cover and texture count match the list (' + n + ')');
      const same = upgradeOldBuiltin(new Map(f), () => builtin, require('../src/packs/old-builtin.json'));
      ok(same.size === f.size && [...f].every(([k, b]) => same.get(k).equals(b)), p.name + ': no picture is mistaken for an old built-in one');
    }
    const listed = new Set(l.flatMap((p) => [p.file, p.cover]));
    ok(['packs', 'covers'].every((d) => fs.readdirSync(path.join(BUNDLED, d)).every((f) => listed.has(d + '/' + f))), 'no stray files shipped');
    ok(raw.packs.every((p) => p.author === '21xd'), 'the bundled packs are signed 21xd');
  }
  // ---- a list with bad entries ----
  {
    const good = entry('good', 1, { 'hats/hat_7.png': A });
    const bad = [{ ...good }, { ...good, id: '../x' }, { ...good, id: 'a', file: '../../evil.zip' }, { ...good, id: 'b', file: 'https://evil.example/x.zip' }, { ...good, id: 'c', file: 'packs/..%2f.zip' }, { ...good, id: 'd', cover: 'covers/x.svg' },
      { ...good, id: 'e', sha256: 'nope' }, { ...good, id: 'f', bytes: 1e12 }, { ...good, id: 'g', version: '2' }, { ...good, id: 'h', name: '' }, { ...good, id: 'i', author: 5 }, null, 7, 'x'];
    const l = parseIndex({ packs: [good, ...bad] });
    ok(l.length === 1 && l[0].id === 'good', 'bad entries (paths, addresses, sizes, twice the same) are left out');
    ok(parseIndex(null) === null && parseIndex([]) === null && parseIndex({ packs: 'x' }) === null && parseIndex({ packs: [] }).length === 0, 'not a list -> null');
    ok(parseIndex({ packs: [{ ...good, name: 'a\u202eb\u0000c', about: 'x'.repeat(5000) }] })[0].about.length === 240, 'long text cut, control characters taken out');
  }
  // ---- opening it, before the online list exists, and offline ----
  {
    const { g, st } = make();
    ok(hits.length === 0 && g.list().packs.length >= 5 && g.list().net === 'unknown', 'nothing is fetched until the gallery is opened; the bundled packs are there');
    ok((await g.refresh()).net === 'closed', 'no online list yet (404) -> said as such');
    const off = make({ base: 'http://127.0.0.1:1/' });
    const l = await off.g.refresh();
    ok(l.net === 'offline' && l.packs.length >= 5, 'no internet: said so, the bundled packs still show');
    ok((await off.g.install('frost')).name === 'Frost' && off.st.keys('Frost').length === 105 && get(off.g, 'frost').installed === 'Frost', 'no internet: a bundled pack still installs');
    ok(/^data:image\/png/.test(await off.g.cover('frost')) && Object.keys(await off.g.preview('ember')).length === 105, 'no internet: covers and previews of bundled packs work');
    ok(st.list().length === 0, 'looking around installs nothing');
  }
  // ---- online: list, cover, preview, install, cache ----
  const one = entry('neon', 1, { 'hats/hat_7.png': A, 'hats/hat_6.png': B, 'items/spikes.png': C });
  publish(one);
  {
    const { g, st, root, jobs, done, opts } = make();
    const l = await g.refresh();
    ok(l.net === 'ok' && get(g, 'neon') && !get(g, 'neon').own && get(g, 'frost'), 'online packs join the bundled ones');
    hits.length = 0;
    await g.cover('neon'); await g.cover('neon');
    ok(hits.length === 1, 'a cover is downloaded once');
    hits.length = 0;
    const pv = await g.preview('neon');
    ok(Object.keys(pv).length === 3 && st.list().length === 0, 'preview shows every texture and installs nothing');
    const r = await g.install('neon');
    ok(hits.length === 1 && r.name === 'Neon' && !r.updated && st.read('Neon').get('hats/hat_7.png').equals(A), 'install after a preview doesn\'t download again');
    ok(done.length === 1 && done[0][0] === 'Neon' && !done[0][1] && jobs[jobs.length - 1][1] === null, 'told when it is done');
    ok(st.exportZip('Neon') && !readZip(st.exportZip('Neon')).some((e) => /gallery/.test(e.name)), 'exporting it leaves the gallery note out');
    g.closePreview();
    // renamed by the user: still known as installed
    st.rename('Neon', 'My Neon');
    ok(get(g, 'neon').installed === 'My Neon', 'still installed after a rename');
    // a copy is not "the installed one"
    const c = st.copy('My Neon', 'Copy'); st.del('My Neon');
    ok(get(g, 'neon').installed === '' && st.exists(c), 'deleted in My packs -> can be installed again; a copy doesn\'t count');
    // next start, offline: the online list is remembered
    const again = make({ ...opts, base: 'http://127.0.0.1:1/' }).g;
    ok(get(again, 'neon') && (await again.refresh()).net === 'offline' && get(again, 'neon') && /^data:/.test(await again.cover('neon')), 'next start without internet: the last list and its covers are still there');
    await err(again.install('neon'), /Check your internet/, 'installing an online pack without internet');
    ok(st.list().length === 1 && !left(root).length, 'nothing half installed');
    await err(() => g.install('nope'), /isn't in the gallery/, 'a pack that is gone');
    site['index.json'] = Buffer.from('<html>login to the hotel wifi</html>');
    ok((await g.refresh()).net === 'bad' && get(g, 'neon'), 'a wifi login page instead of the list: the old list stays');
    site['index.json'] = Buffer.alloc(600 * 1024, 32);
    ok((await g.refresh()).net !== 'ok' && get(g, 'neon'), 'a giant list is refused');
    publish(one);
  }
  // ---- your own pack with the same name; two clicks ----
  {
    const { g, st } = make(); await g.refresh();
    st.create('Neon'); st.put('Neon', 'hats/hat_1.png', D);
    hits.length = 0;
    const [x, y] = await Promise.all([g.install('neon'), g.install('neon')]);
    ok(x.name === 'Neon 2' && y.name === 'Neon 2' && hits.length === 1 && st.list().length === 2, 'your own "Neon" is left alone; two quick clicks install once');
    ok(st.keys('Neon').length === 1, 'your pack is unchanged');
    // preview and install at the same moment
    st.del('Neon 2'); hits.length = 0;
    const [p1, i1] = await Promise.all([g.preview('neon'), g.install('neon')]);
    ok(Object.keys(p1).length === 3 && i1.name === 'Neon 2' && hits.length === 1, 'install during a preview: one download, both work');
    g.closePreview(); st.del('Neon 2'); hits.length = 0;
    const [i2, p2] = await Promise.all([g.install('neon'), g.preview('neon')]);
    ok(i2.name === 'Neon 2' && Object.keys(p2).length === 3 && hits.length === 1, 'preview during an install: one download, both work');
  }
  // ---- updates ----
  {
    const { g, st, root, done } = make(); await g.refresh(); await g.install('neon');
    ok(!get(g, 'neon').update, 'no update at first');
    publish(entry('neon', 2, { 'hats/hat_7.png': B, 'hats/hat_6.png': C, 'items/spikes.png': D, 'hats/hat_1.png': A }));
    await g.refresh();
    ok(get(g, 'neon').update && get(g, 'neon').installed === 'Neon', 'a newer version shows as an update');
    st.put('Neon', 'hats/hat_7.png', C);              // the user's own picture
    st.put('Neon', 'weapons/sword_1.png', D);         // one they added
    st.remove('Neon', 'hats/hat_6.png');              // one they put back to the game's
    const r = await g.install('neon'), m = st.read('Neon');
    ok(r.updated && r.name === 'Neon' && done[1][1] === true && !get(g, 'neon').update && st.list().length === 1, 'updated in place');
    ok(m.get('hats/hat_7.png').equals(C) && m.get('weapons/sword_1.png').equals(D) && !m.has('hats/hat_6.png'), 'the user\'s own changes stay');
    ok(m.get('items/spikes.png').equals(D) && m.get('hats/hat_1.png').equals(A), 'everything else is the new version');
    ok(!left(root).length, 'no leftovers');
    publish(entry('neon', 3, { 'hats/hat_1.png': B })); await g.refresh(); await g.install('neon');
    const m3 = st.read('Neon');
    ok(!m3.has('items/spikes.png') && m3.get('hats/hat_1.png').equals(B) && m3.get('hats/hat_7.png').equals(C) && m3.has('weapons/sword_1.png'), 'a second update: textures the pack dropped go, yours still stay');
    // an online update of a bundled pack
    publish(entry('frost', 9, { 'hats/hat_1.png': B })); await g.refresh();
    ok(get(g, 'frost').version === 9 && !get(g, 'frost').own, 'a newer online version replaces the bundled one');
    // an update that can't be written: the old version stays whole
    await g.install('frost');
    publish(entry('frost', 10, { 'hats/hat_1.png': C })); await g.refresh();
    const real = fs.renameSync; let n = 0;
    fs.renameSync = (a, b) => { if (/gallery-tmp-new/.test(a) && n++ === 0) throw Object.assign(new Error('x'), { code: 'EPERM' }); return real(a, b); };
    await err(g.install('frost'), /using that pack's folder/, 'the folder is in use during an update'); fs.renameSync = real;
    ok(st.read('Frost').get('hats/hat_1.png').equals(B) && get(g, 'frost').update && !left(root).length, 'the old version is back, whole');
  }
  // ---- broken, cut off, wrong, too big ----
  {
    const { g, st, root } = make();
    const good = zipOf({ 'hats/hat_7.png': A });
    const cut = entry('cut', 1, good); site[cut.file] = good.subarray(0, 40);
    const drop = entry('drop', 1, good); site[drop.file] = (_q, s) => { s.writeHead(200, { 'content-length': good.length }); s.write(good.subarray(0, 30)); setTimeout(() => s.destroy(), 30); };
    const swapped = entry('swapped', 1, good); site[swapped.file] = Buffer.from(good).fill(1, 40, 60);
    const nozip = entry('nozip', 1, Buffer.from('this is not a zip file at all, sorry'));
    const big = entry('big', 1, good, { bytes: 50 }); site[big.file] = (_q, s) => { s.write(Buffer.alloc(9000)); };   // never ends either
    const gone = entry('gone', 1, good); delete site[gone.file];
    const empty = entry('empty', 1, { 'readme.txt': Buffer.from('hi') });
    const trees = entry('trees', 1, { 'world/tree.png': A, 'hats/hat_7.png': A });
    const huge = entry('huge', 1, { 'hats/hat_7.png': (() => { const b = Buffer.from(A); b.writeUInt32BE(30000, 16); return b; })() });
    const fake = entry('fake', 1, { 'hats/hat_7.png': Buffer.from('<script>alert(1)</script> not a picture') });
    const up = entry('up', 1, { '../../evil.png': A, 'hats/../../evil.png': A, 'hats/hat_7.png': A });
    publish(cut, drop, swapped, nozip, big, gone, empty, trees, huge, fake, up); await g.refresh();
    await err(g.install('cut'), /came out broken/, 'a file that is cut short');
    await err(g.install('drop'), /Check your internet/, 'the connection drops halfway');
    await err(g.install('swapped'), /came out broken/, 'a file that isn\'t the one in the list');
    await err(g.install('nozip'), /file is broken/, 'not a zip');
    await err(g.install('big'), /bigger than/, 'more bytes than the list says');
    await err(g.install('gone'), /Check your internet/, 'file missing on the server');
    await err(g.install('empty'), /no textures/, 'no textures in it');
    await err(g.install('huge'), /can't use/, 'a 30000 pixel picture');
    await err(g.install('fake'), /can't use/, 'not really a picture');
    ok(st.list().length === 0 && !left(root).length && Object.values(g.list().packs).every((p) => !p.job), 'none of them left anything behind');
    await g.install('trees');
    ok(st.keys('Trees').join() === 'hats/hat_7.png', 'trees, bushes and rocks are never taken from a gallery pack');
    await g.install('up');
    ok(st.keys('Up').join() === 'hats/hat_7.png' && !fs.existsSync(path.join(root, '..', 'evil.png')) && !fs.existsSync(path.join(root, 'evil.png')), 'no writing outside the pack');
    site[cut.file] = good;
    ok((await g.install('cut')).name === 'Cut', 'trying again after a failure works');
  }
  // ---- slow, stuck, cancelled ----
  {
    const { g, st, root, jobs } = make();
    const z = zipOf({ 'hats/hat_7.png': A, 'hats/hat_6.png': B });
    const slow = entry('slow', 1, z); site[slow.file] = (_q, s) => { let i = 0; const t = setInterval(() => { s.write(z.subarray(i, i + 60)); i += 60; if (i >= z.length) { clearInterval(t); s.end(); } }, 120); s.on('close', () => clearInterval(t)); };
    const stuck = entry('stuck', 1, z); let closed = 0; site[stuck.file] = (_q, s) => { s.write(z.subarray(0, 20)); s.on('close', () => closed++); };
    const mute = entry('mute', 1, z); site[mute.file] = () => {};
    publish(slow, stuck, mute); await g.refresh();
    const t0 = Date.now(), r = await g.install('slow');
    ok(r.name === 'Slow' && Date.now() - t0 > 400, 'slow but moving: it finishes (' + (Date.now() - t0) + ' ms, longer than the 400 ms stall limit)');
    ok(jobs.some(([id, j]) => id === 'slow' && j && j.got > 0 && j.got < z.length), 'progress is reported');
    await err(g.install('stuck'), /Check your internet/, 'a download that stops moving is given up');
    await err(g.install('mute'), /Check your internet/, 'a server that never answers');
    const p = g.install('stuck'); await wait(60);
    ok(get(g, 'stuck').job && get(g, 'stuck').job.stage === 'install', 'the list shows it is installing (the launcher can be reopened meanwhile)');
    g.cancel('stuck');
    const e = await err(p, /Cancelled/, 'cancel');
    await wait(60);
    ok(e && e.name === 'AbortError' && closed === 2 && !get(g, 'stuck').job && !left(root).length && st.list().length === 1, 'the download really stops, nothing is left');
    ok(g.cancel('stuck') === false, 'cancelling twice is fine');
  }
  // ---- full disk, closed halfway ----
  {
    const { g, st, root, opts } = make();
    const real = fs.writeFileSync; let n = 0;
    fs.writeFileSync = (f, ...a) => { if (/gallery-tmp-new/.test(f) && ++n > 10) throw Object.assign(new Error('no space'), { code: 'ENOSPC' }); return real(f, ...a); };
    await err(g.install('frost'), /disk is full/, 'the disk fills up halfway');
    fs.writeFileSync = real;
    ok(st.list().length === 0 && !left(root).length, 'full disk: no half pack, the space is given back');
    publish(one);
    fs.writeFileSync = (f, ...a) => { if (/\.gallery/.test(f)) throw Object.assign(new Error('no space'), { code: 'ENOSPC' }); return real(f, ...a); };
    const l = await g.refresh(), c = await g.cover('neon'); fs.writeFileSync = real;
    ok(l.net === 'ok' && /^data:/.test(c), 'full disk: the gallery can still be looked at');
    // closed in the middle of writing, and between the two renames of an update
    fs.mkdirSync(path.join(root, '.gallery-tmp-new-aabbccdd', 'hats'), { recursive: true });
    await g.install('frost'); fs.renameSync(path.join(root, 'Frost'), path.join(root, '.gallery-tmp-old-aabbccdd-Frost'));
    const g2 = gallery(opts);
    ok(!left(root).length && st.keys('Frost').length === 105 && get(g2, 'frost').installed === 'Frost', 'closed halfway: the next start cleans up and puts the old version back');
    fs.writeFileSync(path.join(root, '.gallery', 'index.json'), '{"packs":'); fs.writeFileSync(path.join(root, 'Frost', 'gallery.json'), 'junk');
    const g3 = gallery(opts);
    ok(g3.list().packs.length >= 5 && get(g3, 'frost').installed === '' && st.keys('Frost').length === 105, 'broken notes on disk: still opens, the pack stays as your own');
  }
  server.closeAllConnections(); server.close();
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
