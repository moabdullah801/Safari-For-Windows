const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('aiAssistant', {
  getConfig: () => ipcRenderer.invoke('ai-assistant:config'),
  shareCurrentPage: () => ipcRenderer.invoke('ai-assistant:share-page'),
  sendMessage: (messages, pageShareToken) => ipcRenderer.invoke('ai-assistant:chat', {
    messages,
    ...(pageShareToken ? { pageShareToken } : {}),
  }),
  openSettings: () => ipcRenderer.invoke('ai-assistant:open-settings'),
  close: () => ipcRenderer.send('ai-assistant:close'),
});
