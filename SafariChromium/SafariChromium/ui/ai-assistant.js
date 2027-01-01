(() => {
  const $ = (id) => document.getElementById(id);
  const appearance = new URLSearchParams(location.search);
  if (['light', 'dark'].includes(appearance.get('theme'))) {
    document.documentElement.dataset.theme = appearance.get('theme');
  }
  if (appearance.get('liquidGlass') === 'true') {
    document.body.classList.add('liquid-glass');
    const transparency = Number(appearance.get('glassTransparency'));
    const distortion = Number(appearance.get('glassDistortion'));
    document.documentElement.style.setProperty('--glass-opacity', `${100 - (Number.isInteger(transparency) ? transparency : 35)}%`);
    document.documentElement.style.setProperty('--glass-blur', `${8 + (Number.isInteger(distortion) ? distortion : 50) * 0.16}px`);
  }
  const conversation = $('conversation');
  const messages = [];
  const providerLabels = {
    openai: 'OpenAI',
    anthropic: 'Anthropic',
    google: 'Google Gemini',
    mistral: 'Mistral',
    groq: 'Groq',
    deepseek: 'DeepSeek',
    ollama: 'Ollama (local)',
  };
  let config = null;
  let sharedPageToken = '';
  let busy = false;

  function showStatus(message, error = false) {
    $('chat-status').textContent = message;
    $('chat-status').classList.toggle('error', error);
  }

  function renderConversation() {
    conversation.replaceChildren();
    if (!messages.length) {
      const empty = document.createElement('p');
      empty.className = 'empty-conversation';
      empty.textContent = 'Start a conversation. Wumbu sends only the messages you submit.';
      conversation.append(empty);
      return;
    }
    for (const message of messages) {
      const bubble = document.createElement('div');
      bubble.className = `message ${message.role}`;
      bubble.textContent = message.content;
      conversation.append(bubble);
    }
    conversation.scrollTop = conversation.scrollHeight;
  }

  function clearSharedPage() {
    sharedPageToken = '';
    $('include-page').checked = false;
    $('shared-page').hidden = true;
  }

  function updateControls() {
    const ready = !!(config && config.enabled && config.configured);
    $('send-message').disabled = busy || !ready;
    $('message').disabled = busy || !ready;
    $('share-page').disabled = busy || !ready;
    $('assistant-notice').textContent = ready
      ? config.provider === 'ollama'
        ? 'Messages are sent to Ollama on this device. Page contents are not included unless you explicitly share them.'
        : 'Messages are sent to the configured AI provider. Page contents are not sent unless you explicitly share them and include them in a message.'
      : 'Configure an AI provider in Settings and enable AI Assistant before sending messages. No page content is shared automatically.';
  }

  async function loadConfig() {
    try {
      config = await window.aiAssistant.getConfig();
      if (!config.ok) {
        $('provider-status').textContent = config.error || 'Could not load AI settings.';
        showStatus(config.error || 'Could not load AI settings.', true);
        updateControls();
        return;
      }
      if (config.agentName) $('assistant-title').textContent = config.agentName;
      $('assistant-guide').open = !config.configured;
      $('provider-status').textContent = config.configured
        ? `${config.enabled ? 'Enabled' : 'Disabled'} · ${providerLabels[config.provider] || config.provider}`
        : 'No AI provider configured';
      updateControls();
      if (!config.enabled) showStatus('Enable AI Assistant in Settings to use chat.');
      else if (!config.configured) showStatus('Choose a provider and configure it in Settings to use chat.');
      else if (config.provider === 'ollama') showStatus('Ready. Wumbu sends requests to Ollama on this device; Ollama must be running.');
      else showStatus(`Ready. Requests may incur charges under your ${providerLabels[config.provider] || 'provider'} account.`);
    } catch (error) {
      console.error('Could not load AI Assistant settings:', error);
      $('provider-status').textContent = 'AI settings unavailable';
      showStatus('Could not load AI Assistant settings.', true);
      updateControls();
    }
  }

  $('assistant-close').addEventListener('click', () => window.aiAssistant.close());
  $('assistant-settings').addEventListener('click', async () => {
    const result = await window.aiAssistant.openSettings();
    if (!result.ok) showStatus(result.error || 'Could not open Settings.', true);
  });
  $('share-page').addEventListener('click', async () => {
    const button = $('share-page');
    button.disabled = true;
    showStatus('Reading the current page locally…');
    try {
      const result = await window.aiAssistant.shareCurrentPage();
      if (!result.ok) {
        showStatus(result.error || 'Could not share the page.', true);
        return;
      }
      sharedPageToken = result.token;
      $('shared-page-title').textContent = result.title || 'Untitled page';
      $('shared-page-origin').textContent = result.origin;
      $('shared-page-preview').textContent = result.preview || '(No readable page text found.)';
      $('include-page').checked = false;
      $('shared-page').hidden = false;
      showStatus(`Page content is prepared locally (${result.characterCount} characters). It has not been sent.`);
    } catch (error) {
      console.error('Could not share the current page:', error);
      showStatus('Could not read the current page.', true);
    } finally {
      updateControls();
    }
  });
  $('remove-shared-page').addEventListener('click', () => {
    clearSharedPage();
    showStatus('Shared page context removed.');
  });

  $('chat-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const input = $('message');
    const content = input.value.trim();
    if (!content) return;
    messages.push({ role: 'user', content });
    const requestMessages = messages.slice(-12).map((message) => ({ ...message }));
    input.value = '';
    renderConversation();
    busy = true;
    updateControls();
    showStatus('Waiting for the provider…');
    const includePage = $('include-page').checked && sharedPageToken;
    try {
      const result = await window.aiAssistant.sendMessage(requestMessages, includePage ? sharedPageToken : '');
      if (includePage) clearSharedPage();
      if (!result.ok) {
        messages.pop();
        renderConversation();
        input.value = content;
        showStatus(`${result.error || 'The AI provider could not answer.'}${includePage ? ' Share the page again to retry with its context.' : ''}`, true);
        return;
      }
      messages.push({ role: 'assistant', content: result.answer });
      if (messages.length > 40) messages.splice(0, messages.length - 40);
      renderConversation();
      showStatus('Response received.');
    } catch (error) {
      console.error('AI Assistant request failed:', error);
      if (includePage) clearSharedPage();
      messages.pop();
      renderConversation();
      input.value = content;
      showStatus(`Could not reach the AI provider. Check your connection and settings.${includePage ? ' Share the page again to retry with its context.' : ''}`, true);
    } finally {
      busy = false;
      updateControls();
      input.focus();
    }
  });

  $('message').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      $('chat-form').requestSubmit();
    }
  });

  loadConfig();
  window.addEventListener('focus', loadConfig);
  renderConversation();
})();
