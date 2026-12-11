// Snkitr — alert wpłaty (wczytywany przez widżet StreamElements z GitHuba)
(function () {
  let fd = {};
  const queue = [];
  let busy = false;
  let stage, snd;
  let loadedAt = 0;
  // Wpłaty już pokazane (wspólne dla wszystkich źródeł/scen): klucz -> czas
  const SEEN_KEY = 'snkitr-alert-seen';
  const SEEN_TTL = 6 * 60 * 60 * 1000;
  let seen = {};
  let visible = true;

  function setVisible(v) {
    visible = !!v;
    if (!visible) {
      // Ukryte źródło: czyścimy kolejkę i wyciszamy, żeby nic nie odpaliło się po powrocie na scenę
      queue.length = 0;
      try { if (snd) { snd.pause(); snd.currentTime = 0; } } catch (e) {}
    }
  }
  window.addEventListener('obsSourceVisibleChanged', (e) => setVisible(e.detail && e.detail.visible));
  window.addEventListener('obsSourceActiveChanged', (e) => { if (e.detail && e.detail.active === false) setVisible(false); else if (e.detail) setVisible(true); });
  document.addEventListener('visibilitychange', () => setVisible(document.visibilityState !== 'hidden'));

  const tipKey = (t) => t._id || t.id || [t.name, Number(t.amount) || 0, (t.message || '').trim(), t.createdAt || ''].join('|');

  function loadSeen() {
    try { seen = JSON.parse(localStorage.getItem(SEEN_KEY) || '{}') || {}; } catch (e) { seen = {}; }
    try {
      if (window.SE_API && SE_API.store) {
        SE_API.store.get(SEEN_KEY).then((v) => { if (v && typeof v === 'object') Object.assign(seen, v.seen || v); }).catch(() => {});
      }
    } catch (e) {}
  }

  function markSeen(k) {
    const now = Date.now();
    seen[k] = now;
    for (const x in seen) if (now - seen[x] > SEEN_TTL) delete seen[x];
    try { localStorage.setItem(SEEN_KEY, JSON.stringify(seen)); } catch (e) {}
    try { if (window.SE_API && SE_API.store) SE_API.store.set(SEEN_KEY, { seen }); } catch (e) {}
  }

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = (n) => Number(n || 0).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

  function build() {
    const root = document.getElementById('root') || document.body;
    stage = document.createElement('div');
    stage.className = 'stage';
    snd = document.createElement('audio');
    snd.preload = 'auto';
    root.appendChild(stage);
    root.appendChild(snd);
  }

  function enqueue(tip, silent) {
    const amount = Number(tip.amount) || 0;
    if (amount < (Number(fd.minAmount) || 0)) return;
    queue.push({ name: tip.name || 'Anonim', amount, message: tip.message || '', silent: !!silent, at: Date.now() });
    if (!busy) next();
  }

  function countUp(el, to) {
    const t0 = performance.now();
    const cur = esc(fd.currency || '');
    (function step(t) {
      const k = Math.min(1, (t - t0) / 900);
      el.textContent = `${fmt(to * (1 - Math.pow(1 - k, 3)))} ${cur}`;
      if (k < 1) requestAnimationFrame(step);
    })(t0);
  }

  function next() {
    let tip = queue.shift();
    // Wpłata, która czekała, bo źródło było w nieaktywnej scenie (OBS wstrzymuje ukryte przeglądarki): pomijamy
    while (tip && (Date.now() - tip.at > 15000 || !visible)) tip = queue.shift();
    if (!tip) { busy = false; return; }
    busy = true;

    const secs = Math.max(3, Number(fd.duration) || 8);
    const showMsg = fd.showMessage !== 'no' && tip.message.trim();

    const el = document.createElement('div');
    el.className = 'alert';
    el.innerHTML = `
      <div class="head">
        <span class="label">${esc(fd.label || 'WPŁATA')}</span>
        <span class="amount">0,00</span>
      </div>
      <div class="name">${esc(tip.name)}</div>
      ${showMsg ? `<div class="msg">${esc(tip.message)}</div>` : ''}
      <div class="bar" style="animation: timer ${secs}s linear both"></div>`;
    stage.innerHTML = '';
    stage.appendChild(el);
    countUp(el.querySelector('.amount'), tip.amount);

    if (fd.sound && !tip.silent) {
      snd.src = fd.sound;
      snd.volume = Math.min(1, Math.max(0, Number(fd.volume) || 0));
      snd.currentTime = 0;
      snd.play().catch(() => {});
    }

    setTimeout(() => {
      el.classList.add('out');
      setTimeout(() => { el.remove(); setTimeout(next, 400); }, 450);
    }, secs * 1000);
  }

  function onWidgetLoad(obj) {
    fd = obj.detail.fieldData || {};
    const r = document.documentElement.style;
    if (fd.accent) r.setProperty('--acc', fd.accent);
    if (fd.bgOpacity != null) r.setProperty('--bg', `rgba(8, 10, 8, ${fd.bgOpacity})`);
    build();
    loadSeen();
    loadedAt = Date.now();
    // Podgląd przy przeładowaniu: bez dźwięku, żeby zmiana sceny w OBS niczego nie odtwarzała
    if (fd.demo === 'yes') {
      enqueue({ name: 'widz_01', amount: 25, message: 'za Gothica, czekam na drugą część materiału' }, true);
    }
  }

  function onEventReceived(obj) {
    const l = obj.detail.listener;
    const ev = obj.detail.event || {};
    // Zdarzenie wpłaty tuż po wczytaniu to powtórka starej wpłaty (przeładowanie źródła), nie nowa
    if (l === 'tip-latest') {
      if (ev.isMock || ev.isTest) { enqueue(ev); return; }
      const k = tipKey(ev);
      // Powtórka po przeładowaniu źródła albo ta sama wpłata w drugiej scenie: bez dźwięku i bez alertu
      // Ukryte źródło nic nie zapisuje, żeby nie zablokować wpłaty widocznemu alertowi
      if (!visible) return;
      if (Date.now() - loadedAt < 10000 || seen[k]) { markSeen(k); return; }
      markSeen(k);
      enqueue(ev);
    }
    if (l === 'widget-button' && ev.field === 'testAlert') {
      enqueue({ name: 'widz_test', amount: 20, message: 'testowa wiadomość do alertu' });
    }
  }

  (function boot(h) {
    const S = window.SNK || (window.SNK = { queue: [] });
    const run = (n, d) => { try { if (h[n]) h[n]({ detail: d }); } catch (e) { console.error('[snkitr]', e); } };
    S.booted = true;
    ['onWidgetLoad', 'onEventReceived', 'onSessionUpdate'].forEach((n) => window.addEventListener(n, (e) => run(n, e.detail)));
    (S.queue || []).splice(0).forEach(([n, d]) => run(n, d));
  })({ onWidgetLoad, onEventReceived });
})();
