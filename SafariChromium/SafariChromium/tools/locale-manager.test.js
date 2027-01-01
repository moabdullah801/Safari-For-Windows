const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_PACK_BYTES,
  downloadLanguagePack,
  validateLanguagePack,
  websiteLocale,
} = require('../locale-manager');

function responseFor(body, status = 200) {
  const bytes = Buffer.from(body);
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => String(bytes.length) },
    body: new ReadableStream({
      start(controller) {
        controller.enqueue(bytes);
        controller.close();
      },
    }),
  };
}

test('validates language IDs and plain-text messages', () => {
  assert.deepEqual(validateLanguagePack({
    language: 'es',
    messages: { search: 'Buscar' },
  }, 'es'), { language: 'es', messages: { search: 'Buscar' } });
  assert.throws(() => validateLanguagePack({ language: 'fr', messages: { search: 'Chercher' } }, 'es'), /invalid format/);
  assert.throws(() => validateLanguagePack({ language: 'es', messages: { search: '<script>' } }, 'es'), /invalid string/);
});

test('maps selected interface languages to Chromium website locales', () => {
  assert.equal(websiteLocale('en'), 'en-US');
  assert.equal(websiteLocale('es'), 'es-ES');
  assert.equal(websiteLocale('fr'), 'fr-FR');
  assert.throws(() => websiteLocale('de'), /not supported/);
});

test('downloads and validates only a requested supported locale', async () => {
  const calls = [];
  const pack = await downloadLanguagePack('es', async (url) => {
    calls.push(url);
    return responseFor(JSON.stringify({ language: 'es', messages: { search: 'Buscar' } }));
  });
  assert.equal(pack.messages.search, 'Buscar');
  assert.equal(calls.length, 1);
  assert.match(calls[0], /^https:\/\/raw\.githubusercontent\.com\/moabdullah801\/Wumbu\/main\/.+\/es\.json$/);
  await assert.rejects(() => downloadLanguagePack('en', async () => responseFor('{}')), /supported downloadable/);
});

test('rejects failed, malformed, and oversized language pack responses', async () => {
  await assert.rejects(() => downloadLanguagePack('fr', async () => responseFor('', 404)), /HTTP 404/);
  await assert.rejects(() => downloadLanguagePack('fr', async () => responseFor('not-json')), /not valid JSON/);
  await assert.rejects(() => downloadLanguagePack('fr', async () => responseFor('x'.repeat(MAX_PACK_BYTES + 1))), /too large/);
});
