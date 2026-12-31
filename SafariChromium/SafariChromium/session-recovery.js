const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const SESSION_VERSION = 1;
const MAX_TABS = 100;
const MAX_URL_LENGTH = 8192;
const MAX_TITLE_LENGTH = 512;

function normalizeTab(tab) {
  if (!tab || typeof tab !== 'object' || typeof tab.url !== 'string'
      || tab.url.length === 0 || tab.url.length > MAX_URL_LENGTH) {
    throw new Error('The saved browser session contains an invalid tab.');
  }
  if (tab.url === 'wumbu://newtab' || tab.url === 'safari://newtab') {
    return { url: 'wumbu://newtab', title: typeof tab.title === 'string' ? tab.title.slice(0, MAX_TITLE_LENGTH) : '' };
  }
  let url;
  try {
    url = new URL(tab.url);
  } catch (_) {
    throw new Error('The saved browser session contains an invalid website address.');
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) {
    throw new Error('The saved browser session contains an unsupported website address.');
  }
  return {
    url: url.href,
    title: typeof tab.title === 'string' ? tab.title.slice(0, MAX_TITLE_LENGTH) : '',
  };
}

function validateSession(value) {
  if (!value || value.version !== SESSION_VERSION || !Array.isArray(value.tabs)
      || value.tabs.length < 1 || value.tabs.length > MAX_TABS
      || !Number.isInteger(value.activeIndex) || value.activeIndex < 0
      || value.activeIndex >= value.tabs.length) {
    throw new Error('The saved browser session is invalid.');
  }
  return {
    version: SESSION_VERSION,
    savedAt: Number.isFinite(value.savedAt) ? value.savedAt : 0,
    activeIndex: value.activeIndex,
    tabs: value.tabs.map(normalizeTab),
  };
}

function readSession(filePath) {
  try {
    return validateSession(JSON.parse(fs.readFileSync(filePath, 'utf8')));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

function writeSession(filePath, value) {
  const session = validateSession(value);
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const temporaryPath = `${filePath}.${process.pid}.${crypto.randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporaryPath, JSON.stringify(session), { mode: 0o600, flag: 'wx' });
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    try {
      fs.unlinkSync(temporaryPath);
    } catch (cleanupError) {
      if (cleanupError.code !== 'ENOENT') {
        console.warn('Could not remove temporary session recovery file:', cleanupError.message);
      }
    }
    throw error;
  }
}

function clearSession(filePath) {
  try {
    fs.unlinkSync(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
}

module.exports = {
  MAX_TABS,
  clearSession,
  readSession,
  validateSession,
  writeSession,
};
