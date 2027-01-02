'use strict';

// Bridge for the launcher page: only these calls, nothing else from Node.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mmc', {
  info: () => ipcRenderer.sendSync('launcher:info'),
  settings: () => ipcRenderer.sendSync('mmc:settings'),
  set: (key, value) => ipcRenderer.send('mmc:set', key, value),
  play: (link, mode) => ipcRenderer.send('launcher:play', link || null, mode === 'sandbox' ? 'sandbox' : 'normal'),
  servers: (mode) => ipcRenderer.invoke('launcher:servers', mode === 'sandbox' ? 'sandbox' : 'normal'),
  window: (what) => ipcRenderer.send('launcher:window', what),
  open: (url) => ipcRenderer.send('launcher:open', url),
  checkUpdate: () => ipcRenderer.send('mmc:update-check'),
  installUpdate: () => ipcRenderer.send('mmc:update-install'),
  versions: () => ipcRenderer.invoke('mmc:versions'),
  installVersion: (tag) => ipcRenderer.send('mmc:install-version', tag),
  followLatest: () => ipcRenderer.send('mmc:follow-latest'),
  onUpdate: (fn) => ipcRenderer.on('mmc:update', (_e, s) => fn(s)),
  onCfg: (fn) => ipcRenderer.on('mmc:cfg', (_e, k, v) => fn(k, v)),
  online: () => ipcRenderer.sendSync('mmc:online-get'),
  onOnline: (fn) => ipcRenderer.on('mmc:online', (_e, n) => fn(n)),
  // Texture Packs (texmain.js)
  tex: (action, ...args) => ipcRenderer.invoke('mmc:tex', action, ...args),
  // Gallery of texture packs (gallery.js, through texmain.js)
  gallery: (action, id, more) => ipcRenderer.invoke('mmc:gal', action, id, more),
  onGallery: (fn) => ipcRenderer.on('mmc:gal', (_e, id, job) => fn(id, job)),
  // Killclipper (killclipper/main.js)
  clips: (action, lib, id, x) => ipcRenderer.invoke('kc', action, lib, id, x),
  clipState: () => ipcRenderer.sendSync('kc:state'),
  onClips: (fn) => ipcRenderer.on('mmc:kc-clips', () => fn()),
  onClipState: (fn) => ipcRenderer.on('mmc:kc-state', (_e, s) => fn(s)),
  onClipShare: (fn) => ipcRenderer.on('mmc:kc-share', (_e, id, stage, p) => fn(id, stage, p)),
  onClipShow: (fn) => ipcRenderer.on('mmc:kc-show', () => fn()),
  // Match Replay (replay/main.js)
  replays: (action, id, x) => ipcRenderer.invoke('rp', action, id, x),
  onReplays: (fn) => ipcRenderer.on('mmc:rp-changed', () => fn()),
  onReplayShow: (fn) => ipcRenderer.on('mmc:rp-show', () => fn()),
  onTex: (fn) => ipcRenderer.on('mmc:tex-changed', (_e, s) => fn(s)),
});
