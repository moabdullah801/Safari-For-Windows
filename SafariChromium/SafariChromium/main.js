// Wumbu - main process.
// Each window hosts its own Chromium tabs (WebContentsView), tab groups and
// a privacy layer (tracker blocking, Do Not Track / GPC headers).
const {
  app, BrowserWindow, WebContentsView, ipcMain, session, clipboard, Menu, dialog, safeStorage, shell, components, nativeTheme, screen,
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const os = require('os');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { fileURLToPath, pathToFileURL } = require('url');
const { autoUpdater } = require('electron-updater');
const { ElectronChromeExtensions } = require('electron-chrome-extensions');
const { extractCrxFile, inspectCrxFile } = require('./extension-package');
const { MAX_BOOKMARKS, MAX_FILE_BYTES: MAX_BOOKMARK_IMPORT_BYTES, parseBookmarksHtml } = require('./bookmark-import');
const ProfileStore = require('./profile-store');
const BlockedRequestStore = require('./blocked-request-store');
const { generatePassword } = require('./password-utils');
const { createSafeStorageAdapter } = require('./secure-storage');
const { stripWumbuUserAgent } = require('./user-agent');
const { requestAssistantResponse } = require('./ai-provider-client');
const {
  DEFAULT_MODELS,
  hasValidProviderCredentials,
  isSupportedAiProvider,
  isValidAiModel,
  normalizeAgentName,
  providerForApiKey,
} = require('./ai-config-utils');
const { normalizeReaderArticle } = require('./reader-content');
const { isMatchingLinkClick, shouldBlockPopup } = require('./ad-blocker-utils');
const WorkspaceStore = require('./workspace-store');
const SessionRecovery = require('./session-recovery');
const { isGitHubCodespacesHost } = require('./github-codespaces');
const ParentalFilter = require('./parental-filter');
const UiCustomization = require('./ui-customization');
const { applyDefaultMusicPopupPreference } = require('./media-player-settings');
const {
  MAX_FEED_BYTES,
  applyDefaultFeedPreferences,
  parseFeed,
} = require('./startpage-feeds');
const LocaleManager = require('./locale-manager');
const secureStorage = createSafeStorageAdapter(safeStorage, process.platform);
app.userAgentFallback = stripWumbuUserAgent(app.userAgentFallback);
if (process.platform === 'win32') {
  app.setAppUserModelId('com.safari.chromium');
}

if (!process.argv.some((argument) => argument === '--user-data-dir' || argument.startsWith('--user-data-dir='))) {
  app.setPath('userData', path.join(app.getPath('appData'), 'Safari'));
}
const defaultUserDataPath = app.getPath('userData');
const profileRegistryPath = path.join(defaultUserDataPath, 'profiles.json');
let profileRegistryError = '';
let profileRegistry;
try {
  profileRegistry = ProfileStore.readRegistry(profileRegistryPath);
} catch (error) {
  profileRegistryError = error.message;
  console.error('Could not load browser profiles:', error.message);
  profileRegistry = ProfileStore.createDefaultRegistry();
}
const requestedProfileId = process.argv
  .find((argument) => argument.startsWith('--safari-profile='))
  ?.slice('--safari-profile='.length) || ProfileStore.DEFAULT_PROFILE_ID;
let activeProfile = profileRegistry.profiles.find((profile) => profile.id === requestedProfileId);
if (!activeProfile) {
  activeProfile = profileRegistry.profiles.find((profile) => profile.id === ProfileStore.DEFAULT_PROFILE_ID);
  if (requestedProfileId !== ProfileStore.DEFAULT_PROFILE_ID) {
    profileRegistryError = `The requested browser profile "${requestedProfileId}" does not exist.`;
  }
}
if (activeProfile.id !== ProfileStore.DEFAULT_PROFILE_ID) {
  app.setPath('userData', ProfileStore.profileDirectory(defaultUserDataPath, activeProfile.id));
}

const CHROME_HEIGHT = 92;   // toolbar (52px) + tab strip (40px), must match styles.css
const FIND_BAR_HEIGHT = 34;
const visibleChromeHeight = (w) => {
  const scale = settings.uiScale / 100;
  return w.fullscreen ? 0 : Math.round(CHROME_HEIGHT * scale) + (w.findBarVisible ? Math.round(FIND_BAR_HEIGHT * scale) : 0);
};
const CHROME_STORE_URL = 'https://chromewebstore.google.com/';
const CRX_EXTENSION_ROOT = path.join(app.getPath('userData'), 'crx-extensions');
const LOAD_FAILED_PAGE = path.join(__dirname, 'ui', 'load-failed.html');
const OFFLINE_GAME_PATH = app.isPackaged
  ? path.join(process.resourcesPath, '26.3-wasm.html')
  : path.resolve(__dirname, '..', '..', '26.3-wasm.html');
const START_PAGE_BACKGROUNDS = new Set(['aurora', 'ocean', 'sunset', 'forest', 'midnight', 'custom-color']);
const START_PAGE_TREND_REGIONS = new Set(['AU', 'CA', 'GB', 'US']);
const TOOLBAR_BUTTONS = new Set([
  'shield', 'downloads', 'extensions', 'print', 'bookmark', 'passwords',
  'group', 'more', 'split', 'private', 'newtab',
]);
const ALLOWED_SESSION_PERMISSIONS = new Set([
  'fullscreen',
  'clipboard-sanitized-write',
  'publickey-credentials-get',
  'publickey-credentials-create',
  'pointerLock',
]);
const DEFAULT_TOOLBAR_BUTTONS = [...TOOLBAR_BUTTONS];
const START_PAGE_IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif']);
const supportsAcrylicMaterial = process.platform === 'win32'
  && Number(os.release().split('.')[2]) >= 22621;
function browserWindowBackgroundColor(isPrivate = false) {
  if (supportsAcrylicMaterial && settings.liquidGlass) return '#00000000';
  return isPrivate || isDarkTheme() ? '#1f1f24' : '#f6f6f6';
}
function popupBackgroundColor() {
  if (supportsAcrylicMaterial && settings.liquidGlass) return '#00000000';
  return isDarkTheme() ? '#171d20' : '#f3f5f4';
}
function isDarkTheme() {
  return settings.theme === 'dark' || (settings.theme === 'system' && nativeTheme.shouldUseDarkColors);
}
const CHROME_STORE_USER_AGENT = `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${process.versions.chrome} Safari/537.36`;
const execFileAsync = promisify(execFile);
const HOME_PAGE = 'wumbu://newtab';
const SEARCH_ENGINES = {
  google: 'https://www.google.com/search?q=',
  duckduckgo: 'https://duckduckgo.com/?q=',
  bing: 'https://www.bing.com/search?q=',
  brave: 'https://search.brave.com/search?q=',
  yahoo: 'https://search.yahoo.com/search?p=',
  ecosia: 'https://www.ecosia.org/search?q=',
  startpage: 'https://www.startpage.com/sp/search?query=',
};
const GROUP_COLORS = ['#ff453a', '#ff9f0a', '#ffd60a', '#32d74b', '#64d2ff', '#0a84ff', '#bf5af2', '#ff375f'];
const SETTINGS_DEFAULTS = {
  theme: 'system',
  uiBarColor: '#f6f6f6',
  uiSurfaceColor: '#ffffff',
  uiTextColor: '#1d1d1f',
  uiMutedColor: '#6e6e73',
  uiAccentColor: '#0a84ff',
  uiBorderColor: '#d1d1d6',
  uiScale: 100,
  customUiCss: '',
  customUiHtml: '',
  customUiJs: '',
  startPageBackground: 'aurora',
  startPageBackgroundColor: '#f3f5f4',
  startPageBackgroundImage: '',
  startPageImageWidth: 100,
  startPageImageHeight: 100,
  startPageImageZoom: 100,
  startPageNewsEnabled: true,
  startPageTrendsEnabled: true,
  startPageFeedsDefaultsApplied: false,
  startPageTrendRegion: 'US',
  musicPopupEnabled: true,
  musicPopupDefaultsApplied: false,
  language: 'en',
  liquidGlass: false,
  glassTransparency: 35,
  glassDistortion: 50,
  visibleToolbarButtons: DEFAULT_TOOLBAR_BUTTONS,
  searchEngine: 'google',
  popupsEnabled: true,
  sitePermissions: {},
  startupTabs: [],
  sessionRestorePromptEnabled: true,
  javascriptEnabled: true,
  adBlockEnabled: true,
  cookiesEnabled: true,
  passwordSavePromptsEnabled: true,
  notificationsEnabled: false,
  locationEnabled: false,
  cameraEnabled: false,
  microphoneEnabled: false,
  cacheEnabled: true,
  extensionWebRequestCompatibilityMode: false,
  extraExtensions: [],
  pinnedExtensions: [],
  downloadSafetyScanEnabled: true,
  memoryBudgetGB: 'auto',
  backgroundPolicy: 'balanced',
  backgroundSuspendMinutes: 10,
  sendPrivacyHeaders: true,
  developerToolsEnabled: true,
  aiAssistantEnabled: false,
  widevineEnabled: false,
  workspaces: [],
  simpleMode: false,
  suppressUpdateNotices: false,
  webAssemblyEnabled: true,
  hardwareAcceleration: true,
};

// Tracker / ad / malware hosts, generated from bundled filter lists
// (run `node tools/build-blocklist.js` to rebuild). Third-party subresources
// and initiated top-level navigations are cancelled; direct visits are allowed.
const BLOCKED_HOSTS = new Set();
try {
  const file = path.join(__dirname, 'blocklist.txt');
  for (const line of fs.readFileSync(file, 'utf8').split('\n')) {
    const host = line.trim();
    if (host) BLOCKED_HOSTS.add(host);
  }
} catch (_) { /* blocklist.txt missing: only the extension will block */ }

const userExtensionIds = new WeakMap();
const extensionLoadPromises = new WeakMap();
const downloads = new Map();
const downloadWindows = new Map();

const blockedRequestStore = BlockedRequestStore.createBlockedRequestStore();
let lastBlockedRevision = -1;
let nextTabId = 1;
let nextGroupId = 1;
const windows = new Set();
const settingsWindows = new Set();
const mediaWindows = new Map();
const extensionWindows = new Set();
const aiAssistantWindows = new Map();
const readerWindows = new Map();
const aiAssistantShareContexts = new Map();
const trustedClickTargets = new WeakMap();
const configuredSessions = new WeakSet();
const appInitiatedExtensionTabRemovals = new WeakSet();
const pendingPasswordPrompts = new WeakSet();
let chromeExtensions = null;
let updateStatus = 'Updates are checked when Wumbu starts.';
let widevineStatus = 'Off. No Widevine component is downloaded or updated.';
let updateCheckPromise = null;
let updatePromptOpen = false;

const settingsFile = path.join(app.getPath('userData'), 'settings.json');
const localePacksDirectory = path.join(app.getPath('userData'), 'locales');
const parentalControlsFile = path.join(app.getPath('userData'), 'parental-controls.json');
const sessionRecoveryFile = path.join(app.getPath('userData'), 'session-recovery.json');
const aiAssistantConfigFile = path.join(app.getPath('userData'), 'ai-assistant.enc');
const aiAssistantLocalConfigFile = path.join(app.getPath('userData'), 'ai-assistant-local.json');

function saveLocalePack(pack) {
  const target = path.join(localePacksDirectory, `${pack.language}.json`);
  const temporary = `${target}.tmp`;
  try {
    fs.mkdirSync(localePacksDirectory, { recursive: true, mode: 0o700 });
    fs.writeFileSync(temporary, JSON.stringify(pack), { mode: 0o600 });
    fs.renameSync(temporary, target);
  } catch (error) {
    try { fs.unlinkSync(temporary); } catch (_) { /* no temporary file to clean up */ }
    throw new Error(`Could not save the selected language pack: ${error.message}`);
  }
}

async function loadLocalePack(language) {
  if (language === 'en') return { language: 'en', messages: {} };
  if (!Object.hasOwn(LocaleManager.SUPPORTED_LANGUAGES, language)) {
    throw new Error('The selected interface language is not supported.');
  }
  const cachedPath = path.join(localePacksDirectory, `${language}.json`);
  try {
    const cached = JSON.parse(fs.readFileSync(cachedPath, 'utf8'));
    return LocaleManager.validateLanguagePack(cached, language);
  } catch (error) {
    if (error.code !== 'ENOENT') console.warn('The cached language pack is invalid; downloading a fresh copy:', error.message);
  }
  if (!app.isPackaged) {
    try {
      const source = JSON.parse(fs.readFileSync(path.join(__dirname, 'locales', `${language}.json`), 'utf8'));
      const pack = LocaleManager.validateLanguagePack(source, language);
      saveLocalePack(pack);
      return pack;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const pack = await LocaleManager.downloadLanguagePack(language);
  saveLocalePack(pack);
  return pack;
}

function isUiLocaleSender(sender) {
  return isSettingsSender(sender)
    || isStartPageSender(sender)
    || [...windows].some((browserWindow) => browserWindow.win.webContents === sender)
    || [...mediaWindows.values()].some((win) => !win.isDestroyed() && win.webContents === sender);
}
let restoringSession = false;
let settings = {
  ...SETTINGS_DEFAULTS,
  visibleToolbarButtons: [...DEFAULT_TOOLBAR_BUTTONS],
  parentalControlsEnabled: false,
};
try {
  const saved = JSON.parse(fs.readFileSync(settingsFile, 'utf8'));
  settings = { ...settings, ...saved };
} catch (_) { /* first run */ }
if (typeof settings.parentalControlsEnabled !== 'boolean') settings.parentalControlsEnabled = false;
let parentalControls = { pin: null, blockedDomains: [] };
try {
  const saved = JSON.parse(fs.readFileSync(parentalControlsFile, 'utf8'));
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
    parentalControls = {
      pin: saved.pin && typeof saved.pin.salt === 'string' && typeof saved.pin.hash === 'string' ? saved.pin : null,
      blockedDomains: Array.isArray(saved.blockedDomains)
        ? ParentalFilter.normalizeDomainList(saved.blockedDomains.join('\n')) : [],
    };
  }
} catch (error) {
  if (error.code !== 'ENOENT') console.error('Could not load parental controls:', error.message);
}
delete settings.startPageLiquidGlass;
if (settings.theme === 'light' || settings.theme === 'dark' || settings.theme === 'system') {
  // Keep the saved theme selection.
} else {
  settings.theme = SETTINGS_DEFAULTS.theme;
}
if (!START_PAGE_BACKGROUNDS.has(settings.startPageBackground)) {
  settings.startPageBackground = SETTINGS_DEFAULTS.startPageBackground;
}
for (const key of UiCustomization.COLOR_KEYS) {
  if (!UiCustomization.isColor(settings[key])) settings[key] = SETTINGS_DEFAULTS[key];
}
if (!Number.isInteger(settings.uiScale) || settings.uiScale < 80 || settings.uiScale > 120) {
  settings.uiScale = SETTINGS_DEFAULTS.uiScale;
}
if (!UiCustomization.validateCustomCss(settings.customUiCss).ok) {
  console.warn('Ignoring invalid saved custom UI CSS.');
  settings.customUiCss = '';
}
if (!UiCustomization.validateCustomHtml(settings.customUiHtml).ok) settings.customUiHtml = '';
if (!UiCustomization.validateCustomJs(settings.customUiJs).ok) settings.customUiJs = '';
if (typeof settings.startPageBackgroundColor !== 'string' || !/^#[\da-f]{6}$/i.test(settings.startPageBackgroundColor)) {
  settings.startPageBackgroundColor = SETTINGS_DEFAULTS.startPageBackgroundColor;
}
if (typeof settings.startPageBackgroundImage !== 'string') settings.startPageBackgroundImage = '';
for (const key of ['startPageNewsEnabled', 'startPageTrendsEnabled', 'musicPopupEnabled', 'popupsEnabled']) {
  if (typeof settings[key] !== 'boolean') settings[key] = SETTINGS_DEFAULTS[key];
}
if (!START_PAGE_TREND_REGIONS.has(settings.startPageTrendRegion)) {
  settings.startPageTrendRegion = SETTINGS_DEFAULTS.startPageTrendRegion;
}
if (!Object.hasOwn(LocaleManager.SUPPORTED_LANGUAGES, settings.language)) {
  settings.language = SETTINGS_DEFAULTS.language;
}
app.commandLine.appendSwitch('lang', LocaleManager.websiteLocale(settings.language));
if (settings.startPageBackgroundImage) {
  settings.startPageBackgroundImage = path.resolve(settings.startPageBackgroundImage);
  if (!START_PAGE_IMAGE_EXTENSIONS.has(path.extname(settings.startPageBackgroundImage).toLowerCase())) {
    settings.startPageBackgroundImage = '';
  }
}
for (const key of ['startPageImageWidth', 'startPageImageHeight']) {
  if (!Number.isInteger(settings[key]) || settings[key] < 10 || settings[key] > 300) {
    settings[key] = SETTINGS_DEFAULTS[key];
  }
}
if (!Number.isInteger(settings.startPageImageZoom) || settings.startPageImageZoom < 50 || settings.startPageImageZoom > 200) {
  settings.startPageImageZoom = SETTINGS_DEFAULTS.startPageImageZoom;
}
if (typeof settings.liquidGlass !== 'boolean') settings.liquidGlass = SETTINGS_DEFAULTS.liquidGlass;
if (typeof settings.passwordSavePromptsEnabled !== 'boolean') {
  settings.passwordSavePromptsEnabled = SETTINGS_DEFAULTS.passwordSavePromptsEnabled;
}
if (typeof settings.startPageLiquidGlass !== 'boolean') settings.startPageLiquidGlass = SETTINGS_DEFAULTS.startPageLiquidGlass;
for (const key of ['glassTransparency', 'glassDistortion']) {
  if (!Number.isInteger(settings[key]) || settings[key] < 0 || settings[key] > 100) {
    settings[key] = SETTINGS_DEFAULTS[key];
  }
}
settings.visibleToolbarButtons = Array.isArray(settings.visibleToolbarButtons)
  ? [...new Set(settings.visibleToolbarButtons.filter((id) => TOOLBAR_BUTTONS.has(id)))]
  : [...DEFAULT_TOOLBAR_BUTTONS];
if (!Object.hasOwn(SEARCH_ENGINES, settings.searchEngine)) settings.searchEngine = 'google';
settings.sitePermissions = normalizeSitePermissions(settings.sitePermissions);
if (typeof settings.sessionRestorePromptEnabled !== 'boolean') {
  settings.sessionRestorePromptEnabled = SETTINGS_DEFAULTS.sessionRestorePromptEnabled;
}
if (typeof settings.aiAssistantEnabled !== 'boolean') {
  settings.aiAssistantEnabled = SETTINGS_DEFAULTS.aiAssistantEnabled;
}
if (typeof settings.widevineEnabled !== 'boolean') {
  settings.widevineEnabled = SETTINGS_DEFAULTS.widevineEnabled;
}
if (settings.widevineEnabled) widevineStatus = 'Waiting for Widevine component initialization.';
settings.workspaces = WorkspaceStore.normalizeWorkspaces(settings.workspaces);
if (typeof settings.simpleMode !== 'boolean') settings.simpleMode = SETTINGS_DEFAULTS.simpleMode;
settings.startupTabs = normalizeStartupTabs(settings.startupTabs);
if (!Array.isArray(settings.extraExtensions)) settings.extraExtensions = [];
if (!Array.isArray(settings.pinnedExtensions)) settings.pinnedExtensions = [];
settings.pinnedExtensions = [...new Set(settings.pinnedExtensions.filter((id) => typeof id === 'string' && id.length <= 128))];
delete settings.ublockEnabled;
if (typeof settings.adBlockEnabled !== 'boolean') settings.adBlockEnabled = true;
if (typeof settings.extensionWebRequestCompatibilityMode !== 'boolean') {
  settings.extensionWebRequestCompatibilityMode = false;
}
const extensionWebRequestCompatibilityModeAtLaunch = settings.extensionWebRequestCompatibilityMode;
if (typeof settings.suppressUpdateNotices !== 'boolean') settings.suppressUpdateNotices = false;
if (settings.cacheEnabled === false) app.commandLine.appendSwitch('disable-http-cache');
if (!['auto', 2, 4, 6, 8].includes(settings.memoryBudgetGB)) settings.memoryBudgetGB = 'auto';
if (!['balanced', 'conserve'].includes(settings.backgroundPolicy)) settings.backgroundPolicy = 'balanced';
if (![0, 5, 10, 20, 30].includes(settings.backgroundSuspendMinutes)) settings.backgroundSuspendMinutes = 10;
if (settings.hardwareAcceleration === false) app.disableHardwareAcceleration();
if (settings.webAssemblyEnabled === false) app.commandLine.appendSwitch('js-flags', '--no-expose-wasm');

const vaultFile = path.join(app.getPath('userData'), 'passwords.enc');

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    fs.writeFileSync(settingsFile, JSON.stringify(settings, null, 2));
    return true;
  } catch (err) {
    console.warn('Could not save settings:', err && err.message);
    return false;
  }
}

if (applyDefaultFeedPreferences(settings)) {
  if (!saveSettings()) console.warn('Could not persist the default-on Start Page feed settings.');
}
if (applyDefaultMusicPopupPreference(settings)) {
  if (!saveSettings()) console.warn('Could not persist the default-on media player setting.');
}

function saveSessionRecovery() {
  if (restoringSession) return;
  const tabs = [];
  let hasRegularWindow = false;
  let activeIndex = 0;
  for (const browserWindow of windows) {
    if (browserWindow.isPrivate || browserWindow.win.isDestroyed()) continue;
    hasRegularWindow = true;
    for (const tab of browserWindow.tabs) {
      if (tab.isPrivate) continue;
      const url = tab.pendingURL || tab.url;
      if (url !== HOME_PAGE && !/^https?:\/\//i.test(url || '')) continue;
      if (browserWindow.activeId === tab.id) activeIndex = tabs.length;
      tabs.push({ url: url || HOME_PAGE, title: tab.title || '' });
    }
  }
  if (!tabs.length && hasRegularWindow) tabs.push({ url: HOME_PAGE, title: 'New Tab' });
  if (!tabs.length) return;
  const offset = Math.max(0, tabs.length - SessionRecovery.MAX_TABS);
  const savedTabs = tabs.slice(offset);
  try {
    SessionRecovery.writeSession(sessionRecoveryFile, {
      version: 1,
      savedAt: Date.now(),
      activeIndex: Math.max(0, Math.min(savedTabs.length - 1, activeIndex - offset)),
      tabs: savedTabs,
    });
  } catch (error) {
    console.warn('Could not save tabs for session recovery:', error.message);
  }
}

function clearSessionRecovery() {
  try {
    SessionRecovery.clearSession(sessionRecoveryFile);
    return true;
  } catch (error) {
    console.warn('Could not clear recovered tabs:', error.message);
    return false;
  }
}

// ---------- history (normal windows only) ----------
const historyFile = path.join(app.getPath('userData'), 'history.json');
let history = [];
try {
  const savedHistory = JSON.parse(fs.readFileSync(historyFile, 'utf8'));
  if (!Array.isArray(savedHistory)) throw new Error('History data must be an array.');
  history = savedHistory.filter((entry) => entry && typeof entry.url === 'string'
    && /^https?:\/\//i.test(entry.url) && Number.isFinite(entry.time)).slice(-500);
} catch (err) {
  if (err.code !== 'ENOENT') console.warn('Could not load browsing history:', err && err.message);
}

const bookmarksFile = path.join(app.getPath('userData'), 'bookmarks.json');
let bookmarks = [];
try { bookmarks = JSON.parse(fs.readFileSync(bookmarksFile, 'utf8')); } catch (_) { /* first run */ }

const readingListFile = path.join(app.getPath('userData'), 'reading-list.json');
let readingList = [];
try {
  const savedReadingList = JSON.parse(fs.readFileSync(readingListFile, 'utf8'));
  if (!Array.isArray(savedReadingList)) throw new Error('Reading list data must be an array.');
  const seenReadingListURLs = new Set();
  readingList = savedReadingList.slice(0, 500).flatMap((entry) => {
    const url = normalizeFavoriteURL(entry && entry.url);
    if (!url || seenReadingListURLs.has(url)) return [];
    seenReadingListURLs.add(url);
    return [{
      title: String(entry.title || new URL(url).hostname).trim().slice(0, 120) || new URL(url).hostname,
      url,
    }];
  });
} catch (error) {
  if (error.code !== 'ENOENT') console.warn('Could not load reading list:', error.message);
}

const DEFAULT_FAVORITES = [
  { title: 'Google', url: 'https://www.google.com/' },
  { title: 'YouTube', url: 'https://www.youtube.com/' },
  { title: 'Reddit', url: 'https://www.reddit.com/' },
  { title: 'GitHub', url: 'https://github.com/' },
  { title: 'Xbox Cloud', url: 'https://www.xbox.com/play' },
  { title: 'GeForce NOW', url: 'https://play.geforcenow.com/' },
];
const favoritesFile = path.join(app.getPath('userData'), 'favorites.json');

function normalizeFavoriteURL(value) {
  let url = String(value || '').trim();
  if (!url || url.length > 2048) return null;
  if (!/^https?:\/\//i.test(url)) {
    if (/^[a-z][a-z\d+.-]*:\/\//i.test(url)) return null;
    const protocol = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?(?:\/|$)/i.test(url) ? 'http' : 'https';
    url = `${protocol}://${url}`;
  }
  try {
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) return null;
    return parsed.href;
  } catch (_) {
    return null;
  }
}

function normalizeStartupTabs(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(normalizeFavoriteURL).filter(Boolean))];
}

function normalizePermissionOrigin(value) {
  if (typeof value !== 'string' || value.length > 2048) return '';
  try {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password) return '';
    return url.origin;
  } catch (_) {
    return '';
  }
}

function normalizeSitePermissions(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const permissions = {};
  for (const [origin, rules] of Object.entries(value).slice(0, 100)) {
    if (normalizePermissionOrigin(origin) !== origin || !rules || typeof rules !== 'object' || Array.isArray(rules)) continue;
    const normalizedRules = {};
    for (const key of ['notifications', 'geolocation', 'camera', 'microphone', 'popups']) {
      if (rules[key] === 'allow' || rules[key] === 'block') normalizedRules[key] = rules[key];
    }
    if (rules.adBlock === 'allow') normalizedRules.adBlock = 'allow';
    if (Object.keys(normalizedRules).length) permissions[origin] = normalizedRules;
  }
  return permissions;
}

