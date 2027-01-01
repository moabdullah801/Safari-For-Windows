(() => {
  let currentMessages = {};
  function apply(messages = {}, language = 'en') {
    currentMessages = messages;
    document.documentElement.lang = language;
    for (const element of document.querySelectorAll('[data-i18n]')) {
      const message = messages[element.dataset.i18n];
      if (typeof message === 'string') element.textContent = message;
    }
    for (const element of document.querySelectorAll('[data-i18n-placeholder]')) {
      const message = messages[element.dataset.i18nPlaceholder];
      if (typeof message === 'string') element.setAttribute('placeholder', message);
    }
    for (const element of document.querySelectorAll('[data-i18n-title]')) {
      const message = messages[element.dataset.i18nTitle];
      if (typeof message === 'string') {
        element.setAttribute('title', message);
        if (element.hasAttribute('aria-label')) element.setAttribute('aria-label', message);
      }
    }
  }
  window.WumbuLocalization = {
    apply,
    translate: (key, fallback) => currentMessages[key] || fallback,
  };
})();
