'use strict';
// Renders the client's own artwork from build/logo.svg (an original cow-head
// mark in the chunky outlined MooMoo style):
//   build/icon.svg + icon.png (app icon), build/background(@2x).png (Mac disk
//   image), build/installerSidebar.bmp, uninstallerSidebar.bmp,
//   installerHeader.bmp (Windows installer), src/launcher/logo.svg + icon.svg.
//   npx electron scripts/render-art.js
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const B = path.join(ROOT, 'build');
const logo = fs.readFileSync(path.join(B, 'logo.svg'), 'utf8');
const logoInner = logo.replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '');
const nested = (x, y, size) => `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 512 512">${logoInner}</svg>`;

const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  <defs>
    <linearGradient id="bgG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fbf5c"/><stop offset="1" stop-color="#5f8a3c"/></linearGradient>
    <pattern id="grid" width="64" height="64" patternUnits="userSpaceOnUse"><path d="M64 0H0V64" fill="none" stroke="#000" stroke-opacity=".07" stroke-width="4"/></pattern>
  </defs>
  <rect x="64" y="64" width="896" height="896" rx="210" fill="url(#bgG)"/>
  <rect x="64" y="64" width="896" height="896" rx="210" fill="url(#grid)"/>
  <rect x="72" y="72" width="880" height="880" rx="202" fill="none" stroke="#525252" stroke-width="16"/>
  ${nested(132, 150, 760)}
</svg>`;
fs.writeFileSync(path.join(B, 'icon.svg'), icon);
fs.writeFileSync(path.join(ROOT, 'src', 'launcher', 'icon.svg'), icon);
fs.writeFileSync(path.join(ROOT, 'src', 'launcher', 'logo.svg'), logo);

// Decorative scenery in the same outlined style (our own drawings).
const bush = (x, y, r) => `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#6a9a43" stroke="#525252" stroke-width="${r / 7}"/><circle r="${r * 0.55}" fill="#7fb352"/></g>`;
const rock = (x, y, r) => `<g transform="translate(${x} ${y})"><polygon points="${[0, 1, 2, 3, 4, 5].map((i) => `${Math.cos(i * Math.PI / 3 + 0.3) * r},${Math.sin(i * Math.PI / 3 + 0.3) * r}`).join(' ')}" fill="#939393" stroke="#525252" stroke-width="${r / 7}" stroke-linejoin="round"/><polygon points="${[0, 1, 2, 3, 4, 5].map((i) => `${Math.cos(i * Math.PI / 3 + 0.3) * r * 0.55},${Math.sin(i * Math.PI / 3 + 0.3) * r * 0.55}`).join(' ')}" fill="#a8a8a8"/></g>`;
const grass = (w, h, extra = '') => `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
  <defs><pattern id="gr" width="40" height="40" patternUnits="userSpaceOnUse"><path d="M40 0H0V40" fill="none" stroke="#000" stroke-opacity=".06" stroke-width="2"/></pattern>
  <radialGradient id="vg" cx=".5" cy=".45" r=".75"><stop offset=".55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".28"/></radialGradient></defs>
  <rect width="${w}" height="${h}" fill="#768f5a"/><rect width="${w}" height="${h}" fill="url(#gr)"/>${extra}<rect width="${w}" height="${h}" fill="url(#vg)"/></svg>`;

