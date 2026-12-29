'use strict';
// Bridge for the replay viewer: only these calls.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('rp', {
  load: () => ipcRenderer.invoke('rp', 'load'),
  textures: () => ipcRenderer.invoke('rp', 'textures'),
  saveMarks: (id, marks) => ipcRenderer.invoke('rp', 'marks', id, marks),
  setAuto: (x) => ipcRenderer.invoke('rp', 'auto', '', x),
  onAuto: (fn) => ipcRenderer.on('rp:auto', (_e, x) => fn(x)),
  onOpen: (fn) => ipcRenderer.on('rp:open', () => fn()),
});
