const test = require('node:test');
const assert = require('node:assert/strict');
const { requestAssistantResponse } = require('../ai-provider-client');

const messages = [{ role: 'user', content: 'Hello' }];

test('sends OpenAI requests only to the fixed HTTPS endpoint and parses the chat response', async () => {
  let request;
  const result = await requestAssistantResponse({
    provider: 'openai',
    model: 'gpt-test',
    apiKey: 'secret-key-123456',
  }, messages, async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      text: async () => JSON.stringify({ choices: [{ message: { content: 'Hello back' } }] }),
    };
  });

  assert.equal(request.url, 'https://api.openai.com/v1/chat/completions');
  assert.equal(request.options.headers.authorization, 'Bearer secret-key-123456');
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
    apiKey: 'secret-key-123456',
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
  assert.equal(request.options.headers['x-api-key'], 'secret-key-123456');
  assert.equal(request.options.headers['anthropic-version'], '2023-06-01');
  assert.deepEqual(JSON.parse(request.options.body), {
    model: 'claude-test',
    messages,
    max_tokens: 1200,
  });
  assert.deepEqual(result, { ok: true, answer: 'First\nSecond' });
});

test('sends Anthropic system instructions in the provider-specific field', async () => {
  let request;
  await requestAssistantResponse({
    provider: 'anthropic',
    model: 'claude-test',
    apiKey: 'secret-key-123456',
  }, [{ role: 'system', content: 'Be concise.' }, ...messages], async (_url, options) => {
    request = options;
    return { ok: true, text: async () => JSON.stringify({ content: [{ type: 'text', text: 'Ready' }] }) };
  });

  assert.deepEqual(JSON.parse(request.body), {
    model: 'claude-test',
    system: 'Be concise.',
    messages,
    max_tokens: 1200,
  });
});

test('sends Gemini requests in the generateContent format', async () => {
  let request;
  const result = await requestAssistantResponse({
    provider: 'google',
    model: 'gemini-test',
    apiKey: 'AIza' + 'A'.repeat(32),
  }, [
    { role: 'system', content: 'Be concise.' },
    ...messages,
    { role: 'assistant', content: 'Previous answer' },
  ], async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      text: async () => JSON.stringify({
        candidates: [{ content: { parts: [{ text: 'Hello' }, { text: ' again' }] } }],
      }),
    };
  });

  assert.equal(request.url, 'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent');
  assert.equal(request.options.headers['x-goog-api-key'], `AIza${'A'.repeat(32)}`);
  assert.deepEqual(JSON.parse(request.options.body), {
    systemInstruction: { parts: [{ text: 'Be concise.' }] },
    contents: [
      { role: 'user', parts: [{ text: 'Hello' }] },
      { role: 'model', parts: [{ text: 'Previous answer' }] },
    ],
    generationConfig: { maxOutputTokens: 1200 },
  });
  assert.deepEqual(result, { ok: true, answer: 'Hello\n again' });
});

test('sends Mistral, Groq, and DeepSeek requests to fixed compatible endpoints', async (t) => {
  const endpoints = {
    mistral: 'https://api.mistral.ai/v1/chat/completions',
    groq: 'https://api.groq.com/openai/v1/chat/completions',
    deepseek: 'https://api.deepseek.com/chat/completions',
  };
  for (const [provider, endpoint] of Object.entries(endpoints)) {
    await t.test(provider, async () => {
      let request;
      const result = await requestAssistantResponse({
        provider,
        model: provider === 'groq' ? 'openai/gpt-oss-120b' : `${provider}-test`,
        apiKey: 'provider-secret-123',
      }, messages, async (url, options) => {
        request = { url, options };
        return {
          ok: true,
          text: async () => JSON.stringify({ choices: [{ message: { content: `${provider} answer` } }] }),
        };
      });

      assert.equal(request.url, endpoint);
      assert.equal(request.options.headers.authorization, 'Bearer provider-secret-123');
      assert.equal(JSON.parse(request.options.body).max_tokens, 1200);
      assert.deepEqual(result, { ok: true, answer: `${provider} answer` });
    });
  }
});

test('uses Ollama locally without an API key', async () => {
  let request;
  const result = await requestAssistantResponse({
    provider: 'ollama',
    model: 'gemma4',
    apiKey: '',
  }, messages, async (url, options) => {
    request = { url, options };
    return {
      ok: true,
      text: async () => JSON.stringify({ message: { content: 'Local answer' } }),
    };
  });

  assert.equal(request.url, 'http://127.0.0.1:11434/api/chat');
  assert.equal(Object.hasOwn(request.options.headers, 'authorization'), false);
  assert.deepEqual(JSON.parse(request.options.body), {
    model: 'gemma4',
    messages,
    stream: false,
    options: { num_predict: 1200 },
  });
  assert.deepEqual(result, { ok: true, answer: 'Local answer' });
});

test('returns provider errors without exposing credentials or response headers', async () => {
  const result = await requestAssistantResponse({
    provider: 'openai',
    model: 'gpt-test',
    apiKey: 'secret-key-123456',
  }, messages, async () => ({
    ok: false,
    status: 401,
    text: async () => JSON.stringify({ error: { message: 'Invalid key: secret-key-123456' } }),
  }));
  assert.deepEqual(result, { ok: false, error: 'Invalid key: [redacted]' });
  assert.equal(JSON.stringify(result).includes('secret-key-123456'), false);
});

test('rejects unknown providers and reports network failures explicitly', async () => {
  const invalid = await requestAssistantResponse({ provider: 'custom', model: 'm', apiKey: 'k' }, messages);
  assert.equal(invalid.ok, false);

  const failed = await requestAssistantResponse({
    provider: 'openai',
    model: 'gpt-test',
    apiKey: 'secret-key-123456',
  }, messages, async () => { throw new Error('network'); });
  assert.equal(failed.ok, false);
  assert.match(failed.error, /Could not reach/);

  const ollamaUnavailable = await requestAssistantResponse({
    provider: 'ollama',
    model: 'gemma4',
    apiKey: '',
  }, messages, async () => { throw new Error('connection refused'); });
  assert.match(ollamaUnavailable.error, /Start Ollama/);
});
