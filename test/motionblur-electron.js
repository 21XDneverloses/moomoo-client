// Real-WebGL check of the Motion Blur shaders (Chromium, no game):
//   npx electron test/motionblur-electron.js
// Builds the motion shaders from a game-shaped vertex / fragment shader with
// motionblur.js's own code, checks they compile and link here, then draws a
// 16 px white square into a transparent 128 px canvas twice (still, and with
// a 24 px horizontal smear) and reads the pixels back: the still square must
// be sharp, the moving one wider, fading at its ends, and no taller.
'use strict';
const { app, BrowserWindow } = require('electron');
const { motionRuntime } = require('../src/motionblur');
// WebGL on SwiftShader (software), so it runs without a GPU too
app.commandLine.appendSwitch('use-angle', 'swiftshader');
app.commandLine.appendSwitch('enable-unsafe-swiftshader');
app.commandLine.appendSwitch('ignore-gpu-blocklist');

const VS = 'attribute vec2 aPos;\nattribute vec2 aUv;\nattribute vec4 aColor;\nattribute float aPage;\nuniform vec2 uResolution;\nvarying vec2 vUv;\nvarying vec4 vColor;\nvarying float vPage;\nvoid main() {\n  vUv = aUv;\n  vColor = aColor;\n  vPage = aPage;\n  vec2 clip = (aPos / uResolution) * 2.0 - 1.0;\n  gl_Position = vec4(clip.x, -clip.y, 0.0, 1.0);\n}';
const FS = 'precision mediump float;\nuniform sampler2D uPage0;\nuniform sampler2D uPage1;\nuniform sampler2D uPage2;\nuniform sampler2D uPage3;\nvarying vec2 vUv;\nvarying vec4 vColor;\nvarying float vPage;\nvoid main() {\n  vec4 texel;\n  if (vPage < 0.5) texel = texture2D(uPage0, vUv);\n  else if (vPage < 1.5) texel = texture2D(uPage1, vUv);\n  else if (vPage < 2.5) texel = texture2D(uPage2, vUv);\n  else texel = texture2D(uPage3, vUv);\n  gl_FragColor = texel * vColor;\n}';

