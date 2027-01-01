const COLOR_KEYS = ['uiBarColor', 'uiSurfaceColor', 'uiTextColor', 'uiMutedColor', 'uiAccentColor', 'uiBorderColor'];

function isColor(value) {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
}

function validateCustomCss(value) {
  if (typeof value !== 'string' || value.length > 12000) {
    return { ok: false, error: 'Custom CSS must be 12 KB or smaller.' };
  }
  const decoded = value
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_match, hex, char) => (
      hex && parseInt(hex, 16) <= 0x10ffff ? String.fromCodePoint(parseInt(hex, 16)) : (char || '\ufffd')
    ));
  if (/@import\b|url\s*\(|expression\s*\(|-moz-binding|behavior\s*:/i.test(decoded)) {
    return { ok: false, error: 'Custom CSS cannot load external resources or use executable CSS features.' };
  }
  let depth = 0;
  for (const char of value) {
    if (char === '{') depth += 1;
    if (char === '}') depth -= 1;
    if (depth < 0) return { ok: false, error: 'Custom CSS has unbalanced braces.' };
  }
  if (depth !== 0) return { ok: false, error: 'Custom CSS has unbalanced braces.' };
  return { ok: true, value };
}

function validateCustomHtml(value) {
  if (typeof value !== 'string' || value.length > 12000) {
    return { ok: false, error: 'Custom HTML must be 12 KB or smaller.' };
  }
  return { ok: true, value };
}

module.exports = { COLOR_KEYS, isColor, validateCustomCss, validateCustomHtml };
