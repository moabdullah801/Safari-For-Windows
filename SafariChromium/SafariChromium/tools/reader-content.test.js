const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeReaderArticle } = require('../reader-content');

test('normalizes article text and ignores unsupported element tags', () => {
  const article = normalizeReaderArticle({
    title: '  A Story ',
    url: 'https://example.com/story',
    blocks: [
      { tag: 'h1', text: ' Title ' },
      { tag: 'script', text: 'alert(1)' },
      { tag: 'p', text: ' First   paragraph ' },
    ],
  });
  assert.deepEqual(article, {
    title: 'A Story',
    url: 'https://example.com/story',
    blocks: [{ tag: 'h1', text: 'Title' }, { tag: 'p', text: 'First paragraph' }],
  });
});

test('rejects invalid URLs and empty articles', () => {
  assert.equal(normalizeReaderArticle({ url: 'file:///etc/passwd', blocks: [{ tag: 'p', text: 'x' }] }), null);
  assert.equal(normalizeReaderArticle({ url: 'https://example.com', blocks: [] }), null);
});

test('bounds extracted text and the number of blocks', () => {
  const article = normalizeReaderArticle({
    url: 'https://example.com',
    blocks: Array.from({ length: 450 }, () => ({ tag: 'p', text: 'x'.repeat(4000) })),
  });
  assert.equal(article.blocks.length, 30);
  assert.equal(article.blocks.reduce((total, block) => total + block.text.length, 0), 120000);
});
