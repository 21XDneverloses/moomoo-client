// Texture Packs: pack store, zip import / export (incl. packs zipped for
// moomoo's dev texture manager), file-name matching, and the game-script
// hooks (on research/index-*.js too when it is there).
//   node test/texpacks-test.js
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const { execFileSync } = require('child_process');
const cat = require('../src/launcher/texcatalog');
const { store, readZip, writeZip, imageType, cleanName } = require('../src/texpacks');
const { texEdits } = require('../src/texpatch');
const { patchBundle } = require('../src/bundle-patch');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const throws = (fn, re, m) => { try { fn(); ok(false, m + ' (no error)'); } catch (e) { ok(re.test(e.message), m + ' -> ' + e.message); } };

// a real 1x1 PNG
const PNG = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000' + '1f15c4890000000d49444154789c63f8cfc0f01f0005000201' + 'a5c2e0bd0000000049454e44ae426082', 'hex');
const JPG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(20)]);

// ---- catalog / names ----
ok(cat.ALL.length === 216 && cat.ALL.every((k) => /^[A-Z]/.test(cat.LABELS[k])), 'catalog has every texture the game uses, each with a name (' + cat.ALL.length + ')');
ok(new Set(cat.ALL).size === cat.ALL.length, 'no texture listed twice');
ok(cat.keyFor('hats/hat_7.png') === 'hats/hat_7.png', 'folder + name');
ok(cat.keyFor('My Pack/img/hats/Hat_7.PNG') === 'hats/hat_7.png', 'nested folders, any case (like the dev manager)');
ok(cat.keyFor('hat_7.png') === 'hats/hat_7.png', 'a file name only one texture has');
ok(cat.keyFor('weapons\\samurai_1_r.jpg') === 'weapons/samurai_1_r.png', 'a .jpg for a .png texture, Windows slashes');
ok(cat.keyFor('tree_snow.png') === 'world/tree_snow.png', 'world textures by name');
ok(cat.keyFor('items/wood_wall.webp') === 'items/wood_wall.png', 'building textures');
ok(cat.keyFor('hats/hat_99.png') === 'hats/hat_99.png', 'a hat newer than the list (same folder, simple name)');
ok(cat.keyFor('readme.txt') === null && cat.keyFor('random/thing.png') === null && cat.keyFor('cool.png') === null, 'not a texture -> left out');
ok(cat.keyFor('../../etc/hats/hat_7.png') === 'hats/hat_7.png' && !cat.validKey('../hats/x.png') && !cat.validKey('hats/../../x.png'), 'no path tricks');
ok(imageType(PNG) === 'image/png' && imageType(JPG) === 'image/jpeg' && imageType(Buffer.from('hello world!!')) === null, 'image type from the bytes');
ok(cleanName('My Pack.zip') === 'My Pack' && cleanName('../evil') === 'evil' && cleanName('') === '' && cleanName('.defaults') === 'defaults', 'pack names cleaned');

