const { app, BrowserWindow, Menu, clipboard, ipcMain } = require('electron');
const path = require('path');

function createWindow() {
  const window = new BrowserWindow({
    width: 770,
    height: 920,
    minWidth: 640,
    minHeight: 700,
    backgroundColor: '#25221e',
    icon: path.join(__dirname, 'icon.png'),
    title: 'Noam · Calculator',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  Menu.setApplicationMenu(null);
  window.loadFile(path.join(__dirname, 'index.html'));
  ipcMain.on('scientific-mode', (_event, enabled) => {
    window.setMinimumSize(enabled ? 1010 : 640, 700);
    window.setSize(enabled ? 1090 : 770, window.getBounds().height);
    window.center();
  });
}

ipcMain.on('copy-result', (_event, value) => clipboard.writeText(String(value)));
app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
