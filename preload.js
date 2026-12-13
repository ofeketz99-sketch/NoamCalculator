const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  scientificMode: enabled => ipcRenderer.send('scientific-mode', enabled),
  copyResult: value => ipcRenderer.send('copy-result', value)
});
