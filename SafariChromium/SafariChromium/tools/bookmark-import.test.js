const test = require('node:test');
const assert = require('node:assert/strict');
const { MAX_FILE_BYTES, parseBookmarksHtml } = require('../bookmark-import');

test('imports standard browser-exported bookmark anchors and decodes HTML entities', () => {
  const bookmarks = parseBookmarksHtml(`<!DOCTYPE NETSCAPE-Bookmark-file-1>
    <DL><p><DT><A HREF="https://example.com/?a=1&amp;b=2">Example &#8212; site</A>
    <DT><A HREF='https://other.example/path'>Other</A></DL>`);
  assert.deepEqual(bookmarks, [
    { title: 'Example — site', url: 'https://example.com/?a=1&b=2' },
    { title: 'Other', url: 'https://other.example/path' },
  ]);
});

test('skips unsafe, credential-bearing, malformed, and duplicate addresses', () => {
  const bookmarks = parseBookmarksHtml(`<A HREF="javascript:alert(1)">Unsafe</A>
    <A HREF="https://user:pass@example.com">Credentials</A>
    <A HREF="not a url">Malformed</A>
    <A HREF="https://example.com">First</A>
    <A HREF="https://example.com/">Duplicate</A>`);
  assert.deepEqual(bookmarks, [{ title: 'First', url: 'https://example.com/' }]);
});

test('uses the host when an exported bookmark has no title', () => {
  assert.deepEqual(parseBookmarksHtml('<A HREF="https://example.com"></A>'), [
    { title: 'example.com', url: 'https://example.com/' },
  ]);
});

test('rejects non-text and oversized export input', () => {
  assert.throws(() => parseBookmarksHtml(null), /must be text/);
  assert.throws(() => parseBookmarksHtml('x'.repeat(MAX_FILE_BYTES + 1)), /too large/);
});
