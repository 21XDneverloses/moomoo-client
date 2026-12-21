'use strict';

// Motion Blur (1.0.31), ported from the MoomooVisuals userscript (v3.9.8).
//
// How it works (the same approach as MoomooVisuals): the game draws every
// sprite with its own WebGL renderer, one textured rectangle at a time. When a
// sprite is moving, its rectangle is stretched along the movement and the
// game's fragment shader is swapped for one that reads the sprite's texture
// several times along that movement (3, 5 or 9 samples, weighted towards the
// middle) and averages them. Spinning things (weapon swings, windmills,
// spinning spikes, turning arrows) are sampled along an arc around their
// centre instead. So only the moving sprites are smeared, by how far they
// moved since the last frame (scaled to a 60 FPS frame, so the trail is the
// same length at any frame rate), and nothing is copied between frames: no
// added delay, unlike the old frame-trail blur.
//
// What differs from MoomooVisuals: it is off by default and is a patch of the
// game's script as it loads (bundle-patch.js), like the client's other
// in-canvas patches. The extra per-sprite values go in a second vertex buffer,
// so the game's own vertex layout and its other draw paths are left alone.
// Every part has its own setting, all live (since 1.0.56 the switch too: the
// renderer changes are always in, and draw as the game does while it is off).
//
// It only changes how sprites are drawn: nothing is sent to the server and the
// game's positions, timers and hit tests are untouched.

