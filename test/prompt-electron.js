// Real-window check of the window.prompt() replacement (src/prompt/):
//   npx electron test/prompt-electron.js [out-dir]
// A stand-in page calls prompt() the way the game does for a private lobby
// (synchronously, using the answer on the next line). The test types into the
// dialog window with real key events and checks: typed text comes back on
// Enter, null on Escape, the default value on OK, null when the dialog window
// is closed, and the password field is masked. A screenshot of the dialog goes
// to out-dir when given.
'use strict';
const { app, BrowserWindow } = require('electron');
const fs = require('fs');
const os = require('os');
const path = require('path');
app.disableHardwareAcceleration();
const out = process.argv.slice(2).find((a) => !a.startsWith('-') && !a.endsWith('.js') && a !== '.');

const pre = path.join(os.tmpdir(), `mmc-prompt-pre-${process.pid}.js`);
fs.writeFileSync(pre, `const { contextBridge, ipcRenderer } = require('electron');\nrequire(${JSON.stringify(path.join(__dirname, '..', 'src', 'prompt', 'page.js'))})(contextBridge, ipcRenderer);\n`);

require('../src/prompt/main').setup({ accent: '#7ee559' });

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextDialog = () => new Promise((resolve) => app.once('browser-window-created', (_e, w) => {
  w.webContents.once('did-finish-load', () => setTimeout(() => resolve(w), 150));
}));
const key = (w, keyCode) => {
  w.webContents.sendInputEvent({ type: 'keyDown', keyCode });
  if (keyCode.length === 1 || keyCode === 'Space') w.webContents.sendInputEvent({ type: 'char', keyCode: keyCode === 'Space' ? ' ' : keyCode });
  w.webContents.sendInputEvent({ type: 'keyUp', keyCode });
};

let fails = 0;
const check = (name, ok, extra) => { if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${name}${extra !== undefined ? ' ' + JSON.stringify(extra) : ''}`); };

app.whenReady().then(async () => {
  const page = new BrowserWindow({ show: true, width: 800, height: 600,
    webPreferences: { preload: pre, contextIsolation: true, sandbox: false, nodeIntegration: false } });
  await page.loadURL('data:text/html,<body style="background:%23b6db66"><h1>stand-in game page</h1></body>');
  // Same call shape as the game: synchronous, answer used on the next line.
  const ask = (msg, def) => page.webContents.executeJavaScript(
    `new Promise((r) => setTimeout(() => { let v, err = null; try { v = prompt(${JSON.stringify(msg)}${def !== undefined ? ', ' + JSON.stringify(def) : ''}); } catch (e) { err = String(e.message || e); } r({ v, err, type: v === null ? 'null' : typeof v }); }, 0))`);

  // 1. password, typed, Enter
  let d = nextDialog();
  let res = ask('Enter the lobby password:');
  let w = await d;
  check('dialog is a child of the game window', w.getParentWindow() === page);
  const shown = await w.webContents.executeJavaScript(`({ msg: document.getElementById('msg').textContent, type: document.getElementById('val').type, focused: document.activeElement.id })`);
  check('message shown', shown.msg === 'Enter the lobby password:', shown.msg);
  check('password masked', shown.type === 'password', shown.type);
  check('input focused', shown.focused === 'val', shown.focused);
  for (const c of 'cw pass1') key(w, c === ' ' ? 'Space' : c);
  await wait(100);
  if (out) { fs.mkdirSync(out, { recursive: true }); fs.writeFileSync(path.join(out, 'prompt-dialog.png'), (await w.webContents.capturePage()).toPNG()); }
  key(w, 'Return');
  let r = await res;
  check('Enter returns typed text', r.v === 'cw pass1' && !r.err, r);
  check('dialog closed after Enter', w.isDestroyed());

  // 2. Escape cancels
  d = nextDialog(); res = ask('Enter the lobby password:'); w = await d;
  key(w, 'x'); key(w, 'Escape');
  r = await res;
  check('Escape returns null', r.type === 'null' && !r.err, r);

  // 3. default value + OK button, plain text field
  d = nextDialog(); res = ask('Paste the lobby link', 'https://moomoo.io/?server=x'); w = await d;
  const t = await w.webContents.executeJavaScript(`document.getElementById('val').type`);
  check('non-password field is plain text', t === 'text', t);
  await w.webContents.executeJavaScript(`document.getElementById('ok').click()`);
  r = await res;
  check('OK returns default value', r.v === 'https://moomoo.io/?server=x', r);

  // 4. Cancel button
  d = nextDialog(); res = ask('Enter the lobby password:'); w = await d;
  await w.webContents.executeJavaScript(`document.getElementById('cancel').click()`);
  r = await res;
  check('Cancel returns null', r.type === 'null', r);

  // 5. closing the dialog window
  d = nextDialog(); res = ask('Enter the lobby password:'); w = await d;
  w.close();
  r = await res;
  check('closing the dialog returns null', r.type === 'null', r);

  // 6. empty answer is "" (not null), like a browser
  d = nextDialog(); res = ask('Enter the lobby password:'); w = await d;
  key(w, 'Return');
  r = await res;
  check('empty Enter returns ""', r.v === '' && r.type === 'string', r);

  check('game page still responds', await page.webContents.executeJavaScript('1 + 1') === 2);
  fs.rmSync(pre, { force: true });
  console.log(fails ? `${fails} failed` : 'all passed');
  app.exit(fails ? 1 : 0);
});
setTimeout(() => { console.log('FAIL timeout'); app.exit(1); }, 30000);
