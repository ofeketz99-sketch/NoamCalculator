/* Launcher inside Noam.exe, an unmodified copy of electron.exe kept outside the repository.
   It runs Noam straight from the local Git repository: on open it fast-forwards the update branch
   from GitHub and then loads main.js; on close it starts the same update in the background.
   So Noam never has to be installed again. The exe itself is never changed (Smart App Control). */
'use strict';
const { app, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');
const { PROJECT, LOG_FILE, log } = require('./updater');

const asNode = { ...process.env, ELECTRON_RUN_AS_NODE: '1' };

function stopWithError(message) {
  log('Launch error: ' + message.replace(/\s+/g, ' ').slice(0, 1000));
  app.whenReady().then(() => { dialog.showErrorBox('Noam', message); app.quit(); });
}

let closeUpdateStarted = false;
function updateOnClose() {
  if (closeUpdateStarted || process.env.NOAM_AUTO_UPDATE === '0') return;
  closeUpdateStarted = true;
  try {
    spawn(process.execPath, [path.join(__dirname, 'update-on-close.js')], { detached: true, stdio: 'ignore', windowsHide: true, env: asNode }).unref();
  } catch (err) { log('Could not start the update on close: ' + String(err.message).slice(0, 300)); }
}

function updateOnOpen(done) {
  let finished = false;
  const finish = () => { if (!finished) { finished = true; done(); } };
  const child = spawn(process.execPath, [path.join(__dirname, 'update-on-open.js')], { windowsHide: true, stdio: 'ignore', env: asNode });
  child.once('error', err => { log('Could not start the update on open: ' + String(err.message).slice(0, 300)); finish(); });
  child.once('exit', finish);
}

function loadNoam() {
  try { require(path.join(PROJECT, 'main.js')); }
  catch (err) { stopWithError(`Noam could not start.\n\n${String(err.message).slice(0, 1200)}\n\nLog: ${LOG_FILE}`); }
}

if (!PROJECT || !fs.existsSync(path.join(PROJECT, 'main.js'))) {
  stopWithError(`Noam's files were not found.\n\nFolder checked: ${PROJECT || '(none)'}\n\nRun "npm run make-exe" in the Noam repository again, or set NOAM_PROJECT.`);
} else if (process.env.NOAM_AUTO_UPDATE === '0') {
  log('Automatic update is off (NOAM_AUTO_UPDATE=0).');
  loadNoam();
} else {
  app.on('will-quit', updateOnClose);
  updateOnOpen(loadNoam);
}
