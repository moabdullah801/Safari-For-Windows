(() => {
  const params = new URLSearchParams(location.search);
  const requestedURL = params.get('url') || '';
  const gameURL = params.get('game') || '';
  const theme = params.get('theme') || 'system';

  if (theme === 'light' || theme === 'dark') {
    document.documentElement.dataset.theme = theme;
  }

  const address = document.getElementById('address');
  const retry = document.getElementById('retry');
  try {
    const url = new URL(requestedURL);
    if (url.protocol === 'http:' || url.protocol === 'https:') {
      address.textContent = url.hostname;
      retry.href = url.href;
    }
  } catch (error) {
    console.warn('Could not restore the failed page URL:', error);
    address.hidden = true;
    retry.hidden = true;
  }

  const game = document.getElementById('play-game');
  try {
    const url = new URL(gameURL);
    if (url.protocol === 'file:' && url.pathname.endsWith('/26.3-wasm.html')) {
      game.href = url.href;
      game.hidden = false;
    }
  } catch (error) {
    if (gameURL) console.warn('Could not open the offline game:', error);
  }
})();
