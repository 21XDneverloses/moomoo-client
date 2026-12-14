// window.prompt() for the game page.
//
// Electron has no prompt(): it throws "prompt() is not supported.", and the
// game shows that text when it asks for a private lobby's password. The game
// calls prompt() synchronously and uses the answer on the next line, so an
// in-page Promise dialog can't stand in for it. Instead the page's prompt()
// asks the main process with a synchronous IPC call, and the main process
// shows a small dialog window (its own renderer, so it keeps running while the
// game page waits) and answers when it is closed: the typed text for OK or
// Enter, null for Cancel, Escape or closing it, as in a browser.
'use strict';
const { BrowserWindow, ipcMain } = require('electron');
const path = require('path');

const open = new Map();
let seq = 0;

function setup(opts = {}) {
  ipcMain.on('mmc:prompt', (e, message, def) => {
    const id = ++seq;
    let w = null;
    let done = false;
    const finish = (value) => {
      if (done) return;
      done = true;
      open.delete(id);
      try { e.returnValue = value == null ? null : String(value); } catch { /* page already gone */ }
      if (w && !w.isDestroyed()) w.destroy();
      const parent = BrowserWindow.fromWebContents(e.sender);
      if (parent && !parent.isDestroyed()) parent.focus();
    };
    try {
      const parent = BrowserWindow.fromWebContents(e.sender) || undefined;
      w = new BrowserWindow({
        parent,
        modal: !!parent,
        show: false,
        width: 420,
        height: 200,
        useContentSize: true,
        resizable: false,
        minimizable: false,
        maximizable: false,
        fullscreenable: false,
        frame: false,
        backgroundColor: '#1d2126',
        title: 'MooMoo Client',
        webPreferences: {
          preload: path.join(__dirname, 'preload.js'),
          contextIsolation: true,
          sandbox: true,
          nodeIntegration: false,
          spellcheck: false,
        },
      });
    } catch {
      finish(null);
      return;
    }
    open.set(id, { finish, win: w, message: String(message == null ? '' : message).slice(0, 2000), def: String(def == null ? '' : def), accent: opts.accent });
    w.on('closed', () => finish(null));
    w.webContents.on('will-navigate', (ev) => ev.preventDefault());
    w.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    w.once('ready-to-show', () => { if (!w.isDestroyed()) { w.show(); w.focus(); } });
    w.loadFile(path.join(__dirname, 'prompt.html'), { query: { id: String(id) } }).catch(() => finish(null));
  });
  ipcMain.on('mmc:prompt-init', (e, id) => {
    const p = open.get(Number(id));
    const accent = p && (typeof p.accent === 'function' ? p.accent() : p.accent);
    e.returnValue = p ? { message: p.message, def: p.def, accent: typeof accent === 'string' ? accent : '' } : null;
  });
  ipcMain.on('mmc:prompt-size', (_e, id, height) => {
    const p = open.get(Number(id));
    const h = Math.round(Number(height));
    if (p && !p.win.isDestroyed() && h > 0) p.win.setContentSize(420, Math.min(Math.max(h, 120), 600));
  });
  ipcMain.on('mmc:prompt-done', (_e, id, value) => {
    const p = open.get(Number(id));
    if (p) p.finish(typeof value === 'string' ? value : null);
  });
}

module.exports = { setup };
