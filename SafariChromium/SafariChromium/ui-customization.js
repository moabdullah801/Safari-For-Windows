const COLOR_KEYS = ['uiBarColor', 'uiSurfaceColor', 'uiTextColor', 'uiMutedColor', 'uiAccentColor', 'uiBorderColor'];

function isColor(value) {
  return typeof value === 'string' && /^#[\da-f]{6}$/i.test(value);
}

function validateCustomCss(value) {
  if (typeof value !== 'string') return { ok: false, error: 'Custom CSS must be text.' };
  return { ok: true, value };
}

function validateCustomHtml(value) {
  if (typeof value !== 'string') return { ok: false, error: 'Custom HTML must be text.' };
  return { ok: true, value };
}

function validateCustomJs(value) {
  if (typeof value !== 'string') return { ok: false, error: 'Custom JavaScript must be text.' };
  return { ok: true, value };
}

module.exports = {
  COLOR_KEYS,
  isColor,
  validateCustomCss,
  validateCustomHtml,
  validateCustomJs,
};
