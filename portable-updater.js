/* Release-based updater for the downloadable Windows edition.
   The original Noam.exe remains a launcher; verified releases are installed in
   versioned folders in LocalAppData. No Git, Node installation or admin rights. */
'use strict';
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { spawn, execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { Readable, Transform } = require('node:stream');
const { pipeline } = require('node:stream/promises');
const exec = promisify(execFile);
const REPO = 'ofeketz99-sketch/NoamCalculator';
const API = 'https://api.github.com/repos/' + REPO + '/releases/latest';
const BASE = 'https://github.com/' + REPO + '/releases/download/';
const MAX_BYTES = 700 * 1024 * 1024;
const SEMVER = /^\d+\.\d+\.\d+$/;
const ROOT = path.join(process.env.LOCALAPPDATA || os.tmpdir(), 'Noam', 'portable-updates');
const VERSIONS = path.join(ROOT, 'versions');
const LOG = path.join(ROOT, 'update.log');
const LOCK = path.join(ROOT, 'download.lock');
const HEADERS = { 'User-Agent': 'Noam-Release-Updater', Accept: 'application/vnd.github+json' };

function log(message) {
  try {
    fs.mkdirSync(ROOT, { recursive: true });
    fs.appendFileSync(LOG, new Date().toISOString() + ' ' + String(message).replace(/[\r\n]+/g, ' ').slice(0, 1000) + '\n');
  } catch { /* updating must never stop the calculator */ }
}
function newer(a, b) {
  if (!SEMVER.test(a) || !SEMVER.test(b)) return false;
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}
function releaseInfo(data, current) {
  if (!data || data.draft !== false || data.prerelease !== false) return null;
  const version = String(data.tag_name || '').replace(/^v/, '');
  if (data.tag_name !== 'v' + version || !newer(version, current)) return null;
  const asset = (Array.isArray(data.assets) ? data.assets : []).find(a => a.name === 'Noam-Windows.zip');
  if (!asset || asset.state !== 'uploaded' || asset.browser_download_url !== BASE + 'v' + version + '/Noam-Windows.zip'
      || !Number.isSafeInteger(asset.size) || asset.size <= 0 || asset.size > MAX_BYTES
      || !/^sha256:[a-f0-9]{64}$/i.test(asset.digest || '')) return null;
  return { version, url: asset.browser_download_url, bytes: asset.size, digest: asset.digest.slice(7).toLowerCase() };
}
function json(file) { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; } }
function validInstall(dir, version) {
  const appDir = path.join(dir, 'resources', 'app');
  const marker = json(path.join(appDir, 'portable-release.json'));
  const pkg = json(path.join(appDir, 'package.json'));
  return marker?.version === version && pkg?.version === version && pkg?.name === 'noam-calculator'
    && ['Noam.exe', 'resources/app/main.js', 'resources/app/preload.js', 'resources/app/portable-updater.js',
        'resources/app/index.html', 'resources/app/window-layout.js', 'resources/app/engine.js'].every(file => {
      try { return fs.statSync(path.join(dir, file)).isFile(); } catch { return false; }
    });
}
function portable(appDir, resourcesPath, exePath, platform = process.platform) {
  return platform === 'win32' && path.basename(exePath).toLowerCase() === 'noam.exe'
    && path.resolve(appDir) === path.resolve(resourcesPath, 'app')
    && !!json(path.join(appDir, 'portable-release.json'));
}
function cachedVersion(current, dir = VERSIONS) {
  try {
    return fs.readdirSync(dir, { withFileTypes: true })
      .filter(e => e.isDirectory() && !e.isSymbolicLink() && newer(e.name, current))
      .map(e => e.name).sort((a,b) => newer(a,b) ? -1 : newer(b,a) ? 1 : 0)
      .find(v => !fs.existsSync(path.join(dir, v, '.launch-failed')) && validInstall(path.join(dir, v), v)) || null;
  } catch { return null; }
}
function hostAllowed(url) {
  const u = new URL(url);
  return u.protocol === 'https:' && !u.username && !u.password &&
    ['github.com', 'release-assets.githubusercontent.com', 'objects.githubusercontent.com',
      'github-releases.githubusercontent.com'].includes(u.hostname);
}
async function assetResponse(url, signal) {
  for (let i = 0; i < 6; i++) {
    if (!hostAllowed(url)) throw Error('Unexpected download host');
    const response = await fetch(url, { redirect: 'manual', signal, headers: { 'User-Agent': HEADERS['User-Agent'] } });
    if ([301,302,303,307,308].includes(response.status)) {
      const next = response.headers.get('location');
      await response.body?.cancel();
      if (!next) throw Error('Missing redirect');
      url = new URL(next, url).href;
      continue;
    }
    if (!response.ok || !response.body) throw Error('Download HTTP ' + response.status);
    return response;
  }
  throw Error('Too many redirects');
}
async function download(info, file) {
  const signal = AbortSignal.timeout(10 * 60 * 1000);
  const response = await assetResponse(info.url, signal);
  const hash = crypto.createHash('sha256');
  let bytes = 0;
  await pipeline(Readable.fromWeb(response.body), new Transform({
    transform(chunk, _encoding, done) {
      bytes += chunk.length;
      if (bytes > info.bytes) return done(Error('Asset exceeds expected size'));
      hash.update(chunk);
      done(null, chunk);
    }
  }), fs.createWriteStream(file, { flags: 'wx' }), { signal });
  if (bytes !== info.bytes || hash.digest('hex') !== info.digest) throw Error('Asset size or SHA-256 mismatch');
}

