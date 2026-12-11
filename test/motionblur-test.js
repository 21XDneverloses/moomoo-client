// Motion Blur (1.0.31, src/motionblur.js) logic test. No Electron needed:
//   node test/motionblur-test.js
// A small stand-in for the game's script, written in the same minified
// shapes the patch looks for, is patched by bundle-patch.js and then run
// against a fake WebGL context: the shaders, the second vertex buffer and
// the per-sprite motion values are checked. If research/index-*.js (the
// game's own script) is there, the patch is checked against it too.
'use strict';
const fs = require('fs');
const path = require('path');
const { patchBundle } = require('../src/bundle-patch');

let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const near = (a, b, e = 1e-4) => Math.abs(a - b) <= e;

// ---- the stand-in game script ----
const VS = '\nattribute vec2 aPos;\nattribute vec2 aUv;\nattribute vec4 aColor;\nattribute float aPage;\nuniform vec2 uResolution;\nvarying vec2 vUv;\nvarying vec4 vColor;\nvarying float vPage;\nvoid main() {\n  vUv = aUv;\n  vColor = aColor;\n  vPage = aPage;\n  gl_Position = vec4(aPos / uResolution, 0.0, 1.0);\n}';
const FS = '\nprecision mediump float;\nuniform sampler2D uPage0;\nuniform sampler2D uPage1;\nuniform sampler2D uPage2;\nuniform sampler2D uPage3;\nvarying vec2 vUv;\nvarying vec4 vColor;\nvarying float vPage;\nvoid main() {\n  gl_FragColor = texture2D(uPage0, vUv) * vColor;\n}';
const GAME = [
  'const VS=' + JSON.stringify(VS) + ',FS=' + JSON.stringify(FS) + ',MAXQ=64,STRIDE=24,FPV=STRIDE/4,PG=4;',
  'function makeR(cv,op){op=op||{};const pages=Math.max(1,Math.min(PG,op.maxPages||PG)),gl=cv.getContext("webgl",{alpha:!!op.overlay});',
  'let prog,vb,n=0,a=1,b=0,c=0,d=1,e=0,f=0;const buf=new ArrayBuffer(MAXQ*4*STRIDE),fl=new Float32Array(buf),u32=new Uint32Array(buf),st=[],R={};',
  'function init(){const sh=function(t,src){const s=gl.createShader(t);return gl.shaderSource(s,src),gl.compileShader(s),s};prog=gl.createProgram(),gl.attachShader(prog,sh(gl.VERTEX_SHADER,VS)),gl.attachShader(prog,sh(gl.FRAGMENT_SHADER,FS)),gl.linkProgram(prog),gl.useProgram(prog),vb=gl.createBuffer(),gl.bindBuffer(gl.ARRAY_BUFFER,vb),gl.bufferData(gl.ARRAY_BUFFER,buf.byteLength,gl.DYNAMIC_DRAW);const p=gl.getAttribLocation(prog,"aPos"),uv=gl.getAttribLocation(prog,"aUv"),pg=gl.getAttribLocation(prog,"aPage");gl.vertexAttribPointer(p,2,gl.FLOAT,!1,STRIDE,0),gl.vertexAttribPointer(uv,2,gl.FLOAT,!1,STRIDE,8),gl.vertexAttribPointer(pg,1,gl.FLOAT,!1,STRIDE,20)}',
  'function flush(){n&&(gl.bufferSubData(gl.ARRAY_BUFFER,0,new Uint8Array(buf,0,n*4*STRIDE)),gl.drawElements(gl.TRIANGLES,n*6,gl.UNSIGNED_SHORT,0),n=0)}',
  'function quad(s,x,y,w,h,col){n===MAXQ&&flush();const x2=x+w,y2=y+h;let o=n*4*FPV;const q=[x,y,s.u0,s.v0,x2,y,s.u1,s.v0,x2,y2,s.u1,s.v1,x,y2,s.u0,s.v1];for(let i=0;i<16;i+=4)fl[o]=a*q[i]+c*q[i+1]+e,fl[o+1]=b*q[i]+d*q[i+1]+f,fl[o+2]=q[i+2],fl[o+3]=q[i+3],u32[o+4]=col,fl[o+5]=s.page,o+=FPV;n++}',
  'return R.save=function(){st.push(a,b,c,d,e,f)},R.restore=function(){f=st.pop(),e=st.pop(),d=st.pop(),c=st.pop(),b=st.pop(),a=st.pop()},R.translate=function(x,y){e+=a*x+c*y,f+=b*x+d*y},R.rotate=function(r){const C=Math.cos(r),S=Math.sin(r),A=a*C+c*S,B=b*C+d*S;c=c*C-a*S,d=d*C-b*S,a=A,b=B},R.drawImage=function(s,x,y,w,h){quad(s,x,y,w===void 0?s.width:w,h===void 0?s.height:h,4294967295)},R.clear=function(){n=0},R.endFrame=function(){flush()},init(),R}',
  'var p,camX=0,camY=0,W=800,H=600,dt=16,me=null,players=[],animals=[],objs=[],shots=[],R=null,aim=function(){return 0},healthBarWidth=50;',
  'const SPR={u0:0.1,v0:0.2,u1:0.3,v1:0.4,page:0,width:40,height:40};',
  'function inView(){return!0}function drawA(p,r){r.drawImage(SPR,-20,-20)}function drawP(p,r){r.drawImage(SPR,-20,-20)}function drawS(a,b,p,r){r.drawImage(SPR,-5,-5,10,10)}',
  'function players1(l,t){for(let o=0;o<players.length;++o)if(p=players[o],p.visible){if(R.globalAlpha=p.invisible?.5:1,F=(p==me?aim():p.dir)+p.dirPlus,R.save(),R.translate(p.x-l,p.y-t),p.dive){R.restore();continue}R.rotate(F),drawP(p,R),R.restore()}}var F=0;',
  'function objects1(e,l,t){const o=objs;if(!o||!o.length)return;let i,a,s;for(let c=0;c<o.length;++c)if(p=o[c],a=p.x+p.xWiggle-l,s=p.y+p.yWiggle-t,R.globalAlpha=p.hideFromEnemy?.6:1,p.isItem){if(!p.dir){R.drawImage(SPR,a-20,s-20);continue}R.save(),R.translate(a,s),R.rotate(p.dir),R.drawImage(SPR,-20,-20),R.restore()}else R.save(),R.translate(a,s),R.drawImage(SPR,-20,-20),R.restore()}',
  'function shots1(l,t){for(let o=0;o<shots.length;++o)p=shots[o],p.active&&inView(p.x-l,p.y-t,p.scale)&&(R.save(),R.translate(p.x-l,p.y-t),R.rotate(p.dir),drawS(0,0,p,R),R.restore())}',
  'function frame(){me&&me.alive&&(camX=me.x,camY=me.y);const l=camX-W/2,t=camY-H/2;R.clear();',
  'for(var i=0;i<players.length+animals.length;++i)if(p=players[i]||animals[i-players.length],p.visible&&p.isBoss)p.boss=1;',
  'objects1(0,l,t);for(let i=0;i<animals.length;++i)p=animals[i],p.active&&p.visible&&(p.animate(dt),R.save(),R.translate(p.x-l,p.y-t),R.rotate(p.dir+p.dirPlus-Math.PI/2),drawA(p,R),R.restore());',
  'shots1(l,t);players1(l,t);R.endFrame()}',
  'globalThis.__game={frame,makeR,set:function(o){me=o.me;players=o.players;animals=o.animals;objs=o.objs;shots=o.shots;R=o.R}};',
].join('\n');

