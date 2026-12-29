'use strict';
// A stand-in for the game to test Lighting in: a WebGL renderer that batches
// sprites the way the game's does (one program, one vertex buffer, pictures on
// texture unit 0, premultiplied blending, endFrame() draws the batch), a map
// with grass / snow / desert / river, trees, buildings and players, and the
// code around the night tint written like the game's own, so the client's real
// patch (bundle-patch.js) is what puts the lighting hooks in.
//   require('./game').html(opts) -> the page
const { patchBundle } = require('../../src/bundle-patch');

// (kept in the game's minified shape: the tint, the boss loop and the floating text are what the patch looks for)
const DRAW = 'var healthBarWidth=50;function drawGame(){const l=cam.x-W/2,t=cam.y-H/2;R.clear();ground(l,t);world(l,t);' +
  'A.globalAlpha=1,A.fillStyle="rgba(0, 0, 70, 0.35)",A.fillRect(0,0,W,H);let r=null,m=null;' +
  'for(var i=0;i<P.length+B.length;++i)if(p=P[i]||B[i-P.length],p.visible&&p.isBoss)r=p;' +
  'names(l,t);Fl.update(dt,A,l,t);for(var i=0;i<P.length;++i)if(p=P[i],p.visible&&p.chatCountdown>0){}R.endFrame()}';

