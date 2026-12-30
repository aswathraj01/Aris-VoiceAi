const test = require('node:test');
const assert = require('node:assert/strict');
const { parseAudioRequest, resolveDevice, validateAudioSettings } = require('./audio.cjs');

const devices = [
  { id: 'mic-1', name: 'USB Microphone', hostApi: 'WASAPI' },
  { id: 'out-1', name: 'Speakers (Realtek)', hostApi: 'WASAPI' },
  { id: 'out-2', name: 'Speakers (Realtek)', hostApi: 'DirectSound' }
];

test('parses only clear ARIS microphone and output switching phrases', () => {
  assert.deepEqual(parseAudioRequest('switch ARIS microphone to USB Microphone'), { kind: 'input', query: 'USB Microphone' });
  assert.deepEqual(parseAudioRequest('please change the ARIS output to Speakers (Realtek)'), { kind: 'output', query: 'Speakers (Realtek)' });
  assert.equal(parseAudioRequest('change my mind about the microphone'), null);
});

test('resolves exact names, unique partial names, and default without ambiguity', () => {
  assert.deepEqual(resolveDevice('USB Microphone', devices), { id: 'mic-1', name: 'USB Microphone' });
  assert.equal(resolveDevice('Realtek', devices).error.includes('more than one'), true);
  assert.equal(resolveDevice('speakers', devices).error.includes('more than one'), true);
  assert.deepEqual(resolveDevice('Speakers (Realtek) — WASAPI', devices), { id: 'out-1', name: 'Speakers (Realtek)' });
  assert.deepEqual(resolveDevice('system default', devices), { id: '', name: 'Windows default' });
});

test('validates persisted choices against the discovered device list', () => {
  assert.deepEqual(validateAudioSettings({ inputDeviceId: 'bad', outputDeviceId: 'out-2', allowVoiceDeviceSwitching: true }, { inputs: devices.slice(0, 1), outputs: devices.slice(1) }), { inputDeviceId: '', outputDeviceId: 'out-2', allowVoiceDeviceSwitching: true });
});

test('rejects blank device queries instead of selecting the only discovered device', () => {
  for (const query of ['', '  ', '""', null]) {
    assert.equal(resolveDevice(query, devices.slice(0, 1)).error, 'Please specify an audio device name.');
  }
});

test('ignores malformed device entries during resolution and setting validation', () => {
  const malformed = [null, {}, undefined, devices[0]];
  assert.deepEqual(resolveDevice('USB Microphone', malformed), { id: 'mic-1', name: 'USB Microphone' });
  assert.deepEqual(validateAudioSettings({ inputDeviceId: 'mic-1', outputDeviceId: 'bad' }, { inputs: malformed, outputs: [null] }), { inputDeviceId: 'mic-1', outputDeviceId: '', allowVoiceDeviceSwitching: false });
});

test('startup restores both audio routes without arming and preserves them on save', () => {
  const fs = require('node:fs');
  const path = require('node:path');
  const vm = require('node:vm');
  const source = fs.readFileSync(path.join(__dirname, 'main.cjs'), 'utf8');
  for (const saved of [null, { audioInputDeviceId: 'headset-mic', audioOutputDeviceId: 'headphones' }]) {
    const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'aris-settings-'));
    try {
      const file = path.join(dir, 'settings.json');
      if (saved) fs.writeFileSync(file, JSON.stringify(saved));
      const messages = [];
      let ready;
      const electron = {
        app: { getPath: () => dir, getVersion: () => 'test', requestSingleInstanceLock: () => true,
          setAppUserModelId() {}, on() {}, whenReady: () => ({ then(fn) { ready = fn; } }) },
        screen: { on() {} }, ipcMain: { handle() {} }
      };
      const api = vm.runInNewContext(source + `
        createOverlay = createTray = registerShortcuts = () => {};
        voiceWorker = { stdin: { writable: true, write: capture } };
        ({ saveSettings, handleWorkerMessage })`, {
        require: name => name === 'electron' ? electron : require(name),
        process: { argv: ['--offline'], env: {} },
        capture: data => messages.push(JSON.parse(data))
      });
      ready();
      api.handleWorkerMessage({ type: 'ready' });
      assert.deepEqual(messages, [{ action: 'configure_audio', inputDeviceId: saved?.audioInputDeviceId ?? '',
        outputDeviceId: saved?.audioOutputDeviceId ?? '', conversationTimeoutSeconds: 15 }]);
      api.saveSettings();
      const result = JSON.parse(fs.readFileSync(file, 'utf8'));
      assert.equal(result.audioInputDeviceId, saved?.audioInputDeviceId ?? '');
      assert.equal(result.audioOutputDeviceId, saved?.audioOutputDeviceId ?? '');
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
});
