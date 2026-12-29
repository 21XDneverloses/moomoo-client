// Dev-only: does a page that never rests get slower over time? Hidden window, own data folder, main menu only
// (hidden with CSS so the match cap applies; no player joins). CLIENT=. node_modules/.bin/electron test/drift-live.js
const fs = require('fs'), os = require('os'), path = require('path');
const R = path.resolve(process.env.CLIENT), BURN = +process.env.BURN || 0, SECS = +process.env.SECS || 240, NAME = process.env.NAME || 'run';
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'mmc-drift-'));
fs.writeFileSync(data + '/config.json', JSON.stringify(Object.assign({ configVersion: 7, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, bgCap: 0, hiddenCap: 0 }, JSON.parse(process.env.CFG || '{}'))));
process.env.MMC_USER_DATA = data; process.env.MMC_INPUT_TEST = '1';
const { app } = require('electron');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function trace(wc) {
  const dbg = wc.debugger, ev = []; try { if (!dbg.isAttached()) dbg.attach('1.3'); } catch (e) { /* attached */ }
  let done; const ended = new Promise((r) => { done = r; });
  const on = (_e, m, p) => { if (m === 'Tracing.dataCollected') for (const x of p.value) ev.push(x); else if (m === 'Tracing.tracingComplete') done(); };
  dbg.on('message', on);
  await dbg.sendCommand('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['toplevel', 'blink', 'cc', 'devtools.timeline', 'disabled-by-default-devtools.timeline', 'v8', 'gpu', 'loading'] } });
  await wait(1000); await dbg.sendCommand('Tracing.end'); await ended; dbg.off('message', on);
  const pid = wc.getOSProcessId(); { const u = {}; for (const e of ev) if (e.name === 'ResourceSendRequest') { const x = e.args.data, k = String(x.url).slice(0, 90) + ' ' + (x.resourceType || '') + ' ' + JSON.stringify((x.stackTrace || x.initiator || [])).slice(0, 260); u[k] = (u[k] || 0) + 1; } console.log('DRIFT requests', JSON.stringify(Object.entries(u).sort((a, b) => b[1] - a[1]).slice(0, 5))); }
  const main = ev.find((e) => e.pid === pid && e.name === 'thread_name' && e.args.name === 'CrRendererMain');
  const X = ev.filter((e) => e.pid === pid && main && e.tid === main.tid && e.ph === 'X').sort((a, b) => a.ts - b.ts || b.dur - a.dur);
  const self = {}, stack = [];
  for (const e of X) { while (stack.length && stack[stack.length - 1].end <= e.ts) stack.pop(); const d = e.dur || 0; if (stack.length) self[stack[stack.length - 1].name].ms -= d / 1000; const s = self[e.name] || (self[e.name] = { ms: 0, n: 0 }); s.ms += d / 1000; s.n++; stack.push({ name: e.name, end: e.ts + d }); }
  return Object.entries(self).sort((a, b) => b[1].ms - a[1].ms).slice(0, 14).map(([k, v]) => `${k}:${v.ms.toFixed(0)}ms/${v.n}`).join(' | ');
}
async function run(getWin) {
  await wait(9000);
  const wc = getWin().webContents, js = (c) => wc.executeJavaScript(c, true);
  await js(`(()=>{const s=document.createElement('style');s.textContent='#mainMenu{display:none!important}';document.head.append(s);
    window.D={t:0,f:0,idle:0,idleOn:0};const n=()=>{D.t++;requestAnimationFrame(n)};requestAnimationFrame(n);
    (function r(){requestIdleCallback(()=>{D.idle++;setTimeout(r,5)})})();
    window[Symbol.for('mmc.frameHooks')].add(()=>{D.f++;const a=performance.now();while(performance.now()-a<${BURN});});
    ${process.env.PRE || ''};return 1})()`);
  await wait(3000);
  console.log('DRIFT', NAME, 'url', wc.getURL(), 'first trace', await trace(wc));
  let p = await js('Object.assign({at:performance.now()},D)');
  for (let k = 0; k < SECS / 15; k++) {
    await wait(15000);
    const d = await js(`({at:performance.now(),...D,els:document.getElementsByTagName('*').length,ifr:[...document.querySelectorAll('iframe')].map(f=>f.src.slice(0,50)),turn:document.querySelectorAll('[id*=turnstile],[name*=turnstile]').length})`);
    const s = (d.at - p.at) / 1000;
    console.log('DRIFT', NAME, Math.round(d.at / 1000) + 's', 'frames/s', ((d.f - p.f) / s).toFixed(0), 'ticks/s', ((d.t - p.t) / s).toFixed(0), 'ms/tick', (1000 * s / Math.max(1, d.t - p.t)).toFixed(3), 'idle/s', ((d.idle - p.idle) / s).toFixed(1), 'els', d.els, 'turn', d.turn, JSON.stringify(d.ifr));
    p = d;
  }
  console.log('DRIFT', NAME, 'last trace', await trace(wc));
  app.exit(0);
}
const spot = require.resolve(R + '/test/input-test.js');
require.cache[spot] = { id: spot, filename: spot, loaded: true, exports: (getWin) => run(getWin).catch((e) => { console.log('DRIFT error', e.stack); app.exit(1); }) };
require(R + '/src/main.js');
