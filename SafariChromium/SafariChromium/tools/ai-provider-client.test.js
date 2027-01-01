const test = require('node:test');
const assert = require('node:assert/strict');
const { requestAssistantResponse } = require('../ai-provider-client');

const messages = [{ role: 'user', content: 'Hello' }];

test('sends OpenAI requests only to the fixed HTTPS endpoint and parses the chat response', async () => {
  let request;
  const result = await requestAssistantResponse({
    provider: 'openai',
    model: 'gpt-test',
    apiKey: 'secret-key',
  }, messages, async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      text: async () => JSON.stringify({ choices: [{ message: { content: 'Hello back' } }] }),
    };
  });

  assert.equal(request.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(request.options.headers.authorization, 'Bearer secret-key');
  assert.deepEqual(JSON.parse(request.options.body), {
    model: 'gpt-test',
    messages,
    max_completion_tokens: 1200,
  });
  assert.deepEqual(result, { ok: true, answer: 'Hello back' });
});

test('sends Anthropic messages with its required headers and joins text blocks', async () => {
  let request;
  const result = await requestAssistantResponse({
    provider: 'anthropic',
    model: 'claude-test',
    apiKey: 'secret-key',
  }, messages, async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      text: async () => JSON.stringify({
        content: [{ type: 'text', text: 'First' }, { type: 'tool_use' }, { type: 'text', text: 'Second' }],
      }),
    };
  });

  assert.equal(request.url, 'https://api.anthropic.com/v1/messages');
  assert.equal(request.options.headers['x-api-key'], 'secret-key');
  assert.equal(request.options.headers['anthropic-version'], '2023-06-01');
  assert.deepEqual(JSON.parse(request.options.body), {
    model: 'claude-test',
    messages,
    max_tokens: 1200,
  });
  assert.deepEqual(result, { ok: true, answer: 'First\nSecond' });
});

test('returns provider errors without exposing credentials or response headers', async () => {
  const result = await requestAssistantResponse({
    provider: 'openai',
    model: 'gpt-test',
    apiKey: 'secret-key',
  }, messages, async () => ({
    ok: false,
    status: 401,
    text: async () => JSON.stringify({ error: { message: 'Invalid key: secret-key' } }),
  }));
  assert.deepEqual(result, { ok: false, error: 'Invalid key: [redacted]' });
  assert.equal(JSON.stringify(result).includes('secret-key'), false);
});

test('rejects unknown providers and reports network failures explicitly', async () => {
  const invalid = await requestAssistantResponse({ provider: 'custom', model: 'm', apiKey: 'k' }, messages);
  assert.equal(invalid.ok, false);

  const failed = await requestAssistantResponse({
    provider: 'openai',
    model: 'gpt-test',
    apiKey: 'secret-key',
  }, messages, async () => { throw new Error('network'); });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /Could not reach/);
});
