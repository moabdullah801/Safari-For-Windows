(() => {
  const query = new URLSearchParams(location.search);
  let localeMessages = {};
  window.startPageLocale.load().then((result) => {
    if (!result.ok || !result.pack) throw new Error(result.error || 'The language pack is unavailable.');
    localeMessages = result.pack.messages;
    window.WumbuLocalization.apply(localeMessages, result.pack.language);
  }).catch((error) => {
    console.error('Could not apply the Start Page language:', error);
  });
  const theme = query.get('theme') || 'system';
  const uiScale = Number(query.get('uiScale'));
  const background = query.get('background') || 'aurora';
  const backgroundColor = query.get('backgroundColor') || '#f3f5f4';
  const glassTransparency = Number(query.get('glassTransparency'));
  const glassDistortion = Number(query.get('glassDistortion'));
  const imageWidth = Number(query.get('imageWidth'));
  const imageHeight = Number(query.get('imageHeight'));
  const imageZoom = Number(query.get('imageZoom'));
  const simpleMode = query.get('simpleMode') === 'true';
  if (theme !== 'system') document.documentElement.dataset.theme = theme;
  const startPageColors = Object.fromEntries([
    ['uiBarColor', '--page'],
    ['uiSurfaceColor', '--surface'],
    ['uiTextColor', '--ink'],
    ['uiMutedColor', '--muted'],
    ['uiAccentColor', '--accent'],
    ['uiBorderColor', '--line'],
  ].map(([parameter, variable]) => [parameter, query.get(parameter) || '']));
  window.WumbuThemeColors.applyUiColors(document.documentElement, startPageColors, [
    ['uiBarColor', '--page'],
    ['uiSurfaceColor', '--surface'],
    ['uiTextColor', '--ink'],
    ['uiMutedColor', '--muted'],
    ['uiAccentColor', '--accent'],
    ['uiBorderColor', '--line'],
  ]);
  const customCss = query.get('customUiCss');
  if (customCss && customCss.length <= 12000 && !/@import\b|url\s*\(|expression\s*\(|-moz-binding|behavior\s*:/i.test(customCss)) {
    const style = document.createElement('style');
    style.textContent = customCss;
    document.head.append(style);
  }
  const customHtml = query.get('customUiHtml') || '';
  if (customHtml && customHtml.length <= 12000) {
    const target = document.getElementById('custom-ui-html');
    const parsed = new DOMParser().parseFromString(customHtml, 'text/html');
    const allowed = new Set(['div', 'section', 'span', 'p', 'strong', 'em', 'b', 'i', 'small', 'h1', 'h2', 'h3', 'h4', 'ul', 'ol', 'li', 'br', 'hr', 'blockquote', 'code']);
    const blocked = new Set(['script', 'style', 'iframe', 'object', 'embed', 'svg', 'math', 'form', 'input', 'button', 'img', 'video', 'audio', 'link', 'meta', 'base']);
    const copySafeNode = (node, parent, depth = 0) => {
      if (depth > 32) return;
      if (node.nodeType === Node.TEXT_NODE) {
        parent.append(document.createTextNode(node.nodeValue));
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      const tag = node.tagName.toLowerCase();
      if (blocked.has(tag)) return;
      const element = allowed.has(tag) ? document.createElement(tag) : null;
      if (element && node.hasAttribute('class')) {
        const classes = node.getAttribute('class').split(/\s+/).filter((name) => /^[\w-]{1,40}$/.test(name));
        if (classes.length) element.classList.add(...classes);
      }
      if (element && node.hasAttribute('title')) element.title = node.getAttribute('title').slice(0, 200);
      const destination = element || parent;
      for (const child of node.childNodes) copySafeNode(child, destination, depth + 1);
      if (element) parent.append(element);
    };
    for (const child of parsed.body.childNodes) copySafeNode(child, target);
    target.hidden = !target.childNodes.length;
  }
  document.body.style.zoom = `${Number.isInteger(uiScale) && uiScale >= 80 && uiScale <= 120 ? uiScale : 100}%`;
  document.body.dataset.startBackground = ['aurora', 'ocean', 'sunset', 'forest', 'midnight', 'custom-color'].includes(background)
    ? background
    : 'aurora';
  document.body.classList.toggle('simple-mode', simpleMode);
  const validPercent = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const transparency = validPercent(glassTransparency, 0, 100) ? glassTransparency : 35;
  const distortion = validPercent(glassDistortion, 0, 100) ? glassDistortion : 50;
  document.body.classList.toggle('start-liquid-glass', query.get('liquidGlass') === 'true');
  document.body.style.setProperty('--glass-opacity', `${100 - transparency}%`);
  document.body.style.setProperty('--glass-warp-opacity', `${distortion * 0.32}%`);
  document.body.style.setProperty('--glass-blur', `${8 + distortion * 0.16}px`);
  document.body.style.setProperty('--glass-field-blur', `${6 + distortion * 0.12}px`);
  document.body.style.setProperty('--glass-tab-blur', `${4 + distortion * 0.1}px`);
  document.body.style.setProperty('--glass-saturation', `${160 + distortion * 0.8}%`);

  if (background === 'custom-color' && /^#[\da-f]{6}$/i.test(backgroundColor)) {
    const colorImage = document.getElementById('custom-color-background');
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"><rect width="1" height="1" fill="${backgroundColor}"/></svg>`;
    colorImage.src = `data:image/svg+xml,${encodeURIComponent(svg)}`;
    colorImage.hidden = false;
  }

  const backgroundImage = query.get('backgroundImage') || '';
  if (backgroundImage) {
    try {
      const imageURL = new URL(backgroundImage);
      if (imageURL.protocol === 'file:' && /\.(png|jpe?g|webp|gif)$/i.test(imageURL.pathname)) {
        const wallpaper = document.getElementById('wallpaper-background');
        const width = validPercent(imageWidth, 10, 300) ? imageWidth : 100;
        const height = validPercent(imageHeight, 10, 300) ? imageHeight : 100;
        const zoom = validPercent(imageZoom, 50, 200) ? imageZoom : 100;
        wallpaper.style.width = `${width}vw`;
        wallpaper.style.height = `${height}vh`;
        wallpaper.style.transform = `translate(-50%, -50%) scale(${zoom / 100})`;
        wallpaper.addEventListener('error', () => {
          console.error('Could not load the selected Start Page background image.');
          wallpaper.hidden = true;
        }, { once: true });
        wallpaper.src = imageURL.href;
        wallpaper.hidden = false;
      }
    } catch (error) {
      console.error('Could not load the selected Start Page background image:', error);
    }
  }

  async function loadStartPageFeed(kind) {
    const section = document.getElementById(`startpage-${kind}`);
    const status = document.getElementById(`startpage-${kind}-status`);
    const itemsElement = document.getElementById(`startpage-${kind}-items`);
    try {
      const region = query.get('trendRegion') || 'US';
      const result = await window.startPageFeeds.load(kind, region);
      if (!result.ok) throw new Error(result.error || 'Feed is unavailable.');
      for (const item of result.items) {
        const element = document.createElement(kind === 'news' ? 'a' : 'button');
        element.className = kind === 'news' ? 'news-item' : 'trend-item';
        if (kind === 'news') {
          element.href = item.url;
          element.target = '_blank';
          element.rel = 'noopener noreferrer';
        } else {
          element.type = 'button';
          element.addEventListener('click', () => {
            searchInput.value = item.title;
            searchForm.requestSubmit();
          });
        }
        element.textContent = item.title;
        itemsElement.append(element);
      }
      status.textContent = '';
    } catch (error) {
      console.error(`Could not load Start Page ${kind}:`, error);
      status.textContent = kind === 'news'
        ? (localeMessages.newsUnavailable || 'News is temporarily unavailable.')
        : (localeMessages.trendsUnavailable || 'Popular searches are temporarily unavailable.');
    }
    section.hidden = false;
    document.getElementById('startpage-content').hidden = false;
  }

  const engines = {
    google: ['Google', 'https://www.google.com/search', 'q'],
    duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/', 'q'],
    bing: ['Bing', 'https://www.bing.com/search', 'q'],
    brave: ['Brave Search', 'https://search.brave.com/search', 'q'],
    yahoo: ['Yahoo Search', 'https://search.yahoo.com/search', 'p'],
    ecosia: ['Ecosia', 'https://www.ecosia.org/search', 'q'],
    startpage: ['Startpage', 'https://www.startpage.com/sp/search', 'query'],
  };
  const activeEngine = engines[query.get('search')] ? query.get('search') : 'google';
  const [name, action, parameter] = engines[activeEngine];
  const searchForm = document.getElementById('search-form');
  const searchInput = document.getElementById('search');
  const luckyButton = document.getElementById('lucky-search');
  const searchArea = document.getElementById('search-area');
  const searchSuggestions = document.getElementById('search-suggestions');
  const searchSuggestionStatus = document.getElementById('search-suggestion-status');
  let suggestionsTimer = null;
  let suggestionsRequest = 0;
  let currentSuggestions = [];
  let activeSuggestionIndex = -1;
  searchForm.action = action;
  searchInput.name = parameter;
  searchForm.addEventListener('submit', (event) => {
    event.preventDefault();
    const searchText = searchInput.value.trim();
    if (!searchText) {
      searchInput.focus();
      return;
    }
    const destination = new URL(action);
    destination.searchParams.set(parameter, searchText);
    window.location.assign(destination.href);
  });
  document.getElementById('engine-label').textContent = name;
  if (!['google', 'duckduckgo'].includes(activeEngine)) {
    luckyButton.disabled = true;
    luckyButton.title = `${name} does not provide a supported direct “I’m Feeling Lucky” search.`;
  }
  const feeds = [
    ['news', query.get('newsEnabled') === 'true'],
    ['trends', query.get('trendsEnabled') === 'true'],
  ];
  for (const [kind, enabled] of feeds) {
    if (enabled) loadStartPageFeed(kind);
  }
  luckyButton.addEventListener('click', () => {
    const searchText = searchInput.value.trim();
    if (!searchText) {
      searchInput.focus();
      return;
    }
    let destination;
    if (activeEngine === 'duckduckgo') {
      destination = new URL(engines.duckduckgo[1]);
      destination.searchParams.set('q', `!ducky ${searchText}`);
    } else {
      destination = new URL(engines.google[1]);
      destination.searchParams.set('q', searchText);
      destination.searchParams.set('btnI', 'I');
    }
    window.location.assign(destination.href);
  });

  function renderSearchSuggestions(suggestions) {
    currentSuggestions = suggestions;
    activeSuggestionIndex = -1;
    searchSuggestions.replaceChildren();
    for (const [index, suggestion] of suggestions.entries()) {
      const option = document.createElement('button');
      option.id = `search-suggestion-${index}`;
      option.className = 'search-suggestion';
      option.type = 'button';
      option.setAttribute('role', 'option');
      option.setAttribute('aria-selected', 'false');
      const title = document.createElement('span');
      title.className = 'search-suggestion-title';
      title.textContent = suggestion.title || suggestion.url;
      const url = document.createElement('span');
      url.className = 'search-suggestion-url';
      url.textContent = suggestion.url;
      option.append(title, url);
      option.addEventListener('mousedown', (event) => event.preventDefault());
      option.addEventListener('click', () => openSearchSuggestion(suggestion));
      searchSuggestions.append(option);
    }
    searchSuggestions.hidden = suggestions.length === 0;
    searchInput.setAttribute('aria-expanded', String(suggestions.length > 0));
    searchInput.removeAttribute('aria-activedescendant');
  }

  function clearSearchSuggestions() {
    if (suggestionsTimer) clearTimeout(suggestionsTimer);
    suggestionsTimer = null;
    suggestionsRequest += 1;
    renderSearchSuggestions([]);
  }

  function setActiveSuggestion(index) {
    if (!currentSuggestions.length) return;
    activeSuggestionIndex = (index + currentSuggestions.length) % currentSuggestions.length;
    const options = searchSuggestions.querySelectorAll('.search-suggestion');
    options.forEach((option, optionIndex) => {
      const active = optionIndex === activeSuggestionIndex;
      option.setAttribute('aria-selected', String(active));
      if (active) {
        searchInput.setAttribute('aria-activedescendant', option.id);
        option.scrollIntoView({ block: 'nearest' });
      }
    });
  }

  function openSearchSuggestion(suggestion) {
    let destination;
    try {
      destination = new URL(suggestion.url);
      if (!['http:', 'https:'].includes(destination.protocol) || destination.username || destination.password) {
        throw new Error('Unsupported address');
      }
    } catch (error) {
      console.error('Could not open the selected search suggestion:', error);
      searchSuggestionStatus.textContent = 'This history suggestion has an invalid website address.';
      searchSuggestionStatus.hidden = false;
      clearSearchSuggestions();
      return;
    }
    clearSearchSuggestions();
    window.location.assign(destination.href);
  }

  searchInput.addEventListener('input', () => {
    if (suggestionsTimer) clearTimeout(suggestionsTimer);
    const text = searchInput.value.trim();
    const requestId = ++suggestionsRequest;
    renderSearchSuggestions([]);
    searchSuggestionStatus.hidden = true;
    if (text.length < 2) {
      return;
    }
    suggestionsTimer = setTimeout(async () => {
      try {
        const result = await window.startPageSuggestions.search(text);
        if (requestId !== suggestionsRequest || searchInput.value.trim() !== text) return;
        if (!result.ok) throw new Error(result.error || 'Could not load local search suggestions.');
        if (!Array.isArray(result.suggestions)) throw new Error('The local search suggestion response is invalid.');
        renderSearchSuggestions(result.suggestions);
        searchSuggestionStatus.hidden = true;
      } catch (requestError) {
        if (requestId !== suggestionsRequest) return;
        console.error('Could not load local search suggestions:', requestError);
        renderSearchSuggestions([]);
        searchSuggestionStatus.textContent = 'Local search suggestions are unavailable right now.';
        searchSuggestionStatus.hidden = false;
      }
    }, 140);
  });
  searchInput.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowDown' && currentSuggestions.length) {
      event.preventDefault();
      setActiveSuggestion(activeSuggestionIndex + 1);
    } else if (event.key === 'ArrowUp' && currentSuggestions.length) {
      event.preventDefault();
      setActiveSuggestion(activeSuggestionIndex < 0 ? currentSuggestions.length - 1 : activeSuggestionIndex - 1);
    } else if (event.key === 'Enter' && activeSuggestionIndex >= 0) {
      event.preventDefault();
      openSearchSuggestion(currentSuggestions[activeSuggestionIndex]);
    } else if (event.key === 'Escape' && !searchSuggestions.hidden) {
      event.preventDefault();
      clearSearchSuggestions();
    }
  });
  searchInput.addEventListener('blur', () => {
    window.setTimeout(() => {
      if (!searchArea.contains(document.activeElement)) clearSearchSuggestions();
    }, 0);
  });
  document.addEventListener('pointerdown', (event) => {
    if (!searchArea.contains(event.target)) clearSearchSuggestions();
  });

  const grid = document.getElementById('favorite-grid');
  const status = document.getElementById('favorite-status');
  const dialog = document.getElementById('favorite-dialog');
  const form = document.getElementById('favorite-form');
  const nameInput = document.getElementById('favorite-name');
  const urlInput = document.getElementById('favorite-url');
  const error = document.getElementById('favorite-error');
  const batchDialog = document.getElementById('batch-tabs-dialog');
  const batchForm = document.getElementById('batch-tabs-form');
  const batchUrls = document.getElementById('batch-tabs-urls');
  const batchError = document.getElementById('batch-tabs-error');

  function showError(message) {
    error.textContent = message;
    error.hidden = false;
  }

  function showFavoritesError(message) {
    status.textContent = message;
    status.hidden = false;
  }

  function renderFavorites(favorites) {
    grid.replaceChildren();
    status.hidden = true;
    if (!favorites.length) {
      const empty = document.createElement('p');
      empty.className = 'favorite-empty';
      empty.textContent = 'Your Favorites will appear here.';
      grid.append(empty);
      return;
    }

    for (const favorite of favorites) {
      const card = document.createElement('div');
      card.className = 'favorite-card';
      const link = document.createElement('a');
      link.className = 'favorite';
      link.href = favorite.url;
      link.title = favorite.url;

      const icon = document.createElement('img');
      icon.className = 'favorite-icon';
      icon.src = `chrome://favicon2/?size=64&scale_factor=1x&page_url=${encodeURIComponent(favorite.url)}`;
      icon.alt = '';
      icon.addEventListener('error', () => icon.remove());
      const title = document.createElement('span');
      title.textContent = favorite.title;
      link.append(icon, title);

      const remove = document.createElement('button');
      remove.className = 'favorite-remove';
      remove.type = 'button';
      remove.textContent = '×';
      remove.title = `Remove ${favorite.title} from Favorites`;
      remove.setAttribute('aria-label', remove.title);
      remove.addEventListener('click', async () => {
        remove.disabled = true;
        try {
          const result = await window.startPageFavorites.remove(favorite.url);
          if (!result.ok) {
            showFavoritesError(result.error || 'Could not remove that favorite.');
            remove.disabled = false;
            return;
          }
          renderFavorites(result.favorites);
        } catch (requestError) {
          console.error('Could not remove favorite:', requestError);
          showFavoritesError('Could not remove that favorite. Try again.');
          remove.disabled = false;
        }
      });

      card.append(link, remove);
      grid.append(card);
    }
  }

  window.startPageFavorites.onUpdated(renderFavorites);

  const pinnedExtensions = document.getElementById('pinned-extensions');
  const pinnedExtensionStatus = document.getElementById('pinned-extension-status');
  function renderPinnedExtensions(extensions) {
    pinnedExtensions.replaceChildren();
    pinnedExtensions.hidden = extensions.length === 0;
    pinnedExtensionStatus.hidden = true;
    for (const extension of extensions) {
      const button = document.createElement('button');
      button.className = 'pinned-extension';
      button.type = 'button';
      button.title = extension.name;
      button.setAttribute('aria-label', `Open ${extension.name}`);
      if (extension.icon) {
        const icon = document.createElement('img');
        icon.src = extension.icon;
        icon.alt = '';
        button.append(icon);
      } else {
        button.textContent = extension.name.trim().charAt(0).toUpperCase();
      }
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          const result = await window.startPageExtensions.openPinned(extension.id);
          if (!result.ok) {
            pinnedExtensionStatus.textContent = result.error || `Could not open ${extension.name}.`;
            pinnedExtensionStatus.hidden = false;
          }
        } catch (requestError) {
          console.error(`Could not open extension ${extension.name}:`, requestError);
          pinnedExtensionStatus.textContent = `Could not open ${extension.name}. Try again.`;
          pinnedExtensionStatus.hidden = false;
        } finally {
          button.disabled = false;
        }
      });
      pinnedExtensions.append(button);
    }
  }

  window.startPageExtensions.onUpdated(renderPinnedExtensions);
  window.startPageExtensions.list().then((result) => {
    if (!result.ok) {
      pinnedExtensionStatus.textContent = result.error || 'Could not load pinned extensions.';
      pinnedExtensionStatus.hidden = false;
      return;
    }
    renderPinnedExtensions(result.extensions);
  }).catch((requestError) => {
    console.error('Could not load pinned extensions:', requestError);
    pinnedExtensionStatus.textContent = 'Could not load pinned extensions. Restart Wumbu and try again.';
    pinnedExtensionStatus.hidden = false;
  });

  document.getElementById('favorite-add').addEventListener('click', () => {
    form.reset();
    error.hidden = true;
    dialog.showModal();
    nameInput.focus();
  });
  document.getElementById('favorite-cancel').addEventListener('click', () => dialog.close());
  document.getElementById('open-multiple-tabs').addEventListener('click', () => {
    batchForm.reset();
    batchError.hidden = true;
    batchDialog.showModal();
    batchUrls.focus();
  });
  document.getElementById('batch-tabs-cancel').addEventListener('click', () => batchDialog.close());
  batchDialog.addEventListener('click', (event) => {
    if (event.target === batchDialog) batchDialog.close();
  });
  batchUrls.addEventListener('input', () => { batchError.hidden = true; });
  batchForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = batchForm.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const urls = batchUrls.value.split(/\r?\n/).map((url) => url.trim()).filter(Boolean);
      const result = await window.startPageTabs.openMany(urls);
      if (!result.ok) {
        batchError.textContent = result.error || 'Could not open those tabs.';
        batchError.hidden = false;
        return;
      }
      batchDialog.close();
    } catch (requestError) {
      console.error('Could not open multiple tabs:', requestError);
      batchError.textContent = 'Could not open those tabs. Try again.';
      batchError.hidden = false;
    } finally {
      submit.disabled = false;
    }
  });
  dialog.addEventListener('click', (event) => {
    if (event.target === dialog) dialog.close();
  });
  urlInput.addEventListener('input', () => { error.hidden = true; });
  nameInput.addEventListener('input', () => { error.hidden = true; });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const result = await window.startPageFavorites.add({
        title: nameInput.value,
        url: urlInput.value,
      });
      if (!result.ok) {
        showError(result.error || 'Could not add that favorite.');
        return;
      }
      renderFavorites(result.favorites);
      dialog.close();
    } catch (requestError) {
      console.error('Could not add favorite:', requestError);
      showError('Could not add that favorite. Try again.');
    } finally {
      submit.disabled = false;
    }
  });

  window.startPageFavorites.list().then((result) => {
    if (!result.ok) {
      showFavoritesError(result.error || 'Could not load Favorites.');
      return;
    }
    renderFavorites(result.favorites);
  }).catch((requestError) => {
    console.error('Could not load favorites:', requestError);
    showFavoritesError('Could not load Favorites. Restart Wumbu and try again.');
  });
})();
