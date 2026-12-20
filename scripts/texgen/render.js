'use strict';
// Renders the built-in "MooMoo Client" texture pack to PNG files.
//   npx electron scripts/texgen/render.js <out folder> [category ...]
// Categories: weapons hats accessories animals icons resources world items
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
app.disableHardwareAcceleration();

const args = process.argv.slice(2).filter((a) => !a.startsWith('-') && !/render\.js$/.test(a) && a !== '.');
const outDir = path.resolve(args[0] || 'texgen-out');
const want = args.slice(1);
const KNOWN = new Set(require('../../src/launcher/texcatalog').ALL);
const ALL = ['minimal', 'minimal-weapons', 'minimal-hats', 'minimal-acc', 'minimal-animals', 'minimal-icons']; // the PvP set (1.0.50+)

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false, webPreferences: { offscreen: true } });
  await win.loadURL('about:blank');
  let n = 0;
  for (const cat of (want.length ? want : ALL)) {
    const set = require('./' + cat)();
    for (const [key, svg] of Object.entries(set)) {
      if (!KNOWN.has(key)) continue; // not in the game (see texcatalog.js): not part of the pack
      const m = /width="(\d+)" height="(\d+)"/.exec(svg);
      const b64 = Buffer.from(svg).toString('base64');
      const png = await win.webContents.executeJavaScript(`new Promise((ok,no)=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=${m[1]};c.height=${m[2]};c.getContext('2d').drawImage(i,0,0);ok(c.toDataURL('image/png').split(',')[1])};i.onerror=()=>no('bad svg ${key}');i.src='data:image/svg+xml;base64,${b64}'})`);
      const file = path.join(outDir, key);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(png, 'base64'));
      n++;
    }
  }
  console.log('rendered ' + n + ' textures to ' + outDir);
  app.quit();
}).catch((e) => { console.error(e); app.exit(1); });
