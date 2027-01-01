const PROVIDER_ENDPOINTS = Object.freeze({
  openai: 'https://api.openai.com/v1/chat/completions',
  anthropic: 'https://api.anthropic.com/v1/messages',
});

async function requestAssistantResponse(config, messages, fetchImpl = globalThis.fetch) {
  if (!config || !Object.hasOwn(PROVIDER_ENDPOINTS, config.provider)
      || typeof config.model !== 'string' || !config.model
      || typeof config.apiKey !== 'string' || !config.apiKey
      || !Array.isArray(messages) || typeof fetchImpl !== 'function') {
    return { ok: false, error: 'The AI provider request is invalid.' };
  }

  const headers = config.provider === 'openai'
    ? { authorization: `Bearer ${config.apiKey}`, 'content-type': 'application/json' }
    : {
      'x-api-key': config.apiKey,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    };
  const body = config.provider === 'openai'
    ? { model: config.model, messages, max_completion_tokens: 1200 }
    : { model: config.model, messages, max_tokens: 1200 };
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60_000);
  try {
    const response = await fetchImpl(PROVIDER_ENDPOINTS[config.provider], {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const responseText = await response.text();
    let responseData;
    try { responseData = JSON.parse(responseText); } catch (_) { responseData = null; }
    if (!response.ok) {
      const providerMessage = String(responseData?.error?.message || responseData?.error || '')
        .replace(/[\r\n]/g, ' ')
        .replaceAll(config.apiKey, '[redacted]')
        .slice(0, 300);
      return { ok: false, error: providerMessage || `The provider returned HTTP ${response.status}.` };
    }

    const answer = config.provider === 'openai'
      ? responseData?.choices?.[0]?.message?.content
      : (Array.isArray(responseData?.content)
        ? responseData.content.filter((part) => part && part.type === 'text').map((part) => part.text).join('\n')
        : '');
    if (typeof answer !== 'string' || !answer.trim()) {
      return { ok: false, error: 'The provider returned an empty or unsupported response.' };
    }
    return { ok: true, answer: answer.slice(0, 30000) };
  } catch (error) {
    return {
      ok: false,
      error: error.name === 'AbortError'
        ? 'The provider took too long to respond. Try again.'
        : 'Could not reach the selected AI provider. Check your connection and API settings.',
    };
  } finally {
    clearTimeout(timeout);
  }
}

module.exports = { requestAssistantResponse };
