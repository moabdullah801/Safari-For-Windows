const MAX_FEED_BYTES = 512 * 1024;
const MAX_FEED_ITEMS = 8;

function decodeXmlText(value) {
  const named = { amp: '&', apos: "'", gt: '>', lt: '<', nbsp: '\u00a0', quot: '"' };
  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(#x[\da-f]+|#\d+|[a-z]+);/gi, (entity, reference) => {
      if (reference[0] !== '#') return named[reference.toLowerCase()] ?? entity;
      const hex = reference[1].toLowerCase() === 'x';
      const codePoint = Number.parseInt(reference.slice(hex ? 2 : 1), hex ? 16 : 10);
      if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff
        || (codePoint >= 0xd800 && codePoint <= 0xdfff)) return '\ufffd';
      return String.fromCodePoint(codePoint);
    });
}

function parseFeed(xml) {
  if (typeof xml !== 'string') throw new TypeError('Feed content must be text.');
  if (Buffer.byteLength(xml, 'utf8') > MAX_FEED_BYTES) throw new Error('The feed is too large.');
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) throw new Error('Feeds with custom entities are not supported.');

  const items = [];
  const seen = new Set();
  for (const match of xml.matchAll(/<(?:item|entry)\b[^>]*>([\s\S]*?)<\/(?:item|entry)\s*>/gi)) {
    const body = match[1];
    const titleMatch = body.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i);
    const linkMatch = body.match(/<link\b[^>]*>([\s\S]*?)<\/link\s*>/i)
      || body.match(/<link\b[^>]*href\s*=\s*(?:"([^"]+)"|'([^']+)')[^>]*\/?>/i);
    if (!titleMatch || !linkMatch) continue;

    const title = decodeXmlText(titleMatch[1]).replace(/<[^>]*>/g, '').trim().slice(0, 180);
    const rawUrl = decodeXmlText(linkMatch[1] ?? linkMatch[2] ?? linkMatch[3] ?? '').trim();
    let url;
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' || !parsed.hostname || parsed.username || parsed.password) continue;
      url = parsed.href;
    } catch (_) {
      continue;
    }
    if (!title || seen.has(url)) continue;
    seen.add(url);
    items.push({ title, url });
    if (items.length >= MAX_FEED_ITEMS) break;
  }
  return items;
}

function applyDefaultFeedPreferences(settings) {
  if (settings.startPageFeedsDefaultsApplied === true) return false;
  settings.startPageNewsEnabled = true;
  settings.startPageTrendsEnabled = true;
  settings.startPageFeedsDefaultsApplied = true;
  return true;
}

module.exports = {
  MAX_FEED_BYTES,
  MAX_FEED_ITEMS,
  applyDefaultFeedPreferences,
  parseFeed,
};
