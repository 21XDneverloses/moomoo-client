// Gives the game page a working window.prompt() (see main.js in this folder).
// Called from the game window's preload. Plain function, not disguised.
'use strict';
module.exports = function installPrompt(contextBridge, ipcRenderer) {
  contextBridge.exposeInMainWorld('__mmcPrompt', (message, def) => ipcRenderer.sendSync('mmc:prompt', message, def));
  contextBridge.executeInMainWorld({
    func: () => {
      const ask = window.__mmcPrompt;
      window.prompt = function prompt(message, def) {
        const v = ask(message === undefined ? '' : String(message), def === undefined ? '' : String(def));
        return v == null ? null : String(v);
      };
    },
  });
};
