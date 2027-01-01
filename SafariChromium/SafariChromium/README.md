# Wumbu

A privacy-focused browser for Windows and Linux, built on Chromium using Electron.

## What's included

- **Wumbu start page:** persistent favorites you can add or remove, local-history suggestions below the search box, BBC News and Google Trends feeds, and a tool to open up to 10 website addresses at once (one per line). Both feeds are on by default and can be disabled separately in Settings; their providers see your network address, but Wumbu does not send them your queries or page contents.
- **Music player:** the toolbar player button is on by default and opens a popup with the active tab's media-session metadata and basic playback controls. Soundwave analysis is user-started, local-only, and available only for pages whose active media element supports audio capture. Picture-in-picture is available for supported video tabs.
- **Interface language:** English is built in. Spanish and French packs are downloaded on demand from the Wumbu GitHub repository and cached locally; only the selected pack is requested. GitHub receives your network address during the download. After restarting Wumbu, websites receive the selected language in request headers and `navigator.language`. The current packs translate the main settings navigation, Start Page, toolbar labels, and media popup; other app text may remain English.
- **Game controls:** game sites can capture the mouse after a user gesture; press Escape to release it.
- **Theme customization:** choose a Start Page background preset, custom color, or local wallpaper; adjust wallpaper display width, height, and zoom without changing the original file; enable Prism Warp Liquid Glass for both the toolbar and Start Page, then adjust its transparency and distortion; show or hide optional toolbar buttons.
- **Advanced UI customization:** enter unrestricted CSS, HTML, and JavaScript under Settings → Theme. Custom scripts and external resources run on the Start Page; use only code you trust. See the [customization tutorial](../../CUSTOMIZATION.md).
- **Connection failures:** when a website cannot load, Wumbu offers a retry and an offline game while you wait.
- **Wumbu interface:** unified toolbar, original W monogram, rounded tabs, and system/light/dark themes.
- **Tab groups:** drag tabs onto each other to create a group, onto a group label to join it, or use the toolbar and menu. Tabs animate as they move; New Tab sits at the end of the strip.
- **Session recovery:** when Wumbu starts, choose to restore the previous regular tabs or start fresh. The current regular session is saved as tabs open, change, and close; private tabs are never saved.
- **Tab context menu:** right-click a tab to mute, duplicate, pin, refresh, close, manage its group, or change split-screen membership.
- **Fullscreen:** use the window-controls button or press F11 to hide the toolbar and tab strip; press F11 or Escape to exit.
- **Private tabs:** use the mask button beside New Tab to open an isolated private tab.
- **Bookmarks:** use the star button to save or remove the current page; open saved pages from the Bookmarks menu. Import Chrome, Edge, or Firefox bookmarks from a standard HTML bookmark export in Settings.
- **Reader Mode:** choose View > Reader Mode to extract visible article text locally into a clean, adjustable, printable reading window. No extracted text is sent anywhere.
- **Profiles and continuity:** create separate local profiles for settings, bookmarks, history, passwords, and website data. Switch profiles by restarting Wumbu, or export/import an encrypted backup containing settings, bookmarks, favorites, history, and passwords. Backups exclude cookies, active sessions, cache, extensions, and external wallpaper files.
- **Install websites:** choose "Install This Site as an App" from the top-right menu to add a Windows desktop shortcut that opens the site in its own browser window.
- **Cookies and cache:** both are enabled by default. Cookie handling can be changed in Settings; disabling or re-enabling cache files takes effect after restart. Clear cookies or cached files separately from the Cookies & Cache section.
- **Downloads:** open the standalone Downloads window from the toolbar to track progress and manage files. Downloads use a temporary quarantine path, then Windows Defender scans them when available. Threat detections, risky executable/document types, and unavailable scans are flagged for an explicit Keep/Delete choice; SHA-256 is shown for verification.
- **Extensions:** use the Extensions button to open a dedicated manager, browse the Chrome Web Store, load unpacked extensions, or remove them. Store pages use a Chrome-compatible user agent for browsing; direct one-click installation is not supported by Electron.
- **Performance:** see current app RAM/CPU use, choose a best-effort RAM target, and hibernate idle background tabs. Recommended settings are based on detected RAM and logical CPU count.
- **Advanced settings:** control Wumbu Ad Blocker, download scanning, privacy headers, Developer Tools, JavaScript, WebAssembly, and cookies.
- **Web compatibility:** the default User-Agent omits Wumbu and Electron product tokens so sites receive a standard Chromium-style identification.
- **Settings:** review and clear browsing history, configure startup tabs, toggle Wumbu Ad Blocker and JavaScript, control WebAssembly and hardware acceleration (restart required), and set the search engine and appearance.
- **Print and save pages:** print with the toolbar button; choose Save Page As from the File or top-right menu to save a complete HTML page or a single-file MHTML copy.
- **Updates:** installed Windows builds check GitHub Releases at startup and can check manually in Settings. Available updates ask before downloading; notices can be suppressed in Settings while checks continue.
- **Windows integration:** the installer creates Start Menu and desktop shortcuts and registers HTTP/HTTPS and HTML handling. Choose Wumbu in Windows Settings > Default apps to make it the default browser.
- **Password vault:** add passwords manually or import a Chrome/Edge CSV export. Entries are encrypted with Electron safeStorage. Wumbu can ask to save or update credentials after a submitted sign-in form; autofill remains user-initiated. Generate a strong password from a focused password field's menu.
- **Passkeys:** supported HTTPS sites can use Chromium WebAuthn with Windows Hello or a security key. Passkeys are created and managed by the site and Windows credential provider, not stored in the browser vault.
- **Privacy:**
  - Wumbu Ad Blocker blocks listed ad, tracker, and malware hosts using a generated host list, including pop-ups targeting those hosts when blocking is enabled. Rebuild the host list with `node tools/build-blocklist.js`.
  - Pop-ups are allowed by default and open as tabs. Control the global default in Settings → Website permissions, or allow/block unsolicited pop-ups for an exact site origin. Known ad/tracker destinations remain subject to the host blocker.
  - Allow ads and trackers for a specific site in Settings → Privacy → Per-site permission overrides if a site breaks; this exception only affects requests initiated by that exact origin.
  - GitHub and Codespaces service domains are excluded from the host blocker so Codespaces workspaces and their connections can load.
  - Sends Do Not Track and Global Privacy Control headers.
  - Denies camera, microphone, location and notification prompts by default.
  - Private windows and private tabs keep no history; their data is cleared when the window or tab closes.
  - Search behavior is configurable in Settings.
