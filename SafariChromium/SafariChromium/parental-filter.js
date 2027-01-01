const crypto = require('node:crypto');
const { promisify } = require('node:util');
const { isIP } = require('node:net');

const scrypt = promisify(crypto.scrypt);
const PIN_BYTES = 64;

async function createPinRecord(pin) {
  if (typeof pin !== 'string' || !/^\d{6,12}$/.test(pin)) {
    throw new Error('PIN must contain 6 to 12 digits.');
  }
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(pin, salt, PIN_BYTES);
  return { salt: salt.toString('hex'), hash: hash.toString('hex') };
}

async function verifyPin(pin, record) {
  if (typeof pin !== 'string' || !record
    || !/^[\da-f]{32}$/i.test(record.salt)
    || !/^[\da-f]{128}$/i.test(record.hash)) return false;
  const expected = Buffer.from(record.hash, 'hex');
  const actual = await scrypt(pin, Buffer.from(record.salt, 'hex'), PIN_BYTES);
  return crypto.timingSafeEqual(expected, actual);
}

function normalizeDomainList(input) {
  if (typeof input !== 'string' || input.length > 200_000) {
    throw new Error('Enter no more than 200 KB of website domains.');
  }
  const domains = new Set();
  for (const rawLine of input.split(/\r?\n/)) {
    const line = rawLine.trim().toLowerCase();
    if (!line || line.startsWith('#')) continue;
    const parts = line.split(/\s+/);
    const candidate = parts.length > 1 && isIP(parts[0]) ? parts[1] : parts[0];
    if (candidate.length > 253 || isIP(candidate)
      || !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(candidate)) {
      throw new Error(`Invalid website domain: ${candidate}`);
    }
    domains.add(candidate);
  }
  return [...domains].sort();
}

function matchingDomain(hostname, domains) {
  const host = String(hostname || '').toLowerCase().replace(/\.$/, '');
  const labels = host.split('.');
  for (let i = 0; i < labels.length - 1; i += 1) {
    if (domains.has(labels.slice(i).join('.'))) return true;
  }
  return false;
}

module.exports = { createPinRecord, verifyPin, normalizeDomainList, matchingDomain };
