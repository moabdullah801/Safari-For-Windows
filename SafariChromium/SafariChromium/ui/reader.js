(() => {
  const params = new URLSearchParams(location.search);
  if (['light', 'dark'].includes(params.get('theme'))) {
    document.documentElement.dataset.theme = params.get('theme');
  }

  const articleRoot = document.getElementById('reader-article');
  const allowedTags = new Set(['h1', 'h2', 'h3', 'h4', 'p', 'blockquote', 'li', 'pre']);
  let fontSize = 19;

  window.renderReaderArticle = (article) => {
    document.title = `${article.title} - Reader Mode`;
    document.getElementById('reader-title').textContent = article.title;
    try {
      document.getElementById('reader-source').textContent = new URL(article.url).hostname;
    } catch (_) {
      document.getElementById('reader-source').textContent = '';
    }
    articleRoot.replaceChildren();
    let list = null;
    for (const block of article.blocks) {
      if (!block || !allowedTags.has(block.tag) || typeof block.text !== 'string') continue;
      if (block.tag === 'li') {
        if (!list) {
          list = document.createElement('ul');
          articleRoot.append(list);
        }
        const item = document.createElement('li');
        item.textContent = block.text;
        list.append(item);
        continue;
      }
      list = null;
      const element = document.createElement(block.tag);
      element.textContent = block.text;
      articleRoot.append(element);
    }
  };

  document.getElementById('font-smaller').addEventListener('click', () => {
    fontSize = Math.max(15, fontSize - 1);
    document.documentElement.style.setProperty('--reader-font-size', `${fontSize}px`);
  });
  document.getElementById('font-larger').addEventListener('click', () => {
    fontSize = Math.min(28, fontSize + 1);
    document.documentElement.style.setProperty('--reader-font-size', `${fontSize}px`);
  });
  document.getElementById('reader-print').addEventListener('click', () => window.print());
})();
