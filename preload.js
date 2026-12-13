const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  fitWindow: layout => ipcRenderer.sendSync('fit-window', layout),
  copyResult: value => ipcRenderer.send('copy-result', value)
});
