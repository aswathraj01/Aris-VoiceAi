const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { applyPreferenceRequest, parsePreferenceRequest, preferenceContext, readPreferences } = require('./preferences.cjs');

test('recognizes explicit remember and list requests only', () => {
  assert.deepEqual(parsePreferenceRequest('remember that I prefer short answers'), { action: 'remember', text: 'I prefer short answers' });
  assert.deepEqual(parsePreferenceRequest('please show my preferences'), { action: 'list' });
  assert.equal(parsePreferenceRequest('you should remember my password'), null);
});

test('stores preferences locally, deduplicates them, and makes them editable', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aris-preferences-'));
  const file = path.join(dir, 'preferences.json');
  try {
    const request = parsePreferenceRequest('remember that I like concise replies');
    applyPreferenceRequest(file, request);
    applyPreferenceRequest(file, request);
    assert.equal(readPreferences(file).length, 1);
    assert.match(preferenceContext(file), /concise replies/);
    const editable = JSON.parse(fs.readFileSync(file, 'utf8'));
    editable.preferences = [];
    fs.writeFileSync(file, JSON.stringify(editable));
    assert.equal(readPreferences(file).length, 0);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});

test('obvious credential requests are handled locally without saving or repeating them', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'aris-private-'));
  const file = path.join(dir, 'prefs.json');
  try {
    for (const label of ['password', 'PIN', 'API key', 'access token', 'credit card']) {
      const request = parsePreferenceRequest('remember my ' + label + ' is example');
      assert.deepEqual(request, { action: 'rejectSensitive' });
      const result = applyPreferenceRequest(file, request);
      assert.equal(result.ok, false);
      assert.doesNotMatch(result.text, /example/);
      assert(!fs.existsSync(file));
    }
  } finally { fs.rmdirSync(dir); }
});
