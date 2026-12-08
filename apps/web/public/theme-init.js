// Apply the saved theme and language before first paint (avoids a light/dark flash).
// A file, not an inline script, so the Content-Security-Policy can allow only same-origin scripts.
try {
  var p = JSON.parse(localStorage.getItem('dmeet.preferences') || '{}').state || {};
  var dark = p.theme === 'dark' || (p.theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
  if (p.language === 'ar') {
    document.documentElement.lang = 'ar';
    document.documentElement.dir = 'rtl';
  }
} catch {
  // Storage blocked (private mode): the app applies the defaults after it loads.
}
