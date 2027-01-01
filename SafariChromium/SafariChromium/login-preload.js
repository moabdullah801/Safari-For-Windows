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