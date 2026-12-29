const test = require('node:test');
const assert = require('node:assert/strict');
const { utility, control } = require('./utility.cjs');
test('time, date and help use the local clock', () => {
  const now = new Date(2026, 11, 29, 13, 5);
  assert.match(utility('what time is it?', now), /1:05\sPM/);
  assert.equal(utility('what is the date', now), 'Tuesday, December 29, 2026');
  assert.match(utility('help'), /six times seven/);
});
test('bounded arithmetic only', () => {
  for (const [q, n] of [['two plus two',4],['calculate six times seven',42],['what is five minus seven',-2],['5 divided by 2',2.5],['4 multiplied by 3',12]]) {
    assert.equal(utility(q), 'The answer is ' + n + '.');
  }
  assert.match(utility('one divided by zero'), /cannot/);
  assert.match(utility('one divided by three'), /Approximately 0.333333/);
  assert.match(utility('calculate 1234567 plus 4'), /Try/);
  assert.match(utility('calculate process.exit()'), /Try/);
  assert.equal(utility('two plus two and open Chrome'), null);
});
test('only complete commands stop or disarm', () => {
  assert.equal(control('Stop.'), 'cancel');
  assert.equal(control('turn microphone off'), 'off');
  for (const q of ['stop the bus','cancel my flight','enable microphone']) assert.equal(control(q), null);
});