// ---------------------------------------------------------------------------
// Page side. Serialized into the game script's preamble, so it must not use
// anything from outside its own body. `initial` = the motion blur settings.
function motionRuntime(initial) {
  var cfg = {};
  for (var k in initial) cfg[k] = initial[k];
  addEventListener('message', function (e) {
    var d = e.data;
    if (e.source === window && d && d.__mmc === 'cfg' && typeof d.key === 'string' && d.key.indexOf('motionBlur') === 0) cfg[d.key] = d.value;
  });
  var num = function (v, lo, hi, def) { v = +v; return v >= lo && v <= hi ? v : def; };
  var strength = function () { return num(cfg.motionBlurAmount, 0, 30, 10); };
  var maxLen = function () { return num(cfg.motionBlurMax, 5, 120, 40); };
  var taps = function () { return cfg.motionBlurQuality === 'high' ? 9 : cfg.motionBlurQuality === 'balanced' ? 5 : 3; };

  // ---- shaders: the game's own, with the motion sampling added ----
  var VS_FROM = 'uniform vec2 uResolution;', VS_UV = 'vUv = aUv;';
  var FS_PREC = 'precision mediump float;', FS_MAIN = 'void main() {';
  var motionVS = function (src) {
    if (typeof src !== 'string' || src.split(VS_FROM).length !== 2 || src.split(VS_UV).length !== 2) return null;
    return src.replace(VS_FROM, VS_FROM + '\nattribute vec2 aMotion;\nattribute vec4 aBounds;\nattribute vec4 aAngular;\nvarying vec2 vMotion;\nvarying vec4 vBounds;\nvarying vec4 vAngular;')
      .replace(VS_UV, VS_UV + ' vMotion = aMotion; vBounds = aBounds; vAngular = aAngular;');
  };
  var motionFS = function (src) {
    if (typeof src !== 'string' || src.split(FS_PREC).length !== 2 || src.split(FS_MAIN).length !== 2 || src.indexOf('vPage') < 0 || src.indexOf('uPage3') < 0) return null;
    return src.replace(FS_PREC, '#ifdef GL_FRAGMENT_PRECISION_HIGH\nprecision highp float;\n#else\nprecision mediump float;\n#endif').replace(FS_MAIN,
      'varying vec2 vMotion;\nvarying vec4 vBounds;\nvarying vec4 vAngular;\nuniform int uTaps;\n' +
      'vec4 mmcSample(vec2 uv) {\n  if (vPage < 0.5) return texture2D(uPage0, uv);\n  if (vPage < 1.5) return texture2D(uPage1, uv);\n  if (vPage < 2.5) return texture2D(uPage2, uv);\n  return texture2D(uPage3, uv);\n}\n' +
      'void main() {\n' +
      '  if (abs(vMotion.x) + abs(vMotion.y) > 0.0000001 || abs(vAngular.z) > 0.00001) {\n' +
      '    vec4 total = vec4(0.0);\n    float weights = 0.0;\n' +
      '    for (int j = 0; j < 9; j++) {\n      if (j >= uTaps) break;\n' +
      '      float f = float(j) / float(uTaps - 1) - 0.5;\n      float weight = 1.0 - 0.65 * abs(f) * 2.0;\n      vec2 uv = vUv + vMotion * f;\n' +
      '      if (abs(vAngular.z) > 0.00001) {\n        vec2 q = uv - vAngular.xy;\n        q.y *= vAngular.w;\n        float angle = vAngular.z * f;\n' +
      '        float a2 = angle * angle;\n        float ca = 1.0 - a2 * (0.5 - a2 / 24.0), sa = angle * (1.0 - a2 / 6.0);\n' +
      '        q = vec2(ca * q.x - sa * q.y, sa * q.x + ca * q.y);\n        q.y /= vAngular.w;\n        uv = vAngular.xy + q;\n      }\n' +
      '      if (uv.x >= vBounds.x && uv.y >= vBounds.y && uv.x <= vBounds.z && uv.y <= vBounds.w) total += mmcSample(uv) * weight;\n' +
      '      weights += weight;\n    }\n    gl_FragColor = total * vColor / weights;\n    return;\n  }');
  };
  var compiles = function (gl, vs, fs) {
    var v = null, f = null, p = null, good = false;
    try {
      v = gl.createShader(gl.VERTEX_SHADER); gl.shaderSource(v, vs); gl.compileShader(v);
      f = gl.createShader(gl.FRAGMENT_SHADER); gl.shaderSource(f, fs); gl.compileShader(f);
      if (gl.getShaderParameter(v, gl.COMPILE_STATUS) && gl.getShaderParameter(f, gl.COMPILE_STATUS)) {
        p = gl.createProgram(); gl.attachShader(p, v); gl.attachShader(p, f); gl.linkProgram(p);
        good = !!gl.getProgramParameter(p, gl.LINK_STATUS);
      }
    } catch (e) { good = false; }
    try { if (p) gl.deleteProgram(p); if (v) gl.deleteShader(v); if (f) gl.deleteShader(f); } catch (e) { /* ignore */ }
    return good;
  };

  var STRIDE = 10;   // floats per vertex in the motion buffer: motion(2) bounds(4) angular(4)
  var api = window.__mmcMB = {
    stats: { renderers: 0, motionOn: 0, moving: 0 },
    // one per game renderer (the world's; an overlay renderer gets none)
    state: function (opts) {
      api.stats.renderers++;
      return { allowed: !(opts && opts.overlay), on: false, mx: 0, my: 0, ang: 0, px: 0, py: 0, own: 0, depth: 0,
        taps: 3, curTaps: -1, tapLoc: null, buf: null, main: null, arr: null, any: false, maxIdx: -1, gpuHi: 0,
        m: [1, 0, 0, 1, 0, 0], getM: null, q: { s: null, x: 0, y: 0, w: 0, h: 0 } };
    },
    // the vertex shader the game compiles: the motion one if this GPU takes it
    vs: function (s, gl, VS, FS) {
      s.on = false;
      if (!s.allowed) return VS;
      var mv = motionVS(VS), mf = motionFS(FS);
      if (!mv || !mf || !compiles(gl, mv, mf)) {
        if (window.console) console.warn('[MooMoo Client] Motion Blur: the shader did not compile here, the game draws as usual.');
        return VS;
      }
      s.on = true;
      api.stats.motionOn++;
      return mv;
    },
    fs: function (s, FS) { return s.on ? motionFS(FS) : FS; },
    // after the game has set up its own vertex layout: a second buffer for
    // the motion values (stays zero = no blur for anything not moving)
    attribs: function (s, gl, stride) {
      if (!s.on) return;
      try {
        s.main = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
        var prog = gl.getParameter(gl.CURRENT_PROGRAM);
        var quads = Math.floor(gl.getBufferParameter(gl.ARRAY_BUFFER, gl.BUFFER_SIZE) / (4 * stride)) || 8192;
        s.arr = new Float32Array(quads * 4 * STRIDE);
        s.buf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
        gl.bufferData(gl.ARRAY_BUFFER, s.arr.byteLength, gl.DYNAMIC_DRAW);
        var at = [['aMotion', 2, 0], ['aBounds', 4, 8], ['aAngular', 4, 24]];
        for (var i = 0; i < at.length; i++) {
          var loc = gl.getAttribLocation(prog, at[i][0]);
          if (loc < 0) continue;
          gl.enableVertexAttribArray(loc);
          gl.vertexAttribPointer(loc, at[i][1], gl.FLOAT, false, STRIDE * 4, at[i][2]);
        }
        gl.bindBuffer(gl.ARRAY_BUFFER, s.main);
        s.tapLoc = gl.getUniformLocation(prog, 'uTaps');
        s.curTaps = -1; s.any = false; s.maxIdx = -1; s.gpuHi = 0;
      } catch (e) {
        s.on = false;
        s.buf = null;
      }
    },
    // the game is about to draw `n` sprites: hand over their motion values
    flush: function (s, gl, n) {
      if (!s.on || !s.buf) return;
      if (s.curTaps !== s.taps && s.tapLoc) { gl.uniform1i(s.tapLoc, s.taps); s.curTaps = s.taps; }
      if (!s.any && !s.gpuHi) return;
      gl.bindBuffer(gl.ARRAY_BUFFER, s.buf);
      gl.bufferSubData(gl.ARRAY_BUFFER, 0, s.arr.subarray(0, n * 4 * STRIDE));
      gl.bindBuffer(gl.ARRAY_BUFFER, s.main);
      s.gpuHi = s.any ? Math.max(s.gpuHi, n) : (s.gpuHi > n ? s.gpuHi : 0);
      if (s.any) { s.arr.fill(0, 0, (s.maxIdx + 1) * 4 * STRIDE); s.any = false; s.maxIdx = -1; }
    },
    // a sprite is drawn while motion is set: stretch its rectangle along the
    // motion and record the motion for the shader (the MoomooVisuals maths).
    // Returns true when the game should draw the changed rectangle (s.q).
    quad: function (s, W, P, E, A, I, w, b, g, k, C, _, idx) {
      if (!s.on || !s.arr || !W || !(A > 0) || !(I > 0)) return false;
      var u0 = W.u0, v0 = W.v0, u1 = W.u1, v1 = W.v1;
      if (!(u1 > u0) || !(v1 > v0)) return false;
      var det = w * k - b * g;
      if (Math.abs(det) <= 1e-8) return false;
      var dx = (k * s.mx - g * s.my) / det, dy = (w * s.my - b * s.mx) / det;
      var px = Math.abs(dx) * 0.5, py = Math.abs(dy) * 0.5;
      var us = (u1 - u0) / A, vs = (v1 - v0) / I;
      var mu = dx * us, mv = dy * vs, au = 0, av = 0, aa = 0, ar = 1;
      if (s.ang) {
        var cx = (k * (s.px - C) - g * (s.py - _)) / det, cy = (w * (s.py - _) - b * (s.px - C)) / det;
        var radius = Math.hypot(Math.max(Math.abs(P - cx), Math.abs(P + A - cx)), Math.max(Math.abs(E - cy), Math.abs(E + I - cy)));
        aa = s.ang;
        au = u0 + (cx - P) * us; av = v0 + (cy - E) * vs; ar = us / vs;
        var pad = 2 * radius * Math.sin(Math.abs(aa) / 4) + 1;
        px += pad; py += pad;
      }
      var a = s.arr, o = idx * 4 * STRIDE;
      if (o + 4 * STRIDE > a.length) return false;
      for (var vtx = 0; vtx < 4; vtx++, o += STRIDE) {
        a[o] = mu; a[o + 1] = mv;
        a[o + 2] = u0; a[o + 3] = v0; a[o + 4] = u1; a[o + 5] = v1;
        a[o + 6] = au; a[o + 7] = av; a[o + 8] = aa; a[o + 9] = ar;
      }
      s.any = true;
      if (idx > s.maxIdx) s.maxIdx = idx;
      var q = s.q, sp = Object.create(W);
      sp.u0 = u0 - px * us; sp.u1 = u1 + px * us; sp.v0 = v0 - py * vs; sp.v1 = v1 + py * vs;
      q.s = sp; q.x = P - px; q.y = E - py; q.w = A + 2 * px; q.h = I + 2 * py;
      api.stats.moving++;
      return true;
    },
    // renderer methods (motion is in screen space, from a world-space delta)
    api: function (v, s, getM) {
      v.__mmcMB = s;
      s.getM = getM;
      var save = v.save, restore = v.restore;
      if (typeof save === 'function' && typeof restore === 'function') {
        v.save = function () { s.depth++; return save.apply(this, arguments); };
        v.restore = function () {
          var r = restore.apply(this, arguments);
          if (s.depth > 0) s.depth--;
          // motion set for one sprite ends with that sprite's save / restore
          if ((s.mx || s.my || s.ang) && s.depth <= s.own) s.mx = s.my = s.ang = 0;
          return r;
        };
      }
    },
    reset: function (s) { if (s) { s.mx = s.my = s.ang = 0; s.depth = 0; } },
  };
  var own = function (s) { if (!s.mx && !s.my && !s.ang) s.own = s.depth; };
  var setMotion = function (R, dx, dy) {
    var s = R && R.__mmcMB;
    if (!s || !s.on || !isFinite(dx) || !isFinite(dy)) return;
    s.getM(s.m);
    own(s);
    s.mx = s.m[0] * dx + s.m[2] * dy;
    s.my = s.m[1] * dx + s.m[3] * dy;
  };
  var setAngular = function (R, angle, x, y) {
    var s = R && R.__mmcMB;
    if (!s || !s.on || !angle || !isFinite(angle)) return;
    x = x || 0; y = y || 0;
    s.getM(s.m);
    own(s);
    s.ang = angle;
    s.px = s.m[0] * x + s.m[2] * y + s.m[4];
    s.py = s.m[1] * x + s.m[3] * y + s.m[5];
  };
  var clear = function (R) { var s = R && R.__mmcMB; if (s) s.mx = s.my = s.ang = 0; };

  // ---- what moved since the last frame (the MoomooVisuals rules) ----
  var last = null, frame = 0, me = null, scenery = null;
  var hist = new WeakMap(), anim = new WeakMap(), shots = new WeakMap();
  var forget = function () { last = null; scenery = null; hist = new WeakMap(); anim = new WeakMap(); shots = new WeakMap(); };
  document.addEventListener('visibilitychange', function () { if (document.hidden) forget(); });
  // world delta over `elapsed` ms -> the trail for one 60 FPS frame
  var vector = function (dx, dy, elapsed) {
    if ((!dx && !dy) || !isFinite(dx) || !isFinite(dy) || elapsed <= 0 || elapsed > 100 || dx * dx + dy * dy > 22500) return null;
    var exposure = strength() / 10 * 1.75 * 16.667 / elapsed, x = dx * exposure, y = dy * exposure, len = Math.hypot(x, y), mx = maxLen();
    if (len < 0.65) return null;
    if (len > mx) { x *= mx / len; y *= mx / len; }
    return [x, y];
  };
  var angular = function (delta, elapsed) {
    if (!delta || !isFinite(delta) || elapsed <= 0 || elapsed > 100) return 0;
    delta = Math.atan2(Math.sin(delta), Math.cos(delta));
    if (Math.abs(delta) > 1.45) return 0;
    var a = delta * strength() / 10 * 2.1 * 16.667 / elapsed;
    return Math.abs(a) < 0.0025 ? 0 : Math.max(-1.05, Math.min(1.05, a));
  };
  var animState = function (e, angle, x, y) {
    var t = last.time, st = anim.get(e);
    var same = st && st.sid === e.sid && st.frame === frame - 1, el = same ? t - st.time : 0;
    var r = { rotation: same ? angular(angle - st.angle, el) : 0, vector: same ? vector(x - st.x, y - st.y, el) : null };
    if (!st) { st = {}; anim.set(e, st); }
    st.sid = e.sid; st.frame = frame; st.time = t; st.angle = angle; st.x = x; st.y = y;
    return r;
  };
  var capped = function (R, dx, dy) {
    var len = Math.hypot(dx, dy), mx = maxLen();
    if (len > mx) { dx *= mx / len; dy *= mx / len; len = mx; }
    if (len > 0.65) setMotion(R, dx, dy);
  };

  // called by the game once a frame, before it draws the world
  api.begin = function (players, animals, player, camX, camY, R, width, height) {
    var s = R && R.__mmcMB;
    if (s) { s.mx = s.my = s.ang = 0; s.depth = 0; }
    if (!s || !s.on || !cfg.motionBlur || !strength() || !player || !player.alive || document.hidden ||
        window[Symbol.for('mmc.visualsShown')] === false) { if (last) forget(); return; }
    s.taps = taps();
    var now = performance.now();
    frame++;
    var prev = last;
    me = player;
    last = { x: camX, y: camY, time: now, player: player, width: width, height: height };
    scenery = null;
    if (!prev || prev.player !== player || prev.width !== width || prev.height !== height || now - prev.time > 100) { hist = new WeakMap(); anim = new WeakMap(); }
    else if (cfg.motionBlurScenery) scenery = vector(prev.x - camX, prev.y - camY, now - prev.time);
    var track = function (list, isAnimal) {
      if (!list) return;
      for (var i = 0; i < list.length; i++) {
        var e = list[i];
        if (!e || !e.visible || (!isAnimal && e.alive === false) || (isAnimal && !e.active) || !isFinite(e.x) || !isFinite(e.y)) continue;
        var st = hist.get(e);
        if (!st) { st = {}; hist.set(e, st); }
        st.vector = st.frame === frame - 1 && !e.forcePos ? vector(e.x - st.x, e.y - st.y, now - st.time) : null;
        st.frame = frame; st.x = e.x; st.y = e.y; st.time = now;
      }
    };
    track(players, false);
    track(animals, true);
  };
  var allowed = function (e) { return e === me ? cfg.motionBlurSelf !== false : cfg.motionBlurOthers !== false; };
  // a player or animal is about to be drawn
  api.ent = function (e, R) {
    clear(R);
    if (!last || !e || !allowed(e)) return;
    var st = hist.get(e);
    if (st && st.frame === frame && st.vector) setMotion(R, st.vector[0], st.vector[1]);
  };
  // a player's body and weapon, after its turn to the facing angle is known
  api.swing = function (e, R, facing) {
    if (!last || !e || !cfg.motionBlurSwing || !allowed(e) || !isFinite(facing)) return;
    var r = animState(e, facing, 0, 0);
    if (r.rotation) setAngular(R, r.rotation, 0, 0);
  };
  // a structure / resource at screen position x, y
  api.obj = function (e, R, x, y) {
    clear(R);
    if (!last || !e) return;
    var dx = scenery ? scenery[0] : 0, dy = scenery ? scenery[1] : 0;
    if (cfg.motionBlurObjects) {
      var spin = isFinite(e.dir) ? e.dir : isFinite(e.turn) ? e.turn : 0;
      var r = animState(e, spin, e.xWiggle || 0, e.yWiggle || 0);
      if (r.vector) { dx += r.vector[0]; dy += r.vector[1]; }
      if (r.rotation) setAngular(R, r.rotation, x, y);
    }
    capped(R, dx, dy);
  };
  // a projectile (arrows, bullets, turret shots)
  api.shot = function (p, R) {
    clear(R);
    if (!last || !p || !p.active || !isFinite(p.x) || !isFinite(p.y)) return;
    var dx = scenery ? scenery[0] : 0, dy = scenery ? scenery[1] : 0;
    if (cfg.motionBlurShots) {
      var st = shots.get(p), now = last.time;
      if (!st) { st = {}; shots.set(p, st); }
      if (st.frame === frame - 1) {
        var v = vector(p.x - st.x, p.y - st.y, now - st.time);
        if (v) { dx += v[0]; dy += v[1]; }
        var spin = angular((p.dir || 0) - st.dir, now - st.time);
        if (spin) setAngular(R, spin, 0, 0);
      }
      st.frame = frame; st.time = now; st.x = p.x; st.y = p.y; st.dir = p.dir || 0;
    }
    capped(R, dx, dy);
  };
  api.clear = clear;
  api.setMotion = setMotion;
  api.setAngular = setAngular;
}

