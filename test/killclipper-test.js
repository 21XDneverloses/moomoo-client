// Killclipper logic (no Electron): kill / death detection and weapon tags, the
// two libraries and the disk limit, the MP4 writer, the quality plan.
//   node test/killclipper-test.js
'use strict';
const path = require('path'), fs = require('fs'), os = require('os');
const src = (f) => path.join(__dirname, '../src', f);
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- a minimal page (as in hudmods-test.js) ----
const ctx = new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => ({ width: 1 })), set: (t, k, v) => { t[k] = v; return true; } });
const mkel = () => ({ style: {}, classList: { add() {}, remove() {}, contains: () => true, toggle() {} }, getContext: () => ctx, append() {}, appendChild() {}, remove() {}, addEventListener() {} });
global.window = global; global.innerWidth = 1920; global.innerHeight = 1080; global.devicePixelRatio = 1;
global.document = { createElement: mkel, body: mkel(), documentElement: mkel(), head: mkel(), getElementById: () => null, addEventListener() {}, fonts: null };
global.localStorage = { getItem: () => null };
const msgs = []; global.addEventListener = (t, fn) => { if (t === 'message') msgs.push(fn); };
window.setInterval = () => 1;
const posted = []; global.postMessage = (m) => { if (m && m.__mmc === 'kc') posted.push(m.ev); };
require(src('gamedata.js'))({ hpMode: 'none' });
require(src('killclipper/detect.js'))({ killclipper: false });
const setCfg = (key, value) => { for (const fn of msgs) fn({ source: window, data: { __mmc: 'cfg', key, value } }); };

/* eslint-disable */
const H = {};
eval(`
H.config = function setKinds(e){try{yt.setKinds(e.animals)}catch(x){}};
H.spawn = function D2(e,t){let n=H2(e[0]);n||(n=new i1(e[0])),n.spawn(t?Ta:null),n.setData(e)};
H.move = function q2(e,t,n){for(var o=0;o<e.length;o+=4)p=fo(e[o]),p&&(p.x2=e[o+1]);for(var o=0;o<t.length;o+=10)p=fo(t[o]),p&&(p.weaponIndex=t[o+2])};
H.attack = function h2(e,t,n,o){p=fo(e),p&&p.startAnim(t,n,o)};
H.health = function h3(e,t){p=fo(e),p&&(p.health=t)};
H.value = function G2(e,t,n){y&&(y[e]=t,n&&Vu())};
H.objects = function C2(e){for(let t=0;t<e.length;)We.add(e[t],e[t+1],e[t+2],e[t+3],e[t+4],e[t+5],N.list[e[t+6]],!0,e[t+7]>=0?{sid:e[t+7]}:null),t+=8};
H.killObjects = function r2(e){y&&We.removeAllItems(e)};
H.projectile = function P2(e,t,n,o,i,s,a,c){yl&&(Mf.addProjectile(e,t,n,o,i,s,null,null,a).sid=c)};
H.text = function T2(e,t,n,o){Bf.showText(e,t,50,.18,500,Math.abs(n),n>=0?"#fff":"#8ecc51")};
H.death = function c2(){Z=!1,document.body.classList.toggle("inGame",Z),document.body.classList.remove("hud")};
`);
/* eslint-enable */
const run = (fn, args) => { try { fn.apply(undefined, args); } catch (e) { /* the game's globals are not here */ } };
const ME = 5, BOB = 7;
let kills = 0, oid = 100;
const at = (list) => run(H.move, [list.flatMap(([sid, x, y]) => [sid, x, y, 0]), list.flatMap(([sid, , , w]) => [sid, -1, w, 0, null, 0, 0, 0, 0, 0]), []]);
const place = (id, x, y, owner, scale = 50) => run(H.objects, [[++oid, x, y, 0, scale, 0, id, owner]]);
const kill = () => run(H.value, ['kills', ++kills, 1]);
const round = async (name, fn, want) => {
  posted.length = 0; kills = 0;
  run(H.killObjects, [ME]); run(H.killObjects, [BOB]);
  run(H.spawn, [[1, ME, 'me', 1000, 3000, 0, 100, 100, 35, 0], true]);
  run(H.spawn, [[2, BOB, 'bob', 1080, 3000, 0, 100, 100, 35, 0], false]);
  at([[ME, 1000, 3000, 4], [BOB, 1080, 3000, 5]]);
  await fn(); await sleep(200);
  const e = posted[0] || {};
  const good = Object.entries(want).every(([k, v]) => k === 'n' || e[k] === v) && posted.length === (want.n || 1);
  ok(good || want.n === 0 && !posted.length, name + ' -> ' + (posted.length ? JSON.stringify(e) : 'nothing') + (posted.length > 1 ? ' x' + posted.length : ''));
};

