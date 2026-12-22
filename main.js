const { app, BrowserWindow, Menu, clipboard, ipcMain, screen, shell, nativeImage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const version = require('./package.json').version;
const updater = require('./portable-updater');
const isPortable = updater.portable(__dirname, process.resourcesPath, process.execPath);

// Keep the vendor-signed executable unchanged (Windows Smart App Control).
// Register a branded Start menu entry and a stable AppUserModelID instead.
const APP_ID = 'Noam.Calculator';
let mainWindow = null;
let rendererReady = false;
const smokeFile = process.env.NOAM_SMOKE_FILE;
const startupLog = message => {
  try {
    const dir = path.join(process.env.LOCALAPPDATA || app.getPath('userData'), 'Noam');
    fs.mkdirSync(dir, { recursive: true });
    fs.appendFileSync(path.join(dir, 'startup.log'), new Date().toISOString() + ' v' + version + ' ' + message + '\n');
  } catch {}
};
function reportStartupError(error) {
  const message = String(error?.stack || error);
  startupLog(message);
  if (smokeFile) { app.exit(1); return; }
  dialog.showErrorBox('Noam — startup error', message.slice(0, 1600) + '\n\nSee Noam/startup.log in LocalAppData.');
}
if (process.platform === 'win32') {
  try { app.setAppUserModelId(APP_ID); } catch (error) { startupLog('App ID: ' + error.message); }
}
function registerWindowsIcon() {
  if (process.platform !== 'win32' || !isPortable || smokeFile) return;
  try {
    const dir = path.join(app.getPath('appData'), 'Noam');
    fs.mkdirSync(dir, { recursive: true });
    const ico = path.join(dir, 'Noam.ico');
    fs.copyFileSync(path.join(__dirname, 'icon.ico'), ico);
    const programs = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs');
    fs.mkdirSync(programs, { recursive: true });
    const original = process.env.NOAM_LAUNCHER_PATH;
    const target = original && path.isAbsolute(original) && path.basename(original).toLowerCase() === 'noam.exe' && fs.existsSync(original)
      ? original : process.execPath;
    const options = { target, cwd: path.dirname(target), description: 'Noam calculator',
      icon: ico, iconIndex: 0, appUserModelId: APP_ID };
    for (const shortcut of [path.join(programs, 'Noam.lnk'), path.join(app.getPath('desktop'), 'Noam.lnk')]) {
      if (!shell.writeShortcutLink(shortcut, 'create', options)) startupLog('Shortcut could not be written: ' + shortcut);
    }
  } catch (error) { console.warn('Could not register Noam shortcut:', error); }
}

/* The window is a clear sheet over the whole work area of one display. The desk is
   drawn on it by the page, which grows, moves and animates it without the window
   ever changing size: no native resize can make it judder. Where nothing is drawn,
   clicks fall through to whatever is behind (set-pass-through). */
const displayFile = () => path.join(app.getPath('userData'), 'desk-display.json');
function chosenDisplay() {
  try {
    const p = JSON.parse(fs.readFileSync(displayFile(), 'utf8'));
    if (Number.isFinite(p.x) && Number.isFinite(p.y)) return screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) });
  } catch {}
  return screen.getPrimaryDisplay();
}
function rememberDisplay(point) {
  try { fs.writeFileSync(displayFile(), JSON.stringify({ x: Math.round(point.x), y: Math.round(point.y) })); } catch {}
}
function fitToDisplay(window, display) {
  const area = display.workArea, b = window.getBounds();
  if (['x', 'y', 'width', 'height'].some(k => b[k] !== area[k])) window.setBounds(area);
  return area;
}

function createWindow() {
  rendererReady = false;
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
  const area = chosenDisplay().workArea;
  const window = mainWindow = new BrowserWindow({
    ...area,
    show: false,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    thickFrame: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    ...(icon.isEmpty() ? {} : { icon }),
    title: 'Noam',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, 'preload.js')
    }
  });
  Menu.setApplicationMenu(null);
  const show = () => {
    if (!window.isDestroyed() && !window.isVisible()) { window.show(); startupLog('Window shown'); }
  };
  // Do not rely on ready-to-show alone: it may not fire on a failed first paint.
  window.once('ready-to-show', show);
  window.webContents.once('did-finish-load', show);
  const watchdog = setTimeout(show, 2500);
  window.once('closed', () => { clearTimeout(watchdog); if (mainWindow === window) mainWindow = null; });
  window.webContents.on('render-process-gone', (_event, details) => {
    if (!window.isDestroyed()) { show(); reportStartupError('Renderer stopped: ' + details.reason); }
  });
  window.webContents.on('preload-error', (_event, _path, error) => reportStartupError(error));
  window.webContents.on('console-message', (_event, details) => {
    if (details && typeof details === 'object' && details.level === 'error') startupLog('Renderer: ' + details.message);
  });
  // Moved by Windows itself (Win+Shift+arrow): spread over the display it was sent to.
  let moved = 0;
  window.on('move', () => {
    clearTimeout(moved);
    moved = setTimeout(() => {
      if (window.isDestroyed() || window.isMinimized()) return;
      const area = fitToDisplay(window, screen.getDisplayMatching(window.getBounds()));
      rememberDisplay({ x: area.x + area.width / 2, y: area.y + area.height / 2 });
    }, 120);
  });
  window.loadFile(path.join(__dirname, 'index.html')).catch(reportStartupError);
}