function validSitePermissions(value) {
  const allowedKeys = new Set(['notifications', 'geolocation', 'camera', 'microphone', 'adBlock', 'popups']);
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length > 100) return false;
  return Object.entries(value).every(([origin, rules]) => (
    normalizePermissionOrigin(origin) === origin
    && rules && typeof rules === 'object' && !Array.isArray(rules)
    && Object.entries(rules).every(([key, permission]) => (
      allowedKeys.has(key)
      && (key === 'adBlock' ? permission === 'allow' : permission === 'allow' || permission === 'block')
    ))
  ));
}

function normalizeFavorite(value) {
  if (!value || typeof value !== 'object') return null;
  const url = normalizeFavoriteURL(value.url);
  if (!url) return null;
  const title = String(value.title || '').trim().slice(0, 60) || new URL(url).hostname;
  return { title, url };
}

let favorites = DEFAULT_FAVORITES.map((favorite) => ({ ...favorite }));
try {
  const storedFavorites = JSON.parse(fs.readFileSync(favoritesFile, 'utf8'));
  if (!Array.isArray(storedFavorites)) throw new Error('Favorites data must be an array.');
  const uniqueFavorites = new Map();
  for (const favorite of storedFavorites) {
    const normalized = normalizeFavorite(favorite);
    if (normalized && !uniqueFavorites.has(normalized.url)) uniqueFavorites.set(normalized.url, normalized);
  }
  favorites = [...uniqueFavorites.values()];
} catch (err) {
  if (err.code !== 'ENOENT') console.warn('Could not load favorites:', err && err.message);
}

function saveFavorites() {
  try {
    fs.mkdirSync(path.dirname(favoritesFile), { recursive: true });
    fs.writeFileSync(favoritesFile, JSON.stringify(favorites, null, 2));
    return true;
  } catch (err) {
    console.warn('Could not save favorites:', err && err.message);
    return false;
  }
}

function publishFavorites() {
  for (const browserWindow of windows) {
    for (const tab of browserWindow.tabs) {
      if (tab.isStartPage && tab.view && !tab.view.webContents.isDestroyed()) {
        tab.view.webContents.send('favorites:updated', favorites);
      }
    }
  }
}

function publishPinnedExtensions() {
  const pinned = pinnedExtensionSnapshots();
  for (const browserWindow of windows) {
    for (const tab of browserWindow.tabs) {
      if (tab.isStartPage && tab.view && !tab.view.webContents.isDestroyed()) {
        tab.view.webContents.send('extensions:pinned-updated', pinned);
      }
    }
  }
}

function saveBookmarks() {
  try {
    fs.mkdirSync(path.dirname(bookmarksFile), { recursive: true });
    fs.writeFileSync(bookmarksFile, JSON.stringify(bookmarks, null, 2));
    return true;
  } catch (err) {
    console.warn('Could not save bookmarks:', err && err.message);
    return false;
  }
}

function toggleBookmark(w) {
  const tab = activeTab(w);
  if (!tab || !/^https?:\/\//i.test(tab.url)) return;
  const previous = bookmarks.slice();
  const index = bookmarks.findIndex((bookmark) => bookmark.url === tab.url);
  if (index >= 0) bookmarks.splice(index, 1);
  else bookmarks.unshift({ title: tab.title || tab.url, url: tab.url });
  if (!saveBookmarks()) {
    bookmarks = previous;
    return;
  }
  windows.forEach(push);
}

function saveReadingList() {
  try {
    fs.mkdirSync(path.dirname(readingListFile), { recursive: true });
    fs.writeFileSync(readingListFile, JSON.stringify(readingList, null, 2));
    return true;
  } catch (error) {
    console.warn('Could not save reading list:', error.message);
    return false;
  }
}

function showReadingListSaveError(w) {
  dialog.showMessageBox(w.win, {
    type: 'error',
    title: 'Reading List',
    message: 'Wumbu could not save your reading list.',
    detail: 'Check that your profile folder is writable and try again.',
  });
}

function toggleReadingList(w) {
  const tab = activeTab(w);
  const url = tab && normalizeFavoriteURL(tab.url);
  if (!tab || privateContext(w, tab) || !url) return;
  const previous = readingList.slice();
  const index = readingList.findIndex((entry) => entry.url === url);
  if (index >= 0) readingList.splice(index, 1);
  else readingList.unshift({ title: tab.title || url, url });
  readingList = readingList.slice(0, 500);
  if (!saveReadingList()) {
    readingList = previous;
    showReadingListSaveError(w);
  }
}

function removeReadingListEntry(w, url) {
  const previous = readingList.slice();
  readingList = readingList.filter((entry) => entry.url !== url);
  if (!saveReadingList()) {
    readingList = previous;
    showReadingListSaveError(w);
  }
}

function recordHistory(url, title) {
  if (history.length && history[history.length - 1].url === url) return;
  history.push({ url, title, time: Date.now() });
  history = history.slice(-500);
  try { fs.writeFileSync(historyFile, JSON.stringify(history)); } catch (_) { /* best effort */ }
}

function clearHistory() {
  const previous = history;
  history = [];
  try {
    fs.writeFileSync(historyFile, '[]');
    return true;
  } catch (err) {
    history = previous;
    console.warn('Could not clear history:', err && err.message);
    return false;
  }
}

// ---------- privacy ----------
// True if host, or any parent domain of it, is on the blocklist.
function hostListed(host) {
  if (isGitHubCodespacesHost(host)) return false;
  const parts = host.split('.');
  for (let i = 0; i < parts.length - 1; i++) {
    if (BLOCKED_HOSTS.has(parts.slice(i).join('.'))) return true;
  }
  return false;
}

// Rough "same site" test so same-site subresource requests are not blocked.
function sameSite(a, b) {
  if (a === b || a.endsWith('.' + b) || b.endsWith('.' + a)) return true;
  const tail = (h) => h.split('.').slice(-2).join('.');
  return tail(a) === tail(b);
}

function isTracker(details) {
  let host;
  try { host = new URL(details.url).hostname; } catch (_) { return false; }
  if (!hostListed(host)) return false;
  const initiator = details.referrer || details.initiatorOrigin;
  if (initiator) {
    try {
      const initiatorOrigin = normalizePermissionOrigin(new URL(initiator).origin);
      if (settings.sitePermissions[initiatorOrigin]?.adBlock === 'allow') return false;
    } catch (_) { /* no referrer */ }
  }
  if (details.resourceType === 'mainFrame') return !!initiator;
  if (!initiator) return true;
  try {
    const initiatorUrl = new URL(initiator);
    if (sameSite(initiatorUrl.hostname, host)) return false;
  } catch (_) { /* no referrer */ }
  return true;
}

function recordBlockedRequest(ses, details) {
  blockedRequestStore.record(ses, details);
}

function clearBlockedRequestStats() {
  const sessionsToClear = new Set([session.defaultSession]);
  for (const browserWindow of windows) {
    for (const tab of browserWindow.tabs) sessionsToClear.add(tab.ses);
  }
  for (const ses of sessionsToClear) clearBlockedRequestStatsForSession(ses);
}

function clearBlockedRequestStatsForSession(ses) {
  blockedRequestStore.clear(ses);
}

async function loadUserExtensions(ses, directories = settings.extraExtensions) {
  let loaded = userExtensionIds.get(ses);
  if (!loaded) {
    loaded = new Map();
    userExtensionIds.set(ses, loaded);
  }
  for (const directory of directories) {
    try {
      const resolved = path.resolve(directory);
      if (loaded.has(resolved) || !fs.existsSync(path.join(resolved, 'manifest.json'))) continue;
      const extension = await loadExtension(ses, resolved);
      loaded.set(resolved, extension.id);
    } catch (err) {
      console.warn(`Extension did not load from ${directory}:`, err && err.message);
    }
  }
}

async function loadExtension(ses, directory) {
  const extension = await ses.extensions.loadExtension(directory, { allowFileAccess: true });
  if (extension.manifest.manifest_version === 3 && extension.manifest.background?.service_worker) {
    if (typeof ses.serviceWorkers?.startWorkerForScope !== 'function') {
      console.warn(`Could not start the service worker for ${extension.name}: this Electron session does not support service workers.`);
    } else {
      try {
        await ses.serviceWorkers.startWorkerForScope(extension.url);
      } catch (error) {
        console.warn(`Could not start the service worker for ${extension.name}:`, error && error.message);
      }
    }
  }
  return extension;
}

function configureSession(ses) {
  if (configuredSessions.has(ses)) return;
  configuredSessions.add(ses);

  const isPermissionAllowed = (permission, details = {}, fallbackOrigin = '') => {
    if (ALLOWED_SESSION_PERMISSIONS.has(permission)) return true;
    const origin = normalizePermissionOrigin(details.requestingUrl || details.securityOrigin || fallbackOrigin);
    const siteRules = origin ? settings.sitePermissions[origin] || {} : {};
    const allowed = (key, defaultValue) => (
      siteRules[key] === 'allow' ? true
        : siteRules[key] === 'block' ? false
          : defaultValue
    );
    if (permission === 'notifications') return allowed('notifications', settings.notificationsEnabled === true);
    if (permission === 'geolocation') return allowed('geolocation', settings.locationEnabled === true);
    if (permission === 'media') {
      const mediaTypes = Array.isArray(details?.mediaType) ? details.mediaType : [details?.mediaType];
      return mediaTypes.length > 0 && mediaTypes.every((type) => (
        (type === 'video' && allowed('camera', settings.cameraEnabled === true))
        || (type === 'audio' && allowed('microphone', settings.microphoneEnabled === true))
      ));
    }
    return false;
  };
  ses.setPermissionRequestHandler((_wc, permission, callback, details) => {
    callback(isPermissionAllowed(permission, details));
  });
  ses.setPermissionCheckHandler((_wc, permission, origin, details) => (
    isPermissionAllowed(permission, details, origin)
  ));

  if (ses === session.defaultSession) {
    chromeExtensions = new ElectronChromeExtensions({
      session: ses,
      createTab: async (details) => {
        const regularWindows = [...windows].filter((candidate) => !candidate.isPrivate
          && candidate.ses === ses && !candidate.win.isDestroyed());
        const owner = regularWindows.find((candidate) => candidate.win.id === details.windowId)
          || regularWindows.find((candidate) => !candidate.win.isDestroyed() && candidate.win.isFocused())
          || regularWindows[0];
        if (!owner) {
          throw new Error('No regular Wumbu window is available for this extension tab.');
        }
        const tab = createTab(owner, details.url || HOME_PAGE, details.active !== false);
        return [tab.view.webContents, owner.win];
      },
      selectTab: (webContents, browserWindow) => {
        const owner = [...windows].find((candidate) => candidate.win === browserWindow);
        const tab = owner?.tabs.find((item) => item.view?.webContents === webContents);
        if (owner && tab) activate(owner, tab.id);
      },
      removeTab: (webContents, browserWindow) => {
        if (appInitiatedExtensionTabRemovals.has(webContents)) return;
        const owner = [...windows].find((candidate) => candidate.win === browserWindow);
        const tab = owner?.tabs.find((item) => item.view?.webContents === webContents);
        if (owner && tab) closeTab(owner, tab.id);
      },
      createWindow: async (details) => {
        if (details.incognito) {
          throw new Error('Private extension windows are not supported.');
        }
        const urls = Array.isArray(details.url) ? details.url : [details.url];
        const owner = createWindow({ url: urls[0] || HOME_PAGE });
        for (const url of urls.slice(1)) createTab(owner, url, false);
        return owner.win;
      },
      removeWindow: (browserWindow) => {
        if (!browserWindow.isDestroyed()) browserWindow.close();
      },
      requestPermissions: async (extension, requested) => {
        const permissions = [...(requested.permissions || []), ...(requested.origins || [])];
        const owner = BrowserWindow.getFocusedWindow();
        const options = {
          type: 'warning',
          title: 'Extension permission request',
          message: `${extension.name} is requesting additional permissions.`,
          detail: permissions.length ? permissions.join('\n') : 'No additional permissions were specified.',
          buttons: ['Deny', 'Allow'],
          defaultId: 0,
          cancelId: 0,
        };
        const result = owner
          ? await dialog.showMessageBox(owner, options)
          : await dialog.showMessageBox(options);
        return result.response === 1;
      },
    });
    ElectronChromeExtensions.handleCRXProtocol(ses);
  }

  // Electron's session.webRequest handlers suppress extension chrome.webRequest listeners.
  // Keep Wumbu's filters in private sessions, where extensions are unavailable, and let
  // extension blockers own requests in the opt-in compatibility mode.
  if (ses !== session.defaultSession || !extensionWebRequestCompatibilityModeAtLaunch) {
    ses.webRequest.onBeforeRequest((details, callback) => {
      if (settings.parentalControlsEnabled) {
        let host = '';
        try { host = new URL(details.url).hostname; } catch (_) { /* non-URL request */ }
        if (ParentalFilter.matchingDomain(host, new Set(parentalControls.blockedDomains))) {
          return callback({ cancel: true });
        }
      }
      if (settings.adBlockEnabled && isTracker(details)) {
        recordBlockedRequest(ses, details);
        return callback({ cancel: true });
      }
      callback({ cancel: false });
    });

    ses.webRequest.onBeforeSendHeaders((details, callback) => {
      if (!settings.cookiesEnabled) {
        for (const name of Object.keys(details.requestHeaders)) {
          if (['cookie', 'cookie2'].includes(name.toLowerCase())) delete details.requestHeaders[name];
        }
      }
      if (settings.sendPrivacyHeaders) {
        details.requestHeaders.DNT = '1';
        details.requestHeaders['Sec-GPC'] = '1';
      }
      callback({ requestHeaders: details.requestHeaders });
    });

    ses.webRequest.onHeadersReceived((details, callback) => {
      if (settings.cookiesEnabled) return callback({ responseHeaders: details.responseHeaders });
      const responseHeaders = { ...details.responseHeaders };
      for (const name of Object.keys(responseHeaders)) {
        if (['set-cookie', 'set-cookie2'].includes(name.toLowerCase())) delete responseHeaders[name];
      }
      callback({ responseHeaders });
    });
  }

  const extensionLoads = [];
  if (ses === session.defaultSession) {
    extensionLoads.push(loadUserExtensions(ses));
    extensionLoadPromises.set(ses, Promise.all(extensionLoads).then(() => publishPinnedExtensions()));
  }

  ses.on('will-download', (event, item, webContents) => {
    handleDownload(ses, event, item, webContents);
  });
}

const flaggedDownloadExtensions = new Set([
  '.exe', '.msi', '.dll', '.scr', '.com', '.bat', '.cmd', '.ps1', '.psm1', '.vbs', '.vbe', '.js', '.jse', '.hta', '.lnk', '.reg', '.jar', '.chm', '.docm', '.xlsm', '.pptm',
]);

function downloadOwner(ses, webContents) {
  const browser = [...windows].find((candidate) => candidate.tabs.some((tab) => tab.ses === ses
    && tab.view && tab.view.webContents === webContents));
  const tab = browser && browser.tabs.find((item) => item.view && item.view.webContents === webContents);
  return {
    window: browser ? browser.win : BrowserWindow.fromWebContents(webContents),
    isPrivate: !!(browser && (browser.isPrivate || (tab && tab.isPrivate))),
  };
}

function downloadSnapshot(download, isPrivate) {
  if (download.isPrivate !== isPrivate) return null;
  return {
    id: download.id,
    filename: download.filename,
    url: download.url,
    status: download.status,
    receivedBytes: download.receivedBytes,
    totalBytes: download.totalBytes,
    percent: download.totalBytes ? Math.floor(download.receivedBytes / download.totalBytes * 100) : 0,
    scanStatus: download.scanStatus,
    scanDetail: download.scanDetail,
    sha256: download.sha256,
    path: download.status === 'Complete' ? download.targetPath : '',
  };
}

function publishDownloads() {
  for (const browser of windows) push(browser);
  for (const entry of downloadWindows.values()) {
    if (entry.win.isDestroyed()) continue;
    entry.win.webContents.send('downloads-state', [...downloads.values()]
      .filter((download) => download.isPrivate === entry.isPrivate)
      .map((download) => downloadSnapshot(download, entry.isPrivate)));
  }
}

function handleDownloadCommand(isPrivate, name, id) {
  if (name === 'clear') {
    for (const [downloadId, download] of downloads) {
      if (download.isPrivate === isPrivate && !['Downloading', 'Scanning', 'Choose save location'].includes(download.status)) downloads.delete(downloadId);
    }
    publishDownloads();
    return;
  }
  const download = downloads.get(id);
  if (!download || download.isPrivate !== isPrivate) return;
  if (name === 'cancel' && download.item) download.item.cancel();
  else if (name === 'open' && download.status === 'Complete') shell.openPath(download.targetPath);
  else if (name === 'show' && download.status === 'Complete') shell.showItemInFolder(download.targetPath);
}

function defenderCliPath() {
  if (process.platform !== 'win32') return null;
  const candidates = [];
  if (process.env.ProgramFiles) candidates.push(path.join(process.env.ProgramFiles, 'Windows Defender', 'MpCmdRun.exe'));
  if (process.env.ProgramData) {
    const platformDirectory = path.join(process.env.ProgramData, 'Microsoft', 'Windows Defender', 'Platform');
    try {
      const versions = fs.readdirSync(platformDirectory).sort().reverse();
      for (const version of versions) candidates.push(path.join(platformDirectory, version, 'MpCmdRun.exe'));
    } catch (_) { /* Defender platform directory is optional */ }
  }
  return candidates.find((candidate) => fs.existsSync(candidate)) || null;
}

async function scanDownloadFile(filePath) {
  if (!settings.downloadSafetyScanEnabled) return { status: 'disabled', detail: 'File scanning is disabled in Advanced settings.' };
  const scanner = defenderCliPath();
  if (!scanner) return { status: 'unavailable', detail: 'Windows Defender command-line scanner was not found.' };
  try {
    const result = await execFileAsync(scanner, ['-Scan', '-ScanType', '3', '-File', filePath, '-DisableRemediation'], {
      timeout: 5 * 60 * 1000,
      maxBuffer: 1024 * 1024,
      windowsHide: true,
    });
    const output = `${result.stdout || ''}\n${result.stderr || ''}`;
    if (/threat\s+(was\s+)?detected|malware\s+(was\s+)?detected|virus\s+(was\s+)?detected/i.test(output)) {
      return { status: 'detected', detail: 'Windows Defender reported a threat.' };
    }
    return { status: 'clean', detail: 'Windows Defender completed a scan without reporting a threat.' };
  } catch (err) {
    const output = `${err.stdout || ''}\n${err.stderr || ''}`;
    if (/threat\s+(was\s+)?detected|malware\s+(was\s+)?detected|virus\s+(was\s+)?detected/i.test(output)) {
      return { status: 'detected', detail: 'Windows Defender reported a threat.' };
    }
    return { status: 'unverified', detail: `Windows Defender could not verify this file (${err.code || 'scan error'}).` };
  }
}

async function hashFile(filePath) {
  const digest = crypto.createHash('sha256');
  for await (const chunk of fs.createReadStream(filePath)) digest.update(chunk);
  return digest.digest('hex');
}

function moveQuarantinedFile(source, destination) {
  try {
    fs.renameSync(source, destination);
  } catch (err) {
    if (err.code !== 'EXDEV') throw err;
    fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL);
    fs.unlinkSync(source);
  }
}

async function finishDownload(download, state) {
  if (state !== 'completed') {
    download.status = state === 'cancelled' ? 'Canceled' : 'Interrupted';
    try { if (download.tempPath) fs.rmSync(download.tempPath, { force: true }); } catch (_) { /* best effort */ }
    publishDownloads();
    return;
  }

  download.status = 'Scanning';
  publishDownloads();
  const scan = await scanDownloadFile(download.tempPath);
  download.scanStatus = scan.status;
  download.scanDetail = scan.detail;
  try { download.sha256 = await hashFile(download.tempPath); }
  catch (err) { download.scanStatus = 'unverified'; download.scanDetail = `Could not read the file for verification: ${err.message}`; }

  const extension = path.extname(download.filename).toLowerCase();
  const dangerousType = flaggedDownloadExtensions.has(extension);
  const requiresConfirmation = scan.status !== 'clean' || dangerousType;
  if (requiresConfirmation) {
    const reason = scan.status === 'detected'
      ? 'Windows Defender reported a threat.'
      : scan.status === 'clean' && dangerousType
        ? `This file type (${extension}) can run code or contain active content. The antivirus scan did not report a threat.`
        : scan.detail;
    download.status = 'Flagged';
    download.scanDetail = reason;
    publishDownloads();
    const options = {
      type: 'warning',
      title: 'Review flagged download',
      message: `Wumbu flagged ${download.filename}.`,
      detail: `${reason}\n\nSHA-256: ${download.sha256 || 'unavailable'}\n\nKeep this file only if you trust its source.`,
      buttons: ['Keep anyway', 'Delete'],
      defaultId: 1,
      cancelId: 1,
    };
    const result = download.window && !download.window.isDestroyed()
      ? await dialog.showMessageBox(download.window, options)
      : await dialog.showMessageBox(options);
    if (result.response !== 0) {
      try { fs.rmSync(download.tempPath, { force: true }); } catch (_) { /* best effort */ }
      download.status = 'Deleted after warning';
      publishDownloads();
      return;
    }
  }

  try {
    moveQuarantinedFile(download.tempPath, download.targetPath);
    download.status = 'Complete';
  } catch (err) {
    download.status = 'Could not save';
    download.scanDetail = err.message;
  }
  publishDownloads();
}

async function handleDownload(ses, event, item, webContents) {
  const owner = downloadOwner(ses, webContents);
  const filename = path.basename(item.getFilename() || 'download');
  const id = crypto.randomUUID();
  const download = {
    id,
    filename,
    url: item.getURL(),
    status: 'Choose save location',
    scanStatus: 'pending',
    scanDetail: '',
    receivedBytes: 0,
    totalBytes: item.getTotalBytes(),
    targetPath: '',
    tempPath: '',
    webContentsId: webContents.id,
    item,
    window: owner.window,
    isPrivate: owner.isPrivate,
  };
  downloads.set(id, download);
  download.tempPath = path.join(app.getPath('temp'), `wumbu-${id}.quarantine`);
  item.setSavePath(download.tempPath);
  item.pause();
  publishDownloads();

  item.on('updated', (_event, state) => {
    download.receivedBytes = item.getReceivedBytes();
    download.totalBytes = item.getTotalBytes();
    download.status = state === 'interrupted' ? 'Interrupted' : 'Downloading';
    publishDownloads();
  });
  item.once('done', (_event, state) => { finishDownload(download, state).catch((err) => {
    download.status = 'Scan failed';
    download.scanStatus = 'unverified';
    download.scanDetail = err.message;
    publishDownloads();
  }); });

  try {
    const selection = await dialog.showSaveDialog(owner.window, {
      title: 'Save download',
      defaultPath: path.join(app.getPath('downloads'), filename),
    });
    if (selection.canceled || !selection.filePath) {
      item.cancel();
      return;
    }
    download.targetPath = selection.filePath;
    download.status = 'Downloading';
    item.resume();
    publishDownloads();
  } catch (err) {
    item.cancel();
    download.status = 'Canceled';
    download.scanDetail = err.message;
    publishDownloads();
  }
}

// ---------- helpers ----------
function windowFor(webContents) {
  const bw = BrowserWindow.fromWebContents(webContents);
  return [...windows].find((w) => w.win === bw);
}

function activeTab(w) {
  return w.tabs.find((t) => t.id === w.activeId) || null;
}

function privateContext(w, tab = activeTab(w)) {
  return !!(w.isPrivate || (tab && tab.isPrivate));
}

function clearPrivateTabData(tab, w) {
  if (!tab.isPrivate || w.isPrivate || tab.ses === w.ses) return;
  tab.ses.clearStorageData().catch((err) => {
    console.warn('Private tab storage could not be cleared:', err && err.message);
  });
  tab.ses.clearCache().catch((err) => {
    console.warn('Private tab cache could not be cleared:', err && err.message);
  });
}

function focusActiveTab(w) {
  const tab = activeTab(w);
  if (tab && tab.view) tab.view.webContents.focus();
}

function toggleFullscreen(w) {
  w.fullscreen = !w.fullscreen;
  w.win.setFullScreen(w.fullscreen);
  layout(w);
  push(w);
}

function handleFullscreenInput(w, event, input) {
  if (input.type !== 'keyDown' || input.isAutoRepeat) return;
  const key = typeof input.key === 'string' ? input.key.toLowerCase() : '';
  if ((input.control || input.meta) && input.shift && key === 'i' && settings.developerToolsEnabled) {
    event.preventDefault();
    const tab = activeTab(w);
    if (tab && tab.view) tab.view.webContents.toggleDevTools();
  } else if (key === 'f12' && settings.developerToolsEnabled) {
    event.preventDefault();
    const tab = activeTab(w);
    if (tab && tab.view) tab.view.webContents.toggleDevTools();
  } else if ((input.control || input.meta) && !input.alt && key === 'f') {
    event.preventDefault();
    openFindBar(w);
  } else if (input.key === 'F11') {
    event.preventDefault();
    toggleFullscreen(w);
  } else if (input.key === 'Escape' && w.fullscreen) {
    w.fullscreen = false;
    w.win.setFullScreen(false);
    layout(w);
    push(w);
  }
}

function safe(fn, fallback) {
  try { return fn(); } catch (_) { return fallback; }
}

// Navigation history API differs between Electron versions; this works with both.
const navOf = (wc) => wc.navigationHistory || wc;

