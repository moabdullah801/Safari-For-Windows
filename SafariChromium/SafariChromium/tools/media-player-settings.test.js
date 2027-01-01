const test = require('node:test');
const assert = require('node:assert/strict');
const { applyDefaultMusicPopupPreference } = require('../media-player-settings');

test('enables the media player once and preserves later user opt-outs', () => {
  const settings = { musicPopupEnabled: false };
  assert.equal(applyDefaultMusicPopupPreference(settings), true);
  assert.equal(settings.musicPopupEnabled, true);
  settings.musicPopupEnabled = false;
  assert.equal(applyDefaultMusicPopupPreference(settings), false);
  assert.equal(settings.musicPopupEnabled, false);
});
