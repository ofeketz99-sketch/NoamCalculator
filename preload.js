const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  version: ipcRenderer.sendSync('get-app-version'),
  fitWindow: layout => ipcRenderer.sendSync('fit-window', layout),
  ready: () => ipcRenderer.send('renderer-ready'),
  copyResult: value => ipcRenderer.send('copy-result', value)
});
