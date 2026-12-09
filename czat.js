// Snkitr — czat (wczytywany przez widżet StreamElements z GitHuba)
(function () {
  let fd = {};
  let ignored = [];
  const PALETTE = ['#FFB454', '#7CC4FF', '#D99BFF', '#6BFF8A', '#FFE45C', '#FF8C7A', '#5CF2E0', '#FF9ED8'];
  const SAMPLES = ['a źródło na to jest?', 'LES GO', 'no wiemy', 'RENT/FREE', 'dużo ludzi zostało, zwykle spada', 'bez licencji'];

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function colorFor(name, given) {
    if (given) return given;
    let h = 0;
    for (const ch of String(name)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return PALETTE[h % PALETTE.length];
  }

  function renderText(text, emotes) {
    const map = {};
    (emotes || []).forEach((e) => {
      const u = e.urls && (e.urls['2'] || e.urls['1'] || Object.values(e.urls)[0]);
      if (e.name && u) map[e.name] = u;
    });
    return String(text).split(' ').map((w) =>
      map[w] ? `<img class="emote" src="${esc(map[w])}" alt="${esc(w)}">` : esc(w)
    ).join(' ');
  }

  function chatEl() {
    let c = document.getElementById('chat');
    if (!c) {
      c = document.createElement('div');
      c.id = 'chat';
      c.className = 'chat';
      (document.getElementById('root') || document.body).appendChild(c);
    }
    return c;
  }

  function addMessage(d) {
    const name = d.displayName || d.nick || '';
    const text = d.text || '';
    if (ignored.includes(String(d.nick || name).toLowerCase())) return;
    if (fd.hideCommands === 'yes' && text.startsWith('!')) return;

    const badges = fd.showBadges === 'yes'
      ? (d.badges || []).map((b) => `<img class="badge" src="${esc(b.url)}" alt="">`).join('')
      : '';

    const el = document.createElement('div');
    el.className = 'msg';
    el.dataset.msgid = d.msgId || '';
    el.dataset.userid = d.userId || '';
    el.innerHTML = `${badges}<span class="user" style="color:${esc(colorFor(name, d.displayColor))}">${esc(name)}</span>`
      + `<span class="text">${renderText(text, d.emotes)}</span>`;

    const chat = chatEl();
    chat.appendChild(el);

    // Wiadomość częściowo za górną krawędzią jest przycinana; usuwamy dopiero całkiem niewidoczne
    requestAnimationFrame(() => {
      const top = chat.getBoundingClientRect().top;
      while (chat.firstElementChild && chat.firstElementChild !== el
             && chat.firstElementChild.getBoundingClientRect().bottom <= top) {
        chat.removeChild(chat.firstElementChild);
      }
      while (chat.children.length > 60) chat.removeChild(chat.firstElementChild);
    });
  }

  function testMessage() {
    const n = Math.floor(Math.random() * 100);
    addMessage({ displayName: `widz_${n}`, nick: `widz_${n}`, text: SAMPLES[n % SAMPLES.length], msgId: `test-${Date.now()}-${n}`, userId: `test-${n}` });
  }

  function onWidgetLoad(obj) {
    fd = obj.detail.fieldData || {};
    const r = document.documentElement.style;
    if (fd.accent) r.setProperty('--acc', fd.accent);
    // Krycie podkładu ustawione na stałe w czat.css (0.55, tak samo jak nagłówek widgetapp), żeby pasowało do nagłówka z widgetapp
    if (fd.fontSize) r.setProperty('--size', `${fd.fontSize}px`);
    ignored = String(fd.ignoredUsers || '').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
    chatEl();
    if (fd.demo === 'yes') {
      testMessage();
      setInterval(testMessage, 2000);
    }
  }

  function onEventReceived(obj) {
    const l = obj.detail.listener;
    const ev = obj.detail.event || {};
    if (l === 'message' && ev.data) addMessage(ev.data);
    if (l === 'delete-message') {
      document.querySelectorAll(`.msg[data-msgid="${CSS.escape(ev.msgId)}"]`).forEach((m) => m.remove());
    }
    if (l === 'delete-messages') {
      document.querySelectorAll(`.msg[data-userid="${CSS.escape(ev.userId)}"]`).forEach((m) => m.remove());
    }
    if (l === 'widget-button' && ev.field === 'testMsg') testMessage();
  }

  // --- start: odtwarza zdarzenia, które przyszły przed wczytaniem pliku ---
  (function boot(h) {
    const S = window.SNK || (window.SNK = { queue: [] });
    const run = (n, d) => { try { if (h[n]) h[n]({ detail: d }); } catch (e) { console.error('[snkitr]', e); } };
    S.booted = true;
    ['onWidgetLoad', 'onEventReceived', 'onSessionUpdate'].forEach((n) => window.addEventListener(n, (e) => run(n, e.detail)));
    (S.queue || []).splice(0).forEach(([n, d]) => run(n, d));
  })({ onWidgetLoad, onEventReceived });
})();
