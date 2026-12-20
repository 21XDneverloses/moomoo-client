// Name Opacity + Map Colours (1.0.55): the two bundle patches on the game's
// own code (verbatim from moomoo.io index-cc1e5a80.js, 2026-12-20), run with
// stand-in renderers.
//   node test/name-map-test.js
'use strict';
const { patchBundle } = require('../src/bundle-patch');
let fails = 0;
const ok = (c, m) => { if (!c) { console.log('FAIL ' + m); fails++; } else console.log('ok   ' + m); };

// the game's name label block (players and animals) and the ground fill, as in the live script
const NAMES = 'function drawUnits(p,y,c,l,A,Fo,C,zi,qg,Qc,Ig,Xr,Cg,Yr,gu){if(p.visible){const d=p.disguised?Yr(p.clan,p.clan):Yr(p.team,p==y&&gu()?null:p.clan);if(d.text!=""||(p.name||"")!=""){const u=p.y-l-p.scale-C.nameY,v=p.nameScale||30,b=v*Cg,w=p!=y&&p.clan&&p.clan==y.clan&&!(p.team&&p.team==y.team),g=w?Ig:"#fff",k=[],T=function(E,P,ee){E&&k.push({text:E,size:P,color:ee})};d.text&&(T(d.before,b,g),T(d.gold,b,w?g:Xr),T(d.text.slice(d.before.length+d.gold.length)+" ",b,g)),T(p.name||"",v,g);const _=Fo.label(k,p.x-c,u,{outline:Qc,outlineWidth:p.nameScale?11:8}),G=qg[p.iconIndex]||null;if(p.isLeader&&!(p.iconIndex>=2)&&zi.crown.isLoaded){var s=C.crownIconScale,i=p.x-c-s/2-_/2-C.crownPad;A.drawImage(zi.crown,i,u-s/2-5,s,s)}if(G&&zi[G].isLoaded){var s=C.crownIconScale,i=p.x-c-s/2+_/2+C.crownPad;A.drawImage(zi[G],i,u-s/2-5,s,s)}}p.health>0&&(A.fillStyle=Qc,A.fillRoundRect(p.x-c-C.healthBarWidth-C.healthBarPad,p.y-l+p.scale+C.nameY,C.healthBarWidth*2+C.healthBarPad*2,17,8),A.fillStyle=p==y||p.team&&p.team==y.team?"#8ecc51":"#cc5151",A.fillRoundRect(p.x-c-C.healthBarWidth,p.y-l+p.scale+C.nameY+C.healthBarPad,C.healthBarWidth*2*(p.health/p.maxHealth),17-C.healthBarPad*2,7))}}';
const GROUND = 'function drawGround(C,A,fe,pe,l,c,Pd,ec,hn,qc,Qe){C.snowBiomeTop-l<=0&&C.mapScale-C.snowBiomeTop-l>=pe?(A.fillStyle="#b6db66",A.fillRect(0,0,fe,pe)):C.mapScale-C.snowBiomeTop-l<=0?(A.fillStyle="#dbc666",A.fillRect(0,0,fe,pe)):C.snowBiomeTop-l>=pe?(A.fillStyle="#fff",A.fillRect(0,0,fe,pe)):C.snowBiomeTop-l>=0?(A.fillStyle="#fff",A.fillRect(0,0,fe,C.snowBiomeTop-l),A.fillStyle="#b6db66",A.fillRect(0,C.snowBiomeTop-l,fe,pe-(C.snowBiomeTop-l))):(A.fillStyle="#b6db66",A.fillRect(0,0,fe,C.mapScale-C.snowBiomeTop-l),A.fillStyle="#dbc666",A.fillRect(0,C.mapScale-C.snowBiomeTop-l,fe,pe-(C.mapScale-C.snowBiomeTop-l))),ec||(A.globalAlpha=1,A.fillStyle="#dbc666",Pd(c,l,A,C.riverPadding),A.fillStyle="#91b2db",Pd(c,l,A,(hn-1)*250))}';
const TEXT = 'var healthBarWidth=1;' + NAMES + ';' + GROUND + ';window.__fns={drawUnits,drawGround};';

const both = patchBundle(TEXT, { nameAlpha: true, mapColor: true, names: true, nameColor: true });
ok(both.applied.nameAlpha && both.applied.mapColor, 'both patches found once in the game code');
ok(both.applied.names && both.applied.nameColor, 'Focus names + Name Colours still apply alongside');
const none = patchBundle(TEXT, {});
ok(!none.patched, 'off: script untouched');

function load(text) {
  const window = {};
  new Function('window', text)(window);
  return window;
}
let win;
try { win = load(both.text); ok(true, 'patched script parses and runs'); } catch (e) { ok(false, 'patched script parses: ' + e.message); }

