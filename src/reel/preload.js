'use strict';
// Bridge for the highlight reel's window: only these calls.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('app', {
  call: (action, x) => ipcRenderer.invoke('reel', String(action), x),
  on: (fn) => ipcRenderer.on('reel', (_e, what, x) => fn(what, x)),
});
