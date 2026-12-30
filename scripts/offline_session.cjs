'use strict';
// Start a private, cloud-disabled Ollama process. No downloads or device access.
const path = require('node:path');
const os = require('node:os');
const fs = require('node:fs');
const net = require('node:net');
const { spawn, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { setTimeout: delay } = require('node:timers/promises');
const { selectModel, localChatUrl } = require('../src/local-model.cjs');

function checkVoice(root, python, model, execute = execFileSync) {
  const options = { cwd: root, stdio: 'inherit', windowsHide: true, timeout: 90000 };
  try {
    execute(python, ['-B', 'scripts/smoke_worker.py', model], options);
  } catch {
    throw Error('Vosk startup failed. Check the Python environment and extracted speech model.');
  }
  try {
    execute(python, ['-B', 'scripts/smoke_audio_route.py'], options);
  } catch {
    throw Error('Local speech synthesis failed. Check Windows PowerShell and the installed English SAPI voice.');
  }
}

async function checkInference(host, tags, explicit, request = fetch) {
  const name = selectModel(tags, explicit);
  const url = localChatUrl('http://' + host + '/api/chat');
  try {
    const response = await request(url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(120000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: name, stream: false, think: false, keep_alive: 0,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        options: { num_predict: 16, temperature: 0 }
      })
    });
    if (!response.ok) throw Error();
    const result = await response.json();
    if (result?.error || result?.done !== true || result.message?.role !== 'assistant' ||
        typeof result.message.content !== 'string' || !result.message.content.trim()) throw Error();
  } catch {
    throw Error('Local Ollama inference failed. Check available memory and verify the downloaded model can answer.');
  }
  return name;
}

async function run() {
  if (!process.env.LOCALAPPDATA) throw Error('Windows LOCALAPPDATA is required for the offline voice check.');
  const root = path.resolve(__dirname, '..');
  const voice = path.join(process.env.LOCALAPPDATA, 'ARIS');
  const python = process.env.ARIS_PYTHON || path.join(voice, 'venv', 'Scripts', 'python.exe');
  const model = process.env.ARIS_VOSK_MODEL_DIR || path.join(voice, 'models', 'vosk-model-small-en-us-0.15');
  const electron = process.env.ARIS_ELECTRON || path.join(root, 'node_modules', 'electron', 'dist', 'electron.exe');
  if (!fs.existsSync(electron)) throw Error('Electron is missing. While online, run npm ci and npm run setup:electron.');
  for (const asset of [python, path.join(model, 'am', 'final.mdl'), electron, path.join(root, 'voice', 'synthesize.ps1')]) {
    if (!fs.existsSync(asset)) throw Error('Missing local asset: ' + asset);
  }
  checkVoice(root, python, model);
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
    console.log('Testing local inference with a fixed prompt. Model loading can take up to two minutes.');
    const name = await checkInference(host, tags, process.env.ARIS_OLLAMA_MODEL);
    console.log('Local inference passed:', name, 'at', host, 'with cloud disabled');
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
module.exports = { checkVoice, checkInference };
if (require.main === module) run().catch(error => { console.error(error.message); process.exitCode = 1; });
