const MAX_FILE_BYTES = 5 * 1024 * 1024;
const MAX_BOOKMARKS = 50000;
const MAX_URL_LENGTH = 2048;
const MAX_TITLE_LENGTH = 512;

function decodeHtmlEntities(value) {
  const namedEntities = {
    amp: '&',
    apos: "'",
    gt: '>',
    lt: '<',
    nbsp: '\u00a0',
    quot: '"',
  };
  return value.replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, reference) => {
    if (reference[0] !== '#') return namedEntities[reference.toLowerCase()] ?? entity;
    const isHex = reference[1].toLowerCase() === 'x';
    const codePoint = Number.parseInt(reference.slice(isHex ? 2 : 1), isHex ? 16 : 10);
    if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff
      || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return '\ufffd';
    return String.fromCodePoint(codePoint);
  });
}

function normalizeBookmark(href, rawTitle) {
  let url;
  try {
    url = new URL(decodeHtmlEntities(href));
  } catch (_) {
    return null;
  }
  if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return null;
  const normalizedUrl = url.href;
  if (normalizedUrl.length > MAX_URL_LENGTH) return null;
  const title = decodeHtmlEntities(rawTitle.replace(/<[^>]*>/g, '').trim()).slice(0, MAX_TITLE_LENGTH);
  return { title: title || url.hostname, url: normalizedUrl };
}

function parseBookmarksHtml(html) {
  if (typeof html !== 'string') throw new TypeError('The bookmark export must be text.');
  if (Buffer.byteLength(html, 'utf8') > MAX_FILE_BYTES) throw new Error('The bookmark export is too large.');

  const bookmarks = [];
  const seen = new Set();
  const anchorPattern = /<A\b([^>]*)>([\s\S]*?)<\/A\s*>/gi;
  for (const match of html.matchAll(anchorPattern)) {
    const hrefMatch = match[1].match(/\bHREF\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+))/i);
    if (!hrefMatch) continue;
    const bookmark = normalizeBookmark(hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3], match[2]);
    if (!bookmark || seen.has(bookmark.url)) continue;
    if (bookmarks.length >= MAX_BOOKMARKS) throw new Error('The bookmark export contains too many entries.');
    seen.add(bookmark.url);
    bookmarks.push(bookmark);
  }
  return bookmarks;
}

module.exports = { MAX_BOOKMARKS, MAX_FILE_BYTES, parseBookmarksHtml };
