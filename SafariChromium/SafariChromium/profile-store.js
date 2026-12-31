const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');

const scrypt = promisify(crypto.scrypt);
const DEFAULT_PROFILE_ID = 'default';
const PROFILE_ID_PATTERN = /^(default|[a-f\d]{8}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{4}-[a-f\d]{12})$/i;
const PROFILE_BACKUP_FORMAT = 'wumbu-profile-backup';
const LEGACY_PROFILE_BACKUP_FORMAT = 'safari-profile-backup';
const PROFILE_BACKUP_VERSION = 1;
const MAX_BACKUP_SIZE = 32 * 1024 * 1024;
const MAX_BACKUP_FILE_SIZE = Math.ceil(MAX_BACKUP_SIZE * 4 / 3) + 4096;
const MIN_PASSPHRASE_LENGTH = 12;

function createDefaultRegistry() {
  return {
    version: 1,
    profiles: [{ id: DEFAULT_PROFILE_ID, name: 'Personal', createdAt: Date.now() }],
  };
}

function normalizeProfileName(value) {
  if (typeof value !== 'string') throw new Error('Enter a profile name.');
  const name = value.trim();
  if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) {
    throw new Error('Profile names must be 1-40 characters without control characters.');
  }
  return name;
}

function validateProfileId(id) {
  if (typeof id !== 'string' || !PROFILE_ID_PATTERN.test(id)) {
    throw new Error('Invalid profile identifier.');
  }
  return id;
}

function validateRegistry(registry) {
  if (!registry || registry.version !== 1 || !Array.isArray(registry.profiles)
      || registry.profiles.length < 1 || registry.profiles.length > 50) {
    throw new Error('The profile list is invalid.');
  }
  const seen = new Set();
  const profiles = registry.profiles.map((profile) => {
    const id = validateProfileId(profile && profile.id);
    const name = normalizeProfileName(profile && profile.name);
    if (seen.has(id) || !Number.isFinite(profile.createdAt)) {
      throw new Error('The profile list contains invalid or duplicate entries.');
    }
    seen.add(id);
    return { id, name, createdAt: profile.createdAt };
  });
  if (!seen.has(DEFAULT_PROFILE_ID)) throw new Error('The default profile is missing.');
  return { version: 1, profiles };
}

function readRegistry(filePath) {
  try {
    return validateRegistry(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  } catch (error) {
    if (error.code === 'ENOENT') return createDefaultRegistry();
    throw error;
  }
}

function writeRegistry(filePath, registry) {
  const validated = validateRegistry(registry);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, JSON.stringify(validated, null, 2), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    try { fs.unlinkSync(temporaryPath); } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') console.warn('Could not remove temporary profile registry:', cleanupError.message);
    }
    throw error;
  }
}

function profileDirectory(defaultUserDataPath, id) {
  validateProfileId(id);
  return id === DEFAULT_PROFILE_ID
    ? defaultUserDataPath
    : path.join(defaultUserDataPath, 'profiles', id);
}

function validatePassphrase(passphrase) {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE_LENGTH || passphrase.length > 1024) {
    throw new Error(`Use a backup passphrase between ${MIN_PASSPHRASE_LENGTH} and 1024 characters.`);
  }
}

async function deriveKey(passphrase, salt) {
  return scrypt(passphrase, salt, 32, { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 });
}

async function encryptBackup(data, passphrase) {
  validatePassphrase(passphrase);
  const plaintext = Buffer.from(JSON.stringify(data), 'utf8');
  if (plaintext.length > MAX_BACKUP_SIZE) throw new Error('The profile backup is too large to export.');

  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = await deriveKey(passphrase, salt);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return JSON.stringify({
    format: PROFILE_BACKUP_FORMAT,
    version: PROFILE_BACKUP_VERSION,
    kdf: 'scrypt',
    cipher: 'aes-256-gcm',
    salt: salt.toString('hex'),
    iv: iv.toString('hex'),
    authTag: cipher.getAuthTag().toString('hex'),
    ciphertext: ciphertext.toString('base64'),
  });
}

async function decryptBackup(serialized, passphrase) {
  validatePassphrase(passphrase);
  if (typeof serialized !== 'string' || Buffer.byteLength(serialized, 'utf8') > MAX_BACKUP_FILE_SIZE) {
    throw new Error('The profile backup is invalid or too large.');
  }
  let envelope;
  try {
    envelope = JSON.parse(serialized);
  } catch (_) {
    throw new Error('The selected file is not a valid Wumbu profile backup.');
  }
  if (!envelope || typeof envelope !== 'object' || Array.isArray(envelope)
      || ![PROFILE_BACKUP_FORMAT, LEGACY_PROFILE_BACKUP_FORMAT].includes(envelope.format)
      || envelope.version !== PROFILE_BACKUP_VERSION
      || envelope.kdf !== 'scrypt' || envelope.cipher !== 'aes-256-gcm'
      || !/^[\da-f]{32}$/i.test(envelope.salt || '')
      || !/^[\da-f]{24}$/i.test(envelope.iv || '')
      || !/^[\da-f]{32}$/i.test(envelope.authTag || '')
      || typeof envelope.ciphertext !== 'string'
      || envelope.ciphertext.length > MAX_BACKUP_SIZE * 2) {
    throw new Error('The selected file is not a supported Wumbu profile backup.');
  }

  try {
    const key = await deriveKey(passphrase, Buffer.from(envelope.salt, 'hex'));
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(envelope.iv, 'hex'));
    decipher.setAuthTag(Buffer.from(envelope.authTag, 'hex'));
    const plaintext = Buffer.concat([
      decipher.update(Buffer.from(envelope.ciphertext, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(plaintext.toString('utf8'));
  } catch (_) {
    throw new Error('Could not decrypt this backup. Check the passphrase and file integrity.');
  }
}

module.exports = {
  DEFAULT_PROFILE_ID,
  MAX_BACKUP_FILE_SIZE,
  MAX_BACKUP_SIZE,
  PROFILE_BACKUP_FORMAT,
  PROFILE_BACKUP_VERSION,
  createDefaultRegistry,
  decryptBackup,
  encryptBackup,
  normalizeProfileName,
  profileDirectory,
  readRegistry,
  validateProfileId,
  validateRegistry,
  writeRegistry,
};
