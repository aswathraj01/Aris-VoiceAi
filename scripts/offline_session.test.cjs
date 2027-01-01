'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { checkVoice, checkInference } = require('./offline_session.cjs');

const host = '127.0.0.1:41234';
const local = { name: 'qwen2.5-coder:7b', size: 1, digest: 'fixture' };
const tags = { models: [local] };

test('offline voice check runs worker and silent playback probe in the selected environment', () => {
  const calls = [];
  checkVoice('project', 'venv/python', 'custom model', (python, args, options) => {
    assert.equal(python, 'venv/python');
    assert.equal(options.cwd, 'project');
    assert.equal(options.windowsHide, true);
    assert(options.timeout > 0);
    calls.push(args);
  });
  assert.deepEqual(calls, [
    ['-B', 'scripts/smoke_worker.py', 'custom model'],
    ['-B', 'scripts/smoke_audio_route.py']
  ]);
});

test('voice failures stop preflight at the failing stage', () => {
  for (const [stage, message] of [[1, /Vosk startup/], [2, /SAPI voice/]]) {
    let calls = 0;
    assert.throws(() => checkVoice('.', 'python', 'model', () => {
      if (++calls === stage) throw Error('failed');
    }), message);
    assert.equal(calls, stage);
  }
});

test('inference uses a short fixed prompt with a bounded local-only request', async () => {
  const name = await checkInference(host, tags, undefined, async (url, options) => {
    assert.equal(url.href, 'http://' + host + '/api/chat');
    assert.equal(options.method, 'POST');
    assert.equal(options.redirect, 'error');
    assert(options.signal instanceof AbortSignal);
    const body = JSON.parse(options.body);
    assert.equal(body.model, local.name);
    assert.deepEqual(body.messages, [{ role: 'user', content: 'Reply with OK.' }]);
    assert.equal(body.stream, false);
    assert.equal(body.keep_alive, 0);
    assert.equal(body.options.num_predict, 16);
    return { ok: true, json: async () => ({ done: true, message: { role: 'assistant', content: 'OK' } }) };
  });
  assert.equal(name, local.name);
});

test('invalid host, missing model and cloud metadata block requests', async () => {
  let calls = 0;
  for (const [endpoint, models] of [['example.invalid', [local]], [host, []], [host, [{ ...local, remote_host: 'remote' }]]]) {
    await assert.rejects(checkInference(endpoint, { models }, undefined, () => { calls++; }));
  }
  assert.equal(calls, 0);
});

test('a model listed in inventory must actually return a completed reply', async () => {
  for (const result of [
    { ok: false }, { ok: true, json: async () => ({ error: 'out of memory' }) },
    { ok: true, json: async () => ({ done: false, message: { role: 'assistant', content: 'OK' } }) },
    { ok: true, json: async () => ({ done: true, message: { role: 'assistant', content: ' ' } }) }
  ]) {
    await assert.rejects(checkInference(host, tags, undefined, async () => result), /Local Ollama inference failed/);
  }
  await assert.rejects(checkInference(host, tags, undefined, async () => { throw Error('timeout'); }), /inference failed/);
});

test('offline entry points fail without downloading a missing Electron runtime', () => {
  const { spawnSync } = require('node:child_process');
  const path = require('node:path');
  for (const script of ['start_offline.cjs', 'offline_session.cjs']) {
    const result = spawnSync(process.execPath, [path.join(__dirname, script)], {
      encoding: 'utf8', timeout: 5000, env: { ...process.env, LOCALAPPDATA: __dirname,
        ARIS_ELECTRON: path.join(__dirname, 'absent-electron.exe') }
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /npm run setup:electron/);
  }
});

test('automatic selection skips unusable primary metadata but never overrides a pin', async () => {
  for (const invalid of [{ size: 0 }, { digest: '' }, { digest: '  ' }, { remote_host: 'remote' }, { remote_model: 'cloud' }]) {
    const primary = { ...local, name: 'qwen3:8b', ...invalid };
    const inventory = { models: [primary, local] };
    const calls = [];
    const request = async (url, options) => {
      calls.push([url.hostname, JSON.parse(options.body).model]);
      return { ok: true, json: async () => ({ done: true, message: { role: 'assistant', content: 'OK' } }) };
    };
    assert.equal(await checkInference(host, inventory, undefined, request), local.name);
    await assert.rejects(checkInference(host, inventory, primary.name, request), /downloaded local model/);
    await assert.rejects(checkInference(host, { models: [primary, { ...local, size: 0 }] }, undefined, request));
    assert.deepEqual(calls, [['127.0.0.1', local.name]]);
  }
});
