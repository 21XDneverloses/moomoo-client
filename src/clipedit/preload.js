'use strict';
// Bridge for the clip editor: only these calls.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('ce', {
  load: () => ipcRenderer.invoke('ce', 'load'),
  save: (edit) => ipcRenderer.invoke('ce', 'export', edit),
  cancel: () => ipcRenderer.invoke('ce', 'cancel'),
  show: () => ipcRenderer.invoke('ce', 'show'),
  onProgress: (fn) => ipcRenderer.on('ce:progress', (_e, p) => fn(p)),
  onOpen: (fn) => ipcRenderer.on('ce:open', () => fn()),
});
