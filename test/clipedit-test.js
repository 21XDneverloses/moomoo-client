// The clip editor's rules (clipedit/edit.js), a clip's part of a match
// (compact.js), and the library keeping them together.
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const src = (f) => path.join(__dirname, '../src', f);
const ED = require(src('clipedit/edit.js')), E = require(src('replay/engine.js')), C = require(src('replay/compact.js')), { createLibrary } = require(src('killclipper/library.js'));
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, e = 0.01) => Math.abs(a - b) <= e;
(async () => {
  const e = { pieces: [{ from: 0, to: 2000, speed: 1, zoom: 1, x: 0.5, y: 0.5 }, { from: 5000, to: 6000, speed: 0.5, zoom: 2, x: 0.1, y: 0.5 }], texts: [] };
  ok(ED.total(e) === 4000 && ED.startOf(e, 1) === 2000, 'half speed takes twice as long');
  ok(ED.locate(e, 1999).i === 0 && ED.locate(e, 2000).src === 5000 && ED.locate(e, 3000).src === 5500 && ED.locate(e, 9999).src === 6000, 'every moment of the video has its place in the clip');
  const c = ED.crop(e.pieces[1]); ok(c.w === 0.5 && c.x === 0 && near(c.y, 0.25), 'a zoomed view stays inside the picture');
  const x = ED.clean({ pieces: [{ from: -5, to: 1e9, speed: 99, zoom: 0 }, { from: 5, to: 4 }], texts: [{ text: 'a'.repeat(999), color: 'red', x: 7 }], redraw: 1, mods: { hb: 1, nope: 1 } }, 8000);
  ok(x.pieces.length === 1 && x.pieces[0].to === 8000 && x.pieces[0].speed === 4 && x.texts[0].text.length === 200 && x.texts[0].color === '#ffffff' && x.mods.hb === true && !('nope' in x.mods), 'nonsense from the page is cleaned');
  ok(ED.clean({ pieces: [] }, 8000) === null && ED.clean(null, 1) === null, 'an empty edit is refused');
  const src2 = fs.readFileSync(src('main.js'), 'utf8');
  ok(ED.MODS.every((m) => m.keys.every((k) => /^clip/.test(k) || new RegExp('^  (.*[ ,])?' + k + ':', 'm').test(src2))), 'every switch is a real setting');
  const cfg = { hpMode: 'none', turretDots: false, turretHatBar: true, hitboxes: false }, m = ED.modsOf(cfg);
  ok(!m.hp && m.turret && !m.hb && m.names, 'the switches start as the mods are set');
  const s = ED.settingsOf({ ...m, hp: true, hb: true }, cfg); ok(s.hpMode === 'numbers' && s.hitboxes && s.turretHatBar && !s.turretDots, 'switching gives settings, and a mod keeps its own parts');
  const s2 = ED.settingsOf({ turret: true }, { turretDots: false, turretHatBar: false }); ok(s2.turretDots && s2.turretHatBar, 'a mod that was off comes with all its parts');

  // ---- a part of a match, also with what only the editor reads ----
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ce-')), O = E.OP, raw = JSON.stringify(['state', [{ weapons: [4, 9] }]]), f = [];
  f.push(O.PLAYER, 0, 5, 0, 100, 100, 0, 100, 100, 35, 0, 1, O.RAW, 0, 1, O.VIEW, 0, 1280, 720);
  for (let i = 1; i < 50; i++) f.push(O.MOVES, i * 100, 1, 5, 100 + i, 100, 0.5, O.KEY, i * 100, 2, i % 2, O.MOUSE, i * 100, 300 + i, 200, O.VALUE, i * 100, 3, i * 7);
  f.push(O.WHEEL, 4950, -1, O.FPS, 4960, 144);
  const whole = path.join(dir, 'a.mmr'), part = path.join(dir, 'b.mmr'), piece = E.pack(['me', raw, 'KeyW', 'points'], new Float32Array(f)), z = require('zlib').deflateRawSync(piece), h = Buffer.alloc(4); h.writeUInt32LE(z.length); fs.writeFileSync(whole, Buffer.concat([h, z]));
  C.sliceFile(whole, part, 2000);
  const got = E.parse(C.unpackFile(fs.readFileSync(part))), ops = {}; let end = 0;
  for (const k of got) for (let i = 0; i + 1 < k.data.length;) { const op = k.data[i], n = E.EACH[op] ? k.data[i + 2] * E.EACH[op] + 1 : E.LEN[op]; ops[op] = (ops[op] || 0) + 1; end = Math.max(end, k.data[i + 1]); i += 2 + n; }
  ok(end === 2000 && ops[O.KEY] === 20 && ops[O.MOUSE] === 20 && ops[O.VALUE] === 20 && ops[O.RAW] === 1 && ops[O.VIEW] === 1 && !ops[O.WHEEL], 'a clip gets everything up to its end, nothing after');
  ok(got.flatMap((k) => k.strings).includes(raw), 'long texts survive');
  C.sliceFile(whole, part, 1e9); C.sliceFile(part, whole, 3000); ok(E.build(E.parse(C.unpackFile(fs.readFileSync(whole)))).duration === 3000, 'a finished (small) replay can be cut too');

  // ---- the library ----
  const lib = createLibrary(path.join(dir, 'clips')), vid = path.join(lib.dir('killclipper'), 'x.mp4'); lib.list(); fs.writeFileSync(vid, 'x');
  const k = await lib.add({ title: 'Kill', type: 'kill', durMs: 1000 }, vid, 1); fs.writeFileSync(lib.dataOf('killclipper', k.id), 'data'); await lib.setMatch('killclipper', k.id, { fromMs: 5, toMs: 1005 });
  const again = createLibrary(path.join(dir, 'clips')).get('killclipper', k.id); ok(again.match.fromMs === 5, 'the clip remembers where it is in the match');
  await lib.move('killclipper', k.id); ok(fs.existsSync(lib.dataOf('saved', k.id)) && lib.get('saved', k.id).match, 'moving a clip takes its match data along');
  await lib.remove('saved', k.id); ok(!fs.readdirSync(lib.dir('saved')).some((n) => /mmr$/.test(n)), 'deleting it deletes that too');
  fs.rmSync(dir, { recursive: true, force: true });
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
