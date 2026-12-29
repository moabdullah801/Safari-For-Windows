require('./preload');

const { injectBrowserAction } = require('electron-chrome-extensions/browser-action');

if (location.protocol === 'file:' && location.pathname.endsWith('/ui/index.html')) {
  injectBrowserAction();
}