function normalizeInput(input) {
  const text = (input || '').trim();
  if (!text) return HOME_PAGE;
  if (/^(https?|chrome-extension):\/\//i.test(text)) return text;
  if (/^(?:safari|wumbu):\/\/newtab$/i.test(text)) return HOME_PAGE;
  if (/^[^\s/]+\.[a-z]{2,}(:\d+)?(\/\S*)?$/i.test(text)) return `https://${text}`;
  if (/^localhost(:\d+)?(\/\S*)?$/i.test(text)) return `http://${text}`;
  return SEARCH_ENGINES[settings.searchEngine] + encodeURIComponent(text);
}

function startPageBackgroundImageURL() {
  const imagePath = settings.startPageBackgroundImage;
  return imagePath && fs.existsSync(imagePath) ? pathToFileURL(imagePath).href : '';
}

function loadTabURL(tab, url) {
  tab.failedURL = null;
  if (tab.ses === session.defaultSession && !tab.extensionsReady) {
    const extensionsReady = extensionLoadPromises.get(tab.ses);
    if (extensionsReady) {
      tab.pendingURL = url;
      if (!tab.waitingForExtensions) {
        tab.waitingForExtensions = true;
        const resumeNavigation = (error) => {
          if (error) console.warn('Extensions did not finish loading before page navigation:', error && error.message);
          tab.extensionsReady = true;
          tab.waitingForExtensions = false;
          const pendingURL = tab.pendingURL;
          tab.pendingURL = null;
          if (pendingURL && tab.view && !tab.view.webContents.isDestroyed()) loadTabURL(tab, pendingURL);
        };
        extensionsReady.then(() => resumeNavigation(), resumeNavigation);
      }
      return;
    }
    tab.extensionsReady = true;
  }

  const wc = tab.view.webContents;
  if (url === HOME_PAGE) {
    const newTabOverride = chromeExtensions?.getURLOverrides().newtab;
    if (newTabOverride) {
      tab.isStartPage = false;
      tab.url = newTabOverride;
      wc.loadURL(newTabOverride).catch(() => {});
      return;
    }
    tab.isStartPage = true;
    tab.url = HOME_PAGE;
    wc.loadFile(path.join(__dirname, 'ui', 'start.html'), {
      query: {
        theme: settings.theme,
        search: settings.searchEngine,
        background: settings.startPageBackground,
        backgroundColor: settings.startPageBackgroundColor,
        backgroundImage: startPageBackgroundImageURL(),
        newsEnabled: settings.startPageNewsEnabled,
        trendsEnabled: settings.startPageTrendsEnabled,
        trendRegion: settings.startPageTrendRegion,
        language: settings.language,
        imageWidth: settings.startPageImageWidth,
        imageHeight: settings.startPageImageHeight,
        imageZoom: settings.startPageImageZoom,
        liquidGlass: settings.liquidGlass,
        glassTransparency: settings.glassTransparency,
        glassDistortion: settings.glassDistortion,
        simpleMode: settings.simpleMode,
        uiBarColor: settings.uiBarColor,
        uiSurfaceColor: settings.uiSurfaceColor,
        uiTextColor: settings.uiTextColor,
        uiMutedColor: settings.uiMutedColor,
        uiAccentColor: settings.uiAccentColor,
        uiBorderColor: settings.uiBorderColor,
        uiScale: settings.uiScale,
      },
    }).catch(() => {});
    return;
  }
  tab.isStartPage = false;
  wc.loadURL(url).catch(() => {});
}

function installedSiteLaunch() {
  const urlArg = process.argv.find((arg) => arg.startsWith('--safari-app-url='));
  if (!urlArg) return null;
  try {
    const url = Buffer.from(urlArg.slice('--safari-app-url='.length), 'base64url').toString('utf8');
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return null;
    const nameArg = process.argv.find((arg) => arg.startsWith('--safari-app-name='));
    const name = nameArg
      ? Buffer.from(nameArg.slice('--safari-app-name='.length), 'base64url').toString('utf8')
      : parsed.hostname;
    return { url: parsed.href, name: name.slice(0, 100) };
  } catch (_) {
    return null;
  }
}

function createInstalledSiteWindow(url, name) {
  configureSession(session.defaultSession);
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 520,
    minHeight: 420,
    title: name,
    icon: path.join(__dirname, 'assets', 'wumbu.ico'),
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: true,
      javascript: settings.javascriptEnabled,
    },
  });
  win.webContents.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:/i.test(target)) shell.openExternal(target);
    return { action: 'deny' };
  });
  win.loadURL(url).catch(() => {});
  return win;
}

// ---------- windows & layout ----------
function createWindow({ isPrivate = false, url } = {}) {
  const ses = isPrivate ? session.fromPartition(`private-${Date.now()}`) : session.defaultSession;
  configureSession(ses);

  const win = new BrowserWindow({
    width: 1200,
    height: 820,
    minWidth: 640,
    minHeight: 420,
    frame: false,
    icon: path.join(__dirname, 'assets', 'wumbu.ico'),
    backgroundColor: browserWindowBackgroundColor(isPrivate),
    ...(supportsAcrylicMaterial ? {
      transparent: true,
      backgroundMaterial: settings.liquidGlass ? 'acrylic' : 'none',
    } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      spellcheck: true,
    },
  });
  win.setMenuBarVisibility(false);

  const w = {
    win, isPrivate, ses, tabs: [], groups: [], activeId: null,
    fullscreen: false,
    findBarVisible: false, findQuery: '',
    splitTabIds: [], displayedTabIds: [], splitPickerOpen: false, splitPickerTabIds: [],
  };
  windows.add(w);

  win.on('close', () => {
    saveSessionRecovery();
    for (const tab of w.tabs) {
      if (tab.ses === session.defaultSession && tab.view) untrackExtensionTab(tab.view.webContents);
    }
  });
  win.on('resize', () => layout(w));
  win.on('enter-full-screen', () => { w.fullscreen = true; layout(w); push(w); });
  win.on('leave-full-screen', () => { w.fullscreen = false; layout(w); push(w); });
  win.on('maximize', () => { layout(w); push(w); });
  win.on('unmaximize', () => { layout(w); push(w); });
  win.on('focus', () => { setMenu(w); push(w); });
  win.webContents.on('before-input-event', (event, input) => handleFullscreenInput(w, event, input));
  win.on('closed', () => {
    windows.delete(w);
    for (const tab of w.tabs) clearPrivateTabData(tab, w);
    if (isPrivate) {
      // Private windows use an in-memory partition; clear anything left anyway.
      ses.clearStorageData().catch(() => {});
      ses.clearCache().catch(() => {});
    }
  });

  win.webContents.on('did-finish-load', () => push(w));

  win.loadFile(path.join(__dirname, 'ui', 'index.html'));
  createTab(w, url || HOME_PAGE);
  return w;
}

function layout(w) {
  if (w.win.isDestroyed()) return;
  const [width, height] = w.win.getContentSize();
  const chromeHeight = visibleChromeHeight(w);
  const top = chromeHeight;
  const contentHeight = Math.max(0, height - chromeHeight);
  const paneCount = w.displayedTabIds.length;
  if (paneCount < 1) return;
  const columns = w.splitTabIds.length >= 2 ? Math.ceil(Math.sqrt(paneCount)) : 1;
  const rows = Math.ceil(paneCount / columns);
  const gap = paneCount > 1 ? 6 : 0;
  const paneWidth = (width - gap * (columns - 1)) / columns;
  const paneHeight = (contentHeight - gap * (rows - 1)) / rows;

  w.displayedTabIds.forEach((id, index) => {
    const tab = w.tabs.find((item) => item.id === id);
    if (!tab || !tab.view) return;
    const column = index % columns;
    const row = Math.floor(index / columns);
    tab.view.setBounds({
      x: Math.round(column * (paneWidth + gap)),
      y: Math.round(top + row * (paneHeight + gap)),
      width: Math.max(0, Math.round(paneWidth)),
      height: Math.max(0, Math.round(paneHeight)),
    });
  });
}

function showTabs(w, tabs) {
  for (const id of w.displayedTabIds) {
    const displayed = w.tabs.find((tab) => tab.id === id);
    if (displayed && displayed.view) w.win.contentView.removeChildView(displayed.view);
  }
  w.displayedTabIds = [];

  for (const tab of tabs) {
    if (!tab || w.displayedTabIds.includes(tab.id)) continue;
    if (tab.hibernated || !tab.view) {
      const wasHibernated = tab.hibernated;
      tab.hibernated = false;
      attachTabView(w, tab);
      if (wasHibernated) loadTabURL(tab, normalizeInput(tab.url || HOME_PAGE));
    }
    w.win.contentView.addChildView(tab.view);
    w.displayedTabIds.push(tab.id);
  }
  layout(w);
}

function setSplitPickerOpen(w, open) {
  if (open === w.splitPickerOpen) return;
  if (open) {
    w.splitPickerTabIds = w.displayedTabIds.slice();
    w.splitPickerOpen = true;
    showTabs(w, []);
    return;
  }
  w.splitPickerOpen = false;
  const tabIds = w.splitPickerTabIds;
  w.splitPickerTabIds = [];
  showTabs(w, tabIds.map((id) => w.tabs.find((tab) => tab.id === id)).filter(Boolean));
  focusActiveTab(w);
}

// ---------- tabs ----------
function createTab(w, url, activateNow = true, userAgent, isPrivate = w.isPrivate) {
  const id = nextTabId++;
  const ses = isPrivate && !w.isPrivate ? session.fromPartition(`private-tab-${id}`) : w.ses;
  if (ses !== w.ses) configureSession(ses);
  const tab = {
    id, view: null, title: 'New Tab', url: '', favicon: '', loading: false,
    groupId: null, isPinned: false, lastActivatedAt: Date.now(), hibernated: false, userAgent,
    isPrivate: !!isPrivate, ses, mediaInfo: null, mediaVisualizerEnabled: false,
  };
  w.tabs.push(tab);
  attachTabView(w, tab);

  if (activateNow) activate(w, tab.id);
  else push(w);
  loadTabURL(tab, normalizeInput(url));
  saveSessionRecovery();
  return tab;
}

