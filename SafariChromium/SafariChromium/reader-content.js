const ALLOWED_BLOCK_TAGS = new Set(['h1', 'h2', 'h3', 'h4', 'p', 'blockquote', 'li', 'pre']);

function normalizeReaderArticle(article) {
  if (!article || typeof article !== 'object' || Array.isArray(article)) return null;
  let source;
  try {
    source = new URL(article.url);
  } catch (_) {
    return null;
  }
  if (!['http:', 'https:'].includes(source.protocol) || source.username || source.password) return null;
  if (!Array.isArray(article.blocks)) return null;
  const blocks = [];
  let characterCount = 0;
  for (const block of article.blocks.slice(0, 400)) {
    if (!block || typeof block !== 'object' || !ALLOWED_BLOCK_TAGS.has(block.tag)
        || typeof block.text !== 'string') continue;
    const text = block.text.replace(/\s+/g, ' ').trim().slice(0, 4000);
    if (!text) continue;
    const remaining = 120000 - characterCount;
    if (remaining <= 0) break;
    const boundedText = text.slice(0, remaining);
    blocks.push({ tag: block.tag, text: boundedText });
    characterCount += boundedText.length;
  }
  if (!blocks.length) return null;
  const title = typeof article.title === 'string' ? article.title.trim().slice(0, 200) : '';
  return { title: title || source.hostname, url: source.href, blocks };
}

module.exports = { normalizeReaderArticle };
