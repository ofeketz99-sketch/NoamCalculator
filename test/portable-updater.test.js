const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { newer, releaseInfo, cachedVersion, validInstall, portable, installArchive, extract } = require('../portable-updater');
const base = 'https://github.com/ofeketz99-sketch/NoamCalculator/releases/download/';
const release = { tag_name: 'v1.2.1', draft: false, prerelease: false, assets: [{
  name: 'Noam-Windows.zip', state: 'uploaded', size: 100, digest: 'sha256:' + 'a'.repeat(64),
  browser_download_url: base + 'v1.2.1/Noam-Windows.zip'
}] };
test('strict semantic version ordering', () => {
  assert.ok(newer('1.10.0', '1.2.9'));
  assert.ok(!newer('1.2.0', '1.2.0'));
  assert.ok(!newer('1.2.0-beta', '1.1.0'));
});
test('only exact official newer release with digest is accepted', () => {
  assert.equal(releaseInfo(release, '1.2.0').version, '1.2.1');
  for (const change of [{ draft: true }, { prerelease: true }, { tag_name: 'v0.9.0' }, { assets: [] }])
    assert.equal(releaseInfo({ ...release, ...change }, '1.2.0'), null);
  for (const change of [{ digest: null }, { size: 0 }, { browser_download_url: 'https://example.com/Noam-Windows.zip' }])
    assert.equal(releaseInfo({ ...release, assets: [{ ...release.assets[0], ...change }] }, '1.2.0'), null);
  assert.equal(releaseInfo(release, '1.2.1'), null);
});
function fixture(dir, version) {
  const app = path.join(dir, 'resources', 'app');
  fs.mkdirSync(app, { recursive: true });
  fs.writeFileSync(path.join(dir, 'Noam.exe'), '');
  fs.writeFileSync(path.join(app, 'portable-release.json'), JSON.stringify({ version }));
  fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ name: 'noam-calculator', version }));
  for (const file of ['main.js','preload.js','portable-updater.js','index.html','window-layout.js','engine.js'])
    fs.writeFileSync(path.join(app, file), '');
}
test('cache picks newest complete version and ignores failed launch', t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noam-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const v of ['1.2.1','1.2.2','1.2.3']) fixture(path.join(dir, v), v);
  fs.writeFileSync(path.join(dir, '1.2.3', '.launch-failed'), '');
  fs.rmSync(path.join(dir, '1.2.2', 'Noam.exe'));
  assert.equal(cachedVersion('1.2.0', dir), '1.2.1');
  assert.equal(cachedVersion('1.2.3', dir), null);
  assert.ok(portable(path.join(dir,'1.2.1','resources','app'), path.join(dir,'1.2.1','resources'), path.join(dir,'1.2.1','Noam.exe'), 'win32'));
});
test('install is staged atomically and does not overwrite old version', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noam-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fixture(path.join(dir, '1.2.0'), '1.2.0');
  const result = await installArchive('mock.zip', dir, '1.2.1', async (_, dest) => fixture(path.join(dest, 'Noam'), '1.2.1'));
  assert.ok(validInstall(result, '1.2.1'));
  assert.ok(validInstall(path.join(dir, '1.2.0'), '1.2.0'));
  await assert.rejects(installArchive('bad.zip', dir, '1.2.2', async (_, dest) => fixture(path.join(dest, 'Noam'), '1.2.0')));
  assert.ok(!fs.existsSync(path.join(dir,'1.2.2')));
  assert.ok(!fs.readdirSync(dir).some(n => n.startsWith('.extract-')));
});
test('real Windows archive extracts with built-in PowerShell', { skip: process.platform !== 'win32' }, async t => {
  const { execFileSync } = require('node:child_process');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'noam-zip-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const source = path.join(dir, 'Noam');
  fixture(source, '1.2.1');
  const zip = path.join(dir, 'fixture.zip');
  const dest = path.join(dir, 'destination');
  fs.mkdirSync(dest);
  execFileSync('powershell.exe', ['-NoProfile','-NonInteractive','-Command',
    'Compress-Archive -LiteralPath $env:NOAM_SOURCE -DestinationPath $env:NOAM_ZIP'],
    { env: {...process.env, NOAM_SOURCE: source, NOAM_ZIP: zip}, windowsHide: true });
  const installed = await installArchive(zip, dest, '1.2.1', extract);
  assert.ok(validInstall(installed, '1.2.1'));
});
