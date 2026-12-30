(() => {
  const $ = (selector) => document.querySelector(selector);
  const settingsStatus = $('#settings-status');
  const passwordStatus = $('#password-status');
  const settingControls = [...document.querySelectorAll('[data-setting]')];
  let activeSettingsTab = 'general';
  let savedSettings = {};
  let startupTabs = [];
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
    if (name === 'history') renderHistory();
    if (name === 'profiles') renderProfiles();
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
      if (control.type === 'range'
        || (['memoryBudgetGB', 'backgroundSuspendMinutes'].includes(control.dataset.setting) && value !== 'auto')) {
        value = Number(value);
      }
      updates[control.dataset.setting] = value;
    }
    updates.startupTabs = startupTabs.slice();
    updates.visibleToolbarButtons = [...document.querySelectorAll('[data-toolbar-button]:checked')]
      .map((control) => control.dataset.toolbarButton);
    return updates;
  }

  function updateThemeControlState() {
    $('#start-page-color-row').hidden = $('#start-page-background').value !== 'custom-color';
    $('#remove-start-page-image').disabled = !$('#start-page-background-image').value;
    for (const [setting, outputId, suffix] of [
      ['startPageImageWidth', 'start-page-image-width-value', '%'],
      ['startPageImageHeight', 'start-page-image-height-value', '%'],
      ['startPageImageZoom', 'start-page-image-zoom-value', '%'],
      ['glassTransparency', 'glass-transparency-value', '%'],
      ['glassDistortion', 'glass-distortion-value', '%'],
    ]) {
      const control = settingControls.find((item) => item.dataset.setting === setting);
      $(`#${outputId}`).value = `${control.value}${suffix}`;
      $(`#${outputId}`).textContent = `${control.value}${suffix}`;
    }
  }

  function settingsValueEqual(value, savedValue) {
    if (Array.isArray(value) && Array.isArray(savedValue)) {
      return JSON.stringify(value) === JSON.stringify(savedValue);
    }
    return value === savedValue;
  }

  function updateDirtyState() {
    if (!settingsLoaded) return;
    const updates = collectSettings();
    const dirty = Object.keys(updates).some((key) => !settingsValueEqual(updates[key], savedSettings[key]));
    $('#save-settings').disabled = !dirty;
    setStatus(settingsStatus, dirty ? 'Unsaved changes' : 'All settings saved');
  }

  function renderStartupTabs() {
    const list = $('#startup-tab-list');
    list.replaceChildren();
    if (!startupTabs.length) {
      const empty = document.createElement('p');
      empty.className = 'history-empty';
      empty.textContent = 'No startup tabs. Safari will open the start page.';
      list.append(empty);
      return;
    }
    for (const [index, url] of startupTabs.entries()) {
      const row = document.createElement('div');
      row.className = 'startup-tab-row';
      const details = document.createElement('div');
      const title = document.createElement('strong');
      const address = document.createElement('small');
      try { title.textContent = new URL(url).hostname; } catch (_) { title.textContent = url; }
      address.textContent = url;
      details.append(title, address);
      const remove = document.createElement('button');
      remove.className = 'mini-button remove-button';
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${url} from startup tabs`);
      remove.addEventListener('click', () => {
        startupTabs = startupTabs.filter((_item, itemIndex) => itemIndex !== index);
        renderStartupTabs();
        updateDirtyState();
      });
      row.append(details, remove);
      list.append(row);
    }
  }

  function normalizeStartupURL(value) {
    let url = value.trim();
    if (!url) return null;
    if (!/^https?:\/\//i.test(url)) {
      if (/^[a-z][a-z\d+.-]*:\/\//i.test(url)) return null;
      const protocol = /^(localhost|127(?:\.\d{1,3}){3}|\[::1\])(?::\d+)?(?:\/|$)/i.test(url) ? 'http' : 'https';
      url = `${protocol}://${url}`;
    }
    try {
      const parsed = new URL(url);
      if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname || parsed.username || parsed.password) return null;
      return parsed.href;
    } catch (_) {
      return null;
    }
  }

  async function renderHistory() {
    const list = $('#history-list');
    const historyStatus = $('#history-status');
    list.replaceChildren();
    setStatus(historyStatus, 'Loading history...');
    try {
      const result = await window.browser.settings.listHistory();
      if (!result.ok) {
        setStatus(historyStatus, result.error || 'Could not load browsing history.', true);
        return;
      }
      if (!result.history.length) {
        const empty = document.createElement('p');
        empty.className = 'history-empty';
        empty.textContent = 'No browsing history yet.';
        list.append(empty);
        setStatus(historyStatus, '');
        return;
      }
      setStatus(historyStatus, `${result.history.length} recent page${result.history.length === 1 ? '' : 's'}`);
      for (const entry of result.history) {
        const button = document.createElement('button');
        button.className = 'history-entry';
        button.type = 'button';
        const details = document.createElement('span');
        const title = document.createElement('strong');
        title.textContent = entry.title || entry.url;
        const url = document.createElement('small');
        url.textContent = entry.url;
        details.append(title, url);
        const time = document.createElement('time');
        const date = new Date(entry.time);
        time.textContent = Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
        button.append(details, time);
        button.addEventListener('click', async () => {
          try {
            const opened = await window.browser.settings.openHistoryEntry(entry.url);
            if (!opened.ok) setStatus(historyStatus, opened.error || 'Could not open that history entry.', true);
          } catch (error) {
            console.error('Could not open history entry:', error);
            setStatus(historyStatus, 'Could not open that history entry.', true);
          }
        });
        list.append(button);
      }
    } catch (error) {
      console.error('Could not load browsing history:', error);
      setStatus(historyStatus, 'Could not load browsing history. Restart Safari and try again.', true);
    }
  }

  function setControls(settings) {
    for (const control of settingControls) {
      const value = settings[control.dataset.setting];
      if (control.type === 'checkbox') control.checked = !!value;
      else control.value = String(value);
    }
    const visibleToolbarButtons = new Set(Array.isArray(settings.visibleToolbarButtons)
      ? settings.visibleToolbarButtons
      : [...document.querySelectorAll('[data-toolbar-button]')].map((control) => control.dataset.toolbarButton));
    for (const control of document.querySelectorAll('[data-toolbar-button]')) {
      control.checked = visibleToolbarButtons.has(control.dataset.toolbarButton);
    }
    updateThemeControlState();
    startupTabs = Array.isArray(settings.startupTabs) ? settings.startupTabs.slice() : [];
    $('#startup-tab-input').disabled = false;
    $('#startup-tab-form button').disabled = false;
    renderStartupTabs();
    savedSettings = collectSettings();
    settingsLoaded = true;
    updateDirtyState();
  }

  for (const control of settingControls) {
    const handleSettingChange = () => {
      updateDirtyState();
      if (control.dataset.setting === 'startPageBackground' || control.type === 'range') updateThemeControlState();
      if (['memoryBudgetGB', 'backgroundPolicy', 'backgroundSuspendMinutes'].includes(control.dataset.setting)) {
        updatePerformanceReadout();
      }
    };
    control.addEventListener('input', handleSettingChange);
    control.addEventListener('change', handleSettingChange);
  }

  for (const control of document.querySelectorAll('[data-toolbar-button]')) {
    control.addEventListener('change', updateDirtyState);
  }

  $('#choose-start-page-image').addEventListener('click', async () => {
    const button = $('#choose-start-page-image');
    button.disabled = true;
    try {
      const result = await window.browser.settings.pickStartPageImage();
      if (!result.ok) {
        setStatus(settingsStatus, result.error || 'Could not choose a background image.', true);
        return;
      }
      if (result.canceled) return;
      $('#start-page-background-image').value = result.filePath;
      updateThemeControlState();
      updateDirtyState();
    } catch (error) {
      console.error('Could not choose a Start Page image:', error);
      setStatus(settingsStatus, 'Could not choose a background image.', true);
    } finally {
      button.disabled = false;
    }
  });

  $('#remove-start-page-image').addEventListener('click', () => {
    $('#start-page-background-image').value = '';
    updateThemeControlState();
    updateDirtyState();
  });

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

  async function renderProfiles() {
    const list = $('#profile-list');
    list.replaceChildren();
    setStatus($('#profile-status'), 'Loading profiles...');
    try {
      const result = await window.browser.profiles.list();
      if (!result.ok) {
        setStatus($('#profile-status'), result.error || 'Could not load browser profiles.', true);
        return;
      }
      $('#profile-current').textContent = `Current profile: ${result.current.name}`;
      for (const profile of result.profiles) {
        const row = document.createElement('div');
        row.className = 'profile-row';
        const details = document.createElement('div');
        details.className = 'profile-row-details';
        const name = document.createElement('strong');
        name.textContent = profile.name;
        const description = document.createElement('small');
        description.textContent = profile.id === result.current.id
          ? 'Currently active'
          : 'Separate browser data';
        details.append(name, description);
        const actions = document.createElement('div');
        actions.className = 'profile-row-actions';

        if (profile.id !== result.current.id) {
          const switchButton = document.createElement('button');
          switchButton.className = 'mini-button';
          switchButton.type = 'button';
          switchButton.textContent = 'Switch';
          switchButton.addEventListener('click', () => switchProfile(profile));
          actions.append(switchButton);
        }

        const renameButton = document.createElement('button');
        renameButton.className = 'mini-button';
        renameButton.type = 'button';
        renameButton.textContent = 'Rename';
        renameButton.addEventListener('click', async () => {
          const nameInput = window.prompt('Profile name', profile.name);
          if (nameInput === null) return;
          const renamed = await window.browser.profiles.rename(profile.id, nameInput);
          if (!renamed.ok) {
            setStatus($('#profile-status'), renamed.error || 'Could not rename profile.', true);
            return;
          }
          await renderProfiles();
        });
        actions.append(renameButton);

        if (profile.id !== 'default' && profile.id !== result.current.id) {
          const deleteButton = document.createElement('button');
          deleteButton.className = 'mini-button remove-button';
          deleteButton.type = 'button';
          deleteButton.textContent = 'Delete';
          deleteButton.addEventListener('click', async () => {
            const removed = await window.browser.profiles.delete(profile.id);
            if (!removed.ok) {
              if (removed.canceled) return;
              setStatus($('#profile-status'), removed.error || 'Could not delete profile.', true);
              return;
            }
            await renderProfiles();
            if (removed.warning) setStatus($('#profile-status'), removed.warning, true);
          });
          actions.append(deleteButton);
        }
        row.append(details, actions);
        list.append(row);
      }
      setStatus($('#profile-status'), '');
    } catch (error) {
      console.error('Could not load browser profiles:', error);
      setStatus($('#profile-status'), 'Could not load browser profiles.', true);
    }
  }

  async function switchProfile(profile) {
    if (!$('#save-settings').disabled) {
      setStatus($('#profile-status'), 'Save your settings changes before switching profiles.', true);
      return;
    }
    if (!window.confirm(`Switch to "${profile.name}"? Safari will restart.`)) return;
    const result = await window.browser.profiles.switch(profile.id);
    if (!result.ok) setStatus($('#profile-status'), result.error || 'Could not switch profiles.', true);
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
      setStatus(settingsStatus, result.error || 'Could not save settings. Your changes are still here; try again.', true);
      return;
    }
    savedSettings = updates;
    if (updates.theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = updates.theme;
    updateDirtyState();
    const messages = [];
    if (result.restartRequired) messages.push('Restart Safari to apply restart-required settings.');
    if (result.extensionRequestModeChanged) {
      messages.push('Extension request-blocking mode disables Safari request-level privacy filters in regular windows.');
    }
    if (result.startupTabsChanged) messages.push('Startup tabs will open the next time Safari starts.');
    if (messages.length) setStatus(settingsStatus, `Settings saved. ${messages.join(' ')}`);
    if (activeSettingsTab === 'performance') updatePerformanceReadout();
  });

  $('#startup-tab-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const input = $('#startup-tab-input');
    const url = normalizeStartupURL(input.value);
    const startupStatus = $('#startup-tab-status');
    if (!url) {
      setStatus(startupStatus, 'Enter a valid HTTP or HTTPS website address.', true);
      return;
    }
    if (startupTabs.includes(url)) {
      setStatus(startupStatus, 'That website is already in the startup list.', true);
      return;
    }
    startupTabs.push(url);
    input.value = '';
    renderStartupTabs();
    updateDirtyState();
    setStatus(startupStatus, 'Startup tab added. Save settings to apply.');
  });

  $('#startup-tab-input').addEventListener('input', () => setStatus($('#startup-tab-status'), ''));

  $('#clear-history').addEventListener('click', async () => {
    if (!window.confirm('Clear all browsing history?')) return;
    try {
      const result = await window.browser.settings.clearHistory();
      if (!result.ok) {
        setStatus($('#history-status'), result.error || 'Could not clear browsing history.', true);
        return;
      }
      await renderHistory();
    } catch (error) {
      console.error('Could not clear browsing history:', error);
      setStatus($('#history-status'), 'Could not clear browsing history.', true);
    }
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
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const result = await window.browser.settings.addPassword({
      url: form.get('url'), username: form.get('username'), password: form.get('password'),
    });
    if (!result.ok) setStatus(passwordStatus, result.error || 'Could not save password.', true);
    else {
      formElement.reset();
      setStatus(passwordStatus, result.updated
        ? 'Password updated in the encrypted vault.'
        : 'Password saved in the encrypted vault.');
      renderPasswords();
    }
  });

  $('#profile-create-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const name = $('#profile-create-name').value;
    const result = await window.browser.profiles.create(name);
    if (!result.ok) {
      setStatus($('#profile-status'), result.error || 'Could not create profile.', true);
      return;
    }
    form.reset();
    await renderProfiles();
    setStatus($('#profile-status'), `Created "${result.profile.name}". Switch to it when ready.`);
  });

  $('#profile-export-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const passphrase = $('#profile-export-passphrase').value;
    if (passphrase !== $('#profile-export-confirm').value) {
      $('#profile-export-passphrase').value = '';
      $('#profile-export-confirm').value = '';
      setStatus($('#profile-status'), 'The backup passphrases do not match.', true);
      return;
    }
    try {
      const result = await window.browser.profiles.export(passphrase);
      if (!result.ok) setStatus($('#profile-status'), result.error || 'Could not export profile backup.', true);
      else setStatus($('#profile-status'), 'Encrypted profile backup saved.');
    } finally {
      form.reset();
    }
  });

  $('#profile-import-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const passphraseInput = $('#profile-import-passphrase');
    let result;
    try {
      result = await window.browser.profiles.import(
        $('#profile-import-name').value,
        passphraseInput.value,
      );
    } finally {
      passphraseInput.value = '';
    }
    if (!result.ok) {
      setStatus($('#profile-status'), result.error || 'Could not import profile backup.', true);
      return;
    }
    form.reset();
    await renderProfiles();
    setStatus($('#profile-status'), `Imported "${result.profile.name}" as a new profile.`);
    if (window.confirm(`Switch to "${result.profile.name}" now? Safari will restart.`)) {
      const switched = await window.browser.profiles.switch(result.profile.id);
      if (!switched.ok) setStatus($('#profile-status'), switched.error || 'Could not switch profiles.', true);
    }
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