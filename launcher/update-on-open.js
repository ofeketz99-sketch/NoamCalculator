/* The update on open, as a separate Node process (Noam.exe with ELECTRON_RUN_AS_NODE=1).
   A failed update is only logged: Noam then opens the copy it already has. */
'use strict';
const { log, updateProject, waitForLock, takeLock, releaseLock } = require('./updater');

if (!waitForLock()) log('Update on open skipped: a background update is still running.');
else if (!takeLock()) log('Update on open skipped: could not take the update lock.');
else {
  try { updateProject(); }
  catch (err) { log('Update on open failed: ' + String(err.message).slice(0, 800)); }
  finally { releaseLock(); }
}
