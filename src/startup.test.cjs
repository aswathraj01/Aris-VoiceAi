const test = require('node:test');
const assert = require('node:assert/strict');
const { loginItem } = require('./startup.cjs');

test('login registration reads and writes the exact mode without touching Windows', () => {
  const exe = 'C:/ARIS Local Candidate/ARIS.exe';
  const writes = [];
  const fake = { isPackaged: true,
    setLoginItemSettings: item => writes.push(item),
    getLoginItemSettings: target => ({ openAtLogin: Boolean(writes.at(-1)?.openAtLogin &&
      target.path === exe && String(target.args) === String(writes.at(-1).args)) })
  };
  assert.equal(loginItem(fake, exe, true), false);
  assert.equal(writes.length, 0);
  assert.equal(loginItem(fake, exe, true, true), true);
  assert.deepEqual(writes[0].args, ['--offline']);
  assert.equal(loginItem(fake, exe, false), false);
  assert.equal(loginItem(fake, exe, true, false), false);
  assert.equal(loginItem(fake, exe, false, true), true);
  assert.deepEqual(writes.at(-1).args, []);
  assert.equal(loginItem({ isPackaged: false }, exe, true, true), false);
});
