/* Installs Noam on this Windows computer once, the way TALI-DEV is installed.
   Run from the repository: npm run make-exe [target folder]
   Result: a folder (default: Noam-App next to the repository) with Noam.exe, the launcher from launcher/
   in resources\app, and a "Noam" shortcut on the desktop. Noam.exe runs the code from this repository
   and fast-forwards it from GitHub (branch in launcher/branch.txt) on every open and close, so a new
   version never has to be installed.

   Smart App Control: Noam.exe is electron.exe copied byte for byte, only renamed. Windows 11 with
   Smart App Control blocks an unsigned exe that it does not know, and changing anything inside
   electron.exe (icon, version info, rcedit) turns it into such a file. The name and icon come from
   the shortcut and the window instead. Never change the contents of the exe here. */
'use strict';
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const EXE = 'Noam.exe';
const SHORTCUT = 'Noam';
const root = path.resolve(__dirname, '..');
const target = path.resolve(process.argv[2] || path.join(root, '..', 'Noam-App'));
const electronDist = path.join(root, 'node_modules', 'electron', 'dist');

function fail(msg) { console.error('Error: ' + msg); process.exit(1); }

if (process.platform !== 'win32') fail('this builds the Windows app, so run it on Windows.');
if (!fs.existsSync(path.join(electronDist, 'electron.exe'))) fail(`${path.join(electronDist, 'electron.exe')} is missing. Run npm ci first.`);
if (target === root || root.startsWith(target + path.sep) || target.startsWith(root + path.sep)) fail('the target folder must be outside the repository.');
if (fs.existsSync(target) && !fs.existsSync(path.join(target, EXE)) && fs.readdirSync(target).length) {
  fail('the target folder exists, is not empty and is not an earlier Noam install: ' + target);
}

console.log('Installing to ' + target);
fs.rmSync(target, { recursive: true, force: true });
fs.cpSync(electronDist, target, { recursive: true });
fs.renameSync(path.join(target, 'electron.exe'), path.join(target, EXE)); // rename only: the bytes stay Electron's
fs.rmSync(path.join(target, 'resources', 'default_app.asar'), { force: true });

const app = path.join(target, 'resources', 'app');
fs.mkdirSync(app, { recursive: true });
for (const f of fs.readdirSync(path.join(root, 'launcher'))) fs.copyFileSync(path.join(root, 'launcher', f), path.join(app, f));
fs.writeFileSync(path.join(app, 'project.txt'), root, 'utf8');

/* The shortcut needs an .ico; an ICO file may hold a PNG image as it is. */
const png = fs.readFileSync(path.join(root, 'icon.png'));
const ico = Buffer.alloc(22);
ico.writeUInt16LE(0, 0); ico.writeUInt16LE(1, 2); ico.writeUInt16LE(1, 4);
ico.writeUInt8(png.readUInt32BE(16) % 256, 6); ico.writeUInt8(png.readUInt32BE(20) % 256, 7); ico.writeUInt8(0, 8); ico.writeUInt8(0, 9); // 0 = 256 px
ico.writeUInt16LE(1, 10); ico.writeUInt16LE(32, 12); ico.writeUInt32LE(png.length, 14); ico.writeUInt32LE(22, 18);
const icon = path.join(target, 'Noam.ico');
fs.writeFileSync(icon, Buffer.concat([ico, png]));

/* Desktop shortcut, at the real desktop path (also when it lives in OneDrive). */
const ps = script => execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { encoding: 'utf8' }).trim();
const q = s => "'" + String(s).replace(/'/g, "''") + "'";
let shortcut = '';
try {
  shortcut = path.join(ps("[Environment]::GetFolderPath('Desktop')"), SHORTCUT + '.lnk');
  ps([
    '$s = (New-Object -ComObject WScript.Shell).CreateShortcut(' + q(shortcut) + ')',
    '$s.TargetPath = ' + q(path.join(target, EXE)),
    '$s.WorkingDirectory = ' + q(target),
    '$s.IconLocation = ' + q(icon + ',0'),
    "$s.Description = 'Noam calculator, updates from GitHub on every open'",
    '$s.Save()'
  ].join('; '));
} catch (err) {
  shortcut = '';
  console.warn('Could not create the desktop shortcut: ' + String(err.message).split('\n')[0]);
}

console.log('\nCreated: ' + path.join(target, EXE));
if (shortcut) console.log('Shortcut: ' + shortcut);
console.log(`Noam runs the code in ${root}, so keep that folder where it is.`);
