const DEFAULT_MODELS = Object.freeze({
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
  google: 'gemini-4-neon',
  mistral: 'mistral-small-latest',
  groq: 'openai/gpt-oss-120b',
  deepseek: 'deepseek-flash',
  ollama: 'gemma4',
});
const AI_PROVIDERS = Object.freeze(Object.keys(DEFAULT_MODELS));

function providerForApiKey(apiKey) {
  if (typeof apiKey !== 'string') return null;
  const key = apiKey.trim();
  if (/^sk-ant-[A-Za-z0-9_-]{8,}$/.test(key)) return 'anthropic';
  if (/^AIza[A-Za-z0-9_-]{20,}$/.test(key)) return 'google';
  if (/^gsk_[A-Za-z0-9_-]{8,}$/.test(key)) return 'groq';
  if (/^sk-(?:(?:proj|svcacct)-)?[A-Za-z0-9_-]{8,}$/.test(key)) return 'openai';
  return null;
}

function isSupportedAiProvider(provider) {
  return typeof provider === 'string' && Object.hasOwn(DEFAULT_MODELS, provider);
}

function hasValidProviderCredentials(provider, apiKey) {
  if (!isSupportedAiProvider(provider)) return false;
  if (provider === 'ollama') return apiKey === '';
  return typeof apiKey === 'string'
    && apiKey.length >= 12
    && apiKey.length <= 500
    && !/\s|[\u0000-\u001f\u007f]/.test(apiKey);
}

function isValidAiModel(provider, model) {
  if (!isSupportedAiProvider(provider) || typeof model !== 'string' || model.length > 120) return false;
  const pattern = ['ollama', 'groq'].includes(provider)
    ? /^[A-Za-z0-9._:/-]{1,120}$/
    : /^[A-Za-z0-9._:-]{1,120}$/;
  return pattern.test(model) && !model.includes('://');
}

function normalizeAgentName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) return null;
  return name;
}

module.exports = {
  AI_PROVIDERS,
  DEFAULT_MODELS,
  hasValidProviderCredentials,
  isSupportedAiProvider,
  isValidAiModel,
  normalizeAgentName,
  providerForApiKey,
};
