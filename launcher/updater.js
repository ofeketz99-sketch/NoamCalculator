/* Updates the local Noam repository: fetch, then fast-forward the update branch, nothing else.
   Shared by the update on open and the update on close. It does not use Electron's app or dialog,
   so it also runs as a plain Node process after the window has closed.
   A lock file next to the log lets only one update run at a time. */
'use strict';
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');
const { normalizeUpdateBranch, planUpdate, lockIsFresh } = require('./update-core');

const readText = file => {
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { return ''; }
};
const CANDIDATES = [process.env.NOAM_PROJECT, readText(path.join(__dirname, 'project.txt'))].filter(Boolean);
const PROJECT = CANDIDATES.find(dir => fs.existsSync(path.join(dir, 'main.js'))) || CANDIDATES[0] || '';
const UPDATE_BRANCH = normalizeUpdateBranch(process.env.NOAM_UPDATE_BRANCH || readText(path.join(__dirname, 'branch.txt')), 'main');
const STATE_DIR = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Noam');
const LOG_FILE = path.join(STATE_DIR, 'launcher-update.log');
const LOCK_FILE = path.join(STATE_DIR, 'update.lock');
const LOCK_MAX_AGE = 5 * 60 * 1000;
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const oneLine = err => String((err && (err.stderr || err.message)) || err).replace(/\s+/g, ' ').trim();

function log(message) {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    fs.appendFileSync(LOG_FILE, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch { /* the log never stops Noam from opening */ }
}

function run(file, args, timeout = 30000) {
  return execFileSync(file, args, {
    cwd: PROJECT, encoding: 'utf8', windowsHide: true, timeout,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  }).trim();
}

function findGit() {
  const candidates = [process.env.NOAM_GIT, 'git', 'C:\\Program Files\\Git\\cmd\\git.exe', 'C:\\Program Files (x86)\\Git\\cmd\\git.exe'].filter(Boolean);
  for (const candidate of candidates) {
    try { run(candidate, ['--version'], 10000); return candidate; } catch { /* try the next one */ }
  }
  return '';
}

function updateProject() {
  const git = findGit();
  let isRepository = false, currentBranch = '', dirty = false;
  if (git) {
    try {
      isRepository = run(git, ['rev-parse', '--is-inside-work-tree'], 10000) === 'true';
      if (isRepository) {
        currentBranch = run(git, ['branch', '--show-current'], 10000);
        dirty = Boolean(run(git, ['status', '--porcelain', '--untracked-files=normal'], 15000));
      }
    } catch (err) { log('Git check failed: ' + oneLine(err).slice(0, 500)); }
  }
  const plan = planUpdate({
    enabled: process.env.NOAM_AUTO_UPDATE !== '0', gitAvailable: Boolean(git), isRepository, dirty, currentBranch, targetBranch: UPDATE_BRANCH
  });
  if (plan.action !== 'update') { log('Update skipped: ' + plan.reason); return { updated: false }; }
  try {
    run(git, ['fetch', '--quiet', 'origin', UPDATE_BRANCH], 20000);
    const local = run(git, ['rev-parse', 'HEAD'], 10000);
    const remote = run(git, ['rev-parse', `origin/${UPDATE_BRANCH}`], 10000);
    if (local === remote) { log(`${UPDATE_BRANCH} is up to date (${local.slice(0, 8)}).`); return { updated: false }; }
    try { run(git, ['merge-base', '--is-ancestor', local, remote], 10000); }
    catch { log(`Update skipped: the local ${UPDATE_BRANCH} has diverged from GitHub.`); return { updated: false }; }
    run(git, ['merge', '--ff-only', '--quiet', `origin/${UPDATE_BRANCH}`], 60000);
    log(`Updated ${local.slice(0, 8)} -> ${remote.slice(0, 8)} from ${UPDATE_BRANCH}.`);
    return { updated: true };
  } catch (err) {
    /* offline or no access to GitHub: open the copy that is already here */
    log('Update check failed, opening the local copy: ' + oneLine(err).slice(0, 800));
    return { updated: false };
  }
}

const lockStat = () => { try { return fs.statSync(LOCK_FILE); } catch { return null; } };
/* Waits (up to maxWait) for another update, such as the one started when Noam last closed. */
function waitForLock(maxWait = 60000) {
  const until = Date.now() + maxWait;
  let logged = false;
  while (lockIsFresh(lockStat(), Date.now(), LOCK_MAX_AGE)) {
    if (!logged) { log('Waiting for the update that runs in the background.'); logged = true; }
    if (Date.now() > until) return false;
    sleep(300);
  }
  return true;
}
function takeLock() {
  try {
    fs.mkdirSync(STATE_DIR, { recursive: true });
    if (lockIsFresh(lockStat(), Date.now(), LOCK_MAX_AGE)) return false;
    fs.writeFileSync(LOCK_FILE, String(process.pid), 'utf8');
    return true;
  } catch { return false; }
}
function releaseLock() {
  try { if (readText(LOCK_FILE) === String(process.pid)) fs.unlinkSync(LOCK_FILE); } catch { /* not critical */ }
}

module.exports = { PROJECT, UPDATE_BRANCH, LOG_FILE, log, updateProject, waitForLock, takeLock, releaseLock };