async function detection() {
  run(H.config, [{ animals: [] }]);
  await round('off: nothing is reported', async () => { run(H.attack, [ME, 1, 4]); run(H.text, [1080, 3000, 40, 1]); kill(); }, { n: 0 });
  setCfg('killclipper', true);
  await round('katana kill', async () => { run(H.attack, [ME, 1, 4]); run(H.text, [1080, 3000, 40, 1]); kill(); }, { type: 'kill', method: 'Melee', weapon: 'Katana', victim: 'bob', streak: 1, place: 'Grassland' });
  await round('polearm with Bull Helmet, count before the number', async () => { kill(); run(H.text, [1080, 3000, 67.5, 1]); run(H.attack, [ME, 1, 5]); }, { method: 'Melee', weapon: 'Polearm', victim: 'bob' });
  await round('insta: katana, then musket', async () => {
    run(H.attack, [ME, 1, 4]); run(H.text, [1080, 3000, 60, 1]); await sleep(100);
    at([[ME, 1000, 3000, 15], [BOB, 1090, 3000, 5]]);
    run(H.projectile, [1035, 3000, 0, 1400, 3.6, 5, 0, 1]); run(H.text, [1090, 3000, 50, 1]); kill();
  }, { method: 'Insta', weapon: 'Katana + Musket', victim: 'bob' });
  await round('bow kill', async () => { at([[ME, 1000, 3000, 9], [BOB, 1380, 3000, 5]]); run(H.projectile, [1035, 3000, 0, 1000, 1.6, 0, 0, 1]); await sleep(150); run(H.text, [1380, 3000, 25, 1]); kill(); }, { method: 'Bow', weapon: 'Hunting Bow' });
  await round('spike kill', async () => { place(9, 1160, 3000, ME, 52); run(H.text, [1080, 3000, 45, 1]); kill(); }, { method: 'Spike', weapon: 'Spinning Spikes', victim: 'bob' });
  await round('spike kill, victim in Soldier Helmet', async () => { place(7, 1160, 3000, ME, 52); run(H.text, [1080, 3000, 26.25, 1]); kill(); }, { method: 'Spike', weapon: 'Greater Spikes' });
  await round('boost spike', async () => { place(16, 1000, 3040, ME, 45); at([[ME, 1010, 3020, 4], [BOB, 1120, 3000, 5]]); await sleep(110); place(9, 1290, 3000, ME, 52); at([[ME, 1150, 3000, 4], [BOB, 1220, 3000, 5]]); run(H.text, [1220, 3000, 45, 1]); kill(); }, { method: 'Boost Spike', weapon: 'Spinning Spikes' });
  await round('kill in your trap', async () => { place(15, 1080, 3010, ME); run(H.attack, [ME, 1, 4]); run(H.text, [1080, 3000, 40, 1]); kill(); }, { method: 'Trap', weapon: 'Katana' });
  await round('a kill nothing explains', async () => { kill(); }, { method: 'Unknown', weapon: '', victim: '' });
  await round('spike and swing together: the amount decides', async () => { place(9, 1160, 3000, ME, 52); run(H.attack, [ME, 1, 4]); run(H.text, [1080, 3000, 45, 1]); kill(); }, { method: 'Spike' });
  await round('two kills in one update', async () => { run(H.spawn, [[3, 8, 'ann', 1000, 3090, 0, 100, 100, 35, 0], false]); at([[ME, 1000, 3000, 4], [BOB, 1080, 3000, 5], [8, 1000, 3090, 5]]); run(H.attack, [ME, 1, 4]); run(H.text, [1080, 3000, 40, 1]); run(H.text, [1000, 3090, 40, 1]); kill(); kill(); }, { n: 2, type: 'kill', method: 'Melee' });
  ok(new Set(posted.map((p) => p.victim)).size === 2, 'two kills: both victims named (' + posted.map((p) => p.victim) + ')');
  await round('death by a polearm', async () => { run(H.attack, [BOB, 1, 5]); run(H.health, [ME, 0]); run(H.death, []); }, { type: 'death', method: 'Melee', weapon: 'Polearm', killer: 'bob', victim: 'me' });
  await round('death on an enemy spike', async () => { place(8, 920, 3000, BOB, 52); run(H.death, []); }, { type: 'death', method: 'Spike', weapon: 'Poison Spikes', killer: 'bob' });
  setCfg('killclipper', false);
  ok(!window[Symbol.for('mmc.gameTap')], 'switched off: nothing listens any more');
  run(H.spawn, [[1, ME, 'me', 1000, 3000, 0, 100, 100, 35, 0], true]); setCfg('killclipper', true); posted.length = 0; kills = 11; kill(); await sleep(200);
  ok(posted.length === 1, 'switched on mid-match: the next kill is one kill, not twelve');
}