const opts = { motion: true, motionBlur: true, motionBlurAmount: 10, motionBlurQuality: 'balanced', motionBlurMax: 40, motionBlurSelf: true,
  motionBlurOthers: true, motionBlurSwing: true, motionBlurObjects: true, motionBlurShots: true, motionBlurScenery: false };
const r = patchBundle(GAME, opts);
ok(r.patched && r.applied.motion, 'motion patch applies to the stand-in script');
const parts = r.applied.motionParts || {};
ok(['renderer', 'camera', 'players', 'swing', 'animals', 'shots', 'objects'].every((k) => parts[k]), 'every hook found: ' + Object.keys(parts).join(', '));
ok(!patchBundle(GAME, { ...opts, motion: false }).applied.motion, 'off = the script is left alone');
// a renderer that is not the shape expected: nothing at all is changed
const broken = GAME.replace('n===MAXQ&&flush();', 'if(n===MAXQ)flush();');
ok(!patchBundle(broken, opts).applied.motion, 'renderer not recognised -> no motion edits at all');

// ---- a fake WebGL context ----
function fakeGL() {
  let bound = null, prog = null, id = 0, loc = 0;
  const attrs = {}, ptr = {}, uniforms = {}, draws = [];
  const gl = {
    createBuffer: () => ({ id: ++id, data: null }), bindBuffer: (t, x) => { if (t === 'ARRAY_BUFFER') bound = x; },
    bufferData: (t, x) => { if (t === 'ARRAY_BUFFER') bound.data = new ArrayBuffer(typeof x === 'number' ? x : x.byteLength); },
    bufferSubData: (t, off, d) => { new Uint8Array(bound.data).set(new Uint8Array(d.buffer, d.byteOffset, d.byteLength), off); },
    getBufferParameter: () => bound.data.byteLength,
    getParameter: (p) => (p === 'ARRAY_BUFFER_BINDING' ? bound : p === 'CURRENT_PROGRAM' ? prog : null),
    createShader: (t) => ({ t }), shaderSource: (x, s) => { x.src = s; }, compileShader() {}, getShaderParameter: () => true,
    createProgram: () => ({ sh: [] }), attachShader: (p, x) => p.sh.push(x), linkProgram() {}, getProgramParameter: () => true,
    useProgram: (p) => { prog = p; }, deleteProgram() {}, deleteShader() {},
    getAttribLocation: (p, n) => (n in attrs ? attrs[n] : (attrs[n] = loc++)), getUniformLocation: (p, n) => n,
    uniform1i: (l, v) => { uniforms[l] = v; }, enableVertexAttribArray() {},
    vertexAttribPointer: (l, sz, ty, nm, stride, off) => { ptr[l] = { buf: bound, sz, stride, off }; },
    drawElements: (m, count) => {
      const read = (name, v) => { const a = ptr[attrs[name]]; if (!a) return null; const f = new Float32Array(a.buf.data); const o = (v * a.stride + a.off) / 4; return Array.from(f.slice(o, o + a.sz)); };
      const quads = [];
      for (let q = 0; q < count / 6; q++) quads.push({ pos: read('aPos', q * 4), motion: read('aMotion', q * 4), bounds: read('aBounds', q * 4), angular: read('aAngular', q * 4) });
      draws.push({ quads, taps: uniforms.uTaps });
    },
  };
  gl.prog = () => prog; gl.draws = draws;
  return new Proxy(gl, { get: (t, k) => (k in t ? t[k] : typeof k === 'string' && /^[A-Z_0-9]+$/.test(k) ? k : () => null) });
}

