'use strict';
// Killclipper's clean video (preload's own world): the game's picture without
// names, health bars or anything the client draws, for "Mod Choices in Clips".
// The normal clip has the mods in the picture, and what one covered can't be
// brought back; from this one the clip editor builds the clip with any mods.
//
// The game calls window.__mmcClean(renderer) once a frame, after the world and
// before the first name (bundle-patch.js, `clean`). While the recorder wants
// it, the canvas is copied there on the graphics card, at most FPS times a
// second, and the card's video encoder packs it. The packed frames go straight
// to the recorder window (recorder.js). It only reads the canvas.
const { codecs, autoMbps } = require('./plan');
const FPS = 60, KEY_MS = 1000, QUEUE_MAX = 8;
const SLOW_MS = 1.5, SLOW_N = 120;      // copying takes this long on average over so many frames, twice in a row: half the rate, then off

// In the game's world: is a copy due, and has the renderer drawn everything up to here?
function hook(take) {
  let gap = 0, next = 0;
  window.__mmcClean = null;
  const fn = (r) => {
    const now = performance.now();
    if (now < next - gap / 8) return;
    next = now > next + gap ? now + gap : next + gap;
    try { r.endFrame(); take(); } catch (e) { window.__mmcClean = null; }
  };
  return (fps) => { gap = fps ? 1000 / fps : 0; next = 0; window.__mmcClean = fps ? fn : null; };
}