// Windows' built-in ZIP library. Paths are passed as environment variables,
// not interpolated into a command. Only entries inside the Noam folder are allowed.
const UNZIP = [
  "$ErrorActionPreference = 'Stop'",
  'Add-Type -AssemblyName System.IO.Compression.FileSystem',
  '$zip = [IO.Compression.ZipFile]::OpenRead($env:NOAM_UPDATE_ZIP)',
  'try {',
  '  $total = [long]0',
  '  foreach ($entry in $zip.Entries) {',
  "    $name = $entry.FullName.Replace('\\','/')",
  "    if ($name -notmatch '^Noam(?:/|$)' -or $name -match '(^|/)\\.\\.(/|$)|:|(^|/)\\.(/|$)') { throw 'Unsafe archive entry' }",
  '    $total += $entry.Length',
  "    if ($total -gt 2147483648) { throw 'Archive is too large' }",
  '  }',
  '} finally { $zip.Dispose() }',
  '[IO.Compression.ZipFile]::ExtractToDirectory($env:NOAM_UPDATE_ZIP, $env:NOAM_UPDATE_DEST)'
].join('\n');
async function extract(zip, destination) {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  await exec(ps, ['-NoProfile', '-NonInteractive', '-Command', UNZIP], {
    windowsHide: true, timeout: 180000, maxBuffer: 1024 * 1024,
    env: { ...process.env, NOAM_UPDATE_ZIP: zip, NOAM_UPDATE_DEST: destination }
  });
}
async function installArchive(zip, destination, version, extractArchive = extract) {
  const staging = await fsp.mkdtemp(path.join(destination, '.extract-'));
  try {
    await extractArchive(zip, staging);
    const extracted = path.join(staging, 'Noam');
    if (!validInstall(extracted, version)) throw Error('Archive does not contain the expected Noam release');
    const target = path.join(destination, version);
    // Rename only the newly extracted folder; never overwrite a running version.
    await fsp.rename(extracted, target);
    return target;
  } finally { await fsp.rm(staging, { recursive: true, force: true }).catch(() => {}); }
}
function acquireLock() {
  fs.mkdirSync(ROOT, { recursive: true });
  try { fs.mkdirSync(LOCK); return true; }
  catch (err) {
    if (err.code !== 'EEXIST') throw err;
    // An abandoned lock can be recovered after all worker timeouts have elapsed.
    if (Date.now() - fs.statSync(LOCK).mtimeMs < 20 * 60 * 1000) return false;
    try { fs.rmdirSync(LOCK); fs.mkdirSync(LOCK); return true; } catch { return false; }
  }
}
async function stageLatest(current) {
  if (process.env.NOAM_AUTO_UPDATE === '0' || !SEMVER.test(current)) return;
  if (!acquireLock()) return;
  let temp;
  try {
    const response = await fetch(API, { headers: HEADERS, signal: AbortSignal.timeout(12000) });
    if (!response.ok) throw Error('Release API HTTP ' + response.status);
    const info = releaseInfo(await response.json(), current);
    if (!info) return;
    await fsp.mkdir(VERSIONS, { recursive: true });
    const target = path.join(VERSIONS, info.version);
    if (fs.existsSync(target)) {
      if (validInstall(target, info.version)) return;
      throw Error('An incomplete version directory already exists');
    }
    temp = await fsp.mkdtemp(path.join(ROOT, 'download-'));
    const zip = path.join(temp, 'Noam-Windows.zip');
    log('Downloading v' + info.version);
    await download(info, zip);
    await installArchive(zip, VERSIONS, info.version);
    log('Verified v' + info.version + '; ready for next launch');
  } catch (err) { log('Update skipped: ' + err.message); }
  finally {
    if (temp) await fsp.rm(temp, { recursive: true, force: true }).catch(() => {});
    await fsp.rmdir(LOCK).catch(() => {});
  }
}
function startWorker(current, exePath = process.execPath) {
  try {
    const child = spawn(exePath, [__filename, '--stage', current], {
      detached: true, stdio: 'ignore', windowsHide: true, cwd: ROOT,
      env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }
    });
    child.once('error', err => log('Worker could not start: ' + err.message));
    child.unref();
  } catch (err) { log('Worker could not start: ' + err.message); }
}

