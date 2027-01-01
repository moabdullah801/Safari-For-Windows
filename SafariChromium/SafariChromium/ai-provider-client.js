const {
  hasValidProviderCredentials,
  isSupportedAiProvider,
  isValidAiModel,
} = require('./ai-config-utils');

const PROVIDER_ENDPOINTS = Object.freeze({
  openai: 'https://api.openai.com/v1/chat/completions',
  anthropic: 'https://api.anthropic.com/v1/messages',
  google: 'https://generativelanguage.googleapis.com/v1beta/models',
  mistral: 'https://api.mistral.ai/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  deepseek: 'https://api.deepseek.com/chat/completions',
  ollama: 'http://127.0.0.1:11434/api/chat',
});

function providerRequest(config, messages) {
  const systemMessages = messages.filter((message) => message.role === 'system');
  const conversation = messages.filter((message) => message.role !== 'system');

  if (config.provider === 'ollama') {
    return {
      url: PROVIDER_ENDPOINTS.ollama,
      headers: { 'content-type': 'application/json' },
      body: {
        model: config.model,
        messages,
        stream: false,
        options: { num_predict: 1200 },
      },
    };
  }

  if (config.provider === 'google') {
    return {
      url: `${PROVIDER_ENDPOINTS.google}/${encodeURIComponent(config.model)}:generateContent`,
      headers: {
        'x-goog-api-key': config.apiKey,
        'content-type': 'application/json',
      },
      body: {
        ...(systemMessages.length
          ? { systemInstruction: { parts: [{ text: systemMessages.map((message) => message.content).join('\n') }] } }
          : {}),
        contents: conversation.map((message) => ({
          role: message.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: message.content }],
        })),
        generationConfig: { maxOutputTokens: 1200 },
      },
    };
  }

  if (config.provider === 'anthropic') {
    return {
      url: PROVIDER_ENDPOINTS.anthropic,
      headers: {
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
        'content-type': 'application/json',
      },
      body: {
        model: config.model,
        ...(systemMessages.length
          ? { system: systemMessages.map((message) => message.content).join('\n') }
          : {}),
        messages: conversation,
        max_tokens: 1200,
      },
    };
  }

  return {
    url: PROVIDER_ENDPOINTS[config.provider],
    headers: {
      authorization: `Bearer ${config.apiKey}`,
      'content-type': 'application/json',
    },
    body: {
      model: config.model,
      messages,
      ...(config.provider === 'openai'
        ? { max_completion_tokens: 1200 }
        : { max_tokens: 1200 }),
    },
  };
}

function responseAnswer(provider, responseData) {
  if (provider === 'ollama') return responseData?.message?.content;
  if (provider === 'google') {
    return responseData?.candidates?.[0]?.content?.parts
      ?.filter((part) => part && typeof part.text === 'string')
      .map((part) => part.text)
      .join('\n');
  }
  if (provider === 'anthropic') {
    return Array.isArray(responseData?.content)
      ? responseData.content.filter((part) => part && part.type === 'text').map((part) => part.text).join('\n')
      : '';
  }
  return responseData?.choices?.[0]?.message?.content;
}

async function requestAssistantResponse(config, messages, fetchImpl = globalThis.fetch) {
  if (!config || !isSupportedAiProvider(config.provider)
      || !isValidAiModel(config.provider, config.model)
      || !hasValidProviderCredentials(config.provider, config.apiKey)
      || !Array.isArray(messages) || typeof fetchImpl !== 'function') {
    return { ok: false, error: 'The AI provider request is invalid.' };
  }

  const request = providerRequest(config, messages);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.provider === 'ollama' ? 180_000 : 60_000);
  try {
    const response = await fetchImpl(request.url, {
      method: 'POST',
      headers: request.headers,
      body: JSON.stringify(request.body),
      signal: controller.signal,
    });
    const responseText = await response.text();
    let responseData;
    try { responseData = JSON.parse(responseText); } catch (_) { responseData = null; }
    if (!response.ok) {
      const apiKey = config.apiKey || '';
      const providerMessage = String(responseData?.error?.message || responseData?.error || '')
        .replace(/[\r\n]/g, ' ')
        .replaceAll(apiKey, apiKey ? '[redacted]' : '')
        .slice(0, 300);
      return { ok: false, error: providerMessage || `The provider returned HTTP ${response.status}.` };
    }

    const answer = responseAnswer(config.provider, responseData);
    if (typeof answer !== 'string' || !answer.trim()) {
      return { ok: false, error: 'The provider returned an empty or unsupported response.' };
    }
    return { ok: true, answer: answer.slice(0, 30000) };
  } catch (error) {
    return {
      ok: false,
      error: error.name === 'AbortError'
        ? 'The provider took too long to respond. Try again.'
        : config.provider === 'ollama'
          ? 'Could not reach Ollama at 127.0.0.1:11434. Start Ollama and make sure the selected model is installed.'
          : 'Could not reach the selected AI provider. Check your connection and API settings.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { requestAssistantResponse };
