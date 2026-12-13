/* Pure decisions for the launcher's updater, kept apart so they can be tested without Git or Electron. */
'use strict';
const BRANCH_RE = /^(?![./])(?!.*(?:\.\.|\/\/|@\{|\\))[A-Za-z0-9._/-]+$/;

function normalizeUpdateBranch(value, fallback = 'main') {
  const branch = String(value || '').trim();
  return branch && BRANCH_RE.test(branch) && !branch.endsWith('/') && !branch.endsWith('.') ? branch : fallback;
}

/* Only a clean checkout of the update branch is ever moved. Anything else is left alone and opened as it is. */
function planUpdate({ enabled = true, gitAvailable, isRepository, dirty, currentBranch, targetBranch }) {
  if (!enabled) return { action: 'skip', reason: 'automatic update is off (NOAM_AUTO_UPDATE=0)' };
  if (!gitAvailable) return { action: 'skip', reason: 'Git is not installed or not found' };
  if (!isRepository) return { action: 'skip', reason: 'the project folder is not a Git repository' };
  if (dirty) return { action: 'skip', reason: 'there are local changes that are not committed' };
  if (!currentBranch) return { action: 'skip', reason: 'the repository is on a detached HEAD' };
  if (currentBranch !== targetBranch) {
    return { action: 'skip', reason: `the checked out branch is ${currentBranch}, the update channel is ${targetBranch}` };
  }
  return { action: 'update', reason: '' };
}

/* A lock left behind by a process that died stops counting after maxAge. */
function lockIsFresh(stat, now, maxAge) {
  return Boolean(stat) && now - stat.mtimeMs < maxAge;
}

module.exports = { normalizeUpdateBranch, planUpdate, lockIsFresh };
