// Applies the saved colour theme before first paint so the page does not flash white.
// Loaded synchronously in <head>: a deferred script would run after the first paint.
(function () {
  try {
    var saved = localStorage.getItem('lostly_theme');
    var dark = saved ? saved === 'dark' : window.matchMedia('(prefers-color-scheme: dark)').matches;
    if (dark) document.documentElement.setAttribute('data-theme', 'dark');
  } catch (e) {
    /* private mode blocks localStorage; the light theme is the fallback */
  }
})();
