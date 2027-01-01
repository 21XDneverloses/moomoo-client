// Dev-only: runs the client's game-script patch and page scripts on the REAL
// moomoo.io in a plain browser tab (no Electron), to play-test changes live.
// Open any static page on the game's site (e.g. https://moomoo.io/robots.txt),
// set window.__mmcBranch / window.__mmcTestCfg if wanted, then run this file's
// text in that tab. It fetches the client's sources for that branch from
// GitHub, patches the game's script the way the client does, and rewrites the
// tab into the game with the client's page scripts loaded first.
//
// window.__mmcFake = true first: the game never connects anywhere. Its own
// message handlers are handed to test/fake-match.js instead, which plays a
// pretend match into them, so every module can be seen on the real game.
(async () => {
  const BR = window.__mmcBranch || 'audit-1058';
  const base = 'https://raw.githubusercontent.com/21XDneverloses/moomoo-client/' + BR + '/';
  const files = ['src/bundle-patch.js', 'src/texpatch.js', 'src/motionblur.js', 'src/hud.js', 'src/visuals.js', 'src/lighting.js', 'src/gamedata.js', 'src/hudmods.js', 'src/texpage.js', 'src/focus.js', 'src/effects.js', 'src/cursor.js', 'src/theme.js', 'src/stats.js', 'src/quickhats.js', 'src/shop.js', 'src/keystrokes.js', 'src/main.js', 'test/fake-match.js'];
  const src = {};
  await Promise.all(files.map(async (f) => { const r = await fetch(base + f + '?t=' + Date.now()); if (!r.ok) throw new Error(f + ' ' + r.status); src[f] = await r.text(); }));
  const cache = {};
  const req = (name) => {
    const f = 'src/' + name.replace(/^\.\//, '').replace(/\.js$/, '') + '.js';
    if (cache[f]) return cache[f].exports;
    const m = { exports: {} }; cache[f] = m;
    new Function('module', 'exports', 'require', src[f])(m, m.exports, req);
    return m.exports;
  };
  const main = src['src/main.js'];
  const i = main.indexOf('const DEFAULTS = {');
  let d = 0, j = main.indexOf('{', i);
  for (; j < main.length; j++) { if (main[j] === '{') d++; else if (main[j] === '}' && --d === 0) break; }
  const DEFAULTS = new Function('IS_WIN10', 'process', 'return (' + main.slice(main.indexOf('{', i), j + 1) + ')')(false, { platform: 'win32' });
  const cfg = Object.assign({}, DEFAULTS, window.__mmcTestCfg || {});
  const { MOTION_KEYS } = req('./motionblur');
  const opts = { hp: true, mode: cfg.hpMode, fx: true, reloadDots: cfg.reloadDots, damageNumbers: cfg.damageNumbers, smooth: true, smoothOn: !!cfg.smoothNet,
    names: true, chatColor: true, nameColor: true, nameAlpha: true, mapColor: true, shots: true, keepShots: cfg.keepShots, world: true, bars: true, light: true, clean: true, effects: true, spin: true,
    structAnim: cfg.structAnim, native: true, grid: true, tex: true, motion: true, ...Object.fromEntries(MOTION_KEYS.map((k) => [k, cfg[k]])) };
  const origin = location.origin;
  let html = await fetch(origin + '/?t=' + Date.now()).then((r) => r.text());
  const m = /<script type="module" crossorigin src="\.\/(assets\/index-[\w]+\.js)"><\/script>/.exec(html);
  if (!m) throw new Error('game script tag not found');
  const bundle = await fetch(origin + '/' + m[1]).then((r) => r.text());
  const r = req('./bundle-patch').patchBundle(bundle, opts);
  const applied = Object.keys(r.applied).filter((k) => r.applied[k] === true);
  window.__mmcAppliedAll = r.applied;
  if (window.__mmcFake) {
    const c = [...r.text.matchAll(/([\w$]+)\.connect\([\w$]+,function\([\w$]+\)\{/g)].filter((x) => /\},\{A:/.test(r.text.slice(x.index, x.index + 400)));
    if (c.length !== 1) throw new Error('connect call not found: ' + c.length);
    const from = r.text.indexOf('},{A:', c[0].index) + 2, to = r.text.indexOf('function(', from);
    const table = r.text.slice(from, to).replace(/,[^,]*$/, '') + '}', io = c[0][1];
    r.text = r.text.slice(0, c[0].index) + 'window.__fakeNoConnect(' + r.text.slice(c[0].index + io.length + '.connect('.length) +
      '\n;window.__fakeGame={io:' + io + ',h:' + table + '};';
  }
  const page = ['src/hud.js', 'src/stats.js', 'src/theme.js', 'src/focus.js', 'src/cursor.js', 'src/visuals.js', 'src/lighting.js', 'src/keystrokes.js', 'src/quickhats.js', 'src/shop.js', 'src/gamedata.js', 'src/hudmods.js', 'src/effects.js'].map((f) => '(' + req('./' + f.slice(4)).toString() + ')(window.__mmcCfg);').join('\n') +
    '\n(' + req('./texpage').toString() + ')({files:{}});' +
    // the client's frame loop: every frame hook once per animation frame
    "\n(function(){var H=window[Symbol.for('mmc.frameHooks')]||(window[Symbol.for('mmc.frameHooks')]=new Set());(function loop(t){H.forEach(function(h){try{h(t)}catch(e){}});requestAnimationFrame(loop)})();})();" +
    // live settings from the console: __mmcSet('reloadStyle','bars')
    "\nwindow.__mmcSet=function(k,v){window.__mmcCfg[k]=v;window.postMessage({__mmc:'cfg',key:k,value:v},'*');};" +
    (window.__mmcFake ? '\nwindow.__fakeNoConnect=function(){};window.__errs=[];addEventListener("error",function(e){__errs.push(String(e.message)+" "+e.lineno+":"+e.colno)});\n' + src['test/fake-match.js'] : '');
  const pageUrl = URL.createObjectURL(new Blob([page], { type: 'text/javascript' }));
  // a blob: script can't resolve the game's relative imports (./vendor-*.js): make them absolute
  const dir = origin + '/' + m[1].replace(/[^/]+$/, '');
  const text = r.text.replace(/((?:from|import)\s*\(?\s*)(["'])\.\/([\w.-]+\.js)\2/g, (all, a, q, f) => a + q + dir + f + q);
  const gameUrl = URL.createObjectURL(new Blob([text], { type: 'text/javascript' }));
  html = html.replace('<head>', '<head><base href="' + origin + '/"><script>window.__mmcCfg=' + JSON.stringify(cfg) + ';window.__mmcApplied=' + JSON.stringify(applied) + ';</script><script src="' + pageUrl + '"></script>')
    .replace(m[0], '<script type="module" src="' + gameUrl + '"></script>');
  document.open(); document.write(html); document.close();
  return applied;
})();
