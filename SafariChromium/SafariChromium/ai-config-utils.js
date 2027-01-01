const DEFAULT_MODELS = Object.freeze({
  openai: 'gpt-4o-mini',
  anthropic: 'claude-3-5-haiku-latest',
});

function providerForApiKey(apiKey) {
  if (typeof apiKey !== 'string') return null;
  const key = apiKey.trim();
  if (/^sk-ant-[A-Za-z0-9_-]{8,}$/.test(key)) return 'anthropic';
  if (/^sk-(?:(?:proj|svcacct)-)?[A-Za-z0-9_-]{8,}$/.test(key)) return 'openai';
  return null;
}

function normalizeAgentName(value) {
  if (typeof value !== 'string') return null;
  const name = value.trim();
  if (!name || name.length > 40 || /[\u0000-\u001f\u007f]/.test(name)) return null;
  return name;
}

module.exports = { DEFAULT_MODELS, normalizeAgentName, providerForApiKey };
