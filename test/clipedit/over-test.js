// Mods over a recording: node test/clipedit/over-test.js   (needs Playwright)
// The "recording" is the stage drawn with one set of mods. Going to another set
// by drawing over it must give the picture that drawing everything gives.
'use strict';
const path = require('path'), { chromium } = require('playwright');
const src = path.join(__dirname, '../../src'), E = require(src + '/replay/engine'), ED = require(src + '/clipedit/edit'), O = E.OP;
const str = [], f = [], S = (s) => { let i = str.indexOf(s); if (i < 0) i = str.push(s) - 1; return i; }, put = (op, t, ...v) => f.push(op, t, ...v);
put(O.PLAYER, 0, 5, S('me'), 5000, 5000, 0, 100, 100, 35, 0, 1); put(O.PLAYER, 0, 6, S('foe'), 5300, 5100, 0, 100, 100, 35, 1, 0); put(O.LOOK, 0, 5, -1, 4, 0, -1, 0, 53, 0, 0, 0);
put(O.RAW, 0, S(JSON.stringify(['state', [{ weapons: [4, 9], team: null, tribe: [], counts: { 1: 3 }, xp: {}, res: {}, tier: {} }]]))); put(O.VIEW, 0, 1280, 720);
put(O.OBJ, 0, 2, 900, 5200, 5000, 0, 43, -1, 17, 5, 901, 5040, 5110, 0, 49, -1, 6, 5);
for (let i = 1; i < 60; i++) { const t = i * 111; put(O.MOVES, t, 2, 5, 5000 + i * 6, 5000 + i, 0, 6, 5300 - i * 3, 5100, 100); if (i === 18) put(O.HP, t, 6, 40); if (i === 20) put(O.HP, t, 5, 70); if (i === 19) put(O.ATTACK, t, 5, 1, 4); }
const data = [...E.pack(str, new Float32Array(f))];
const base = { keystrokes: true, ksKeys: true, ksMods: true, ksMouse: true, ksStats: true, ksScroll: true, ksDial: true, ksHistory: true, hpMode: 'percent', hudLayout: {}, hudScale: 100, visualsOn: true, hitboxes: true, hbSelf: true, hbEnemy: true, hbBuild: true, ownRings: false, ownStyle: 'ring', ownFilter: 'all', ownWidth: 100, ownOpacity: 60, reloadDots: true, weaponXp: true, buildCounts: true, damageNumbers: false, vignette: 0.6, hideGrid: true };
let fails = 0; const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--allow-file-access-from-files'] }), errors = [];
  for (const [look, more] of [['plain', {}], ['own bars', { hbarOn: true, hbarLength: 150, hbarThick: 200, hbarColors: true, hbarWho: 'all', hbarSelfColor: '#ff00ff', hbarEnemyColor: '#00ffff', reloadStyle: 'bars', reloadWho: 'all', reloadPos: 'below' }], ['upright bars', { hbarOn: true, hbarVertical: true, hbarWho: 'all' }]]) {
    const p = await b.newPage({ viewport: { width: 1280, height: 720 } }); p.on('pageerror', (e) => errors.push(e.message)); await p.route(/^https/, (r) => r.abort());
    await p.goto('file://' + src + '/clipedit/stage.html');
    const cfg = { ...base, ...more }, was = { ...ED.modsOf(cfg) };
    await p.addScriptTag({ url: 'file://' + src + '/clipedit/fill.js' });
    await p.evaluate(([d, c, w]) => stage.load({ data: new Uint8Array(d), sets: {}, cfg: { ...c, ...w }, was: w, over: null, exact: true, from: 2000, to: 5000 }), [data, cfg, ED.settingsOf(was, cfg)]);
    const pic = async (mods, over, t = 2400) => { await p.evaluate(([m, o, t]) => { stage.mods(m, o); stage.frame(0); stage.frame(t); }, [mods, over, t]); const gaps = await p.evaluate(() => stage.holes && { w: stage.holes.w, h: stage.holes.h, data: [...stage.holes.data] }); const s = (await p.screenshot({ omitBackground: true })).toString('base64'); return over ? [s, gaps] : s; };
    const rec = await pic(ED.settingsOf(was, cfg), null);
    for (const [name, ch] of [['keystrokes off', { ks: false }], ['health numbers off', { hp: false }], ['reload off', { dots: false }], ['hitboxes off', { hb: false }], ['names off', { names: false }], ['bars and numbers off', { bars: false, hp: false }], ['bars off, numbers stay', { bars: false }], ['hitboxes off, rings on', { hb: false, rings: true }], ['cards off', { ks: false, xp: false, slots: false }], ['rings on', { rings: true }], ['rings on, keystrokes off', { rings: true, ks: false }]]) {
      const mods = { ...was, ...ch }, plan = ED.plan(mods, was, cfg); if (plan.how !== 'over') { ok(false, name + ': ' + plan.how); continue; }
      const want = await pic(ED.settingsOf(mods, cfg), null), [top, gaps] = await pic(plan.set, plan.over);
      const r = await p.evaluate(async ([list, gaps]) => {
        const im = await Promise.all(list.map(async (s) => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); return i; })), c = new OffscreenCanvas(1280, 720), g = c.getContext('2d', { willReadFrequently: true });
        const px = (a) => { g.clearRect(0, 0, 1280, 720); for (const i of a) g.drawImage(i, 0, 0); return g.getImageData(0, 0, 1280, 720).data; }, diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2])) > 24) n++; return n; };
        const [rec, want, top] = im; const f = new ClipFill(new OffscreenCanvas(1280, 720)); f.draw(rec, gaps && { ...gaps, data: new Uint8Array(gaps.data) });
        const out = { before: diff(px([rec]), px([want])), after: diff(px([rec, f.canvas, top]), px([want])) }; c.getContext('2d'); px([rec, f.canvas, top]); const b = await c.convertToBlob(), u = new Uint8Array(await b.arrayBuffer()); let q = ''; for (const x of u) q += String.fromCharCode(x); out.png = btoa(q); f.end(); return out;
      }, [[rec, want, top], gaps]);
      ok(r.before > 15 && r.after <= Math.max(12, r.before * 0.05), `${look}, ${name}: ${r.before} pixels to change, ${r.after} left wrong`);
      if (process.argv[2]) for (const [n, s] of [['rec', rec], ['want', want], ['top', top], ['got', r.png]]) require('fs').writeFileSync(path.join(process.argv[2], `${look}-${name}-${n}.png`.replace(/[ ,]+/g, '-')), Buffer.from(s, 'base64'));
    }
    // a card that stays is in the recording: a name that goes from behind it leaves the card alone
    let spot;      // (on the item bar there is no card: the place where it would be)
    if (look === 'plain') for (const [what, sel, bar] of [['a card that stays', '#mmks .panel', false], ['building counts as a card', 'slots', false], ['building counts on the item bar: no card there', 'slots', true]]) {
      const c2 = { ...cfg, bcLayout: bar ? 'hotbar' : 'vertical' }, load = (d) => p.evaluate(([d, c, w]) => stage.load({ data: new Uint8Array(d), sets: {}, cfg: { ...c, ...w }, was: w, over: null, exact: true, from: 2000, to: 5000 }), [d, c2, ED.settingsOf(was, c2)]);
      await load(data); await pic(ED.settingsOf(was, c2), null);
      if (!bar) spot = await p.evaluate((sel) => { const el = sel === 'slots' ? window[Symbol.for('mmc.hud')].parts.filter((m) => m.id === 'builds').map((m) => m.el) : [...document.querySelectorAll(sel)], r = el.map((n) => n.getBoundingClientRect()).sort((a, b) => b.width * b.height - a.width * a.height)[0], G = window[Symbol.for('mmc.gameData')], c = G.camera, k = G.viewport.scale; return { r: [r.left, r.top, r.width, r.height], x: (r.left + r.width / 2 - innerWidth / 2) / k + c.x, y: (r.top + r.height / 2 - innerHeight / 2) / k + c.y + 35 + 34 }; }, sel);
      // the same match with one more player, who stands there
      const seven = [O.PLAYER, 0, 7, S('Somebody behind the card'), spot.x, spot.y, 0, 100, 100, 35, 1, 0]; for (let i = 0; i < f.length;) { const each = E.EACH[f[i]], own = f.slice(i, i += each ? 3 + f[i + 2] * each : 2 + E.LEN[f[i]]); if (own[0] === O.MOVES) { own[2]++; own.push(7, spot.x, spot.y, 0); } seven.push(...own); }
      const plan = ED.plan({ ...was, names: false }, was, c2); await load([...E.pack(str, new Float32Array(seven))]);
      const [top] = await pic(plan.set, plan.over);
      const n = await p.evaluate(async ([s, [x, y, w, h]]) => { const im = new Image(); im.src = 'data:image/png;base64,' + s; await im.decode(); const g = new OffscreenCanvas(1280, 720).getContext('2d'); g.drawImage(im, 0, 0); const count = (x, y, w, h) => { const d = g.getImageData(Math.ceil(x), Math.ceil(y), Math.floor(w), Math.floor(h)).data; let n = 0; for (let i = 3; i < d.length; i += 4) n += d[i] > 0; return n; }; return { card: count(x + 1, y + 1, w - 3, h - 3), side: count(x > 640 ? x - 66 : x + w + 6, y, 60, h) }; }, [top, spot.r]);
      ok((bar ? n.card > 0 : n.card === 0) && n.side > 0, `${what}, over a name that goes: ${n.card} pixels drawn over it, ${n.side} beside it`);
    }
    // building counts put on: on the item bar where the game had it, never as a card
    if (look === 'plain') {
      const s2 = [...str], bar = f.slice(); s2.push(JSON.stringify(['bar', [0, 'rgba(0, 0, 0, 0.25)', 4, [[0, 500, 640, 66, 66], [19, 576, 640, 66, 66], [22, 652, 640, 66, 66]]]])); bar.splice(0, 0, O.RAW, 0, s2.length - 1);
      const c2 = { ...cfg, bcLayout: 'hotbar' }, off = { ...was, slots: false };
      const back = await p.evaluate(([d, c, w]) => stage.load({ data: new Uint8Array(d), sets: {}, cfg: { ...c, ...w }, was: w, over: null, exact: true, from: 2000, to: 5000 }), [[...E.pack(s2, new Float32Array(bar))], c2, ED.settingsOf(off, c2)]);
      ok(back.bar && !ED.fixed('slots', off, c2, false, back.bar) && ED.fixed('slots', was, c2, false, true) && !ED.fixed('slots', was, c2, true, true) && ED.fixed('slots', off, c2, true, false), 'the switch works where the clip knows its item bar');
      for (const [name, on] of [['on', true], ['off', false]]) {
        const plan = ED.plan({ ...off, slots: on, ks: false }, off, c2, true); await p.evaluate(([m, o]) => { stage.mods(m, o); stage.frame(0); stage.frame(2400); }, [plan.set, plan.over]);
        const got = await p.evaluate(() => ({ badges: [...document.querySelectorAll('#mmc-bc-badges span')].filter((b) => b.getClientRects().length).map((b) => [b.textContent, Math.round(b.getBoundingClientRect().right), Math.round(b.getBoundingClientRect().top)].join(' ')), card: (() => { const q = document.getElementById('mmc-builds'); return !!q && q.getClientRects().length > 0; })() }));
        ok(!got.card && (on ? got.badges.length === 2 && got.badges.every((b) => / (640|716) 642$/.test(b)) : !got.badges.length), `counts ${name}: ${got.badges.join(', ') || 'none'}; ${got.card ? 'a card' : 'no card'}`);
      }
    }
    await p.close();
  }
  ok(!errors.length, 'no errors ' + errors.slice(0, 3).join(' | '));
  await b.close(); console.log(fails ? fails + ' FAILED' : 'all passed'); process.exit(fails ? 1 : 0);
})();
