'use strict';
// The game window: a normal BrowserWindow whose page sits in a view of its own.
//
// Why a view: Chromium's frame statistics can get stuck at very high frame
// rates and then add a little work to every frame, more and more, until the
// page is reloaded or hidden (see framereset.js). A view can be hidden and
// shown again in the same instant, so nothing changes on screen; a window
// can't (it would flicker and lose the keyboard).
//
// win.webContents is the game page, as before. The window's own page stays
// empty and is never loaded.
const { BrowserWindow, WebContentsView } = require('electron');

module.exports = function createGameWindow({ webPreferences, ...options }) {
  const win = new BrowserWindow(options);
  const view = new WebContentsView({ webPreferences });
  view.setBackgroundColor(options.backgroundColor || '#000000');
  const page = view.webContents;
  Object.defineProperty(win, 'webContents', { value: page, configurable: true });
  win.loadURL = (url, o) => page.loadURL(url, o);
  win.contentView.addChildView(view);

  const fit = () => {
    if (win.isDestroyed()) return;
    const [width, height] = win.getContentSize();
    view.setBounds({ x: 0, y: 0, width, height });
  };
  fit();
  for (const ev of ['resize', 'resized', 'show', 'maximize', 'unmaximize', 'restore', 'enter-full-screen', 'leave-full-screen']) win.on(ev, fit);

  // Clicking the taskbar button or alt-tabbing back focuses the window: the
  // keyboard belongs to the game page.
  const focusPage = () => { if (!win.isDestroyed() && !page.isDestroyed()) page.focus(); };
  win.on('focus', focusPage);
  page.once('did-finish-load', () => { if (win.isFocused()) focusPage(); });

  // The game's own full screen button (the page asks for full screen).
  page.on('enter-html-full-screen', () => { if (!win.isDestroyed()) win.setFullScreen(true); });
  page.on('leave-html-full-screen', () => { if (!win.isDestroyed()) win.setFullScreen(false); });

  // A view's page is not closed with its window.
  win.on('closed', () => { try { if (!page.isDestroyed()) page.close(); } catch { /* already gone */ } });

  // Hides and shows the page in one go. Returns false when it can't be done now.
  win.blinkPage = () => {
    if (win.isDestroyed() || page.isDestroyed() || !win.isVisible() || win.isMinimized()) return false;
    const focused = win.isFocused();
    // With background throttling off, Electron ignores the hiding.
    page.setBackgroundThrottling(true);
    try { view.setVisible(false); view.setVisible(true); } finally { page.setBackgroundThrottling(false); }
    if (focused) page.focus();
    return true;
  };
  return win;
};
