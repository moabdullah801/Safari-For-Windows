const test = require('node:test');
const assert = require('node:assert/strict');
const { validateCustomCss, validateCustomHtml } = require('../ui-customization');

test('allows local style rules and rejects external resources or malformed braces', () => {
  assert.deepEqual(validateCustomCss('.tab { border-radius: 12px; }'), {
    ok: true,
    value: '.tab { border-radius: 12px; }',
  });
  assert.equal(validateCustomCss('@import url(https://example.com/a.css)').ok, false);
  assert.equal(validateCustomCss('.tab { color: red;').ok, false);
  assert.equal(validateCustomCss('.tab { background: url(https://example.com/a.png); }').ok, false);
  assert.equal(validateCustomCss('.tab { background: u\\72l(https://example.com/a.png); }').ok, false);
  assert.equal(validateCustomHtml('<p>Welcome</p>').ok, true);
  assert.equal(validateCustomHtml('x'.repeat(12001)).ok, false);
});
