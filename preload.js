const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  fitWindow: (width, height) => ipcRenderer.send('fit-window', width, height),
  copyResult: value => ipcRenderer.send('copy-result', value)
});