- **AI Assistant:** in Settings, choose OpenAI, Anthropic, Google Gemini, Mistral, Groq, or DeepSeek and enter that provider's API key, or select Ollama to run a local model without a key. Cloud keys are encrypted with OS-backed storage; page sharing remains a separate explicit opt-in.
- **"..." menu** at the top right, with settings, tab groups, privacy settings, copy link, Save Page As and full screen.
- **Keyboard shortcuts:** Ctrl+T new tab, Ctrl+W close tab, Ctrl+L focus address bar, Ctrl+N new window, Ctrl+Shift+N private window, Ctrl+R reload, Ctrl+S Save Page As, Ctrl+P print, Ctrl+Tab next tab.

## Build it on Windows

You need Node.js LTS from https://nodejs.org.

```bat
cd SafariChromium/SafariChromium
npm install
npm start            :: run it right away to test
npm run build:installer :: creates the NSIS installer in dist\
npm run build:portable  :: creates the portable .exe in dist\
npm run build           :: creates both Windows packages in dist\
```

To publish an auto-updating Windows installer, increment the package version, commit the change, then push a matching `v` tag. The release workflow publishes the NSIS installer and update metadata to the Wumbu GitHub Releases page. Portable builds do not self-update and must be replaced manually.

Both build workflows accept the GitHub Actions secrets `WINDOWS_CERTIFICATE_BASE64` (a trusted Windows code-signing certificate encoded as base64) and `WINDOWS_CERTIFICATE_PASSWORD`. Without a trusted signing certificate, downloaded executables are unsigned and Chrome or Windows SmartScreen may warn or block them; signing and download reputation can reduce those warnings but cannot guarantee immediate Safe Browsing approval. CI also publishes `SHA256SUMS.txt` so users can verify a download's integrity. A checksum is not a signature and does not establish that a file is safe.

Electron includes a full Chromium engine, so you get Chromium's rendering and JavaScript.

## Files

