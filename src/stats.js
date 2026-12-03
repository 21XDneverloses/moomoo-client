'use strict';
// Stats box (resource monitor), run in the game page. Off by default; the
// "Stats Box" setting or F3 shows it. It only reads numbers the client already
// keeps (frame pacer, input record, network counter from outside the page,
// and CPU / memory from the app) and repaints 2 times a second on a timer:
// no loop of its own, nothing sent to the game. Drag it anywhere; the place is
// remembered.
module.exports = function statsBox(initial) {
  'use strict';
  const cfg = Object.assign({}, initial);
  const STATS = () => window[Symbol.for('mmc.stats')] || {};
  let sys = null;
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data) return;
    if (e.data.__mmc === 'cfg') { cfg[e.data.key] = e.data.value; paint(); }
    else if (e.data.__mmc === 'sys') sys = e.data.sys;
  });

  let box = null, rows = null, timer = 0;
  const ROWS = [
    ['statsFrame', ['fps', 'frame', 'task']],
    ['statsInput', ['input', 'auto']],
    ['statsNet', ['net']],
    ['statsCpu', ['cpu', 'gpu', 'sys']],
    ['statsMem', ['mem']],
    ['statsPower', ['power']],
  ];
  function build() {
    box = document.createElement('div');
    box.id = 'mmc-stats';
    box.style.cssText = 'position:fixed;z-index:2147483641;left:12px;top:60px;min-width:230px;padding:7px 10px 8px;border-radius:8px;' +
      'background:rgba(10,12,14,.78);color:#e8f0e8;font:12px/1.45 ui-monospace,Menlo,Consolas,monospace;cursor:move;user-select:none;' +
      'pointer-events:auto;white-space:pre;box-shadow:0 3px 0 rgba(0,0,0,.25)';
    const head = document.createElement('div');
    head.textContent = 'STATS  ·  F3';
    head.style.cssText = 'font-weight:700;color:#8fe08f;margin-bottom:3px;letter-spacing:.04em';
    box.appendChild(head);
    rows = {};
    for (const [, ids] of ROWS) for (const id of ids) { const d = document.createElement('div'); rows[id] = d; box.appendChild(d); }
    try {
      const p = JSON.parse(localStorage.getItem('mmc_stats_pos') || 'null');
      if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) { box.style.left = p.x + 'px'; box.style.top = p.y + 'px'; }
    } catch (e) { /* default place */ }
    // Dragging (the box only; nothing reaches the game while dragging it).
    box.addEventListener('pointerdown', (e) => {
      e.stopPropagation(); e.preventDefault();
      const r = box.getBoundingClientRect(), ox = e.clientX - r.left, oy = e.clientY - r.top;
      box.setPointerCapture(e.pointerId);
      const mv = (ev) => {
        const x = Math.max(0, Math.min(innerWidth - 40, ev.clientX - ox)), y = Math.max(0, Math.min(innerHeight - 20, ev.clientY - oy));
        box.style.left = x + 'px'; box.style.top = y + 'px';
      };
      const up = () => {
        box.removeEventListener('pointermove', mv); box.removeEventListener('pointerup', up); box.removeEventListener('pointercancel', up);
        try { localStorage.setItem('mmc_stats_pos', JSON.stringify({ x: parseInt(box.style.left, 10), y: parseInt(box.style.top, 10) })); } catch (e) { /* ignore */ }
      };
      box.addEventListener('pointermove', mv); box.addEventListener('pointerup', up); box.addEventListener('pointercancel', up);
    });
    for (const t of ['mousedown', 'mouseup', 'click', 'contextmenu']) box.addEventListener(t, (e) => e.stopPropagation());
    document.body.appendChild(box);
  }

  const n = (v, d = 0) => (v == null || !Number.isFinite(Number(v)) ? '–' : Number(v).toFixed(d));
  const text = (id, v) => { const d = rows[id]; if (d.textContent !== v) d.textContent = v; };
  function paint() {
    const on = !!cfg.statsBox && !cfg.plainMode;
    if (!on) {
      if (box) box.style.display = 'none';
      if (timer) { clearInterval(timer); timer = 0; }
      return;
    }
    if (!document.body) return;
    if (!box) build();
    box.style.display = '';
    // Repaint twice a second at background priority (after input and the game).
    if (!timer) timer = setInterval(() => { if (window.scheduler && scheduler.postTask) scheduler.postTask(paint, { priority: 'background' }); else paint(); }, 500);
    const s = STATS(), y = sys || {};
    for (const [key, ids] of ROWS) for (const id of ids) rows[id].style.display = cfg[key] === false ? 'none' : '';
    const capText = s.cap > 0 ? s.cap + (s.paced && s.pace < s.cap ? ' (guard ' + s.pace + ')' : '') : 'No Limit (auto ' + n(s.pace) + ')';
    text('fps', `FPS      ${n(s.fps)}   cap ${capText}`);
    text('frame', `Frame    ${n(s.frameMs, 2)} ms`);
    text('task', `Longest  task ${n(s.longMax)} ms · wait ${n(s.taskMax)} ms`);
    text('input', `Input    ${n(s.moves)} moves/s · held ${s.held ? 'yes' : 'no'}${s.coalesced ? ' · batched ' + s.coalesced : ''}`);
    text('auto', `Auto     yield L${n(s.yieldLvl)} · batch L${n(s.batchLvl)}${s.autoWhy ? ' (' + s.autoWhy + ')' : ''} · floor ${n(s.refresh)} Hz`);
    text('net', `Net      ping ${s.ping == null ? '–' : s.ping} ms · ${n(s.ups)} upd/s`);
    text('cpu', `CPU app  ${n(y.appCores, 2)} cores (${n(y.appPct)}%) · page ${n(y.pageCores, 2)}`);
    text('gpu', `CPU gpu  ${n(y.gpuCores, 2)} cores`);
    text('sys', `CPU all  ${n(y.sysPct)}% of ${n(y.cores)} cores`);
    text('mem', `Memory   app ${n(y.appMB)} MB · free ${n(y.freeMB)} / ${n(y.totalMB)} MB`);
    text('power', `Power    ${y.power || '–'}`);
  }

  window.addEventListener('keydown', (e) => {
    if (e.key !== 'F3' && e.code !== 'F3') return;
    if (e.target && e.target.closest && e.target.closest('input,textarea,[contenteditable="true"]')) return;
    e.preventDefault();
    cfg.statsBox = !cfg.statsBox;
    window.postMessage({ __mmc: 'set', key: 'statsBox', value: cfg.statsBox }, '*');
    paint();
  }, true);
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', paint, { once: true }); else paint();
};
