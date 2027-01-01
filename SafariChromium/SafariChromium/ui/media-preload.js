const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('mediaPopup', {
  getState: () => ipcRenderer.invoke('media-popup:state'),
  getLocale: () => ipcRenderer.invoke('ui:locale'),
  control: (action, payload) => ipcRenderer.invoke('media-popup:control', action, payload),
  setVisualizer: (enabled) => ipcRenderer.invoke('media-popup:visualizer', enabled),
  onState: (callback) => ipcRenderer.on('media-popup:state', (_event, state) => callback(state)),
  onSpectrum: (callback) => ipcRenderer.on('media-popup:spectrum', (_event, bands) => callback(bands)),
  onStatus: (callback) => ipcRenderer.on('media-popup:status', (_event, message) => callback(message)),
});
