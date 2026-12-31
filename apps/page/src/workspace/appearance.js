try {
  const root = document.documentElement;
  const read = (key) => localStorage.getItem('gt-page-' + key);
  root.dataset.theme = read('theme') || 'light';
  root.toggleAttribute('data-library-hidden', read('library') === 'false');
  root.toggleAttribute('data-writing-hidden', read('writing') === 'false');
  root.toggleAttribute('data-custom-editor', 'gt-page-build' in localStorage);
  const width = Number(read('library-width'));
  if (Number.isFinite(width) && width > 0) {
    root.style.setProperty('--saved-library-width', Math.round(width) + 'px');
  }
} catch {
  // Use the default layout when storage is unavailable.
}
