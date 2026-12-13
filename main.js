const { app, BrowserWindow, Menu, clipboard, ipcMain, screen, shell } = require('electron');
const path = require('path');
const fs = require('fs');
const { planWindow } = require('./window-layout');
const version = require('./package.json').version;
const updater = require('./portable-updater');
const isPortable = updater.portable(__dirname, process.resourcesPath, process.execPath);

// Keep the vendor-signed executable unchanged (Windows Smart App Control).
// Register a branded Start menu entry and a stable AppUserModelID instead.
const APP_ID = 'Noam.Calculator';
if (process.platform === 'win32') app.setAppUserModelId(APP_ID);
function registerWindowsIcon() {
  if (process.platform !== 'win32' || !isPortable) return;
  try {
    const dir = path.join(app.getPath('appData'), 'Noam');
    fs.mkdirSync(dir, { recursive: true });
    const ico = path.join(dir, 'Noam.ico');
    fs.copyFileSync(path.join(__dirname, 'icon.ico'), ico);
    const programs = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    fs.mkdirSync(programs, { recursive: true });
    const shortcut = path.join(programs, 'Noam.lnk');
    shell.writeShortcutLink(shortcut, 'create', {
      target: process.execPath, cwd: path.dirname(process.execPath),
      description: 'Noam calculator', icon: ico, iconIndex: 0, appUserModelId: APP_ID
    });
  } catch (error) { console.warn('Could not register Noam shortcut:', error); }
}

function createWindow() {
  const window = new BrowserWindow({
    width: 700,
    height: 740,
    useContentSize: true,
    show: false,
    minWidth: 420,
    minHeight: 480,
    backgroundColor: '#e6e2db',
    icon: path.join(__dirname, process.platform === 'win32' ? 'icon.ico' : 'icon.png'),
    title: 'Noam',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  Menu.setApplicationMenu(null);
  window.once('ready-to-show', () => { window.show(); if (isPortable) updater.acknowledgeLaunch(); });
  window.loadFile(path.join(__dirname, 'index.html'));
}

/* Apply a complete native rectangle once, keeping the calculator itself anchored
   on screen. Returning the measured content size avoids a stale renderer viewport. */
ipcMain.on('fit-window', (event, layout) => {
  event.returnValue = null;
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || !layout || ![layout.width, layout.height, layout.anchorX, layout.preferredScale].every(Number.isFinite)
    || layout.width <= 0 || layout.height <= 0 || layout.width > 10000 || layout.height > 10000) return;
  try {
    const before = window.getBounds();
    const content = window.getContentBounds();
    if (!window.isMaximized() && !window.isFullScreen()) {
      const area = screen.getDisplayMatching(before).workArea;
      const minSize = window.getMinimumSize();
      const bounds = planWindow({ before, content, area, minSize, layout });
      if (['x', 'y', 'width', 'height'].some(key => bounds[key] !== before[key])) {
        window.setBounds(bounds);
      }
    }
    const [width, height] = window.getContentSize();
    event.returnValue = { width, height };
  } catch (error) {
    console.warn('Could not fit Noam window:', error);
  }
});
ipcMain.on('get-app-version', event => { event.returnValue = version; });
ipcMain.on('copy-result', (_event, value) => clipboard.writeText(String(value)));

async function start() {
  if (isPortable && await updater.launchCached(version)) { app.quit(); return; }
  if (isPortable && !app.requestSingleInstanceLock()) { updater.acknowledgeLaunch(); app.quit(); return; }
  if (isPortable) app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  registerWindowsIcon();
  createWindow();
  if (isPortable) updater.startBackgroundUpdate(version);
}
app.whenReady().then(start).catch(err => { console.error(err); app.quit(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