function page(VS, FS) {
  /* global __mmcMB */
  const cv = document.createElement('canvas'); cv.width = cv.height = 128; document.body.append(cv);
  const gl = cv.getContext('webgl', { premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  const S = __mmcMB.state({});
  const vs = __mmcMB.vs(S, gl, VS, FS), fs = __mmcMB.fs(S, FS);
  const res = { on: S.on, motionShader: vs !== VS };
  const sh = (t, src) => { const s = gl.createShader(t); gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) res.log = gl.getShaderInfoLog(s); return s; };
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p);
  res.linked = !!gl.getProgramParameter(p, gl.LINK_STATUS);
  gl.useProgram(p);
  // the game's vertex layout: pos 2f, uv 2f, colour 4ub, page 1f = 24 bytes
  const quads = 4, buf = new ArrayBuffer(quads * 4 * 24), f32 = new Float32Array(buf), u32 = new Uint32Array(buf);
  const vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, buf.byteLength, gl.DYNAMIC_DRAW);
  const at = (n) => gl.getAttribLocation(p, n);
  [['aPos', 2, gl.FLOAT, false, 0], ['aUv', 2, gl.FLOAT, false, 8], ['aColor', 4, gl.UNSIGNED_BYTE, true, 16], ['aPage', 1, gl.FLOAT, false, 20]]
    .forEach(([n, sz, ty, nm, off]) => { gl.enableVertexAttribArray(at(n)); gl.vertexAttribPointer(at(n), sz, ty, nm, 24, off); });
  __mmcMB.attribs(S, gl, 24);
  res.buffer = !!S.buf;
  gl.uniform2f(gl.getUniformLocation(p, 'uResolution'), 128, 128);
  for (let i = 0; i < 4; i++) gl.uniform1i(gl.getUniformLocation(p, 'uPage' + i), 0);
  // texture: a 64 px atlas page, white 16 px square in the middle, transparent around it
  const tex = gl.createTexture(), px = new Uint8Array(64 * 64 * 4);
  for (let y = 24; y < 40; y++) for (let x = 24; x < 40; x++) px.set([255, 255, 255, 255], (y * 64 + x) * 4);
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 64, 64, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const idx = new Uint16Array(quads * 6); for (let i = 0, q = 0; i < idx.length; i += 6, q += 4) idx.set([q, q + 1, q + 2, q, q + 2, q + 3], i);
  const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
  const sprite = { u0: 24 / 64, v0: 24 / 64, u1: 40 / 64, v1: 40 / 64, page: 0 };
  // the game's sprite writer, with the patch's prologue in front of it
  let n = 0;
  const M = [1, 0, 0, 1, 0, 0];
  __mmcMB.api({ save() {}, restore() {} }, S, (m) => { for (let i = 0; i < 6; i++) m[i] = M[i]; });
  const quad = (W, P, E, A, I) => {
    if ((S.mx || S.my || S.ang) && __mmcMB.quad(S, W, P, E, A, I, 1, 0, 0, 1, 0, 0, n)) { W = S.q.s; P = S.q.x; E = S.q.y; A = S.q.w; I = S.q.h; }
    let o = n * 24;
    for (const [x, y, u, v] of [[P, E, W.u0, W.v0], [P + A, E, W.u1, W.v0], [P + A, E + I, W.u1, W.v1], [P, E + I, W.u0, W.v1]]) {
      f32[o / 4] = x; f32[o / 4 + 1] = y; f32[o / 4 + 2] = u; f32[o / 4 + 3] = v; u32[o / 4 + 4] = 0xffffffff; f32[o / 4 + 5] = W.page; o += 24;
    }
    n++;
  };
  const flush = () => { gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Uint8Array(buf, 0, n * 96)); __mmcMB.flush(S, gl, n); gl.drawElements(gl.TRIANGLES, n * 6, gl.UNSIGNED_SHORT, 0); n = 0; };
  const shot = () => { const out = new Uint8Array(128 * 128 * 4); gl.readPixels(0, 0, 128, 128, gl.RGBA, gl.UNSIGNED_BYTE, out); return out; };
  const measure = (d) => {   // alpha along the middle row, and how many rows have anything
    const row = []; for (let x = 0; x < 128; x++) row.push(d[(64 * 128 + x) * 4 + 3]);
    let rows = 0; for (let y = 0; y < 128; y++) { let any = false; for (let x = 0; x < 128; x++) if (d[(y * 128 + x) * 4 + 3] > 8) any = true; if (any) rows++; }
    return { cover: row.filter((a) => a > 8).length, full: row.filter((a) => a > 245).length, rows };
  };
  gl.viewport(0, 0, 128, 128);
  gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
  quad(sprite, 56, 56, 16, 16); flush();
  res.still = measure(shot());
  gl.clear(gl.COLOR_BUFFER_BIT);
  S.taps = 9;
  __mmcMB.setMotion({ __mmcMB: S }, 24, 0);
  quad(sprite, 56, 56, 16, 16); flush();
  res.moving = measure(shot());
  res.err = gl.getError();
  return res;
}

app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, width: 300, height: 300, webPreferences: { contextIsolation: false } });
  w.webContents.on('console-message', (e) => { if (e.level === 'warning' || e.level === 'error') console.log('page: ' + e.message); });
  await w.loadURL('data:text/html,<body style="margin:0"></body>');
  let fails = 0;
  const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
  try {
    await w.webContents.executeJavaScript('(' + motionRuntime.toString() + ')({motionBlur:true,motionBlurAmount:10})');
    const r = await w.webContents.executeJavaScript('(' + page.toString() + ')(' + JSON.stringify(VS) + ',' + JSON.stringify(FS) + ')');
    console.log(JSON.stringify(r));
    ok(r.on && r.motionShader && r.linked && !r.log, 'motion shaders compile and link in Chromium WebGL');
    ok(r.buffer, 'second vertex buffer set up');
    ok(r.err === 0, 'no WebGL errors');
    ok(r.still.cover === 16 && r.still.full === 16 && r.still.rows === 16, 'still sprite: sharp 16 px square');
    ok(r.moving.cover > 16 + 12 && r.moving.full < 16 && r.moving.rows === 16, 'moving sprite: smeared sideways (' + r.moving.cover + ' px wide, ' + r.moving.full + ' px solid), same height');
  } catch (e) { ok(false, 'page error: ' + e.message); }
  console.log(fails ? fails + ' FAILED' : 'motion blur (WebGL): all passed');
  app.exit(fails ? 1 : 0);
});