function attachTabView(w, tab) {
  tab.view = new WebContentsView({
    webPreferences: {
      session: tab.ses,
      preload: path.join(__dirname, 'login-preload.js'),
      contextIsolation: true,
      sandbox: true,
      javascript: settings.javascriptEnabled,
      spellcheck: true,
      backgroundThrottling: true,
    },
  });
  const wc = tab.view.webContents;
  if (tab.ses === session.defaultSession) chromeExtensions?.addTab(wc, w.win);
  if (tab.userAgent) wc.setUserAgent(tab.userAgent);
  wc.on('before-input-event', (event, input) => handleFullscreenInput(w, event, input));
  wc.on('found-in-page', (_event, result) => {
    if (result.requestId !== tab.findRequestId || activeTab(w) !== tab || w.win.isDestroyed()) return;
    w.win.webContents.send('find-result', {
      query: tab.findQuery,
      activeMatchOrdinal: result.activeMatchOrdinal,
      matches: result.matches,
    });
  });

  // User-initiated new windows open as tabs; unsolicited windows are popups.
  wc.setWindowOpenHandler(({ url: target }) => {
    if (/^https?:/i.test(target)) {
      const blockingEnabled = settings.adBlockEnabled
        && (tab.isPrivate || !extensionWebRequestCompatibilityModeAtLaunch);
      let blockedHost = false;
      try { blockedHost = hostListed(new URL(target).hostname); } catch (_) { /* invalid target */ }
      const origin = normalizePermissionOrigin(tab.url);
      const siteAllowsAds = !!origin && settings.sitePermissions[origin]?.adBlock === 'allow';
      const popupRule = origin ? settings.sitePermissions[origin]?.popups : undefined;
      const popupsAllowed = popupRule === 'allow'
        || (popupRule !== 'block' && settings.popupsEnabled === true);
      const lastClick = trustedClickTargets.get(wc);
      const blocked = shouldBlockPopup({
        enabled: blockingEnabled,
        hostBlocked: blockedHost,
        hasMatchingLinkClick: isMatchingLinkClick(target, lastClick),
        siteAllowsAds,
        popupsAllowed,
      });
      if (blocked) {
        recordBlockedRequest(tab.ses, {
          url: target,
          referrer: tab.url,
          resourceType: 'popup',
        });
        push(w);
      } else {
        createTab(w, target, true, tab.userAgent, tab.isPrivate);
      }
    }
    return { action: 'deny' };
  });
  wc.on('page-title-updated', (_e, title) => {
    tab.title = title;
    const bookmark = bookmarks.find((item) => item.url === tab.url);
    if (bookmark) { bookmark.title = title; saveBookmarks(); }
    saveSessionRecovery();
    push(w);
  });
  wc.on('page-favicon-updated', (_e, icons) => { tab.favicon = icons[0] || ''; push(w); });
  wc.on('did-start-loading', () => {
    tab.loading = true;
    tab.mediaInfo = null;
    tab.mediaVisualizerEnabled = false;
    push(w);
  });
  wc.on('did-finish-load', () => {
    if (!wc.isDestroyed()) wc.send('page-media:monitor', settings.musicPopupEnabled);
  });
  wc.on('did-stop-loading', () => {
    tab.loading = false;
    if (!w.isPrivate && !tab.isPrivate && /^https?:/i.test(tab.url)) recordHistory(tab.url, tab.title);
    push(w);
  });
  wc.on('focus', () => {
    if (w.splitTabIds.includes(tab.id) && w.activeId !== tab.id) {
      w.activeId = tab.id;
      tab.lastActivatedAt = Date.now();
      push(w);
    }
  });
  const startPagePath = path.join(__dirname, 'ui', 'start.html');
  const onNavigate = (_e, newUrl) => {
    let isStartPage = false;
    let isLoadFailedPage = false;
    try {
      const navigatedPath = fileURLToPath(newUrl);
      isStartPage = navigatedPath === startPagePath;
      isLoadFailedPage = navigatedPath === LOAD_FAILED_PAGE;
    } catch (_) { /* external URL */ }
    tab.isStartPage = isStartPage;
    if (isLoadFailedPage) {
      tab.url = tab.failedURL || HOME_PAGE;
    } else {
      tab.failedURL = null;
      tab.url = tab.isStartPage ? HOME_PAGE : newUrl;
    }
    saveSessionRecovery();
    push(w);
  };
  wc.on('did-navigate', onNavigate);
  wc.on('did-navigate-in-page', onNavigate);
  wc.on('did-fail-load', (_event, errorCode, _errorDescription, failedURL, isMainFrame) => {
    if (!isMainFrame || errorCode === -3 || errorCode === -20 || !/^https?:\/\//i.test(failedURL)) return;
    tab.failedURL = failedURL;
    const query = {
      url: failedURL,
      game: fs.existsSync(OFFLINE_GAME_PATH) ? pathToFileURL(OFFLINE_GAME_PATH).href : '',
      theme: settings.theme,
    };
    wc.loadFile(LOAD_FAILED_PAGE, { query }).catch((err) => {
      console.warn('Could not show the page load failure screen:', err && err.message);
    });
  });
  wc.on('context-menu', (event, params) => showPageContextMenu(w, tab, event, params));
}

function untrackExtensionTab(webContents) {
  if (!chromeExtensions || webContents.session !== session.defaultSession) return;
  appInitiatedExtensionTabRemovals.add(webContents);
  chromeExtensions.removeTab(webContents);
}

function reloadTabWithSettings(w, tab) {
  const index = w.tabs.indexOf(tab);
  if (index < 0 || tab.hibernated) return;
  const displayedTabIds = w.displayedTabIds.slice();
  const oldView = tab.view;
  const replacement = { ...tab, view: null, loading: false };
  showTabs(w, []);
  if (tab.ses === session.defaultSession) untrackExtensionTab(oldView.webContents);
  safe(() => oldView.webContents.close());
  w.tabs[index] = replacement;
  attachTabView(w, replacement);
  showTabs(w, displayedTabIds.map((id) => w.tabs.find((item) => item.id === id)).filter(Boolean));
  loadTabURL(replacement, normalizeInput(tab.url || HOME_PAGE));
  push(w);
}

function activate(w, id) {
  if (w.splitPickerOpen) setSplitPickerOpen(w, false);
  const tab = w.tabs.find((t) => t.id === id);
  if (!tab) return;
  const previousTab = activeTab(w);
  if (previousTab && previousTab !== tab && previousTab.mediaVisualizerEnabled) {
    previousTab.mediaVisualizerEnabled = false;
    previousTab.view?.webContents.send('page-media:visualizer', false);
  }
  if (tab.ses === session.defaultSession && tab.view) chromeExtensions?.selectTab(tab.view.webContents);
  if (w.splitTabIds.includes(id)) {
    w.activeId = id;
    tab.lastActivatedAt = Date.now();
    saveSessionRecovery();
    push(w);
    if (w.findBarVisible && w.findQuery) searchInPage(w, w.findQuery);
    tab.view.webContents.focus();
    return;
  }

  if (w.activeId === id && w.displayedTabIds.length === 1 && w.displayedTabIds[0] === id) {
    push(w);
    return;
  }

  w.splitTabIds = [];
  w.activeId = id;
  tab.lastActivatedAt = Date.now();
  showTabs(w, [tab]);
  saveSessionRecovery();
  push(w);
  if (w.findBarVisible && w.findQuery) searchInPage(w, w.findQuery);
  tab.view.webContents.focus();
}

function startSplit(w, ids) {
  if (w.splitPickerOpen) setSplitPickerOpen(w, false);
  if (!Array.isArray(ids)) return;
  const selectedIds = [...new Set(ids.map(Number))]
    .filter((id) => w.tabs.some((tab) => tab.id === id));
  if (selectedIds.length < 2) return;

  w.splitTabIds = selectedIds;
  if (!selectedIds.includes(w.activeId)) w.activeId = selectedIds[0];
  for (const id of selectedIds) {
    const tab = w.tabs.find((item) => item.id === id);
    if (tab) tab.lastActivatedAt = Date.now();
  }
  showTabs(w, selectedIds.map((id) => w.tabs.find((tab) => tab.id === id)).filter(Boolean));
  focusActiveTab(w);
  push(w);
}

function exitSplit(w) {
  if (w.splitPickerOpen) setSplitPickerOpen(w, false);
  if (w.splitTabIds.length < 2) return;
  w.splitTabIds = [];
  showTabs(w, [activeTab(w)]);
  push(w);
}

function removeFromSplit(w, tabId) {
  if (!w.splitTabIds.includes(tabId)) return;
  const remaining = w.splitTabIds.filter((id) => id !== tabId);
  if (remaining.length < 2) {
    if (remaining.length) w.activeId = remaining[0];
    exitSplit(w);
    return;
  }
  w.splitTabIds = remaining;
  if (!remaining.includes(w.activeId)) w.activeId = remaining[0];
  showTabs(w, remaining.map((id) => w.tabs.find((tab) => tab.id === id)).filter(Boolean));
  focusActiveTab(w);
  push(w);
}

function hibernateTab(w, tab) {
  if (!tab || w.displayedTabIds.includes(tab.id) || !tab.view || tab.view.webContents.isCurrentlyAudible()) return false;
  const view = tab.view;
  tab.view = null;
  tab.hibernated = true;
  if (tab.ses === session.defaultSession) untrackExtensionTab(view.webContents);
  safe(() => view.webContents.close());
  push(w);
  return true;
}

function recommendedPerformance() {
  const memoryGB = os.totalmem() / (1024 ** 3);
  const cpuCores = os.cpus().length;
  if (memoryGB < 8 || cpuCores < 4) {
    return { memoryBudgetGB: 2, backgroundPolicy: 'conserve', backgroundSuspendMinutes: 5, memoryGB: Math.round(memoryGB * 10) / 10, cpuCores };
  }
  if (memoryGB < 16 || cpuCores < 8) {
    return { memoryBudgetGB: 4, backgroundPolicy: 'balanced', backgroundSuspendMinutes: 10, memoryGB: Math.round(memoryGB * 10) / 10, cpuCores };
  }
  return { memoryBudgetGB: 8, backgroundPolicy: 'balanced', backgroundSuspendMinutes: 20, memoryGB: Math.round(memoryGB * 10) / 10, cpuCores };
}

function performanceSnapshot() {
  const metrics = app.getAppMetrics();
  const workingSetBytes = metrics.reduce((total, metric) => total + (metric.memory.workingSetSize || 0), 0);
  const cpuPercent = metrics.reduce((total, metric) => total + (metric.cpu.percentCPUUsage || 0), 0);
  return {
    memoryMB: Math.round(workingSetBytes / (1024 ** 2)),
    cpuPercent: Math.round(cpuPercent * 10) / 10,
    ...recommendedPerformance(),
  };
}

function backgroundDownloadActive(tab) {
  if (!tab || !tab.view) return false;
  const webContentsId = tab.view.webContents.id;
  return [...downloads.values()].some((download) => download.webContentsId === webContentsId
    && ['Downloading', 'Choose save location', 'Scanning'].includes(download.status));
}

function enforcePerformanceSettings() {
  const metrics = performanceSnapshot();
  const budgetGB = settings.memoryBudgetGB === 'auto'
    ? recommendedPerformance().memoryBudgetGB
    : Number(settings.memoryBudgetGB);
  const overBudget = metrics.memoryMB > budgetGB * 1024;
  const idleLimit = settings.backgroundPolicy === 'conserve'
    ? settings.backgroundSuspendMinutes * 60 * 1000
    : 0;
  const now = Date.now();
  const candidates = [...windows].flatMap((w) => w.tabs
    .filter((tab) => !w.displayedTabIds.includes(tab.id) && tab.view && !backgroundDownloadActive(tab)
      && (overBudget || (idleLimit > 0 && now - tab.lastActivatedAt >= idleLimit)))
    .map((tab) => ({ w, tab })));
  candidates.sort((a, b) => a.tab.lastActivatedAt - b.tab.lastActivatedAt);
  if (candidates.length) hibernateTab(candidates[0].w, candidates[0].tab);
}

function closeTab(w, id) {
  if (w.splitPickerOpen) setSplitPickerOpen(w, false);
  const index = w.tabs.findIndex((t) => t.id === id);
  if (index === -1) return;
  const tab = w.tabs[index];
  const wasActive = w.activeId === id;
  const wasSplit = w.splitTabIds.includes(id);

  if (wasSplit) {
    const remainingIds = w.splitTabIds.filter((tabId) => tabId !== id);
    if (remainingIds.length >= 2) {
      w.splitTabIds = remainingIds;
      if (wasActive) w.activeId = remainingIds[0];
      showTabs(w, remainingIds.map((tabId) => w.tabs.find((item) => item.id === tabId)).filter(Boolean));
      if (wasActive) focusActiveTab(w);
    } else {
      w.splitTabIds = [];
      showTabs(w, []);
    }
  } else if (wasActive) {
    showTabs(w, []);
  }
  w.tabs.splice(index, 1);
  saveSessionRecovery();
  if (tab.ses === session.defaultSession && tab.view) untrackExtensionTab(tab.view.webContents);
  safe(() => tab.view && tab.view.webContents.close());
  clearPrivateTabData(tab, w);
  regroup(w);

  if (wasSplit && w.splitTabIds.length >= 2) {
    push(w);
  } else if (wasActive || wasSplit) {
    const next = wasActive
      ? w.tabs[Math.min(index, w.tabs.length - 1)]
      : activeTab(w);
    if (next) activate(w, next.id);
    else createTab(w, HOME_PAGE);
  } else {
    push(w);
  }
}

function cycleTab(w, step) {
  if (!w.tabs.length) return;
  const i = w.tabs.findIndex((t) => t.id === w.activeId);
  const next = w.tabs[(i + step + w.tabs.length) % w.tabs.length];
  activate(w, next.id);
}

function navigate(w, action, value) {
  const tab = activeTab(w);
  if (!tab) return;
  const wc = tab.view.webContents;
  switch (action) {
    case 'go': loadTabURL(tab, normalizeInput(value)); break;
    case 'back': if (navOf(wc).canGoBack()) navOf(wc).goBack(); break;
    case 'forward': if (navOf(wc).canGoForward()) navOf(wc).goForward(); break;
    case 'reload': if (tab.failedURL) loadTabURL(tab, tab.failedURL); else wc.reload(); break;
    case 'stop': wc.stop(); break;
  }
}

function openPageSource(w) {
  const tab = activeTab(w);
  if (!tab || !tab.view || !/^https?:\/\//i.test(tab.url)) return;
  let sourceURL;
  try {
    const url = new URL(tab.url);
    if (url.username || url.password) return;
    sourceURL = url.href;
  } catch (_) {
    return;
  }
  const sourceTab = createTab(w, HOME_PAGE, true, tab.userAgent, tab.isPrivate);
  loadTabURL(sourceTab, `view-source:${sourceURL}`);
}

function openFindBar(w) {
  if (w.fullscreen) toggleFullscreen(w);
  if (!w.findBarVisible) {
    w.findBarVisible = true;
    layout(w);
    push(w);
  }
  if (!w.win.isDestroyed()) w.win.webContents.send('find:open');
}

function closeFindBar(w) {
  const tab = activeTab(w);
  if (tab && tab.view && !tab.view.webContents.isDestroyed()) {
    tab.findRequestId = null;
    tab.findQuery = '';
    tab.view.webContents.stopFindInPage('clearSelection');
  }
  w.findQuery = '';
  w.findBarVisible = false;
  layout(w);
  push(w);
  if (!w.win.isDestroyed()) w.win.webContents.send('find:close');
  focusActiveTab(w);
}

function searchInPage(w, query, forward = true, findNext = false) {
  const tab = activeTab(w);
  if (!tab || !tab.view || tab.view.webContents.isDestroyed()) return;
  const text = typeof query === 'string' ? query.slice(0, 500) : '';
  w.findQuery = text;
  tab.findQuery = text;
  if (!text) {
    tab.findRequestId = null;
    tab.view.webContents.stopFindInPage('clearSelection');
    w.win.webContents.send('find-result', { query: text, activeMatchOrdinal: 0, matches: 0 });
    return;
  }
  tab.findRequestId = tab.view.webContents.findInPage(text, {
    forward: forward === true,
    findNext: findNext === true,
    matchCase: false,
  });
}

function pageFilename(tab) {
  const rawTitle = tab.title || new URL(tab.url).hostname;
  const name = rawTitle
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .replace(/\.(html?|mhtml)$/i, '')
    .trim()
    .replace(/[. ]+$/g, '')
    .slice(0, 100) || 'webpage';
  return /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(name) ? `webpage-${name}.html` : `${name}.html`;
}

async function saveWebPage(w, tabId) {
  const tab = (tabId && w.tabs.find((item) => item.id === tabId)) || activeTab(w);
  if (!tab || !tab.view || !/^https?:\/\//i.test(tab.url)) return;
  let selection;
  try {
    selection = await dialog.showSaveDialog(w.win, {
      title: 'Save Webpage',
      defaultPath: path.join(app.getPath('downloads'), pageFilename(tab)),
      filters: [
        { name: 'Webpage, Complete', extensions: ['html'] },
        { name: 'Webpage, Single File', extensions: ['mhtml'] },
      ],
    });
  } catch (err) {
    console.warn('Could not open the webpage save dialog:', err && err.message);
    if (!w.win.isDestroyed()) {
      await dialog.showMessageBox(w.win, { type: 'error', title: 'Save Webpage', message: 'Wumbu could not open the save dialog.' });
    }
    return;
  }
  if (selection.canceled || !selection.filePath) return;

  const saveType = selection.filterIndex === 1 ? 'MHTML' : 'HTMLComplete';
  const extension = saveType === 'MHTML' ? '.mhtml' : '.html';
  const currentExtension = path.extname(selection.filePath);
  const filePath = currentExtension.toLowerCase() === extension
    ? selection.filePath
    : `${currentExtension ? selection.filePath.slice(0, -currentExtension.length) : selection.filePath}${extension}`;
  try {
    await tab.view.webContents.savePage(filePath, saveType);
  } catch (err) {
    console.warn('Could not save webpage:', err && err.message);
    if (!w.win.isDestroyed()) {
      await dialog.showMessageBox(w.win, {
        type: 'error',
        title: 'Save Webpage',
        message: 'Wumbu could not save this webpage.',
        detail: err && err.message,
      });
    }
    return;
  }
  if (!w.win.isDestroyed()) {
    await dialog.showMessageBox(w.win, {
      type: 'info',
      title: 'Webpage Saved',
      message: 'The webpage was saved successfully.',
      detail: filePath,
    });
  }
}

// ---------- tab groups ----------
// Keeps tabs of the same group next to each other, in first-seen order.
function regroup(w) {
  const order = [];
  const buckets = new Map();
  const pinned = w.tabs.filter((tab) => tab.isPinned);
  for (const tab of w.tabs.filter((item) => !item.isPinned)) {
    const key = tab.groupId || 0;
    if (!buckets.has(key)) { buckets.set(key, []); order.push(key); }
    buckets.get(key).push(tab);
  }
  w.tabs = [...pinned, ...order.flatMap((key) => buckets.get(key))];
  w.groups = w.groups.filter((g) => buckets.has(g.id)); // drop empty groups
}

function moveTab(w, tabId, groupId) {
  const tab = w.tabs.find((t) => t.id === tabId);
  if (!tab || tab.isPinned) return;
  tab.groupId = groupId || null;
  regroup(w);
  push(w);
}

function dropTab(w, sourceId, targetId, groupId) {
  const source = w.tabs.find((tab) => tab.id === sourceId);
  const target = w.tabs.find((tab) => tab.id === targetId);
  if (!source || source.isPinned || (target && target.isPinned) || target === source) return;

  if (target && target !== source) {
    let destinationGroupId = target.groupId || source.groupId;
    if (!destinationGroupId) {
      const group = {
        id: nextGroupId++,
        name: `Group ${w.groups.length + 1}`,
        color: GROUP_COLORS[(nextGroupId - 2) % GROUP_COLORS.length],
      };
      w.groups.push(group);
      destinationGroupId = group.id;
    }
    if (source.groupId && target.groupId && source.groupId !== target.groupId) {
      w.tabs.forEach((tab) => { if (tab.groupId === source.groupId) tab.groupId = destinationGroupId; });
    }
    source.groupId = destinationGroupId;
    target.groupId = destinationGroupId;
    w.tabs.splice(w.tabs.indexOf(source), 1);
    w.tabs.splice(w.tabs.indexOf(target) + 1, 0, source);
  } else {
    source.groupId = groupId || source.groupId || null;
    w.tabs.splice(w.tabs.indexOf(source), 1);
    if (source.groupId) {
      const lastGroupTab = w.tabs.reduce((last, tab, index) => tab.groupId === source.groupId ? index : last, -1);
      w.tabs.splice(lastGroupTab + 1, 0, source);
    } else {
      w.tabs.push(source);
    }
  }
  regroup(w);
  push(w);
}

function newGroup(w, tabId) {
  if (tabId && w.tabs.find((tab) => tab.id === tabId)?.isPinned) return;
  const group = {
    id: nextGroupId,
    name: `Group ${w.groups.length + 1}`,
    color: GROUP_COLORS[(nextGroupId - 1) % GROUP_COLORS.length],
  };
  nextGroupId += 1;
  w.groups.push(group);
  if (tabId) moveTab(w, tabId, group.id);
  else push(w);
}

function duplicateTab(w, tabId) {
  const tab = w.tabs.find((item) => item.id === tabId);
  if (!tab) return;
  const duplicate = createTab(w, tab.url || HOME_PAGE, false, tab.userAgent, tab.isPrivate);
  duplicate.isPinned = !!tab.isPinned;
  duplicate.groupId = duplicate.isPinned ? null : tab.groupId;
  regroup(w);
  activate(w, duplicate.id);
}

function toggleTabPinned(w, tabId) {
  const tab = w.tabs.find((item) => item.id === tabId);
  if (!tab) return;
  tab.isPinned = !tab.isPinned;
  if (tab.isPinned) tab.groupId = null;
  regroup(w);
  push(w);
}

function renameGroup(w, id, name) {
  const group = w.groups.find((g) => g.id === id);
  const clean = (name || '').trim().slice(0, 40);
  if (group && clean) group.name = clean;
  push(w);
}

let settingsWindow = null;
let settingsWindowOwner = null;
let extensionWindow = null;
let extensionWindowOwner = null;

nativeTheme.on('updated', () => {
  if (settings.theme !== 'system') return;
  for (const browserWindow of windows) {
    if (!browserWindow.win.isDestroyed()) {
      browserWindow.win.setBackgroundColor(browserWindowBackgroundColor(browserWindow.isPrivate));
    }
  }
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.setBackgroundColor(popupBackgroundColor());
  }
  for (const assistant of aiAssistantWindows.values()) {
    if (!assistant.isDestroyed()) assistant.setBackgroundColor(popupBackgroundColor());
  }
  for (const reader of readerWindows.values()) {
    if (!reader.isDestroyed()) reader.setBackgroundColor(popupBackgroundColor());
  }
});

function openAiAssistant(w) {
  if (!w || w.win.isDestroyed()) return;
  const existing = aiAssistantWindows.get(w);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    return;
  }
  const bounds = w.win.getBounds();
  const assistant = new BrowserWindow({
    width: 420,
    height: 620,
    minWidth: 360,
    minHeight: 480,
    x: Math.max(bounds.x, bounds.x + bounds.width - 420),
    y: bounds.y + CHROME_HEIGHT,
    title: 'Wumbu AI Assistant',
    parent: w.win,
    frame: false,
    show: false,
    backgroundColor: popupBackgroundColor(),
    ...(supportsAcrylicMaterial ? {
      transparent: true,
      backgroundMaterial: settings.liquidGlass ? 'acrylic' : 'none',
    } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'ai-preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  aiAssistantWindows.set(w, assistant);
  const assistantWebContentsId = assistant.webContents.id;
  assistant.setMenuBarVisibility(false);
  assistant.once('ready-to-show', () => {
    if (!assistant.isDestroyed()) assistant.show();
  });
  assistant.on('closed', () => {
    if (aiAssistantWindows.get(w) === assistant) aiAssistantWindows.delete(w);
    aiAssistantShareContexts.delete(assistantWebContentsId);
  });
  assistant.loadFile(path.join(__dirname, 'ui', 'ai-assistant.html'), {
    query: {
      theme: settings.theme,
      liquidGlass: settings.liquidGlass,
      glassTransparency: settings.glassTransparency,
      glassDistortion: settings.glassDistortion,
    },
  });
}

async function openReaderMode(w) {
  const tab = activeTab(w);
  if (!tab || !tab.view || !/^https?:\/\//i.test(tab.url)) {
    dialog.showMessageBox(w.win, {
      type: 'info',
      message: 'Reader Mode needs an open webpage.',
      detail: 'Open an article in a tab, then choose Reader Mode from the View menu.',
    });
    return;
  }
  const articleData = await tab.view.webContents.executeJavaScript(`(() => {
    const root = document.querySelector('article') || document.querySelector('main')
      || document.querySelector('[role="main"]') || document.body;
    const elements = [...root.querySelectorAll('h1,h2,h3,h4,p,blockquote,li,pre')];
    return {
      title: (document.querySelector('h1')?.innerText || document.title || location.hostname).slice(0, 200),
      url: location.href,
      blocks: elements
        .filter((element) => element.getClientRects().length > 0)
        .map((element) => ({ tag: element.tagName.toLowerCase(), text: (element.innerText || '').slice(0, 4000) }))
        .filter((block) => block.text.trim())
        .slice(0, 400),
    };
  })()`);
  if (w.win.isDestroyed()) return;
  const article = normalizeReaderArticle(articleData);
  if (!article) {
    dialog.showMessageBox(w.win, {
      type: 'info',
      message: 'No readable article text was found.',
      detail: 'Try a page with a visible article or main content section.',
    });
    return;
  }

  let reader = readerWindows.get(w);
  if (!reader || reader.isDestroyed()) {
    const bounds = w.win.getBounds();
    reader = new BrowserWindow({
      width: 760,
      height: 820,
      minWidth: 420,
      minHeight: 500,
      x: bounds.x + Math.max(0, Math.round((bounds.width - 760) / 2)),
      y: bounds.y + CHROME_HEIGHT,
      title: 'Reader Mode',
      parent: w.win,
      show: false,
      backgroundColor: popupBackgroundColor(),
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
      },
    });
    readerWindows.set(w, reader);
    reader.on('closed', () => {
      if (readerWindows.get(w) === reader) readerWindows.delete(w);
    });
    await reader.loadFile(path.join(__dirname, 'ui', 'reader.html'), {
      query: { theme: settings.theme },
    });
  } else {
    reader.focus();
  }
  await reader.webContents.executeJavaScript(`window.renderReaderArticle(${JSON.stringify(article)})`);
  if (!reader.isVisible()) reader.show();
}

function openReaderModeSafely(w) {
  openReaderMode(w).catch((error) => {
    console.error('Could not open Reader Mode:', error.message);
    if (!w.win.isDestroyed()) {
      dialog.showMessageBox(w.win, {
        type: 'error',
        message: 'Could not open Reader Mode.',
        detail: 'Reload the page and try again.',
      });
    }
  });
}

function isAiAssistantSender(sender) {
  return [...aiAssistantWindows.values()].some((win) => !win.isDestroyed() && win.webContents === sender);
}

function ownerForAiAssistant(sender) {
  for (const [owner, win] of aiAssistantWindows) {
    if (!win.isDestroyed() && win.webContents === sender) return owner;
  }
  return null;
}

function openSettings(w) {
  settingsWindowOwner = w;
  if (settingsWindow && !settingsWindow.isDestroyed()) {
    settingsWindow.focus();
    return;
  }
  settingsWindow = new BrowserWindow({
    width: 820,
    height: 760,
    minWidth: 620,
    minHeight: 560,
    title: 'Wumbu Settings',
    backgroundColor: popupBackgroundColor(),
    parent: w && !w.win.isDestroyed() ? w.win : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  settingsWindows.add(settingsWindow);
  settingsWindow.setMenuBarVisibility(false);
  settingsWindow.on('closed', () => {
    settingsWindows.delete(settingsWindow);
    settingsWindow = null;
    settingsWindowOwner = null;
  });
  settingsWindow.loadFile(path.join(__dirname, 'ui', 'settings.html'));
}

function isSettingsSender(sender) {
  return [...settingsWindows].some((win) => !win.isDestroyed() && win.webContents === sender);
}

function isStartPageSender(sender) {
  try {
    const url = new URL(sender.getURL());
    return url.protocol === 'file:'
      && fileURLToPath(url) === path.join(__dirname, 'ui', 'start.html');
  } catch (_) {
    return false;
  }
}

function isExtensionManagerSender(sender) {
  return [...extensionWindows].some((win) => !win.isDestroyed() && win.webContents === sender);
}

function openExtensionManager(w) {
  extensionWindowOwner = w;
  if (extensionWindow && !extensionWindow.isDestroyed()) {
    extensionWindow.focus();
    return;
  }
  const managerWindow = new BrowserWindow({
    width: 720,
    height: 620,
    minWidth: 520,
    minHeight: 420,
    title: 'Wumbu Extensions',
    parent: w && !w.win.isDestroyed() ? w.win : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  extensionWindow = managerWindow;
  extensionWindows.add(managerWindow);
  managerWindow.setMenuBarVisibility(false);
  managerWindow.on('closed', () => {
    extensionWindows.delete(managerWindow);
    if (extensionWindow === managerWindow) {
      extensionWindow = null;
      extensionWindowOwner = null;
    }
  });
  managerWindow.loadFile(path.join(__dirname, 'ui', 'extensions.html'));
}

function openExtensionStore(w) {
  if (!w || w.win.isDestroyed()) return false;
  createTab(w, CHROME_STORE_URL, true, CHROME_STORE_USER_AGENT);
  w.win.focus();
  return true;
}

function openDownloads(w) {
  const isPrivate = privateContext(w);
  const existing = [...downloadWindows.values()].find((entry) => entry.isPrivate === isPrivate);
  if (existing && !existing.win.isDestroyed()) {
    existing.win.focus();
    return;
  }
  const win = new BrowserWindow({
    width: 720,
    height: 640,
    minWidth: 480,
    minHeight: 420,
    title: 'Downloads - Wumbu',
    parent: w && !w.win.isDestroyed() ? w.win : undefined,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  const entry = { win, isPrivate, owner: w };
  const downloadWindowId = win.webContents.id;
  downloadWindows.set(downloadWindowId, entry);
  win.setBackgroundColor(popupBackgroundColor());
  win.setMenuBarVisibility(false);
  win.on('closed', () => downloadWindows.delete(downloadWindowId));
  win.webContents.on('did-finish-load', () => {
    win.webContents.send('downloads-state', [...downloads.values()]
      .filter((download) => download.isPrivate === entry.isPrivate)
      .map((download) => downloadSnapshot(download, entry.isPrivate)));
  });
  win.loadFile(path.join(__dirname, 'ui', 'downloads.html'), { query: { theme: settings.theme } });
}

function openMediaPopup(w) {
  if (!settings.musicPopupEnabled || !w || w.win.isDestroyed()) return false;
  const existing = mediaWindows.get(w);
  if (existing && !existing.isDestroyed()) {
    existing.focus();
    return true;
  }
  const width = 400;
  const height = 260;
  const ownerBounds = w.win.getBounds();
  const workArea = screen.getDisplayMatching(ownerBounds).workArea;
  const x = Math.max(workArea.x, Math.min(ownerBounds.x + ownerBounds.width - width - 12, workArea.x + workArea.width - width));
  const y = Math.max(workArea.y, Math.min(ownerBounds.y + CHROME_HEIGHT, workArea.y + workArea.height - height));
  const win = new BrowserWindow({
    x,
    y,
    width,
    height,
    minWidth: 360,
    minHeight: 240,
    maxWidth: 520,
    maxHeight: 340,
    title: 'Music Player - Wumbu',
    parent: w.win,
    resizable: true,
    webPreferences: {
      preload: path.join(__dirname, 'ui', 'media-preload.js'),
      contextIsolation: true,
      sandbox: true,
    },
  });
  mediaWindows.set(w, win);
  win.setBackgroundColor(popupBackgroundColor());
  win.setMenuBarVisibility(false);
  win.on('closed', () => {
    const active = activeTab(w);
    if (active?.view && !active.view.webContents.isDestroyed()) {
      active.mediaVisualizerEnabled = false;
      active.view.webContents.send('page-media:visualizer', false);
    }
    if (mediaWindows.get(w) === win) mediaWindows.delete(w);
  });
  win.webContents.on('did-finish-load', () => {
    const tab = activeTab(w);
    win.webContents.send('media-popup:state', {
      media: settings.musicPopupEnabled && tab?.mediaInfo?.hasMedia ? tab.mediaInfo : null,
      musicPopupEnabled: settings.musicPopupEnabled,
      language: settings.language,
    });
  });
  win.loadFile(path.join(__dirname, 'ui', 'media.html'), { query: { theme: settings.theme, language: settings.language } });
  return true;
}

function mediaOwnerForSender(sender) {
  for (const [owner, win] of mediaWindows) {
    if (!win.isDestroyed() && win.webContents === sender) return owner;
  }
  return null;
}

function mediaTabForSender(sender) {
  for (const owner of windows) {
    const tab = owner.tabs.find((item) => item.view?.webContents === sender);
    if (tab) return { owner, tab };
  }
  return null;
}

function setDefaultWebProtocols() {
  if (app.isPackaged) {
    app.setAsDefaultProtocolClient('http', process.execPath, [`--safari-profile=${activeProfile.id}`]);
    app.setAsDefaultProtocolClient('https', process.execPath, [`--safari-profile=${activeProfile.id}`]);
    return;
  }
  const projectPath = path.resolve(process.argv[1] || '.');
  const args = [projectPath, `--safari-profile=${activeProfile.id}`];
  app.setAsDefaultProtocolClient('http', process.execPath, args);
  app.setAsDefaultProtocolClient('https', process.execPath, args);
}

function isDefaultWebProtocol(protocol) {
  if (app.isPackaged) {
    return app.isDefaultProtocolClient(protocol, process.execPath, [`--safari-profile=${activeProfile.id}`]);
  }
  return app.isDefaultProtocolClient(protocol, process.execPath, [
    path.resolve(process.argv[1] || '.'),
    `--safari-profile=${activeProfile.id}`,
  ]);
}

function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (quoted) {
      if (char === '"' && text[index + 1] === '"') { field += '"'; index++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"') {
      quoted = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field.replace(/\r$/, ''));
      if (row.some((cell) => cell)) rows.push(row);
      row = [];
      field = '';
    } else {
      field += char;
    }
  }
  row.push(field.replace(/\r$/, ''));
  if (row.some((cell) => cell)) rows.push(row);
  if (!rows.length) return [];

  const headers = rows.shift().map((header) => header.replace(/^\uFEFF/, '').trim().toLowerCase());
  const column = (...names) => headers.findIndex((header) => names.includes(header));
  const urlColumn = column('url', 'website');
  const usernameColumn = column('username', 'user name');
  const passwordColumn = column('password');
  const nameColumn = column('name', 'title');
  if (urlColumn < 0 || usernameColumn < 0 || passwordColumn < 0) return [];

  return rows.map((cells) => ({
    id: crypto.randomUUID(),
    name: (cells[nameColumn] || '').trim(),
    url: (cells[urlColumn] || '').trim(),
    username: (cells[usernameColumn] || '').trim(),
    password: cells[passwordColumn] || '',
  })).filter((entry) => loginOrigin(entry.url) && entry.username && entry.password);
}

async function readPasswordVault() {
  if (!await isVaultEncryptionAvailable()) throw new Error('OS-backed encryption is unavailable. Set up a system keychain/keyring to use the password vault.');
  if (!fs.existsSync(vaultFile)) return [];
  return JSON.parse(await secureStorage.decrypt(fs.readFileSync(vaultFile)));
}

async function writePasswordVault(entries) {
  if (!await isVaultEncryptionAvailable()) throw new Error('OS-backed encryption is unavailable. Set up a system keychain/keyring to use the password vault.');
  fs.mkdirSync(path.dirname(vaultFile), { recursive: true });
  fs.writeFileSync(vaultFile, await secureStorage.encrypt(JSON.stringify(entries)), { mode: 0o600 });
}

function isVaultEncryptionAvailable() {
  return secureStorage.isAvailable();
}

async function readAiAssistantConfig() {
  let config;
  if (fs.existsSync(aiAssistantLocalConfigFile)) {
    config = JSON.parse(fs.readFileSync(aiAssistantLocalConfigFile, 'utf8'));
    if (!config || config.provider !== 'ollama') {
      throw new Error('The saved local AI configuration is invalid.');
    }
  } else {
    if (!fs.existsSync(aiAssistantConfigFile)) return null;
    if (!await isVaultEncryptionAvailable()) {
      throw new Error('OS-backed encryption is unavailable. Set up a system keychain or keyring before using this AI provider.');
    }
    config = JSON.parse(await secureStorage.decrypt(fs.readFileSync(aiAssistantConfigFile)));
  }
  const agentName = config && config.agentName === undefined
    ? 'Wumbu Assistant'
    : normalizeAgentName(config && config.agentName);
  const apiKey = config && config.provider === 'ollama' && config.apiKey === undefined
    ? ''
    : config && config.apiKey;
  if (!config || !isSupportedAiProvider(config.provider)
      || !isValidAiModel(config.provider, config.model)
      || !hasValidProviderCredentials(config.provider, apiKey)) {
    throw new Error('The saved AI Assistant configuration is invalid.');
  }
  if (!agentName) throw new Error('The saved AI assistant name is invalid.');
  return { ...config, apiKey, agentName };
}

async function saveAiAssistantConfig(config) {
  fs.mkdirSync(path.dirname(aiAssistantConfigFile), { recursive: true });
  if (config.provider === 'ollama') {
    fs.writeFileSync(aiAssistantLocalConfigFile, JSON.stringify(config), { mode: 0o600 });
    if (process.platform !== 'win32') fs.chmodSync(aiAssistantLocalConfigFile, 0o600);
    fs.rmSync(aiAssistantConfigFile, { force: true });
    return;
  }
  if (!await isVaultEncryptionAvailable()) {
    throw new Error('OS-backed encryption is unavailable. Set up a system keychain or keyring before saving an AI API key.');
  }
  fs.writeFileSync(
    aiAssistantConfigFile,
    await secureStorage.encrypt(JSON.stringify(config)),
    { mode: 0o600 },
  );
  if (process.platform !== 'win32') fs.chmodSync(aiAssistantConfigFile, 0o600);
  fs.rmSync(aiAssistantLocalConfigFile, { force: true });
}

function profileSettingsForBackup() {
  const portableSettings = { ...settings, startPageBackgroundImage: '', extraExtensions: [], pinnedExtensions: [] };
  return portableSettings;
}

function validateProfileBackup(data) {
  if (!data || data.version !== 1 || !data.settings || typeof data.settings !== 'object'
      || Array.isArray(data.settings) || !Array.isArray(data.bookmarks)
      || !Array.isArray(data.favorites) || !Array.isArray(data.history)
      || !Array.isArray(data.passwords)) {
    throw new Error('The decrypted file does not contain a valid Wumbu profile backup.');
  }
  if (data.bookmarks.length > 50000 || data.favorites.length > 10000
      || data.history.length > 500 || data.passwords.length > 10000) {
    throw new Error('The profile backup contains too many entries.');
  }

  const backupSettings = {};
  for (const [key, value] of Object.entries(data.settings)) {
    if (!Object.hasOwn(SETTINGS_DEFAULTS, key)
        || ['extraExtensions', 'pinnedExtensions', 'startPageBackgroundImage'].includes(key)) continue;
    if (key === 'memoryBudgetGB' && ['auto', 2, 4, 6, 8].includes(value)) {
      backupSettings[key] = value;
      continue;
    }
    const expected = SETTINGS_DEFAULTS[key];
    if (Array.isArray(expected) && Array.isArray(value)) backupSettings[key] = value;
    else if (!Array.isArray(expected) && typeof value === typeof expected) backupSettings[key] = value;
  }
  backupSettings.startPageBackgroundImage = '';
  backupSettings.extraExtensions = [];
  backupSettings.pinnedExtensions = [];

  const safeURL = (value) => {
    if (typeof value !== 'string' || value.length > 2048) return null;
    try {
      const url = new URL(value);
      return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url.href : null;
    } catch (_) {
      return null;
    }
  };
  const bookmarks = data.bookmarks.map((entry) => ({
    title: typeof entry?.title === 'string' ? entry.title.slice(0, 512) : '',
    url: safeURL(entry?.url),
  })).filter((entry) => entry.url);
  const favorites = data.favorites.map((entry) => ({
    title: typeof entry?.title === 'string' ? entry.title.slice(0, 512) : '',
    url: normalizeFavoriteURL(entry?.url),
  })).filter((entry) => entry.url);
  const importedHistory = data.history.map((entry) => ({
    url: safeURL(entry?.url),
    title: typeof entry?.title === 'string' ? entry.title.slice(0, 512) : '',
    time: entry?.time,
  })).filter((entry) => entry.url && Number.isFinite(entry.time)).slice(-500);
  const passwords = data.passwords.map((entry) => ({
    id: typeof entry?.id === 'string' && entry.id.length <= 128 ? entry.id : crypto.randomUUID(),
    name: typeof entry?.name === 'string' ? entry.name.slice(0, 512) : '',
    url: safeURL(entry?.url),
    username: typeof entry?.username === 'string' ? entry.username.slice(0, 512) : '',
    password: typeof entry?.password === 'string' ? entry.password.slice(0, 4096) : '',
  })).filter((entry) => loginOrigin(entry.url) && entry.username && entry.password);

  return { settings: backupSettings, bookmarks, favorites, history: importedHistory, passwords };
}

async function writeImportedProfile(directory, backup) {
  fs.mkdirSync(directory, { recursive: false, mode: 0o700 });
  fs.writeFileSync(path.join(directory, 'settings.json'), JSON.stringify(backup.settings, null, 2), { mode: 0o600 });
  fs.writeFileSync(path.join(directory, 'bookmarks.json'), JSON.stringify(backup.bookmarks, null, 2), { mode: 0o600 });
  fs.writeFileSync(path.join(directory, 'favorites.json'), JSON.stringify(backup.favorites, null, 2), { mode: 0o600 });
  fs.writeFileSync(path.join(directory, 'history.json'), JSON.stringify(backup.history), { mode: 0o600 });
  fs.writeFileSync(
    path.join(directory, 'passwords.enc'),
    await secureStorage.encrypt(JSON.stringify(backup.passwords)),
    { mode: 0o600 },
  );
}

function loginOrigin(url) {
  try {
    const parsed = new URL(url);
    if (parsed.username || parsed.password) return null;
    if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(parsed.hostname))) return null;
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    return parsed.origin;
  } catch (_) {
    return null;
  }
}

async function passwordsForTab(tab) {
  const origin = loginOrigin(tab && tab.url);
  if (!origin) return [];
  try {
    return (await readPasswordVault()).filter((entry) => loginOrigin(entry.url) === origin);
  } catch (err) {
    console.warn('Could not read password vault:', err && err.message);
    return [];
  }
}

async function fillPassword(tab, id) {
  const entry = (await passwordsForTab(tab)).find((item) => item.id === id);
  if (!entry || !tab || tab.view.webContents.isDestroyed()) return;
  const payload = JSON.stringify({ username: entry.username, password: entry.password });
  const script = `(() => {
    const saved = ${payload};
    const visible = (input) => input && !input.disabled && input.getClientRects().length > 0;
    const user = [...document.querySelectorAll('input[autocomplete="username"], input[type="email"], input[name*="user" i], input[name*="login" i]')].find(visible);
    const pass = [...document.querySelectorAll('input[type="password"]')].find(visible);
    const setValue = (input, value) => {
      if (!input) return;
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
      setter.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    setValue(user, saved.username);
    setValue(pass, saved.password);
    return !!pass;
  })()`;
  tab.view.webContents.executeJavaScript(script, true).catch(() => {});
}

function fillGeneratedPassword(w, tab, bounds) {
  if (!tab?.view || tab.view.webContents.isDestroyed()) return;
  const x = Number(bounds.passwordX);
  const y = Number(bounds.passwordY);
  if (!Number.isFinite(x) || !Number.isFinite(y)) return;
  const generated = JSON.stringify(generatePassword());
  const script = `(() => {
    const field = document.elementFromPoint(${Math.round(x)}, ${Math.round(y)});
    if (!(field instanceof HTMLInputElement) || field.type !== 'password' || field.disabled) return false;
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(field, ${generated});
    field.dispatchEvent(new Event('input', { bubbles: true }));
    field.dispatchEvent(new Event('change', { bubbles: true }));
    return true;
  })()`;
  tab.view.webContents.executeJavaScript(script, true).then((filled) => {
    if (!filled && !w.win.isDestroyed()) {
      dialog.showMessageBox(w.win, {
        type: 'info',
        message: 'Focus a password field before generating a password.',
      });
    }
  }).catch((error) => console.warn('Could not fill generated password:', error.message));
}

async function passwordMenuTemplate(w, tab, { passwordField = false, bounds = {} } = {}) {
  const matches = await passwordsForTab(tab);
  return [
    ...(matches.length
      ? matches.map((entry) => ({
        label: `${entry.username}${entry.name ? ` (${entry.name})` : ''}`,
        click: () => fillPassword(tab, entry.id),
      }))
      : [{ label: 'No saved passwords for this site', enabled: false }]),
    { type: 'separator' },
    ...(passwordField ? [{
      label: 'Generate and Fill Strong Password',
      click: () => fillGeneratedPassword(w, tab, bounds),
    }] : []),
    ...(passwordField ? [{ type: 'separator' }] : []),
    { label: 'Manage Passwords...', click: () => openSettings(w) },
  ];
}

async function showPasswordsMenu(w, x, y) {
  const tab = activeTab(w);
  if (!tab) return;
  Menu.buildFromTemplate(await passwordMenuTemplate(w, tab)).popup({
    window: w.win,
    x: Math.round(x || 0),
    y: Math.round(y || 0),
  });
}

async function showLoginPasswordMenu(w, tab, bounds = {}) {
  if (!tab || activeTab(w) !== tab) return;
  const matches = await passwordsForTab(tab);
  if (!bounds.isPasswordField && !matches.length) return;
  const [width, height] = w.win.getContentSize();
  const viewBounds = tab.view.getBounds();
  const x = Math.max(0, Math.min(viewBounds.x + (Number(bounds.x) || 0), width - 220));
  const y = Math.max(viewBounds.y, Math.min(viewBounds.y + (Number(bounds.y) || 0), height - 80));
  Menu.buildFromTemplate(await passwordMenuTemplate(w, tab, {
    passwordField: bounds.isPasswordField,
    bounds,
  })).popup({ window: w.win, x, y });
}

async function offerPasswordSave(w, tab, submitted) {
  if (!settings.passwordSavePromptsEnabled || w.win.isDestroyed()
      || activeTab(w) !== tab || !tab.view || tab.view.webContents.isDestroyed()) return;
  const parsedURL = new URL(submitted.url);
  let currentURL;
  try { currentURL = new URL(tab.url); } catch (_) { return; }
  if (currentURL.origin !== parsedURL.origin) return;
  const hostname = parsedURL.hostname.toLowerCase();
  const isLocalHTTP = parsedURL.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(hostname);
  if (parsedURL.protocol !== 'https:' && !isLocalHTTP) return;

  let entries;
  try {
    entries = await readPasswordVault();
  } catch (error) {
    console.warn('Could not offer to save a password:', error.message);
    return;
  }
  const siteOrigin = loginOrigin(parsedURL.href);
  const existing = entries.find((entry) => entry.username === submitted.username
    && loginOrigin(entry.url) === siteOrigin);
  const response = await dialog.showMessageBox(w.win, {
    type: 'question',
    title: existing ? 'Update saved password?' : 'Save password?',
    message: `${existing ? 'Update' : 'Save'} the password for ${hostname}?`,
    detail: `Username: ${submitted.username}`,
    buttons: [existing ? 'Update Password' : 'Save Password', 'Not Now'],
    defaultId: 1,
    cancelId: 1,
  });
  if (response.response !== 0 || !settings.passwordSavePromptsEnabled
      || w.win.isDestroyed() || activeTab(w) !== tab || privateContext(w, tab)
      || tab.view.webContents.isDestroyed()) return;
  try {
    if (new URL(tab.url).origin !== parsedURL.origin) return;
  } catch (_) {
    return;
  }

  if (existing) {
    entries = entries.map((entry) => entry.id === existing.id
      ? { ...entry, url: parsedURL.href, password: submitted.password }
      : entry);
  } else {
    entries.push({
      id: crypto.randomUUID(),
      name: '',
      url: parsedURL.href,
      username: submitted.username,
      password: submitted.password,
    });
  }
  await writePasswordVault(entries);
}

// ---------- state & menus ----------
function push(w) {
  if (w.win.isDestroyed()) return;
  const tab = activeTab(w);
  const isPrivate = privateContext(w, tab);
  const trackerStats = blockedRequestStore.get(tab ? tab.ses : w.ses);
  const wc = tab ? tab.view.webContents : null;
  const state = {
    isPrivate,
    windowIsPrivate: w.isPrivate,
    maximized: w.win.isMaximized(),
    fullscreen: w.fullscreen,
    findBarVisible: w.findBarVisible,
    activeId: w.activeId,
    url: tab ? tab.url : '',
    loading: tab ? tab.loading : false,
    canBack: wc ? safe(() => navOf(wc).canGoBack(), false) : false,
    canForward: wc ? safe(() => navOf(wc).canGoForward(), false) : false,
    groups: w.groups,
    isBookmarked: !!(tab && bookmarks.some((bookmark) => bookmark.url === tab.url)),
    downloads: [...downloads.values()]
      .filter((download) => download.isPrivate === isPrivate)
      .map((download) => downloadSnapshot(download, isPrivate)),
    requestsBlocked: extensionWebRequestCompatibilityModeAtLaunch && !isPrivate ? 0 : trackerStats.count,
    blockerOn: settings.adBlockEnabled && (isPrivate || !extensionWebRequestCompatibilityModeAtLaunch),
    extensionWebRequestCompatibilityMode: !isPrivate && extensionWebRequestCompatibilityModeAtLaunch,
    theme: settings.theme,
    liquidGlass: settings.liquidGlass,
    simpleMode: settings.simpleMode,
    glassTransparency: settings.glassTransparency,
    glassDistortion: settings.glassDistortion,
    uiBarColor: settings.uiBarColor,
    uiSurfaceColor: settings.uiSurfaceColor,
    uiTextColor: settings.uiTextColor,
    uiMutedColor: settings.uiMutedColor,
    uiAccentColor: settings.uiAccentColor,
    uiBorderColor: settings.uiBorderColor,
    uiScale: settings.uiScale,
    customUiCss: settings.customUiCss,
    visibleToolbarButtons: settings.visibleToolbarButtons,
    aiAssistantEnabled: settings.aiAssistantEnabled,
    tabs: w.tabs.map((t) => ({
      id: t.id, title: t.title, url: t.url, favicon: t.favicon, loading: t.loading, groupId: t.groupId,
      hibernated: !!t.hibernated, isPrivate: t.isPrivate, isPinned: !!t.isPinned,
    })),
    workspaces: settings.workspaces.map(({ id, name, urls }) => ({ id, name, tabCount: urls.length })),
    musicPopupEnabled: settings.musicPopupEnabled,
    media: settings.musicPopupEnabled && tab?.mediaInfo?.hasMedia ? tab.mediaInfo : null,
    language: settings.language,
    splitTabIds: w.splitTabIds,
  };
  lastBlockedRevision = blockedRequestStore.revision;
  w.win.webContents.send('state', state);
  const mediaWindow = mediaWindows.get(w);
  if (mediaWindow && !mediaWindow.isDestroyed()) {
    mediaWindow.webContents.send('media-popup:state', {
      media: state.media,
      musicPopupEnabled: state.musicPopupEnabled,
      language: state.language,
    });
  }
  if (w.win.isFocused()) setMenu(w);
}

function saveWorkspace(w, name) {
  if (w.isPrivate) return { ok: false, error: 'Workspaces cannot be saved from a private window.' };
  if (typeof name !== 'string' || !name.trim()) return { ok: false, error: 'Enter a workspace name.' };
  const eligibleTabs = w.tabs.filter((tab) => !tab.isPrivate && /^https?:\/\//i.test(tab.url));
  if (eligibleTabs.length > 100) return { ok: false, error: 'A workspace can contain at most 100 website tabs.' };
  const urls = eligibleTabs.map((tab) => tab.url);
  const workspace = WorkspaceStore.normalizeWorkspace({
    id: crypto.randomUUID(),
    name: name.trim(),
    urls,
    updatedAt: Date.now(),
  });
  if (!workspace) return { ok: false, error: 'This window has no eligible HTTP or HTTPS tabs to save.' };
  const existingIndex = settings.workspaces.findIndex((entry) => entry.name.toLocaleLowerCase() === workspace.name.toLocaleLowerCase());
  if (existingIndex >= 0) return { ok: false, error: 'A workspace with that name already exists. Remove it or choose another name.' };
  if (settings.workspaces.length >= 50) {
    return { ok: false, error: 'You can save up to 50 workspaces. Remove one before adding another.' };
  }
  const previous = settings.workspaces;
  settings.workspaces = [...previous, workspace];
  if (!saveSettings()) {
    settings.workspaces = previous;
    return { ok: false, error: 'Could not save this workspace.' };
  }
  windows.forEach(push);
  return { ok: true, message: `Workspace "${workspace.name}" saved.` };
}

function openWorkspace(w, id) {
  const workspace = settings.workspaces.find((entry) => entry.id === id);
  if (!workspace) return { ok: false, error: 'That workspace is no longer available.' };
  const owner = createWindow({ url: workspace.urls[0] });
  for (const url of workspace.urls.slice(1)) createTab(owner, url, false);
  return { ok: true, message: `Opened workspace "${workspace.name}" in a new window.` };
}

function deleteWorkspace(id) {
  const previous = settings.workspaces;
  settings.workspaces = previous.filter((workspace) => workspace.id !== id);
  if (settings.workspaces.length === previous.length) return { ok: false, error: 'That workspace is no longer available.' };
  if (!saveSettings()) {
    settings.workspaces = previous;
    return { ok: false, error: 'Could not remove this workspace.' };
  }
  windows.forEach(push);
  return { ok: true, message: 'Workspace removed.' };
}

function tabGroupItems(w) {
  const tab = activeTab(w);
  return [
    { label: 'New Tab Group with This Tab', click: () => newGroup(w, tab && tab.id) },
    {
      label: 'Move This Tab to Group',
      enabled: !!tab,
      submenu: [
        ...w.groups.map((g) => ({
          label: g.name,
          type: 'checkbox',
          checked: !!tab && tab.groupId === g.id,
          click: () => tab && moveTab(w, tab.id, g.id),
        })),
        ...(w.groups.length ? [{ type: 'separator' }] : []),
        {
          label: 'Remove from Group',
          enabled: !!(tab && tab.groupId),
          click: () => tab && moveTab(w, tab.id, null),
        },
      ],
    },
  ];
}

function showTabContextMenu(w, tabId) {
  const tab = w.tabs.find((item) => item.id === tabId);
  if (!tab) return;
  const splitActive = w.splitTabIds.length >= 2;
  const inSplit = w.splitTabIds.includes(tab.id);
  const groups = [
    {
      label: 'New Group with This Tab',
      enabled: !tab.isPinned,
      click: () => newGroup(w, tab.id),
    },
    ...(w.groups.length ? [{ type: 'separator' }] : []),
    ...(w.groups.length
      ? w.groups.map((group) => ({
        label: `${group.name}${group.id === tab.groupId ? ' (current)' : ''}`,
        enabled: !tab.isPinned,
        click: () => moveTab(w, tab.id, group.id),
      }))
      : [{ label: 'No Existing Groups', enabled: false }]),
    {
      label: 'Remove from Group',
      enabled: !tab.isPinned && !!tab.groupId,
      click: () => moveTab(w, tab.id, null),
    },
  ];
  const splitItems = [
    {
      label: 'Choose Tabs for Split Screen...',
      click: () => w.win.webContents.send('open-split-picker'),
    },
  ];
  if (splitActive) {
    splitItems.push({
      label: inSplit ? 'Remove from Split Screen' : 'Add to Split Screen',
      click: () => inSplit
        ? removeFromSplit(w, tab.id)
        : startSplit(w, [...w.splitTabIds, tab.id]),
    });
    splitItems.push({ type: 'separator' }, { label: 'Exit Split Screen', click: () => exitSplit(w) });
  } else if (w.activeId !== tab.id) {
    splitItems.push({
      label: 'Split with Active Tab',
      click: () => startSplit(w, [w.activeId, tab.id]),
    });
  }

  const menu = Menu.buildFromTemplate([
    {
      label: tab.view && tab.view.webContents.isAudioMuted() ? 'Unmute Tab' : 'Mute Tab',
      enabled: !!tab.view,
      click: () => {
        if (!tab.view) return;
        tab.view.webContents.setAudioMuted(!tab.view.webContents.isAudioMuted());
        push(w);
      },
    },
    { label: 'Duplicate Tab', click: () => duplicateTab(w, tab.id) },
    { type: 'separator' },
    {
      label: tab.isPinned ? 'Unpin Tab' : 'Pin Tab',
      click: () => toggleTabPinned(w, tab.id),
    },
    {
      label: 'Refresh',
      click: () => {
        if (tab.hibernated || !tab.view) activate(w, tab.id);
        else tab.view.webContents.reload();
      },
    },
    {
      label: 'Tab Group',
      submenu: groups,
    },
    {
      label: 'Split Screen',
      submenu: splitItems,
    },
    { type: 'separator' },
    { label: 'Close Tab', click: () => closeTab(w, tab.id) },
  ]);
  menu.popup({ window: w.win });
}

function bookmarkItems(w) {
  const tab = activeTab(w);
  const isBookmarked = !!(tab && bookmarks.some((bookmark) => bookmark.url === tab.url));
  return [
    {
      label: isBookmarked ? 'Remove Bookmark' : 'Bookmark This Page',
      enabled: !!(tab && /^https?:\/\//i.test(tab.url)),
      click: () => toggleBookmark(w),
    },
    ...(bookmarks.length ? [{ type: 'separator' }] : []),
    ...(bookmarks.length
      ? bookmarks.map((bookmark) => ({
        label: bookmark.title || bookmark.url,
        click: () => createTab(w, bookmark.url),
      }))
      : [{ label: 'No Bookmarks', enabled: false }]),
  ];
}

function readingListItems(w) {
  const tab = activeTab(w);
  const url = tab && normalizeFavoriteURL(tab.url);
  const isSaved = !!(url && readingList.some((entry) => entry.url === url));
  const canSave = !!(tab && !privateContext(w, tab) && url);
  return [
    {
      label: isSaved ? 'Remove Current Page from Reading List' : 'Save Current Page to Reading List',
      enabled: canSave,
      click: () => toggleReadingList(w),
    },
    ...(readingList.length ? [{ type: 'separator' }] : []),
    ...(readingList.length
      ? readingList.map((entry) => ({
        label: entry.title.length > 64 ? `${entry.title.slice(0, 61)}...` : entry.title,
        submenu: [
          { label: 'Open in New Tab', click: () => createTab(w, entry.url) },
          { label: 'Remove from Reading List', click: () => removeReadingListEntry(w, entry.url) },
        ],
      }))
      : [{ label: 'Your reading list is empty', enabled: false }]),
  ];
}

function privacyItems(w) {
  const tab = activeTab(w);
  const requestFiltersEnabled = privateContext(w, activeTab(w))
    || !extensionWebRequestCompatibilityModeAtLaunch;
  const trackerStats = blockedRequestStore.get(tab ? tab.ses : session.defaultSession);
  return [
    ...(requestFiltersEnabled ? [{
      label: 'Wumbu Ad Blocker',
      type: 'checkbox',
      checked: settings.adBlockEnabled,
      click: () => toggleBlocker(w),
    }] : [{
      label: 'Wumbu request filters are off for extension blockers',
      enabled: false,
    }]),
    { label: `Requests blocked: ${requestFiltersEnabled ? trackerStats.count : 0}`, enabled: false },
    {
      label: requestFiltersEnabled
        ? 'Do Not Track and Global Privacy Control: On'
        : 'Cookie filtering and DNT/GPC headers are off in extension blocker mode',
      enabled: false,
    },
    { type: 'separator' },
    {
      label: 'Clear History',
      click: () => { clearHistory(); },
    },
  ];
}

function pageContextMenuItems(w, tab, params) {
  const wc = tab.view.webContents;
  const items = [];
  const webLink = /^https?:\/\//i.test(params.linkURL || '');

  if (webLink) {
    items.push(
      { label: 'Open Link in New Tab', click: () => createTab(w, params.linkURL, true, tab.userAgent, tab.isPrivate) },
      { label: 'Open Link in This Tab', click: () => wc.loadURL(params.linkURL).catch(() => {}) },
      { label: 'Copy Link Address', click: () => clipboard.writeText(params.linkURL) },
      { label: 'Download Linked File...', click: () => wc.downloadURL(params.linkURL) },
      { type: 'separator' },
    );
  }

  if (params.mediaType === 'image' && params.srcURL) {
    items.push(
      { label: 'Open Image in New Tab', click: () => createTab(w, params.srcURL, true, tab.userAgent, tab.isPrivate) },
      { label: 'Copy Image', click: () => wc.copyImageAt(params.x, params.y) },
      { label: 'Save Image...', click: () => wc.downloadURL(params.srcURL) },
      { type: 'separator' },
    );
  }

  if (params.mediaType === 'video') {
    const x = Number.isFinite(params.x) ? params.x : 0;
    const y = Number.isFinite(params.y) ? params.y : 0;
    items.push({
      label: 'Picture in Picture',
      click: async () => {
        const script = `(() => {
          const target = document.elementFromPoint(${JSON.stringify(x)}, ${JSON.stringify(y)});
          const videos = [...document.querySelectorAll('video')];
          const video = target?.closest('video')
            || videos.reduce((nearest, candidate) => {
              const rect = candidate.getBoundingClientRect();
              if (rect.width <= 0 || rect.height <= 0) return nearest;
              const distance = Math.hypot(rect.x + rect.width / 2 - ${JSON.stringify(x)},
                rect.y + rect.height / 2 - ${JSON.stringify(y)});
              return !nearest || distance < nearest.distance ? { candidate, distance } : nearest;
            }, null)?.candidate;
          if (!video) return false;
          if (document.pictureInPictureElement === video) {
            return document.exitPictureInPicture().then(() => true);
          }
          if (typeof video.requestPictureInPicture !== 'function') return false;
          return video.requestPictureInPicture().then(() => true);
        })()`;
        try {
          const entered = await wc.executeJavaScript(script, true);
          if (!entered && !w.win.isDestroyed()) {
            await dialog.showMessageBox(w.win, {
              type: 'info',
              message: 'Picture in Picture is not available for this video.',
            });
          }
        } catch (error) {
          console.warn('Picture-in-Picture request failed:', error.message);
          if (!w.win.isDestroyed()) {
            await dialog.showMessageBox(w.win, {
              type: 'info',
              message: 'This site could not open the video in Picture in Picture.',
            });
          }
        }
      },
    }, { type: 'separator' });
  }

  if (params.isEditable) {
    const flags = params.editFlags || {};
    items.push(
      { label: 'Undo', role: 'undo', enabled: !!flags.canUndo },
      { label: 'Redo', role: 'redo', enabled: !!flags.canRedo },
      { type: 'separator' },
      { label: 'Cut', role: 'cut', enabled: !!flags.canCut },
      { label: 'Copy', role: 'copy', enabled: !!flags.canCopy },
      { label: 'Paste', role: 'paste', enabled: !!flags.canPaste },
      { label: 'Select All', role: 'selectAll', enabled: !!flags.canSelectAll },
      { type: 'separator' },
    );
  } else if (params.selectionText) {
    const selection = params.selectionText;
    items.push(
      { label: 'Copy', click: () => clipboard.writeText(selection) },
      { label: `Search for “${selection.slice(0, 40)}”`, click: () => createTab(w, SEARCH_ENGINES[settings.searchEngine] + encodeURIComponent(selection), true, tab.userAgent, tab.isPrivate) },
      { type: 'separator' },
    );
  }

  items.push(
    { label: 'Back', enabled: safe(() => navOf(wc).canGoBack(), false), click: () => safe(() => navOf(wc).goBack()) },
    { label: 'Forward', enabled: safe(() => navOf(wc).canGoForward(), false), click: () => safe(() => navOf(wc).goForward()) },
    { label: 'Reload', click: () => wc.reload() },
  );

  if (/^https?:\/\//i.test(tab.url)) {
    const isBookmarked = bookmarks.some((bookmark) => bookmark.url === tab.url);
    items.push({ label: isBookmarked ? 'Remove Bookmark' : 'Bookmark This Page', click: () => toggleBookmark(w) });
    items.push({ label: 'Save Page As...', click: () => saveWebPage(w, tab.id) });
  }
  if (settings.developerToolsEnabled) {
    items.push({ type: 'separator' }, { label: 'Inspect', click: () => wc.inspectElement(params.x, params.y) });
  }
  if (tab.ses === session.defaultSession && chromeExtensions) {
    const extensionItems = chromeExtensions.getContextMenuItems(wc, params);
    if (extensionItems.length) items.push({ type: 'separator' }, ...extensionItems);
  }
  return items;
}

function showPageContextMenu(w, tab, event, params) {
  if (!w || w.win.isDestroyed() || w.activeId !== tab.id || !params) return;
  event.preventDefault();
  const viewBounds = tab.view.getBounds();
  Menu.buildFromTemplate(pageContextMenuItems(w, tab, params)).popup({
    window: w.win,
    x: Math.round(viewBounds.x + (params.x || 0)),
    y: Math.round(viewBounds.y + (params.y || 0)),
  });
}

function toggleBlocker(w) {
  if (extensionWebRequestCompatibilityModeAtLaunch && !privateContext(w, activeTab(w))) return;
  const previous = settings.adBlockEnabled;
  settings.adBlockEnabled = !previous;
  if (!saveSettings()) {
    settings.adBlockEnabled = previous;
    dialog.showErrorBox('Settings not saved', 'Wumbu could not save the Ad Blocker setting.');
    return;
  }
  if (!settings.adBlockEnabled) {
    clearBlockedRequestStats();
  }
  windows.forEach(push);
}

function installWebsiteAsApp(w) {
  const tab = activeTab(w);
  if (!tab || !/^https?:\/\//i.test(tab.url)) return;
  if (process.platform !== 'win32') {
    dialog.showMessageBox(w.win, { type: 'info', message: 'Website shortcuts are currently supported on Windows.' });
    return;
  }

  const name = (tab.title || new URL(tab.url).hostname)
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '')
    .trim()
    .slice(0, 80) || 'Website';
  const desktop = app.getPath('desktop');
  let shortcutPath = path.join(desktop, `${name}.lnk`);
  for (let suffix = 2; fs.existsSync(shortcutPath); suffix++) {
    shortcutPath = path.join(desktop, `${name} (${suffix}).lnk`);
  }

  const appArgs = [];
  if (!app.isPackaged) appArgs.push(path.resolve(process.argv[1] || '.'));
  appArgs.push(`--safari-profile=${activeProfile.id}`);
  appArgs.push(`--safari-app-url=${Buffer.from(tab.url).toString('base64url')}`);
  appArgs.push(`--safari-app-name=${Buffer.from(name).toString('base64url')}`);
  const args = appArgs.map((value) => `"${value.replace(/"/g, '\\"')}"`).join(' ');
  const created = shell.writeShortcutLink(shortcutPath, 'create', {
    target: process.execPath,
    args,
    cwd: path.dirname(process.execPath),
    description: `Open ${name} in Wumbu`,
    icon: process.execPath,
    iconIndex: 0,
  });
  if (!created) {
    dialog.showMessageBox(w.win, { type: 'error', message: 'Wumbu could not create the desktop shortcut.' });
    return;
  }
  dialog.showMessageBox(w.win, { type: 'info', message: `${name} was added to your desktop.` });
}

// Menu bar (used for keyboard shortcuts; the bar itself is hidden).
function menuTemplate(w) {
  const tab = activeTab(w);
  const wc = tab ? tab.view.webContents : null;
  return [
    {
      label: 'File',
      submenu: [
        { label: 'New Tab', accelerator: 'CmdOrCtrl+T', click: () => createTab(w, HOME_PAGE) },
        { label: 'New Window', accelerator: 'CmdOrCtrl+N', click: () => createWindow() },
        { label: 'New Private Window', accelerator: 'CmdOrCtrl+Shift+N', click: () => createWindow({ isPrivate: true }) },
        { type: 'separator' },
        { label: 'Close Tab', accelerator: 'CmdOrCtrl+W', click: () => tab && closeTab(w, tab.id) },
        { label: 'Save Page As...', accelerator: 'CmdOrCtrl+S', enabled: !!(tab && /^https?:\/\//i.test(tab.url)), click: () => saveWebPage(w) },
        { label: 'Print...', accelerator: 'CmdOrCtrl+P', click: () => wc && wc.print() },
        { type: 'separator' },
        { label: 'Quit', accelerator: 'CmdOrCtrl+Q', click: () => app.quit() },
      ],
    },
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' },
        { type: 'separator' },
        { label: 'Find in Page', accelerator: 'CmdOrCtrl+F', click: () => openFindBar(w) },
        { label: 'Search Open Tabs', accelerator: 'CmdOrCtrl+Shift+A', click: () => w.win.webContents.send('open-tab-search') },
        { label: 'View Page Source', accelerator: 'CmdOrCtrl+U', enabled: !!(tab && /^https?:\/\//i.test(tab.url)), click: () => openPageSource(w) },
        {
          label: 'Focus Address Bar',
          accelerator: 'CmdOrCtrl+L',
          click: () => { w.win.webContents.focus(); w.win.webContents.send('focus-address'); },
        },
      ],
    },
    {
      label: 'View',
      submenu: [
        { label: 'Reload Page', accelerator: 'CmdOrCtrl+R', click: () => wc && wc.reload() },
        {
          label: 'Reader Mode',
          enabled: !!(tab && tab.view && /^https?:\/\//i.test(tab.url)),
          click: () => openReaderModeSafely(w),
        },
        { label: 'Show Next Tab', accelerator: 'Ctrl+Tab', click: () => cycleTab(w, 1) },
        { label: 'Show Previous Tab', accelerator: 'Ctrl+Shift+Tab', click: () => cycleTab(w, -1) },
        { label: 'Workspaces...', click: () => w.win.webContents.send('open-workspaces') },
        { type: 'separator' },
        {
          label: w.win.isFullScreen() ? 'Exit Full Screen' : 'Enter Full Screen',
          click: () => toggleFullscreen(w),
        },
        ...(settings.developerToolsEnabled ? [{ label: 'Developer Tools', accelerator: 'CmdOrCtrl+Shift+I', click: () => wc && wc.toggleDevTools() }] : []),
      ],
    },
  ];
}

// The "..." menu in the top-right corner.
function dotsTemplate(w) {
  const tab = activeTab(w);
  const wc = tab ? tab.view.webContents : null;
  return [
    { label: 'New Tab', click: () => createTab(w, HOME_PAGE) },
    { label: 'New Private Window', click: () => createWindow({ isPrivate: true }) },
    { label: 'Install This Site as an App...', enabled: !!(tab && /^https?:\/\//i.test(tab.url)), click: () => installWebsiteAsApp(w) },
    { type: 'separator' },
    { label: 'Settings...', click: () => openSettings(w) },
    { label: 'Save Page As...', enabled: !!(tab && /^https?:\/\//i.test(tab.url)), click: () => saveWebPage(w) },
    {
      label: 'Reader Mode',
      enabled: !!(tab && tab.view && /^https?:\/\//i.test(tab.url)),
      click: () => openReaderModeSafely(w),
    },
    { label: 'Bookmarks', submenu: bookmarkItems(w) },
    { label: 'Reading List', submenu: readingListItems(w) },
    { label: 'Extensions', submenu: extensionsMenuItems(w) },
    { label: 'Tab Groups', submenu: tabGroupItems(w) },
    { label: 'Privacy', submenu: privacyItems(w) },
    { type: 'separator' },
    { label: 'Copy Link', enabled: !!tab, click: () => tab && clipboard.writeText(tab.url) },
    { label: 'Reload Page', enabled: !!wc, click: () => wc && wc.reload() },
    { label: 'Print...', enabled: !!wc, click: () => wc && wc.print() },
    { type: 'separator' },
    {
      label: w.win.isFullScreen() ? 'Exit Full Screen' : 'Enter Full Screen',
      click: () => toggleFullscreen(w),
    },
  ];
}

function setMenu(w) {
  if (w.win.isDestroyed()) return;
  Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate(w)));
}

function showDotsMenu(w, x, y) {
  Menu.buildFromTemplate(dotsTemplate(w)).popup({
    window: w.win,
    x: Math.round(x),
    y: Math.round(y),
  });
}

function extensionsMenuItems(w) {
  return [
    { label: 'Chrome Web Store', click: () => openExtensionStore(w) },
    { label: 'Manage Extensions...', click: () => openExtensionManager(w) },
  ];
}

function showExtensionsMenu(w, x, y) {
  Menu.buildFromTemplate(extensionsMenuItems(w)).popup({
    window: w.win,
    x: Math.round(x || 0),
    y: Math.round(y || 0),
  });
}

ipcMain.handle('settings:get', async (event) => {
  if (!isSettingsSender(event.sender)) return null;
  const {
    extraExtensions: _directories,
    startPageFeedsDefaultsApplied: _feedsDefaults,
    musicPopupDefaultsApplied: _musicPopupDefaults,
    ...publicSettings
  } = settings;
  return {
    ...publicSettings,
    parentalControls: {
      hasPin: Boolean(parentalControls.pin),
      blockedDomains: [...parentalControls.blockedDomains],
    },
    profile: { id: activeProfile.id, name: activeProfile.name },
    profileError: profileRegistryError,
    appVersion: app.getVersion(),
    electronVersion: process.versions.electron,
    widevineStatus,
    hardwareInfo: { memoryGB: Math.round(os.totalmem() / (1024 ** 3) * 10) / 10, cpuCores: os.cpus().length },
    updateStatus,
    defaultBrowser: process.platform === 'win32' && isDefaultWebProtocol('http'),
    secureStorageAvailable: await isVaultEncryptionAvailable(),
  };
});

function saveParentalControls() {
  const temporaryFile = `${parentalControlsFile}.tmp`;
  try {
    fs.mkdirSync(path.dirname(parentalControlsFile), { recursive: true });
    fs.writeFileSync(temporaryFile, JSON.stringify(parentalControls), { mode: 0o600 });
    fs.renameSync(temporaryFile, parentalControlsFile);
    return true;
  } catch (error) {
    console.error('Could not save parental controls:', error.message);
    try { fs.unlinkSync(temporaryFile); } catch (_) { /* no temporary file to clean up */ }
    return false;
  }
}

async function parentalPinMatches(pin) {
  return ParentalFilter.verifyPin(pin, parentalControls.pin);
}

ipcMain.handle('parental:set-pin', async (event, { pin, currentPin } = {}) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (parentalControls.pin && !await parentalPinMatches(currentPin)) {
    return { ok: false, error: 'The current parent PIN is incorrect.' };
  }
  try {
    const previous = parentalControls.pin;
    parentalControls.pin = await ParentalFilter.createPinRecord(pin);
    if (!saveParentalControls()) {
      parentalControls.pin = previous;
      return { ok: false, error: 'Could not save the parent PIN.' };
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('parental:set-enabled', async (event, { pin, enabled } = {}) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (typeof enabled !== 'boolean' || !parentalControls.pin || !await parentalPinMatches(pin)) {
    return { ok: false, error: 'Enter the correct parent PIN.' };
  }
  if (enabled && settings.extensionWebRequestCompatibilityMode) {
    return { ok: false, error: 'Turn off extension webRequest compatibility mode before enabling Parental Controls.' };
  }
  const previous = settings.parentalControlsEnabled;
  settings.parentalControlsEnabled = enabled;
  if (!saveSettings()) {
    settings.parentalControlsEnabled = previous;
    return { ok: false, error: 'Could not save Parental Controls.' };
  }
  return { ok: true, enabled };
});

ipcMain.handle('parental:set-blocked-domains', async (event, { pin, domains } = {}) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!parentalControls.pin || !await parentalPinMatches(pin)) {
    return { ok: false, error: 'Enter the correct parent PIN.' };
  }
  try {
    const previous = parentalControls.blockedDomains;
    parentalControls.blockedDomains = ParentalFilter.normalizeDomainList(domains);
    if (!saveParentalControls()) {
      parentalControls.blockedDomains = previous;
      return { ok: false, error: 'Could not save the blocked websites.' };
    }
    return { ok: true, count: parentalControls.blockedDomains.length };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('settings:ai-config:get', async (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  try {
    const config = await readAiAssistantConfig();
    return {
      ok: true,
      configured: !!config,
      agentName: config ? config.agentName : '',
      provider: config ? config.provider : '',
      model: config ? config.model : '',
    };
  } catch (error) {
    console.error('Could not read AI Assistant configuration:', error.message);
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('settings:ai-config:save', async (event, values = {}) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return { ok: false, error: 'The AI configuration is invalid.' };
  }
  const agentName = normalizeAgentName(values.agentName);
  const suppliedKey = typeof values.apiKey === 'string' ? values.apiKey.trim() : '';
  if (!agentName) return { ok: false, error: 'Enter a name up to 40 characters without line breaks.' };
  if (Object.hasOwn(values, 'apiKey') && typeof values.apiKey !== 'string') {
    return { ok: false, error: 'The API key is invalid.' };
  }
  if (suppliedKey.length > 500 || /[\u0000-\u001f\u007f]/.test(suppliedKey)) {
    return { ok: false, error: 'The API key is invalid.' };
  }
  if (Object.hasOwn(values, 'model')
      && (typeof values.model !== 'string' || values.model.length > 120 || /[\u0000-\u001f\u007f]/.test(values.model))) {
    return { ok: false, error: 'The model name is invalid.' };
  }
  try {
    const existing = await readAiAssistantConfig();
    const provider = Object.hasOwn(values, 'provider')
      ? values.provider
      : (existing && existing.provider) || (suppliedKey && providerForApiKey(suppliedKey));
    if (!isSupportedAiProvider(provider)) {
      return { ok: false, error: 'Select a supported AI provider.' };
    }
    const model = (typeof values.model === 'string' && values.model.trim())
      || (existing && existing.provider === provider ? existing.model : DEFAULT_MODELS[provider]);
    if (!isValidAiModel(provider, model)) return { ok: false, error: 'Enter a valid model name.' };
    let apiKey = '';
    if (provider === 'ollama') {
      if (suppliedKey) return { ok: false, error: 'Ollama runs locally and does not use an API key.' };
    } else {
      apiKey = suppliedKey || (existing && existing.provider === provider ? existing.apiKey : '');
      if (!hasValidProviderCredentials(provider, apiKey)) {
        return { ok: false, error: "Enter the selected provider's API key. Ollama can be used locally without a key." };
      }
    }
    await saveAiAssistantConfig({ agentName, provider, model, apiKey });
    return { ok: true, configured: true, agentName, provider, model };
  } catch (error) {
    console.error('Could not save AI Assistant configuration:', error.message);
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('settings:ai-config:clear', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const wasEnabled = settings.aiAssistantEnabled;
  settings.aiAssistantEnabled = false;
  if (wasEnabled && !saveSettings()) {
    settings.aiAssistantEnabled = wasEnabled;
    return { ok: false, error: 'Could not disable AI Assistant before removing its configuration.' };
  }
  try {
    fs.rmSync(aiAssistantConfigFile, { force: true });
    fs.rmSync(aiAssistantLocalConfigFile, { force: true });
    windows.forEach(push);
    return { ok: true };
  } catch (error) {
    console.error('Could not remove AI Assistant credentials:', error.message);
    return { ok: false, error: 'Could not remove the saved AI configuration.' };
  }
});

ipcMain.handle('ai-assistant:config', async (event) => {
  if (!isAiAssistantSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  try {
    const config = await readAiAssistantConfig();
    return {
      ok: true,
      enabled: settings.aiAssistantEnabled,
      configured: !!config,
      agentName: config ? config.agentName : '',
      provider: config ? config.provider : '',
      model: config ? config.model : '',
    };
  } catch (error) {
    console.error('Could not load AI Assistant configuration:', error.message);
    return { ok: false, error: error.message };
  }
});

ipcMain.on('ai-assistant:close', (event) => {
  if (!isAiAssistantSender(event.sender)) return;
  const assistantWindow = BrowserWindow.fromWebContents(event.sender);
  if (assistantWindow && !assistantWindow.isDestroyed()) assistantWindow.close();
});

ipcMain.handle('ai-assistant:open-settings', (event) => {
  if (!isAiAssistantSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const owner = ownerForAiAssistant(event.sender);
  if (!owner || owner.win.isDestroyed()) return { ok: false, error: 'The browser window is no longer available.' };
  openSettings(owner);
  return { ok: true };
});

ipcMain.handle('ai-assistant:share-page', async (event) => {
  if (!isAiAssistantSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!settings.aiAssistantEnabled) return { ok: false, error: 'Enable AI Assistant in Settings first.' };
  try {
    if (!await readAiAssistantConfig()) return { ok: false, error: 'Configure an AI provider in Settings before sharing page content.' };
  } catch (error) {
    return { ok: false, error: error.message };
  }
  const owner = ownerForAiAssistant(event.sender);
  const tab = owner && activeTab(owner);
  if (!tab || !tab.view || !/^https?:\/\//i.test(tab.url)) {
    return { ok: false, error: 'Open a regular website before sharing page content.' };
  }
  try {
    const shared = await tab.view.webContents.executeJavaScript(`(() => ({
      title: (document.title || location.hostname).slice(0, 200),
      origin: location.origin,
      text: (document.body?.innerText || '').slice(0, 12000),
    }))()`);
    if (!shared || typeof shared.text !== 'string') {
      return { ok: false, error: 'Could not read text from this page.' };
    }
    const token = crypto.randomUUID();
    aiAssistantShareContexts.set(event.sender.id, {
      token,
      expiresAt: Date.now() + 5 * 60 * 1000,
      title: String(shared.title || '').slice(0, 200),
      origin: String(shared.origin || '').slice(0, 300),
      text: shared.text.slice(0, 12000),
    });
    return {
      ok: true,
      token,
      title: String(shared.title || '').slice(0, 200),
      origin: String(shared.origin || '').slice(0, 300),
      preview: shared.text.slice(0, 500),
      characterCount: shared.text.length,
    };
  } catch (error) {
    console.error('Could not share page content with AI Assistant:', error.message);
    return { ok: false, error: 'Could not read this page. Try again on a regular website.' };
  }
});

ipcMain.handle('ai-assistant:chat', async (event, values = {}) => {
  if (!isAiAssistantSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    return { ok: false, error: 'The AI request is invalid.' };
  }
  if (!settings.aiAssistantEnabled) return { ok: false, error: 'Enable AI Assistant in Settings first.' };
  let config;
  try {
    config = await readAiAssistantConfig();
  } catch (error) {
    console.error('Could not read AI Assistant configuration:', error.message);
    return { ok: false, error: error.message };
  }
  if (!config) return { ok: false, error: 'Configure an AI provider in Settings to use AI Assistant.' };
  if (!Array.isArray(values.messages) || values.messages.length < 1 || values.messages.length > 12) {
    return { ok: false, error: 'The conversation is too long. Start a new chat and try again.' };
  }
  const messages = [];
  let totalCharacters = 0;
  for (const entry of values.messages) {
    if (!entry || !['user', 'assistant'].includes(entry.role)
        || typeof entry.content !== 'string' || entry.content.length > 4000) {
      return { ok: false, error: 'The message is invalid or too long.' };
    }
    totalCharacters += entry.content.length;
    messages.push({ role: entry.role, content: entry.content });
  }
  if (totalCharacters > 24000 || messages[messages.length - 1].role !== 'user') {
    return { ok: false, error: 'The conversation is too long or has no new user message.' };
  }

  if (values.pageShareToken !== undefined) {
    const shared = aiAssistantShareContexts.get(event.sender.id);
    aiAssistantShareContexts.delete(event.sender.id);
    if (!shared || shared.token !== values.pageShareToken || shared.expiresAt < Date.now()) {
      return { ok: false, error: 'The shared page context expired. Share the page again before sending.' };
    }
    messages[messages.length - 1].content = [
      'The user explicitly chose to share this page context:',
      `Title: ${shared.title}`,
      `Origin: ${shared.origin}`,
      shared.text,
      '',
      'User message:',
      messages[messages.length - 1].content,
    ].join('\n');
  }

  messages.unshift({
    role: 'system',
    content: `You are ${config.agentName}, a helpful, clear, and respectful browser assistant. Match the user's requested level of detail.`,
  });

  return requestAssistantResponse(config, messages);
});

ipcMain.handle('settings:blocked-requests', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const entries = blockedRequestStore.get(session.defaultSession).entries
    .sort((a, b) => b.lastBlockedAt - a.lastBlockedAt);
  return { ok: true, entries };
});

ipcMain.handle('settings:clear-blocked-requests', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  clearBlockedRequestStatsForSession(session.defaultSession);
  windows.forEach(push);
  return { ok: true };
});

function saveProfileRegistry(profiles) {
  if (profileRegistryError) throw new Error(profileRegistryError);
  const updated = { version: 1, profiles };
  ProfileStore.writeRegistry(profileRegistryPath, updated);
  profileRegistry = updated;
  activeProfile = profileRegistry.profiles.find((profile) => profile.id === activeProfile.id);
}

function profileById(id) {
  return profileRegistry.profiles.find((profile) => profile.id === id);
}

function ensureUniqueProfileName(name, exceptId) {
  const normalized = ProfileStore.normalizeProfileName(name);
  if (profileRegistry.profiles.some((profile) => profile.id !== exceptId
      && profile.name.toLocaleLowerCase() === normalized.toLocaleLowerCase())) {
    throw new Error('A profile with that name already exists.');
  }
  return normalized;
}

function relaunchInProfile(id) {
  const args = process.argv.slice(1).filter((argument) => !argument.startsWith('--safari-profile='));
  args.push(`--safari-profile=${id}`);
  app.relaunch({ args });
  setTimeout(() => app.quit(), 100);
}

ipcMain.handle('profiles:list', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (profileRegistryError) return { ok: false, error: profileRegistryError };
  return {
    ok: true,
    current: { id: activeProfile.id, name: activeProfile.name },
    profiles: profileRegistry.profiles.map(({ id, name }) => ({ id, name })),
  };
});

ipcMain.handle('profiles:create', (event, name) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  try {
    if (profileRegistry.profiles.length >= 50) throw new Error('Wumbu supports up to 50 profiles.');
    const profile = {
      id: crypto.randomUUID(),
      name: ensureUniqueProfileName(name),
      createdAt: Date.now(),
    };
    saveProfileRegistry([...profileRegistry.profiles, profile]);
    return { ok: true, profile: { id: profile.id, name: profile.name } };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('profiles:rename', (event, id, name) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  try {
    const existing = profileById(id);
    if (!existing) throw new Error('That profile no longer exists.');
    const renamed = { ...existing, name: ensureUniqueProfileName(name, id) };
    saveProfileRegistry(profileRegistry.profiles.map((profile) => profile.id === id ? renamed : profile));
    return { ok: true, profile: { id: renamed.id, name: renamed.name } };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('profiles:delete', async (event, id) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  try {
    const profile = profileById(id);
    if (!profile || id === ProfileStore.DEFAULT_PROFILE_ID || id === activeProfile.id) {
      throw new Error('The active and default profiles cannot be deleted.');
    }
    const owner = BrowserWindow.fromWebContents(event.sender);
    const response = await dialog.showMessageBox(owner, {
      type: 'warning',
      title: 'Delete browser profile',
      message: `Permanently delete "${profile.name}" and all data stored in it?`,
      detail: 'This cannot be undone. Export an encrypted backup first if you may need this profile.',
      buttons: ['Delete profile', 'Cancel'],
      defaultId: 1,
      cancelId: 1,
    });
    if (response.response !== 0) return { ok: false, canceled: true };

    const directory = ProfileStore.profileDirectory(defaultUserDataPath, id);
    const quarantine = path.join(path.dirname(directory), `.deleting-${id}-${crypto.randomUUID()}`);
    let movedDirectory = false;
    try { fs.renameSync(directory, quarantine); movedDirectory = true; } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    try {
      saveProfileRegistry(profileRegistry.profiles.filter((item) => item.id !== id));
    } catch (error) {
      if (movedDirectory) {
        try { fs.renameSync(quarantine, directory); } catch (restoreError) {
          console.error('Could not restore a profile after registry update failed:', restoreError.message);
        }
      }
      throw error;
    }
    if (movedDirectory) {
      try { fs.rmSync(quarantine, { recursive: true, force: true }); } catch (error) {
        console.warn('Deleted profile data could not be fully removed:', error.message);
        return { ok: true, warning: 'The profile was removed from Wumbu, but some files could not be deleted.' };
      }
    }
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('profiles:switch', (event, id) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!profileById(id)) return { ok: false, error: 'That profile no longer exists.' };
  if (id === activeProfile.id) return { ok: true, unchanged: true };
  relaunchInProfile(id);
  return { ok: true };
});

ipcMain.handle('profiles:export', async (event, passphrase) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!await isVaultEncryptionAvailable()) {
    return { ok: false, error: 'OS-backed encryption is unavailable. Set up a system keychain or keyring before exporting passwords.' };
  }
  try {
    const owner = BrowserWindow.fromWebContents(event.sender);
    const selection = await dialog.showSaveDialog(owner, {
      title: 'Export encrypted profile backup',
      defaultPath: `${activeProfile.id}.wumbuprofile`,
      filters: [{ name: 'Wumbu profile backup', extensions: ['wumbuprofile'] }],
    });
    if (selection.canceled || !selection.filePath) return { ok: false, canceled: true };
    const data = {
      version: 1,
      settings: profileSettingsForBackup(),
      bookmarks,
      favorites,
      history,
      passwords: await readPasswordVault(),
    };
    const encrypted = await ProfileStore.encryptBackup(data, passphrase);
    fs.writeFileSync(selection.filePath, encrypted, { mode: 0o600 });
    return { ok: true };
  } catch (error) {
    console.error('Could not export profile backup:', error.message);
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('profiles:import', async (event, name, passphrase) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (profileRegistryError) return { ok: false, error: profileRegistryError };
  if (!await isVaultEncryptionAvailable()) {
    return { ok: false, error: 'OS-backed encryption is unavailable. Set up a system keychain or keyring before importing passwords.' };
  }
  let stagingDirectory = '';
  let importedDirectory = '';
  try {
    if (profileRegistry.profiles.length >= 50) throw new Error('Wumbu supports up to 50 profiles.');
    const profileName = ensureUniqueProfileName(name);
    const owner = BrowserWindow.fromWebContents(event.sender);
    const selection = await dialog.showOpenDialog(owner, {
      title: 'Import encrypted profile backup',
      properties: ['openFile'],
      filters: [{ name: 'Wumbu profile backup', extensions: ['wumbuprofile', 'safariprofile'] }],
    });
    if (selection.canceled || !selection.filePaths[0]) return { ok: false, canceled: true };
    const backupPath = selection.filePaths[0];
    if (fs.statSync(backupPath).size > ProfileStore.MAX_BACKUP_FILE_SIZE) {
      throw new Error('The selected profile backup is too large.');
    }
    const serialized = fs.readFileSync(backupPath, 'utf8');
    const backup = validateProfileBackup(await ProfileStore.decryptBackup(serialized, passphrase));
    const id = crypto.randomUUID();
    const profile = { id, name: profileName, createdAt: Date.now() };
    const directory = ProfileStore.profileDirectory(defaultUserDataPath, id);
    const profilesDirectory = path.dirname(directory);
    fs.mkdirSync(profilesDirectory, { recursive: true });
    stagingDirectory = path.join(profilesDirectory, `.import-${id}`);
    fs.mkdirSync(stagingDirectory, { recursive: false, mode: 0o700 });
    await writeImportedProfile(stagingDirectory, backup);
    fs.renameSync(stagingDirectory, directory);
    stagingDirectory = '';
    importedDirectory = directory;
    saveProfileRegistry([...profileRegistry.profiles, profile]);
    importedDirectory = '';
    return { ok: true, profile: { id, name: profileName } };
  } catch (error) {
    if (stagingDirectory) {
      try { fs.rmSync(stagingDirectory, { recursive: true, force: true }); } catch (cleanupError) {
        console.warn('Could not remove incomplete profile import:', cleanupError.message);
      }
    }
    if (importedDirectory) {
      try { fs.rmSync(importedDirectory, { recursive: true, force: true }); } catch (cleanupError) {
        console.warn('Could not remove unregistered imported profile:', cleanupError.message);
      }
    }
    console.error('Could not import profile backup:', error.message);
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('settings:pick-start-image', async (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const options = {
    title: 'Choose a Start Page Background',
    properties: ['openFile'],
    filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }],
  };
  const owner = BrowserWindow.fromWebContents(event.sender);
  const selection = owner
    ? await dialog.showOpenDialog(owner, options)
    : await dialog.showOpenDialog(options);
  if (selection.canceled) return { ok: true, canceled: true };
  const filePath = selection.filePaths[0];
  if (!filePath) return { ok: false, error: 'No background image was selected.' };
  return { ok: true, filePath };
});

ipcMain.handle('history:list', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  return { ok: true, history: history.slice().reverse() };
});

ipcMain.handle('history:clear', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!clearHistory()) return { ok: false, error: 'Could not clear browsing history.' };
  return { ok: true, history: [] };
});

ipcMain.handle('history:open', (event, value) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const url = normalizeFavoriteURL(value);
  if (!url || !history.some((entry) => normalizeFavoriteURL(entry.url) === url)) {
    return { ok: false, error: 'That history entry is no longer available.' };
  }
  if (!settingsWindowOwner || settingsWindowOwner.win.isDestroyed()) {
    return { ok: false, error: 'No browser window is available.' };
  }
  createTab(settingsWindowOwner, url);
  settingsWindowOwner.win.focus();
  return { ok: true };
});

ipcMain.handle('favorites:list', (event) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  return { ok: true, favorites };
});

ipcMain.handle('startpage:search-suggestions', (event, value) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (typeof value !== 'string' || value.length > 100) {
    return { ok: false, error: 'Search text is invalid.' };
  }
  const searchText = value.trim().toLocaleLowerCase();
  if (!searchText) return { ok: true, suggestions: [] };
  const seen = new Set();
  const suggestions = [];
  for (const entry of history.slice().reverse()) {
    const url = normalizeFavoriteURL(entry.url);
    if (!url || seen.has(url)) continue;
    const title = String(entry.title || '');
    let host = '';
    try { host = new URL(url).hostname; } catch (_) { continue; }
    if (!title.toLocaleLowerCase().includes(searchText)
      && !host.toLocaleLowerCase().includes(searchText)
      && !url.toLocaleLowerCase().includes(searchText)) continue;
    seen.add(url);
    suggestions.push({ title: title.slice(0, 120), url });
    if (suggestions.length >= 8) break;
  }
  return { ok: true, suggestions };
});

ipcMain.handle('startpage:customization', (event) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  return {
    ok: true,
    customUiCss: settings.customUiCss,
    customUiHtml: settings.customUiHtml,
    customUiJs: settings.customUiJs,
  };
});

ipcMain.handle('startpage:feed', async (event, kind, region) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  let url;
  let featureEnabled;
  if (kind === 'news') {
    url = 'https://feeds.bbci.co.uk/news/world/rss.xml';
    featureEnabled = settings.startPageNewsEnabled;
  } else if (kind === 'trends') {
    if (!START_PAGE_TREND_REGIONS.has(region)) return { ok: false, error: 'Choose a supported trends region.' };
    url = `https://trends.google.com/trending/rss?geo=${region}`;
    featureEnabled = settings.startPageTrendsEnabled;
  } else {
    return { ok: false, error: 'Choose a supported Start Page feed.' };
  }
  if (!featureEnabled) return { ok: false, error: 'Enable this feed in Settings before loading it.' };
  try {
    const response = await fetch(url, {
      headers: { Accept: 'application/rss+xml, application/xml, text/xml' },
      redirect: 'error',
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`The feed returned HTTP ${response.status}.`);
    const contentLength = Number(response.headers.get('content-length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_FEED_BYTES) {
      throw new Error('The feed is too large.');
    }
    const reader = response.body?.getReader();
    if (!reader) throw new Error('The feed response has no readable body.');
    const chunks = [];
    let totalBytes = 0;
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > MAX_FEED_BYTES) {
        await reader.cancel();
        throw new Error('The feed is too large.');
      }
      chunks.push(Buffer.from(value));
    }
    const items = parseFeed(Buffer.concat(chunks).toString('utf8'));
    if (!items.length) throw new Error('The feed did not contain any supported entries.');
    return { ok: true, items };
  } catch (error) {
    console.warn(`Could not load Start Page ${kind} feed:`, error.message);
    return {
      ok: false,
      error: kind === 'news'
        ? 'News is temporarily unavailable. Try again later.'
        : 'Popular searches are temporarily unavailable. Try again later.',
    };
  }
});

ipcMain.handle('ui:locale', async (event) => {
  if (!isUiLocaleSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  try {
    return { ok: true, pack: await loadLocalePack(settings.language) };
  } catch (error) {
    console.error('Could not load the selected language pack:', error.message);
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('startpage:open-many-tabs', (event, values) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!Array.isArray(values) || values.length < 2 || values.length > 10
      || values.some((value) => typeof value !== 'string' || value.length > 2048)) {
    return { ok: false, error: 'Enter between 2 and 10 website addresses, one per line.' };
  }
  const urls = values.map(normalizeFavoriteURL);
  if (urls.some((url) => !url)) {
    return { ok: false, error: 'Every address must be a valid HTTP or HTTPS website.' };
  }
  const owner = [...windows].find((browserWindow) => browserWindow.tabs.some((tab) => tab.view?.webContents === event.sender));
  if (!owner || owner.win.isDestroyed()) return { ok: false, error: 'No browser window is available.' };
  urls.forEach((url, index) => createTab(owner, url, index === 0));
  return { ok: true, opened: urls.length };
});

ipcMain.handle('favorites:add', (event, entry = {}) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const favorite = normalizeFavorite(entry);
  if (!favorite) return { ok: false, error: 'Enter a valid website address using HTTP or HTTPS.' };
  if (favorites.some((item) => item.url === favorite.url)) {
    return { ok: false, error: 'That site is already in Favorites.' };
  }
  const previous = favorites;
  favorites = [...favorites, favorite];
  if (!saveFavorites()) {
    favorites = previous;
    return { ok: false, error: 'Could not save Favorites. Try again.' };
  }
  publishFavorites();
  return { ok: true, favorites };
});

ipcMain.handle('favorites:remove', (event, value) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const url = normalizeFavoriteURL(value);
  if (!url) return { ok: false, error: 'Could not identify that favorite.' };
  const previous = favorites;
  favorites = favorites.filter((item) => item.url !== url);
  if (favorites.length === previous.length) return { ok: false, error: 'That favorite was not found.' };
  if (!saveFavorites()) {
    favorites = previous;
    return { ok: false, error: 'Could not save Favorites. Try again.' };
  }
  publishFavorites();
  return { ok: true, favorites };
});

function extensionSnapshots() {
  return session.defaultSession.extensions.getAllExtensions().map((extension) => {
    const manifest = extension.manifest || {};
    const action = manifest.action || manifest.browser_action || {};
    let popupUrl = '';
    if (typeof action.default_popup === 'string' && action.default_popup) {
      try {
        const popup = new URL(action.default_popup, `chrome-extension://${extension.id}/`);
        if (popup.protocol === 'chrome-extension:' && popup.host === extension.id) popupUrl = popup.href;
      } catch (err) {
        console.warn(`Invalid popup URL for extension ${extension.id}:`, err && err.message);
      }
    }
    const homepage = normalizeFavoriteURL(manifest.homepage_url || manifest.homepageUrl);
    let icon = '';
    const declaredActionIcons = typeof action.default_icon === 'string'
      ? { 128: action.default_icon }
      : action.default_icon || {};
    const iconEntries = Object.entries({ ...manifest.icons, ...declaredActionIcons })
      .filter(([size, iconPath]) => /^\d+$/.test(size) && typeof iconPath === 'string')
      .sort((a, b) => Number(b[0]) - Number(a[0]));
    for (const [, iconPath] of iconEntries) {
      const iconFile = path.resolve(extension.path, iconPath);
      const relativePath = path.relative(path.resolve(extension.path), iconFile);
      if (relativePath.startsWith('..') || path.isAbsolute(relativePath)) continue;
      try {
        const content = fs.readFileSync(iconFile);
        const mime = {
          '.gif': 'image/gif',
          '.ico': 'image/x-icon',
          '.jpeg': 'image/jpeg',
          '.jpg': 'image/jpeg',
          '.svg': 'image/svg+xml',
          '.webp': 'image/webp',
        }[path.extname(iconFile).toLowerCase()] || 'image/png';
        icon = `data:${mime};base64,${content.toString('base64')}`;
        break;
      } catch (err) {
        console.warn(`Could not read icon for extension ${extension.id}:`, err && err.message);
      }
    }
    return {
      id: extension.id,
      name: extension.name,
      version: extension.version,
      pinned: settings.pinnedExtensions.includes(extension.id),
      popupUrl,
      websiteUrl: homepage || '',
      icon,
    };
  });
}

function pinnedExtensionSnapshots() {
  const snapshots = extensionSnapshots();
  return settings.pinnedExtensions
    .map((id) => snapshots.find((extension) => extension.id === id))
    .filter(Boolean);
}

ipcMain.handle('extensions:list', async (event) => {
  if (!isExtensionManagerSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  await extensionLoadPromises.get(session.defaultSession);
  return { ok: true, theme: settings.theme, extensions: extensionSnapshots() };
});

ipcMain.handle('extensions:pin', async (event, extensionId, pinned) => {
  if (!isExtensionManagerSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  await extensionLoadPromises.get(session.defaultSession);
  if (typeof extensionId !== 'string' || typeof pinned !== 'boolean'
    || !session.defaultSession.extensions.getAllExtensions().some((extension) => extension.id === extensionId)) {
    return { ok: false, error: 'That extension is no longer available.' };
  }
  const previous = settings.pinnedExtensions;
  settings.pinnedExtensions = pinned
    ? [...new Set([...previous, extensionId])]
    : previous.filter((id) => id !== extensionId);
  if (!saveSettings()) {
    settings.pinnedExtensions = previous;
    return { ok: false, error: 'Could not save pinned extensions.' };
  }
  publishPinnedExtensions();
  return { ok: true };
});

function openExtensionDestination(w, extensionId, destination) {
  if (!w || w.win.isDestroyed()) return { ok: false, error: 'No Wumbu window is available.' };
  const extension = extensionSnapshots().find((item) => item.id === extensionId);
  if (!extension) return { ok: false, error: 'Extension is no longer loaded.' };
  const url = destination === 'popup' ? extension.popupUrl : extension.websiteUrl;
  if (!url) return { ok: false, error: destination === 'popup' ? 'This extension has no popup.' : 'This extension has no website.' };
  createTab(w, url, true);
  w.win.focus();
  return { ok: true };
}

ipcMain.handle('extensions:open-popup', (event, extensionId) => {
  if (!isExtensionManagerSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  return openExtensionDestination(extensionWindowOwner, extensionId, 'popup');
});

ipcMain.handle('extensions:open-website', (event, extensionId) => {
  if (!isExtensionManagerSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  return openExtensionDestination(extensionWindowOwner, extensionId, 'website');
});

ipcMain.handle('startpage:extensions-list', async (event) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  await extensionLoadPromises.get(session.defaultSession);
  return { ok: true, extensions: pinnedExtensionSnapshots() };
});

ipcMain.handle('startpage:open-pinned-extension', async (event, extensionId) => {
  if (!isStartPageSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  await extensionLoadPromises.get(session.defaultSession);
  if (!settings.pinnedExtensions.includes(extensionId)) return { ok: false, error: 'That extension is not pinned.' };
  const owner = [...windows].find((browserWindow) => browserWindow.tabs.some((tab) => tab.view?.webContents === event.sender));
  if (!owner) return { ok: false, error: 'No Wumbu window is available.' };
  const extension = extensionSnapshots().find((item) => item.id === extensionId);
  if (!extension) return { ok: false, error: 'Extension is no longer loaded.' };
  return openExtensionDestination(owner, extensionId, extension.popupUrl ? 'popup' : 'website');
});

ipcMain.handle('settings:save', async (event, updates = {}) => {
  if (!isSettingsSender(event.sender)) return { ok: false };
  const previous = { ...settings };
  if (Object.hasOwn(updates, 'language')) {
    if (!Object.hasOwn(LocaleManager.SUPPORTED_LANGUAGES, updates.language)) {
      return { ok: false, saved: false, error: 'Choose a supported interface language.' };
    }
    if (updates.language !== 'en' && updates.language !== settings.language) {
      try {
        await loadLocalePack(updates.language);
      } catch (error) {
        return { ok: false, saved: false, error: `Could not download the selected language pack: ${error.message}` };
      }
    }
  }
  let startPageBackgroundImage = settings.startPageBackgroundImage;
  const validBackgroundColor = typeof updates.startPageBackgroundColor === 'string'
    && /^#[\da-f]{6}$/i.test(updates.startPageBackgroundColor);
  for (const key of UiCustomization.COLOR_KEYS) {
    if (Object.hasOwn(updates, key) && !UiCustomization.isColor(updates[key])) {
      return { ok: false, saved: false, error: 'Choose a valid six-digit UI color.' };
    }
  }
  if (Object.hasOwn(updates, 'uiScale')
      && (!Number.isInteger(updates.uiScale) || updates.uiScale < 80 || updates.uiScale > 120)) {
    return { ok: false, saved: false, error: 'Choose a UI size from 80% to 120%.' };
  }
  const customCss = Object.hasOwn(updates, 'customUiCss')
    ? UiCustomization.validateCustomCss(updates.customUiCss) : null;
  if (customCss && !customCss.ok) return { ok: false, saved: false, error: customCss.error };
  const customHtml = Object.hasOwn(updates, 'customUiHtml')
    ? UiCustomization.validateCustomHtml(updates.customUiHtml) : null;
  if (customHtml && !customHtml.ok) return { ok: false, saved: false, error: customHtml.error };
  const customJs = Object.hasOwn(updates, 'customUiJs')
    ? UiCustomization.validateCustomJs(updates.customUiJs) : null;
  if (customJs && !customJs.ok) return { ok: false, saved: false, error: customJs.error };
  let visibleToolbarButtons = settings.visibleToolbarButtons;
  if (Object.hasOwn(updates, 'startPageBackground')
      && !START_PAGE_BACKGROUNDS.has(updates.startPageBackground)) {
    return { ok: false, saved: false, error: 'Choose a supported Start Page background.' };
  }
  if (Object.hasOwn(updates, 'startPageTrendRegion')
      && !START_PAGE_TREND_REGIONS.has(updates.startPageTrendRegion)) {
    return { ok: false, saved: false, error: 'Choose a supported Start Page trends region.' };
  }
  if (Object.hasOwn(updates, 'startPageBackgroundColor')
      && !validBackgroundColor) {
    return { ok: false, saved: false, error: 'Choose a valid six-digit background color.' };
  }
  if (Object.hasOwn(updates, 'startPageBackgroundImage')) {
    if (typeof updates.startPageBackgroundImage !== 'string' || updates.startPageBackgroundImage.length > 4096) {
      return { ok: false, saved: false, error: 'Choose a supported background image.' };
    }
    if (!updates.startPageBackgroundImage) {
      startPageBackgroundImage = '';
    } else {
      startPageBackgroundImage = path.resolve(updates.startPageBackgroundImage);
      if (!START_PAGE_IMAGE_EXTENSIONS.has(path.extname(startPageBackgroundImage).toLowerCase())) {
        return { ok: false, saved: false, error: 'Choose a PNG, JPEG, WebP, or GIF image.' };
      }
      let isFile = false;
      try { isFile = fs.statSync(startPageBackgroundImage).isFile(); } catch (_) { /* report a missing file below */ }
      if (!isFile) return { ok: false, saved: false, error: 'The selected background image is no longer available.' };
    }
  }
  for (const [key, min, max] of [
    ['startPageImageWidth', 10, 300],
    ['startPageImageHeight', 10, 300],
    ['startPageImageZoom', 50, 200],
    ['glassTransparency', 0, 100],
    ['glassDistortion', 0, 100],
  ]) {
    if (Object.hasOwn(updates, key)
      && (!Number.isInteger(updates[key]) || updates[key] < min || updates[key] > max)) {
      return { ok: false, saved: false, error: `Choose a value from ${min} to ${max} for ${key}.` };
    }
  }
  if (Object.hasOwn(updates, 'visibleToolbarButtons')
      && (!Array.isArray(updates.visibleToolbarButtons)
        || updates.visibleToolbarButtons.some((id) => !TOOLBAR_BUTTONS.has(id)))) {
    return { ok: false, saved: false, error: 'The selected toolbar buttons are invalid.' };
  }
  if (Object.hasOwn(updates, 'sitePermissions') && !validSitePermissions(updates.sitePermissions)) {
    return { ok: false, saved: false, error: 'The site permission rules are invalid.' };
  }
  if (updates.aiAssistantEnabled === true) {
    try {
      if (!await readAiAssistantConfig()) {
        return { ok: false, saved: false, error: 'Configure an AI provider before enabling AI Assistant.' };
      }
    } catch (error) {
      return { ok: false, saved: false, error: error.message };
    }
  }
  if (Object.hasOwn(updates, 'visibleToolbarButtons')) {
    visibleToolbarButtons = [...new Set(updates.visibleToolbarButtons)];
  }
  if (Object.hasOwn(updates, 'startupTabs')) {
    if (!Array.isArray(updates.startupTabs)) {
      return { ok: false, saved: false, error: 'Startup tabs must be a list of website addresses.' };
    }
    const startupTabs = normalizeStartupTabs(updates.startupTabs);
    if (startupTabs.length !== updates.startupTabs.length) {
      return { ok: false, saved: false, error: 'Remove invalid or duplicate startup addresses before saving.' };
    }
    settings.startupTabs = startupTabs;
  }
  if (Object.hasOwn(updates, 'startPageBackground')) settings.startPageBackground = updates.startPageBackground;
  if (Object.hasOwn(updates, 'startPageBackgroundColor')) {
    settings.startPageBackgroundColor = updates.startPageBackgroundColor.toLowerCase();
  }
  if (Object.hasOwn(updates, 'startPageBackgroundImage')) settings.startPageBackgroundImage = startPageBackgroundImage;
  if (Object.hasOwn(updates, 'startPageTrendRegion')) settings.startPageTrendRegion = updates.startPageTrendRegion;
  if (Object.hasOwn(updates, 'language')) settings.language = updates.language;
  for (const key of UiCustomization.COLOR_KEYS) {
    if (Object.hasOwn(updates, key)) settings[key] = updates[key].toLowerCase();
  }
  if (Object.hasOwn(updates, 'uiScale')) settings.uiScale = updates.uiScale;
  if (customCss) settings.customUiCss = customCss.value;
  if (customHtml) settings.customUiHtml = customHtml.value;
  if (customJs) settings.customUiJs = customJs.value;
  if (Object.hasOwn(updates, 'sitePermissions')) settings.sitePermissions = normalizeSitePermissions(updates.sitePermissions);
  for (const key of ['startPageImageWidth', 'startPageImageHeight', 'startPageImageZoom', 'glassTransparency', 'glassDistortion']) {
    if (Object.hasOwn(updates, key)) settings[key] = updates[key];
  }
  settings.visibleToolbarButtons = visibleToolbarButtons;
  if (['system', 'light', 'dark'].includes(updates.theme)) settings.theme = updates.theme;
  if (Object.hasOwn(SEARCH_ENGINES, updates.searchEngine)) settings.searchEngine = updates.searchEngine;
  for (const key of ['javascriptEnabled', 'adBlockEnabled', 'cookiesEnabled', 'notificationsEnabled', 'locationEnabled', 'cameraEnabled', 'microphoneEnabled', 'passwordSavePromptsEnabled', 'cacheEnabled', 'extensionWebRequestCompatibilityMode', 'webAssemblyEnabled', 'hardwareAcceleration', 'suppressUpdateNotices', 'sendPrivacyHeaders', 'developerToolsEnabled', 'downloadSafetyScanEnabled', 'liquidGlass', 'sessionRestorePromptEnabled', 'aiAssistantEnabled', 'widevineEnabled', 'simpleMode', 'startPageNewsEnabled', 'startPageTrendsEnabled', 'musicPopupEnabled', 'popupsEnabled']) {
    if (typeof updates[key] === 'boolean') settings[key] = updates[key];
  }
  if (['auto', 2, 4, 6, 8].includes(updates.memoryBudgetGB)) settings.memoryBudgetGB = updates.memoryBudgetGB;
  if (['balanced', 'conserve'].includes(updates.backgroundPolicy)) settings.backgroundPolicy = updates.backgroundPolicy;
  if ([0, 5, 10, 20, 30].includes(updates.backgroundSuspendMinutes)) settings.backgroundSuspendMinutes = updates.backgroundSuspendMinutes;
  const saved = saveSettings();
  if (!saved) {
    settings = previous;
    return { ok: false, saved: false };
  }
  const startupTabsChanged = JSON.stringify(previous.startupTabs || []) !== JSON.stringify(settings.startupTabs);

  const reloadTabs = previous.javascriptEnabled !== settings.javascriptEnabled;
  if (previous.uiScale !== settings.uiScale) windows.forEach(layout);
  if (supportsAcrylicMaterial && previous.liquidGlass !== settings.liquidGlass) {
    for (const browserWindow of windows) {
      if (browserWindow.win.isDestroyed()) continue;
      browserWindow.win.setBackgroundMaterial(settings.liquidGlass ? 'acrylic' : 'none');
    }
  }
  if (previous.theme !== settings.theme || previous.liquidGlass !== settings.liquidGlass) {
    for (const browserWindow of windows) {
      if (!browserWindow.win.isDestroyed()) {
        browserWindow.win.setBackgroundColor(browserWindowBackgroundColor(browserWindow.isPrivate));
      }
    }
    if (settingsWindow && !settingsWindow.isDestroyed()) {
      settingsWindow.setBackgroundColor(popupBackgroundColor());
    }
    for (const assistant of aiAssistantWindows.values()) {
      if (!assistant.isDestroyed()) assistant.setBackgroundColor(popupBackgroundColor());
    }
    for (const reader of readerWindows.values()) {
      if (!reader.isDestroyed()) reader.setBackgroundColor(popupBackgroundColor());
    }
  }
  if (previous.adBlockEnabled && !settings.adBlockEnabled) {
    clearBlockedRequestStats();
  }
  if (reloadTabs) {
    windows.forEach((browserWindow) => browserWindow.tabs.slice().forEach((tab) => {
      reloadTabWithSettings(browserWindow, tab);
    }));
  } else if (previous.theme !== settings.theme
      || previous.searchEngine !== settings.searchEngine
      || previous.startPageBackground !== settings.startPageBackground
      || previous.startPageBackgroundColor !== settings.startPageBackgroundColor
      || previous.startPageBackgroundImage !== settings.startPageBackgroundImage
      || previous.startPageImageWidth !== settings.startPageImageWidth
      || previous.startPageImageHeight !== settings.startPageImageHeight
      || previous.startPageImageZoom !== settings.startPageImageZoom
      || previous.startPageNewsEnabled !== settings.startPageNewsEnabled
      || previous.startPageTrendsEnabled !== settings.startPageTrendsEnabled
      || previous.startPageTrendRegion !== settings.startPageTrendRegion
      || previous.language !== settings.language
      || previous.liquidGlass !== settings.liquidGlass
      || previous.glassTransparency !== settings.glassTransparency
      || previous.glassDistortion !== settings.glassDistortion
      || previous.uiBarColor !== settings.uiBarColor
      || previous.uiSurfaceColor !== settings.uiSurfaceColor
      || previous.uiTextColor !== settings.uiTextColor
      || previous.uiMutedColor !== settings.uiMutedColor
      || previous.uiAccentColor !== settings.uiAccentColor
      || previous.uiBorderColor !== settings.uiBorderColor
      || previous.uiScale !== settings.uiScale
      || previous.customUiCss !== settings.customUiCss
      || previous.customUiHtml !== settings.customUiHtml
      || previous.customUiJs !== settings.customUiJs
      || previous.simpleMode !== settings.simpleMode) {
    windows.forEach((browserWindow) => browserWindow.tabs.forEach((tab) => {
      if (tab.isStartPage && !tab.hibernated && tab.view) loadTabURL(tab, HOME_PAGE);
    }));
  }
  if (previous.musicPopupEnabled !== settings.musicPopupEnabled) {
    for (const browserWindow of windows) {
      browserWindow.tabs.forEach((tab) => {
        if (tab.view && !tab.view.webContents.isDestroyed()) {
          tab.view.webContents.send('page-media:monitor', settings.musicPopupEnabled);
        }
        if (!settings.musicPopupEnabled) tab.mediaVisualizerEnabled = false;
      });
      if (!settings.musicPopupEnabled) mediaWindows.get(browserWindow)?.close();
    }
  }
  windows.forEach(push);
  const extensionRequestModeChanged = previous.extensionWebRequestCompatibilityMode
    !== settings.extensionWebRequestCompatibilityMode;
  return {
    ok: saved,
    saved,
    widevineChanged: previous.widevineEnabled !== settings.widevineEnabled,
    startupTabsChanged,
    extensionRequestModeChanged,
    restartRequired: previous.webAssemblyEnabled !== settings.webAssemblyEnabled
      || previous.hardwareAcceleration !== settings.hardwareAcceleration
      || previous.cacheEnabled !== settings.cacheEnabled
      || previous.widevineEnabled !== settings.widevineEnabled
      || previous.language !== settings.language
      || extensionRequestModeChanged,
    websiteLanguageChanged: previous.language !== settings.language,
  };
});

ipcMain.handle('performance:sample', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false };
  return {
    ok: true,
    ...performanceSnapshot(),
    targetGB: settings.memoryBudgetGB === 'auto' ? recommendedPerformance().memoryBudgetGB : settings.memoryBudgetGB,
  };
});

ipcMain.handle('performance:recommend', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  return { ok: true, recommendation: recommendedPerformance() };
});

ipcMain.handle('settings:set-default-browser', async (event) => {
  if (!isSettingsSender(event.sender) || process.platform !== 'win32') return { ok: false };
  setDefaultWebProtocols();
  await shell.openExternal('ms-settings:defaultapps');
  return { ok: true };
});

ipcMain.handle('settings:clear-data', async (event, kind) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  try {
    if (kind === 'cookies') await session.defaultSession.clearStorageData({ storages: ['cookies'] });
    else if (kind === 'cache') await session.defaultSession.clearCache();
    else return { ok: false, error: 'Unknown browser data type.' };
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('settings:clear-site-data', async (event, value) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const origin = normalizePermissionOrigin(value);
  if (!origin || origin !== value) return { ok: false, error: 'Enter an exact HTTP or HTTPS website origin.' };
  try {
    await session.defaultSession.clearStorageData({
      origin,
      storages: ['cookies', 'localstorage', 'indexdb', 'websql', 'serviceworkers', 'cachestorage', 'filesystem'],
    });
    return { ok: true, origin };
  } catch (error) {
    return { ok: false, error: `Could not clear site data: ${error.message}` };
  }
});

ipcMain.handle('updates:check', (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  return checkForUpdates();
});

ipcMain.handle('extensions:load-unpacked', async (event) => {
  if (!isExtensionManagerSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const owner = BrowserWindow.fromWebContents(event.sender);
  const selection = await dialog.showOpenDialog(owner, {
    title: 'Select an unpacked extension folder',
    properties: ['openDirectory'],
  });
  if (selection.canceled || !selection.filePaths[0]) return { ok: false, canceled: true };
  const directory = path.resolve(selection.filePaths[0]);
  try {
    const manifest = JSON.parse(fs.readFileSync(path.join(directory, 'manifest.json'), 'utf8'));
    if (!manifest.name || !manifest.version) return { ok: false, error: 'The selected folder has no valid extension manifest.' };
    const existing = session.defaultSession.extensions.getAllExtensions().find((extension) => path.resolve(extension.path) === directory);
    if (existing) return { ok: true, extension: { id: existing.id, name: existing.name, version: existing.version } };
    const extension = await loadExtension(session.defaultSession, directory);
    const previousDirectories = settings.extraExtensions;
    settings.extraExtensions = [...new Set([...settings.extraExtensions, directory])];
    if (!saveSettings()) {
      settings.extraExtensions = previousDirectories;
      session.defaultSession.extensions.removeExtension(extension.id);
      return { ok: false, error: 'The extension loaded but its folder could not be saved.' };
    }
    userExtensionIds.get(session.defaultSession)?.set(directory, extension.id);
    publishPinnedExtensions();
    return { ok: true, extension: { id: extension.id, name: extension.name, version: extension.version } };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

async function installCrxFile(filePath) {
  try {
    const { zipOffset, hash } = await inspectCrxFile(filePath);
    const directory = path.join(CRX_EXTENSION_ROOT, hash);
    const alreadyConfigured = settings.extraExtensions.some((stored) => path.resolve(stored) === directory);
    const existing = session.defaultSession.extensions.getAllExtensions()
      .find((extension) => path.resolve(extension.path) === directory);
    if (existing) {
      return { ok: true, extension: { id: existing.id, name: existing.name, version: existing.version } };
    }

    await fs.promises.mkdir(CRX_EXTENSION_ROOT, { recursive: true });
    const stagingDirectory = fs.mkdtempSync(path.join(CRX_EXTENSION_ROOT, '.install-'));
    let extension;
    try {
      const extractedDirectory = await extractCrxFile(filePath, zipOffset, stagingDirectory);

      const manifestPath = path.join(extractedDirectory, 'manifest.json');
      const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
      if (!manifest.name || !manifest.version) {
        throw new Error('The CRX package has no valid extension manifest.');
      }

      if (fs.existsSync(directory)) fs.rmSync(directory, { recursive: true, force: true });
      fs.renameSync(extractedDirectory, directory);
      extension = await loadExtension(session.defaultSession, directory);
      const previousDirectories = settings.extraExtensions;
      settings.extraExtensions = [...new Set([...previousDirectories, directory])];
      if (!saveSettings()) {
        settings.extraExtensions = previousDirectories;
        session.defaultSession.extensions.removeExtension(extension.id);
        extension = null;
        throw new Error('The extension loaded but its installation could not be saved.');
      }
      userExtensionIds.get(session.defaultSession)?.set(directory, extension.id);
      publishPinnedExtensions();
      return { ok: true, extension: { id: extension.id, name: extension.name, version: extension.version } };
    } catch (error) {
      if (extension) session.defaultSession.extensions.removeExtension(extension.id);
      if (!alreadyConfigured && fs.existsSync(directory)) {
        fs.rmSync(directory, { recursive: true, force: true });
      }
      throw error;
    } finally {
      fs.rmSync(stagingDirectory, { recursive: true, force: true });
    }
  } catch (error) {
    console.error('Could not install CRX extension:', error);
    return { ok: false, error: error.message || 'Could not install CRX extension.' };
  }
}

ipcMain.handle('extensions:install-crx', async (event) => {
  if (!isExtensionManagerSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const owner = BrowserWindow.fromWebContents(event.sender);
  const selection = await dialog.showOpenDialog(owner, {
    title: 'Select a Chrome extension package',
    properties: ['openFile'],
    filters: [{ name: 'Chrome extension package', extensions: ['crx'] }],
  });
  if (selection.canceled || !selection.filePaths[0]) return { ok: false, canceled: true };
  return installCrxFile(selection.filePaths[0]);
});

ipcMain.handle('extensions:remove', (event, extensionId) => {
  if (!isExtensionManagerSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const extensions = session.defaultSession.extensions;
  const extension = extensions.getAllExtensions().find((item) => item.id === extensionId);
  if (!extension) return { ok: false, error: 'Extension is no longer loaded.' };
  const directory = path.resolve(extension.path);
  const crxDirectory = path.resolve(CRX_EXTENSION_ROOT);
  const crxRelativePath = path.relative(crxDirectory, directory);
  const isManagedCrxDirectory = /^[a-f0-9]{64}$/i.test(crxRelativePath);
  const previousDirectories = settings.extraExtensions;
  const previousPinned = settings.pinnedExtensions;
  settings.extraExtensions = previousDirectories.filter((item) => path.resolve(item) !== directory);
  settings.pinnedExtensions = previousPinned.filter((id) => id !== extension.id);
  if (!saveSettings()) {
    settings.extraExtensions = previousDirectories;
    settings.pinnedExtensions = previousPinned;
    return { ok: false, error: 'Could not save extension settings.' };
  }
  extensions.removeExtension(extension.id);
  userExtensionIds.get(session.defaultSession)?.delete(directory);
  if (isManagedCrxDirectory) {
    try {
      fs.rmSync(directory, { recursive: true, force: true });
    } catch (err) {
      console.warn('Installed CRX files could not be removed:', err && err.message);
    }
  }
  publishPinnedExtensions();
  return { ok: true };
});

ipcMain.handle('extensions:open-store', (event) => {
  if (!isExtensionManagerSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  return openExtensionStore(extensionWindowOwner)
    ? { ok: true }
    : { ok: false, error: 'No Wumbu window is available.' };
});

ipcMain.handle('passwords:list', async (event) => {
  if (!isSettingsSender(event.sender)) return [];
  try {
    return (await readPasswordVault()).map(({ id, name, url, username }) => ({ id, name, url, username }));
  } catch (err) {
    return { error: err.message };
  }
});

ipcMain.handle('passwords:import', async (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  if (!await isVaultEncryptionAvailable()) return { ok: false, error: 'OS-backed encryption is unavailable. Set up a system keychain/keyring to use the password vault.' };
  const owner = BrowserWindow.fromWebContents(event.sender);
  const selection = await dialog.showOpenDialog(owner, {
    title: 'Import passwords',
    properties: ['openFile'],
    filters: [{ name: 'CSV password export', extensions: ['csv'] }],
  });
  if (selection.canceled || !selection.filePaths[0]) return { ok: false, canceled: true };
  try {
    const imported = parseCSV(fs.readFileSync(selection.filePaths[0], 'utf8'));
    if (!imported.length) return { ok: false, error: 'No supported password rows were found in that CSV.' };
    const existing = await readPasswordVault();
    const keys = new Set(existing.map((entry) => `${entry.url}\n${entry.username}`));
    const additions = imported.filter((entry) => !keys.has(`${entry.url}\n${entry.username}`));
    await writePasswordVault([...existing, ...additions]);
    return { ok: true, imported: additions.length, skipped: imported.length - additions.length };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('bookmarks:import', async (event) => {
  if (!isSettingsSender(event.sender)) return { ok: false, error: 'Not allowed.' };
  const owner = BrowserWindow.fromWebContents(event.sender);
  const selection = await dialog.showOpenDialog(owner, {
    title: 'Import browser bookmarks',
    properties: ['openFile'],
    filters: [{ name: 'HTML bookmark export', extensions: ['html', 'htm'] }],
  });
  if (selection.canceled || !selection.filePaths[0]) return { ok: false, canceled: true };
  try {
    const filePath = selection.filePaths[0];
    if (fs.statSync(filePath).size > MAX_BOOKMARK_IMPORT_BYTES) {
      throw new Error('The bookmark export is too large.');
    }
    const imported = parseBookmarksHtml(fs.readFileSync(filePath, 'utf8'));
    if (!imported.length) {
      return { ok: false, error: 'No supported HTTP or HTTPS bookmarks were found in that HTML file.' };
    }
    const existingUrls = new Set(bookmarks.map((bookmark) => bookmark.url));
    const additions = imported.filter((bookmark) => !existingUrls.has(bookmark.url));
    if (bookmarks.length + additions.length > MAX_BOOKMARKS) {
      throw new Error('Wumbu supports up to 50,000 saved bookmarks.');
    }
    if (!additions.length) return { ok: true, imported: 0, skipped: imported.length };
    const previous = bookmarks;
    bookmarks = [...additions, ...bookmarks];
    if (!saveBookmarks()) {
      bookmarks = previous;
      throw new Error('Could not save imported bookmarks.');
    }
    windows.forEach(push);
    return { ok: true, imported: additions.length, skipped: imported.length - additions.length };
  } catch (error) {
    console.error('Could not import browser bookmarks:', error.message);
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('passwords:add', async (event, entry = {}) => {
  if (!isSettingsSender(event.sender)) return { ok: false };
  const url = String(entry.url || '').trim().slice(0, 2048);
  const username = String(entry.username || '').trim().slice(0, 512);
  const password = String(entry.password || '').slice(0, 4096);
  if (!url || !username || !password) return { ok: false, error: 'Website, username, and password are required.' };
  let canonicalURL;
  try {
    canonicalURL = new URL(url);
    if (!loginOrigin(canonicalURL.href) || canonicalURL.username || canonicalURL.password) throw new Error();
  } catch (_) {
    return { ok: false, error: 'Enter a secure HTTPS website URL (or localhost for development).' };
  }
  try {
    const entries = await readPasswordVault();
    const origin = loginOrigin(canonicalURL.href);
    const existing = entries.find((saved) => saved.username === username && loginOrigin(saved.url) === origin);
    if (existing) {
      existing.url = canonicalURL.href;
      existing.password = password;
    } else {
      entries.push({ id: crypto.randomUUID(), name: '', url: canonicalURL.href, username, password });
    }
    await writePasswordVault(entries);
    return { ok: true, updated: !!existing };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('passwords:copy', async (event, id) => {
  if (!isSettingsSender(event.sender)) return { ok: false };
  try {
    const entry = (await readPasswordVault()).find((item) => item.id === id);
    if (!entry) return { ok: false };
    clipboard.writeText(entry.password);
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.handle('passwords:delete', async (event, id) => {
  if (!isSettingsSender(event.sender)) return { ok: false };
  try {
    await writePasswordVault((await readPasswordVault()).filter((entry) => entry.id !== id));
    return { ok: true };
  } catch (err) {
    return { ok: false, error: err.message };
  }
});

ipcMain.on('page-media:state', (event, value = {}) => {
  const record = mediaTabForSender(event.sender);
  if (!record || !settings.musicPopupEnabled) return;
  const { owner, tab } = record;
  const hasMedia = value.hasMedia === true;
  tab.mediaInfo = hasMedia ? {
    hasMedia: true,
    playing: value.playing === true,
    hasVideo: value.hasVideo === true,
    title: typeof value.title === 'string' ? value.title.slice(0, 180) : '',
    artist: typeof value.artist === 'string' ? value.artist.slice(0, 120) : '',
    album: typeof value.album === 'string' ? value.album.slice(0, 120) : '',
    playlist: Array.isArray(value.playlist)
      ? value.playlist.slice(0, 12).flatMap((entry) => {
        if (!entry || typeof entry.title !== 'string' || typeof entry.url !== 'string') return [];
        try {
          const url = new URL(entry.url);
          if (url.protocol !== 'https:' || url.hostname !== 'open.spotify.com'
            || !/^\/track\/[a-zA-Z0-9]+\/?$/.test(url.pathname)) return [];
          return [{ title: entry.title.slice(0, 120), url: url.href }];
        } catch (_) {
          return [];
        }
      })
      : [],
    source: (() => {
      try { return new URL(tab.url).hostname.slice(0, 253); } catch (_) { return ''; }
    })(),
  } : null;
  if (activeTab(owner) === tab) push(owner);
});

ipcMain.on('page-media:spectrum', (event, values) => {
  const record = mediaTabForSender(event.sender);
  if (!record || !settings.musicPopupEnabled || activeTab(record.owner) !== record.tab
      || !Array.isArray(values) || values.length !== 16
      || values.some((value) => !Number.isInteger(value) || value < 0 || value > 100)) return;
  const win = mediaWindows.get(record.owner);
  if (win && !win.isDestroyed()) win.webContents.send('media-popup:spectrum', values);
});

ipcMain.on('page-media:spectrum-status', (event, value) => {
  const record = mediaTabForSender(event.sender);
  if (!record || !settings.musicPopupEnabled || activeTab(record.owner) !== record.tab
      || typeof value !== 'string') return;
  const win = mediaWindows.get(record.owner);
  if (win && !win.isDestroyed()) win.webContents.send('media-popup:status', value.slice(0, 200));
});

ipcMain.handle('media-popup:state', (event) => {
  const owner = mediaOwnerForSender(event.sender);
  const tab = owner && activeTab(owner);
  return {
    media: settings.musicPopupEnabled && tab?.mediaInfo?.hasMedia ? tab.mediaInfo : null,
    musicPopupEnabled: settings.musicPopupEnabled,
    language: settings.language,
  };
});

ipcMain.handle('media-popup:control', async (event, action, payload) => {
  const owner = mediaOwnerForSender(event.sender);
  const tab = owner && activeTab(owner);
  if (!owner || !settings.musicPopupEnabled || !tab?.view
      || !['toggle', 'previous', 'next', 'picture-in-picture', 'play-track'].includes(action)) {
    return { ok: false, error: 'Media controls are not available for this tab.' };
  }
  if (action === 'play-track') {
    let trackURL;
    try {
      trackURL = new URL(payload?.url);
      if (new URL(tab.url).hostname !== 'open.spotify.com'
        || trackURL.protocol !== 'https:' || trackURL.hostname !== 'open.spotify.com'
        || !/^\/track\/[a-zA-Z0-9]+\/?$/.test(trackURL.pathname)
        || !tab.mediaInfo?.playlist?.some((item) => item.url === trackURL.href)) {
        throw new Error('That Spotify track is not in the active playlist.');
      }
    } catch (error) {
      return { ok: false, error: error.message || 'Choose a supported Spotify playlist track.' };
    }
    const script = `(() => { const target = ${JSON.stringify(trackURL.href)}; const link = [...document.querySelectorAll('a[href]')].find((item) => item.href === target); if (!link) throw new Error('The track is no longer visible on this page.'); link.click(); return true; })()`;
    try {
      await tab.view.webContents.executeJavaScript(script, true);
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error.message || 'Could not select that Spotify track.' };
    }
  }
  if (action === 'picture-in-picture' && !tab.mediaInfo?.hasVideo) {
    return { ok: false, error: 'This tab has no video available for picture-in-picture.' };
  }
  const command = action === 'toggle'
    ? `(() => { const items = [...document.querySelectorAll('audio,video')]; const media = items.find((item) => !item.paused && !item.ended) || items[0]; if (!media) throw new Error('No media element is available.'); return media.paused || media.ended ? media.play() : (media.pause(), true); })()`
    : action === 'picture-in-picture'
      ? `(async () => { const video = [...document.querySelectorAll('video')].find((item) => !item.paused && !item.ended) || document.querySelector('video'); if (!video || !document.pictureInPictureEnabled) throw new Error('Picture-in-picture is not available for this page.'); if (document.pictureInPictureElement) await document.exitPictureInPicture(); else await video.requestPictureInPicture(); return true; })()`
      : `(() => { const forward = ${action === 'next'}; const pattern = forward ? /skip.?forward|next track|next song/i : /skip.?back|previous track|previous song/i; const control = [...document.querySelectorAll('button,[role="button"]')].find((button) => pattern.test([button.getAttribute('aria-label'), button.getAttribute('title'), button.getAttribute('data-testid')].filter(Boolean).join(' '))); if (control) { control.click(); return true; } const media = [...document.querySelectorAll('audio,video')].find((item) => !item.paused && !item.ended) || document.querySelector('audio,video'); if (!media) throw new Error('No media element is available.'); media.currentTime = forward ? media.duration : 0; return true; })()`;
  try {
    const success = await tab.view.webContents.executeJavaScript(command, true);
    if (success === false) return { ok: false, error: 'The page did not accept the media command.' };
    return { ok: true };
  } catch (error) {
    return { ok: false, error: error.message || 'The page rejected the media command.' };
  }
});

ipcMain.handle('media-popup:visualizer', (event, enabled) => {
  const owner = mediaOwnerForSender(event.sender);
  const tab = owner && activeTab(owner);
  if (!owner || !settings.musicPopupEnabled || typeof enabled !== 'boolean' || !tab?.view
      || (enabled && !tab.mediaInfo?.playing)) {
    return { ok: false, error: 'Soundwave controls are not available for this tab.' };
  }
  tab.mediaVisualizerEnabled = enabled;
  tab.view.webContents.send('page-media:visualizer', enabled);
  return { ok: true };
});

// ---------- IPC from the toolbar UI ----------
ipcMain.on('browser:trusted-click', (event, clickedURL) => {
  const isBrowserTab = [...windows].some((browserWindow) => (
    browserWindow.tabs.some((tab) => tab.view?.webContents === event.sender)
  ));
  if (!isBrowserTab || typeof clickedURL !== 'string') return;
  let url = '';
  if (clickedURL) {
    try {
      const parsed = new URL(clickedURL);
      if (['http:', 'https:'].includes(parsed.protocol) && !parsed.username && !parsed.password) {
        url = parsed.href;
      }
    } catch (_) { /* non-web link */ }
  }
  trustedClickTargets.set(event.sender, { at: Date.now(), url });
});

ipcMain.on('login-field-focus', (event, bounds) => {
  for (const w of windows) {
    const tab = w.tabs.find((item) => item.view.webContents === event.sender);
    if (tab && activeTab(w) === tab) {
      showLoginPasswordMenu(w, tab, bounds).catch((error) => {
        console.error('Could not show password suggestions:', error.message);
      });
      return;
    }
  }
});

ipcMain.on('login-form-submit', (event, submitted = {}) => {
  if (pendingPasswordPrompts.has(event.sender) || typeof submitted.url !== 'string'
      || typeof submitted.username !== 'string' || typeof submitted.password !== 'string'
      || submitted.username.length > 512 || submitted.password.length > 4096
      || !submitted.username.trim() || !submitted.password) return;
  let submittedURL;
  try {
    submittedURL = new URL(submitted.url);
  } catch (_) {
    return;
  }
  if (!['https:', 'http:'].includes(submittedURL.protocol)
      || (submittedURL.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(submittedURL.hostname.toLowerCase()))) return;

  for (const w of windows) {
    const tab = w.tabs.find((item) => item.view?.webContents === event.sender);
    if (!tab || activeTab(w) !== tab || privateContext(w, tab) || !settings.passwordSavePromptsEnabled) continue;
    let activeURL;
    try { activeURL = new URL(tab.url); } catch (_) { return; }
    if (activeURL.origin !== submittedURL.origin) return;
    const credentials = {
      url: submittedURL.href,
      username: submitted.username.trim(),
      password: submitted.password,
    };
    pendingPasswordPrompts.add(event.sender);
    setTimeout(() => {
      offerPasswordSave(w, tab, credentials).catch((error) => {
        console.error('Could not save submitted website password:', error.message);
        if (!w.win.isDestroyed()) dialog.showErrorBox('Password not saved', 'Wumbu could not save this password.');
      }).finally(() => {
        pendingPasswordPrompts.delete(event.sender);
      });
    }, 700);
    return;
  }
});

ipcMain.on('downloads-command', (event, name, payload = {}) => {
  const entry = downloadWindows.get(event.sender.id);
  if (!entry || entry.win.isDestroyed()) return;
  handleDownloadCommand(entry.isPrivate, name, payload.id);
});

ipcMain.on('cmd', (event, name, p = {}) => {
  const w = windowFor(event.sender);
  if (!w) return;
  switch (name) {
    case 'tab:new': createTab(w, HOME_PAGE); break;
    case 'tab:new-private': createTab(w, HOME_PAGE, true, undefined, true); break;
    case 'tab:context-menu': showTabContextMenu(w, Number(p.id)); break;
    case 'tab:drop': dropTab(w, p.sourceId, p.targetId, p.groupId); break;
    case 'bookmark:toggle': toggleBookmark(w); break;
    case 'passwords:menu':
      showPasswordsMenu(w, p.x, p.y).catch((error) => {
        console.error('Could not show the password menu:', error.message);
      });
      break;
    case 'extensions:menu': showExtensionsMenu(w, p.x, p.y); break;
    case 'extensions:store': openExtensionStore(w); break;
    case 'open-downloads': openDownloads(w); break;
    case 'open-media': openMediaPopup(w); break;
    case 'download:cancel':
    case 'download:open':
    case 'download:show':
    case 'download:clear': handleDownloadCommand(privateContext(w), name.slice('download:'.length), p.id); break;
    case 'group:new-active': { const tab = activeTab(w); newGroup(w, tab && tab.id); break; }
    case 'open-settings': openSettings(w); break;
    case 'tab:select': activate(w, p.id); break;
    case 'tab:close': closeTab(w, p.id); break;
    case 'workspaces:save': w.win.webContents.send('workspace-result', saveWorkspace(w, p.name)); break;
    case 'workspaces:open': w.win.webContents.send('workspace-result', openWorkspace(w, p.id)); break;
    case 'workspaces:delete': w.win.webContents.send('workspace-result', deleteWorkspace(p.id)); break;
    case 'split:start': startSplit(w, p.tabIds); break;
    case 'split:exit': exitSplit(w); break;
    case 'split:picker': setSplitPickerOpen(w, !!p.open); break;
    case 'nav': navigate(w, p.action, p.value); break;
    case 'find:search': searchInPage(w, p.query, p.forward, p.findNext); break;
    case 'find:close': closeFindBar(w); break;
    case 'ai-assistant:open': openAiAssistant(w); break;
    case 'group:new': newGroup(w, null); break;
    case 'group:rename': renameGroup(w, p.id, p.name); break;
    case 'menu': showDotsMenu(w, p.x || 0, p.y || 0); break;
    case 'copy-link': { const t = activeTab(w); if (t) clipboard.writeText(t.url); break; }
    case 'print': { const t = activeTab(w); if (t && t.view) t.view.webContents.print(); break; }
    case 'save-page': saveWebPage(w); break;
    case 'toggle-blocker': toggleBlocker(w); break;
    case 'win':
      if (p.action === 'min') w.win.minimize();
      else if (p.action === 'max') (w.win.isMaximized() ? w.win.unmaximize() : w.win.maximize());
      else if (p.action === 'fullscreen') toggleFullscreen(w);
      else if (p.action === 'close') w.win.close();
      break;
  }
});

function sendUpdateStatus(message) {
  updateStatus = message;
  for (const win of settingsWindows) {
    if (!win.isDestroyed()) win.webContents.send('update-status', message);
  }
}

async function offerUpdate(info) {
  if (settings.suppressUpdateNotices) {
    sendUpdateStatus(`Version ${info.version} is available. Update notices are suppressed.`);
    return;
  }
  if (updatePromptOpen) return;
  updatePromptOpen = true;
  const owner = BrowserWindow.getAllWindows().find((win) => !win.isDestroyed());
  const options = {
    type: 'info',
    title: 'Wumbu update available',
    message: `Wumbu ${info.version} is available.`,
    detail: 'Would you like to download and install this update now?',
    buttons: ['Update', 'Do not update'],
    defaultId: 0,
    cancelId: 1,
    checkboxLabel: "Don't show update notices again",
    checkboxChecked: false,
  };
  try {
    const result = owner
      ? await dialog.showMessageBox(owner, options)
      : await dialog.showMessageBox(options);
    updatePromptOpen = false;
    if (result.checkboxChecked) {
      settings.suppressUpdateNotices = true;
      saveSettings();
    }
    if (result.response !== 0) {
      sendUpdateStatus(`Version ${info.version} is available.`);
      return;
    }
    sendUpdateStatus('Downloading update...');
    await autoUpdater.downloadUpdate();
  } catch (err) {
    updatePromptOpen = false;
    sendUpdateStatus(`Update download failed: ${err.message}`);
  }
}

async function offerRestart(info) {
  if (settings.suppressUpdateNotices) {
    sendUpdateStatus(`Version ${info.version} is ready and will install when Wumbu next closes.`);
    return;
  }
  const owner = BrowserWindow.getAllWindows().find((win) => !win.isDestroyed());
  const options = {
    type: 'info',
    title: 'Update ready',
    message: `Wumbu ${info.version} has finished downloading.`,
    detail: 'Restart Wumbu now to finish installing the update, or continue browsing and install when you next quit.',
    buttons: ['Restart now', 'Later'],
    defaultId: 0,
    cancelId: 1,
  };
  const result = owner
    ? await dialog.showMessageBox(owner, options)
    : await dialog.showMessageBox(options);
  if (result.response === 0) autoUpdater.quitAndInstall();
  else sendUpdateStatus(`Version ${info.version} will install when Wumbu next closes.`);
}

function checkForUpdates() {
  if (!app.isPackaged || process.platform !== 'win32' || process.env.PORTABLE_EXECUTABLE_DIR) {
    const error = 'Automatic updates are available in the installed Windows version.';
    sendUpdateStatus(error);
    return Promise.resolve({ ok: false, error });
  }
  if (updateCheckPromise) return updateCheckPromise;
  sendUpdateStatus('Checking for updates...');
  updateCheckPromise = autoUpdater.checkForUpdates()
    .then(() => ({ ok: true }))
    .catch((err) => {
      const error = `Could not check for updates: ${err.message}`;
      sendUpdateStatus(error);
      return { ok: false, error };
    })
    .finally(() => { updateCheckPromise = null; });
  return updateCheckPromise;
}

function setupAutoUpdater() {
  if (!app.isPackaged || process.platform !== 'win32' || process.env.PORTABLE_EXECUTABLE_DIR) {
    if (process.platform === 'win32') sendUpdateStatus('Automatic updates require the installed Windows version; portable builds update manually.');
    return;
  }
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('checking-for-update', () => sendUpdateStatus('Checking for updates...'));
  autoUpdater.on('update-available', (info) => { offerUpdate(info); });
  autoUpdater.on('update-not-available', (info) => sendUpdateStatus(`Wumbu ${info.version} is up to date.`));
  autoUpdater.on('download-progress', (progress) => sendUpdateStatus(`Downloading update: ${Math.floor(progress.percent)}%`));
  autoUpdater.on('update-downloaded', (info) => { offerRestart(info).catch((err) => sendUpdateStatus(err.message)); });
  autoUpdater.on('error', (err) => {
    console.warn('Update check failed:', err && err.message);
    sendUpdateStatus(`Update check failed: ${err.message}`);
  });
  checkForUpdates();
}

// Keep the shield counter fresh while pages load.
setInterval(() => {
  if (blockedRequestStore.revision !== lastBlockedRevision) windows.forEach(push);
}, 1000);

setInterval(enforcePerformanceSettings, 30000);

// ---------- app lifecycle ----------
function createStartupWindow() {
  const startupTabs = settings.startupTabs.length ? settings.startupTabs : [HOME_PAGE];
  const browserWindow = createWindow({ url: startupTabs[0] });
  for (const url of startupTabs.slice(1)) createTab(browserWindow, url, false);
  return browserWindow;
}

function restorePreviousSession(savedSession) {
  restoringSession = true;
  try {
    const browserWindow = createWindow({ url: savedSession.tabs[0].url });
    for (const tab of savedSession.tabs.slice(1)) createTab(browserWindow, tab.url, false);
    if (savedSession.activeIndex > 0) {
      activate(browserWindow, browserWindow.tabs[savedSession.activeIndex].id);
    }
    return browserWindow;
  } finally {
    restoringSession = false;
    saveSessionRecovery();
  }
}

async function initializeWidevineIfEnabled() {
  if (!settings.widevineEnabled) return;
  try {
    if (!components || typeof components.whenReady !== 'function' || !components.WIDEVINE_CDM_ID) {
      throw new Error('The active Electron build does not expose the Castlabs components API.');
    }
    await components.whenReady([components.WIDEVINE_CDM_ID]);
    widevineStatus = 'Widevine component initialized. Playback still depends on the site, platform, and license.';
  } catch (error) {
    const code = typeof error?.code === 'string' ? ` (${error.code})` : '';
    widevineStatus = `Widevine could not be initialized${code}.`;
    console.warn('Widevine component initialization failed:', error instanceof Error ? error.message : String(error));
    dialog.showErrorBox(
      'Widevine is unavailable',
      `Wumbu will continue without DRM playback. Check your connection and Castlabs component availability, then restart Wumbu.\n\n${widevineStatus}`,
    );
  }
}

async function offerSessionRecovery() {
  let savedSession;
  try {
    savedSession = SessionRecovery.readSession(sessionRecoveryFile);
  } catch (error) {
    console.warn('Could not read saved tabs for session recovery:', error.message);
    clearSessionRecovery();
    return false;
  }
  if (!savedSession) return false;

  const result = await dialog.showMessageBox({
    type: 'question',
    title: 'Restore your tabs?',
    message: 'Wumbu has tabs from your previous session.',
    detail: 'Restore them if Wumbu closed unexpectedly or you closed it by accident.',
    buttons: ['Restore Tabs', 'Start Fresh'],
    defaultId: 0,
    cancelId: 1,
    noLink: true,
  });
  if (result.response === 0) {
    restorePreviousSession(savedSession);
    return true;
  }
  clearSessionRecovery();
  return false;
}

app.whenReady().then(async () => {
  if (profileRegistryError) dialog.showErrorBox('Browser profiles unavailable', profileRegistryError);
  await initializeWidevineIfEnabled();
  if (process.platform === 'win32') {
    setDefaultWebProtocols();
  }
  const installedSite = installedSiteLaunch();
  const startupUrl = process.argv.find((arg) => /^https?:\/\//i.test(arg));
  if (installedSite) {
    createInstalledSiteWindow(installedSite.url, installedSite.name);
  } else if (startupUrl) {
    createWindow({ url: startupUrl });
  } else if (!settings.sessionRestorePromptEnabled) {
    clearSessionRecovery();
    createStartupWindow();
  } else {
    const restored = await offerSessionRecovery();
    if (!restored) createStartupWindow();
  }
  setupAutoUpdater();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createStartupWindow();
  });
});

app.on('window-all-closed', () => app.quit());
