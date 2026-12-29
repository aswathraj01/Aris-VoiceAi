'use strict';
// Compile only. Do not launch the unsigned installer or any generated helper.
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { version } = require('../package.json');

process.chdir(path.resolve(__dirname, '..'));
const root = 'dist/win-unpacked';
const files = [];
const dirs = [];
function walk(dir) {
  for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
    if (entry.isSymbolicLink() || !/^[\w .@+-]+$/.test(entry.name)) throw Error('Unsafe entry: ' + entry.name);
    const relative = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      dirs.push(relative);
      walk(relative);
    } else if (entry.isFile()) files.push(relative);
    else throw Error('Unsupported entry: ' + relative);
  }
}
walk('');
for (const required of ['ARIS.exe', 'resources\\app.asar', 'resources\\voice\\worker.py',
  'resources\\voice\\synthesize.ps1', 'resources\\scripts\\setup_voice.ps1']) {
  if (!files.includes(required)) throw Error('Missing ' + required);
}
const install = [];
const remove = [];
for (const item of files.sort()) {
  const dir = path.dirname(item);
  install.push('SetOutPath "$INSTDIR' + (dir === '.' ? '' : '\\' + dir) + '"',
    'File "..\\dist\\win-unpacked\\' + item + '"');
  if (item !== 'ARIS.exe') remove.push('Delete "$INSTDIR\\' + item + '"');
}
for (const dir of dirs.reverse()) remove.push('RMDir "$INSTDIR\\' + dir + '"');
fs.writeFileSync('dist/candidate-files.nsh', install.join('\r\n') + '\r\n');
fs.writeFileSync('dist/candidate-remove.nsh', remove.join('\r\n') + '\r\n');
execFileSync(process.env.MAKENSIS || 'makensis.exe',
  ['/V2', '/DVERSION=' + version, 'scripts/candidate.nsi'], { stdio: 'inherit' });
const exe = 'dist/ARIS-' + version + '-x64-user-unsigned.exe';
const digest = createHash('sha256').update(fs.readFileSync(exe)).digest('hex');
fs.writeFileSync(exe + '.sha256', digest + '  ' + path.basename(exe) + '\n');
console.log(files.length, 'payload files', digest, exe);
