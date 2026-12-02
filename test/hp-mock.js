'use strict';
// Mock test for the "HP % on Bars" screen reader (src/visuals.js).
// Draws health bars exactly the way the game does (dark #3d3f42 box 109x17
// units, fill 100*hp units wide starting 4.5 units in, #cc5151 / #8ecc51) on a
// canvas called gameCanvas, runs the real visuals code against it and compares
// the label it shows with the true HP, frame by frame.
//
//   npx electron test/hp-mock.js [path/to/visuals.js]
const path = require('path');
const { app, BrowserWindow } = require('electron');

const file = path.resolve(process.argv.find((a) => a.endsWith('.js') && a.includes('visuals')) || path.join(__dirname, '../src/visuals.js'));
const visualsPage = require(file);

const page = `<!doctype html><html><body style="margin:0;overflow:hidden">
<canvas id="gameCanvas" style="position:fixed;inset:0;width:100%;height:100%"></canvas>
<script>
let clock = 0; performance.now = () => clock;
const game = document.getElementById('gameCanvas');
game.width = innerWidth; game.height = innerHeight;
const ctx = game.getContext('2d');
const U = Math.max(innerWidth / 1920, innerHeight / (1080 * 1.15), Math.sqrt(innerWidth * innerHeight / (1920 * 1080)));
const rr = (x, y, w, h, r) => { if (w <= 0 || h <= 0) return; r = Math.min(r, w / 2, h / 2); ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
// bar centred at (cx, top) in screen px
function bar(cx, top, hp, col) {
  if (hp <= 0) return;
  ctx.save(); ctx.translate(cx, top); ctx.scale(U, U);
  ctx.fillStyle = '#3d3f42'; rr(-54.5, 0, 109, 17, 8);
  ctx.fillStyle = col === 'red' ? '#cc5151' : '#8ecc51'; rr(-50, 4.5, 100 * hp, 8, 7);
  ctx.restore();
}
function player(cx, cy, hp, col, extras) {
  ctx.fillStyle = '#bf8f54'; ctx.beginPath(); ctx.arc(cx, cy, 35 * U, 0, 7); ctx.fill();
  bar(cx, cy + 69 * U, hp, col);
}
window.frame = (t, s) => {
  clock = t;
  ctx.fillStyle = '#768f5a'; ctx.fillRect(0, 0, game.width, game.height);
  for (const o of s.objs || []) { ctx.fillStyle = o.c; ctx.strokeStyle = '#525252'; ctx.lineWidth = 5.5 * U; ctx.beginPath(); ctx.arc(o.x, o.y, o.r * U, 0, 7); ctx.fill(); ctx.stroke(); }
  for (const p of s.players) player(p.x, p.y, p.hp, p.col);
  for (const tx of s.texts || []) { ctx.font = 'bold ' + Math.round(50 * U) + 'px Arial'; ctx.fillStyle = tx.c; ctx.textAlign = 'center'; ctx.strokeStyle = '#3d3f42'; ctx.lineWidth = 8 * U; ctx.strokeText(tx.s, tx.x, tx.y); ctx.fillText(tx.s, tx.x, tx.y); }
  window[Symbol.for('mmc.afterFrame')]();
  return (window[Symbol.for('mmc.hpLabels')] || []).filter((l) => l.vis !== false && l.shown != null);
};
window.U = U;
</script></body></html>`;

