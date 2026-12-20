'use strict';

const { contextBridge, ipcRenderer } = require('electron');

/**
 * Minimal, strictly-scoped desktop bridge exposed to the renderer process
 * under `window.grDesktop`. Keeps `contextIsolation: true`, `nodeIntegration: false`,
 * and `sandbox: true` intact.
 */
contextBridge.exposeInMainWorld('grDesktop', Object.freeze({
  isElectron: true,
  platform: process.platform,
  arch: process.arch,
  versions: Object.freeze({
    electron: process.versions.electron || '',
    chrome: process.versions.chrome || '',
    node: process.versions.node || '',
  }),
  toggleFullscreen: () => ipcRenderer.invoke('gr:toggle-fullscreen'),
  getAppInfo: () => ipcRenderer.invoke('gr:get-app-info'),
}));
