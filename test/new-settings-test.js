// 1.0.37 settings without Electron: the chat colour patch (bundle-patch.js
// 'chatColor') and the Custom Mouse Pointer CSS (cursor.js).
//   node test/new-settings-test.js
'use strict';
const path = require('path');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };

// ---- chat colour patch ----
const { patchBundle } = require(path.join(__dirname, '../src/bundle-patch.js'));
const game = 'var healthBarWidth=1;function drawChat(A,p){A.fillRoundRect(0,0,10,10,6);A.text(p.chatMessage,p.x,p.y,32,{color:"#fff"})}';
const r = patchBundle(game, { chatColor: true });
ok(r.applied.chatColor, 'chat colour patch found');
ok(/\(window\.__mmcChatText\?window\.__mmcChatText\(A,p\):A\)\.text\(p\.chatMessage,p\.x/.test(r.text), 'the bubble text asks __mmcChatText(renderer, player) for its renderer');
const tmp = path.join(require('os').tmpdir(), 'mmc-chat-' + process.pid + '.js');
require('fs').writeFileSync(tmp, r.text);
ok(require('child_process').spawnSync(process.execPath, ['--check', tmp]).status === 0, 'patched script still parses');
require('fs').unlinkSync(tmp);
// run the patched draw: without the hook, and with one that swaps the colour
const run = (hook) => {
  const got = [];
  const A = { fillRoundRect() {}, text(...a) { got.push(a); } };
  const w = { __mmcChatText: hook };
  new Function('window', r.text.slice(r.text.indexOf('var healthBarWidth')) + ';drawChat(arguments[1],{chatMessage:"hi",x:1,y:2});')(w, A);
  return got;
};
let g = run(undefined);
ok(g.length === 1 && g[0][0] === 'hi' && g[0][4].color === '#fff', 'no hook: drawn exactly as the game does');
g = run((A) => ({ text: (s, x, y, n, o) => A.text(s, x, y, n, Object.assign({}, o, { color: '#123456' })) }));
ok(g.length === 1 && g[0][4].color === '#123456', 'hook: same text, new colour');
const twice = patchBundle(game + 'function b(B,q){B.text(q.chatMessage,0,0,32)}', { chatColor: true });
ok(!twice.applied.chatColor, 'two matches: not patched (unsure which is the bubble)');
ok(!patchBundle(game, {}).applied.chatColor, 'not asked: not patched');

// ---- name colour patch (same shape as the game's label code) ----
const lab = 'var healthBarWidth=1;function drawName(p,y,Do){const d=Lr(p.team,p==y&&eu()?null:p.clan);if(d.text!=""||(p.name||"")!=""){const S=30,b=!1,g=b?"#0f0":"#fff",k=[],T=function(M,O,ee){M&&k.push({text:M,size:O,color:ee})};d.text&&(T(d.before,S,g)),T(p.name||"",S,g);Do.label(k)}}function Lr(){return{text:"",before:""}}function eu(){return!1}';
const nc = patchBundle(lab, { nameColor: true, names: true });
ok(nc.applied.nameColor && nc.applied.names, 'name colour patch found (with the Focus Mode name patch)');
const tmp2 = path.join(require('os').tmpdir(), 'mmc-name-' + process.pid + '.js');
require('fs').writeFileSync(tmp2, nc.text);
ok(require('child_process').spawnSync(process.execPath, ['--check', tmp2]).status === 0, 'patched name code still parses');
require('fs').unlinkSync(tmp2);
const drawName = (hook) => {
  let got = null;
  const w = { __mmcNameColor: hook };
  new Function('window', 'out', nc.text.slice(nc.text.indexOf('var healthBarWidth')) + ';drawName({name:"bob",sid:2},{sid:1},{label(k){out(k)}});')(w, (k) => { got = k; });
  return got;
};
let k = drawName(undefined);
ok(k && k.length === 1 && k[0].text === 'bob' && k[0].color === '#fff', 'no hook: name drawn in the game\'s colour');
k = drawName(() => undefined);
ok(k[0].color === '#fff', 'hook says nothing: the game\'s colour');
k = drawName((p) => (p.name === 'bob' ? '#ff6b6b' : undefined));
ok(k[0].text === 'bob' && k[0].color === '#ff6b6b', 'hook: same name, new colour');
ok(!patchBundle(lab, {}).applied.nameColor, 'name colour not asked: not patched');

// ---- Custom Mouse Pointer ----
const listeners = [];
const mkctx = () => new Proxy({}, { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => { t[k] = v; return true; } });
const head = { children: [], appendChild(n) { n.isConnected = true; this.children.push(n); } };
global.window = global;
global.devicePixelRatio = 2;
global.addEventListener = (t, fn) => { if (t === 'message') listeners.push(fn); };
global.matchMedia = () => ({ addEventListener() {} });
global.document = {
  head, documentElement: head,
  createElement: (tag) => ({ tagName: tag, isConnected: false, textContent: '', width: 0, height: 0, getContext: () => mkctx(), toDataURL: () => 'data:image/png;base64,QUJD' }),
  addEventListener() {},
};
class FakeImage { set src(v) { this._src = v; this.naturalWidth = 64; this.naturalHeight = 32; setTimeout(() => this.onload && this.onload(), 0); } get src() { return this._src; } }
global.Image = FakeImage;
const send = (key, value) => { for (const fn of listeners) fn({ source: window, data: { __mmc: 'cfg', key, value } }); };
require(path.join(__dirname, '../src/cursor.js'))({ cursorOn: false, cursorStyle: 'crosshair', cursorColor: '#ffffff', cursorSize: 24, cursorOutline: true, cursorMenus: false, cursorImage: '', cursorHotspot: 'center' });
const css = () => window[Symbol.for('mmc.cursorValue')]();
(async () => {
  ok(css() === '', 'off: the normal pointer');
  send('cursorOn', true);
  ok(/^body\.hud,body\.hud canvas,/.test(css()) && /cursor:-webkit-image-set\(url\("data:image\/png;base64,QUJD"\) 2x\) 12 12, url\("data:image\/png;base64,QUJD"\) 12 12, crosshair !important/.test(css()), 'on: crosshair picture, sharp at 2x, click point in the centre, only in a match');
  send('cursorMenus', true);
  ok(/^body,body canvas,/.test(css()), 'Also On Menus: the whole page');
  send('cursorStyle', 'arrow');
  ok(/\) 1 1, crosshair/.test(css()), 'arrow: click point at its tip');
  send('cursorStyle', 'image');
  ok(css() === '', 'My Picture with no picture: the normal pointer');
  send('cursorImage', 'data:image/png;base64,QUJD');
  await new Promise((res) => setTimeout(res, 5));
  ok(/\) 12 6, auto !important/.test(css()), 'My Picture: scaled to the size, click point in its centre (' + css().slice(-40) + ')');
  send('cursorHotspot', 'tip');
  await new Promise((res) => setTimeout(res, 5));
  ok(/\) 0 0, auto !important/.test(css()), 'My Picture, Top Left: click point at its corner');
  send('cursorImage', 'javascript:alert(1)');
  ok(css() === '', 'anything but PNG data is ignored');
  send('cursorOn', false);
  ok(css() === '', 'off again: the normal pointer');
  console.log(fails ? fails + ' FAILED' : 'all passed');
  process.exit(fails ? 1 : 0);
})();