// ---------------------------------------------------------------------------
// Build side (main process): where to change the game's script.

const N = '[\\w$]+';
const FALSE = '(?:!1|false)';
const re = (s, f = 'g') => new RegExp(s, f);
const all = (r, text) => [...text.matchAll(r)];

// the renderer factory: function X(canvas,opts){opts=opts||{};const n=Math.max(1,Math.min(P,opts.maxPages||P)),gl=canvas.getContext("webgl",
const FACTORY = re(`function ${N}\\((${N}),(${N})\\)\\{(\\2=\\2\\|\\|\\{\\};)const ${N}=Math\\.max\\(1,Math\\.min\\((${N}),\\2\\.maxPages\\|\\|\\4\\)\\),(${N})=\\1\\.getContext\\("webgl",`);
const TRANSLATE = re(`(${N})\\.translate=function\\((${N}),(${N})\\)\\{(${N})\\+=(${N})\\*\\2\\+(${N})\\*\\3,(${N})\\+=(${N})\\*\\2\\+(${N})\\*\\3\\}`);
// Players: if(R.globalAlpha=p.invisible?.5:1,  ... F=(p==me?aim():p.dir)+p.dirPlus,R.save(),R.translate(p.x-x,p.y-y),
const PLAYER = re(`if\\((${N})\\.globalAlpha=(${N})\\.invisible\\?\\.5:1,`);
const SWING = re(`(${N})=\\((${N})==(${N})\\?${N}\\(\\):\\2\\.dir\\)\\+\\2\\.dirPlus,(${N})\\.save\\(\\),\\4\\.translate\\(\\2\\.x-${N},\\2\\.y-${N}\\),`);
// Animals: p.active&&p.visible&&(p.animate(dt),R.save(),R.translate(..),R.rotate(p.dir+p.dirPlus-Math.PI/2),draw(p,R),R.restore())
const ANIMAL = re(`(${N})\\.active&&\\1\\.visible&&\\(\\1\\.animate\\(${N}\\),((${N})\\.save\\(\\),\\3\\.translate\\(\\1\\.x-${N},\\1\\.y-${N}\\),\\3\\.rotate\\(\\1\\.dir\\+\\1\\.dirPlus-Math\\.PI\\/2\\),${N}\\(\\1,\\3\\),\\3\\.restore\\(\\))\\)`);
// Projectiles: p.active&&inView(p.x-x,p.y-y,p.scale)&&(R.save(),R.translate(p.x-x,p.y-y),R.rotate(p.dir),
const SHOT = re(`(${N})\\.active&&${N}\\(\\1\\.x-(${N}),\\1\\.y-(${N}),\\1\\.scale\\)&&\\(((${N})\\.save\\(\\),\\5\\.translate\\(\\1\\.x-\\2,\\1\\.y-\\3\\),\\5\\.rotate\\(\\1\\.dir\\),)`);
// Structures: a=p.x+p.xWiggle-x,s=p.y+p.yWiggle-y,R.globalAlpha=p.hideFromEnemy?.6:1,
const OBJECT = re(`(${N})=(${N})\\.x\\+\\2\\.xWiggle-${N},(${N})=\\2\\.y\\+\\2\\.yWiggle-${N},((${N})\\.globalAlpha=\\2\\.hideFromEnemy)`);
// Camera: [follow&&]me&&me.alive&&(cx=me.x,cy=me.y);const l=cx-W/2,t=cy-H/2;
const CAMERA = re(`(?:${N}&&)?(${N})&&\\1\\.alive&&\\((${N})=\\1\\.x,(${N})=\\1\\.y\\);const ${N}=\\2-(${N})\\/2,${N}=\\3-(${N})\\/2;`);