| File | Purpose |
|---|---|
| `main.js` | Windows, tabs, tab groups, privacy filters, menus |
| `profile-store.js` | Profile registry, isolated profile paths, and encrypted backup envelope |
| `bookmark-import.js` | Validates and parses browser-exported HTML bookmarks |
| `locale-manager.js` | Downloads and validates the selected language pack |
| `password-utils.js` | Cryptographically generated passwords |
| `preload.js` | Safe bridge between the toolbar and the main process |
| `login-preload.js` | Detects focused login fields and sends coordinates only to the main process |
| `ui/index.html`, `ui/styles.css`, `ui/app.js` | Toolbar and tab strip |
| `ui/start.html`, `ui/start.css`, `ui/start.js` | Wumbu new-tab page |
| `ui/load-failed.html`, `ui/load-failed.css`, `ui/load-failed.js` | Connection failure screen and offline game link |
| `ui/settings.html`, `ui/settings.css`, `ui/settings.js` | Preferences, theme and toolbar customization, site data, and password vault UI |
| `ui/extensions.html`, `ui/extensions.css`, `ui/extensions.js` | Extension manager |
| `assets/wumbu-mark.svg`, `assets/wumbu.ico` | Original W monogram for the start page and Windows shortcut |
| `package.json` | Dependencies and build settings |

## Wumbu Ad Blocker

Wumbu includes its own host-level ad, tracker, and malware blocker. It blocks listed ad hosts in third-party requests, click-through redirects, and pop-ups while allowing direct address-bar navigation. Pop-ups are otherwise allowed by default and open as tabs; the global default and per-site overrides are in Settings → Website permissions. Toggle host blocking in Advanced settings or with the toolbar shield. Path-specific rules and cosmetic hiding are outside this built-in blocker's scope.

Manifest V2 extensions that use `chrome.webRequest` can be tried by enabling **Extension request-blocking compatibility** in Advanced settings and restarting. That mode disables Wumbu's host blocker, cookie filtering, and DNT/GPC header controls in regular windows so extension request listeners can run. Manifest V3 `declarativeNetRequest` blockers are not supported.

## Known limits

- The built-in host list does not hide page elements or apply path-specific rules.
- History is local to each profile and is not synced between devices. Private tabs and windows are excluded.
- Password autofill requires choosing an entry. Save/update prompts can be disabled in Settings and are limited to secure sites (plus localhost for development). Password import requires a CSV export from Chrome or Edge; bookmark import requires an HTML export. Direct browser profile migration is not implemented.
- Profiles are local to this device; there is no cloud sync. Profile switching restarts Wumbu. Encrypted backups require a passphrase that Wumbu cannot recover; cookies, active sessions, cache, extensions, and external wallpaper files are not included.
- Passkey creation and selection depend on supported websites, Chromium WebAuthn, and Windows Hello or a security key. The app does not export or store passkey private keys.
- Website desktop shortcuts are currently Windows-only. Chrome Web Store extensions can be browsed, but the store's install flow is not supported by Electron; load an extracted extension folder from the Extensions manager instead.
- Automatic updates require the installed NSIS build and a matching tagged GitHub Release. Portable builds and unpackaged development runs do not auto-update.
- Download scanning uses Windows Defender's command-line scanner when available; it is not a replacement for dedicated antivirus software. If the scanner is missing or cannot verify a download, Wumbu warns but cannot certify that file as safe.
- Electron cannot hard-cap CPU usage, and the RAM target is best-effort. Hibernating a page releases background renderer memory but reloads it when selected, so unsaved page state may be lost.
- Hardware acceleration is enabled by default and background pages are throttled, but actual CPU, GPU, and memory use depends on the sites and device. Cloud gaming performance cannot be guaranteed by the browser.
- Windows requires the user to select Wumbu from Default apps; an installer cannot silently override the user's browser choice.
- Electron 45.8.2 is pinned in `package.json`.
- Wumbu uses Chromium through Electron and is independently developed.

## Licensing

Future Wumbu versions use the custom source-available terms in the repository
root `LICENSE`, allowing free noncommercial forks with attribution while
reserving commercial distribution. This is not an OSI-approved open-source
license. Versions previously distributed under MIT remain under their
original MIT terms.

The Windows installer displays `EULA.txt`; Linux packages include the EULA
and `THIRD_PARTY_NOTICES.md` in application resources. Third-party components
retain their own licenses. Review the repository-root `THIRD_PARTY_NOTICES.md`
before redistribution; it also flags a packaged resource whose distribution
rights still need verification.
