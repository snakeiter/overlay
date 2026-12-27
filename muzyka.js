// Snkitr — now playing (widgetapp): chowa panel, gdy czas utworu stoi (pauza)
(function () {
  var PAUSE_MS = 3000;
  var last = '', still = 0;
  setInterval(function () {
    var p = document.querySelector('.snk');
    if (!p) return;
    var sig = p.innerText;
    p.querySelectorAll('*').forEach(function (e) {
      var r = e.getBoundingClientRect();
      sig += '|' + Math.round(r.width) + ',' + Math.round(r.left);
    });
    if (sig === last) still += 500; else { still = 0; last = sig; }
    document.documentElement.classList.toggle('snk-paused', still >= PAUSE_MS);
  }, 500);
})();
