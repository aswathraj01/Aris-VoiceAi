const test = require('node:test');
const assert = require('node:assert/strict');
const Conversation = require('./conversation.cjs');

test('memory is off at launch and stale completions cannot restore it', () => {
  const c = new Conversation();
  assert.equal(c.enabled, false);
  c.begin('private').complete('answer');
  const first = c.begin('another');
  assert.equal(first.messages.length, 1);
  c.toggle();
  first.complete('late');
  assert.equal(c.begin('new').messages.length, 1);
  const pending = c.begin('pending');
  c.clear();
  pending.complete('late');
  assert.equal(c.begin('new').messages.length, 1);
});

test('retain only three bounded pairs, then forget on clear or disable', () => {
  const c = new Conversation();
  c.toggle();
  for (let i = 0; i < 5; i++) c.begin(String(i)).complete('x'.repeat(2000));
  const messages = c.begin('next').messages;
  assert.equal(messages.length, 7);
  assert.equal(messages[0].content, '2');
  assert.equal(messages[1].content.length, 1000);
  assert.equal(messages[1].role, 'assistant');
  c.clear();
  assert(c.enabled);
  assert.equal(c.begin('new').messages.length, 1);
  c.begin('first').complete('reply');
  c.toggle();
  assert.equal(c.begin('new').messages.length, 1);
});
