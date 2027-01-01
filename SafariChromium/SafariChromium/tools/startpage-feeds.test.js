const test = require('node:test');
const assert = require('node:assert/strict');
const {
  MAX_FEED_BYTES,
  applyDefaultFeedPreferences,
  parseFeed,
} = require('../startpage-feeds');

test('turns both feeds on once without overriding saved future choices', () => {
  const settings = { startPageNewsEnabled: false, startPageTrendsEnabled: false };
  assert.equal(applyDefaultFeedPreferences(settings), true);
  assert.equal(settings.startPageNewsEnabled, true);
  assert.equal(settings.startPageTrendsEnabled, true);
  settings.startPageNewsEnabled = false;
  settings.startPageTrendsEnabled = false;
  assert.equal(applyDefaultFeedPreferences(settings), false);
  assert.equal(settings.startPageNewsEnabled, false);
  assert.equal(settings.startPageTrendsEnabled, false);
});

test('parses safe RSS feed items and decodes escaped and CDATA text', () => {
  assert.deepEqual(parseFeed(`<rss><channel>
    <item><title><![CDATA[News &amp; updates]]></title><link>https://news.example/story?a=1&amp;b=2</link></item>
    <item><title>Popular &amp; useful</title><link>https://news.example/second</link></item>
  </channel></rss>`), [
    { title: 'News & updates', url: 'https://news.example/story?a=1&b=2' },
    { title: 'Popular & useful', url: 'https://news.example/second' },
  ]);
});

test('ignores unsafe links, missing fields, and duplicate URLs', () => {
  assert.deepEqual(parseFeed(`<rss><channel>
    <item><title>Unsafe</title><link>javascript:alert(1)</link></item>
    <item><title>No link</title></item>
    <item><title>First</title><link>https://news.example/story</link></item>
    <item><title>Duplicate</title><link>https://news.example/story</link></item>
  </channel></rss>`), [{ title: 'First', url: 'https://news.example/story' }]);
});

test('rejects custom XML entities and oversized or non-text feeds', () => {
  assert.throws(() => parseFeed('<!DOCTYPE rss [<!ENTITY x "value">]><rss/>'), /custom entities/);
  assert.throws(() => parseFeed('x'.repeat(MAX_FEED_BYTES + 1)), /too large/);
  assert.throws(() => parseFeed(null), /must be text/);
});
