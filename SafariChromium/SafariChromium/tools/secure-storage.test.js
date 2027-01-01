const test = require('node:test');
const assert = require('node:assert/strict');
const { createSafeStorageAdapter } = require('../secure-storage');

test('uses Electron asynchronous safeStorage APIs', async () => {
  let decryptCalls = 0;
  const adapter = createSafeStorageAdapter({
    isAsyncEncryptionAvailable: async () => true,
    encryptStringAsync: async (value) => Buffer.from(`enc:${value}`),
    decryptStringAsync: async (value) => ({
      shouldReEncrypt: decryptCalls++ === 0,
      result: value.toString().slice(4),
    }),
  }, 'win32');
  assert.equal(await adapter.isAvailable(), true);
  const encrypted = await adapter.encrypt('secret');
  assert.equal(await adapter.decrypt(encrypted), 'secret');
  assert.equal(decryptCalls, 2);
});

test('does not report unsafe Linux storage backends as secure', async () => {
  const adapter = createSafeStorageAdapter({
    isAsyncEncryptionAvailable: async () => true,
    getSelectedStorageBackend: () => 'basic_text',
  }, 'linux');
  assert.equal(await adapter.isAvailable(), false);
});

test('supports older synchronous safeStorage methods', async () => {
  const adapter = createSafeStorageAdapter({
    isEncryptionAvailable: () => true,
    encryptString: (value) => Buffer.from(`enc:${value}`),
    decryptString: (value) => value.toString().slice(4),
  }, 'win32');
  assert.equal(await adapter.isAvailable(), true);
  assert.equal(await adapter.decrypt(await adapter.encrypt('secret')), 'secret');
});