// ---- names ----
function ctx(name) {
  const log = [];
  return { name, log, globalAlpha: 1, fillStyle: '', label() { log.push(['label', this.globalAlpha]); return 40; }, drawImage() { log.push(['img', this.globalAlpha]); },
    fillRoundRect() { log.push(['bar', this.globalAlpha]); }, fillRect() { log.push(['rect', this.fillStyle]); } };
}
const C = { nameY: 34, crownIconScale: 30, crownPad: 15, healthBarWidth: 50, healthBarPad: 4.5, snowBiomeTop: 2400, mapScale: 14400, riverPadding: 114 };
const zi = { crown: { isLoaded: true } };
const me = { visible: true, isPlayer: true, sid: 1, name: 'me', x: 0, y: 0, scale: 35, health: 100, maxHealth: 100, isLeader: true, team: 'T' };
const mate = Object.assign({}, me, { sid: 2, name: 'mate', isLeader: false });
const enemy = Object.assign({}, me, { sid: 3, name: 'foe', isLeader: false, team: null });
const Yr = () => ({ text: '', before: '', gold: '' });
function draw(p, A, L) { win.__fns.drawUnits(p, me, 0, 0, A, L, C, zi, [], '#333', '#fff', '#ff0', 0.7, Yr, () => false); }
win.__mmcNameAlpha = (p, isMe) => (isMe ? 0.5 : p === mate ? 0.25 : 1);
{
  const A = ctx('world');
  draw(me, A, A);
  const lab = A.log.find((e) => e[0] === 'label'), img = A.log.find((e) => e[0] === 'img'), bar = A.log.find((e) => e[0] === 'bar');
  ok(lab[1] === 0.5 && img[1] === 0.5, 'my name and crown at 50 %');
  ok(bar[1] === 1 && A.globalAlpha === 1, 'health bar and the canvas afterwards at full opacity');
  const B = ctx('world'), T = ctx('text');
  draw(mate, B, T);
  ok(T.log[0][1] === 0.25 && T.globalAlpha === 1 && B.globalAlpha === 1, 'sharp text layer (hi-DPI) faded too and restored');
  const D = ctx('world');
  draw(enemy, D, D);
  ok(D.log[0][1] === 1, 'enemy at 100 %: drawn as the game does');
  const E = ctx('world'); E.globalAlpha = 0.8;
  win.__mmcNameAlpha = () => 0.5;
  draw(enemy, E, E);
  ok(Math.abs(E.log[0][1] - 0.4) < 1e-9 && E.globalAlpha === 0.8, 'multiplies the canvas\'s own alpha and puts it back');
  delete win.__mmcNameAlpha;
  const F = ctx('world');
  draw(enemy, F, F);
  ok(F.log[0][1] === 1, 'no client script: names as the game draws them');
  // Focus Mode hides the name: nothing drawn, no alpha touched
  win.__mmcNameAs = () => '';
  win.__mmcNameAlpha = () => 0.5;
  const G = ctx('world');
  draw(enemy, G, G);
  ok(!G.log.some((e) => e[0] === 'label') && G.globalAlpha === 1, 'Focus Mode still hides names (no label drawn)');
  win.__mmcNameAs = (p, isMe) => (isMe ? undefined : '');
  const H = ctx('world');
  draw(me, H, H);
  ok(H.log[0][0] === 'label' && H.log[0][1] === 0.5, 'Focus Keep My Name: my name shows, faded');
  delete win.__mmcNameAs;
}

// ---- ground ----
function ground(l, cols) {
  win.__mmcMapCol = cols;
  const A = ctx('world'), river = [];
  win.__fns.drawGround(C, A, 1920, 1080, l, 0, (c, ll, a) => river.push(a.fillStyle), false, 1, 1, 16);
  return A.log.filter((e) => e[0] === 'rect').map((e) => e[1]).concat(river.map((r) => 'river:' + r));
}
const COLS = { grass: '#111111', snow: '#222222', desert: '#333333', bank: '#444444', river: '#555555' };
ok(ground(5000, null).join() === '#b6db66,river:#dbc666,river:#91b2db', 'off: the game\'s grass + river colours');
ok(ground(5000, COLS).join() === '#111111,river:#444444,river:#555555', 'forest: grass, bank and river colours');
ok(ground(0, COLS).join() === '#222222,river:#444444,river:#555555', 'winter: snow colour');
ok(ground(2000, COLS).join() === '#222222,#111111,river:#444444,river:#555555', 'snow / forest edge');
ok(ground(14000, COLS).join() === '#333333,river:#444444,river:#555555', 'desert colour');
ok(ground(11500, COLS).join() === '#111111,#333333,river:#444444,river:#555555', 'forest / desert edge');
ok(ground(5000, { grass: null, snow: null, desert: null, bank: null, river: '#555555' }).join() === '#b6db66,river:#dbc666,river:#555555', 'a missing colour falls back to the game\'s');

// hudmods' side (__mmcNameAlpha / __mmcMapCol): test/hudmods-test.js
console.log(fails ? fails + ' FAILED' : 'name opacity + map colours: all passed');
process.exit(fails ? 1 : 0);
