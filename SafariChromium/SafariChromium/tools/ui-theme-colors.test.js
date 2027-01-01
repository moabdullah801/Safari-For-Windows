const test = require('node:test');
const assert = require('node:assert/strict');
const { applyUiColors } = require('../ui-theme-colors');

test('allows theme CSS to provide default colors while preserving custom colors', () => {
  const values = new Map([
    ['--bar', '#f6f6f6'],
    ['--text', '#1d1d1f'],
    ['--accent', '#123456'],
  ]);
  const root = {
    style: {
      setProperty: (name, value) => values.set(name, value),
      removeProperty: (name) => values.delete(name),
    },
  };
  applyUiColors(root, {
    uiBarColor: '#f6f6f6',
    uiTextColor: '#1D1D1F',
    uiAccentColor: '#123456',
  }, [
    ['uiBarColor', '--bar'],
    ['uiTextColor', '--text'],
    ['uiAccentColor', '--accent'],
  ]);
  assert.deepEqual([...values], [['--accent', '#123456']]);
});
