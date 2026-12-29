const test = require('node:test');
const assert = require('node:assert/strict');
const { localChatUrl, requireLocalModel, selectModel, allowTool } = require('./local-model.cjs');

test('only explicit loopback HTTP chat endpoints are allowed', () => {
  for (const host of ['127.0.0.1', 'localhost', '[::1]']) assert.equal(localChatUrl('http://' + host + ':11434/api/chat').pathname, '/api/chat');
  for (const url of ['https://example.org/api/chat', 'http://127.0.0.1.example.org/api/chat', 'http://localhost/api/pull', 'http://user@localhost/api/chat', 'http://localhost/api/chat?forward=1']) assert.throws(() => localChatUrl(url));
});
test('requires downloaded model and rejects cloud-backed entries', () => {
  const local = { name: 'qwen3:8b', size: 1234, digest: 'abc' };
  assert.equal(requireLocalModel({models: [local]}, local.name), local);
  assert.throws(() => requireLocalModel({models: []}, local.name));
  assert.throws(() => requireLocalModel({models: [{...local, remote_host: 'elsewhere'}]}, local.name));
  assert.throws(() => requireLocalModel({models: [{...local, size: 0}]}, local.name));
});

test('automatic model choice respects explicit selection and refuses cloud metadata', () => {
  const coder = { name: 'qwen2.5-coder:7b', size: 10, digest: 'abc' };
  const primary = { ...coder, name: 'qwen3:8b' };
  assert.equal(selectModel({ models: [coder] }), coder.name);
  assert.equal(selectModel({ models: [coder, primary] }), primary.name);
  assert.throws(() => selectModel({ models: [coder] }, primary.name));
  assert.throws(() => selectModel({ models: [{ ...coder, remote_model: 'cloud' }] }));
});

test('offline mode blocks browser and unknown tools by default', () => {
  for (const name of ['openChrome', 'openGoogle', 'openGmail', 'searchYouTube', 'unknown']) {
    assert.equal(allowTool({ name }, true), false);
    assert.equal(allowTool({ name }, false), true);
  }
  assert.equal(allowTool({ name: 'searchFiles' }, true), true);
});

test('model problems give distinct local recovery advice without speaking raw configuration', () => {
  const { modelGuidance } = require('./local-model.cjs');
  for (const [models, expected] of [[[null], /No matching/], [[{ name: 'private', remote_host: 'private' }], /remote or incomplete/]]) {
    assert.throws(() => selectModel({models}, 'private'), error => {
      assert.match(modelGuidance(error), expected);
      assert.doesNotMatch(modelGuidance(error), /private|pull/);
      return true;
    });
  }
  assert.match(modelGuidance(Error('fetch failed')), /Start Ollama/);
  assert.match(modelGuidance(Error('Local model returned HTTP 500')), /could not answer/);
});
