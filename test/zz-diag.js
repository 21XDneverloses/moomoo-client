'use strict';
// Mouse buttons and Tab as controls, in the whole client with trusted input:
//   xvfb-run -a npx electron --no-sandbox test/zz-diag.js [out-dir]
// The page has the game's own key list and input rules (2026-12 live version).
const path = require('path'), fs = require('fs'), os = require('os');
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'mousekeys-app-'));
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js'));
process.env.MMC_USER_DATA = data;
const own = process.env.DIAG_CONFIG ? JSON.parse(fs.readFileSync(process.env.DIAG_CONFIG, 'utf8').replace(/^\uFEFF/, '')) : {};
fs.writeFileSync(path.join(data, 'config.json'), JSON.stringify({ configVersion: 7, fpsCap: 144, ...own, showLauncher: false, autoUpdate: false, discordPresence: false, showOnlineCount: false, blockAds: false, ...JSON.parse(process.env.DIAG_SET || '{}') }));
function GAME() {
  const list = [['moveUp', 87], ['attack', 32], ['autoGather', 69], ['food', 81], ['kind_spikes', 0], ['menu_store', 66]], refused = { 13: 1, 27: 1, 9: 1, 91: 1, 92: 1, 93: 1 };
  const nm = (e) => (e === 0 ? 'None' : e >= 48 && e <= 90 ? String.fromCharCode(e) : e >= 112 && e <= 123 ? 'F' + (e - 111) : 'Key ' + e);
  const saved = JSON.parse(localStorage.getItem('moo_keybinds') || '{}'), B = {}; list.forEach(([id, k]) => { B[id] = typeof saved[id] === 'number' ? saved[id] : k; });
  const box = document.getElementById('keybindHolder'), log = window.__log = []; let wait = null;
  const draw = () => { box.innerHTML = ''; list.forEach(([id]) => { const r = document.createElement('div'); r.className = 'keybindRow'; r.innerHTML = '<span>' + id + '</span>'; const b = document.createElement('div');
    b.className = 'keybindBtn' + (wait === id ? ' capturing' : ''); b.dataset.id = id; b.textContent = wait === id ? 'Press a key' : nm(B[id]); b.onclick = () => { wait = wait === id ? null : id; draw(); }; r.append(b); box.append(r); }); };
  const T = (f) => (e) => { if (e.isTrusted) f(e); else log.push('UNTRUSTED ' + e.type); };
  addEventListener('keydown', T((e) => { if (!wait) return; const t = e.which; e.preventDefault(); e.stopImmediatePropagation(); if (t === 27) wait = null; else if (t && !refused[t]) { for (const k in B) if (B[k] === t) B[k] = 0; B[wait] = t; wait = null; localStorage.setItem('moo_keybinds', JSON.stringify(B)); } draw(); }), true);
  const typing = () => /^(INPUT|TEXTAREA)$/.test(document.activeElement.tagName), dn = {}; let A = 0, mouse = false, key = false;
  const att = () => log.push(A ? 'HIT' : 'stop');
  addEventListener('keydown', T((e) => { const t = e.which; if (typing() || dn[t]) return; dn[t] = 1; const a = Object.keys(B).find((k) => B[k] === t); if (a === 'attack') { key = true; A = 1; att(); } else if (a) log.push(a); }));
  addEventListener('keyup', T((e) => { const t = e.which; if (!dn[t]) return; dn[t] = 0; const a = Object.keys(B).find((k) => B[k] === t); if (a === 'attack') { key = false; if (!mouse) { A = 0; att(); } } else if (a) log.push('-' + a); }));
  const g = document.getElementById('touch-controls-fullscreen');
  g.addEventListener('mousedown', T(() => { mouse = true; A = 1; att(); })); g.addEventListener('mouseup', T((e) => { if (!e.buttons) { mouse = false; if (!key && A) { A = 0; att(); } } }));
  draw();
}
const page = path.join(data, 'index.html');
fs.writeFileSync(page, require('./lighting/game').html({}).replace('</body>', `<div id="touch-controls-fullscreen" style="position:fixed;inset:0"></div><input id="chat" style="position:fixed;left:0;top:0;width:60px"><div id="keybindHolder" style="position:fixed;right:0;top:0;width:260px;background:#fff"></div><style>.keybindBtn{display:inline-block;min-width:60px;padding:4px 8px;margin:3px;background:#ccc}</style><script>(${GAME})()</script></body>`));
process.env.MMC_URL = 'file://' + page;
const { app, BrowserWindow, ipcMain } = require('electron');
if(process.env.NODEFER) app.commandLine.appendSwitch('disable-features','DeferRendererTasksAfterInput');
if (process.platform === 'linux') { app.commandLine.appendSwitch('use-angle', 'swiftshader'); app.commandLine.appendSwitch('enable-unsafe-swiftshader'); app.commandLine.appendSwitch('ignore-gpu-blocklist'); }
app.on('window-all-closed', () => {});
require('../src/main.js');
let fails = 0;
const ok = (c, m) => { console.log((c ? 'ok   ' : 'FAIL ') + m); if (!c) fails++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const game = () => BrowserWindow.getAllWindows().find((w) => /mousekeys-app-.*index\.html/.test(w.webContents.getURL()));
const settings = () => { const e = {}; ipcMain.emit('mmc:settings', e); return e.returnValue; };
setTimeout(() => { console.log('FAIL time limit'); app.exit(1); }, 120000);
const cdp = (m, p) => { const d = game().webContents.debugger; if (!d.isAttached()) d.attach('1.3'); return d.sendCommand(m, p); };
let root;
async function inMenu(fn) { const r = await cdp('Runtime.callFunctionOn', { objectId: root, functionDeclaration: `function(){return (${fn})(this)}`, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 400)); return r.result.value; }
async function main() {
  for (let i = 0; i < 100 && (!game() || game().webContents.isLoading()); i++) await sleep(100);
  const wc = game().webContents, errors = []; game().setContentSize(1280, 720); await sleep(1500);
  wc.on('console-message', (e) => { if (e.level === 'error' && !/ERR_|Failed to load|Content-Security|Electron Security/i.test(e.message)) errors.push(e.message); });
  const js = (s) => wc.executeJavaScript(s), BITS = { left: 1, right: 2, middle: 4, back: 8, forward: 16 };
  let bits = 0, at = [500, 400];
  const mouse = async (type, b) => { if (type === 'mousePressed') bits |= BITS[b]; else if (b) bits &= ~BITS[b]; await cdp('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: b || 'none', buttons: bits, clickCount: 1 }); await sleep(40); };
  const down = (b) => mouse('mousePressed', b), up = (b) => mouse('mouseReleased', b);
  const go = async (p) => { at = p; await mouse('mouseMoved'); };
  const take = async () => { await sleep(60); return js('__log.splice(0).join(" ")'); };
  const tap = async (k) => { wc.sendInputEvent({ type: 'keyDown', keyCode: k }); await sleep(40); wc.sendInputEvent({ type: 'keyUp', keyCode: k }); await sleep(60); };
  const btn = async (id) => JSON.parse(await js(`(()=>{const b=document.querySelector('[data-id=${id}]').getBoundingClientRect();return JSON.stringify([b.x+b.width/2,b.y+b.height/2])})()`));
  const text = (id) => js(`document.querySelector('[data-id=${id}]').textContent`);
  const wait = async (id) => { await go(await btn(id)); await down('left'); await up('left'); };
  const GAMEAREA = [500, 400];

  if (process.platform === 'linux') { game().setContentSize(400,300); await js('window.drawGame=()=>{};1'); }
  game().focus();
  await js("localStorage.setItem('moo_keybinds',JSON.stringify({menu_store:135}));1");
  await js(`const sh=document.createElement('div');sh.id='storeMenu';sh.style.cssText='position:fixed;left:50px;top:20px;width:420px;height:400px;display:none';const ho=document.createElement('div');ho.id='storeHolder';ho.style.cssText='height:380px;width:400px;overflow-y:auto;background:#0008;color:#fff';sh.append(ho);document.body.append(sh);
   const pic=(n)=>{const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle='hsl('+n*7+',70%,50%)';x.arc(128,128,100,0,7);x.fill();return c.toDataURL()};const PICS=Array.from({length:45},(_,n)=>pic(n));
   const fill=()=>{ho.innerHTML='';PICS.forEach((p,n)=>{const d=document.createElement('div');d.className='storeItem';d.innerHTML='<img class="hatPreview" style="width:45px;height:45px"><span>Hat '+n+'</span><div class="joinAlBtn" style="float:right">Equip</div>';d.firstChild.src=p;ho.append(d)})};
   window.__n=0;const G=Element.prototype.getBoundingClientRect;Element.prototype.getBoundingClientRect=function(){__n++;return G.call(this)};window.__in=[];window.__f=[];window.__lo=[];
   addEventListener('keydown',(e)=>{if(e.which===135||e.which===66){const o=sh.style.display==='none';if(o)fill();sh.style.display=o?'block':'none';}__in.push([e.which,performance.now()])},true);
   addEventListener('pointerdown',(e)=>{__in.push(['m'+e.button,performance.now()])},true);
   const mc=new MessageChannel();window.__t=[];mc.port1.onmessage=()=>{__t.push(performance.now());setTimeout(()=>mc.port2.postMessage(0),2)};mc.port2.postMessage(0);
   const r=()=>{__f.push(performance.now());requestAnimationFrame(r)};requestAnimationFrame(r);
   new PerformanceObserver((l)=>{for(const e of l.getEntries())__lo.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({type:'long-animation-frame'});1`);
  await sleep(1500);
  const run = async (name, fn) => { await js('__n=0;__in.length=__f.length=__t.length=__lo.length=0;1'); for(let i=0;i<10;i++){ await fn(); await sleep(190+i*7);} await sleep(200);
    const r = JSON.parse(await js(`(()=>{const g=(a)=>__in.filter((x,i)=>!i||x[1]-__in[i-1][1]>40).map(([n,t])=>{let m=0;for(let i=1;i<a.length;i++)if(a[i]>t-5&&a[i-1]<t+120)m=Math.max(m,a[i]-a[i-1]);return Math.round(m)});return JSON.stringify({frameGap:g(__f),taskGap:g(__t),n:__n,frames:__f.length,loaf:__lo.map(x=>x[1])})})()`));
    const S=(a)=>{a=a.filter(Number.isFinite).sort((x,y)=>x-y);return 'med '+a[a.length>>1]+' max '+a[a.length-1]+' >=90: '+a.filter(x=>x>=90).length+'/'+a.length}; console.log('DIAG', process.env.NODEFER?'nodefer':'default', name, 'frameGap '+S(r.frameGap)+' | taskGap '+S(r.taskGap)+' | measures '+r.n+' | frames '+r.frames+' | loaf '+S(r.loaf)); };
  await go([200,250]);
  const { contentTracing } = require('electron');
  await run('idle-move', async()=>{ await mouse('mouseMoved'); });
  await run('key-B', async()=>{ for(const type of ['rawKeyDown','keyUp']){ await cdp('Input.dispatchKeyEvent',{type,code:'KeyB',key:'b',windowsVirtualKeyCode:66}); await sleep(40);} });
  await run('mouse-bound', async()=>{ await down('forward'); await up('forward'); });
  await run('key-B2', async()=>{ for(const type of ['rawKeyDown','keyUp']){ await cdp('Input.dispatchKeyEvent',{type,code:'KeyB',key:'b',windowsVirtualKeyCode:66}); await sleep(40);} });
  await run('mouse-bound2', async()=>{ await down('forward'); await up('forward'); });
  await run('mouse-left', async()=>{ await down('left'); await up('left'); });
  if (process.env.DIAG_TRACE) {
    const ev = []; let fin; const ended = new Promise((r) => { fin = r; });
    wc.debugger.on('message', (_e, m, p) => { if (m === 'Tracing.dataCollected') ev.push(...p.value); if (m === 'Tracing.tracingComplete') fin(); });
    await cdp('Tracing.start', { transferMode: 'ReportEvents', traceConfig: { includedCategories: ['toplevel', 'blink', 'cc', 'viz', 'gpu', 'input', 'renderer.scheduler', 'disabled-by-default-renderer.scheduler', 'scheduler', 'sequence_manager', 'devtools.timeline', 'mojom', 'ipc'], excludedCategories: ['*'] } });
    await run('mouse-bound-trace', async()=>{ await down('forward'); await up('forward'); });
    await cdp('Tracing.end'); await ended; const tn = {};
    for (const e of ev) if (e.name === 'thread_name') tn[e.pid + ':' + e.tid] = e.args.name;
    const rp = wc.getOSProcessId(), fr = ev.filter((e) => e.pid === rp && e.name === 'PageAnimator::serviceScriptedAnimations').map((e) => e.ts).sort((a, b) => a - b);
    const gaps = fr.slice(1).map((t, i) => [t - fr[i], fr[i], t]).sort((a, b) => b[0] - a[0]).slice(0, 4);
    for (const [g, from, to] of gaps) { console.log('DIAG gap ' + (g / 1000).toFixed(0) + 'ms');
      const sum = new Map(); for (const e of ev) { const end = e.ts + (e.dur || 0); if (e.ph === 'M' || end < from || e.ts > to) continue; const k = (e.pid === rp ? 'R/' : 'P' + e.pid + '/') + (tn[e.pid + ':' + e.tid] || e.tid) + ' ' + e.name + (e.ph === 'X' ? '' : '(' + e.ph + ')'); const o = sum.get(k) || { ms: 0, n: 0, max: 0 }; const d = Math.max(0, Math.min(end, to) - Math.max(e.ts, from)) / 1000; o.ms += d; o.n++; o.max = Math.max(o.max, d); sum.set(k, o); }
      console.log([...sum].sort((a, b) => b[1].max - a[1].max).slice(0, 25).map(([k, o]) => 'DIAG    ' + k + ' max=' + o.max.toFixed(1) + ' n=' + o.n).join('\n')); }
  }
  app.exit(0);}
app.whenReady().then(() => main().catch((e) => { console.log('FAIL ' + (e.stack || e)); app.exit(1); }));
