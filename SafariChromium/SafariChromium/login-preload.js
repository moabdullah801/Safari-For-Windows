const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('startPageFavorites', {
  list: () => ipcRenderer.invoke('favorites:list'),
  add: (favorite) => ipcRenderer.invoke('favorites:add', favorite),
  remove: (url) => ipcRenderer.invoke('favorites:remove', url),
  onUpdated: (callback) => {
    ipcRenderer.on('favorites:updated', (_event, favorites) => callback(favorites));
  },
});

contextBridge.exposeInMainWorld('startPageSuggestions', {
  search: (text) => ipcRenderer.invoke('startpage:search-suggestions', text),
});

contextBridge.exposeInMainWorld('startPageFeeds', {
  load: (kind, region) => ipcRenderer.invoke('startpage:feed', kind, region),
});

contextBridge.exposeInMainWorld('startPageLocale', {
  load: () => ipcRenderer.invoke('ui:locale'),
});

contextBridge.exposeInMainWorld('startPageCustomization', {
  load: () => ipcRenderer.invoke('startpage:customization'),
});

contextBridge.exposeInMainWorld('startPageTabs', {
  openMany: (urls) => ipcRenderer.invoke('startpage:open-many-tabs', urls),
});

contextBridge.exposeInMainWorld('startPageExtensions', {
  list: () => ipcRenderer.invoke('startpage:extensions-list'),
  openPinned: (id) => ipcRenderer.invoke('startpage:open-pinned-extension', id),
  onUpdated: (callback) => {
    ipcRenderer.on('extensions:pinned-updated', (_event, extensions) => callback(extensions));
  },
});

const loginFieldSelector = [
  'input[type="password"]',
  'input[autocomplete="username"]',
  'input[autocomplete="current-password"]',
  'input[type="email"]',
  'input[name*="user" i]',
  'input[name*="login" i]',
].join(',');

document.addEventListener('click', (event) => {
  if (!event.isTrusted || event.button !== 0) return;
  const anchor = event.composedPath().find((node) => node instanceof HTMLAnchorElement && node.href);
  ipcRenderer.send('browser:trusted-click', anchor ? anchor.href : '');
}, true);

document.addEventListener('focusin', (event) => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement) || !field.matches(loginFieldSelector)) return;
  const bounds = field.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  ipcRenderer.send('login-field-focus', {
    x: Math.round(bounds.left),
    y: Math.round(bounds.bottom),
    passwordX: Math.round(bounds.left + bounds.width / 2),
    passwordY: Math.round(bounds.top + bounds.height / 2),
    isPasswordField: field.type === 'password',
  });
}, true);

document.addEventListener('submit', (event) => {
  if (!event.isTrusted || !(event.target instanceof HTMLFormElement)) return;
  const fields = [...event.target.querySelectorAll('input')];
  const visible = (field) => !field.disabled && field.getClientRects().length > 0;
  const password = fields.find((field) => field.type === 'password' && visible(field));
  if (!password || !password.value) return;
  const username = fields.find((field) => field !== password && visible(field)
    && field.matches('input[autocomplete="username"], input[type="email"], input[name*="user" i], input[name*="login" i]'));
  ipcRenderer.send('login-form-submit', {
    url: location.href,
    username: username ? username.value : '',
    password: password.value,
  });
}, true);

let mediaMonitorEnabled = false;
let mediaMonitorTimer = null;
let mediaAudioContext = null;
let mediaAnalyser = null;
let mediaSpectrumFrame = null;

