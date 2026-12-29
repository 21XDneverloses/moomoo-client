'use strict';
// Lighting (1.0.71): Day & Night, Player Glow and Weather.
//
// Drawn inside the game's own frame, on the graphics card: once a frame, after
// the world and before the names, health bars and everything the client draws
// (bundle-patch.js 'light'), so those stay as readable at night as by day.
// The game itself puts a fixed dark blue tint over the world at that spot
// (rgba(0, 0, 70, 0.35)). It asks window.__mmcNightTint() for that colour, and
// while Day & Night is on the tint is drawn here instead.
//
//   window.__mmcNightTint()   one step in time; null = the game's own tint
//   window.__mmcLight(renderer, players, camX, camY, W, H)   draws
//
// What is drawn: one picture-sized rectangle (tint, sunset, fog, lightning,
// glow), a small picture with a soft spot for each player for the glow (1/8 of
// the size), and the rain / snow / sand as one fixed list of rectangles that
// the graphics card moves by itself. Nothing is made per frame and the number
// of particles and glows is capped, so it costs the same after an hour.
//
// It only draws. Nothing is sent, no browser or game function is replaced, and
// the WebGL settings the game uses are put back after every frame.
// Serialized into the page: nothing from outside the function's own body.

module.exports = function lightingPage(initial) {
  'use strict';
  const KEY = Symbol.for('mmc.lighting');
  if (window[KEY]) return;
  const cfg = {};
  const MINE = /^(light|glow|weather)[A-Z]/;
  for (const k in initial) if (MINE.test(k)) cfg[k] = initial[k];

  const MAX_LIGHTS = 32, MAX_PARTS = 600;
  const num = (v, d, lo, hi) => { const n = Number(v); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
  const pct = (v, d) => num(v, d, 0, 100) / 100;
  const mix = (a, b, f) => a + (b - a) * f;
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const mod = (a, b) => ((a % b) + b) % b;
  const GAME_TINT = [0, 0, 70 / 255, 0.35];
  const shown = () => window[Symbol.for('mmc.visualsShown')] !== false;

  // ---- the time of day ----
  // 0-0.45 day, 0.45-0.55 sunset, 0.55-0.9 night, 0.9-1 sunrise
  const FIXED = { day: 0.2, sunset: 0.5, night: 0.72, sunrise: 0.95 };
  function phase(date) {
    const t = cfg.lightTime;
    if (FIXED[t] != null) return FIXED[t];
    if (t === 'real') {
      const h = date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;
      const part = (from, to, a, b) => a + (h - from) / (to - from) * (b - a);
      if (h < 6) return mix(0.725, 0.9, h / 6);
      if (h < 7.5) return part(6, 7.5, 0.9, 1);
      if (h < 18) return part(7.5, 18, 0, 0.45);
      if (h < 20) return part(18, 20, 0.45, 0.55);
      return part(20, 24, 0.55, 0.725);
    }
    // by the clock, so it goes on where it was after a death, a new server or a reload
    const len = num(cfg.lightCycle, 10, 1, 120) * 60000;
    return mod(date.getTime(), len) / len;
  }
  // -> how dark (0-1), how much sunset colour (0-1), from which side
  function sky(f) {
    const dark = f < 0.75 ? smooth(0.47, 0.57, f) : 1 - smooth(0.89, 0.98, f);
    const dusk = smooth(0.42, 0.5, f) * (1 - smooth(0.5, 0.59, f)), dawn = smooth(0.88, 0.95, f) * (1 - smooth(0.95, 1, f));
    return { dark, sun: Math.max(dusk, dawn), side: dawn > dusk ? -1 : 1 };
  }

  // ---- the weather ----
  // Changing By Itself: a new one every 4 minutes that fits the place you are
  // in (the clock picks it, nothing to remember).
  const SLOT = 240000;
  function autoWeather(ms, y) {
    const C = window.config || {}, map = Number(C.mapScale) || 14400, top = Number(C.snowBiomeTop) || 2400;
    const n = Math.floor(ms / SLOT);
    let h = Math.imul(n ^ (n >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); h ^= h >>> 15;
    const r = (h >>> 0) / 4294967296;
    if (y < top) return r < 0.3 ? 'clear' : r < 0.9 ? 'snow' : 'fog';
    if (y > map - top) return r < 0.55 ? 'clear' : 'sand';
    return r < 0.4 ? 'clear' : r < 0.68 ? 'rain' : r < 0.82 ? 'storm' : 'fog';
  }

  // ---- where everything is now, and where it is going (0.4 s ease) ----
  // t*: tint (colour times strength, and strength)
  const cur = { tr: 0, tg: 0, tb: GAME_TINT[2] * 0.35, ta: 0.35, dark: 0, sun: 0, side: 1, glow: 0, rain: 0, snow: 0, sand: 0, fog: 0, storm: 0 };
  const want = Object.assign({}, cur);
  const EASED = ['tr', 'tg', 'tb', 'ta', 'dark', 'sun', 'glow', 'rain', 'snow', 'sand', 'fog', 'storm'];
  const setTint = (r, g, b, a) => { want.tr = r * a; want.tg = g * a; want.tb = b * a; want.ta = a; };
  let weather = 'clear', busy = false, own = false, lastStep = 0, lastAim = -1e9, flash = 0, flashAt = 0, nextFlash = 0, camY0 = 7200;
  const date = new Date();
  function aim() {
    date.setTime(Date.now());
    const day = !!cfg.lightOn, s = day ? sky(phase(date)) : null;
    if (day) {
      const noon = 0.35 * (1 - pct(cfg.lightDay, 60)), night = 0.35 + pct(cfg.lightDark, 60) * 0.5;
      const a = mix(noon, night, s.dark);
      setTint(mix(0, 0.02, s.dark), mix(0, 0.035, s.dark), mix(70 / 255, 0.17, s.dark), a);
      want.dark = s.dark;
      want.sun = cfg.lightSunset === false ? 0 : s.sun * pct(cfg.lightSunsetPower, 60);
      want.side = s.side;
    } else { setTint(...GAME_TINT); want.dark = 0; want.sun = 0; }
    want.glow = cfg.glowOn ? pct(cfg.glowPower, 60) * (cfg.glowNight ? want.dark : 1) : 0;
    weather = cfg.weatherOn ? (cfg.weatherType === 'auto' ? autoWeather(date.getTime(), camY0) : cfg.weatherType) : 'clear';
    want.rain = weather === 'rain' ? 0.6 : weather === 'storm' ? 1 : 0;
    want.storm = weather === 'storm' ? 1 : 0;
    want.snow = weather === 'snow' ? 1 : 0;
    want.sand = weather === 'sand' ? 1 : 0;
    want.fog = weather === 'fog' ? 1 : 0;
  }
  function step(now) {
    const on = !!(cfg.lightOn || cfg.glowOn || cfg.weatherOn);
    if (!on && !busy) return;
    if (now - lastAim > 100) { lastAim = now; aim(); }
    const gap = lastStep ? now - lastStep : 0;
    lastStep = now;
    // after a pause (another window, minimized) it is simply where it should be
    const f = gap > 1000 ? 1 : 1 - Math.exp(-gap / 250);
    let moving = false;
    for (const k of EASED) {
      const d = want[k] - cur[k];
      if (Math.abs(d) < 0.002) cur[k] = want[k]; else { cur[k] += d * f; if (cur[k] !== want[k]) moving = true; }
    }
    if (cur.sun < 0.01 || want.sun > 0.01) cur.side = want.side;
    own = !!cfg.lightOn || Math.abs(cur.ta - 0.35) > 0.001 || Math.abs(cur.tb - GAME_TINT[2] * 0.35) > 0.001;
    busy = on || moving || own;
    // lightning: one soft flash, 6 to 18 s apart
    flash = 0;
    if (cur.storm > 0.5 && cfg.weatherFlash !== false) {
      if (!nextFlash || now - nextFlash > 5000) nextFlash = now + 3000 + Math.random() * 6000;
      if (now >= nextFlash) { flashAt = now; nextFlash = now + 6000 + Math.random() * 12000; }
      const t = now - flashAt;
      if (flashAt && t < 600) flash = 0.3 * Math.min(1, t / 60) * Math.pow(1 - t / 600, 2);
    } else { nextFlash = 0; flashAt = 0; }
    const w = cur.rain + cur.snow + cur.sand + cur.fog > 0.01;
    // Skip Redraws When Idle must not make the rain stutter
    if (window.__mmcMoving !== w) window.__mmcMoving = w;
  }

  // ---- the graphics card ----
  const QUAD_VS = 'attribute vec2 aP;varying vec2 vUv;varying vec2 vP;void main(){vP=aP;vUv=aP*.5+.5;gl_Position=vec4(aP,0.,1.);}';
  const PREC = 'precision highp float;';
  const SCREEN_FS = PREC + 'varying vec2 vUv;varying vec2 vP;uniform sampler2D uL;uniform sampler2D uN;uniform vec4 uTint;uniform vec4 uSun;uniform float uSide;uniform vec4 uFog;uniform vec4 uFogO;uniform vec2 uView;uniform vec3 uGlow;uniform float uFlash;' +
    'void main(){vec4 L=texture2D(uL,vUv)*uGlow.x;float open=1.-L.a*uGlow.y;' +
    'float a=uTint.a*open;vec3 c=uTint.rgb*open;' +
    'if(uSun.a>0.){float g=clamp(vP.x*uSide*.42+vP.y*.18+.5,0.,1.);float s=uSun.a*(.25+.75*g*g)*(1.-L.a*.4);vec3 k=mix(vec3(.55,.2,.42),uSun.rgb,g);c=c*(1.-s)+k*s;a=a+s-a*s;}' +
    // fog: two slow layers of cloud, thinner around the middle so you see who is next to you
    'if(uFog.a>0.){vec2 w=vP*uView*vec2(.5,-.5);float n=texture2D(uN,w/1500.+uFogO.xy).r*.6+texture2D(uN,w/640.+uFogO.zw).r*.4;' +
    'float f=uFog.a*smoothstep(.15,.85,n)*(.55+.45*smoothstep(150.,650.,length(w)))*(1.-L.a*.45);c=c*(1.-f)+uFog.rgb*f;a=a+f-a*f;}' +
    'c+=L.rgb*uGlow.z;' +
    'c=c*(1.-uFlash)+vec3(.86,.9,1.)*uFlash;a=a+uFlash-a*uFlash;' +
    // a grain finer than one colour step: no bands in the soft edges
    'c+=(fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)/255.*step(.004,a+L.a);' +
    'gl_FragColor=vec4(clamp(c,0.,1.),clamp(a,0.,1.));}';
  const LIGHT_VS = 'attribute vec2 aP;attribute vec2 aC;attribute vec4 aK;varying vec2 vC;varying vec4 vK;void main(){vC=aC;vK=aK;gl_Position=vec4(aP,0.,1.);}';
  const LIGHT_FS = PREC + 'varying vec2 vC;varying vec4 vK;void main(){float d=clamp(1.-dot(vC,vC),0.,1.);d*=d;gl_FragColor=vec4(vK.rgb*d,vK.a*d);}';
  // uKind 0 = drop (a line along uDir), 1 = flake, 2 = ring on the ground
  const PART_VS = PREC + 'attribute vec2 aC;attribute vec4 aS;uniform vec2 uArea;uniform vec2 uView;uniform vec2 uOff;uniform vec2 uDir;uniform vec3 uSize;uniform float uKind;uniform float uPhase;varying vec2 vC;varying float vA;' +
    'float h(float n){return fract(sin(n)*43758.5453);}' +
    'void main(){vec2 s=aS.xy;float a=1.,size=1.;' +
    'if(uKind>1.5){float t=uPhase+aS.z;float k=mod(floor(t),64.),f=fract(t);s=fract(aS.xy+vec2(h(k*7.1+aS.w*91.),h(k*3.7+aS.z*57.)));size=.25+f*.75;a=1.-f;}' +
    'vec2 p=mod(s*uArea+uOff,uArea)-uArea*.5;' +
    'vec2 q;if(uKind<.5){vec2 n=vec2(-uDir.y,uDir.x);float l=uSize.y*(.6+.8*aS.z);q=uDir*aC.y*l*.5+n*aC.x*uSize.x*.5;a=.45+.55*aS.w;}' +
    'else if(uKind<1.5){float r=uSize.x*(.5+.9*aS.z);float w=6.2831853*uPhase*(1.+floor(aS.w*2.));p.x+=sin(w+aS.z*40.)*uSize.z;q=aC*r;a=.5+.5*aS.w;}' +
    'else q=aC*uSize.x*size;' +
    'p+=q;vC=aC;vA=a;gl_Position=vec4(p.x*2./uView.x,-p.y*2./uView.y,0.,1.);}';
  const PART_FS = PREC + 'varying vec2 vC;varying float vA;uniform vec4 uCol;uniform float uKind;void main(){float a;' +
    'if(uKind<.5)a=(1.-vC.x*vC.x)*(1.-abs(vC.y));else{float d=length(vC);a=uKind<1.5?smoothstep(1.,.25,d):smoothstep(.22,0.,abs(d-.76));}' +
    'a*=vA*uCol.a;gl_FragColor=vec4(uCol.rgb*a,a);}';

  let canvas = null, gl = null, S = null, dead = '', lost = false;
  const stats = { frames: 0, inits: 0, lights: 0, parts: 0 };
  function fail(why) {
    dead = String(why).slice(0, 200); own = false; window.__mmcMoving = false;
    try { window.postMessage({ __mmc: 'diag', line: 'lighting off: ' + dead }, '*'); } catch (e) { /* ignore */ }
  }
  function program(vs, fs, attrs, uniforms) {
    const make = (type, src) => { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const p = gl.createProgram(), v = make(gl.VERTEX_SHADER, vs), f = make(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, v); gl.attachShader(p, f);
    attrs.forEach((a, i) => gl.bindAttribLocation(p, i, a));
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + (gl.getProgramInfoLog(p) || gl.getShaderInfoLog(v) || gl.getShaderInfoLog(f)));
    gl.deleteShader(v); gl.deleteShader(f);
    const u = {};
    for (const n of uniforms) u[n] = gl.getUniformLocation(p, n);
    return { p, u };
  }
  // a list of rectangles' corners: [name count offset] in floats
  function shape(ext, buf, stride, parts) {
    const vao = ext.createVertexArrayOES();
    ext.bindVertexArrayOES(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    parts.forEach(([n, off], i) => { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, n, gl.FLOAT, false, stride * 4, off * 4); });
    return vao;
  }
  const CORNERS = [-1, -1, 1, -1, 1, 1, -1, -1, 1, 1, -1, 1];
  // smooth clouds that repeat, 128 x 128
  function clouds() {
    const N = 128, px = new Uint8Array(N * N * 4), v = new Float32Array(N * N);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const [g, w] of [[4, 0.5], [8, 0.27], [16, 0.15], [32, 0.08]]) {
      const grid = Array.from({ length: g * g }, rnd), e = (t) => t * t * (3 - 2 * t);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const fx = x / N * g, fy = y / N * g, ix = Math.floor(fx), iy = Math.floor(fy), tx = e(fx - ix), ty = e(fy - iy);
        const at = (a, b) => grid[(b % g) * g + (a % g)];
        v[y * N + x] += w * mix(mix(at(ix, iy), at(ix + 1, iy), tx), mix(at(ix, iy + 1), at(ix + 1, iy + 1), tx), ty);
      }
    }
    let lo = 1, hi = 0; for (const x of v) { if (x < lo) lo = x; if (x > hi) hi = x; }
    for (let i = 0; i < N * N; i++) { px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = Math.round((v[i] - lo) / (hi - lo) * 255); px[i * 4 + 3] = 255; }
    return { N, px };
  }
  function texture(unit, wrap) {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    return t;
  }
  function init() {
    const ext = gl.getExtension('OES_vertex_array_object');
    if (!ext) throw new Error('no vertex arrays on this graphics card');
    const s = { ext, w: 0, h: 0, lw: 0, lh: 0, blend: null };
    // the game has its pictures on the first texture units; these are the last two
    s.unit = gl.getParameter(gl.MAX_COMBINED_TEXTURE_IMAGE_UNITS) - 2;
    s.screen = program(QUAD_VS, SCREEN_FS, ['aP'], ['uL', 'uN', 'uTint', 'uSun', 'uSide', 'uFog', 'uFogO', 'uView', 'uGlow', 'uFlash']);
    s.light = program(LIGHT_VS, LIGHT_FS, ['aP', 'aC', 'aK'], []);
    s.part = program(PART_VS, PART_FS, ['aC', 'aS'], ['uArea', 'uView', 'uOff', 'uDir', 'uSize', 'uKind', 'uPhase', 'uCol']);
    const quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(CORNERS), gl.STATIC_DRAW);
    s.quad = shape(ext, quad, 2, [[2, 0]]);
    const seeds = new Float32Array(MAX_PARTS * 36);
    for (let i = 0, o = 0; i < MAX_PARTS; i++) {
      const r = [Math.random(), Math.random(), Math.random(), Math.random()];
      for (let c = 0; c < 6; c++) { seeds[o++] = CORNERS[c * 2]; seeds[o++] = CORNERS[c * 2 + 1]; for (const x of r) seeds[o++] = x; }
    }
    const pb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, pb); gl.bufferData(gl.ARRAY_BUFFER, seeds, gl.STATIC_DRAW);
    s.parts = shape(ext, pb, 6, [[2, 0], [4, 2]]);
    s.lights = new Float32Array((MAX_LIGHTS + 1) * 48);
    s.lightBuf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, s.lightBuf); gl.bufferData(gl.ARRAY_BUFFER, s.lights.byteLength, gl.DYNAMIC_DRAW);
    s.lightVao = shape(ext, s.lightBuf, 8, [[2, 0], [2, 2], [4, 4]]);
    s.spot = texture(s.unit, gl.CLAMP_TO_EDGE);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    s.noise = texture(s.unit + 1, gl.REPEAT);
    const c = clouds();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, c.N, c.N, 0, gl.RGBA, gl.UNSIGNED_BYTE, c.px);
    s.fbo = gl.createFramebuffer();
    gl.useProgram(s.screen.p); gl.uniform1i(s.screen.u.uL, s.unit); gl.uniform1i(s.screen.u.uN, s.unit + 1);
    stats.inits++;
    return s;
  }
  // The game made a new canvas, or it was resized.
  function sized() {
    const w = canvas.width, h = canvas.height;
    if (S.w === w && S.h === h) return;
    S.w = w; S.h = h;
    // asked only when the size changes: these questions make the page wait for the graphics card
    S.view = gl.getParameter(gl.VIEWPORT);
    const b = [gl.BLEND_SRC_RGB, gl.BLEND_DST_RGB, gl.BLEND_SRC_ALPHA, gl.BLEND_DST_ALPHA].map((x) => gl.getParameter(x));
    S.blend = b[0] === gl.ONE && b[2] === gl.ONE && b[1] === gl.ONE_MINUS_SRC_ALPHA && b[3] === gl.ONE_MINUS_SRC_ALPHA ? null : b;
    S.lw = Math.max(32, Math.round(w / 8)); S.lh = Math.max(32, Math.round(h / 8));
    gl.activeTexture(gl.TEXTURE0 + S.unit); gl.bindTexture(gl.TEXTURE_2D, S.spot);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, S.lw, S.lh, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.fbo);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, S.spot, 0);
    gl.bindFramebuffer(gl.FRAMEBUFFER, S.back);
  }

  // ---- the glows ----
  const COLS = { self: ['glowSelfColor', '#ffd9a0'], team: ['glowTeamColor', '#8ecbff'], enemy: ['glowEnemyColor', '#ff9a7a'] };
  const rgb = {};
  function colours() {
    for (const k in COLS) {
      const v = cfg[COLS[k][0]], n = parseInt((/^#[0-9a-f]{6}$/i.test(v || '') ? v : COLS[k][1]).slice(1), 16);
      rgb[k] = [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
    }
  }
  colours();
  let count = 0;
  function spot(x, y, rx, ry, c, k) {       // in screen units (-1 to 1)
    const a = S.lights;
    let o = count * 48;
    for (let i = 0; i < 12; i += 2) {
      a[o++] = x + CORNERS[i] * rx; a[o++] = y + CORNERS[i + 1] * ry; a[o++] = CORNERS[i]; a[o++] = CORNERS[i + 1];
      a[o++] = c[0] * k; a[o++] = c[1] * k; a[o++] = c[2] * k; a[o++] = k;
    }
    count++;
  }
  const NONE = [0, 0, 0];
  function findLights(players, cx, cy, vw, vh) {
    count = 0;
    spot(0, 0, 9, 9, NONE, 0);              // wipes the old picture (drawn without blending)
    if (!Array.isArray(players)) return;
    const G = window[Symbol.for('mmc.gameData')], me = G && G.self, r = 230 * num(cfg.glowSize, 100, 30, 300) / 100;
    for (let i = 0; i < players.length && count <= MAX_LIGHTS; i++) {
      const p = players[i];
      if (!p || !p.visible || !Number.isFinite(p.x) || !Number.isFinite(p.y) || p.alive === false) continue;
      const mine = !!(me && p.sid === me.sid);
      // whoever the game draws see-through, or in disguise, is not pointed out
      if (!mine && (p.invisible || p.disguised)) continue;
      const mate = !mine && !!G && ((G.tribe && G.tribe.has(p.sid)) || (p.team != null && p.team === G.selfTeam));
      const who = mine ? 'self' : mate ? 'team' : 'enemy';
      if ((mine ? cfg.glowSelf : mate ? cfg.glowTeam : cfg.glowEnemy) === false) continue;
      const x = (p.x - cx) * 2 / vw, y = -(p.y - cy) * 2 / vh, rx = r * 2 / vw, ry = r * 2 / vh;
      if (Math.abs(x) > 1 + rx || Math.abs(y) > 1 + ry) continue;
      spot(x, y, rx, ry, rgb[who], 1);
    }
  }

  // ---- rain, snow, sand ----
  // Everything hangs in the world, not on the screen: it stays put when you walk.
  function particles(n, kind, o, now, cx, cy, vw, vh) {
    n = Math.min(MAX_PARTS, Math.round(n));
    if (n < 1) return;
    const u = S.part.u, aw = vw + 240, ah = vh + 240, t = now / 1000;
    gl.uniform1f(u.uKind, kind);
    gl.uniform2f(u.uArea, aw, ah);
    gl.uniform2f(u.uView, vw, vh);
    gl.uniform2f(u.uDir, o.dx || 0, o.dy || 0);
    gl.uniform3f(u.uSize, o.size, o.len || 0, o.sway || 0);
    gl.uniform1f(u.uPhase, o.every ? mod(t / o.every, 64) : 0);
    gl.uniform4f(u.uCol, o.r, o.g, o.b, o.a);
    // three layers, the nearer ones faster
    const layers = o.layers || 1, part = Math.ceil(n / layers);
    for (let i = 0; i < layers; i++) {
      const k = 1 + i * 0.22, from = part * i, many = Math.min(part, n - from);
      if (many < 1) break;
      gl.uniform2f(u.uOff, mod((o.vx || 0) * k * t - cx * (layers > 1 ? k : 1), aw), mod((o.vy || 0) * k * t - cy * (layers > 1 ? k : 1), ah));
      gl.drawArrays(gl.TRIANGLES, from * 6, many * 6);
    }
    stats.parts += n;
  }

  // ---- one frame ----
  function paint(players, cx, cy, now) {
    const iw = innerWidth || 1, ih = innerHeight || 1;
    const scale = Math.max(iw / 1920, ih / (1080 * 1.15), Math.sqrt(iw * ih / (1920 * 1080)));   // the game's own
    const vw = iw / scale, vh = ih / scale, ext = S.ext;
    let glow = cur.glow;
    if (glow > 0.005) {
      findLights(players, cx, cy, vw, vh);
      stats.lights = count - 1;
      if (count > 1) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, S.fbo);
        gl.viewport(0, 0, S.lw, S.lh);
        gl.useProgram(S.light.p);
        ext.bindVertexArrayOES(S.lightVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, S.lightBuf);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, S.lights);
        gl.disable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 0, 6);
        gl.enable(gl.BLEND); gl.drawArrays(gl.TRIANGLES, 6, (count - 1) * 6);
        gl.bindFramebuffer(gl.FRAMEBUFFER, S.back);
        gl.viewport(S.view[0], S.view[1], S.view[2], S.view[3]);
      } else glow = 0;
    } else { glow = 0; stats.lights = 0; }

    const u = S.screen.u, amount = pct(cfg.weatherAmount, 50), dim = 1 - cur.dark * (0.4 + 0.4 * pct(cfg.lightDark, 60));
    // the weather's own shade over the time of day
    let r = own ? cur.tr : 0, g = own ? cur.tg : 0, b = own ? cur.tb : 0, a = own ? cur.ta : 0;
    const shade = (sr, sg, sb, k) => { r = r * (1 - k) + sr * k; g = g * (1 - k) + sg * k; b = b * (1 - k) + sb * k; a = a + k - a * k; };
    const thick = 0.5 + amount;
    if (cur.rain > 0.01) shade(0.09 * dim, 0.13 * dim, 0.2 * dim, 0.2 * cur.rain * thick);
    if (cur.storm > 0.01) shade(0.03, 0.05, 0.1, 0.16 * cur.storm);
    if (cur.sand > 0.01) shade(0.72 * dim, 0.5 * dim, 0.24 * dim, 0.2 * cur.sand * thick);
    if (cur.snow > 0.01) shade(0.8 * dim, 0.86 * dim, 0.95 * dim, 0.08 * cur.snow * thick);
    const mist = cur.fog * 0.75 * (0.35 + amount * 0.65) + cur.rain * 0.12 * amount + cur.snow * 0.25 * amount, dust = cur.sand * 0.55 * (0.3 + amount * 0.7), f = Math.min(0.85, mist + dust);
    if (a > 0.001 || glow || f > 0.005 || cur.sun > 0.005 || flash > 0.002) {
      gl.useProgram(S.screen.p);
      ext.bindVertexArrayOES(S.quad);
      gl.uniform4f(u.uTint, r, g, b, a);
      gl.uniform4f(u.uSun, 1, 0.52, 0.2, cur.sun > 0.005 ? cur.sun * 0.55 : 0);
      gl.uniform1f(u.uSide, cur.side);
      const q = f > 0.005 ? dust / (mist + dust) : 0;
      gl.uniform4f(u.uFog, mix(0.85, 0.82, q) * dim, mix(0.88, 0.63, q) * dim, mix(0.92, 0.36, q) * dim, f > 0.005 ? f : 0);
      const t = now / 1000, wind = 1 + q * 14;
      gl.uniform4f(u.uFogO, mod(cx / 1500 - t * 0.008 * wind, 1), mod(cy / 1500 + t * 0.003, 1), mod(cx / 640 - t * 0.021 * wind, 1), mod(cy / 640 - t * 0.006, 1));
      gl.uniform2f(u.uView, vw, vh);
      gl.uniform3f(u.uGlow, glow ? 1 : 0, Math.min(1, glow * 1.35), glow * mix(0.18, 0.24, cur.dark));
      gl.uniform1f(u.uFlash, flash);
      gl.drawArrays(gl.TRIANGLES, 0, 6);
    }
    stats.parts = 0;
    if (cur.rain > 0.01 || cur.snow > 0.01 || cur.sand > 0.01) {
      gl.useProgram(S.part.p);
      ext.bindVertexArrayOES(S.parts);
      const lit = 1 - cur.dark * 0.25;       // flakes stay lighter than snowy ground at night
      const px = vw / (S.w || vw);            // never thinner than a pixel
      if (cur.rain > 0.01) {
        particles(90 * amount * cur.rain + 20, 2, { size: 13, every: 0.55, r: 0.75 * dim, g: 0.85 * dim, b: dim, a: 0.4 * cur.rain }, now, cx, cy, vw, vh);
        particles((60 + 440 * amount) * cur.rain, 0, { size: Math.max(3, 2 * px), len: 58, dx: -0.19, dy: 0.982, vx: -330, vy: 1700, layers: 3, r: 0.78 * dim, g: 0.87 * dim, b: dim, a: 0.42 }, now, cx, cy, vw, vh);
      }
      if (cur.snow > 0.01) particles((50 + 450 * amount) * cur.snow, 1, { size: Math.max(6, 2 * px), sway: 26, every: 6.4, vx: -45, vy: 120, layers: 3, r: 0.97 * lit, g: 0.98 * lit, b: lit, a: 0.9 }, now, cx, cy, vw, vh);
      if (cur.sand > 0.01) particles((50 + 400 * amount) * cur.sand, 0, { size: Math.max(3, 2 * px), len: 95, dx: 0.993, dy: 0.12, vx: 1500, vy: 180, layers: 3, r: 0.95 * dim, g: 0.77 * dim, b: 0.47 * dim, a: 0.45 }, now, cx, cy, vw, vh);
    }
  }

  window.__mmcNightTint = function () {
    if (dead || lost) return null;
    if (!busy && !cfg.lightOn && !cfg.glowOn && !cfg.weatherOn) return null;
    step(performance.now());
    return own && S && shown() ? 'rgba(0, 0, 0, 0)' : null;
  };
  window.__mmcLight = function (R, players, camX, camY, W, H) {
    if (!busy || dead || lost) return;
    camY0 = camY + H / 2;
    if (!shown()) return;
    let back = null;
    try {
      if (!canvas || !canvas.isConnected) {
        const c = document.getElementById('gameCanvas');
        if (!c) return;
        canvas = c; S = null;
        gl = c.getContext('webgl');         // the game's own (a canvas only ever has one)
        if (!gl) throw new Error('the game does not draw with WebGL here');
        c.addEventListener('webglcontextlost', () => { if (canvas === c) { lost = true; S = null; } });
        c.addEventListener('webglcontextrestored', () => { if (canvas === c) lost = false; });
      }
      if (gl.isContextLost()) return;
      R.endFrame();                         // everything of the world is in the picture now
      const ext = gl.getExtension('OES_vertex_array_object');
      back = { prog: gl.getParameter(gl.CURRENT_PROGRAM), buf: gl.getParameter(gl.ARRAY_BUFFER_BINDING), unit: gl.getParameter(gl.ACTIVE_TEXTURE), fbo: gl.getParameter(gl.FRAMEBUFFER_BINDING), vao: ext ? gl.getParameter(ext.VERTEX_ARRAY_BINDING_OES) : null, ext, blend: gl.isEnabled(gl.BLEND) };
      const first = !S;
      if (first) S = init();
      S.back = back.fbo;
      sized();
      if (!back.blend) gl.enable(gl.BLEND);
      if (S.blend) gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      // the frame it starts in still has the game's own tint: ours comes with the next one
      if (!first) paint(players, camX + W / 2, camY + H / 2, performance.now());
      stats.frames++;
    } catch (e) { S = null; fail(e && e.message || e); }
    if (back && !gl.isContextLost()) {
      if (S && S.blend) gl.blendFuncSeparate(S.blend[0], S.blend[1], S.blend[2], S.blend[3]);
      if (!back.blend) gl.disable(gl.BLEND);
      if (back.ext) back.ext.bindVertexArrayOES(back.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, back.buf);
      gl.useProgram(back.prog);
      gl.bindFramebuffer(gl.FRAMEBUFFER, back.fbo);
      gl.activeTexture(back.unit);
    }
  };

  window.addEventListener('message', (e) => {
    const d = e.data;
    if (e.source !== window || !d || d.__mmc !== 'cfg' || !MINE.test(d.key)) return;
    cfg[d.key] = d.value;
    if (/Color$/.test(d.key)) colours();
    lastAim = -1e9;
    if (!busy && (cfg.lightOn || cfg.glowOn || cfg.weatherOn)) { busy = true; lastStep = performance.now(); }
  });
  if (cfg.lightOn || cfg.glowOn || cfg.weatherOn) busy = true;

  window[KEY] = {
    stats, cur, want, sky, phase, autoWeather,
    get dead() { return dead; }, get busy() { return busy; }, get weather() { return weather; }, get flash() { return flash; },
    // For River Reflections, which finds the water by its colour in the finished
    // picture: what lies over it, { r g b (0-255, times a), a }. null = only the game's own tint.
    over() {
      if (!busy || dead || lost || !S || !shown()) return null;
      const s = cur.sun * 0.55 * 0.45;
      let r = own ? cur.tr : 0, g = own ? cur.tg : 0, b = own ? cur.tb : GAME_TINT[2] * 0.35, a = own ? cur.ta : 0.35;
      r = r * (1 - s) + 0.75 * s; g = g * (1 - s) + 0.35 * s; b = b * (1 - s) + 0.3 * s; a = a + s - a * s;
      return { r: r * 255, g: g * 255, b: b * 255, a, dark: cur.dark };
    },
  };
};
module.exports.LIGHT_KEYS = ['lightOn', 'lightTime', 'lightCycle', 'lightDay', 'lightDark', 'lightSunset', 'lightSunsetPower',
  'glowOn', 'glowPower', 'glowSize', 'glowNight', 'glowSelf', 'glowSelfColor', 'glowTeam', 'glowTeamColor', 'glowEnemy', 'glowEnemyColor',
  'weatherOn', 'weatherType', 'weatherAmount', 'weatherFlash'];