const senderWindow = event => {
  const window = BrowserWindow.fromWebContents(event.sender);
  return window && !window.isDestroyed() ? window : null;
};
// Over the desk the page takes the mouse; over the clear sheet it passes through.
ipcMain.on('set-pass-through', (event, through) => {
  const window = senderWindow(event);
  if (window) window.setIgnoreMouseEvents(!!through, { forward: true });
});
ipcMain.on('window-action', (event, action) => {
  const window = senderWindow(event);
  if (!window) return;
  if (action === 'minimize') window.minimize();
  else if (action === 'close') window.close();
});
// The sheet's place on screen, so the page can tell where the pointer is when it leaves.
ipcMain.on('sheet-bounds', event => {
  const window = senderWindow(event);
  event.returnValue = window ? window.getBounds() : null;
});
// The work area of the display at a point on screen.
ipcMain.on('display-at', (event, point) => {
  event.returnValue = point && Number.isFinite(point.x) && Number.isFinite(point.y)
    ? screen.getDisplayNearestPoint({ x: Math.round(point.x), y: Math.round(point.y) }).workArea : null;
});
// The desk was carried to another display: the sheet follows it there.
ipcMain.on('move-to-display', (event, point) => {
  const window = senderWindow(event);
  if (!window || !point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) { event.returnValue = null; return; }
  try {
    const display = screen.getDisplayNearestPoint({ x: Math.round(point.x), y: Math.round(point.y) });
    rememberDisplay(point);
    event.returnValue = fitToDisplay(window, display);
  } catch (error) {
    console.warn('Could not move the Noam desk:', error);
    event.returnValue = null;
  }
});
ipcMain.on('remember-display', (_event, point) => {
  if (point && Number.isFinite(point.x) && Number.isFinite(point.y)) rememberDisplay(point);
});
ipcMain.on('renderer-ready', async event => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (!window || window !== mainWindow || rendererReady) return;
  rendererReady = true;
  try {
    if (!window.isVisible()) window.show();
    startupLog('Renderer initialized successfully');
    if (isPortable) updater.acknowledgeLaunch();
    if (smokeFile) {
      const state = await window.webContents.executeJavaScript(
        '({ ready: !!document.getElementById("expr") && !!document.getElementById("machine") && document.getElementById("stage").offsetWidth > 0, title: document.title })');
      if (!state.ready || !window.isVisible() || nativeImage.createFromPath(path.join(__dirname, 'icon.png')).isEmpty()) throw Error('Smoke test: incomplete window or missing icon');
      fs.writeFileSync(smokeFile, JSON.stringify({ ...state, version, visible: true }));
      app.quit();
    }
  } catch (error) { reportStartupError(error); }
});
ipcMain.on('get-app-version', event => { event.returnValue = version; });
ipcMain.on('copy-result', (_event, value) => clipboard.writeText(String(value)));

async function start() {
  startupLog('Starting');
  if (isPortable && !smokeFile && await updater.launchCached(version)) { app.quit(); return; }
  if (isPortable && !smokeFile && !app.requestSingleInstanceLock()) { startupLog('Another instance owns the application lock'); app.quit(); return; }
  if (isPortable) app.on('second-instance', () => {
    const win = BrowserWindow.getAllWindows()[0];
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  createWindow();
  // A display added, removed or rescaled: keep the sheet over its display's work area.
  const refit = () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    try { fitToDisplay(mainWindow, screen.getDisplayMatching(mainWindow.getBounds())); } catch {}
  };
  screen.on('display-metrics-changed', refit);
  screen.on('display-removed', refit);
  if (isPortable && !smokeFile) { registerWindowsIcon(); updater.startBackgroundUpdate(version); }
}
app.whenReady().then(start).catch(err => { reportStartupError(err); app.quit(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
