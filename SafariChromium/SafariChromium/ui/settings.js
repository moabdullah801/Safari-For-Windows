(() => {
  const $ = (selector) => document.querySelector(selector);
  const settingsStatus = $('#settings-status');
  const passwordStatus = $('#password-status');
  const settingControls = [...document.querySelectorAll('[data-setting]')];
  const aiProviderNames = {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    google: 'Google Gemini',
    mistral: 'Mistral',
    groq: 'Groq',
    deepseek: 'DeepSeek',
    ollama: 'Ollama',
  };
  let activeSettingsTab = 'general';
  let savedSettings = {};
  let sitePermissions = {};
  let startupTabs = [];
  let settingsLoaded = false;
  let selectedAiProvider = 'openai';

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
    if (name === 'site') renderBlockedRequests();
  }

  function setStatus(element, message, error = false) {
    element.textContent = message;
    element.classList.toggle('error', error);
  }

  async function applyInterfaceLanguage() {
    const result = await window.browser.settings.getLocale();
    if (!result.ok || !result.pack) throw new Error(result.error || 'The language pack is unavailable.');
    window.WumbuLocalization.apply(result.pack.messages, result.pack.language);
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
    updates.sitePermissions = JSON.parse(JSON.stringify(sitePermissions));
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
      ['uiScale', 'ui-scale-value', '%'],
    ]) {
      const control = settingControls.find((item) => item.dataset.setting === setting);
      $(`#${outputId}`).value = `${control.value}${suffix}`;
      $(`#${outputId}`).textContent = `${control.value}${suffix}`;
    }
  }

  function settingsValueEqual(value, savedValue) {
    if (value && savedValue && typeof value === 'object' && typeof savedValue === 'object') {
      return JSON.stringify(value) === JSON.stringify(savedValue);
    }
    return value === savedValue;
  }

  function normalizePermissionOrigin(value) {
    try {
      const url = new URL(value.trim());
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname || url.username || url.password
        || url.pathname !== '/' || url.search || url.hash) return null;
      return url.origin;
    } catch (_) {
      return null;
    }
  }

  function renderSitePermissions() {
    const list = $('#site-permission-list');
    list.replaceChildren();
    for (const [origin, rules] of Object.entries(sitePermissions)) {
      const row = document.createElement('div');
      row.className = 'site-permission-row';
      const details = document.createElement('div');
      const title = document.createElement('strong');
      title.textContent = origin;
      const summary = document.createElement('small');
      const permissionNames = {
        notifications: 'Notifications',
        geolocation: 'Location',
        camera: 'Camera',
        microphone: 'Microphone',
        adBlock: 'Ads and trackers',
        popups: 'Pop-ups',
      };
      summary.textContent = Object.entries(rules)
        .map(([permission, value]) => {
          const label = permissionNames[permission] || permission;
          const state = permission === 'adBlock' || (permission === 'popups' && value === 'allow')
            ? 'allowed'
            : permission === 'popups' ? 'blocked' : value;
          return `${label}: ${state}`;
        })
        .join(' · ');
      details.append(title, summary);
      const remove = document.createElement('button');
      remove.className = 'mini-button remove-button';
      remove.type = 'button';
      remove.textContent = 'Remove rules';
      remove.addEventListener('click', () => {
        delete sitePermissions[origin];
        renderSitePermissions();
        updateDirtyState();
      });
      row.append(details, remove);
      list.append(row);
    }
    if (!list.childElementCount) {
      const empty = document.createElement('p');
      empty.className = 'history-empty';
      empty.textContent = 'No per-site permission overrides.';
      list.append(empty);
    }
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
      empty.textContent = 'No startup tabs. Wumbu will open the start page.';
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
      setStatus(historyStatus, 'Could not load browsing history. Restart Wumbu and try again.', true);
    }
  }

  async function renderBlockedRequests() {
    const list = $('#blocked-requests-list');
    const status = $('#blocked-requests-status');
    list.replaceChildren();
    setStatus(status, 'Loading blocked requests...');
    try {
      const result = await window.browser.settings.listBlockedRequests();
      if (!result.ok) {
        setStatus(status, result.error || 'Could not load blocked requests.', true);
        return;
      }
      if (!result.entries.length) {
        const empty = document.createElement('p');
        empty.className = 'history-empty';
        empty.textContent = savedSettings.extensionWebRequestCompatibilityMode
          ? 'Wumbu request filters are paused while extension request-blocking compatibility is enabled.'
          : 'No blocked requests recorded in this session.';
        list.append(empty);
        setStatus(status, '');
        return;
      }
      setStatus(status, `${result.entries.length} recent blocked request group${result.entries.length === 1 ? '' : 's'}`);
      for (const entry of result.entries) {
        const row = document.createElement('div');
        row.className = 'blocked-request-entry';
        const details = document.createElement('span');
        const host = document.createElement('strong');
        host.textContent = entry.host;
        const source = document.createElement('small');
        source.textContent = `Requested by ${entry.sourceHost || 'unknown page'} · ${entry.resourceType} · ${entry.count} blocked`;
        details.append(host, source);
        const time = document.createElement('time');
        const date = new Date(entry.lastBlockedAt);
        time.textContent = Number.isNaN(date.getTime()) ? '' : date.toLocaleString();
        row.append(details, time);
        list.append(row);
      }
    } catch (error) {
      console.error('Could not load blocked requests:', error);
      setStatus(status, 'Could not load blocked requests. Restart Wumbu and try again.', true);
    }
  }

  function setControls(settings) {
    for (const control of settingControls) {
      const value = settings[control.dataset.setting];
      if (control.type === 'checkbox') control.checked = !!value;
      else control.value = String(value);
    }
    applySettingsCustomization(settings);
    const visibleToolbarButtons = new Set(Array.isArray(settings.visibleToolbarButtons)
      ? settings.visibleToolbarButtons
      : [...document.querySelectorAll('[data-toolbar-button]')].map((control) => control.dataset.toolbarButton));
    for (const control of document.querySelectorAll('[data-toolbar-button]')) {
      control.checked = visibleToolbarButtons.has(control.dataset.toolbarButton);
    }
    updateThemeControlState();
    $('#widevine-status').textContent = settings.widevineStatus || 'Widevine status is not available until Wumbu restarts.';
    startupTabs = Array.isArray(settings.startupTabs) ? settings.startupTabs.slice() : [];
    sitePermissions = settings.sitePermissions && typeof settings.sitePermissions === 'object'
      ? JSON.parse(JSON.stringify(settings.sitePermissions))
      : {};
    $('#startup-tab-input').disabled = false;
    $('#startup-tab-form button').disabled = false;
    renderStartupTabs();
    renderSitePermissions();
    savedSettings = collectSettings();
    settingsLoaded = true;
    updateDirtyState();
  }

  function applySettingsCustomization(ui) {
    const root = document.documentElement;
    window.WumbuThemeColors.applyUiColors(root, ui, [
      ['uiBarColor', '--page'],
      ['uiSurfaceColor', '--surface'],
      ['uiTextColor', '--ink'],
      ['uiMutedColor', '--muted'],
      ['uiAccentColor', '--accent'],
      ['uiBorderColor', '--line'],
    ]);
    document.body.style.zoom = `${Number.isInteger(ui.uiScale) ? ui.uiScale : 100}%`;
    let style = document.getElementById('custom-ui-css-preview');
    if (!style) {
      style = document.createElement('style');
      style.id = 'custom-ui-css-preview';
      root.append(style);
    }
    style.textContent = typeof ui.customUiCss === 'string' ? ui.customUiCss : '';
  }

  async function loadAiConfig() {
    try {
      const result = await window.browser.settings.getAiConfig();
      if (!result.ok) {
        setStatus($('#ai-config-status'), result.error || 'Could not load AI configuration.', true);
        return;
      }
      $('#ai-agent-name').value = result.agentName || '';
      if (result.provider) $('#ai-provider').value = result.provider;
      $('#ai-model').value = result.model || '';
      selectedAiProvider = $('#ai-provider').value;
      updateAiProviderFields();
      $('#clear-ai-config').disabled = !result.configured;
      setStatus($('#ai-config-status'), result.configured
        ? result.provider === 'ollama'
          ? 'Using local Ollama. No API key is stored.'
          : 'An API key is saved encrypted on this device. The key is never shown here.'
        : 'No AI provider is configured.');
    } catch (error) {
      console.error('Could not load AI configuration:', error);
      setStatus($('#ai-config-status'), 'Could not load AI configuration.', true);
    }
  }

  function updateAiProviderFields() {
    const usesLocalModel = $('#ai-provider').value === 'ollama';
    $('#ai-api-key').disabled = usesLocalModel;
    $('#ai-api-key-label').textContent = usesLocalModel ? 'API key (not needed)' : 'API key';
    $('#ai-api-key').placeholder = usesLocalModel
      ? 'Ollama does not use an API key'
      : "Enter this provider's API key; blank keeps the saved key";
  }

  $('#ai-provider').addEventListener('change', () => {
    if (selectedAiProvider !== $('#ai-provider').value) {
      $('#ai-api-key').value = '';
      $('#ai-model').value = '';
      selectedAiProvider = $('#ai-provider').value;
    }
    updateAiProviderFields();
  });
  updateAiProviderFields();

  for (const control of settingControls) {
    const handleSettingChange = () => {
      applySettingsCustomization(collectSettings());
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

  $('#site-permission-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const originInput = $('#site-permission-origin');
    const origin = normalizePermissionOrigin(originInput.value);
    if (!origin) {
      setStatus($('#site-permission-status'), 'Enter an exact origin such as https://example.com with no path.', true);
      return;
    }
    const rules = {};
    for (const control of document.querySelectorAll('[data-site-permission]')) {
      if (control.value !== 'default') rules[control.dataset.sitePermission] = control.value;
      control.value = 'default';
    }
    if (Object.keys(rules).length) sitePermissions[origin] = rules;
    else delete sitePermissions[origin];
    originInput.value = '';
    renderSitePermissions();
    updateDirtyState();
    setStatus($('#site-permission-status'), 'Site rules updated. Select Save settings to apply them.');
  });

  $('#clear-site-data-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = $('#clear-site-data-origin');
    const origin = normalizePermissionOrigin(input.value);
    if (!origin) {
      setStatus($('#clear-site-data-status'), 'Enter an exact origin such as https://example.com with no path.', true);
      return;
    }
    if (!window.confirm(`Clear stored data for ${origin}? This may sign you out or reset the site.`)) return;
    const button = $('#clear-site-data-form button');
    button.disabled = true;
    try {
      const result = await window.browser.settings.clearSiteData(origin);
      if (!result.ok) {
        setStatus($('#clear-site-data-status'), result.error || 'Could not clear site data.', true);
        return;
      }
      setStatus($('#clear-site-data-status'), `Stored data cleared for ${origin}. Reload open tabs for this site.`);
    } catch (error) {
      console.error('Could not clear site data:', error);
      setStatus($('#clear-site-data-status'), 'Could not clear site data.', true);
    } finally {
      button.disabled = false;
    }
  });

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

  $('#ai-config-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const submit = form.querySelector('[type="submit"]');
    submit.disabled = true;
    try {
      const result = await window.browser.settings.saveAiConfig({
        agentName: $('#ai-agent-name').value,
        provider: $('#ai-provider').value,
        model: $('#ai-model').value,
        apiKey: $('#ai-api-key').value,
      });
      if (!result.ok) {
        setStatus($('#ai-config-status'), result.error || 'Could not save AI configuration.', true);
        return;
      }
      $('#ai-api-key').value = '';
      $('#clear-ai-config').disabled = false;
      $('#ai-agent-name').value = result.agentName;
      $('#ai-provider').value = result.provider;
      $('#ai-model').value = result.model;
      selectedAiProvider = result.provider;
      updateAiProviderFields();
      const providerName = aiProviderNames[result.provider] || result.provider;
      setStatus($('#ai-config-status'), result.provider === 'ollama'
        ? `Saved ${result.agentName} for local Ollama. No API key is stored.`
        : `Saved ${result.agentName}. The ${providerName} API key is encrypted on this device.`);
    } catch (error) {
      console.error('Could not save AI configuration:', error);
      setStatus($('#ai-config-status'), 'Could not save AI configuration.', true);
    } finally {
      submit.disabled = false;
    }
  });

  $('#clear-ai-config').addEventListener('click', async () => {
    if (!window.confirm('Remove the saved AI configuration from this device?')) return;
    const button = $('#clear-ai-config');
    button.disabled = true;
    try {
      const result = await window.browser.settings.clearAiConfig();
      if (!result.ok) {
        setStatus($('#ai-config-status'), result.error || 'Could not remove the saved AI configuration.', true);
        button.disabled = false;
        return;
      }
      $('#ai-api-key').value = '';
      $('#ai-agent-name').value = '';
      $('#ai-model').value = '';
      $('#ai-provider').value = 'openai';
      selectedAiProvider = 'openai';
      updateAiProviderFields();
      setStatus($('#ai-config-status'), 'Saved AI configuration removed from this device.');
      const assistantEnabled = settingControls.find((control) => control.dataset.setting === 'aiAssistantEnabled');
      assistantEnabled.checked = false;
      if (savedSettings) savedSettings.aiAssistantEnabled = false;
      updateDirtyState();
    } catch (error) {
      console.error('Could not remove AI configuration:', error);
      setStatus($('#ai-config-status'), 'Could not remove the saved AI configuration.', true);
      button.disabled = false;
    }
  });

  async function updatePerformanceReadout() {
    if (activeSettingsTab !== 'performance') return;
    const sample = await window.browser.settings.samplePerformance();
    if (!sample.ok) return;
    $('#performance-readout').textContent = `Wumbu is using about ${sample.memoryMB} MB RAM and ${sample.cpuPercent}% CPU. Target: ${sample.targetGB} GB. `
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
    if (!window.confirm(`Switch to "${profile.name}"? Wumbu will restart.`)) return;
    const result = await window.browser.profiles.switch(profile.id);
    if (!result.ok) setStatus($('#profile-status'), result.error || 'Could not switch profiles.', true);
  }

  window.browser.settings.get().then((settings) => {
    if (!settings) {
      setStatus(settingsStatus, 'Could not load settings from Wumbu.', true);
      return;
    }
    if (settings.theme === 'light' || settings.theme === 'dark') document.documentElement.dataset.theme = settings.theme;
    $('#app-version').textContent = `Wumbu ${settings.appVersion} · Electron ${settings.electronVersion}`;
    $('#update-status').textContent = settings.updateStatus;
    $('#hardware-info').textContent = `Detected ${settings.hardwareInfo.memoryGB} GB RAM and ${settings.hardwareInfo.cpuCores} logical CPUs.`;
    setControls(settings);
    applyInterfaceLanguage().catch((error) => {
      console.error('Could not apply the selected interface language:', error);
      setStatus(settingsStatus, 'Could not load the selected language pack. Try again or choose English.', true);
    });
    loadAiConfig();
    $('#default-status').textContent = settings.defaultBrowser
      ? 'Wumbu has registered HTTP handling. Windows may require confirmation in Default apps.'
      : 'Choose Wumbu in Windows Default apps to open web links here.';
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
    setStatus(settingsStatus, 'Could not load settings from Wumbu. Restart Wumbu and try again.', true);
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
    try {
      await applyInterfaceLanguage();
    } catch (error) {
      console.error('Could not apply the selected interface language:', error);
      setStatus(settingsStatus, 'Settings were saved, but the selected language could not be loaded.', true);
    }
    const messages = [];
    if (result.widevineChanged) {
      messages.push(updates.widevineEnabled
        ? 'Restart Wumbu to apply restart-required settings and initialize Widevine; the first setup may download the CDM.'
        : 'Restart Wumbu to apply restart-required settings and stop Widevine component checks.');
      $('#widevine-status').textContent = updates.widevineEnabled
        ? 'Restart Wumbu to initialize the Widevine component.'
        : 'Widevine component checks will stop after restart.';
    }
    if (result.restartRequired && !result.widevineChanged && !result.websiteLanguageChanged) {
      messages.push('Restart Wumbu to apply restart-required settings.');
    }
    if (result.websiteLanguageChanged) {
      messages.push('Restart Wumbu for websites to use the selected language in their request headers and navigator.language.');
    }
    if (result.extensionRequestModeChanged) {
      messages.push('Extension request-blocking mode disables Wumbu request-level privacy filters in regular windows.');
    }
    if (result.startupTabsChanged) messages.push('Startup tabs will open the next time Wumbu starts.');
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

  $('#refresh-blocked-requests').addEventListener('click', renderBlockedRequests);
  $('#clear-blocked-requests').addEventListener('click', async () => {
    try {
      const result = await window.browser.settings.clearBlockedRequests();
      if (!result.ok) {
        setStatus($('#blocked-requests-status'), result.error || 'Could not clear the blocked-request list.', true);
        return;
      }
      await renderBlockedRequests();
    } catch (error) {
      console.error('Could not clear blocked requests:', error);
      setStatus($('#blocked-requests-status'), 'Could not clear the blocked-request list.', true);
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

  $('#import-bookmarks').addEventListener('click', async () => {
    const status = $('#bookmark-import-status');
    try {
      const result = await window.browser.settings.importBookmarks();
      if (result.canceled) return;
      if (!result.ok) {
        setStatus(status, result.error || 'Bookmark import failed.', true);
        return;
      }
      setStatus(status, `Imported ${result.imported} bookmarks; skipped ${result.skipped} duplicates.`);
    } catch (error) {
      console.error('Could not import browser bookmarks:', error);
      setStatus(status, 'Could not import bookmarks. Try exporting the bookmarks as HTML and importing again.', true);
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
    if (window.confirm(`Switch to "${result.profile.name}" now? Wumbu will restart.`)) {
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