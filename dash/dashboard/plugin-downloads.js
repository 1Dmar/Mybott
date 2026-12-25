'use strict';

(() => {
  const links = document.querySelector('#downloads .plugin-download-links');
  if (!links) return;

  const stat = document.createElement('div');
  stat.className = 'plugin-fact';
  stat.style.marginTop = '14px';
  stat.setAttribute('aria-live', 'polite');
  const label = document.createElement('span');
  label.className = 'plugin-fact-label';
  label.textContent = 'Website direct downloads';
  const count = document.createElement('strong');
  count.textContent = 'Loading…';
  const note = document.createElement('small');
  note.textContent = 'Counts completed direct JAR downloads only; Modrinth and SpigotMC downloads are not included.';
  stat.append(label, count, note);
  links.parentElement.append(stat);

  fetch('/api/plugin/downloads', { cache: 'no-store' })
    .then(response => {
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return response.json();
    })
    .then(result => {
      if (!result?.success || !Number.isSafeInteger(result.downloads) || result.downloads < 0) {
        throw new Error('Invalid download count response');
      }
      count.textContent = result.downloads.toLocaleString();
    })
    .catch(error => {
      count.textContent = 'Unavailable';
      note.textContent = 'Download statistics are temporarily unavailable.';
      console.warn('[plugin downloads] could not load public download count:', error.message);
    });
})();
