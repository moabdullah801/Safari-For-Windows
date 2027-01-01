const LANGUAGE_PACK_URL = 'https://raw.githubusercontent.com/moabdullah801/Wumbu/main/SafariChromium/SafariChromium/locales';
const MAX_PACK_BYTES = 64 * 1024;
const SUPPORTED_LANGUAGES = Object.freeze({ en: 'English', es: 'Español', fr: 'Français' });
const WEBSITE_LOCALES = Object.freeze({ en: 'en-US', es: 'es-ES', fr: 'fr-FR' });

function websiteLocale(language) {
  if (!Object.hasOwn(WEBSITE_LOCALES, language)) {
    throw new Error('The selected website language is not supported.');
  }
  return WEBSITE_LOCALES[language];
}

function validateLanguagePack(value, language) {
  if (!value || typeof value !== 'object' || Array.isArray(value)
    || value.language !== language || !value.messages || typeof value.messages !== 'object'
    || Array.isArray(value.messages)) {
    throw new Error('The language pack has an invalid format.');
  }
  const entries = Object.entries(value.messages);
  if (!entries.length || entries.length > 200) throw new Error('The language pack contains an invalid number of strings.');
  const messages = {};
  for (const [key, message] of entries) {
    if (!/^[a-z][a-zA-Z0-9]{0,63}$/.test(key) || typeof message !== 'string'
      || message.length > 500 || /[<>]/.test(message)) {
      throw new Error('The language pack contains an invalid string.');
    }
    messages[key] = message;
  }
  return { language, messages };
}

async function downloadLanguagePack(language, fetcher = globalThis.fetch) {
  if (!Object.hasOwn(SUPPORTED_LANGUAGES, language) || language === 'en') {
    throw new Error('Choose a supported downloadable language.');
  }
  if (typeof fetcher !== 'function') throw new Error('Secure language-pack download is unavailable.');
  const response = await fetcher(`${LANGUAGE_PACK_URL}/${language}.json`, {
    headers: { Accept: 'application/json' },
    redirect: 'error',
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error(`The language pack returned HTTP ${response.status}.`);
  const contentLength = Number(response.headers.get('content-length'));
  if (Number.isFinite(contentLength) && contentLength > MAX_PACK_BYTES) {
    throw new Error('The language pack is too large.');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('The language pack response has no readable body.');
  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_PACK_BYTES) {
      await reader.cancel();
      throw new Error('The language pack is too large.');
    }
    chunks.push(Buffer.from(value));
  }
  let parsed;
  try {
    parsed = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch (error) {
    throw new Error(`The language pack is not valid JSON: ${error.message}`);
  }
  return validateLanguagePack(parsed, language);
}

module.exports = {
  MAX_PACK_BYTES,
  SUPPORTED_LANGUAGES,
  downloadLanguagePack,
  validateLanguagePack,
  websiteLocale,
};