const pages = {
  'icon.png': { w: 1024, h: 1024, transparent: true, html: icon },
  'background.png': { w: 540, h: 380, html: dmg(1) },
  'background@2x.png': { w: 1080, h: 760, html: dmg(2) },
  'installerSidebar.png': { w: 164, h: 314, html: sidebar() },
  'installerHeader.png': { w: 150, h: 57, html: header() },
};
function dmg(s) {
  return `<div style="width:${540 * s}px;height:${380 * s}px;position:relative;font-family:'Hammersmith One',sans-serif">
    <div style="position:absolute;inset:0">${grass(540 * s, 380 * s, bush(40 * s, 330 * s, 46 * s) + rock(510 * s, 60 * s, 30 * s) + bush(500 * s, 350 * s, 30 * s))}</div>
    <div style="position:absolute;left:0;right:0;top:${22 * s}px;text-align:center;color:#fff;font-size:${22 * s}px;text-shadow:0 ${3 * s}px 0 rgba(0,0,0,.25)">MooMoo Client</div>
    <div style="position:absolute;left:0;right:0;top:${52 * s}px;text-align:center;color:#eef5e4;font-size:${13 * s}px">Drag the app into Applications</div>
    <svg style="position:absolute;left:${222 * s}px;top:${178 * s}px" width="${96 * s}" height="${36 * s}" viewBox="0 0 96 36"><path d="M6 18h66" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-dasharray="1 13"/><path d="M74 6l16 12-16 12" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <div style="position:absolute;left:0;right:0;bottom:${14 * s}px;text-align:center;color:#e3ecd6;font-size:${11 * s}px">First launch: right-click the app, then Open</div></div>`;
}
function sidebar() {
  return `<div style="width:164px;height:314px;position:relative;font-family:'Hammersmith One',sans-serif;overflow:hidden">
    <div style="position:absolute;inset:0">${grass(164, 314, rock(140, 290, 22) + bush(14, 30, 26))}</div>
    <svg style="position:absolute;left:22px;top:70px" width="120" height="120" viewBox="0 0 512 512">${logoInner}</svg>
    <div style="position:absolute;left:0;right:0;top:198px;text-align:center;color:#fff;font-size:21px;line-height:1.05;text-shadow:0 2px 0 rgba(0,0,0,.25)">MooMoo<br>Client</div></div>`;
}
function header() {
  return `<div style="width:150px;height:57px;background:#fff;position:relative;font-family:'Hammersmith One',sans-serif">
    <svg style="position:absolute;right:6px;top:4px" width="49" height="49" viewBox="0 0 512 512">${logoInner}</svg></div>`;
}

app.disableHardwareAcceleration();
app.whenReady().then(async () => {
  for (const [name, p] of Object.entries(pages)) {
    const win = new BrowserWindow({ width: p.w, height: p.h, show: false, useContentSize: true, transparent: !!p.transparent,
      backgroundColor: p.transparent ? '#00000000' : '#768f5a', webPreferences: { offscreen: true } });
    const html = `<html style="background:transparent"><head><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hammersmith+One&display=block"></head>
      <body style="margin:0;background:transparent;overflow:hidden">${p.html}</body></html>`;
    const tmp = path.join(require('os').tmpdir(), `mmc-art-${process.pid}-${name}.html`);
    fs.writeFileSync(tmp, html);
    try { await win.loadFile(tmp); } catch (e) { console.log('load failed', name, e.message.slice(0, 80)); }
    await win.webContents.executeJavaScript('document.fonts.ready.then(() => 1)');
    await new Promise((r) => setTimeout(r, 500));
    const img = await win.webContents.capturePage({ x: 0, y: 0, width: p.w, height: p.h });
    fs.writeFileSync(path.join(B, name), img.resize({ width: p.w, height: p.h }).toPNG());
    fs.rmSync(tmp, { force: true });
  }
  // Windows installer images must be classic bottom-up 24-bit BMPs.
  const { nativeImage } = require('electron');
  for (const n of ['installerSidebar', 'installerHeader']) {
    const img = nativeImage.createFromPath(path.join(B, n + '.png'));
    const { width: w, height: h } = img.getSize();
    const bgra = img.toBitmap();
    const row = Math.ceil(w * 3 / 4) * 4;
    const buf = Buffer.alloc(54 + row * h);
    buf.write('BM', 0); buf.writeUInt32LE(buf.length, 2); buf.writeUInt32LE(54, 10);
    buf.writeUInt32LE(40, 14); buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22);
    buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(row * h, 34);
    for (let y = 0; y < h; y++) {
      const src = (h - 1 - y) * w * 4, dst = 54 + y * row;
      for (let x = 0; x < w; x++) { buf[dst + x * 3] = bgra[src + x * 4]; buf[dst + x * 3 + 1] = bgra[src + x * 4 + 1]; buf[dst + x * 3 + 2] = bgra[src + x * 4 + 2]; }
    }
    fs.writeFileSync(path.join(B, n + '.bmp'), buf);
  }
  fs.copyFileSync(path.join(B, 'installerSidebar.bmp'), path.join(B, 'uninstallerSidebar.bmp'));
  console.log('art rendered');
  app.quit();
});