function page() {
  /* global gameCanvas, R, A, W, H, P, B, Fl, cam, dt, drawGame */
  const cv = document.getElementById('gameCanvas');
  window.glErrors = [];
  const gl = window.GL = cv.getContext('webgl', { alpha: false, antialias: false, premultipliedAlpha: true });
  const VS = 'attribute vec2 aPos;attribute vec2 aUv;attribute vec4 aColor;uniform vec2 uResolution;varying vec2 vUv;varying vec4 vColor;void main(){vUv=aUv;vColor=aColor;vec2 q=aPos/uResolution*2.-1.;gl_Position=vec4(q.x,-q.y,0.,1.);}';
  const FS = 'precision mediump float;uniform sampler2D uPage0;varying vec2 vUv;varying vec4 vColor;void main(){gl_FragColor=texture2D(uPage0,vUv)*vColor;}';
  const MAX = 4096, buf = new Float32Array(MAX * 48); let n = 0, k = 1, prog, vb, tex, uRes;
  const setup = () => {
    const sh = (t, s) => { const x = gl.createShader(t); gl.shaderSource(x, s); gl.compileShader(x); return x; };
    prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog); gl.useProgram(prog);
    vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
    [['aPos', 2, 0], ['aUv', 2, 8], ['aColor', 4, 16]].forEach(([a, c, o]) => { const at = gl.getAttribLocation(prog, a); gl.enableVertexAttribArray(at); gl.vertexAttribPointer(at, c, gl.FLOAT, false, 32, o); });
    // the atlas: a disc on the left, plain white on the right
    const px = new Uint8Array(256 * 128 * 4);
    for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) { const a = x >= 128 ? 255 : Math.max(0, Math.min(255, (62 - Math.hypot(x - 64, y - 64)) * 200)); px.set([a, a, a, a], (y * 256 + x) * 4); }
    tex = gl.createTexture(); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 128, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, gl.LINEAR);
    uRes = gl.getUniformLocation(prog, 'uResolution');
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    fit();
  };
  const col = {}, parse = (s) => col[s] || (col[s] = (() => { if (s[0] === '#') { const v = parseInt(s.length === 4 ? s.replace(/[^#]/g, '$&$&').slice(1) : s.slice(1), 16); return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, 1]; } const m = s.match(/[\d.]+/g).map(Number); return [m[0] / 255, m[1] / 255, m[2] / 255, m[3]]; })());
  const flush = () => { if (!n) return; gl.bufferSubData(gl.ARRAY_BUFFER, 0, buf.subarray(0, n * 48)); gl.drawArrays(gl.TRIANGLES, 0, n * 6); n = 0; };
  const quad = (x, y, w, h, disc) => {
    if (n === MAX) flush();
    const c = parse(R.fillStyle), a = c[3] * R.globalAlpha, u0 = disc ? 0 : 0.7, u1 = disc ? 0.5 : 0.8, v0 = disc ? 0 : 0.2, v1 = disc ? 1 : 0.8;
    let o = n * 48; for (const [i, j] of [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]]) { buf[o++] = (x + w * i) * k; buf[o++] = (y + h * j) * k; buf[o++] = i ? u1 : u0; buf[o++] = j ? v1 : v0; buf[o++] = c[0] * a; buf[o++] = c[1] * a; buf[o++] = c[2] * a; buf[o++] = a; }
    n++;
  };
  window.R = window.A = { fillStyle: '#fff', globalAlpha: 1, clear() { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); }, endFrame: flush,
    fillRect: (x, y, w, h) => quad(x, y, w, h), disc: (x, y, r) => quad(x - r, y - r, r * 2, r * 2, true) };
  window.fit = () => {
    const w = innerWidth, h = innerHeight; cv.width = w * devicePixelRatio; cv.height = h * devicePixelRatio;
    const s = Math.max(w / 1920, h / (1080 * 1.15), Math.sqrt(w * h / (1920 * 1080)));
    window.W = w / s; window.H = h / s; k = s * devicePixelRatio; gl.viewport(0, 0, cv.width, cv.height); gl.uniform2f(uRes, cv.width, cv.height);
  };
  setup(); addEventListener('resize', window.fit);
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); window.gone = true; }); cv.addEventListener('webglcontextrestored', () => { setup(); window.gone = false; });

  let s = 5; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const trees = Array.from({ length: 1500 }, () => ({ x: rnd() * 14400, y: rnd() * 14400, r: 55 + rnd() * 45, k: rnd() })).filter((o) => Math.abs(o.y - 7200) > 480);
  window.cam = { x: 7000, y: 6300 }; window.dt = 0; window.B = []; window.p = null;
  const mk = (sid, dx, dy, more) => Object.assign({ sid, isPlayer: true, visible: true, alive: true, dx, dy, x: 0, y: 0, scale: 35, health: 100, maxHealth: 100, team: null }, more);
  window.P = [mk(5, 0, 0, { team: 'MOO' }), mk(7, 330, -120, { health: 60 }), mk(9, -380, 170, { team: 'MOO' }), mk(11, 620, 260), mk(13, -650, -260, { invisible: true })];
  window.Fl = { update() {} };
  const at = (l, t, x, y) => [x - l, y - t], see = (x, y, r) => x > -r && y > -r && x < W + r && y < H + r;
  window.ground = (l, t) => {
    const band = (c, a, b) => { a = Math.max(0, a - t); b = Math.min(H, b - t); if (b > a) { R.fillStyle = c; R.fillRect(0, a, W, b - a); } };
    R.globalAlpha = 1;
    band('#fff', -5000, 2400); band('#b6db66', 2400, 12000); band('#dbc666', 12000, 20000); band('#dbc666', 7200 - 476, 7200 + 476); band('#91b2db', 7200 - 362, 7200 + 362);
    R.fillStyle = '#000'; R.globalAlpha = 0.06;
    for (let x = 60 - (l % 60 + 60) % 60; x < W; x += 60) R.fillRect(x, 0, 4, H);
    for (let y = 60 - (t % 60 + 60) % 60; y < H; y += 60) R.fillRect(0, y, W, 4);
    R.globalAlpha = 1;
  };
  window.world = (l, t) => {
    const d = (x, y, r, c) => { R.fillStyle = '#525252'; R.disc(x, y, r + 5.5); R.fillStyle = c; R.disc(x, y, r); };
    for (let i = 0; i < 10; i++) { const a = i / 10 * 6.283, [x, y] = at(l, t, 7000 + Math.cos(a) * 210, 6300 + Math.sin(a) * 210); if (see(x, y, 60)) d(x, y, 40, i % 2 ? '#a5974c' : '#939393'); }
    for (const p of P) { p.x = window.me.x + p.dx; p.y = window.me.y + p.dy; if (!p.visible) continue; const [x, y] = at(l, t, p.x, p.y); R.globalAlpha = p.invisible ? 0.6 : 1; d(x + 24, y + 20, 12, '#bf8f54'); d(x - 24, y + 20, 12, '#bf8f54'); d(x, y, 35, '#bf8f54'); R.globalAlpha = 1; }
    for (const o of trees) { const [x, y] = at(l, t, o.x, o.y); if (!see(x, y, 120)) continue; const snow = o.y < 2400, sand = o.y > 12000; if (o.k < 0.7) { d(x, y, o.r, snow ? '#e3f1f4' : sand ? '#89a54c' : '#9ebf57'); R.fillStyle = snow ? '#fff' : sand ? '#a6c95f' : '#b4db62'; R.disc(x, y, o.r * 0.55); } else d(x, y, o.r * 0.8, '#939393'); }
  };
  window.names = (l, t) => { for (const p of P) { if (!p.visible) continue; const [x, y] = at(l, t, p.x, p.y); R.fillStyle = '#3d3f42'; R.fillRect(x - 54, y + 69, 109, 17); R.fillStyle = p.team ? '#8ecc51' : '#cc5151'; R.fillRect(x - 50, y + 73, p.health, 9); R.fillStyle = '#fff'; R.fillRect(x - 40, y - 78, 80, 14); } };
  window.me = { x: 7000, y: 6300 }; window.frames = 0; window.walk = 0;
  // what the renderer relies on, before and after the lighting
  const state = () => JSON.stringify([gl.CURRENT_PROGRAM, gl.ARRAY_BUFFER_BINDING, gl.TEXTURE_BINDING_2D, gl.FRAMEBUFFER_BINDING].map((x) => gl.getParameter(x) === (x === gl.CURRENT_PROGRAM ? prog : x === gl.ARRAY_BUFFER_BINDING ? vb : x === gl.TEXTURE_BINDING_2D ? tex : null))) +
    [gl.ACTIVE_TEXTURE, gl.BLEND, gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA, gl.SCISSOR_TEST, gl.DEPTH_TEST].map((x) => gl.getParameter(x)) + '|' + [...gl.getParameter(gl.VIEWPORT)] + '|' + [0, 1, 2].map((i) => gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_STRIDE) + '/' + gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_ENABLED) + '/' + (gl.getVertexAttrib(i, gl.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING) === vb));
  window.glState = state;
  let last = performance.now(), wait = [];
  // the picture right after a frame: [r, g, b] at spots given in shares of the canvas
  window.pick = (spots) => new Promise((r) => wait.push(() => r(spots.map(([x, y]) => { const d = new Uint8Array(4); gl.readPixels(Math.floor(x * cv.width), Math.floor((1 - y) * cv.height), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); return [d[0], d[1], d[2]]; }))));
  window.avg = (x, y, w, h) => new Promise((r) => wait.push(() => { const a = Math.floor(w * cv.width), b = Math.floor(h * cv.height), d = new Uint8Array(a * b * 4); gl.readPixels(Math.floor(x * cv.width), Math.floor((1 - y - h) * cv.height), a, b, gl.RGBA, gl.UNSIGNED_BYTE, d); const s = [0, 0, 0]; for (let i = 0; i < d.length; i += 4) for (let c = 0; c < 3; c++) s[c] += d[i + c]; r(s.map((v) => v / (a * b))); }));
  window.play = () => {
    const now = performance.now(); window.dt = now - last; last = now;
    if (window.gone) return;
    if (window.walk) { me.x += window.walk * dt / 1000; if (me.x > 12500 || me.x < 1500) window.walk *= -1; }
    cam.x = me.x; cam.y = me.y;
    const before = window.checkGl && state();
    drawGame();
    window.frames++;
    if (window.checkGl) { const e = gl.getError(), after = state(); if (e) glErrors.push('error ' + e); if (before !== after && glErrors.length < 5) glErrors.push('state ' + before + ' -> ' + after); }
    const w = wait; wait = []; for (const f of w) f();
  };
  (window.loop = () => { window.play(); requestAnimFrame(window.loop); })();
}

function html(o = {}) {
  const r = patchBundle(DRAW, { light: true, clean: true, effects: !!o.effects });
  if (!r.applied.light && !o.plain) throw new Error('the lighting hooks were not found');
  return '<!doctype html><meta charset="utf-8"><body class="' + (o.menu ? '' : 'hud') + '" style="margin:0;overflow:hidden;background:#000"><div id="mainMenu" style="position:fixed;left:0;top:0;display:none">menu</div>' +
    '<canvas id="gameCanvas" style="width:100vw;height:100vh;display:block"></canvas><script>window.requestAnimFrame=window.requestAnimFrame||requestAnimationFrame;' + (o.plain ? DRAW : r.text) + '\n' + (o.extra || '') + '\n(' + page.toString() + ')();</script></body>';
}
module.exports = { html, DRAW };