// text: the game's script; units: [players, animals] names (bundle-patch UNITS).
// Returns { edits, applied } - applied is false (and edits empty) unless the
// renderer could be changed completely and at least the camera hook was found.
function motionEdits(text, units) {
  const none = { edits: [], applied: false, parts: {} };
  if (typeof text !== 'string' || !units) return none;
  const f = all(FACTORY, text);
  if (f.length !== 1) return none;
  const fac = f[0], start = fac.index, win = text.slice(start, start + 60000);
  const opts = fac[2], gl = fac[5];
  const at = (m) => start + m.index;
  const one = (r) => { const m = all(r, win); return m.length === 1 ? m[0] : null; };
  const esc = (s) => s.replace(/\$/g, '\\$');
  const tr = one(TRANSLATE);
  const vsm = one(re(`${esc(gl)}\\.attachShader\\(${N},${N}\\(${esc(gl)}\\.VERTEX_SHADER,(${N})\\)\\)`));
  const fsm = one(re(`${esc(gl)}\\.attachShader\\(${N},${N}\\(${esc(gl)}\\.FRAGMENT_SHADER,(${N})\\)\\)`));
  const ap = one(re(`${esc(gl)}\\.vertexAttribPointer\\(${N},1,${esc(gl)}\\.FLOAT,${FALSE},(${N}),20\\)`));
  const fl = one(re(`${esc(gl)}\\.bufferSubData\\(${esc(gl)}\\.ARRAY_BUFFER,0,new Uint8Array\\(${N},0,(${N})\\*4\\*${N}\\)\\)([,;])`));
  if (!tr || !vsm || !fsm || !ap || !fl) return none;
  const [, v, , , C, w, g, Y, b, k] = tr;
  const clr = one(re(`${esc(v)}\\.clear=function\\(\\)\\{`)), end = one(re(`${esc(v)}\\.endFrame=function\\(\\)\\{`));
  if (!clr || !end) return none;
  // the sprite drawer: function(sprite,x,y,w,h,colour){n===MAX&&flush();  (uses sprite.u0 / sprite.page)
  const quadIdx = fl[1];
  const gts = all(re(`function ${N}\\((${N}),(${N}),(${N}),(${N}),(${N}),${N}\\)\\{(${N})===${N}&&${N}\\(\\)([;,])`), win)
    .filter((m) => m[6] === quadIdx && (() => { const body = win.slice(m.index, m.index + 700); return body.includes(m[1] + '.u0') && body.includes(m[1] + '.page'); })());
  if (gts.length !== 1) return none;
  const gt = gts[0];
  // the game must have save / restore before clear (the restore hook wraps them)
  if (!re(`${esc(v)}\\.save=function`, '').test(win.slice(0, clr.index)) || !re(`${esc(v)}\\.restore=function`, '').test(win.slice(0, clr.index))) return none;
  // the game's frame: camera, players / animals, renderer
  const cam = all(CAMERA, text);
  if (cam.length !== 1) return none;
  const [, me, cx, cy, W, H] = cam[0];
  const pl = all(PLAYER, text), an = all(ANIMAL, text), sh = all(SHOT, text), ob = all(OBJECT, text), sw = all(SWING, text);
  const R = pl.length === 1 ? pl[0][1] : an.length === 1 ? an[0][3] : null;
  if (!R) return none;

  const S = '__mmcMBs', M = 'window.__mmcMB';
  const edits = [];
  const parts = { renderer: true };
  edits.push([start + fac[0].indexOf(fac[3]) + fac[3].length, 0, `const ${S}=${M}.state(${opts});`]);
  // shaders (vertex: the motion one if this GPU compiles it; fragment follows)
  edits.push([at(vsm) + vsm[0].length - 2 - vsm[1].length, vsm[1].length, `${M}.vs(${S},${gl},${vsm[1]},${fsm[1]})`]);
  edits.push([at(fsm) + fsm[0].length - 2 - fsm[1].length, fsm[1].length, `${M}.fs(${S},${fsm[1]})`]);
  edits.push([at(ap) + ap[0].length, 0, `,${M}.attribs(${S},${gl},${ap[1]})`]);
  edits.push([at(fl) + fl[0].length, 0, `${M}.flush(${S},${gl},${quadIdx})${fl[2]}`]);
  const [, sp, x, y, ww, hh, idx, sep] = gt;
  edits.push([at(gt) + gt[0].length, 0, `(${S}.mx||${S}.my||${S}.ang)&&${M}.quad(${S},${sp},${x},${y},${ww},${hh},${w},${b},${g},${k},${C},${Y},${idx})&&` +
    `(${sp}=${S}.q.s,${x}=${S}.q.x,${y}=${S}.q.y,${ww}=${S}.q.w,${hh}=${S}.q.h)${sep}`]);
  edits.push([at(clr), 0, `${M}.api(${v},${S},function(m){m[0]=${w};m[1]=${b};m[2]=${g};m[3]=${k};m[4]=${C};m[5]=${Y}}),`]);
  edits.push([at(clr) + clr[0].length, 0, `${M}.reset(${S});`]);
  edits.push([at(end) + end[0].length, 0, `${M}.reset(${S});`]);
  // the game's frame
  edits.push([cam[0].index + cam[0][0].length, 0, `${M}.begin(${units[0]},${units[1]},${me},${cx},${cy},${R},${W},${H});`]);
  parts.camera = true;
  if (pl.length === 1) { edits.push([pl[0].index + 3, 0, `${M}.ent(${pl[0][2]},${R}),`]); parts.players = true; }
  if (sw.length === 1 && sw[0][4] === R) {
    edits.push([sw[0].index + sw[0][0].length, 0, `${M}.swing(${sw[0][2]},${R},${sw[0][1]}),`]);
    parts.swing = true;
  }
  if (an.length === 1) { edits.push([an[0].index + an[0][0].length - 1 - an[0][2].length, 0, `${M}.ent(${an[0][1]},${an[0][3]}),`]); parts.animals = true; }
  if (sh.length === 1) { edits.push([sh[0].index + sh[0][0].length - sh[0][4].length, 0, `${M}.shot(${sh[0][1]},${sh[0][5]}),`]); parts.shots = true; }
  if (ob.length === 1) {
    // ... and once the structure loop ends: ...R.restore()}function  -> clear
    const from = ob[0].index + ob[0][0].length, rest = text.slice(from, from + 2500);
    const close = re(`${esc(ob[0][5])}\\.restore\\(\\)\\}(?=\\s*function)`, '').exec(rest);
    if (close) {
      edits.push([ob[0].index + ob[0][0].length - ob[0][4].length, 0, `${M}.obj(${ob[0][2]},${ob[0][5]},${ob[0][1]},${ob[0][3]}),`]);
      edits.push([from + close.index + close[0].length - 1, 0, `;${M}.clear(${ob[0][5]})`]);
      parts.objects = true;
    }
  }
  return { edits, applied: true, parts };
}

// the preamble part (runs before the game's script)
function motionPreamble(o) {
  const c = {};
  for (const k of MOTION_KEYS) c[k] = o[k];
  return '(' + motionRuntime.toString() + ')(' + JSON.stringify(c) + ');';
}

const MOTION_KEYS = ['motionBlur', 'motionBlurAmount', 'motionBlurQuality', 'motionBlurMax', 'motionBlurSelf', 'motionBlurOthers',
  'motionBlurSwing', 'motionBlurObjects', 'motionBlurShots', 'motionBlurScenery'];

module.exports = { motionEdits, motionPreamble, motionRuntime, MOTION_KEYS };
