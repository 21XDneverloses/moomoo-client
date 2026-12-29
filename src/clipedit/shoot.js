'use strict';
// The export's camera for redrawn clips: the stage at the size of the clip, in a
// window nobody sees. Below the picture is a strip of 16 black or white squares,
// the number of the frame: the app reads it to know which frame a picture shows.
const { ipcRenderer } = require('electron');
const frame = document.getElementById('s'), strip = document.getElementById('n');
const bits = Array.from({ length: 16 }, () => strip.appendChild(document.createElement('i')));
let busy = null, dirtyAt = 0;
// w, h: the clip's size in real pixels. The picture goes 2 of them on under the
// strip, so rounding never lets the strip into it.
function layout({ w, h, strip: s }) {
  const px = 1 / devicePixelRatio;
  frame.style.width = strip.style.width = w * px + 'px'; frame.style.height = (h + 2) * px + 'px';
  strip.style.top = (h + 2) * px + 'px'; strip.style.height = (s - 2) * px + 'px';
}
window.addEventListener('message', (e) => {
  if (e.source !== frame.contentWindow || !e.data) return;
  if (e.data.stage === 'ready') ipcRenderer.send('ce:shoot', 'ready');
  else if (e.data.stage === 'loaded') ipcRenderer.send('ce:shoot', 'loaded', { duration: e.data.duration });
  else if (e.data.stage === 'pictures') dirtyAt = performance.now();
  else if (e.data.stage === 'drawn' && busy && e.data.n === busy.n) { if (busy.done) { busy.done(); return; } ipcRenderer.send('ce:shoot', 'holes', { n: busy.n, holes: e.data.holes }); bits.forEach((b, i) => { b.style.background = busy.n >> i & 1 ? '#fff' : '#000'; }); busy = null; }
});
const draw = (t, n) => new Promise((done) => { busy = { n, done }; frame.contentWindow.postMessage({ t, n }, '*'); });
ipcRenderer.on('ce:load', (_e, x) => { layout(x); frame.contentWindow.postMessage({ load: { ...x.stage, exact: true } }, '*'); });
// Every picture the clip needs has to be there before the first frame counts.
ipcRenderer.on('ce:warm', async (_e, times) => {
  let n = 1e6; for (const t of times) await draw(t, ++n);
  dirtyAt = Math.max(dirtyAt, performance.now() - 700);
  const end = performance.now() + 15000;
  while (performance.now() < end && performance.now() - dirtyAt < 1000) await new Promise((r) => setTimeout(r, 100));
  await document.fonts.ready;
  ipcRenderer.send('ce:shoot', 'warm');
});
ipcRenderer.on('ce:shoot', (_e, n, t) => { busy = { n }; frame.contentWindow.postMessage({ t, n }, '*'); });