function getMediaInfo() {
  const elements = [...document.querySelectorAll('audio, video')];
  const playing = elements.find((element) => !element.paused && !element.ended);
  const media = playing || elements[0];
  const metadata = navigator.mediaSession?.metadata;
  const playlist = location.hostname === 'open.spotify.com'
    ? [...document.querySelectorAll('a[href^="/track/"]')]
      .slice(0, 12)
      .map((anchor) => ({
        title: String(anchor.textContent || '').trim().slice(0, 120),
        url: anchor.href,
      }))
      .filter((entry) => entry.title)
    : [];
  return {
    hasMedia: !!media,
    playing: !!playing,
    hasVideo: elements.some((element) => element instanceof HTMLVideoElement),
    title: String(metadata?.title || document.title || '').slice(0, 180),
    artist: String(metadata?.artist || '').slice(0, 120),
    album: String(metadata?.album || '').slice(0, 120),
    source: location.hostname.slice(0, 253),
    playlist,
  };
}

function publishMediaInfo() {
  if (!mediaMonitorEnabled) return;
  ipcRenderer.send('page-media:state', getMediaInfo());
}

function stopMediaVisualization() {
  if (mediaSpectrumFrame !== null) cancelAnimationFrame(mediaSpectrumFrame);
  mediaSpectrumFrame = null;
  mediaAnalyser = null;
  if (mediaAudioContext) {
    mediaAudioContext.close().catch((error) => console.warn('Could not close the media visualizer:', error));
    mediaAudioContext = null;
  }
}

async function startMediaVisualization() {
  stopMediaVisualization();
  const media = [...document.querySelectorAll('audio, video')]
    .find((element) => !element.paused && !element.ended);
  const capture = media && (media.captureStream || media.mozCaptureStream);
  if (!capture || typeof AudioContext !== 'function') {
    ipcRenderer.send('page-media:spectrum-status', 'Audio visualization is not supported by this page.');
    return;
  }
  try {
    const stream = capture.call(media);
    if (!stream.getAudioTracks().length) throw new Error('No audio track is available.');
    mediaAudioContext = new AudioContext();
    const source = mediaAudioContext.createMediaStreamSource(stream);
    mediaAnalyser = mediaAudioContext.createAnalyser();
    mediaAnalyser.fftSize = 128;
    source.connect(mediaAnalyser);
    await mediaAudioContext.resume();
    const values = new Uint8Array(mediaAnalyser.frequencyBinCount);
    let lastSent = 0;
    const sample = (timestamp) => {
      if (!mediaAnalyser || !mediaMonitorEnabled) return;
      mediaSpectrumFrame = requestAnimationFrame(sample);
      if (timestamp - lastSent < 100) return;
      lastSent = timestamp;
      mediaAnalyser.getByteFrequencyData(values);
      const bands = Array.from({ length: 16 }, (_value, index) => {
        const start = Math.floor(index * values.length / 16);
        const end = Math.max(start + 1, Math.floor((index + 1) * values.length / 16));
        const average = values.slice(start, end).reduce((sum, value) => sum + value, 0) / (end - start);
        return Math.round(average / 255 * 100);
      });
      ipcRenderer.send('page-media:spectrum', bands);
    };
    mediaSpectrumFrame = requestAnimationFrame(sample);
    ipcRenderer.send('page-media:spectrum-status', '');
  } catch (error) {
    stopMediaVisualization();
    ipcRenderer.send('page-media:spectrum-status', error.message || 'Could not analyze this audio stream.');
  }
}

ipcRenderer.on('page-media:monitor', (_event, enabled) => {
  mediaMonitorEnabled = enabled === true;
  if (mediaMonitorTimer) clearInterval(mediaMonitorTimer);
  mediaMonitorTimer = null;
  stopMediaVisualization();
  if (mediaMonitorEnabled) {
    publishMediaInfo();
    mediaMonitorTimer = setInterval(publishMediaInfo, 1500);
  }
});

ipcRenderer.on('page-media:visualizer', (_event, enabled) => {
  if (enabled === true) startMediaVisualization();
  else stopMediaVisualization();
});

document.addEventListener('play', publishMediaInfo, true);
document.addEventListener('pause', publishMediaInfo, true);
document.addEventListener('ended', publishMediaInfo, true);