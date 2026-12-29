(() => {
  const $ = (selector) => document.querySelector(selector);
  const settingsStatus = $('#settings-status');
  const passwordStatus = $('#password-status');
  const settingControls = [...document.querySelectorAll('[data-setting]')];
  let activeSettingsTab = 'general';
  let savedSettings = {};
  let settingsLoaded = false;

  function showSettingsTab(name) {
    activeSettingsTab = name;
    for (const button of document.querySelectorAll('[data-settings-tab]')) {
      const selected = button.dataset.settingsTab === name;
      button.classList.toggle('active', selected);
      button.setAttribute('aria-selected', String(selected));
    }
    for (const panel of document.querySelectorAll('[data-settings-panel]')) {
      panel.hidden = panel.dataset.settingsPanel !== name;
    }
    if (name === 'performance') updatePerformanceReadout();
  }

  function setStatus(element, message, error = false) {
    element.textContent = message;
    element.classList.toggle('error', error);
  }

  window.browser.settings.onUpdateStatus((message) => {
    $('#update-status').textContent = message;
  });

  function collectSettings() {
    const updates = {};
    for (const control of settingControls) {
      let value = control.type === 'checkbox' ? control.checked : control.value;
      if (['memoryBudgetGB', 'backgroundSuspendMinutes'].includes(control.dataset.setting)
        && value !== 'auto') value = Number(value);
      updates[control.dataset.setting] = value;
    }
    return updates;
  }

  function updateDirtyState() {
    if (!settingsLoaded) return;
    const updates = collectSettings();
    const dirty = Object.keys(updates).some((key) => updates[key] !== savedSettings[key]);
    $('#save-settings').disabled = !dirty;
    setStatus(settingsStatus, dirty ? 'Unsaved changes' : 'All settings saved');
  }

  function setControls(settings) {
    for (const control of settingControls) {
      const value = settings[control.dataset.setting];
      if (control.type === 'checkbox') control.checked = !!value;
      else control.value = String(value);
    }
    savedSettings = collectSettings();
    settingsLoaded = true;
    updateDirtyState();
  }

  for (const control of settingControls) {
    const handleSettingChange = () => {
      updateDirtyState();
      if (['memoryBudgetGB', 'backgroundPolicy', 'backgroundSuspendMinutes'].includes(control.dataset.setting)) {
        updatePerformanceReadout();
      }
    };
    control.addEventListener('input', handleSettingChange);
    control.addEventListener('change', handleSettingChange);
  }

  async function updatePerformanceReadout() {
    if (activeSettingsTab !== 'performance') return;
    const sample = await window.browser.settings.samplePerformance();
    if (!sample.ok) return;
    $('#performance-readout').textContent = `Safari is using about ${sample.memoryMB} MB RAM and ${sample.cpuPercent}% CPU. Target: ${sample.targetGB} GB. `
      + `Device: ${sample.memoryGB} GB RAM, ${sample.cpuCores} logical CPUs.`;
  }

  async function renderPasswords() {
    const list = $('#password-list');
    list.replaceChildren();
    const entries = await window.browser.settings.listPasswords();
    if (!Array.isArray(entries)) {
      setStatus(passwordStatus, entries.error || 'Could not open the password vault.', true);
      return;
    }
    setStatus(passwordStatus, entries.length ? `${entries.length} saved password${entries.length === 1 ? '' : 's'}` : 'No saved passwords yet.');
    for (const entry of entries) {
      const row = document.createElement('div');
      row.className = 'password-row';
      const details = document.createElement('div');
      const name = document.createElement('strong');
      let host = entry.url;
      try { host = new URL(entry.url).hostname; } catch (_) { /* show the stored value */ }
      name.textContent = entry.name || host;
      const username = document.createElement('small');
      username.textContent = `${entry.username} · ${entry.url}`;
      details.append(name, username);

      const copy = document.createElement('button');
      copy.className = 'mini-button';
      copy.type = 'button';
      copy.textContent = 'Copy';
      copy.title = 'Copy password to clipboard';
      copy.addEventListener('click', async () => {
        const result = await window.browser.settings.copyPassword(entry.id);
        setStatus(passwordStatus, result.ok ? 'Password copied to clipboard.' : (result.error || 'Could not copy password.'), !result.ok);
      });
      const remove = document.createElement('button');
      remove.className = 'mini-button remove-button';
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.addEventListener('click', async () => {
        const result = await window.browser.settings.deletePassword(entry.id);
        if (result.ok) renderPasswords();
        else setStatus(passwordStatus, result.error || 'Could not remove password.', true);
      });
      row.append(details, copy, remove);
      list.append(row);
    }
  }

  function renderExtensions(extensions) {
    const list = $('#extension-list');
    list.replaceChildren();
    if (!extensions.length) {
      const empty = document.createElement('p');
      empty.className = 'section-note';
      empty.textContent = 'No extensions loaded.';
      list.append(empty);
      return;
    }
    for (const extension of extensions) {
      const row = document.createElement('div');
      row.className = 'extension-row';
      const details = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = extension.name;
      const version = document.createElement('small');
      version.textContent = `Version ${extension.version}${extension.bundled ? ' · Built in' : ''}`;
      details.append(name, version);
      row.append(details);
      if (!extension.bundled) {
        const remove = document.createElement('button');
        remove.className = 'mini-button remove-button';
        remove.type = 'button';
        remove.textContent = 'Remove';
        remove.addEventListener('click', async () => {
          const result = await window.browser.settings.removeExtension(extension.id);
          if (!result.ok) {
            setStatus(settingsStatus, result.error || 'Could not remove extension.', true);
            return;
          }
          const current = await window.browser.settings.get();
          renderExtensions(current.extensions || []);
        });
        row.append(remove);
      }
      list.append(row);
    }
  }

  window.browser.settings.get().then((settings) => {
    if (!settings) {
      setStatus(settingsStatus, 'Could not load settings from Safari.', true);
      return;
    }
    if (settings.theme === 'light' || settings.theme === 'dark') document.documentElement.dataset.theme = settings.theme;
    $('#app-version').textContent = `Safari ${settings.appVersion} · Electron ${settings.electronVersion}`;
    $('#update-status').textContent = settings.updateStatus;
    $('#hardware-info').textContent = `Detected ${settings.hardwareInfo.memoryGB} GB RAM and ${settings.hardwareInfo.cpuCores} logical CPUs.`;
    setControls(settings);
    renderExtensions(settings.extensions || []);
    $('#default-status').textContent = settings.defaultBrowser
      ? 'Safari has registered HTTP handling. Windows may require confirmation in Default apps.'
      : 'Choose Safari in Windows Default apps to open web links here.';
    if (!settings.secureStorageAvailable) {
      $('#vault-note').textContent = 'Password storage is unavailable until an OS-backed keychain or keyring is configured.';
      $('#import-passwords').disabled = true;
      $('#password-form button').disabled = true;
    }
    $('#default-button').addEventListener('click', async () => {
      const result = await window.browser.settings.setDefaultBrowser();
      if (!result.ok) setStatus(settingsStatus, 'Default-browser setup is available in the Windows app.', true);
    });
    renderPasswords();
  }).catch((error) => {
    console.error('Could not load settings:', error);
    setStatus(settingsStatus, 'Could not load settings from Safari. Restart Safari and try again.', true);
  });

  for (const button of document.querySelectorAll('[data-settings-tab]')) {
    button.addEventListener('click', () => showSettingsTab(button.dataset.settingsTab));
  }
  showSettingsTab('general');

  $('#save-settings').addEventListener('click', async () => {
    const updates = collectSettings();
    const result = await window.browser.settings.save(updates);
    if (!result.ok) {
      setStatus(settingsStatus, 'Could not save settings. Your changes are still here; try again.', true);
      return;
    }
    savedSettings = updates;
    if (updates.theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = updates.theme;
    updateDirtyState();
    if (result.restartRequired) setStatus(settingsStatus, 'Settings saved. Restart Safari to apply WebAssembly or hardware acceleration changes.');
    if (activeSettingsTab === 'performance') updatePerformanceReadout();
  });

  $('#import-passwords').addEventListener('click', async () => {
    const result = await window.browser.settings.importPasswords();
    if (result.canceled) return;
    if (!result.ok) setStatus(passwordStatus, result.error || 'Import failed.', true);
    else {
      await renderPasswords();
      setStatus(passwordStatus, `Imported ${result.imported}; skipped ${result.skipped} duplicates.`);
    }
  });

  $('#password-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const result = await window.browser.settings.addPassword({
      url: form.get('url'), username: form.get('username'), password: form.get('password'),
    });
    if (!result.ok) setStatus(passwordStatus, result.error || 'Could not save password.', true);
    else {
      event.currentTarget.reset();
      setStatus(passwordStatus, 'Password saved in the encrypted vault.');
      renderPasswords();
    }
  });

  $('#open-extension-store').addEventListener('click', async () => {
    const result = await window.browser.settings.openExtensionStore();
    if (!result.ok) setStatus(settingsStatus, 'Could not open a browser tab for the Web Store.', true);
  });

  $('#load-extension').addEventListener('click', async () => {
    const result = await window.browser.settings.loadUnpackedExtension();
    if (result.canceled) return;
    if (!result.ok) {
      setStatus(settingsStatus, result.error || 'Could not load extension.', true);
      return;
    }
    const current = await window.browser.settings.get();
    renderExtensions(current.extensions || []);
    setStatus(settingsStatus, `${result.extension.name} loaded.`);
  });

  $('#check-updates').addEventListener('click', async () => {
    const result = await window.browser.settings.checkUpdates();
    if (!result.ok) $('#update-status').textContent = result.error;
  });

  $('#recommend-performance').addEventListener('click', async () => {
    const result = await window.browser.settings.recommendPerformance();
    if (!result.ok) {
      setStatus(settingsStatus, result.error || 'Could not apply recommended performance settings.', true);
      return;
    }
    $('#memory-budget').value = String(result.recommendation.memoryBudgetGB);
    $('#background-policy').value = result.recommendation.backgroundPolicy;
    $('#suspend-minutes').value = String(result.recommendation.backgroundSuspendMinutes);
    updateDirtyState();
    setStatus(settingsStatus, `Recommended for ${result.recommendation.memoryGB} GB RAM and ${result.recommendation.cpuCores} logical CPUs. Save to apply.`);
    updatePerformanceReadout();
  });

  setInterval(updatePerformanceReadout, 3000);

  for (const [id, kind, message] of [
    ['clear-cookies', 'cookies', 'Clear website cookies? This will sign you out of most sites.'],
    ['clear-cache', 'cache', 'Clear cached website files?'],
  ]) {
    $(`#${id}`).addEventListener('click', async () => {
      if (!window.confirm(message)) return;
      const result = await window.browser.settings.clearData(kind);
      setStatus(settingsStatus, result.ok ? `${kind === 'cookies' ? 'Cookies' : 'Cache'} cleared.` : (result.error || 'Could not clear browser data.'), !result.ok);
    });
  }
})();