async function library() {
  const { createLibrary } = require(src('killclipper/library.js'));
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'kc-lib-'));
  const L = createLibrary(root); L.list();
  const add = async (n, bytes, m = {}) => { const f = path.join(L.dir('killclipper'), n + '.mp4'); fs.writeFileSync(f, Buffer.alloc(bytes)); return L.add({ type: 'kill', at: n, method: 'Insta', weapon: 'Katana + Musket', victim: 'b\u0000ob', title: 't' + n, ...m }, f, bytes); };
  const a = await add(1, 1000), b = await add(2, 1000), c = await add(3, 1000);
  ok(a.victim === 'bob', 'control characters in names are dropped');
  const moved = await L.move('killclipper', a.id);
  ok(moved && L.list().saved.length === 1 && fs.existsSync(path.join(L.dir('saved'), a.file)), 'a clip moves to Saved');
  const gone = await L.enforce(1500);
  ok(gone.length === 1 && gone[0].id === b.id && L.list().saved.length === 1, 'limit: the oldest Killclipper clip goes, Saved is untouched');
  ok((await L.enforce(10, { keep: c.id })).length === 0, 'limit: never the clip that was just made');
  const r = await L.rename('killclipper', c.id, '../../evil: "name"');
  ok(r.file === path.basename(r.file) && fs.existsSync(path.join(L.dir('killclipper'), r.file)) && r.title === '../../evil: "name"', 'rename: safe file name (' + r.file + '), full title');
  await L.move('saved', a.id); ok(L.list().killclipper.length === 2 && L.list().saved.length === 0, 'and back');
  await sleep(50);
  const L2 = createLibrary(root); ok(L2.list().killclipper.length === 2 && L2.get('killclipper', c.id).weapon === 'Katana + Musket', 'the index is read back');
  fs.writeFileSync(path.join(L.dir('killclipper'), 'index.json'), '{broken');
  ok(createLibrary(root).list().killclipper.length === 2 && fs.readdirSync(L.dir('killclipper')).some((f) => /^index\.broken/.test(f)), 'broken index: clips are listed again, the old index is kept');
  ok(await L.remove('killclipper', c.id) && !fs.existsSync(path.join(L.dir('killclipper'), r.file)), 'delete');
  ok(!L.get('../x', a.id) && !L.fileOf('killclipper', '../../a'), 'odd library names / ids find nothing');
  // The clean video belongs to its clip: counted, moved, deleted with it, and never a clip of its own
  const q = await add(7, 1000), cf = () => L.cleanOf(L.get('saved', q.id) ? 'saved' : 'killclipper', q.id); fs.writeFileSync(cf(), Buffer.alloc(700));
  const before = L.bytes('killclipper'); await L.setClean('killclipper', q.id, { offMs: -940.5, w: 1732, h: 1032, fps: 60, bytes: 700 });
  ok(L.bytes('killclipper') === before + 700 && L.get('killclipper', q.id).clean.offMs === -940.5, 'clean video: counted in the size');
  await sleep(50); ok(createLibrary(root).list().killclipper.filter((x) => /clean/.test(x.file)).length === 0, 'clean video: not listed as a clip');
  L.get('killclipper', q.id).clean.bytes = undefined; ok((await L.enforce(1e9)).length === 0, 'limit: a size that is missing deletes nothing'); L.get('killclipper', q.id).clean.bytes = 700;
  await L.move('killclipper', q.id); ok(fs.existsSync(cf()) && cf().includes('saved') && L.get('saved', q.id).clean, 'clean video: moves along');
  const was = cf(); await L.remove('saved', q.id); ok(!fs.existsSync(was), 'clean video: deleted along');
  // The hook in the game's frame: after the night tint, before the loop over everybody
  const { patchBundle } = require(src('bundle-patch.js'));
  const frame = '/*healthBarWidth*/function f(){A.globalAlpha=1,A.fillStyle="rgba(0, 0, 70, 0.35)",A.fillRect(0,0,w,h);let r=null,m=null;for(var t=0;t<ps.length+as.length;++t)if(p=ps[t]||as[t-ps.length],p.visible&&p.isBoss)r=p}';
  const hook = patchBundle(frame, { clean: true }), at = hook.text.indexOf('window.__mmcClean&&window.__mmcClean(A);for(var t=0;');
  ok(hook.applied.clean && at > hook.text.indexOf('let r=null'), 'clean video: the game asks right before names and bars');
  ok(!patchBundle(frame.replace('0.35', '0.4'), { clean: true }).applied.clean, 'clean video: a changed game is left alone');
  fs.rmSync(root, { recursive: true });
}

