const DEFAULT_COLORS = Object.freeze({
  uiBarColor: '#f6f6f6',
  uiSurfaceColor: '#ffffff',
  uiTextColor: '#1d1d1f',
  uiMutedColor: '#6e6e73',
  uiAccentColor: '#0a84ff',
  uiBorderColor: '#d1d1d6',
});

function applyUiColors(root, settings, mappings) {
  for (const [setting, variable] of mappings) {
    const color = settings[setting];
    if (typeof color !== 'string' || !/^#[\da-f]{6}$/i.test(color)
        || color.toLowerCase() === DEFAULT_COLORS[setting]) {
      root.style.removeProperty(variable);
    } else {
      root.style.setProperty(variable, color);
    }
  }
}

const uiThemeColors = { applyUiColors };
if (typeof module !== 'undefined') module.exports = uiThemeColors;
if (typeof window !== 'undefined') window.WumbuThemeColors = uiThemeColors;
