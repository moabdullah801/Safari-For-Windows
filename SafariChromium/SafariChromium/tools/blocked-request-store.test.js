const assert = require('node:assert/strict');
const test = require('node:test');

const { createBlockedRequestStore } = require('../blocked-request-store');

test('aggregates blocked requests by host, initiator, and resource type without retaining URLs', () => {
  const store = createBlockedRequestStore();
  const browserSession = {};
  store.record(browserSession, {
    url: 'https://ads.example/script.js?user=private',
    initiatorOrigin: 'https://news.example/article?token=private',
    resourceType: 'script',
  });
  store.record(browserSession, {
    url: 'https://ads.example/another.js',
    referrer: 'https://news.example/',
    resourceType: 'script',
  });

  const result = store.get(browserSession);
  assert.equal(result.count, 2);
  assert.deepEqual(result.entries[0], {
    host: 'ads.example',
    sourceHost: 'news.example',
    resourceType: 'script',
    count: 2,
    lastBlockedAt: result.entries[0].lastBlockedAt,
  });
  assert.equal(JSON.stringify(result).includes('private'), false);
});

test('keeps regular and private session records separate', () => {
  const store = createBlockedRequestStore();
  const regular = {};
  const privateSession = {};
  store.record(regular, { url: 'https://tracker.example/pixel', resourceType: 'image' });
  store.record(privateSession, { url: 'https://tracker.example/pixel', resourceType: 'image' });

  assert.equal(store.get(regular).count, 1);
  assert.equal(store.get(privateSession).count, 1);
  store.clear(privateSession);
  assert.equal(store.get(privateSession).count, 0);
  assert.equal(store.get(regular).count, 1);
});

test('bounds retained request groups and ignores invalid URLs', () => {
  const store = createBlockedRequestStore();
  const browserSession = {};
  assert.equal(store.record(browserSession, { url: 'javascript:alert(1)' }), false);
  assert.equal(store.record(browserSession, { url: 'not a URL' }), false);
  for (let index = 0; index < 205; index++) {
    store.record(browserSession, { url: `https://tracker-${index}.example/pixel`, resourceType: 'image' });
  }
  assert.equal(store.get(browserSession).count, 205);
  assert.equal(store.get(browserSession).entries.length, 200);
  assert.equal(store.get(browserSession).entries[0].host, 'tracker-5.example');
});
