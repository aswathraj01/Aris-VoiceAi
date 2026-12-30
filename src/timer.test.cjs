'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createTimer } = require('./timer.cjs');

test('timer rejects invalid input and never replaces a running timer', () => {
  let now = 0;
  const clock = { now: () => now, setTimeout() {}, clearTimeout() {} };
  const timer = createTimer(assert.fail, clock);
  for (const q of ['timer zero seconds', 'set a timer for 25 hours', 'timer 5 seconds and open chrome']) {
    assert.match(timer.command(q), /Try/);
    assert(!timer.running());
  }
  assert.equal(timer.command('what time is it'), null);
  assert.match(timer.command('set a timer for twenty five minutes'), /25 minutes/);
  assert.match(timer.command('start timer for 2 hours'), /already/);
  now = 61500;
  assert.equal(timer.command('timer status'), '23 minutes 59 seconds remaining.');
  assert.match(timer.command('cancel timer'), /cancelled/);
  assert.match(timer.command('cancel timer'), /No timer/);
});

test('stale callbacks are harmless and busy speech defers completion exactly once', () => {
  let now = 0, busy = true;
  const jobs = [], spoken = [];
  const timer = createTimer(text => !busy && spoken.push(text), {
    now: () => now, setTimeout: fn => jobs.push(fn), clearTimeout() {}
  });
  timer.command('timer one second');
  timer.cancel();
  timer.command('timer two seconds');
  now = 2500;
  jobs[0]();
  assert(timer.running());
  jobs[1]();
  assert.deepEqual(spoken, []);
  busy = false;
  timer.flush();
  timer.flush();
  assert.deepEqual(spoken, ['Timer finished.']);
  assert(!timer.running());
});

test('offline main routes commands to speech without fetch or device startup', async () => {
  const vm = require('node:vm');
  const source = require('node:fs').readFileSync(__dirname + '/main.cjs', 'utf8');
  const events = [];
  const electron = {
    app: { setAppUserModelId() {}, on() {}, whenReady: () => ({ then() {} }) },
    ipcMain: { handle() {} }
  };
  let requests = 0;
  const api = vm.runInNewContext(source + `
    ({
      defaults: [wakeWordEnabled, memory.enabled, timer.running()],
      connect() {
        wakeWordEnabled = voiceReady = true;
        voiceWorker = { stdin: { writable: true, write: capture }, kill() {} };
      },
      answerLocally, toggleWakeWord, running: timer.running, receiveVoiceLine,
      snapshot: () => [wakeWordEnabled, Boolean(voiceWorker), status, timer.running(), detail],
      listen() { setStatus('listening'); timer.flush(); }
    })`, {
    require: name => name === 'electron' ? electron : require(name),
    process: { argv: ['--offline'], env: {} }, setTimeout, clearTimeout, AbortController,
    capture: data => events.push(JSON.parse(data)),
    fetch() { requests++; throw Error('Unexpected network'); }
  });
  assert.deepEqual([...api.defaults], [false, false, false]);
  api.connect();
  for (const q of ['help', 'what time is it', 'what is the date', 'two plus two',
    'set a timer for five minutes', 'timer status', 'cancel timer', 'timer one second']) {
    await api.answerLocally(q);
  }
  api.listen();
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal(events.length, 9);
  assert(events.every(e => e.action === 'speak'));
  assert.equal(events.at(-1).text, 'Timer finished.');
  await api.answerLocally('timer one hour');
  assert(api.running());
  api.toggleWakeWord();
  assert(!api.running());
  for (const line of ['private malformed text', 'null', '{"type":"bad"}',
    '{"type":"transcript","text":3}', '{"type":"playback","levels":[5]}']) {
    api.connect();
    await api.answerLocally('timer one minute');
    api.receiveVoiceLine(line);
    const state = [...api.snapshot()];
    assert.deepEqual(state.slice(0, 4), [false, false, 'paused', false]);
    assert.doesNotMatch(state[4], /private/);
  }
  assert.equal(requests, 0);
});
