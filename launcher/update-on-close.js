/* The update on close: a detached background process, so the window closes at once and the next
   open is already up to date. If another update holds the lock it does nothing. */
'use strict';
const { log, updateProject, takeLock, releaseLock } = require('./updater');

if (!takeLock()) log('Update on close skipped: another update is running.');
else {
  try { updateProject(); }
  catch (err) { log('Update on close failed: ' + String(err.message).slice(0, 800)); }
  finally { releaseLock(); }
}
