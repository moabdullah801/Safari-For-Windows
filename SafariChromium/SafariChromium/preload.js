// Preload for the toolbar UI. Exposes a small, explicit API to the page.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('browser', {
  send: (name, payload) => ipcRenderer.send('cmd', name, payload),
  onState: (callback) => ipcRenderer.on('state', (_event, state) => callback(state)),
  onFocusAddress: (callback) => ipcRenderer.on('focus-address', () => callback()),
  onOpenSplitPicker: (callback) => ipcRenderer.on('open-split-picker', () => callback()),
  downloads: {
    onState: (callback) => ipcRenderer.on('downloads-state', (_event, state) => callback(state)),
    send: (name, payload) => ipcRenderer.send('downloads-command', name, payload),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    save: (updates) => ipcRenderer.invoke('settings:save', updates),
    pickStartPageImage: () => ipcRenderer.invoke('settings:pick-start-image'),
    samplePerformance: () => ipcRenderer.invoke('performance:sample'),
    recommendPerformance: () => ipcRenderer.invoke('performance:recommend'),
    checkUpdates: () => ipcRenderer.invoke('updates:check'),
    onUpdateStatus: (callback) => ipcRenderer.on('update-status', (_event, message) => callback(message)),
    setDefaultBrowser: () => ipcRenderer.invoke('settings:set-default-browser'),
    clearData: (kind) => ipcRenderer.invoke('settings:clear-data', kind),
    listPasswords: () => ipcRenderer.invoke('passwords:list'),
    importPasswords: () => ipcRenderer.invoke('passwords:import'),
    addPassword: (entry) => ipcRenderer.invoke('passwords:add', entry),
    copyPassword: (id) => ipcRenderer.invoke('passwords:copy', id),
    deletePassword: (id) => ipcRenderer.invoke('passwords:delete', id),
    listHistory: () => ipcRenderer.invoke('history:list'),
    clearHistory: () => ipcRenderer.invoke('history:clear'),
    openHistoryEntry: (url) => ipcRenderer.invoke('history:open', url),
  },
  extensions: {
    list: () => ipcRenderer.invoke('extensions:list'),
    loadUnpacked: () => ipcRenderer.invoke('extensions:load-unpacked'),
    installCrx: () => ipcRenderer.invoke('extensions:install-crx'),
    remove: (id) => ipcRenderer.invoke('extensions:remove', id),
    pin: (id, pinned) => ipcRenderer.invoke('extensions:pin', id, pinned),
    openPopup: (id) => ipcRenderer.invoke('extensions:open-popup', id),
    openWebsite: (id) => ipcRenderer.invoke('extensions:open-website', id),
    openStore: () => ipcRenderer.invoke('extensions:open-store'),
  },
});
