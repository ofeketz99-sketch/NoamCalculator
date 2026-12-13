const { app, BrowserWindow, Menu, clipboard, ipcMain, screen } = require('electron');
const path = require('path');

function createWindow() {
  const window = new BrowserWindow({
    width: 700,
    height: 740,
    useContentSize: true,
    minWidth: 420,
    minHeight: 480,
    backgroundColor: '#e6e2db',
    icon: path.join(__dirname, 'icon.png'),
    title: 'Noam',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  Menu.setApplicationMenu(null);
  window.loadFile(path.join(__dirname, 'index.html'));
}

/* The page reports its natural size whenever a panel opens or closes; the window follows,
   staying inside the screen and keeping its horizontal center. */
ipcMain.on('fit-window', (event, width, height) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || window.isMaximized() || window.isFullScreen()) return;
  const area = screen.getDisplayMatching(window.getBounds()).workArea;
  const before = window.getBounds();
  const [frameW, frameH] = [before.width - window.getContentSize()[0], before.height - window.getContentSize()[1]];
  const w = Math.min(Math.ceil(width), area.width - frameW);
  const h = Math.min(Math.ceil(height), area.height - frameH);
  const [cw, ch] = window.getContentSize();
  if (Math.abs(cw - w) < 2 && Math.abs(ch - h) < 2) return;
  window.setContentSize(w, h);
  const after = window.getBounds();
  const centerX = before.x + before.width / 2;
  const x = Math.round(Math.min(Math.max(centerX - after.width / 2, area.x), area.x + area.width - after.width));
  const y = Math.round(Math.min(Math.max(after.y, area.y), area.y + area.height - after.height));
  window.setPosition(x, y);
});
ipcMain.on('copy-result', (_event, value) => clipboard.writeText(String(value)));

app.whenReady().then(createWindow);
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
