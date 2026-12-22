const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  version: ipcRenderer.sendSync('get-app-version'),
  // The window is a clear sheet over the display; the page draws the desk on it.
  passThrough: through => ipcRenderer.send('set-pass-through', !!through),
  minimize: () => ipcRenderer.send('window-action', 'minimize'),
  close: () => ipcRenderer.send('window-action', 'close'),
  sheetBounds: () => ipcRenderer.sendSync('sheet-bounds'),
  displayAt: point => ipcRenderer.sendSync('display-at', point),
  moveToDisplay: point => ipcRenderer.sendSync('move-to-display', point),
  rememberDisplay: point => ipcRenderer.send('remember-display', point),
  ready: () => ipcRenderer.send('renderer-ready'),
  copyResult: value => ipcRenderer.send('copy-result', value)
});
