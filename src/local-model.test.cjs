const test = require('node:test');
const assert = require('node:assert/strict');
const { localChatUrl, requireLocalModel } = require('./local-model.cjs');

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