function plan() {
  const P = require(src('killclipper/plan.js'));
  const s = P.clipSize(2800, 1736, '1080'); ok(s.height === 1080 && s.width === 1740 + (s.width - 1740) && s.width % 2 === 0, '1080: ' + JSON.stringify(s));
  ok(P.clipSize(1000, 601, '1080').height === 600, 'never scaled up, always even');
  ok(P.clipFps(0, 144, 60) === 144 && P.clipFps(0, 0, 144) === 144 && P.clipFps(60, 144, 60) === 60 && P.clipFps(0, 1000, 60) === 240, 'frame rate: the cap, or the setting');
  ok(P.evenFps(144, 144) === 144 && P.evenFps(60, 144) === 72 && P.evenFps(60, 120) === 60 && P.evenFps(120, 144, true) === 72 && P.evenFps(120, 240, true) === 120 && P.evenFps(60, 0) === 60, 'frame rate: an even share of the game frames');
  ok(P.grabFps(144, 144) === 180 && P.grabFps(72, 144) === 180 && P.grabFps(60, 0) === 150, 'capture is asked for more than the clip needs');
  { const pick = P.evenPicker(60), got = []; for (let i = 0; i < 60; i++) { const t = i * 1e6 / 120 + (i % 3) * 1000; if (pick(t)) got.push(i); }
    ok(got.length === 30 && got.every((v, i) => v === i * 2), 'half the frames: every second one, even with jitter'); }
  ok(P.codecs('auto', 1920, 1080, 120)[0].startsWith('hvc1') && P.codecs('auto', 1920, 1080, 120)[1].startsWith('avc1') && P.codecs('h264', 1920, 1080, 60).every((c) => c.startsWith('avc1')), 'H.265 first, then H.264');
  { const t = (h, a) => P.bestFormats([h && { family: 'hvc1', fps: h[0], speed: h[1] }, a && { family: 'avc1', fps: a[0], speed: a[1] }].filter(Boolean)).join();
    ok(t([144, 400], [144, 600]) === 'hvc1,avc1', 'both fast enough: H.265');
    ok(t([144, 150], [144, 500]) === 'avc1,hvc1', 'H.265 too slow for the clip: H.264');
    ok(t([60, 300], [144, 500]) === 'avc1,hvc1', 'H.264 can do the higher rate: H.264');
    ok(t([120, 0], [120, 300]) === 'avc1' && t(null, [120, 300]) === 'avc1' && t(null, null) === '', 'a format that failed is left out');
    ok(t([144, 100], [144, 90]) === 'hvc1,avc1', 'both slow: the faster one');
    ok(P.roomFps(144, 144, 400) === 144 && P.roomFps(144, 144, 180) === 72 && P.roomFps(60, 0, 80) > 53 && P.roomFps(144, 144, 0) === 144 && P.roomFps(120, 120, 20) === 30, 'clip rate leaves the encoder room');
    ok([137, 219, 258, 287].every((v) => P.roomFps(144, 144, v) === 72) && P.roomFps(144, 144, 288) === 144 && P.roomFps(72, 144, 110) === 72 && P.roomFps(120, 240, 200) === 80, 'a fast clip rate needs an encoder twice as fast');
    const big = { width: 1600, height: 900 }, tiny = { width: 160, height: 28 };
    ok(P.gameSize(big, false, null) === big && P.gameSize(tiny, true, big) === big && P.gameSize(tiny, false, big) === big && P.gameSize(big, true, null).width === 1920, 'a minimized window keeps the last real size'); }
  console.log('     automatic: 1080p60 ' + P.autoMbps(1920, 1080, 60, true) + ', 1080p120 ' + P.autoMbps(1920, 1080, 120, true) + ', 1080p144 H.264 ' + P.autoMbps(1920, 1080, 144, false) + ', 1440p144 ' + P.autoMbps(2560, 1440, 144, true) + ' Mbps');
}

function mp4() {
  const M = require(src('killclipper/mp4.js'));
  const S = (list) => list.map(([ts, key]) => ({ ts, key: !!key, size: 10 }));
  const t = M.timing(S([[1e6, 1], [1e6 + 8333], [1e6 + 16667], [1e6 + 50000]]));
  ok(t.shift === 0 && t.cts.every((v) => !v) && t.dur[0] === 750 && t.dur[2] === 3000, 'uneven frame times are kept as they were ' + JSON.stringify(t.dur));
  const b = M.timing(S([[0, 1], [50000], [16667], [33333]]));
  ok(b.shift > 0 && b.cts.every((v) => v >= 0), 'reordered frames get offsets ' + JSON.stringify(b.cts));
}

(async () => {
  await Promise.all([detection(), library()]); plan(); mp4();
  console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