module.exports = function killclipperClean(ipcRenderer, contextBridge) {
  let run = null, setFps = null;
  const log = (r, text) => { try { r.port.postMessage({ log: text }); } catch (e) { /* closed */ } };

  // The frame's size: the canvas's own even size (encoders refuse odd ones), or the
  // clip's when that is really smaller.
  const sizeFor = (r, cv) => (cv.width > r.w + 4 || cv.height > r.h + 4
    ? { w: r.w, h: r.h, scale: true } : { w: cv.width & ~1, h: cv.height & ~1, scale: false });

  async function openEncoder(r, s) {
    r.opening = true;
    let conf = null;
    for (const codec of codecs(r.codec, s.w, s.h, FPS)) {
      const hevc = codec.startsWith('hvc1');
      const c = { codec, width: s.w, height: s.h, framerate: FPS, bitrate: Math.round(autoMbps(s.w, s.h, FPS, hevc) * 1e6), bitrateMode: 'variable', latencyMode: 'realtime',
        hardwareAcceleration: r.soft ? 'no-preference' : 'prefer-hardware', ...(hevc ? { hevc: { format: 'hevc' } } : { avc: { format: 'avc' } }) };
      if (r.fails.has(codec.slice(0, 4))) continue;
      try { if ((await VideoEncoder.isConfigSupported(c)).supported) { conf = c; break; } } catch (e) { /* the next one */ }
    }
    if (run !== r) return;
    r.opening = false;
    if (!conf) { log(r, 'off: no encoder left for a second video'); stop(r); return; }
    if (r.enc) shut(r.enc);
    r.size = s; r.key = -Infinity;
    r.canvas = s.scale ? new OffscreenCanvas(s.w, s.h) : null;
    r.ctx = r.canvas && r.canvas.getContext('2d', { alpha: false, desynchronized: true });
    const enc = r.enc = new VideoEncoder({
      output: (k, m) => {
        const d = m && m.decoderConfig;
        if (d && d.description) {
          const b = ArrayBuffer.isView(d.description) ? d.description.buffer.slice(d.description.byteOffset, d.description.byteOffset + d.description.byteLength) : d.description.slice(0);
          r.port.postMessage({ track: { codec: d.codec.slice(0, 4) === 'avc1' ? 'avc1' : 'hvc1', width: s.w, height: s.h, description: b } });
        }
        const data = new ArrayBuffer(k.byteLength);
        k.copyTo(data);
        r.port.postMessage({ ts: k.timestamp, key: k.type === 'key', data }, [data]);
      },
      error: (e) => {
        if (r.enc !== enc) return;
        log(r, `encoder error ${conf.codec} ${e && e.message}`);
        r.fails.add(conf.codec.slice(0, 4)); r.enc = null; r.size = null;       // the next frame opens the next format
      } });
    enc.configure(conf);
    log(r, `recording ${conf.codec} ${s.w}x${s.h} up to ${FPS}fps ${conf.bitrate / 1e6}Mbps`);
  }
  // What is still in the encoder is sent first.
  const shut = (enc) => { if (enc.state !== 'configured') return; const off = () => { try { enc.close(); } catch (e) { /* closed */ } }; enc.flush().then(off, off); };

  function take() {
    const r = run, cv = r && document.getElementById('gameCanvas');
    if (r) r.asked = true;
    if (!cv || cv.width < 320 || cv.height < 200 || r.opening) return;
    const s = sizeFor(r, cv);
    if (!r.enc || !r.size || r.size.w !== s.w || r.size.h !== s.h) { openEncoder(r, s).catch((e) => { log(r, 'off: ' + e.message); if (run === r) stop(r); }); return; }
    if (r.enc.state !== 'configured') return;
    if (r.enc.encodeQueueSize > QUEUE_MAX) { r.drop++; return; }
    const t = performance.now(), more = { timestamp: Math.round((r.base + t) * 1000), alpha: 'discard' };
    let f;
    if (s.scale) { r.ctx.drawImage(cv, 0, 0, s.w, s.h); f = new VideoFrame(r.canvas, more); }
    else f = new VideoFrame(cv, { ...more, visibleRect: { x: 0, y: 0, width: s.w, height: s.h } });
    const keyFrame = t - r.key >= KEY_MS;
    if (keyFrame) r.key = t;
    try { r.enc.encode(f, { keyFrame }); } finally { f.close(); }
    // Never at the game's expense
    r.ms += performance.now() - t;
    if (++r.n < SLOW_N) return;
    r.bad = r.ms / r.n > SLOW_MS || r.drop > r.n / 10 ? r.bad + 1 : 0;
    if (r.bad >= 2) {        // twice in a row: not just a short hiccup
      r.bad = 0;
      log(r, `too slow at ${r.fps}fps (${(r.ms / r.n).toFixed(1)} ms a copy, ${r.drop} skipped)`);
      if (r.fps > FPS / 2) { r.fps = FPS / 2; setFps(r.fps); } else { stop(r); return; }
    }
    r.ms = r.n = r.drop = 0;
  }

  function stop(r) {
    if (!r || run !== r) return;
    run = null; setFps(0);
    if (r.enc) shut(r.enc);
  }
  ipcRenderer.on('mmc:kc-clean', (e, o) => {
    stop(run);
    const port = e.ports && e.ports[0];
    if (!o || !port || typeof VideoEncoder === 'undefined') return;
    if (!setFps) setFps = contextBridge.executeInMainWorld({ func: hook, args: [take] });
    // base: this page's clock as wall time, the same way the match data has it
    run = { port, w: o.w, h: o.h, codec: o.codec, soft: !!o.soft, base: Date.now() - performance.now(), fps: FPS, fails: new Set(), enc: null, size: null, key: -Infinity, opening: false, drop: 0, ms: 0, n: 0, bad: 0 };
    port.onmessage = (m) => { if (m.data === 'stop' && run && run.port === port) stop(run); };
    port.start();
    setFps(FPS);
    // The game was updated and its frame isn't where we look for it: clips come without a clean video.
    const r = run; setTimeout(() => { if (run === r && !r.asked) { log(r, 'off: the game never asked for a copy (hook not found?)'); stop(r); } }, 10000);
  });
  ipcRenderer.send('mmc:kc-clean-ready');       // a page loaded while recording asks for its channel
};
