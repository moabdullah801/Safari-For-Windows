# Safari (Chromium)

A Safari-style privacy browser for Windows, built on Chromium using Electron.

## What's included

- **Safari-inspired start page:** persistent favorites you can add or remove, plus a search box. Google is the default search engine; Google, DuckDuckGo, and Bing can be selected in Settings.
- **Safari look:** unified toolbar, original compass app mark, rounded tabs, and system/light/dark themes.
- **Tab groups:** drag tabs onto each other to create a group, onto a group label to join it, or use the toolbar and menu. Tabs animate as they move; New Tab sits at the end of the strip.
- **Tab context menu:** right-click a tab to mute, duplicate, pin, refresh, close, manage its group, or change split-screen membership.
- **Fullscreen:** use the window-controls button or press F11 to hide the toolbar and tab strip; press F11 or Escape to exit.
- **Private tabs:** use the mask button beside New Tab to open an isolated private tab.
- **Bookmarks:** use the star button to save or remove the current page; open saved pages from the Bookmarks menu.
- **Install websites:** choose "Install This Site as an App" from the top-right menu to add a Windows desktop shortcut that opens the site in its own browser window.
- **Cookies and cache:** both are enabled by default. Cookie handling can be changed in Settings; disabling or re-enabling cache files takes effect after restart. Clear cookies or cached files separately from the Cookies & Cache section.
- **Downloads:** open the standalone Downloads window from the toolbar to track progress and manage files. Downloads use a temporary quarantine path, then Windows Defender scans them when available. Threat detections, risky executable/document types, and unavailable scans are flagged for an explicit Keep/Delete choice; SHA-256 is shown for verification.
- **Extensions:** use the Extensions button to open a dedicated manager, browse the Chrome Web Store, load unpacked extensions, or remove them. Store pages use a Chrome-compatible user agent for browsing; direct one-click installation is not supported by Electron.
- **Performance:** see current app RAM/CPU use, choose a best-effort RAM target, and hibernate idle background tabs. Recommended settings are based on detected RAM and logical CPU count.
- **Advanced settings:** control download scanning, privacy headers, Developer Tools, JavaScript, WebAssembly, cookies, and uBlock Origin.
- **Settings:** review and clear browsing history, configure startup tabs, toggle JavaScript and uBlock Origin, control WebAssembly and hardware acceleration (restart required), and set the search engine and appearance.
- **Print and save pages:** print with the toolbar button; choose Save Page As from the File or top-right menu to save a complete HTML page or a single-file MHTML copy.
- **Updates:** installed Windows builds check GitHub Releases at startup and can check manually in Settings. Available updates ask before downloading; notices can be suppressed in Settings while checks continue.
- **Windows integration:** the installer creates Start Menu and desktop shortcuts and registers HTTP/HTTPS and HTML handling. Choose Safari in Windows Settings > Default apps to make it the default browser.
- **Password vault:** add passwords manually or import a Chrome/Edge CSV export. Entries are encrypted with Electron safeStorage. On a matching secure site, focus a login field or use the key button to choose a saved password and fill the form.
- **Passkeys:** supported HTTPS sites can use Chromium WebAuthn with Windows Hello or a security key. Passkeys are created and managed by the site and Windows credential provider, not stored in the browser vault.
- **Privacy:**
  - Blocks about 96,000 ad, tracker and malware hosts, generated from uBlock Origin's bundled filter lists (EasyList, EasyPrivacy, uBlock filters, Peter Lowe's list, URLhaus). Rebuild with `node tools/build-blocklist.js`.
  - Loads the bundled uBlock Origin 1.75.4 extension (`extensions/ublock0`) when enabled in Settings. See "uBlock Origin" below.
  - Sends Do Not Track and Global Privacy Control headers.
  - Denies camera, microphone, location and notification prompts by default.
  - Private windows and private tabs keep no history; their data is cleared when the window or tab closes.
  - Search behavior is configurable in Settings.
- **"..." menu** at the top right, with settings, tab groups, privacy settings, copy link, Save Page As and full screen.
- **Keyboard shortcuts:** Ctrl+T new tab, Ctrl+W close tab, Ctrl+L focus address bar, Ctrl+N new window, Ctrl+Shift+N private window, Ctrl+R reload, Ctrl+S Save Page As, Ctrl+P print, Ctrl+Tab next tab.

## Build it on Windows

You need Node.js LTS from https://nodejs.org.

