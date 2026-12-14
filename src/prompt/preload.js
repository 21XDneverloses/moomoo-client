// Preload of the prompt dialog window (see main.js in this folder).
'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const id = new URLSearchParams(location.search).get('id');
contextBridge.exposeInMainWorld('mmcPrompt', {
  init: () => ipcRenderer.sendSync('mmc:prompt-init', id),
  size: (h) => ipcRenderer.send('mmc:prompt-size', id, h),
  done: (value) => ipcRenderer.send('mmc:prompt-done', id, value),
});
