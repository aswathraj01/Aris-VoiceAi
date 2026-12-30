'use strict';
// Electron's npm wrapper downloads its runtime on first launch. Offline starts
// must either use the installed executable or give a local setup instruction.
const path = require('node:path');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const electron = process.env.ARIS_ELECTRON || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
if (!fs.existsSync(electron)) {
  console.error('Electron is missing. While online, run npm ci and npm run setup:electron.');
  process.exitCode = 1;
} else {
  const child = spawnSync(electron, [root, '--offline', ...process.argv.slice(2)], { stdio: 'inherit', cwd: root });
  if (child.error) console.error('Could not launch Electron:', child.error.message);
  process.exitCode = child.status ?? 1;
}
