const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('startPageFavorites', {
  list: () => ipcRenderer.invoke('favorites:list'),
  add: (favorite) => ipcRenderer.invoke('favorites:add', favorite),
  remove: (url) => ipcRenderer.invoke('favorites:remove', url),
  onUpdated: (callback) => {
    ipcRenderer.on('favorites:updated', (_event, favorites) => callback(favorites));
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

document.addEventListener('focusin', (event) => {
  const field = event.target;
  if (!(field instanceof HTMLInputElement) || !field.matches(loginFieldSelector)) return;
  const bounds = field.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  ipcRenderer.send('login-field-focus', {
    x: Math.round(bounds.left),
    y: Math.round(bounds.bottom),
  });
}, true);