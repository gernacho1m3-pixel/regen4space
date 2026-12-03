(function () {
  function show(message) {
    var box = document.getElementById('boot');
    if (!box) return;
    var bar = box.querySelector('.boot-bar');
    if (bar) bar.style.display = 'none';
    var caption = box.querySelector('.boot-caption');
    if (!caption) return;
    caption.textContent = 'Startup error: ' + message;
    caption.style.color = '#fca5a5';
    caption.style.maxWidth = '90vw';
    caption.style.textAlign = 'center';
    caption.style.fontFamily = 'monospace';
    caption.style.fontSize = '12px';
    caption.style.wordBreak = 'break-word';
    box.classList.remove('hidden');
  }
  window.__regen4BootError = function (message) {
    show(String(message || 'Unknown error'));
  };
  window.addEventListener('error', function (event) {
    var where = event && event.filename ? ' (' + String(event.filename).split('/').pop() + ':' + event.lineno + ')' : '';
    show((event && event.message ? event.message : 'Script failed to load') + where);
  });
  window.addEventListener('unhandledrejection', function (event) {
    var reason = event && event.reason ? (event.reason.stack || event.reason.message || String(event.reason)) : 'Unknown error';
    show(reason);
  });
})();