```bat
cd safari-chromium
npm install
npm start            :: run it right away to test
npm run build:installer :: creates the NSIS installer in dist\
npm run build:portable  :: creates the portable .exe in dist\
npm run build           :: creates both Windows packages in dist\
```

To publish an auto-updating Windows installer, increment the package version, commit the change, then push a matching `v` tag (for example `v1.0.2`). The release workflow publishes the NSIS installer and update metadata to GitHub Releases. Portable builds do not self-update and must be replaced manually.

Both build workflows accept the GitHub Actions secrets `WINDOWS_CERTIFICATE_BASE64` (a trusted Windows code-signing certificate encoded as base64) and `WINDOWS_CERTIFICATE_PASSWORD`. Without a trusted signing certificate, downloaded executables are unsigned and Chrome or Windows SmartScreen may warn or block them; signing and download reputation can reduce those warnings but cannot guarantee immediate Safe Browsing approval. CI also publishes `SHA256SUMS.txt` so users can verify a download's integrity. A checksum is not a signature and does not establish that a file is safe.

Electron includes a full Chromium engine, so you get Chromium's rendering and JavaScript.

## Files

| File | Purpose |
|---|---|
| `main.js` | Windows, tabs, tab groups, privacy filters, menus |
| `preload.js` | Safe bridge between the toolbar and the main process |
| `login-preload.js` | Detects focused login fields and sends coordinates only to the main process |
| `ui/index.html`, `ui/styles.css`, `ui/app.js` | Toolbar and tab strip |
| `ui/start.html`, `ui/start.css`, `ui/start.js` | Safari-inspired new-tab page |
| `ui/settings.html`, `ui/settings.css`, `ui/settings.js` | Preferences, site data, and password vault UI |
| `ui/extensions.html`, `ui/extensions.css`, `ui/extensions.js` | Extension manager |
| `assets/safari-night.svg`, `assets/safari.ico` | Original compass mark for the start page and Windows shortcut |
| `package.json` | Dependencies and build settings |

## uBlock Origin

The extension is loaded with Electron's extension support, which only implements part of Chrome's extension API. uBlock Origin and other Manifest V2 blockers that depend on `chrome.webRequest` may need **Extension request-blocking compatibility** enabled in Advanced settings, followed by a restart. Electron's own `session.webRequest` handlers otherwise suppress extension request listeners. Enabling this mode turns off Safari's host-level request blocking, cookie filtering, and DNT/GPC header controls in regular windows. Manifest V3 `declarativeNetRequest` blockers remain unsupported.

- Open the extension's settings from the "..." menu: Privacy, then "uBlock Origin Dashboard" (greyed out if the extension did not load).
- If the extension fails to load, the reason is printed in the terminal when you run `npm start`.
- The toolbar popup button is not available.

## Known limits

- Safari's fallback host blocklist uses only host-level rules. With extension request-blocking compatibility enabled, uBlock can apply its own supported filter rules instead; cosmetic filtering still depends on the extension.
- There is no history panel yet. History is saved to `history.json` in the app data folder, and "Clear History" is in the "..." menu.
- Passwords are not automatically captured; autofill requires choosing an entry. Import requires a CSV export from Chrome or Edge; direct profile migration is not implemented.
- Passkey creation and selection depend on supported websites, Chromium WebAuthn, and Windows Hello or a security key. The app does not export or store passkey private keys.
- Website desktop shortcuts are currently Windows-only. Chrome Web Store extensions can be browsed, but the store's install flow is not supported by Electron; load an extracted extension folder from the Extensions manager instead.
- Automatic updates require the installed NSIS build and a matching tagged GitHub Release. Portable builds and unpackaged development runs do not auto-update.
- Download scanning uses Windows Defender's command-line scanner when available; it is not a replacement for dedicated antivirus software. If the scanner is missing or cannot verify a download, Safari warns but cannot certify that file as safe.
- Electron cannot hard-cap CPU usage, and the RAM target is best-effort. Hibernating a page releases background renderer memory but reloads it when selected, so unsaved page state may be lost.
- Hardware acceleration is enabled by default and background pages are throttled, but actual CPU, GPU, and memory use depends on the sites and device. Cloud gaming performance cannot be guaranteed by the browser.
- Windows requires the user to select Safari from Default apps; an installer cannot silently override the user's browser choice.
- Electron 45.8.2 is pinned in `package.json`.
- This is not a copy of Apple's Safari code. It copies the look and feature set, not Apple's engine or source.
