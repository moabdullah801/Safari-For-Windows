const test = require('node:test');
const assert = require('node:assert/strict');
const { stripWumbuUserAgent } = require('../user-agent');

test('removes Wumbu and Electron product tokens from the default user agent', () => {
  assert.equal(
    stripWumbuUserAgent('Mozilla/5.0 Chrome/160.0.8172.0 Wumbu/1.0.6 Electron/46.0.0 Safari/537.36'),
    'Mozilla/5.0 Chrome/160.0.8172.0 Safari/537.36',
  );
});
