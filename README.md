# Wumbu

**A privacy-focused browser for Windows and Linux, powered by Chromium and Electron.**

Wumbu provides a modern browsing experience with its own branding and interface, while using Chromium for web compatibility and performance.

## ✨ Features

- **Wumbu interface** – A custom browser interface with a Wumbu start page and themes.
- **Chromium engine** – Uses Chromium through Electron to render websites.
- **Built-in uBlock Origin** – uBlock Origin (uBO) is injected into the browser to provide ad and content blocking.
- **Privacy-focused browsing** – Integrated content-blocking functionality.
- **Local profiles and continuity** – Keep browser data separate by profile and move settings, bookmarks, history, favorites, and passwords with passphrase-encrypted backups.
- **Password manager** – Save/update prompts, user-initiated autofill, and a secure password generator.
- **Windows and Linux support** – Packaged for Windows and Linux.
- **Portable version** – Run the browser using a standalone `.exe` without a traditional installation.

## 🛡️ Built-in uBlock Origin

This browser includes **uBlock Origin (uBO)** integration.

uBlock Origin is a content blocker that helps block:
- Advertisements
- Trackers
- Unwanted website content
- Other filter-list-defined network requests

The extension is integrated into the browser rather than requiring users to install it separately.

Original project: https://github.com/gorhill/uBlock

## ⚙️ Built With

| Technology | Purpose |
|---|---|
| Electron | Desktop application framework |
| Chromium | Browser rendering engine |
| JavaScript | Application functionality |
| HTML & CSS | Browser interface |
| uBlock Origin | Ad and content blocking |
| electron-builder | Windows application packaging |

## 💻 Installation

### Windows and Linux Packages

1. Open the repository's **Releases** or **Actions** page.
2. Download the Windows installer or portable executable, or the Linux AppImage/`.deb` package.
3. Run the package for your operating system.
4. Start browsing!

No separate Chrome installation is required.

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
- **Version:** 1.0.5
- **Packaging:** electron-builder

## ⚖️ Credits & Licensing

Wumbu is an independently developed browser built with Electron and Chromium. Third-party components retain their own licenses and attributions.

uBlock Origin is an independent open-source project by Raymond Hill (gorhill). It retains its own licensing and attribution requirements.

Electron and Chromium are open-source projects maintained by their respective communities.

---

**Made for Windows and Linux. Powered by Chromium. Protected with uBlock Origin.**
