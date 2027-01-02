# Wumbu

**A privacy-focused browser for Windows and Linux, powered by Chromium and Electron.**

Wumbu provides a modern browsing experience with its own branding and interface, while using Chromium for web compatibility and performance.
See the [v1.0.11 changelog](./CHANGELOG.md) for this release's highlights.
Learn how to use the [advanced UI customization features](./CUSTOMIZATION.md), including unrestricted CSS, HTML, and JavaScript.

## ✨ Features

- **Everyday browsing** – Tabs with open-tab search, named workspaces, tab groups, split screen, bookmarks, HTML bookmark import from Chrome/Edge/Firefox, Favorites, Reading List, history, download controls, and a Start Page tool for opening multiple addresses at once.
- **Search** – Choose Google, DuckDuckGo, Bing, Brave Search, Yahoo Search, Ecosia, or Startpage. Start Page suggestions use local browsing history; “I'm Feeling Lucky” works with Google and DuckDuckGo.
- **Start Page** – Custom backgrounds, pinned extension shortcuts, editable Favorites, local-history suggestions below the search bar, BBC News headlines, and Google Trends searches. Feeds are on by default and can be disabled individually in Settings; providers receive your network address when queried.
- **Language** – English is built in; Spanish and French packs are downloaded only when selected. After restarting Wumbu, websites receive the selected language in request headers and `navigator.language`.
- **Media** – An active-tab player button enabled by default, Spotify track selection from links on the current page, local audio-level visualization when the page exposes a capturable media stream, and Chromium picture-in-picture for video.
- **Accessibility** – Optional Simple Mode enlarges browser controls and Start Page text; it does not filter website content.
- **Privacy controls** – Built-in ad/tracker host blocking, pop-ups allowed by default with global and per-site controls, per-site ad-block exceptions, recent blocked-request summaries, and per-site stored-data clearing.
- **Find and inspect** – Ctrl+F Find in Page with match counts, spellcheck, optional Chromium DevTools and page source commands, and a text-only Reader Mode with adjustable type size and printing.
- **Opt-in AI Assistant** – Use OpenAI, Anthropic, Google Gemini, Mistral, Groq, or DeepSeek with that provider's API key, or run a local Ollama model without a key. Cloud keys are encrypted locally with OS-backed storage. Page text is only read after you choose to share it and is sent only with a message you explicitly submit.(the ai can see what you name it.)
- **Experimental Widevine** – Opt in under Settings → Advanced to enable Castlabs ECS and the Google CDM component updater. Current ECS 46 alpha integration targets UAT/development; production VMP signing and streaming-service support are not guaranteed.
- **Password manager** – Save/update prompts, user-initiated autofill, and a secure password generator.
- **Profiles and continuity** – Separate local profiles and passphrase-encrypted profile backups.
- **Appearance** – Themes, toolbar customization, Liquid Glass, per-element interface colors, Start Page sizing, and unrestricted custom CSS, HTML, and JavaScript for Wumbu’s own UI. Custom scripts and external resources are enabled; use only code you trust. Website pages are not restyled by these options.
- **Web compatibility** – The default User-Agent omits Wumbu and Electron product tokens; Chromium client hints remain enabled.
- **Windows and Linux packages** – Windows installer/portable builds and Linux AppImage/`.deb` builds.

Tor, VPN routing, and full music-player controls are not included.

## 🛡️ Built-in Wumbu Ad Blocker

Wumbu includes its own host-level ad, tracker, and malware blocker. It can be
toggled in Settings. The uBlock Origin source tree in this repository is
separately licensed and is excluded from packaged applications.

See the app README for the blocker's scope and limitations.

## ⚙️ Built With

| Technology | Purpose |
|---|---|
| Electron | Desktop application framework |
| Chromium | Browser rendering engine |
| JavaScript | Application functionality |
| HTML & CSS | Browser interface |
| Wumbu Ad Blocker | Ad and content blocking |
| electron-builder | Windows application packaging |

## 💻 Installation

### Windows

1. Open the repository's **Releases** or **Actions** page.
2. Download and run the Windows installer, or launch the portable executable.
3. Start browsing!

No separate Chrome installation is required.

### Linux

1. Download the AppImage or Debian `.deb` package from the repository's **Releases** or **Actions** page.
2. For a Debian/Ubuntu `.deb`, install it from the download directory:

   ```bash
   sudo apt install ./wumbu.deb
   ```

   Replace `wumbu.deb` with the downloaded package's actual filename.
3. For an AppImage, make it executable and launch it:

   ```bash
   chmod +x Wumbu.AppImage
   ./Wumbu.AppImage
   ```

   Replace `Wumbu.AppImage` with the downloaded filename. Some distributions may need FUSE support to run AppImages.

## 🛠️ Development

To run the project locally:

1. Install Node.js.
2. Clone this repository.
3. Open the project folder.
4. Install dependencies:

```bash
npm install
```

5. Start Wumbu:

```bash
npm start
```

## 📦 Building

This project uses electron-builder.

From `SafariChromium/SafariChromium`, build Windows packages with:

```bash
npm ci
npm run build
```

The installer and portable executable will be placed in the `dist` folder. To build Linux packages:

```bash
npx electron-builder --linux AppImage deb --publish never
```

This creates AppImage and Debian packages in `dist`. GitHub Actions has separate Windows and Linux build workflows, which also run on pushes to `main`.

## 📋 Project Information

- **Name:** Wumbu
- **Platforms:** Windows and Linux
- **Framework:** Electron
- **Engine:** Chromium
- **Version:** 1.0.11
- **Packaging:** electron-builder

## ⚖️ Credits & Licensing

Wumbu is an independently developed browser built with Electron and Chromium. Third-party components retain their own licenses and attributions.

Wumbu-authored material in future versions is covered by the custom source-available terms in [`LICENSE`](./LICENSE). Those terms allow free noncommercial forks with attribution, but do not permit commercial distribution without written permission. This is not an OSI-approved open-source license.

Versions and copies previously distributed under MIT, including v1.0.5, remain under the MIT terms that accompanied them. The new terms do not retroactively revoke rights already granted.

Electron, Chromium, npm dependencies, uBlock Origin source, and other third-party components retain their own licenses. See [`THIRD_PARTY_NOTICES.md`](./THIRD_PARTY_NOTICES.md) and the license files accompanying those components. The notice identifies one packaged WASM-related resource whose distribution rights still need verification.

---

**Made for Windows and Linux. Powered by Chromium.**
