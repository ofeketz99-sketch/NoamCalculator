const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('desktop', {
  version: ipcRenderer.sendSync('get-app-version'),
  fitWindow: layout => ipcRenderer.sendSync('fit-window', layout),
  planWindow: layout => ipcRenderer.sendSync('plan-window', layout),
  stepWindow: progress => ipcRenderer.send('step-window', progress),
  setBackground: color => ipcRenderer.send('set-background', color),
  ready: () => ipcRenderer.send('renderer-ready'),
  copyResult: value => ipcRenderer.send('copy-result', value)
});
