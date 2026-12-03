(function () {
  try {
    var theme = localStorage.getItem('hoardex-theme');
    if (
      theme === 'dark' ||
      (!theme && window.matchMedia('(prefers-color-scheme: dark)').matches)
    ) {
      document.documentElement.classList.add('dark');
    }
  } catch {
    // Silenciar errores de acceso a almacenamiento en contextos restringidos
  }
})();
