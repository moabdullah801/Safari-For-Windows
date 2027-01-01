# Changelog

## Wumbu v1.0.11 — Full-Page Custom Start

- Custom Start Page HTML now uses the full page area and replaces the built-in page while non-empty.
- Clearing custom HTML restores Wumbu’s default Start Page.
- Clarified that custom JavaScript needs matching HTML elements for its selectors.

## Wumbu v1.0.10 — Customization Unlocked

### Advanced UI customization

- Added custom JavaScript alongside custom CSS and HTML.
- Removed Wumbu-imposed size caps and enabled external resources for custom UI code.
- Added a tutorial for styling and extending the Wumbu interface and Start Page.
- Custom code runs on the Start Page and can interact with its browser features. Use only code you trust.

## Wumbu v1.0.9 — AI Choice & Media Ready

### AI assistant

- Added Google Gemini, Mistral, Groq, and DeepSeek alongside OpenAI and Anthropic.
- Added local Ollama support without an API key. Cloud providers continue to require their own API keys.

### Media

- Enabled the toolbar media player by default for new and existing profiles. The setting remains user-controllable.

## Wumbu v1.0.8 — Site Permissions & Language

### Pop-up permissions

- Pop-ups are allowed by default and open as tabs, with a global switch and per-site allow/block rules.
- The ad blocker continues to block pop-ups targeting listed ad and tracker hosts when enabled.

### Language and Start Page

- Websites use the selected English, Spanish, or French locale in request headers and `navigator.language` after restarting Wumbu.
- BBC News and Google Trends are enabled by default for new and existing profiles, and remain independently configurable.

### Fixes

- Fixed a Windows startup crash caused by reading electron-builder metadata that is not present in the packaged app.
- Set the Windows AppUserModelID before app readiness to improve taskbar icon association.

## Wumbu v1.0.7 — Personalize, Play & Discover

This release groups the unreleased improvements since v1.0.6.

### Start Page and personalization

- Added optional BBC World News and region-specific Google Trends feeds below Favorites. Both feeds are off by default.
- Added local-history search suggestions, a Start Page search button, and the ability to open multiple website addresses at once.
- Added import for bookmarks exported as HTML from Chrome, Edge, or Firefox.
- Added on-demand Spanish and French interface packs. English remains built in; translations are partial and packs are cached locally after selection.
- Added Wumbu UI customization controls, including per-element colors, custom CSS and safe HTML, and Simple Mode.

### Browsing and media

- Added open-tab search, named workspaces, Reader Mode, and Find in Page.
- Added an optional active-tab media popup with playback controls and picture-in-picture.
- Added Spotify track selection from links on the active page and an opt-in, local-only soundwave visualization for supported media.

### Privacy, assistance, and fixes

- Expanded ad and popup blocking and added a view of recently blocked requests.
- Added parental controls and website permission and data controls.
- Added an optional OpenAI or Anthropic assistant with explicit user-controlled sharing of current-page content.
- Fixed Wumbu taskbar branding, dark-theme presentation, Settings initialization, Start Page search submission, and several popup, storage, and multi-tab issues.

### Experimental

- Added opt-in Widevine component support in the Castlabs Electron build. Streaming-service compatibility is not guaranteed; production VMP signing is not included.
