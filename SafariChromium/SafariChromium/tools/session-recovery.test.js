const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  clearSession,
  readSession,
  validateSession,
  writeSession,
} = require('../session-recovery');

test('writes and reads a validated session with active tab', () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'safari-session-'));
  const filePath = path.join(directory, 'session.json');
  const session = {
    version: 1,
    savedAt: 123,
    activeIndex: 1,
    tabs: [{ url: 'https://github.com/', title: '' }, { url: 'safari://newtab', title: 'New Tab' }],
  };
  try {
    writeSession(filePath, session);
    assert.deepEqual(readSession(filePath), session);
    clearSession(filePath);
    assert.equal(readSession(filePath), null);
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

test('rejects unsupported, credential-bearing, and oversized sessions', () => {
  assert.throws(() => validateSession({
    version: 1, activeIndex: 0, tabs: [{ url: 'file:///etc/passwd' }],
  }), /unsupported website address/);
  assert.throws(() => validateSession({
    version: 1, activeIndex: 0, tabs: [{ url: 'https://user:pass@example.com/' }],
  }), /unsupported website address/);
  assert.throws(() => validateSession({
    version: 1, activeIndex: 0, tabs: Array(101).fill({ url: 'https://example.com/' }),
  }), /session is invalid/);
});
