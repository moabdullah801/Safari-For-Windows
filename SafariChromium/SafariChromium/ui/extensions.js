(() => {
  const $ = (selector) => document.querySelector(selector);
  const status = $('#extensions-status');
  const list = $('#extension-list');

  function setStatus(message, error = false) {
    status.textContent = message;
    status.classList.toggle('error', error);
  }

  function renderExtensions(extensions) {
    list.replaceChildren();
    if (!extensions.length) {
      const empty = document.createElement('p');
      empty.className = 'section-note';
      empty.textContent = 'No extensions are currently installed.';
      list.append(empty);
      return;
    }

    for (const extension of extensions) {
      const row = document.createElement('article');
      row.className = 'extension-row';
      if (extension.iconUrl) {
        const icon = document.createElement('img');
        icon.className = 'extension-icon';
        icon.src = extension.iconUrl;
        icon.alt = '';
        icon.addEventListener('error', () => icon.remove());
        row.append(icon);
      }
      const details = document.createElement('div');
      details.className = 'extension-details';
      const name = document.createElement('strong');
      name.textContent = extension.name;
      const version = document.createElement('small');
      version.textContent = `Version ${extension.version}${extension.bundled ? ' · Built in' : ''}`;
      details.append(name, version);
      row.append(details);

      const actions = document.createElement('div');
      actions.className = 'extension-controls';
      const open = document.createElement('button');
      open.className = 'secondary-button';
      open.type = 'button';
      open.textContent = 'Open';
      open.disabled = !extension.hasPage;
      open.title = extension.hasPage ? `Open ${extension.name}` : 'This extension has no popup or settings page';
      open.addEventListener('click', async () => {
        open.disabled = true;
        try {
          const result = await window.browser.extensions.open(extension.id);
          if (!result.ok) setStatus(result.error || `Could not open ${extension.name}.`, true);
        } catch (error) {
          console.error(`Could not open ${extension.name}:`, error);
          setStatus(`Could not open ${extension.name}.`, true);
        } finally {
          open.disabled = !extension.hasPage;
        }
      });
      actions.append(open);

      const pin = document.createElement('button');
      pin.className = 'secondary-button';
      pin.type = 'button';
      pin.textContent = extension.bundled ? 'Always pinned' : extension.pinned ? 'Unpin' : 'Pin';
      pin.disabled = extension.bundled;
      pin.title = extension.bundled ? 'uBlock Origin is always pinned' : `${extension.pinned ? 'Unpin' : 'Pin'} ${extension.name}`;
      pin.addEventListener('click', async () => {
        pin.disabled = true;
        try {
          const result = await window.browser.extensions.setPinned(extension.id, !extension.pinned);
          if (!result.ok) {
            setStatus(result.error || `Could not update ${extension.name}.`, true);
            return;
          }
          renderExtensions(result.extensions);
          setStatus(`${extension.name} ${extension.pinned ? 'unpinned' : 'pinned'}.`);
        } catch (error) {
          console.error(`Could not update ${extension.name}:`, error);
          setStatus(`Could not update ${extension.name}.`, true);
        } finally {
          pin.disabled = false;
        }
      });
      actions.append(pin);

      if (!extension.bundled) {
        const remove = document.createElement('button');
        remove.className = 'remove-button';
        remove.type = 'button';
        remove.textContent = 'Remove';
        remove.addEventListener('click', async () => {
          remove.disabled = true;
          try {
            const result = await window.browser.extensions.remove(extension.id);
            if (!result.ok) {
              setStatus(result.error || 'Could not remove extension.', true);
              return;
            }
            await refreshExtensions();
          } catch (error) {
            console.error('Could not remove extension:', error);
            setStatus('Could not remove extension.', true);
          } finally {
            remove.disabled = false;
          }
        });
        actions.append(remove);
      }
      row.append(actions);
      list.append(row);
    }
  }

  async function refreshExtensions() {
    setStatus('Loading extensions...');
    try {
      const result = await window.browser.extensions.list();
      if (!result.ok) {
        setStatus(result.error || 'Could not load extensions.', true);
        return;
      }
      if (result.theme === 'light' || result.theme === 'dark') document.documentElement.dataset.theme = result.theme;
      else document.documentElement.removeAttribute('data-theme');
      renderExtensions(result.extensions);
      setStatus(`${result.extensions.length} extension${result.extensions.length === 1 ? '' : 's'} installed.`);
    } catch (error) {
      console.error('Could not load extensions:', error);
      setStatus('Could not load extensions.', true);
    }
  }

  $('#open-extension-store').addEventListener('click', async () => {
    try {
      const result = await window.browser.extensions.openStore();
      if (!result.ok) setStatus(result.error || 'Could not open the Chrome Web Store.', true);
      else setStatus('The Chrome Web Store opened in a Safari tab. Use Load unpacked to add extracted extension files.');
    } catch (error) {
      console.error('Could not open the Chrome Web Store:', error);
      setStatus('Could not open the Chrome Web Store.', true);
    }
  });

  $('#load-extension').addEventListener('click', async () => {
    const button = $('#load-extension');
    button.disabled = true;
    try {
      const result = await window.browser.extensions.loadUnpacked();
      if (result.canceled) return;
      if (!result.ok) {
        setStatus(result.error || 'Could not load extension.', true);
        return;
      }
      await refreshExtensions();
      setStatus(`${result.extension.name} loaded.`);
    } catch (error) {
      console.error('Could not load extension:', error);
      setStatus('Could not load extension.', true);
    } finally {
      button.disabled = false;
    }
  });

  $('#refresh-extensions').addEventListener('click', refreshExtensions);
  refreshExtensions();
})();
