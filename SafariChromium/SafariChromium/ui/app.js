// Toolbar UI. Pure view: it renders state sent by main.js and sends commands back.
(() => {
  const $ = (id) => document.getElementById(id);
  const tabsEl = $('tabs');
  const address = $('address');
  const findInput = $('find-input');
  let findTimer = null;
  const optionalToolbarButtons = {
    shield: 'shield',
    downloads: 'downloads-button',
    media: 'media-button',
    extensions: 'extensions',
    print: 'print',
    bookmark: 'bookmark',
    passwords: 'passwords',
    group: 'group-tab',
    more: 'dots',
    split: 'split-screen',
    private: 'private-tab',
    newtab: 'new-tab',
  };

  let state = {
    tabs: [], groups: [], splitTabIds: [], activeId: null, url: '',
    canBack: false, canForward: false, loading: false,
    isPrivate: false, maximized: false, fullscreen: false, requestsBlocked: 0, blockerOn: true,
    windowIsPrivate: false,
    extensionWebRequestCompatibilityMode: false,
    theme: 'system',
    liquidGlass: false,
    simpleMode: false,
    glassTransparency: 35,
    glassDistortion: 50,
    visibleToolbarButtons: Object.keys(optionalToolbarButtons),
    downloads: [],
    workspaces: [],
    musicPopupEnabled: false,
  };
  let editingGroup = false; // don't rebuild the tab strip while a group is being renamed
  let draggingTabId = null;
  let appliedLanguage = '';

  const send = (name, payload) => window.browser.send(name, payload);
  const translate = (key, fallback) => window.WumbuLocalization.translate(key, fallback);

  function applyUiCustomization(ui) {
    const root = document.documentElement;
    const scale = Number.isInteger(ui.uiScale) && ui.uiScale >= 80 && ui.uiScale <= 120 ? ui.uiScale : 100;
    root.style.zoom = `${scale}%`;
    window.WumbuThemeColors.applyUiColors(root, ui, [
      ['uiBarColor', '--bar'],
      ['uiSurfaceColor', '--field'],
      ['uiTextColor', '--text'],
      ['uiMutedColor', '--muted'],
      ['uiAccentColor', '--accent'],
      ['uiBorderColor', '--border'],
    ]);
    let style = document.getElementById('custom-ui-css');
    if (!style) {
      style = document.createElement('style');
      style.id = 'custom-ui-css';
      root.append(style);
    }
    style.textContent = typeof ui.customUiCss === 'string' ? ui.customUiCss : '';
  }

  window.browser.onState((next) => {
    state = next;
    if (next.language && next.language !== appliedLanguage) {
      appliedLanguage = next.language;
      window.browser.settings.getLocale().then((result) => {
        if (!result.ok || !result.pack) throw new Error(result.error || 'The language pack is unavailable.');
        window.WumbuLocalization.apply(result.pack.messages, result.pack.language);
      }).catch((error) => {
        console.error('Could not apply the toolbar language:', error);
      });
    }
    applyUiCustomization(state);
    render();
  });
  window.browser.onFocusAddress(() => {
    address.focus();
    address.select();
  });

  function shortUrl(url) {
    if (!url) return '';
    try { return new URL(url).hostname.replace(/^www\./, ''); }
    catch (_) { return url; }
  }

  function renderTabSearchResults() {
    tabSearchResults.replaceChildren();
    const query = tabSearchInput.value.trim().toLocaleLowerCase();
    const matches = state.tabs.filter((tab) => !query
      || `${tab.title || ''} ${tab.url || ''}`.toLocaleLowerCase().includes(query));
    if (!matches.length) {
      const empty = document.createElement('p');
      empty.className = 'workspace-list-empty';
      empty.textContent = 'No matching open tabs.';
      tabSearchResults.append(empty);
      return;
    }
    selectedSearchResult = Math.min(selectedSearchResult, matches.length - 1);
    for (const [index, tab] of matches.entries()) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'tab-search-entry';
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', String(index === selectedSearchResult));
      const details = document.createElement('span');
      const title = document.createElement('strong');
      const url = document.createElement('small');
      title.textContent = tab.title || 'New Tab';
      url.textContent = tab.url || '';
      details.append(title, url);
      button.append(details);
      button.addEventListener('click', () => {
        send('tab:select', { id: tab.id });
        closeTabSearch();
      });
      tabSearchResults.append(button);
    }
    tabSearchResults.children[selectedSearchResult]?.scrollIntoView({ block: 'nearest' });
  }

  function openTabSearch() {
    tabSearchDialog.hidden = false;
    tabSearchInput.value = '';
    selectedSearchResult = 0;
    renderTabSearchResults();
    tabSearchInput.focus();
  }

  function closeTabSearch() {
    tabSearchDialog.hidden = true;
    $('tab-search-button').focus();
  }

  function renderWorkspaces() {
    workspaceList.replaceChildren();
    const workspaces = Array.isArray(state.workspaces) ? state.workspaces : [];
    if (!workspaces.length) {
      const empty = document.createElement('p');
      empty.className = 'workspace-list-empty';
      empty.textContent = 'No saved workspaces yet.';
      workspaceList.append(empty);
      return;
    }
    for (const workspace of workspaces) {
      const row = document.createElement('div');
      row.className = 'workspace-entry';
      const details = document.createElement('span');
      details.className = 'workspace-entry-details';
      const title = document.createElement('strong');
      const count = document.createElement('small');
      title.textContent = workspace.name;
      count.textContent = `${workspace.tabCount} saved tabs`;
      details.append(title, count);
      const actions = document.createElement('span');
      actions.className = 'workspace-entry-actions';
      const open = document.createElement('button');
      open.type = 'button';
      open.textContent = 'Open';
      open.addEventListener('click', () => send('workspaces:open', { id: workspace.id }));
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove workspace ${workspace.name}`);
      remove.addEventListener('click', () => send('workspaces:delete', { id: workspace.id }));
      actions.append(open, remove);
      row.append(details, actions);
      workspaceList.append(row);
    }
  }

  function openWorkspaces() {
    renderWorkspaces();
    $('workspace-status').textContent = state.windowIsPrivate
      ? 'Saving is disabled in private windows.'
      : 'Private tabs are excluded; only HTTP and HTTPS tabs are saved.';
    $('workspace-status').classList.remove('error');
    $('workspace-name').value = '';
    $('workspace-name').disabled = !!state.windowIsPrivate;
    $('workspace-save-form').querySelector('button').disabled = !!state.windowIsPrivate;
    workspacesDialog.hidden = false;
    $('workspace-name').focus();
  }

  function closeWorkspaces() {
    workspacesDialog.hidden = true;
    $('workspaces-button').focus();
  }

  function submitFind(forward = true, findNext = false) {
    if (findTimer) clearTimeout(findTimer);
    send('find:search', { query: findInput.value, forward, findNext });
  }

  function closeFindBar() {
    if (findTimer) clearTimeout(findTimer);
    findInput.value = '';
    $('find-count').textContent = '0 matches';
    $('find-bar').hidden = true;
    $('chrome').classList.remove('find-open');
    send('find:close');
  }

  window.browser.onFindOpen(() => {
    $('find-bar').hidden = false;
    $('chrome').classList.add('find-open');
    findInput.focus();
    findInput.select();
  });
  window.browser.onFindClose(() => {
    $('find-bar').hidden = true;
    $('chrome').classList.remove('find-open');
  });
  window.browser.onFindResult((result) => {
    if (result.query !== findInput.value) return;
    const count = Number(result.matches) || 0;
    const active = Number(result.activeMatchOrdinal) || 0;
    $('find-count').textContent = count
      ? `${active} of ${count}`
      : (result.query ? 'No matches' : '0 matches');
  });

  function render() {
    document.body.classList.toggle('private', state.isPrivate);
    document.body.classList.toggle('fullscreen', state.fullscreen);
    document.body.classList.toggle('liquid-glass', state.liquidGlass);
    document.body.classList.toggle('simple-mode', state.simpleMode);
    $('chrome').classList.toggle('find-open', !!state.findBarVisible);
    $('find-bar').hidden = !state.findBarVisible;
    document.documentElement.classList.toggle('liquid-glass', state.liquidGlass);
    const transparency = Number.isInteger(state.glassTransparency) ? state.glassTransparency : 35;
    const distortion = Number.isInteger(state.glassDistortion) ? state.glassDistortion : 50;
    document.documentElement.style.setProperty('--glass-opacity', `${100 - transparency}%`);
    document.documentElement.style.setProperty('--glass-warp-opacity', `${distortion * 0.32}%`);
    document.documentElement.style.setProperty('--glass-blur', `${8 + distortion * 0.16}px`);
    document.documentElement.style.setProperty('--glass-field-blur', `${6 + distortion * 0.12}px`);
    document.documentElement.style.setProperty('--glass-tab-blur', `${4 + distortion * 0.1}px`);
    document.documentElement.style.setProperty('--glass-saturation', `${160 + distortion * 0.8}%`);
    const visibleToolbarButtons = new Set(state.visibleToolbarButtons || []);
    for (const [name, id] of Object.entries(optionalToolbarButtons)) {
      $(id).hidden = !visibleToolbarButtons.has(name);
    }
    if (state.theme === 'system') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.dataset.theme = state.theme;

    $('back').disabled = !state.canBack;
    $('forward').disabled = !state.canForward;
    $('reload').dataset.mode = state.loading ? 'stop' : 'reload';
    $('reload').title = state.loading ? 'Stop' : 'Reload';
    $('max').textContent = '';
    $('max').innerHTML = state.maximized
      ? '<svg viewBox="0 0 10 10"><path d="M3 1.5h5.5V7M1.5 3h5.5v5.5H1.5z"/></svg>'
      : '<svg viewBox="0 0 10 10"><rect x="1.5" y="1.5" width="7" height="7"/></svg>';
    $('fullscreen').title = state.fullscreen ? 'Exit full screen (F11)' : 'Enter full screen (F11)';
    $('fullscreen').setAttribute('aria-label', state.fullscreen ? 'Exit full screen' : 'Enter full screen');
    $('fullscreen').innerHTML = state.fullscreen
      ? '<svg viewBox="0 0 16 16"><path d="M6 2v4H2m8-4v4h4m-8 8v-4H2m8 4v-4h4"/></svg>'
      : '<svg viewBox="0 0 16 16"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg>';

    $('shield').classList.toggle('off', !state.blockerOn);
    $('shield').disabled = !!state.extensionWebRequestCompatibilityMode;
    $('shield').title = state.blockerOn
      ? `Content blocker on. Requests blocked: ${state.requestsBlocked}. Click to turn off.`
      : state.extensionWebRequestCompatibilityMode
        ? 'Wumbu request filters are off to allow extension blockers.'
        : 'Content blocker is off. Click to turn on.';
    $('shield-count').textContent = state.requestsBlocked;
    $('bookmark').classList.toggle('bookmarked', state.isBookmarked);
    $('bookmark').title = state.isBookmarked ? translate('removeBookmark', 'Remove bookmark') : translate('bookmarkPage', 'Bookmark this page');

    if (document.activeElement !== address) address.value = shortUrl(state.url);
    renderTabs();
    if (!tabSearchDialog.hidden) renderTabSearchResults();
    if (!workspacesDialog.hidden) renderWorkspaces();
    renderDownloadBadge();
  }

  function renderDownloadBadge() {
    const entries = state.downloads || [];
    const pending = entries.filter((entry) => ['Downloading', 'Scanning', 'Choose save location'].includes(entry.status)).length;
    const flagged = entries.filter((entry) => entry.status === 'Flagged').length;
    const badge = $('download-badge');
    const badgeCount = pending || flagged;
    badge.hidden = badgeCount === 0;
    badge.textContent = flagged ? '!' : (pending > 9 ? '9+' : String(pending));
    $('downloads-button').classList.toggle('has-downloads', badgeCount > 0);
    $('downloads-button').classList.toggle('has-flagged-download', flagged > 0);
    $('downloads-button').title = flagged ? `${flagged} download${flagged === 1 ? '' : 's'} flagged for review` : translate('downloads', 'Downloads');
    $('media-button').hidden = !state.musicPopupEnabled;
  }

  function renderTabs() {
    if (editingGroup || draggingTabId !== null) return;
    const previousRects = new Map([...tabsEl.querySelectorAll('.tab')].map((el) => [el.dataset.tabId, el.getBoundingClientRect()]));
    tabsEl.replaceChildren();
    let lastGroupId = null;
    for (const tab of state.tabs) {
      const group = state.groups.find((g) => g.id === tab.groupId) || null;
      if (group && group.id !== lastGroupId) tabsEl.appendChild(groupLabel(group));
      lastGroupId = group ? group.id : null;
      tabsEl.appendChild(tabElement(tab, group));
    }
    for (const el of tabsEl.querySelectorAll('.tab')) {
      const previous = previousRects.get(el.dataset.tabId);
      if (!previous) continue;
      const current = el.getBoundingClientRect();
      const offsetX = previous.left - current.left;
      const offsetY = previous.top - current.top;
      if (!offsetX && !offsetY) continue;
      el.style.transition = 'none';
      el.style.transform = `translate(${offsetX}px, ${offsetY}px)`;
      el.getBoundingClientRect();
      requestAnimationFrame(() => {
        el.style.transition = '';
        el.style.transform = '';
      });
    }
    const active = tabsEl.querySelector('.tab.active');
    if (active) active.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }

  function tabElement(tab, group) {
    const el = document.createElement('div');
    el.className = 'tab'
      + (tab.id === state.activeId ? ' active' : '')
      + (state.splitTabIds.includes(tab.id) ? ' split-active' : '')
      + (tab.isPrivate ? ' private-tab' : '')
      + (tab.isPinned ? ' pinned' : '')
      + (group ? ' grouped' : '')
      + (tab.hibernated ? ' hibernated' : '');
    if (group) el.style.setProperty('--gc', group.color);
    el.title = `${tab.title || 'New Tab'}${tab.isPrivate ? ' (Private)' : ''}${tab.hibernated ? ' (reloads when selected)' : ''}`;
    if (tab.isPinned) el.title += ' (Pinned)';
    el.setAttribute('role', 'tab');
    el.dataset.tabId = String(tab.id);
    el.draggable = !tab.isPinned;

    el.addEventListener('dragstart', (event) => {
      if (event.target.closest('button')) { event.preventDefault(); return; }
      draggingTabId = tab.id;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', String(tab.id));
      requestAnimationFrame(() => el.classList.add('dragging'));
    });
    el.addEventListener('dragend', () => {
      draggingTabId = null;
      renderTabs();
    });
    el.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      el.classList.add('drag-over');
    });
    el.addEventListener('dragleave', (event) => {
      if (!el.contains(event.relatedTarget)) el.classList.remove('drag-over');
    });
    el.addEventListener('drop', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const sourceId = Number(event.dataTransfer.getData('text/plain')) || draggingTabId;
      el.classList.remove('drag-over');
      draggingTabId = null;
      if (sourceId !== null) send('tab:drop', { sourceId, targetId: tab.id });
    });

    el.addEventListener('click', () => send('tab:select', { id: tab.id }));
    el.addEventListener('contextmenu', (event) => {
      event.preventDefault();
      send('tab:context-menu', { id: tab.id });
    });
    el.addEventListener('auxclick', (event) => {
      if (event.button === 1) {
        event.preventDefault();
        send('tab:close', { id: tab.id });
      }
    });

    const icon = document.createElement('span');
    icon.className = 'tab-icon' + (tab.loading ? ' spin' : '');
    if (!tab.loading && tab.favicon) {
      const img = document.createElement('img');
      img.src = tab.favicon;
      img.alt = '';
      img.addEventListener('error', () => img.remove());
      icon.appendChild(img);
    } else if (!tab.loading) {
      icon.innerHTML = '<svg viewBox="0 0 16 16"><circle cx="8" cy="8" r="6"/><path d="M2 8h12M8 2c2 2.2 2 9.8 0 12M8 2c-2 2.2-2 9.8 0 12"/></svg>';
    }

    const title = document.createElement('span');
    title.className = 'tab-title';
    title.textContent = tab.title || 'New Tab';

    const close = document.createElement('button');
    close.className = 'tab-close';
    close.setAttribute('aria-label', 'Close tab');
    close.textContent = '✕';
    close.addEventListener('click', (event) => {
      event.stopPropagation();
      send('tab:close', { id: tab.id });
    });

    el.append(icon, title, close);
    return el;
  }

  function groupLabel(group) {
    const el = document.createElement('div');
    el.className = 'group-label';
    el.style.setProperty('--gc', group.color);
    el.textContent = group.name;
    el.title = 'Double-click to rename';
    el.addEventListener('dragover', (event) => {
      event.preventDefault();
      event.dataTransfer.dropEffect = 'move';
      el.classList.add('drag-over');
    });
    el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
    el.addEventListener('drop', (event) => {
      event.preventDefault();
      event.stopPropagation();
      const sourceId = Number(event.dataTransfer.getData('text/plain')) || draggingTabId;
      el.classList.remove('drag-over');
      draggingTabId = null;
      if (sourceId !== null) send('tab:drop', { sourceId, groupId: group.id });
    });

    el.addEventListener('dblclick', () => {
      editingGroup = true;
      el.contentEditable = 'true';
      el.focus();
      const range = document.createRange();
      range.selectNodeContents(el);
      const selection = window.getSelection();
      selection.removeAllRanges();
      selection.addRange(range);

      const finish = () => {
        el.contentEditable = 'false';
        editingGroup = false;
        send('group:rename', { id: group.id, name: el.textContent });
      };
      el.addEventListener('blur', finish, { once: true });
      el.addEventListener('keydown', (event) => {
        if (event.key === 'Enter') { event.preventDefault(); el.blur(); }
        if (event.key === 'Escape') { el.textContent = group.name; el.blur(); }
      });
    });
    return el;
  }

  tabsEl.addEventListener('dragover', (event) => {
    if (event.target === tabsEl) event.preventDefault();
  });
  tabsEl.addEventListener('drop', (event) => {
    if (event.target !== tabsEl) return;
    event.preventDefault();
    const sourceId = Number(event.dataTransfer.getData('text/plain')) || draggingTabId;
    draggingTabId = null;
    if (sourceId !== null) send('tab:drop', { sourceId });
  });

  // ---------- toolbar buttons ----------
  $('back').addEventListener('click', () => send('nav', { action: 'back' }));
  $('forward').addEventListener('click', () => send('nav', { action: 'forward' }));
  $('reload').addEventListener('click', () => send('nav', { action: state.loading ? 'stop' : 'reload' }));
  $('new-tab').addEventListener('click', () => send('tab:new'));
  $('private-tab').addEventListener('click', () => send('tab:new-private'));
  const splitDialog = $('split-dialog');
  const splitTabList = $('split-tab-list');
  const splitSelectionCount = $('split-selection-count');
  const splitApply = $('split-apply');
  let splitSelection = new Set();
  const tabSearchDialog = $('tab-search-dialog');
  const tabSearchInput = $('tab-search-input');
  const tabSearchResults = $('tab-search-results');
  let selectedSearchResult = 0;
  const workspacesDialog = $('workspaces-dialog');
  const workspaceList = $('workspace-list');

  function updateSplitSelection() {
    const count = splitSelection.size;
    splitSelectionCount.textContent = count < 2
      ? 'Select at least two tabs'
      : `${count} tabs selected`;
    splitApply.disabled = count < 2;
  }

  function openSplitDialog() {
    splitSelection = new Set(state.splitTabIds.length
      ? state.splitTabIds
      : (state.activeId === null ? [] : [state.activeId]));
    splitTabList.replaceChildren();
    for (const tab of state.tabs) {
      const label = document.createElement('label');
      label.className = 'split-tab-option';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = splitSelection.has(tab.id);
      checkbox.addEventListener('change', () => {
        if (checkbox.checked) splitSelection.add(tab.id);
        else splitSelection.delete(tab.id);
        updateSplitSelection();
      });
      const title = document.createElement('span');
      title.textContent = tab.title || 'New Tab';
      label.append(checkbox, title);
      splitTabList.append(label);
    }
    $('split-exit').hidden = state.splitTabIds.length < 2;
    splitDialog.hidden = false;
    send('split:picker', { open: true });
    updateSplitSelection();
    $('split-cancel').focus();
  }

  window.browser.onOpenSplitPicker(openSplitDialog);

  function closeSplitDialog() {
    splitDialog.hidden = true;
    send('split:picker', { open: false });
    $('split-screen').focus();
  }

  $('split-screen').addEventListener('click', openSplitDialog);
  $('tab-search-button').addEventListener('click', openTabSearch);
  $('workspaces-button').addEventListener('click', openWorkspaces);
  $('ai-assistant').addEventListener('click', () => send('ai-assistant:open'));
  $('split-close').addEventListener('click', closeSplitDialog);
  $('split-cancel').addEventListener('click', closeSplitDialog);
  splitDialog.addEventListener('click', (event) => {
    if (event.target === splitDialog) closeSplitDialog();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !splitDialog.hidden) closeSplitDialog();
  });
  splitApply.addEventListener('click', () => {
    send('split:start', { tabIds: [...splitSelection] });
    closeSplitDialog();
  });
  window.browser.onOpenTabSearch(openTabSearch);
  window.browser.onOpenWorkspaces(openWorkspaces);
  window.browser.onWorkspaceResult((result) => {
    const status = $('workspace-status');
    status.textContent = result.message || result.error || '';
    status.classList.toggle('error', !result.ok);
    const message = result.message || '';
    if (result.ok && message.startsWith('Opened workspace')) closeWorkspaces();
    if (result.ok && message.startsWith('Workspace "')) $('workspace-name').value = '';
  });
  $('tab-search-close').addEventListener('click', closeTabSearch);
  $('tab-search-input').addEventListener('input', () => {
    selectedSearchResult = 0;
    renderTabSearchResults();
  });
  $('tab-search-input').addEventListener('keydown', (event) => {
    const entries = [...tabSearchResults.querySelectorAll('.tab-search-entry')];
    if (event.key === 'Escape') {
      event.preventDefault();
      closeTabSearch();
    } else if (event.key === 'ArrowDown' && entries.length) {
      event.preventDefault();
      selectedSearchResult = (selectedSearchResult + 1) % entries.length;
      renderTabSearchResults();
    } else if (event.key === 'ArrowUp' && entries.length) {
      event.preventDefault();
      selectedSearchResult = (selectedSearchResult + entries.length - 1) % entries.length;
      renderTabSearchResults();
    } else if (event.key === 'Enter' && entries.length) {
      event.preventDefault();
      entries[selectedSearchResult]?.click();
    }
  });
  tabSearchDialog.addEventListener('click', (event) => {
    if (event.target === tabSearchDialog) closeTabSearch();
  });
  $('workspaces-close').addEventListener('click', closeWorkspaces);
  $('workspace-save-form').addEventListener('submit', (event) => {
    event.preventDefault();
    send('workspaces:save', { name: $('workspace-name').value });
  });
  workspacesDialog.addEventListener('click', (event) => {
    if (event.target === workspacesDialog) closeWorkspaces();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape') return;
    if (!tabSearchDialog.hidden) closeTabSearch();
    if (!workspacesDialog.hidden) closeWorkspaces();
  });
  $('split-exit').addEventListener('click', () => {
    send('split:exit');
    closeSplitDialog();
  });
  $('downloads-button').addEventListener('click', () => send('open-downloads'));
  $('media-button').addEventListener('click', () => send('open-media'));
  $('group-tab').addEventListener('click', () => send('group:new-active'));
  $('settings').addEventListener('click', () => send('open-settings'));
  $('extensions').addEventListener('click', (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    send('extensions:menu', { x: rect.left, y: rect.bottom });
  });
  $('bookmark').addEventListener('click', () => send('bookmark:toggle'));
  $('passwords').addEventListener('click', (event) => {
    const rect = event.currentTarget.getBoundingClientRect();
    send('passwords:menu', { x: rect.left, y: rect.bottom });
  });
  $('print').addEventListener('click', () => send('print'));
  $('shield').addEventListener('click', () => send('toggle-blocker'));
  $('dots').addEventListener('click', (event) => {
    const r = event.currentTarget.getBoundingClientRect();
    send('menu', { x: r.left, y: r.bottom });
  });
  $('min').addEventListener('click', () => send('win', { action: 'min' }));
  $('max').addEventListener('click', () => send('win', { action: 'max' }));
  $('fullscreen').addEventListener('click', () => send('win', { action: 'fullscreen' }));
  $('close').addEventListener('click', () => send('win', { action: 'close' }));
  $('find-close').addEventListener('click', closeFindBar);
  $('find-previous').addEventListener('click', () => submitFind(false, true));
  $('find-next').addEventListener('click', () => submitFind(true, true));
  findInput.addEventListener('input', () => {
    if (findTimer) clearTimeout(findTimer);
    findTimer = setTimeout(() => submitFind(true, false), 90);
  });
  findInput.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeFindBar();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submitFind(!event.shiftKey, true);
    }
  });

  // ---------- address bar ----------
  address.addEventListener('focus', () => {
    address.value = state.url || '';
    address.select();
  });
  address.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      send('nav', { action: 'go', value: address.value });
      address.blur();
    } else if (event.key === 'Escape') {
      address.blur();
    }
  });
  address.addEventListener('blur', () => render());
})();
