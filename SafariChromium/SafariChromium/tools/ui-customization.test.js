const test = require('node:test');
const assert = require('node:assert/strict');
const {
  validateCustomCss,
  validateCustomHtml,
  validateCustomJs,
} = require('../ui-customization');

test('accepts unrestricted string customizations without a size cap', () => {
  assert.deepEqual(validateCustomCss('.tab { border-radius: 12px; }'), {
    ok: true,
    value: '.tab { border-radius: 12px; }',
  });
  const largeValue = 'x'.repeat(12001);
  assert.equal(validateCustomCss(`@import url(https://example.com/${largeValue});`).ok, true);
  assert.equal(validateCustomHtml(`<script>${largeValue}</script>`).ok, true);
  assert.equal(validateCustomJs(`fetch('https://example.com/${largeValue}')`).ok, true);
  assert.equal(validateCustomCss(null).ok, false);
  assert.equal(validateCustomHtml(null).ok, false);
  assert.equal(validateCustomJs(null).ok, false);
});
