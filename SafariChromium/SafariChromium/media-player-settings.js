function applyDefaultMusicPopupPreference(settings) {
  if (settings.musicPopupDefaultsApplied === true) return false;
  settings.musicPopupEnabled = true;
  settings.musicPopupDefaultsApplied = true;
  return true;
}

module.exports = { applyDefaultMusicPopupPreference };
