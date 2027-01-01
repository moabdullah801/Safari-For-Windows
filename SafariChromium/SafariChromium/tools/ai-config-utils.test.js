const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeAgentName, providerForApiKey } = require('../ai-config-utils');

test('detects supported AI providers from their API key prefixes', () => {
  assert.equal(providerForApiKey('sk-ant-api03-abcdefghijk'), 'anthropic');
  assert.equal(providerForApiKey('sk-proj-abcdefghijk'), 'openai');
  assert.equal(providerForApiKey('sk-svcacct-abcdefghijk'), 'openai');
  assert.equal(providerForApiKey('invalid-key'), null);
});

test('normalizes agent names and rejects unsafe or oversized values', () => {
  assert.equal(normalizeAgentName('  Study Buddy  '), 'Study Buddy');
  assert.equal(normalizeAgentName(''), null);
  assert.equal(normalizeAgentName(`x${'a'.repeat(40)}`), null);
  assert.equal(normalizeAgentName('Tutor\nInjected'), null);
});
