const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { applyUiColors } = require('../ui-theme-colors');

test('loads the shared theme helper from each UI page', () => {
  const appDirectory = path.resolve(__dirname, '..');
  for (const page of ['index.html', 'start.html', 'settings.html']) {
    const html = fs.readFileSync(path.join(appDirectory, 'ui', page), 'utf8');
    assert.match(html, /<script src="\.\.\/ui-theme-colors\.js"><\/script>/);
    assert.ok(fs.existsSync(path.join(appDirectory, 'ui', '..', 'ui-theme-colors.js')));
  }
});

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
