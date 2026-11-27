// Apply the saved theme before first paint to avoid a flash. External file so the CSP needs no 'unsafe-inline' for scripts.
try {
  var saved = JSON.parse(localStorage.getItem('vfin-ui') || 'null');
  var theme = saved && saved.state && saved.state.theme;
  if (theme === 'light' || theme === 'dark') document.documentElement.setAttribute('data-theme', theme);
} catch {}
