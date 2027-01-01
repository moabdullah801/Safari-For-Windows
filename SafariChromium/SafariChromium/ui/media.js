(() => {
  const $ = (id) => document.getElementById(id);
  const waveform = $('waveform');
  const bands = [];
  for (let index = 0; index < 16; index += 1) {
    const bar = document.createElement('span');
    waveform.append(bar);
    bands.push(bar);
  }
  let state = null;
  let visualizerEnabled = false;
  let localeMessages = {};
  let appliedLanguage = '';

  function applyLanguage(language) {
    if (!language || language === appliedLanguage) return;
    appliedLanguage = language;
    window.mediaPopup.getLocale().then((result) => {
      if (!result.ok || !result.pack) throw new Error(result.error || 'The language pack is unavailable.');
      localeMessages = result.pack.messages;
      window.WumbuLocalization.apply(localeMessages, result.pack.language);
      if (state) render(state);
    }).catch((error) => {
      console.error('Could not apply the music player language:', error);
      $('media-status').textContent = 'Could not load the selected language pack.';
    });
  }

  function render(nextState) {
    state = nextState;
    applyLanguage(nextState?.language);
    const media = nextState?.media;
    $('track-title').textContent = media?.title || localeMessages.noMedia || 'No media is playing';
    $('track-artist').textContent = media?.artist || (media?.hasMedia ? '' : localeMessages.mediaHint || 'Start audio or video in the active tab.');
    $('track-source').textContent = media?.source || '';
    $('play-pause').textContent = media?.playing ? 'Ⅱ' : '▶';
    $('picture-in-picture').disabled = !media?.hasVideo;
    waveform.classList.toggle('playing', !!media?.playing);
    if (visualizerEnabled) $('visualizer-toggle').textContent = localeMessages.disableSoundwave || 'Disable soundwave';
    const playlist = Array.isArray(media?.playlist) ? media.playlist : [];
    $('playlist').hidden = playlist.length === 0;
    $('playlist-items').replaceChildren();
    for (const track of playlist) {
      const button = document.createElement('button');
      button.className = 'playlist-track';
      button.type = 'button';
      button.textContent = track.title;
      button.addEventListener('click', async () => {
        const result = await window.mediaPopup.control('play-track', { url: track.url });
        if (!result.ok) $('media-status').textContent = result.error || 'Could not play that track.';
      });
      $('playlist-items').append(button);
    }
  }

  document.documentElement.dataset.theme = new URLSearchParams(location.search).get('theme') || 'system';
  document.querySelectorAll('[data-action]').forEach((button) => {
    button.addEventListener('click', async () => {
      const result = await window.mediaPopup.control(button.dataset.action);
      if (!result.ok) $('media-status').textContent = result.error || 'Media control failed.';
    });
  });
  $('visualizer-toggle').addEventListener('click', async () => {
    visualizerEnabled = !visualizerEnabled;
    $('visualizer-toggle').textContent = visualizerEnabled
      ? (localeMessages.disableSoundwave || 'Disable soundwave')
      : (localeMessages.enableSoundwave || 'Enable soundwave');
    waveform.classList.toggle('analyzing', visualizerEnabled);
    const result = await window.mediaPopup.setVisualizer(visualizerEnabled);
    if (!result.ok) {
      visualizerEnabled = false;
      waveform.classList.remove('analyzing');
      $('visualizer-toggle').textContent = localeMessages.enableSoundwave || 'Enable soundwave';
      $('media-status').textContent = result.error || 'Could not start the soundwave.';
    }
  });
  $('close').addEventListener('click', () => window.close());
  applyLanguage(new URLSearchParams(location.search).get('language') || 'en');
  window.mediaPopup.onState(render);
  window.mediaPopup.onSpectrum((values) => {
    values.forEach((value, index) => { bands[index].style.height = `${Math.max(3, value * 0.28)}px`; });
  });
  window.mediaPopup.onStatus((message) => { $('media-status').textContent = message; });
  window.mediaPopup.getState().then(render).catch((error) => {
    console.error('Could not load media state:', error);
    $('media-status').textContent = 'Could not load media controls.';
  });
})();
