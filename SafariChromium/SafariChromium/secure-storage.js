function createSafeStorageAdapter(safeStorage, platform) {
  async function isAvailable() {
    let available;
    if (typeof safeStorage.isAsyncEncryptionAvailable === 'function') {
      available = await safeStorage.isAsyncEncryptionAvailable();
    } else if (typeof safeStorage.isEncryptionAvailable === 'function') {
      available = safeStorage.isEncryptionAvailable();
    } else {
      return false;
    }
    if (!available) return false;
    if (platform !== 'linux' || typeof safeStorage.getSelectedStorageBackend !== 'function') return true;
    const backend = safeStorage.getSelectedStorageBackend();
    return backend !== 'basic_text' && backend !== 'unknown';
  }

  async function encrypt(plainText) {
    if (typeof safeStorage.encryptStringAsync === 'function') {
      return safeStorage.encryptStringAsync(plainText);
    }
    if (typeof safeStorage.encryptString === 'function') {
      return safeStorage.encryptString(plainText);
    }
    throw new Error('This Electron build does not provide a safe-storage encryption method.');
  }

  async function decrypt(encrypted) {
    if (typeof safeStorage.decryptStringAsync === 'function') {
      let result = await safeStorage.decryptStringAsync(encrypted);
      if (result && result.shouldReEncrypt) {
        result = await safeStorage.decryptStringAsync(encrypted);
      }
      if (typeof result === 'string') return result;
      if (result && typeof result.result === 'string') return result.result;
      throw new Error('Electron returned an invalid decrypted value.');
    }
    if (typeof safeStorage.decryptString === 'function') {
      return safeStorage.decryptString(encrypted);
    }
    throw new Error('This Electron build does not provide a safe-storage decryption method.');
  }

  return { isAvailable, encrypt, decrypt };
}

module.exports = { createSafeStorageAdapter };
