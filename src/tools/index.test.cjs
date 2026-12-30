const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { extractFirstYouTubeVideoId, parseLocalRequest, runLocalRequest, searchFileNames } = require('./index.cjs');

test('parses only the supported local actions', () => {
  assert.deepEqual(parseLocalRequest('Hey Eris, open Chrome'), { name: 'openChrome' });
  assert.deepEqual(parseLocalRequest('search YouTube for ambient music'), { name: 'searchYouTube', query: 'ambient music' });
  assert.deepEqual(parseLocalRequest('open the first video'), { name: 'openFirstYouTubeResult' });
  assert.deepEqual(parseLocalRequest('Hey Iris, open YouTube and search for MrBeast Gaming videos and play one of the videos'), { name: 'searchAndPlayYouTube', query: 'MrBeast Gaming videos' });
  assert.deepEqual(parseLocalRequest('Hey Eris, open Google, open Chrome and search YouTube'), { name: 'openYouTube' });
  assert.deepEqual(parseLocalRequest('play one of the videos'), { name: 'openFirstYouTubeResult' });
  assert.deepEqual(parseLocalRequest('Can you open Chrome?'), { name: 'openChrome' });
  assert.deepEqual(parseLocalRequest('please open Gmail'), { name: 'openGmail' });
  assert.deepEqual(parseLocalRequest('find the file named invoice'), { name: 'searchFiles', query: 'invoice' });
  assert.equal(parseLocalRequest('run this powershell command'), null);
  assert.equal(parseLocalRequest('open Photoshop'), null);
});

test('searches filenames inside approved roots without reading file contents', async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'aris-search-'));
  try {
    fs.mkdirSync(path.join(root, 'nested'));
    fs.writeFileSync(path.join(root, 'nested', 'invoice-2026.txt'), 'unrelated body');
    fs.writeFileSync(path.join(root, 'notes.txt'), 'invoice appears only inside this file');
    const result = await searchFileNames('invoice', [root]);
    assert.deepEqual(result.matches.map((item) => item.name), ['invoice-2026.txt']);
    assert.equal(result.matches[0].path, path.join(root, 'nested', 'invoice-2026.txt'));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('rejects drive roots and has a useful empty-allowlist response', async () => {
  const result = await runLocalRequest({ name: 'searchFiles', query: 'tax' }, { approvedRoots: [] });
  assert.match(result.text, /No search folders are approved/);
  assert.equal(result.action, 'searchFiles');
});

test('launches only the preselected Chrome action without a shell', async () => {
  let captured;
  const launched = await runLocalRequest({ name: 'openGmail' }, {
    launchChrome: async (url, options) => {
      captured = { url, options };
    }
  });
  assert.equal(captured.url, 'https://mail.google.com/');
  assert.equal(launched.action, 'openGmail');
  assert.match(launched.text, /Gmail/);
});


test('opens the first YouTube result from the previous search in Chrome', async () => {
  let opened;
  const result = await runLocalRequest({ name: 'openFirstYouTubeResult' }, {
    lastYouTubeSearchQuery: 'ambient music',
    fetchImpl: async () => ({ ok: true, text: async () => '<script>{"videoRenderer":{"videoId":"abcdefghijk"}}</script>' }),
    launchChrome: async (url) => { opened = url; }
  });
  assert.equal(opened, 'https://www.youtube.com/watch?v=abcdefghijk');
  assert.equal(result.action, 'openFirstYouTubeResult');
  assert.equal(extractFirstYouTubeVideoId('{"videoId":"abcdefghijk"}'), 'abcdefghijk');
});


test('searches YouTube and plays the top result for a single natural voice command', async () => {
  let opened;
  const result = await runLocalRequest({ name: 'searchAndPlayYouTube', query: 'MrBeast Gaming videos' }, {
    fetchImpl: async (url) => { assert.match(url, /search_query=MrBeast%20Gaming%20videos/); return { ok: true, text: async () => '{"videoRenderer":{"videoId":"abcdefghijk"}}' }; },
    launchChrome: async (url) => { opened = url; }
  });
  assert.equal(opened, 'https://www.youtube.com/watch?v=abcdefghijk');
  assert.equal(result.action, 'searchAndPlayYouTube');
  assert.match(result.text, /started playing the top result/);
});

test('rejects quoted, negated and indirect browser actions', () => {
  for (const q of ['do not open Chrome', 'how do I open Gmail', "don’t play it", "don't play it",
    'he said open YouTube', 'explain how to search YouTube for cats', '"open Chrome"',
    'open gmail if possible', 'open chrome and delete files', 'irisopen chrome', 'never play one',
    'search YouTube for cats and do not play it', 'YouTube', 'open Gmail?']) assert.equal(parseLocalRequest(q), null, q);
  assert.equal(parseLocalRequest('play it').name, 'openFirstYouTubeResult');
  assert.equal(parseLocalRequest('open Google Chrome').name, 'openChrome');
});

test('cancelled searches cannot launch a video or a fallback page', async () => {
  for (const name of ['searchAndPlayYouTube', 'openFirstYouTubeResult']) {
    for (const late of [false, true]) {
      const c = new AbortController();
      let launches = 0, observed;
      const pending = runLocalRequest({ name, query: 'cats' }, {
        signal: c.signal, launchChrome: async () => { launches++; },
        fetchImpl: async (_, { signal }) => {
          observed = signal;
          await Promise.resolve();
          if (!late) signal.throwIfAborted();
          return { ok: true, text: async () => '{"videoId":"abcdefghijk"}' };
        }
      });
      c.abort();
      await assert.rejects(pending, { name: 'AbortError' });
      assert(observed.aborted);
      assert.equal(launches, 0);
    }
  }
});
test('aborted file search does not touch approved roots', async () => {
  await assert.rejects(searchFileNames('report', [], { signal: AbortSignal.abort() }), { name: 'AbortError' });
});

test('rejects root paths, network paths and folders reached through a junction', () => {
  const { normalizeRoots } = require('./index.cjs');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aris-root-'));
  try {
    fs.mkdirSync(path.join(dir, 'real', 'child'), { recursive: true });
    fs.symlinkSync(path.join(dir, 'real'), path.join(dir, 'alias'), 'junction');
    assert.deepEqual(normalizeRoots([path.parse(dir).root, '//network/share', '.', path.join(dir, 'alias', 'child')]), []);
    assert.equal(normalizeRoots([path.join(dir, 'real', 'child')]).length, 1);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
