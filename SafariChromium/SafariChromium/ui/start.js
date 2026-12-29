(() => {
  const query = new URLSearchParams(location.search);
  const theme = query.get('theme') || 'system';
  if (theme !== 'system') document.documentElement.dataset.theme = theme;

  const engines = {
    google: ['Google', 'https://www.google.com/search'],
    duckduckgo: ['DuckDuckGo', 'https://duckduckgo.com/'],
    bing: ['Bing', 'https://www.bing.com/search'],
  };
  const [name, action] = engines[query.get('search')] || engines.google;
  document.getElementById('search-form').action = action;
  document.getElementById('engine-label').textContent = name;

  const grid = document.getElementById('favorite-grid');
  const status = document.getElementById('favorite-status');
  const dialog = document.getElementById('favorite-dialog');
  const form = document.getElementById('favorite-form');
  const nameInput = document.getElementById('favorite-name');
  const urlInput = document.getElementById('favorite-url');
  const error = document.getElementById('favorite-error');
  const pinnedExtensions = document.getElementById('pinned-extensions');
  const pinnedExtensionStatus = document.getElementById('pinned-extension-status');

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

      const mark = document.createElement('span');
      mark.className = 'favorite-mark';
      mark.setAttribute('aria-hidden', 'true');
      const fallback = document.createElement('span');
      fallback.textContent = favorite.title.trim().charAt(0).toUpperCase();
      const icon = document.createElement('img');
      icon.className = 'favorite-icon';
      icon.alt = '';
      icon.loading = 'lazy';
      icon.referrerPolicy = 'no-referrer';
      icon.hidden = true;
      icon.addEventListener('load', () => {
        icon.hidden = false;
        fallback.hidden = true;
      });
      icon.src = `${new URL(favorite.url).origin}/favicon.ico`;
      mark.append(fallback, icon);
      const title = document.createElement('span');
      title.textContent = favorite.title;
      link.append(mark, title);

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

  function renderPinnedExtensions(extensions) {
    pinnedExtensions.replaceChildren();
    const pinned = extensions.filter((extension) => extension.pinned);
    pinnedExtensions.hidden = pinned.length === 0;
    for (const extension of pinned) {
      const button = document.createElement('button');
      button.className = 'pinned-extension';
      button.type = 'button';
      button.title = `Open ${extension.name}`;
      button.setAttribute('aria-label', `Open ${extension.name}`);
      if (extension.iconUrl) {
        const icon = document.createElement('img');
        icon.src = extension.iconUrl;
        icon.alt = '';
        icon.loading = 'lazy';
        button.append(icon);
      } else {
        const fallback = document.createElement('span');
        fallback.className = 'pinned-extension-fallback';
        fallback.textContent = extension.name.trim().charAt(0).toUpperCase();
        fallback.setAttribute('aria-hidden', 'true');
        button.append(fallback);
      }
      button.addEventListener('click', async () => {
        button.disabled = true;
        try {
          const result = await window.startPageExtensions.open(extension.id);
          if (!result.ok) {
            pinnedExtensionStatus.textContent = result.error || `Could not open ${extension.name}.`;
            pinnedExtensionStatus.hidden = false;
          } else {
            pinnedExtensionStatus.hidden = true;
          }
        } catch (requestError) {
          console.error(`Could not open ${extension.name}:`, requestError);
          pinnedExtensionStatus.textContent = `Could not open ${extension.name}.`;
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
    if (!result.ok) throw new Error(result.error || 'Could not load extensions.');
    renderPinnedExtensions(result.extensions);
  }).catch((requestError) => {
    console.error('Could not load pinned extensions:', requestError);
    pinnedExtensionStatus.textContent = 'Could not load pinned extensions.';
    pinnedExtensionStatus.hidden = false;
  });

  document.getElementById('favorite-add').addEventListener('click', () => {
    form.reset();
    error.hidden = true;
    dialog.showModal();
    nameInput.focus();
  });
  document.getElementById('favorite-cancel').addEventListener('click', () => dialog.close());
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
    showFavoritesError('Could not load Favorites. Restart Safari and try again.');
  });
})();
