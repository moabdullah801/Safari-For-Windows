const test = require('node:test');
const assert = require('node:assert/strict');
const {
  AI_PROVIDERS,
  DEFAULT_MODELS,
  hasValidProviderCredentials,
  isValidAiModel,
  normalizeAgentName,
  providerForApiKey,
} = require('../ai-config-utils');

test('recognizes known API key prefixes and exposes the supported provider list', () => {
  assert.equal(providerForApiKey('sk-ant-api03-abcdefghijk'), 'anthropic');
  assert.equal(providerForApiKey('sk-proj-abcdefghijk'), 'openai');
  assert.equal(providerForApiKey('sk-svcacct-abcdefghijk'), 'openai');
  assert.equal(providerForApiKey(`AIza${'A'.repeat(32)}`), 'google');
  assert.equal(providerForApiKey(`gsk_${'A'.repeat(32)}`), 'groq');
  assert.equal(providerForApiKey('invalid-key'), null);
  assert.deepEqual(AI_PROVIDERS, ['openai', 'anthropic', 'google', 'mistral', 'groq', 'deepseek', 'ollama']);
  assert.equal(DEFAULT_MODELS.google, 'gemini-4-neon');
});

test('validates provider credentials and local model names without requiring an Ollama key', () => {
  assert.equal(hasValidProviderCredentials('deepseek', 'sk-deepseek-token-123'), true);
  assert.equal(hasValidProviderCredentials('mistral', 'mistral-token-123'), true);
  assert.equal(hasValidProviderCredentials('openai', ''), false);
  assert.equal(hasValidProviderCredentials('ollama', ''), true);
  assert.equal(hasValidProviderCredentials('ollama', 'not-used'), false);
  assert.equal(isValidAiModel('groq', 'openai/gpt-oss-120b'), true);
  assert.equal(isValidAiModel('ollama', 'namespace/model:latest'), true);
  assert.equal(isValidAiModel('ollama', 'http://example.test/model'), false);
});

test('normalizes agent names and rejects unsafe or oversized values', () => {
  assert.equal(normalizeAgentName('  Study Buddy  '), 'Study Buddy');
  assert.equal(normalizeAgentName(''), null);
  assert.equal(normalizeAgentName(`x${'a'.repeat(40)}`), null);
  assert.equal(normalizeAgentName('Tutor\nInjected'), null);
});
