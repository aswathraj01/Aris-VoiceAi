'use strict';
// Start a private, cloud-disabled Ollama process. No downloads or device access.
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { selectModel } = require('../src/local-model.cjs');

async function run() {
  const root = path.resolve(__dirname, '..');
  const voice = path.join(process.env.LOCALAPPDATA, 'ARIS');
  const python = process.env.ARIS_PYTHON || path.join(voice, 'venv', 'Scripts', 'python.exe');
  const model = process.env.ARIS_VOSK_MODEL_DIR || path.join(voice, 'models', 'vosk-model-small-en-us-0.15');
  const electron = process.env.ARIS_ELECTRON || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
  for (const asset of [python, path.join(model, 'am', 'final.mdl'), electron, path.join(root, 'voice', 'synthesize.ps1')]) {
    if (!fs.existsSync(asset)) throw Error('Missing local asset: ' + asset);
  }
  execFileSync(python, ['-B', 'scripts/smoke_worker.py', model], {
    cwd: root, stdio: 'inherit', windowsHide: true, timeout: 90000
  });
  const socket = net.createServer();
  socket.listen(0, '127.0.0.1');
  await once(socket, 'listening');
  const host = '127.0.0.1:' + socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  let profile;
  const server = spawn('ollama', ['serve'], { windowsHide: true, stdio: 'ignore',
    env: { ...process.env, OLLAMA_HOST: host, OLLAMA_NO_CLOUD: 'true', OLLAMA_KEEP_ALIVE: '0' } });
  try {
    await once(server, 'spawn');
    let tags;
    for (let i = 0; i < 60; i++) {
      await delay(250);
      if (server.exitCode !== null) throw Error('Private Ollama server exited');
      try {
        const response = await fetch('http://' + host + '/api/tags', {
          redirect: 'error', signal: AbortSignal.timeout(1500)
        });
        if (response.ok) { tags = await response.json(); break; }
      } catch { /* Loopback server is still starting. */ }
    }
    if (!tags) throw Error('Private Ollama server did not start');
    const name = selectModel(tags, process.env.ARIS_OLLAMA_MODEL);
    console.log('Local model:', name, 'at', host, 'with cloud disabled');
    if (!process.argv.includes('--session')) return;
    console.log('Microphone starts off. Quit ARIS from the tray to end this session.');
    profile = fs.mkdtempSync(path.join(os.tmpdir(), 'aris-offline-session-'));
    const child = spawn(electron, [root, '--offline', '--no-startup-registration', '--user-data-dir=' + profile], {
      cwd: root, stdio: 'inherit', env: { ...process.env, ARIS_PYTHON: python,
        ARIS_VOSK_MODEL_DIR: model, ARIS_OLLAMA_MODEL: name,
        ARIS_OLLAMA_URL: 'http://' + host + '/api/chat', ARIS_OLLAMA_MANAGED: '1', LOCALAPPDATA: profile, ARIS_DEBUG: '0' }
    });
    const [code] = await once(child, 'exit');
    if (code !== 0) throw Error('Electron exited with status ' + code);
  } finally {
    if (server.pid && server.exitCode === null) server.kill();
    if (profile) fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5 });
  }
}
run().catch(error => { console.error(error.message); process.exitCode = 1; });
