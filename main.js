const { app, BrowserWindow, Menu, clipboard, ipcMain, screen, shell, nativeImage, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { planWindow, stepBounds } = require('./window-layout');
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

function createWindow() {
  rendererReady = false;
  const icon = nativeImage.createFromPath(path.join(__dirname, 'icon.png'));
  const window = mainWindow = new BrowserWindow({
    width: 700,
    height: 740,
    useContentSize: true,
    show: false,
    minWidth: 420,
    minHeight: 480,
    backgroundColor: '#4b3020',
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
  window.loadFile(path.join(__dirname, 'index.html')).catch(reportStartupError);
}

/* Apply a complete native rectangle once, keeping the calculator itself anchored
   on screen. Returning the measured content size avoids a stale renderer viewport. */
ipcMain.on('fit-window', (event, layout) => {
  // Assigning event.returnValue sends the reply at once, so it is assigned
  // exactly once, at the end. (An early "= null" here answered every call
  // with null, and the renderer never learnt the new size.)
  event.returnValue = fitWindow(BrowserWindow.fromWebContents(event.sender), layout);
});
function fitWindow(window, layout) {
  if (!window || !layout || ![layout.width, layout.height, layout.anchorX, layout.preferredScale].every(Number.isFinite)
    || layout.width <= 0 || layout.height <= 0 || layout.width > 10000 || layout.height > 10000) return null;
  try {
    if (window.isMaximized() || window.isFullScreen()) {
      const [width, height] = window.getContentSize();
      return { width, height };
    }
    const before = window.getBounds();
    const content = window.getContentBounds();
    const area = screen.getDisplayMatching(before).workArea;
    const bounds = planWindow({ before, content, area, minSize: window.getMinimumSize(), layout });
    if (['x', 'y', 'width', 'height'].some(key => bounds[key] !== before[key])) window.setBounds(bounds);
    // The size the content is about to get: read back right after setBounds,
    // getContentSize() can still report the old one.
    return {
      width: Math.max(1, bounds.width - (before.width - content.width)),
      height: Math.max(1, bounds.height - (before.height - content.height))
    };
  } catch (error) {
    console.warn('Could not fit Noam window:', error);
    return null;
  }
}
/* Animated changes: the renderer asks once for a plan (where the window starts
   and ends), then moves it one step per display frame, in step with what it
   draws. Content sizes are returned so the renderer can measure progress. */
const windowPlans = new WeakMap();
ipcMain.on('plan-window', (event, layout) => {
  event.returnValue = planWindowMotion(BrowserWindow.fromWebContents(event.sender), layout);
});
function planWindowMotion(window, layout) {
  if (!window || !layout || ![layout.width, layout.height, layout.preferredScale].every(Number.isFinite)
    || layout.width <= 0 || layout.height <= 0 || layout.width > 10000 || layout.height > 10000) return null;
  try {
    const content = window.getContentBounds();
    const size = { width: content.width, height: content.height };
    if (window.isMaximized() || window.isFullScreen()) { windowPlans.delete(window); return { from: size, to: size, dx: 0 }; }
    const before = window.getBounds();
    const area = screen.getDisplayMatching(before).workArea;
    const to = planWindow({ before, content, area, minSize: window.getMinimumSize(), layout });
    windowPlans.set(window, { from: before, to, last: null });
    return { from: size, to: {
      width: Math.max(1, to.width - (before.width - content.width)),
      height: Math.max(1, to.height - (before.height - content.height))
    },
    // How far the left edge travels on screen; the work area can make either edge give way.
    dx: to.x - before.x };
  } catch (error) {
    console.warn('Could not plan the Noam window:', error);
    return null;
  }
}
ipcMain.on('step-window', (event, progress) => {
  const window = BrowserWindow.fromWebContents(event.sender), plan = window && windowPlans.get(window);
  if (!plan || !Number.isFinite(progress) || window.isMaximized() || window.isFullScreen()) return;
  const bounds = stepBounds(plan.from, plan.to, progress);
  if (plan.last && ['x', 'y', 'width', 'height'].every(k => plan.last[k] === bounds[k])) return;
  plan.last = bounds;
  try { window.setBounds(bounds); } catch (error) { console.warn('Could not move the Noam window:', error); }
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
ipcMain.on('set-background', (event, color) => {
  const window = BrowserWindow.fromWebContents(event.sender);
  if (window && typeof color === 'string' && /^#[0-9a-f]{6}$/i.test(color)) window.setBackgroundColor(color);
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
  if (isPortable && !smokeFile) { registerWindowsIcon(); updater.startBackgroundUpdate(version); }
}
app.whenReady().then(start).catch(err => { reportStartupError(err); app.quit(); });
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