// ---- zip ----
const z = writeZip([{ name: 'hats/hat_7.png', data: PNG }, { name: 'README.txt', data: Buffer.from('hi') }]);
const r = readZip(z);
ok(r.length === 2 && r[0].name === 'hats/hat_7.png' && r[0].data().equals(PNG), 'zip round trip (stored)');
// a deflated entry, like most zip tools make
function deflatedZip(name, data) {
  const comp = zlib.deflateRawSync(data), nm = Buffer.from(name);
  const crc = require('../src/texpacks').crc32(data);
  const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(8, 8);
  h.writeUInt32LE(crc, 14); h.writeUInt32LE(comp.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(nm.length, 26);
  const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(8, 10);
  c.writeUInt32LE(crc, 16); c.writeUInt32LE(comp.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(nm.length, 28); c.writeUInt32LE(0, 42);
  const e = Buffer.alloc(22); e.writeUInt32LE(0x06054b50, 0); e.writeUInt16LE(1, 8); e.writeUInt16LE(1, 10); e.writeUInt32LE(46 + nm.length, 12); e.writeUInt32LE(30 + nm.length + comp.length, 16);
  return Buffer.concat([h, nm, comp, c, nm, e]);
}
ok(readZip(deflatedZip('a/hats/hat_1.png', PNG))[0].data().equals(PNG), 'deflated zip entry');
throws(() => readZip(Buffer.from('not a zip at all, sorry')), /zip/, 'not a zip');
// the system zip tool, if there is one (the format players will send)
try {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-zip-'));
  fs.mkdirSync(path.join(d, 'Cool Pack', 'weapons'), { recursive: true });
  fs.writeFileSync(path.join(d, 'Cool Pack', 'weapons', 'sword_1.png'), PNG);
  execFileSync('zip', ['-qr', 'p.zip', 'Cool Pack'], { cwd: d });
  const e = readZip(fs.readFileSync(path.join(d, 'p.zip')));
  ok(e.some((x) => x.name === 'Cool Pack/weapons/sword_1.png' && x.data().equals(PNG)), 'zip made by the zip tool');
} catch (e) { console.log('skip zip-tool check (' + e.message.split('\n')[0] + ')'); }

// ---- store ----
const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-tex-'));
const s = store(root);
ok(s.list().length === 0, 'no packs at first');
const n = s.create('My Pack');
ok(n === 'My Pack' && s.exists('My Pack'), 'create');
throws(() => s.create('My Pack'), /already/, 'same name twice');
s.put(n, 'hats/hat_7.png', PNG);
s.put(n, 'world/tree.png', PNG);
s.put(n, 'items/spikes.png', JPG);
throws(() => s.put(n, 'hats/hat_8.png', Buffer.from('<html>not an image</html>')), /image/, 'only images');
throws(() => s.put(n, '../../evil.png', PNG), /Not a texture/, 'no writing outside the pack');
throws(() => s.put(n, 'hats/hat_9.png', Buffer.concat([PNG, Buffer.alloc(5 * 1024 * 1024)])), /big/, 'size limit');
ok(fs.existsSync(path.join(root, 'My Pack', 'hats', 'hat_7.png')), 'saved as the game\'s folder / file name');
ok(JSON.stringify(s.keys(n).sort()) === JSON.stringify(['hats/hat_7.png', 'items/spikes.png', 'world/tree.png']), 'keys');
ok(s.read(n).get('hats/hat_7.png').equals(PNG), 'read');
ok(s.list()[0].count === 3, 'list counts textures');
s.remove(n, 'items/spikes.png');
ok(!s.keys(n).includes('items/spikes.png'), 'reset one texture');
const zipped = s.exportZip(n);
const imp = s.importZip(zipped, 'My Pack.zip');
ok(imp.name === 'My Pack 2' && imp.added === 2, 'export -> import as a new pack (' + imp.name + ', ' + imp.added + ')');
// a dev.moomoo.io-style pack: one folder deep, a readme, a file the game doesn't have
const dev = writeZip([{ name: 'moomoo-textures/README.txt', data: Buffer.from('x') }, { name: 'moomoo-textures/hats/hat_1.png', data: PNG },
  { name: 'moomoo-textures/animals/cow_1.png', data: PNG }, { name: 'moomoo-textures/notes/thing.png', data: PNG }, { name: '__MACOSX/hats/._hat_1.png', data: PNG }]);
const d2 = s.importZip(dev, 'moomoo-textures.zip');
ok(d2.added === 2 && d2.skipped === 1, 'dev manager zip: 2 textures, 1 left out (' + JSON.stringify(d2) + ')');
throws(() => s.importZip(writeZip([{ name: 'a.txt', data: Buffer.from('x') }]), 'x'), /No textures/, 'zip without textures');
const r2 = s.rename('My Pack 2', 'Renamed');
ok(r2 === 'Renamed' && s.exists('Renamed') && !s.exists('My Pack 2'), 'rename');
s.del('Renamed');
ok(!s.exists('Renamed'), 'delete');
s.clear(n);
ok(s.keys(n).length === 0, 'reset all');
// folder import
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-texdir-'));
fs.mkdirSync(path.join(dir, 'weapons'));
fs.writeFileSync(path.join(dir, 'weapons', 'bow_1.png'), PNG);
fs.writeFileSync(path.join(dir, 'cactus.png'), PNG);
const f = s.importFolder(dir);
ok(f.added === 2 && s.keys(f.name).includes('world/cactus.png'), 'folder import');
// defaults cache
ok(s.saveDefaults({ 'hats/hat_1.png': new Uint8Array(PNG), 'bad/x.png': PNG, 'hats/hat_2.png': Buffer.from('nope nope nope') }) === 1, 'defaults: only real game textures kept');
const ed = s.exportDefaults();
ok(ed.count === 1 && readZip(ed.zip).some((e) => e.name === 'hats/hat_1.png'), 'export the game\'s textures');
ok(!s.list().some((p) => p.name === '.defaults'), 'the defaults cache is not a pack');

// ---- game-script hooks ----
const MINI = [
  'function Ee(e){return Pk?Pk.src(e):"./img/"+e}',
  'w({tag:"img",class:"leaderScore leaderDead",src:"./img/icons/skull.png",alt:"dead"});',
  'const oc={};function U2(e){const t=e.y>=C.mapScale-C.snowBiomeTop?2:e.y<=C.snowBiomeTop?1:0,n=e.type+"_"+e.scale+"_"+t;let o=oc[n];if(!o){const s=o0("res:"+n),a=document.createElement("canvas");a.width=a.height=e.scale*2.1+di;o=a,oc[n]=o}return o}',
  'const xl=[];function i0(e,t){let n=xl[e.id];if(!n||t){const l=o0("item:"+e.id),x=document.createElement("canvas");x.width=x.height=e.scale*2.5+di+(N.list[e.id].spritePadding||0);n=x,t||(xl[e.id]=n)}return n}',
  'function Mp(){[fl,ul].forEach(function(e){Object.keys(e).forEach(function(t){delete e[t]})}),lx(),y&&Ei()}Pp&&0;',
  'f.removeAllChildren(yt);for(var t=0;t<N.list.length+N.weapons.length;++t)(function(s){const a=document.createElement("canvas");a.width=a.height=66;if(N.weapons[s]){l.src=Ee("weapons/"+N.weapons[s].src+".png");x.title="a{b}c"}else{q()}})(t);sn.onchange=1;',
].join('\n');
const te = texEdits(MINI);
ok(te.applied && te.parts.url && te.parts.res && te.parts.item && te.parts.reset && te.parts.bar && te.parts.skull, 'every hook found in a minimal game script ' + JSON.stringify(te.parts));
let out = MINI;
for (const [i, del, ins] of te.edits.sort((a, b) => b[0] - a[0])) out = out.slice(0, i) + ins + out.slice(i + del);
try { new Function(out); ok(true, 'patched script still parses'); } catch (e) { ok(false, 'patched script parses: ' + e.message); }
ok(out.includes('window.__mmcTexRes(e.type,t,e.scale*2.1+di)') && out.includes('window.__mmcTexItem(e.name,!!t,e.scale*2.5+di+(N.list[e.id].spritePadding||0))'), 'world / item hooks get the game\'s biome and sprite size');
ok(out.includes('src:Ee("icons/skull.png")'), 'leaderboard skull goes through the texture function');
ok(/\(window\.__mmcTexBar=function\(\)\{for\(var t=0;[^]*\}\)\(t\)\}\)\(\);sn\.onchange/.test(out), 'hotbar loop callable again, ends where the loop ended');
// nothing found -> nothing changed
ok(texEdits('function x(){}').edits.length === 0, 'other code: no edits');

// the real game script, when research/ has one (on the Mac)
const rdir = path.join(__dirname, '..', 'research');
const bundles = fs.existsSync(rdir) ? fs.readdirSync(rdir).filter((x) => /^index-[0-9a-f]+\.js$/.test(x)) : [];
if (!bundles.length) console.log('skip real game script (no research/index-*.js)');
for (const b of bundles) {
  const text = fs.readFileSync(path.join(rdir, b), 'utf8');
  const p = patchBundle(text, { tex: true, hp: true, fx: true, names: true, world: true, bars: true, spin: true, shots: true, chatColor: true, nameColor: true });
  ok(p.applied.tex && Object.keys(p.applied.texParts).length === 6, b + ': every texture hook found ' + JSON.stringify(p.applied.texParts));
  const tmp = path.join(os.tmpdir(), 'mmc-tex-' + b.replace(/\.js$/, '.mjs'));
  fs.writeFileSync(tmp, p.text);
  try { execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' }); ok(true, b + ': patched script parses'); } catch (e) { ok(false, b + ': patched script parses ' + String(e.stderr).slice(0, 300)); }
}

// ---- the built-in Existenz pack (third-party art, 1.0.54) ----
{
  const cat = require('../src/launcher/texcatalog');
  const edir = path.join(__dirname, '..', 'src', 'packs', 'Existenz pack');
  const r3 = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-texe-'));
  const b = store(r3, { 'MooMoo Client': path.join(__dirname, '..', 'src', 'packs', 'MooMoo Client'), 'Existenz pack': edir });
  const l = b.list();
  ok(l[1] && l[1].name === 'Existenz pack' && l[1].builtin && l[1].count > 0, 'Existenz pack listed second, built in ' + JSON.stringify(l.slice(0, 2)));
  const m = b.read('Existenz pack');
  ok([...m.keys()].every((k) => cat.ALL.includes(k) && /^(hats|accessories|weapons|animals)\//.test(k)), 'Existenz pack: only hats, accessories, weapons, animals (no trees, bushes, buildings: nothing that changes visibility or hitboxes)');
  ok([...m.values()].every((v) => imageType(v)), 'Existenz pack: every file is an image');
  ok(fs.readFileSync(path.join(__dirname, '..', 'src', 'packs', 'CREDITS.md'), 'utf8').includes('Existenz'), 'Existenz pack art is credited');
}

// ---- the built-in MooMoo Client pack ----
{
  const bdir = path.join(__dirname, '..', 'src', 'packs', 'MooMoo Client');
  const r2 = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-texb-'));
  const b = store(r2, { 'MooMoo Client': bdir });
  const l = b.list();
  ok(l[0] && l[0].name === 'MooMoo Client' && l[0].builtin && l[0].count === require('../src/launcher/texcatalog').ALL.filter((k) => !k.startsWith('world/')).length, 'built-in pack listed first, every texture but the world (the game draws its own trees, rocks, gold) ' + JSON.stringify(l));
  const m = b.read('MooMoo Client');
  ok(![...m.keys()].some((k) => k.startsWith('world/')), 'built-in pack leaves trees, bushes, rocks, cactus and gold to the game');
  // a pack copied from the 1.0.50 built-in one: its untouched pictures become today's (1.0.50's boost pad
  // pointed a quarter off; its trees are now the game's), the ones the user changed stay
  {
    const { execSync } = require('child_process');
    const old50 = (f) => { try { return execSync('git show a96b7ba:"src/packs/MooMoo Client/' + f + '"', { cwd: path.join(__dirname, '..'), maxBuffer: 1e8 }); } catch (e) { return null; } };
    const pad50 = old50('items/boost_pad.png'), tree50 = old50('world/tree.png');
    if (pad50 && tree50) {
      const mine = Buffer.from('my own apple');
      const copy = new Map([['items/boost_pad.png', pad50], ['world/tree.png', tree50], ['items/apple.png', mine]]);
      const up = require('../src/texpacks').upgradeOldBuiltin(copy, () => m, require('../src/packs/old-builtin.json'));
      ok(up.get('items/boost_pad.png').equals(m.get('items/boost_pad.png')) && !up.has('world/tree.png') && up.get('items/apple.png') === mine,
        'a copy of the 1.0.50 built-in pack: untouched pictures become today\'s (boost pad faces like the game\'s, trees are the game\'s), your own stay');
    } else console.log('skip old-pack upgrade check (no git history)');
  }
  ok(['items/spikes.png', 'items/greater_spikes.png', 'items/poison_spikes.png', 'items/spinning_spikes.png'].every((k) => m.has(k) && imageType(m.get(k)) === 'image/png'), 'built-in pack: PNGs with game keys');
  let threw = 0;
  for (const f of [() => b.put('MooMoo Client', 'items/apple.png', PNG), () => b.remove('MooMoo Client', 'items/spikes.png'), () => b.rename('MooMoo Client', 'x'), () => b.del('MooMoo Client'), () => b.create('moomoo client')]) { try { f(); } catch { threw++; } }
  ok(threw === 5 && fs.existsSync(path.join(bdir, 'items', 'spikes.png')), 'built-in pack is read only (and its name is taken)');
  const c = b.copy('MooMoo Client', 'My Pack');
  ok(c === 'My Pack' && b.read(c).size === m.size && !b.isBuiltin(c), 'copy of the built-in pack is a normal pack');
}

console.log(fails ? fails + ' FAILED' : 'all passed');
process.exit(fails ? 1 : 0);
