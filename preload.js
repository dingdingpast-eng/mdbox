'use strict';
/**
 * Preload bridge.
 *
 * This is the only surface the renderer can reach. Everything is a named,
 * argument-checked function - no ipcRenderer passthrough, so a compromised
 * renderer cannot invoke arbitrary main-process channels.
 */

const { contextBridge, ipcRenderer, webUtils } = require('electron');

function subscribe(channel, callback) {
  if (typeof callback !== 'function') return () => {};
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

/**
 * Reports files dropped onto the window.
 *
 * The renderer cannot resolve a dropped File to a path: Electron 32 removed
 * File.path, the replacement (webUtils.getPathForFile) is only reachable from
 * the preload, and a File object cannot cross contextBridge at all. So the drop
 * is handled here and only the resolved paths are handed over.
 */
function forwardDroppedFiles(callback) {
  if (typeof callback !== 'function') return () => {};

  const onDragOver = (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };

  const onDrop = (event) => {
    event.preventDefault();
    const files = event.dataTransfer ? Array.from(event.dataTransfer.files) : [];
    const paths = [];
    for (const file of files) {
      try {
        const filePath = webUtils.getPathForFile(file);
        if (filePath) paths.push(filePath);
      } catch {
        /* a non-filesystem drag item (e.g. dragged text) */
      }
    }
    if (paths.length) callback(paths);
  };

  window.addEventListener('dragover', onDragOver);
  window.addEventListener('drop', onDrop);

  return () => {
    window.removeEventListener('dragover', onDragOver);
    window.removeEventListener('drop', onDrop);
  };
}

contextBridge.exposeInMainWorld('peek', {
  version: '0.1.0',

  // settings
  getSettings: () => ipcRenderer.invoke('settings:get'),
  setSettings: (patch) => ipcRenderer.invoke('settings:set', patch),

  // locale
  // The renderer cannot call app.getLocale(), so the resolved system locale is
  // fetched from the main process once at boot.
  getLocale: () => ipcRenderer.invoke('app:locale'),

  // dialogs
  openFileDialog: () => ipcRenderer.invoke('dialog:open-file'),
  openFolderDialog: () => ipcRenderer.invoke('dialog:open-folder'),
  saveFileDialog: (payload) => ipcRenderer.invoke('dialog:save-file', payload),

  // files
  readFile: (path) => ipcRenderer.invoke('file:read', path),
  writeFile: (payload) => ipcRenderer.invoke('file:write', payload),
  statFile: (path) => ipcRenderer.invoke('file:stat', path),
  listDir: (path) => ipcRenderer.invoke('dir:list', path),
  pathMeta: (path) => ipcRenderer.invoke('path:meta', path),

  // watching
  watchStart: (path) => ipcRenderer.invoke('watch:start', path),
  watchStop: (path) => ipcRenderer.invoke('watch:stop', path),

  // misc
  appInfo: () => ipcRenderer.invoke('app:info'),
  getStartupFile: () => ipcRenderer.invoke('app:startup-file'),
  openExternal: (url) => ipcRenderer.invoke('shell:open-external', url),
  writeClipboard: (text) => ipcRenderer.invoke('clipboard:write', text),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),

  // events
  onFileChanged: (cb) => subscribe('file:changed', cb),
  onMenuAction: (cb) => subscribe('menu:action', cb),
  onOpenPath: (cb) => subscribe('app:open-path', cb),
  onRequestClose: (cb) => subscribe('app:request-close', cb),
  respondClose: (ok) => ipcRenderer.invoke('app:close-response', Boolean(ok)),

  onFilesDropped: (cb) => forwardDroppedFiles(cb),
});
