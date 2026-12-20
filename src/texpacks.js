'use strict';
// Texture Packs (main process): the packs on disk, zip import / export.
//
// <userData>/texture-packs/<pack name>/<folder>/<file>, e.g.
//   texture-packs/My Pack/hats/hat_7.png
//   texture-packs/My Pack/world/tree.png
// A pack is a plain folder, so packs can also be made or edited by hand
// (Open Folder). The game's own textures, once the game page has handed them
// over, are kept in texture-packs/.defaults/ for the launcher's thumbnails
// and Export Default Pack.
//
// No Electron here (only fs / zlib), so it can be tested with plain node.

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const cat = require('./launcher/texcatalog');

const MAX_FILE = 4 * 1024 * 1024;   // per texture
const MAX_FILES = 800;              // per pack
const MAX_ZIP = 200 * 1024 * 1024;
const NAME = /^[A-Za-z0-9][A-Za-z0-9 _.()'&+-]{0,39}$/;
const DEFAULTS_DIR = '.defaults';

function cleanName(n) {
  n = String(n == null ? '' : n).replace(/\.zip$/i, '').replace(/[^A-Za-z0-9 _.()'&+-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
  n = n.replace(/^[^A-Za-z0-9]+/, '');
  return NAME.test(n) && !/\.$/.test(n) ? n : '';
}
const okName = (n) => typeof n === 'string' && NAME.test(n) && !/\.$/.test(n) && n !== DEFAULTS_DIR;

// What an image file really is, from its first bytes (null = not an image we take).
function imageType(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47) return 'image/png';
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'image/jpeg';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'image/webp';
  if (buf.toString('ascii', 0, 4) === 'GIF8') return 'image/gif';
  return null;
}

// ---- zip (store + deflate; enough for packs made by any zip tool) ----
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }

// -> [{ name, size, data() }]
function readZip(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  let end = -1;
  for (let i = buf.length - 22; i >= 0 && i > buf.length - 66000; i--) if (buf.readUInt32LE(i) === 0x06054b50) { end = i; break; }
  if (end < 0) throw new Error('That isn\'t a zip file.');
  const count = buf.readUInt16LE(end + 10);
  let p = buf.readUInt32LE(end + 16);
  const out = [];
  for (let n = 0; n < count && p + 46 <= buf.length && buf.readUInt32LE(p) === 0x02014b50; n++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), local = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nlen);
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    out.push({ name, size, data() {
      if (local + 30 > buf.length || buf.readUInt32LE(local) !== 0x04034b50) throw new Error('broken zip');
      const at = local + 30 + buf.readUInt16LE(local + 26) + buf.readUInt16LE(local + 28);
      const raw = buf.subarray(at, at + csize);
      if (method === 0) return Buffer.from(raw);
      if (method === 8) return zlib.inflateRawSync(raw, { maxOutputLength: MAX_FILE + 1 });
      throw new Error('unsupported compression');
    } });
  }
  return out;
}
// files: [{ name, data: Buffer }] -> Buffer (stored; images are compressed already)
function writeZip(files) {
  const parts = [], dir = [];
  let off = 0;
  for (const f of files) {
    const name = Buffer.from(f.name, 'utf8'), data = f.data, crc = crc32(data);
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(data.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(name.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(data.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(name.length, 28); c.writeUInt32LE(off, 42);
    parts.push(h, name, data);
    dir.push(c, name);
    off += 30 + name.length + data.length;
  }
  const dirLen = dir.reduce((s, b) => s + b.length, 0);
  const e = Buffer.alloc(22);
  e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(files.length, 8); e.writeUInt16LE(files.length, 10); e.writeUInt32LE(dirLen, 12); e.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, ...dir, e]);
}

const README = `MooMoo Client texture pack

Edit any of these images and import the zip again (Texture Packs in the
client's menu or launcher), or drop single images on the texture they replace.
Keep the folder and file names: a file the game doesn't have is left out.

  hats/ accessories/ weapons/ animals/ icons/ resources/  the game's own image files
                                  (the same names as moomoo.io/img/, so packs made
                                  for moomoo's dev texture pack manager work too)
  world/  trees, bushes, cacti, rocks, gold (_snow / _desert for those biomes)
  items/  buildings and food, drawn the way they look on your hotbar

PNG, JPG, WebP or GIF, 4 MB each at most. Keep the same shape (width : height)
as the original: the game draws each texture at its own size.
`;

// builtins: { name: folder } packs that come with the client (read only; listed first)
function store(root, builtins) {
  fs.mkdirSync(root, { recursive: true });
  const BUILT = builtins || {};
  const builtinOf = (name) => Object.keys(BUILT).find((b) => b.toLowerCase() === String(name || '').toLowerCase());
  const isBuiltin = (name) => !!builtinOf(name);
  const RO = (name) => { if (isBuiltin(name)) throw new Error(builtinOf(name) + ' comes with the client and can\'t be changed. Make a new pack (or edit a texture: a copy is made for you).'); };
  const dirOf = (name) => {
    if (isBuiltin(name)) return BUILT[builtinOf(name)];
    if (!okName(name)) throw new Error('Use 1-40 letters, numbers, spaces or - _ . ( ) for the name.');
    return path.join(root, name);
  };
  const fileOf = (name, key) => {
    if (!cat.validKey(key)) throw new Error('Not a texture of the game\'s: ' + key);
    return path.join(dirOf(name), ...key.split('/'));
  };
  function list() {
    let names = [];
    try { names = fs.readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory() && okName(d.name)).map((d) => d.name); } catch { /* none */ }
    names = names.filter((n) => !isBuiltin(n));
    return Object.keys(BUILT).map((name) => ({ name, count: keys(name).length, builtin: true }))
      .concat(names.sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' })).map((name) => ({ name, count: keys(name).length })));
  }
  const exists = (name) => isBuiltin(name) || (okName(name) && fs.existsSync(path.join(root, name)));
  // the textures a pack replaces (keys), from its folders
  function keys(name) {
    const out = [];
    let dir;
    try { dir = dirOf(name); } catch { return out; }
    for (const c of cat.CATEGORIES) {
      let files = [];
      try { files = fs.readdirSync(path.join(dir, c.id)); } catch { continue; }
      for (const f of files) { const k = c.id + '/' + f.toLowerCase(); if (cat.validKey(k) && k === c.id + '/' + f) out.push(k); }
    }
    return out;
  }
  // -> Map key -> Buffer
  function read(name) {
    const m = new Map();
    if (!exists(name)) return m;
    for (const k of keys(name)) {
      try {
        const b = fs.readFileSync(fileOf(name, k));
        if (b.length <= MAX_FILE && imageType(b)) m.set(k, b);
      } catch { /* skip */ }
    }
    return m;
  }
  function create(name) {
    const n = cleanName(name);
    if (!n) throw new Error('Use 1-40 letters, numbers, spaces or - _ . ( ) for the name.');
    if (exists(n)) throw new Error('There is already a pack called ' + n + '.');
    fs.mkdirSync(dirOf(n), { recursive: true });
    return n;
  }
  function freeName(base) {
    let n = cleanName(base) || 'Pack', i = 2;
    n = n.slice(0, 34);
    if (!exists(n)) return n;
    while (exists(n + ' ' + i)) i++;
    return n + ' ' + i;
  }
  function put(name, key, buf) {
    buf = Buffer.from(buf);
    if (!imageType(buf)) throw new Error('That isn\'t an image (PNG, JPG, WebP or GIF).');
    if (buf.length > MAX_FILE) throw new Error('Too big (4 MB at most).');
    if (!exists(name)) throw new Error('No pack called ' + name + '.');
    RO(name);
    if (!keys(name).includes(key) && keys(name).length >= MAX_FILES) throw new Error('That pack is full (' + MAX_FILES + ' textures).');
    const f = fileOf(name, key);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, buf);
  }
  function remove(name, key) { RO(name); try { fs.unlinkSync(fileOf(name, key)); } catch { /* not there */ } }
  function clear(name) { for (const k of keys(name)) remove(name, k); }
  function rename(from, to) {
    RO(from);
    const n = cleanName(to);
    if (!exists(from)) throw new Error('No pack called ' + from + '.');
    if (!n) throw new Error('Use 1-40 letters, numbers, spaces or - _ . ( ) for the name.');
    if (n === from) return n;
    if (exists(n) && n.toLowerCase() !== from.toLowerCase()) throw new Error('There is already a pack called ' + n + '.');
    fs.renameSync(dirOf(from), dirOf(n));
    return n;
  }
  function del(name) { RO(name); if (exists(name)) fs.rmSync(dirOf(name), { recursive: true, force: true }); }
  // entries: [{ name, size, data() }] (zip) -> a new pack
  function importEntries(entries, suggested) {
    const found = new Map();
    let skipped = 0;
    for (const e of entries) {
      if (/(^|\/)(__MACOSX|\.)/.test(e.name.replace(/\\/g, '/')) || /readme/i.test(e.name)) continue;
      const k = cat.keyFor(e.name);
      if (!k || e.size > MAX_FILE) { skipped++; continue; }
      let b;
      try { b = e.data(); } catch { skipped++; continue; }
      if (!imageType(b) || b.length > MAX_FILE) { skipped++; continue; }
      found.set(k, b);
      if (found.size >= MAX_FILES) break;
    }
    if (!found.size) throw new Error('No textures of the game\'s in there. Keep the folder and file names, e.g. hats/hat_7.png.');
    const n = freeName(suggested || 'Imported pack');
    fs.mkdirSync(dirOf(n), { recursive: true });
    for (const [k, b] of found) put(n, k, b);
    return { name: n, added: found.size, skipped };
  }
  function importZip(buf, suggested) {
    if (buf.length > MAX_ZIP) throw new Error('That zip is too big.');
    return importEntries(readZip(buf), suggested);
  }
  function importFolder(dir) {
    const entries = [];
    const walk = (d, rel, depth) => {
      if (depth > 4 || entries.length > 5000) return;
      for (const f of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, f.name), r = rel ? rel + '/' + f.name : f.name;
        if (f.isDirectory()) walk(p, r, depth + 1);
        else if (f.isFile() && cat.EXT.test(f.name)) entries.push({ name: r, size: fs.statSync(p).size, data: () => fs.readFileSync(p) });
      }
    };
    walk(dir, '', 0);
    return importEntries(entries, path.basename(dir));
  }
  function exportZip(name) {
    const files = [{ name: 'README.txt', data: Buffer.from(README) }];
    for (const [k, b] of read(name)) files.push({ name: k, data: b });
    return writeZip(files);
  }
  // ---- the game's own textures (cache) ----
  const defDir = path.join(root, DEFAULTS_DIR);
  function saveDefaults(map) {
    let n = 0;
    for (const [k, b0] of Object.entries(map || {})) {
      if (!cat.validKey(k) || !b0) continue;
      const b = Buffer.from(b0);
      if (!imageType(b) || b.length > MAX_FILE) continue;
      const f = path.join(defDir, ...k.split('/'));
      fs.mkdirSync(path.dirname(f), { recursive: true });
      fs.writeFileSync(f, b);
      n++;
    }
    return n;
  }
  function readDefaults() {
    const m = new Map();
    for (const k of cat.ALL) { try { const b = fs.readFileSync(path.join(defDir, ...k.split('/'))); if (imageType(b)) m.set(k, b); } catch { /* not yet */ } }
    return m;
  }
  function exportDefaults() {
    const files = [{ name: 'README.txt', data: Buffer.from(README) }];
    for (const [k, b] of readDefaults()) files.push({ name: k, data: b });
    return { zip: writeZip(files), count: files.length - 1 };
  }
  // a new (editable) pack with another pack's textures
  function copy(from, base) {
    const n = create(freeName(base || (from + ' copy')));
    for (const [k, b] of read(from)) put(n, k, b);
    return n;
  }
  return { root, list, exists, isBuiltin, copy, keys, read, create, freeName, put, remove, clear, rename, del, importZip, importFolder, exportZip,
    saveDefaults, readDefaults, exportDefaults, dirOf };
}

const dataUrl = (buf) => 'data:' + (imageType(buf) || 'image/png') + ';base64,' + buf.toString('base64');

// A picture that is still exactly one of an older built-in pack's (oldMap: key -> [sha1]) is
// swapped for today's built-in one, or dropped when the built-in pack no longer has that key
// (the game draws its own). Pictures the user drew or changed are kept.
function upgradeOldBuiltin(files, builtin, oldMap) {
  const sha1 = (b) => require('crypto').createHash('sha1').update(b).digest('hex');
  for (const [k, b] of [...files]) {
    const olds = oldMap[k];
    if (!olds || !olds.includes(sha1(b))) continue;
    const cur = builtin();
    if (cur.has(k)) files.set(k, cur.get(k)); else files.delete(k);
  }
  return files;
}

module.exports = { upgradeOldBuiltin, store, readZip, writeZip, crc32, imageType, cleanName, dataUrl, MAX_FILE, README };