// The downloaded application acknowledges a successful window startup. If it
// cannot start, keep the original executable usable and do not retry that build.
function launchCached(current) {
  if (process.env.NOAM_AUTO_UPDATE === '0' || process.env.NOAM_UPDATE_PROBE) return Promise.resolve(false);
  const version = cachedVersion(current);
  if (!version) return Promise.resolve(false);
  const dir = path.join(VERSIONS, version);
  const token = crypto.randomBytes(16).toString('hex');
  const probe = path.join(ROOT, 'ready-' + token);
  return new Promise(resolve => {
    let child, timer, poll, settled = false;
    function finish(ok) {
      if (settled) return;
      settled = true;
      clearTimeout(timer); clearInterval(poll);
      try { fs.rmSync(probe, { force: true }); } catch {}
      if (ok) { child?.unref(); log('Started v' + version); }
      else {
        try { fs.writeFileSync(path.join(dir, '.launch-failed'), 'Startup failed\n'); } catch {}
        log('Could not start v' + version + '; using v' + current);
      }
      resolve(ok);
    }
    try {
      child = spawn(path.join(dir, 'Noam.exe'), [], {
        detached: true, stdio: 'ignore', windowsHide: true, cwd: dir,
        env: { ...process.env, NOAM_UPDATE_PROBE: token, NOAM_LAUNCHER_PATH: process.env.NOAM_LAUNCHER_PATH || process.execPath }
      });
      child.once('error', () => finish(false));
      child.once('exit', () => finish(fs.existsSync(probe)));
      poll = setInterval(() => { if (fs.existsSync(probe)) finish(true); }, 100);
      timer = setTimeout(() => {
        if (fs.existsSync(probe)) return finish(true);
        try { child.kill(); } catch {}
        finish(false);
      }, 45000);
    } catch { finish(false); }
  });
}
function acknowledgeLaunch() {
  const token = process.env.NOAM_UPDATE_PROBE || '';
  if (/^[a-f0-9]{32}$/.test(token)) {
    try { fs.writeFileSync(path.join(ROOT, 'ready-' + token), 'ready\n'); } catch {}
    delete process.env.NOAM_UPDATE_PROBE;
  }
}
function startBackgroundUpdate(current) {
  if (process.env.NOAM_AUTO_UPDATE === '0') return;
  try { fs.mkdirSync(ROOT, { recursive: true }); startWorker(current); }
  catch (err) { log('Could not initialize updater: ' + err.message); }
}

if (require.main === module && process.argv[2] === '--stage') {
  stageLatest(process.argv[3]).catch(err => log('Update worker failed: ' + err.message));
}
module.exports = { newer, releaseInfo, validInstall, cachedVersion, portable, installArchive, extract,
  launchCached, acknowledgeLaunch, startBackgroundUpdate };
