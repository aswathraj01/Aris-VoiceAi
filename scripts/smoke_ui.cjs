'use strict';
// Run against a disposable copy of the application. Only the device boundary
// is replaced. No input/output device is opened and no Windows settings change.
const { _electron } = require('playwright-core');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawn, execFileSync } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const net = require('node:net');

async function freePort() {
  const socket = net.createServer();
  await new Promise((resolve, reject) => socket.on('error', reject).listen(0, '127.0.0.1', resolve));
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function run() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aris-ui-'));
  const install = path.join(dir, 'candidate');
  const local = process.env.LOCALAPPDATA;
  const python = process.env.ARIS_PYTHON || path.join(local, 'ARIS', 'venv', 'Scripts', 'python.exe');
  const model = process.env.ARIS_VOSK_MODEL_DIR || path.join(local, 'ARIS', 'models', 'vosk-model-small-en-us-0.15');
  let server, app, page;
  try {
    const packaged = process.argv.includes('--packaged');
    if (packaged) fs.cpSync(path.resolve('dist/win-unpacked'), install, { recursive: true });
    else {
      fs.mkdirSync(install);
      for (const item of ['package.json', 'src', 'voice', 'USER_RULES.md']) {
        fs.cpSync(path.resolve(item), path.join(install, item), { recursive: true });
      }
    }
    const voice = path.join(install, packaged ? 'resources' : '.', 'voice');
    const worker = path.join(voice, 'worker.py');
    const original = fs.readFileSync(worker, 'utf8');
    assert.equal(original.match(/import sounddevice as sd/g)?.length, 1);
    fs.copyFileSync(path.join(__dirname, 'fixture_audio.py'), path.join(voice, 'fixture_audio.py'));
    fs.writeFileSync(worker, original.replace('import sounddevice as sd', 'import fixture_audio as sd'));
    assert(!fs.readFileSync(worker, 'utf8').includes('sounddevice'));
    assert(fs.existsSync(python) && fs.existsSync(path.join(model, 'am')), 'Run voice setup first');
    for (const [name, text] of [['wake', 'Hey A.R.I.S.'], ['question', 'What is the capital of France?'], ['math', 'What is two plus two?'], ['follow', 'Repeat your last answer.'], ['timer', 'Set a timer for five seconds.']]) {
      execFileSync('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File',
        path.join(voice, 'synthesize.ps1'), path.join(dir, name + '.wav'), text], { windowsHide: true });
    }
    const host = '127.0.0.1:' + await freePort();
    server = spawn('ollama', ['serve'], { windowsHide: true, stdio: 'ignore',
      env: { ...process.env, OLLAMA_HOST: host, OLLAMA_NO_CLOUD: 'true', OLLAMA_KEEP_ALIVE: '0' } });
    let failure;
    server.on('error', error => { failure = error; });
    for (let i = 0; i < 60; i++) {
      await sleep(250);
      if (failure) throw failure;
      assert.equal(server.exitCode, null, 'Isolated Ollama failed');
      if (await fetch('http://' + host + '/api/tags').then(r => r.ok).catch(() => false)) break;
      assert(i < 59, 'Ollama startup timed out');
    }
    app = await _electron.launch({
      executablePath: packaged ? path.join(install, 'ARIS.exe') : process.env.ARIS_ELECTRON || require('electron'),
      args: [...(packaged ? [] : [install]), '--offline', '--no-startup-registration', '--user-data-dir=' + path.join(dir, 'profile')],
      env: { ...process.env, LOCALAPPDATA: dir, ARIS_FIXTURE: dir, ARIS_PYTHON: python,
        ARIS_VOSK_MODEL_DIR: model, ARIS_DEBUG: '0', ARIS_OLLAMA_URL: 'http://' + host + '/api/chat' }
    });
    page = await app.firstWindow();
    // Observe actual application fetch destinations without mocking Ollama.
    // Block browser requests and fail if the turn tries any external host.
    const rendererRequests = [];
    await page.route(/^https?:/, route => {
      rendererRequests.push(route.request().url());
      return route.abort();
    });
    await app.evaluate((_, expectedHost) => {
      const realFetch = globalThis.fetch;
      globalThis.testDestinations = [];
      globalThis.turns = [];
      globalThis.fetch = (input, options) => {
        const url = new URL(input.url || input);
        globalThis.testDestinations.push(url.href);
        if (url.protocol !== 'http:' || url.host !== expectedHost) throw new Error('External request');
        if (url.pathname === '/api/chat') globalThis.turns.push(JSON.parse(options.body).messages);
        return realFetch(input, options);
      };
    }, host);
    const waitState = state => page.locator('[data-state="' + state + '"]').waitFor({ timeout: 25000 });
    await waitState('idle');
    const avatar = page.locator('#avatar');
    assert.match(await avatar.getAttribute('aria-label'), /microphone off/);
    // Keep the native popup out of the user's way. Exercise the real
    // Electron menu template, sender check and callbacks in the test copy.
    await app.evaluate(({ Menu }) => {
      Menu.prototype.popup = function () { globalThis.testMenu = this; };
    });
    async function menuAction(id) {
      for (let attempt = 0; attempt < 50; attempt++) {
        if (await app.evaluate(() => Boolean(globalThis.testMenu))) break;
        await sleep(20);
      }
      const result = await app.evaluate((_, key) => {
        const menu = globalThis.testMenu;
        globalThis.testMenu = null;
        if (!menu || !['mic', 'cancel', 'settings', 'quit'].every(k => menu.getMenuItemById(k))) return false;
        const item = menu.getMenuItemById(key);
        if (!item.enabled) return false;
        item.click();
        return true;
      }, id);
      assert(result, 'Missing menu or disabled item: ' + id);
    }
    async function checkAvatar(state) {
      await waitState(state);
      const visible = await page.locator('.face:visible').evaluateAll(faces => faces.map(f => f.getAttribute('class')));
      assert.deepEqual(visible, ['face ' + state]);
      if (state !== 'speaking') assert.equal(await page.locator('#mouth').getAttribute('height'), '1');
      if (process.argv.includes('--capture') && ['idle', 'armed', 'paused', 'thinking', 'interrupted'].includes(state)) {
        await page.screenshot({ path: 'docs/aris-' + state + '.png', omitBackground: true });
      }
      const info = await page.locator('.panel').evaluate(el => ({
        transparent: getComputedStyle(el).backgroundColor === 'rgba(0, 0, 0, 0)' &&
          getComputedStyle(el).backgroundImage === 'none' && getComputedStyle(el).borderWidth === '0px',
        name: el.querySelector('[role=status]').textContent,
        characterOnly: el.clientWidth === 124 && el.clientHeight === 166 &&
          el.querySelectorAll('button').length === 1 && el.querySelector('button').innerText === '' &&
          getComputedStyle(el.querySelector('button')).backgroundColor === 'rgba(0, 0, 0, 0)' &&
          getComputedStyle(el.querySelector('.sr-only')).clipPath === 'inset(50%)',
        fits: el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth
      }));
      assert(info.characterOnly && info.transparent && info.name && info.fits, JSON.stringify(info));
      console.log('Avatar:', state, info.name);
    }
    await checkAvatar('idle');
    for (const [value, expected, label] of [
      ['working', 'working', 'Working'], ['unknown', 'paused', 'Voice unavailable'],
      ['constructor', 'paused', 'Voice unavailable'], ['idle', 'idle', 'Microphone off']
    ]) {
      await app.evaluate(({ BrowserWindow }, state) =>
        BrowserWindow.getAllWindows()[0].webContents.send('aris:status', state), value);
      await waitState(expected);
      assert.equal(await page.locator('#status').textContent(), label);
      assert.equal(await page.locator('.face:visible').count(), 1);
    }
    await page.evaluate(() => {
      window.historyForTest = [];
      window.mouthFrames = [];
      const mouth = document.getElementById('mouth');
      new MutationObserver(() => window.mouthFrames.push(mouth.getAttribute('height')))
        .observe(mouth, { attributes: true, attributeFilter: ['height'] });
      for (const event of ['onStatus', 'onDetail', 'onMessage']) {
        window.aris[event](value => window.historyForTest.push(value));
      }
    });
    fs.writeFileSync(path.join(dir, 'fail-once'), '');
    await page.keyboard.press('Tab');
    assert(await avatar.evaluate(el => document.activeElement === el));
    await page.keyboard.press('Enter');
    assert.match(await avatar.getAttribute('aria-label'), /microphone off/);
    await menuAction('mic');
    await checkAvatar('paused');
    assert.match(await page.locator('#detail').innerText(), /Microphone could not start/);
    await avatar.click({ button: 'right' });
    assert.equal(await app.evaluate(() => globalThis.testMenu.getMenuItemById('memory').checked), false);
    await menuAction('memory');
    await avatar.click();
    assert.equal(await app.evaluate(() => globalThis.testMenu.getMenuItemById('memory').checked), true);
    await menuAction('mic');
    await checkAvatar('armed');
    await page.waitForFunction(() => Number(document.getElementById('mouth').getAttribute('height')) > 1);
    await checkAvatar('listening');
    if (process.argv.includes('--capture')) {
      await page.mouse.click(4, 4);
      await page.screenshot({ path: 'docs/aris-listening.png', omitBackground: true });
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    assert.equal(await page.locator('.bot').evaluate(el => el.getAnimations({ subtree: true }).length), 0);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await checkAvatar('thinking');
    await page.waitForFunction(() => window.historyForTest.some(x => /thinking locally with/i.test(x)));
    await page.evaluate(() => { window.mouthFrames = []; });
    await page.waitForFunction(() => Number(document.getElementById('mouth').getAttribute('height')) >= 3,
      null, { timeout: 130000 });
    if (process.argv.includes('--capture')) {
      await page.screenshot({ path: 'docs/aris-speaking.png', omitBackground: true });
    }
    await page.waitForFunction(() => window.historyForTest.filter(x => x === 'listening').length > 1);
    await waitState('listening');
    const mouthHeights = await page.evaluate(() => [...new Set(window.mouthFrames)]);
    assert(mouthHeights.length >= 3, 'Expected variable SAPI volume');
    console.log('Playback mouth heights', mouthHeights);
    const history = await page.evaluate(() => window.historyForTest);
    console.log(history);
    assert(history.some(x => /\bParis\b/i.test(x)), 'Expected a correct spoken answer');
    assert(history.some(x => /capital of france/i.test(x)));
    assert(history.some(x => x.startsWith('Wake word heard. One moment')));
    const samples = fs.readFileSync(path.join(dir, 'speech.txt'), 'utf8').trim().split(/\s+/).map(Number);
    assert(samples.length === 2 && samples.every(n => n > 1000));
    console.log('Non-silent SAPI sample counts', samples);
    await page.waitForFunction(() => window.historyForTest.includes('The answer is 4.'));
    await waitState('listening');
    assert.equal(fs.readFileSync(path.join(dir, 'speech.txt'), 'utf8').trim().split('\n').length, 3);
    await page.waitForFunction(() => window.historyForTest.filter(x => x === 'listening').length >= 4,
      null, { timeout: 130000 });
    const turns = await app.evaluate(() => globalThis.turns);
    assert.deepEqual(turns.map(t => t.length), [2, 4]);
    assert.deepEqual(turns[1][1], turns[0][1]);
    assert.equal(turns[1][2].role, 'assistant');
    assert.match(turns[1][2].content, /Paris/i);
    console.log('Verified follow-up context, excluding arithmetic');
    await avatar.click();
    await menuAction('clear-memory');
    await page.waitForFunction(() => window.historyForTest.includes('Timer set for 5 seconds.'));
    await page.waitForFunction(() => window.historyForTest.includes('Timer finished.'));
    await page.waitForFunction(() => window.historyForTest.filter(x => x === 'listening').length >= 6);
    await waitState('listening');
    const counts = fs.readFileSync(path.join(dir, 'speech.txt'), 'utf8').trim().split(/\s+/).map(Number);
    assert.equal(counts.length, 6);
    assert(counts.slice(-2).every(n => n > 1000));
    console.log('Timer confirmation and completion samples', counts.slice(-2));
    // Allow one real silence timeout, then interrupt an acknowledgment
    // held by the fake playback sink. The new worker must only await wake.
    await waitState('armed');
    execFileSync('powershell.exe', ['-NoProfile', '-STA', '-ExecutionPolicy', 'Bypass', '-File',
      path.join(voice, 'synthesize.ps1'), path.join(dir, 'wake.wav'), 'Hey Iris'], { windowsHide: true });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => { window.mouthFrames = []; });
    fs.writeFileSync(path.join(dir, 'hold'), '');
    await avatar.click();
    await menuAction('cancel');
    await checkAvatar('speaking');
    for (let i = 0; i < 100 && !fs.existsSync(path.join(dir, 'playing')); i++) await sleep(100);
    assert(fs.existsSync(path.join(dir, 'playing')));
    await sleep(500);
    assert(await page.evaluate(() => window.mouthFrames.every(n => n === '1')));
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.keyboard.press('Escape');
    await checkAvatar('interrupted');
    await waitState('armed');
    await avatar.click({ button: 'right' });
    await menuAction('mic');
    await waitState('idle');
    assert.match(await avatar.getAttribute('aria-label'), /microphone off/);
    const destinations = await app.evaluate(() => globalThis.testDestinations);
    const pair = ['http://' + host + '/api/tags', 'http://' + host + '/api/chat'];
    assert.deepEqual(destinations, [...pair, ...pair]);
    assert.deepEqual(rendererRequests, []);
    console.log('Only local model inventory and chat fetched', destinations);
    console.log('PASS: startup, consent, wake, recognition, local inference, speech, follow-up, cancel, off');
  } catch (error) {
    if (page) console.error(await page.evaluate(() => [document.body.innerText, window.historyForTest]).catch(() => 'closed'));
    throw error;
  } finally {
    if (app) await app.close().catch(() => {});
    if (server && server.exitCode === null) server.kill();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