// ---- scenarios: list of frames, ~8.5 ms apart (one HP read per frame) ----
function scenarios(W, H, U) {
  const cx = W / 2, cy = H / 2, out = {};
  const me = (hp = 1) => ({ x: cx, y: cy, hp, col: 'green' });
  // 1. Plain big drops on a still enemy: 100 -> 30 -> 5 -> dead.
  out['big drops, still target'] = Array.from({ length: 40 }, (_, i) => {
    const hp = i < 10 ? 1 : i < 20 ? 0.3 : i < 30 ? 0.05 : 0;
    return { players: [me(), { x: cx + 160 * U, y: cy, hp, col: 'red' }] };
  });
  // 2. Spike kill: you hit them (knockback), they slide into a spike next to
  //    you, HP 100 -> 55 -> 12 -> dead. Bars side by side, red spike detail.
  out['spike kill (knockback + spike)'] = Array.from({ length: 40 }, (_, i) => {
    const hp = i < 8 ? 1 : i < 16 ? 0.55 : i < 26 ? 0.12 : 0;
    const vx = i < 8 ? 0 : Math.max(0, 16 - (i - 8)) * 3;   // knocked back fast, then slows
    let x = cx + 120 * U; for (let k = 8; k < i; k++) x += Math.max(0, 16 - (k - 8)) * 3 * U;
    return { players: [me(0.8), { x, y: cy + (i > 8 ? 10 * U : 0), hp, col: 'red' }],
      objs: [{ x: cx + 300 * U, y: cy + 75 * U, r: 45, c: '#a8a8a8' }, { x: cx + 330 * U, y: cy + 76 * U, r: 9, c: '#cc5151' }, { x: cx + 270 * U, y: cy + 60 * U, r: 4, c: '#cc5151' }] };
  });
  // 3. Red detail (hat/weapon/apple) on the same row as the bar, outside it.
  out['red detail beside bar'] = Array.from({ length: 30 }, (_, i) => {
    const ex = cx - 200 * U;
    return { players: [me(), { x: ex, y: cy, hp: i < 10 ? 0.7 : 0.25, col: 'red' }],
      objs: [{ x: ex + 95 * U, y: cy + 77 * U, r: 10, c: '#d04848' }, { x: ex - 95 * U, y: cy + 77 * U, r: 8, c: '#cc5151' }] };
  });
  // 4. Fast-moving target (both of you running, ~25 units a frame).
  out['fast moving target'] = Array.from({ length: 40 }, (_, i) => ({
    players: [me(), { x: cx - 400 * U + i * 25 * U, y: cy - 150 * U + i * 6 * U, hp: i < 20 ? 0.9 : 0.4, col: 'red' }] }));
  // 5. Your own bar while green heal numbers float past it.
  out['own bar + green heal text'] = Array.from({ length: 30 }, (_, i) => ({
    players: [me(i < 10 ? 0.45 : 0.65)],
    texts: [{ s: '20', x: cx + 10 * U, y: cy + 20 * U - i * 3 * U, c: '#8ecc51' }, { s: '35', x: cx + 40 * U, y: cy - 10 * U - i * 3 * U, c: '#8ecc51' }] }));
  return out;
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  const win = new BrowserWindow({ width: 1280, height: 720, show: false, webPreferences: { offscreen: true } });
  await win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(page));
  await win.webContents.executeJavaScript(`(${visualsPage.toString()})(${JSON.stringify({ showHpOnBars: true, hpMode: 'percent', hpScanEvery: 1, hpLabelOffset: 18 })}); 1`);
  await new Promise((r) => setTimeout(r, 300));
  const [W, H, U] = await win.webContents.executeJavaScript('[innerWidth, innerHeight, U]');
  let t = 1000, total = 0;
  console.log('visuals file:', path.relative(process.cwd(), file), ` (${W}x${H}, ${U.toFixed(3)} px/unit)`);
  for (const [name, frames] of Object.entries(scenarios(W, H, U))) {
    t += 2000;   // fresh start: earlier labels time out
    await win.webContents.executeJavaScript(`frame(${t}, {players: []}); frame(${t + 9}, {players: []}); frame(${t + 18}, {players: []}); 1`);
    let wrong = 0, ghost = 0, lagMax = 0, lag = 0;
    const rows = [];
    for (let i = 0; i < frames.length; i++) {
      t += 8.5;
      const s = frames[i];
      const labels = await win.webContents.executeJavaScript(`frame(${t}, ${JSON.stringify(s)})`);
      const tgt = s.players.find((p) => p.col === 'red') || s.players[0];
      const truth = Math.round(Math.max(0, tgt.hp) * 100);
      const want = tgt.col === 'red' ? 2 : 1;
      const mine = labels.filter((l) => l.col === want);
      const got = mine.length ? mine.map((l) => l.shown) : [];
      // a label on a dead target, or extra labels, are ghosts
      let ok;
      if (truth === 0) { ok = got.length === 0; if (!ok) ghost++; }
      else ok = got.length === 1 && Math.abs(got[0] - truth) <= 1;
      if (got.length > 1) ghost++;
      if (!ok) { lag++; wrong++; } else { lagMax = Math.max(lagMax, lag); lag = 0; }
      rows.push(`${truth}${ok ? '' : '→' + (got.length ? got.join('/') : '-')}`);
    }
    lagMax = Math.max(lagMax, lag);
    total += wrong;
    console.log(`\n${name}: ${wrong}/${frames.length} frames wrong, longest wrong streak ${lagMax}, ghost labels ${ghost}`);
    console.log('  ' + rows.join(' '));
  }
  console.log(`\nTOTAL wrong frames: ${total}`);
  app.quit();
});