// ---- run it ----
let now = 1000;
global.window = globalThis;
global.addEventListener = (t, fn) => { if (t === 'message') (global.__msg = global.__msg || []).push(fn); };
global.document = { hidden: false, addEventListener() {} };
Object.defineProperty(global, 'performance', { value: { now: () => now }, configurable: true });
new Function(r.text)();
const gl = fakeGL();
const R = __game.makeR({ getContext: () => gl, addEventListener() {} }, {});
const sh = gl.prog().sh.map((x) => x.src);
ok(/uniform int uTaps;/.test(sh[1]) && /for \(int j = 0; j < 9; j\+\+\)/.test(sh[1]) && /attribute vec2 aMotion;/.test(sh[0]), 'the game compiles the motion shaders (MoomooVisuals sampling)');
const overlay = __game.makeR({ getContext: () => fakeGL(), addEventListener() {} }, { overlay: true });
ok(overlay.__mmcMB && !overlay.__mmcMB.on, 'an overlay renderer keeps the plain shader');

const me = { sid: 1, x: 1000, y: 1000, alive: true, visible: true, dir: 0, dirPlus: 0 };
const other = { sid: 2, x: 1200, y: 1000, alive: true, visible: true, dir: 0, dirPlus: 0 };
const cow = { sid: 7, x: 900, y: 900, active: true, visible: true, dir: 0, dirPlus: 0, animate() {} };
const mill = { sid: 9, x: 1100, y: 1100, xWiggle: 0, yWiggle: 0, dir: 0, isItem: true };
const arrow = { x: 950, y: 950, dir: 0, active: true, scale: 10 };
__game.set({ me, players: [me, other], animals: [cow], objs: [mill], shots: [arrow], R });
const step = (fn) => { now += 16.667; fn(); __game.frame(); return gl.draws[gl.draws.length - 1]; };
step(() => {});
const still = gl.draws[gl.draws.length - 1];
ok(still.quads.every((q) => q.motion.every((v) => v === 0)), 'first frame: nothing moved, no motion values');
// everybody moves 6 world units right; the mill turns; the arrow flies
const d = step(() => { me.x += 6; other.x += 6; cow.x += 6; mill.dir += 0.1; arrow.x += 12; });
ok(d.taps === 5, 'Quality Balanced = 5 samples');
// order drawn: mill, cow, arrow, me, other
const [qMill, qCow, qArrow, qMe, qOther] = d.quads;
const us = (0.3 - 0.1) / 40;   // texture units per world unit of the sprite
const expect = 6 * 1.75;       // MoomooVisuals: 6 units in one 60 FPS frame at strength 10 -> 10.5
ok(near(qOther.motion[0], expect * us) && near(qOther.motion[1], 0), 'another player moving 6 units -> a 10.5 unit smear along x (' + (qOther.motion[0] / us).toFixed(2) + ')');
ok(near(qOther.pos[0], other.x - (me.x - 400) - 20 - expect / 2, 1e-3), 'its rectangle grows by half the smear on each side');
ok(near(qOther.bounds[0], 0.1) && near(qOther.bounds[2], 0.3), 'the sprite bounds stay the original sprite');
// the camera follows me: my own world speed is still 6, the smear is in world terms
ok(near(qMe.motion[0], expect * us), 'your own player is smeared by its own movement');
ok(near(qCow.motion[0] !== 0 ? 1 : 0, 1), 'animals are smeared');
ok(qMill.angular && qMill.angular[2] !== 0, 'a turning structure gets an arc blur');
ok(qArrow.motion[0] !== 0, 'a projectile is smeared');
// settings are live
const cfg = (key, value) => { for (const fn of global.__msg || []) fn({ source: window, data: { __mmc: 'cfg', key, value } }); };
cfg('motionBlurSelf', false); cfg('motionBlurShots', false); cfg('motionBlurObjects', false);
const e = step(() => { me.x += 6; other.x += 6; cow.x += 6; mill.dir += 0.1; arrow.x += 12; });
ok(e.quads[3].motion.every((v) => v === 0), 'You off -> your player is sharp');
ok(e.quads[4].motion[0] !== 0, '... other players still smear');
ok(e.quads[2].motion.every((v) => v === 0) && e.quads[0].angular.every((v, i) => i === 3 || v === 0), 'Projectiles / Structures off -> sharp');
cfg('motionBlurMax', 10);
const f = step(() => { other.x += 30; });
ok(near(f.quads[4].motion[0] / us, 10, 1e-3), 'Longest Trail caps the smear (30 units/frame -> 10)');
cfg('motionBlur', false);
const g = step(() => { other.x += 6; });
ok(g.quads.every((q) => q.motion.every((v) => v === 0)), 'switched off -> no motion at once');
cfg('motionBlur', true);
window[Symbol.for('mmc.visualsShown')] = false;
step(() => {});
const h = step(() => { other.x += 6; });
ok(h.quads.every((q) => q.motion.every((v) => v === 0)), 'F1 (visuals hidden) -> no motion');
window[Symbol.for('mmc.visualsShown')] = true;

// ---- the real game script, if it is here ----
const research = path.join(__dirname, '..', 'research');
const real = fs.existsSync(research) ? fs.readdirSync(research).filter((n) => /^index-.*\.js$/.test(n)) : [];
for (const n of real) {
  const t = fs.readFileSync(path.join(research, n), 'utf8');
  const x = patchBundle(t, { ...opts, hp: true, fx: true, names: true, shots: true, world: true, spin: true });
  const p = x.applied.motionParts || {};
  ok(x.applied.motion, n + ': motion patch applies (' + Object.keys(p).join(', ') + ')');
}
if (!real.length) console.log('skip the real game script (no research/index-*.js here)');

console.log(fails ? fails + ' FAILED' : 'motion blur: all passed');
process.exit(fails ? 1 : 0);
