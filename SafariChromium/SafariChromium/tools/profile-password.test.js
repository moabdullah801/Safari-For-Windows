const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  MAX_BACKUP_FILE_SIZE,
  MAX_BACKUP_SIZE,
  decryptBackup,
  encryptBackup,
  normalizeProfileName,
  profileDirectory,
  readRegistry,
  validateProfileId,
  writeRegistry,
} = require('../profile-store');
const { generatePassword } = require('../password-utils');

test('preserves a default profile registry and rejects path-like profile IDs', () => {
  const registry = readRegistry(path.join(os.tmpdir(), `missing-profile-registry-${process.pid}`));
  assert.equal(registry.profiles[0].id, 'default');
  assert.throws(() => profileDirectory('/tmp/browser-data', '../outside'), /Invalid profile identifier/);
  assert.throws(() => normalizeProfileName('  '), /Profile names/);
  assert.throws(() => validateProfileId('../outside'), /Invalid profile identifier/);
});

test('writes and reads a validated profile registry atomically', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'wumbu-profile-test-'));
  try {
    const file = path.join(root, 'profiles.json');
    const registry = readRegistry(file);
    registry.profiles.push({ id: '01234567-89ab-cdef-0123-456789abcdef', name: 'Work', createdAt: Date.now() });
    writeRegistry(file, registry);
    assert.deepEqual(readRegistry(file), registry);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('encrypts profile backups and rejects wrong passphrases or unsupported formats', async () => {
  const payload = { settings: { theme: 'dark' }, passwords: [{ username: 'alice' }] };
  const encrypted = await encryptBackup(payload, 'correct horse battery');
  assert.deepEqual(await decryptBackup(encrypted, 'correct horse battery'), payload);
  const legacyBackup = JSON.parse(encrypted);
  legacyBackup.format = 'safari-profile-backup';
  assert.deepEqual(await decryptBackup(JSON.stringify(legacyBackup), 'correct horse battery'), payload);
  await assert.rejects(decryptBackup(encrypted, 'incorrect horse battery'), /Could not decrypt/);
  const tampered = JSON.parse(encrypted);
  tampered.ciphertext = `${tampered.ciphertext[0] === 'A' ? 'B' : 'A'}${tampered.ciphertext.slice(1)}`;
  await assert.rejects(decryptBackup(JSON.stringify(tampered), 'correct horse battery'), /Could not decrypt/);
  await assert.rejects(decryptBackup('{"format":"unknown"}', 'correct horse battery'), /not a supported/);
  await assert.rejects(decryptBackup('null', 'correct horse battery'), /not a supported/);
});

test('round-trips an encrypted backup near the plaintext size limit', async () => {
  const payload = { data: 'x'.repeat(25 * 1024 * 1024) };
  const encrypted = await encryptBackup(payload, 'large backup passphrase');
  const encryptedSize = Buffer.byteLength(encrypted);
  assert.ok(encryptedSize > MAX_BACKUP_SIZE + 4096);
  assert.ok(encryptedSize <= MAX_BACKUP_FILE_SIZE);
  assert.deepEqual(await decryptBackup(encrypted, 'large backup passphrase'), payload);
});

test('generates strong passwords with every character class', () => {
  const generated = generatePassword();
  assert.equal(generated.length, 20);
  assert.match(generated, /[a-z]/);
  assert.match(generated, /[A-Z]/);
  assert.match(generated, /\d/);
  assert.match(generated, /[!@#$%^&*()\-_=+\[\]{}?]/);
  assert.throws(() => generatePassword(8), /between 12 and 128/);
});
