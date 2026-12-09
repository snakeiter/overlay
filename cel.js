// Snkitr — cel + top tygodnia (wczytywany przez widżet StreamElements z GitHuba)
(function () {
const STORE_KEY = 'snkitrTopWeek';

// Nicki do usunięcia z topki (np. testowe wpłaty). Małe litery.
const REMOVE = ['astronomer', 'lambert'];

// W edytorze StreamElements (testy przez Emulate) nic nie zapisujemy na stałe
const IN_EDITOR = (() => {
  try {
    const where = [location.href, document.referrer].join(' ');
    if (/\/editor/i.test(where)) return true;
  } catch (e) {}
  try { return window.top !== window && /\/editor/i.test(window.top.location.href); } catch (e) { return false; }
})();
let lastMockAt = 0;
let lastMock = null;
const SEGMENTS = 20;

let fd = {};
let goalAmount = 0;
let shownAmount = 0;
let litBefore = 0;
let week = { week: '', tips: {} };
let lastTop = [];
let lastSessionAt = 0;
let weeklyTop = null;
let tipMarker = null;  // liczba/suma wpłat z ostatniej aktualizacji
let lastLatestKey = '';

const fmt = (n) => Number(n || 0).toLocaleString('pl-PL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Tydzień od poniedziałku 00:00, czas lokalny komputera z OBS
function weekStart(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - ((x.getDay() + 6) % 7));
  return x;
}
const weekId = (d) => {
  const s = weekStart(d);
  return `${s.getFullYear()}-${s.getMonth() + 1}-${s.getDate()}`;
};

// ---------- CEL ----------
function buildDom() {
  if (document.getElementById('wrap')) return;
  const root = document.getElementById('root') || document.body;
  root.insertAdjacentHTML('beforeend', `
    <div id="wrap" class="wrap">
      <div class="head">
        <span class="label">${esc(fd.goalLabel || 'RENTA')}</span>
        <span class="pct" id="status"></span>
      </div>
      <div class="amount">
        <span class="big" id="cur">0,00</span>
        <span class="target">/ <span id="tgt">0,00</span> ${esc(fd.currency || '')}</span>
      </div>
      <div class="segs" id="segs"></div>
      <div class="spacer"></div>
      <span class="label2">${esc(fd.topTitle || 'TOP TYGODNIA')}</span>
      <div class="list" id="list"></div>
    </div>`);
}

function buildSegments() {
  const box = document.getElementById('segs');
  box.innerHTML = '';
  for (let i = 0; i < SEGMENTS; i++) {
    const s = document.createElement('div');
    s.className = 'seg';
    box.appendChild(s);
  }
}

function renderGoal(first) {
  const target = Number(fd.goalTarget) || 1;
  const pct = (goalAmount / target) * 100;
  const lit = Math.max(0, Math.min(SEGMENTS, Math.floor(pct / (100 / SEGMENTS))));
  const segs = document.querySelectorAll('.seg');

  segs.forEach((s, i) => {
    const on = i < lit;
    s.classList.toggle('on', on);
    s.classList.remove('pop', 'flash');
    if (on && first) {
      s.style.animationDelay = (0.5 + i * 0.04) + 's';
      void s.offsetWidth;
      s.classList.add('pop');
    } else if (on && i >= litBefore) {
      s.style.animationDelay = ((i - litBefore) * 0.06) + 's';
      void s.offsetWidth;
      s.classList.add('flash');
    }
  });
  litBefore = lit;

  document.getElementById('tgt').textContent = fmt(target);
  const st = document.getElementById('status');
  const p = Math.floor(pct);
  st.textContent = `${p}%`;
  st.classList.toggle('done', pct >= 100);

  countTo(goalAmount);
}

function countTo(to) {
  const el = document.getElementById('cur');
  const from = shownAmount;
  const t0 = performance.now();
  const dur = 900;
  function step(t) {
    const k = Math.min(1, (t - t0) / dur);
    const e = 1 - Math.pow(1 - k, 3);
    el.textContent = fmt(from + (to - from) * e);
    if (k < 1) requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
  shownAmount = to;
}

function readGoal(data, fallback) {
  const src = data && data[fd.goalSource];
  const v = src && src.amount != null ? Number(src.amount) : NaN;
  return Number.isFinite(v) ? v : fallback;
}

// ---------- TOP TYGODNIA ----------
// Znacznik, który zmienia się przy każdej nowej wpłacie
function marker(data) {
  const v = (k, f) => (data[k] && data[k][f] != null ? data[k][f] : '');
  const m = [v('tip-count', 'count'), v('tip-total', 'amount'), v('tip-session', 'amount'), v('tip-week', 'amount')].join('|');
  return m.replace(/\|/g, '') ? m : null;
}

function ensureWeek() {
  const id = weekId(new Date());
  if (week.week !== id) week = { week: id, tips: {} };
}

// Czy ta wpłata jest już zapisana (ten sam nick i kwota w odstępie 45 s)?
function known(name, amount, ts) {
  const n = String(name).toLowerCase();
  return Object.values(week.tips).some((t) =>
    String(t.n).toLowerCase() === n && Number(t.a) === Number(amount) && t.t && Math.abs(t.t - ts) < 45000);
}

// Wpłata prosto ze zdarzenia — główne źródło topki
function recordTip(name, amount) {
  ensureWeek();
  const ts = Date.now();
  if (known(name, amount, ts)) return false;
  week.tips[`ev|${String(name).toLowerCase()}|${amount}|${Math.round(ts / 10000)}`] = { n: name, a: Number(amount) || 0, t: ts };
  return true;
}

// Uzupełnienie z listy ostatnich wpłat StreamElements (np. gdy widżet był wyłączony)
function mergeRecent(recent) {
  ensureWeek();
  const from = weekStart(new Date()).getTime();
  let changed = false;
  (recent || []).forEach((t) => {
    if (!t || !t.name) return;
    const ts = new Date(t.createdAt).getTime();
    if (!ts || ts < from) return;
    const key = `${String(t.name).toLowerCase()}|${t.amount}|${t.createdAt}`;
    if (week.tips[key] || known(t.name, t.amount, ts)) return;
    week.tips[key] = { n: t.name, a: Number(t.amount) || 0, t: ts };
    changed = true;
  });
  return changed;
}

function purge() {
  let removed = false;
  Object.keys(week.tips).forEach((k) => {
    if (REMOVE.includes(String(week.tips[k].n).toLowerCase())) { delete week.tips[k]; removed = true; }
  });
  return removed;
}

function totals() {
  const sum = {};
  const add = (name, amount) => {
    const k = String(name).toLowerCase();
    if (!sum[k]) sum[k] = { name, amount: 0 };
    sum[k].amount += amount;
  };
  Object.values(week.tips).forEach((t) => { if (!REMOVE.includes(String(t.n).toLowerCase())) add(t.n, t.a); });

  // Ręczne wpisy z ustawień, np. wpłaty z poprzedniego serwisu: "nick:70, nick2:50"
  String(fd.manualTop || '').split(',').forEach((pair) => {
    const i = pair.lastIndexOf(':');
    if (i < 1) return;
    const name = pair.slice(0, i).trim();
    const amount = Number(pair.slice(i + 1).replace(',', '.').trim());
    if (name && amount > 0) add(name, amount);
  });

  // Gdy nic nie ma, pokaż chociaż najlepszego darczyńcę tygodnia według StreamElements
  if (!Object.keys(sum).length && weeklyTop && weeklyTop.name && Number(weeklyTop.amount) > 0) {
    add(weeklyTop.name, Number(weeklyTop.amount));
  }

  return Object.values(sum).sort((a, b) => b.amount - a.amount).slice(0, Number(fd.topCount) || 5);
}

function renderList(first, hitName) {
  const top = totals();
  const box = document.getElementById('list');
  if (!top.length) {
    box.innerHTML = '<div class="empty">Brak wpłat w tym tygodniu</div>';
    lastTop = top;
    return;
  }
  const same = !first && JSON.stringify(top) === JSON.stringify(lastTop);
  if (same) return;
  box.innerHTML = top.map((t, i) => `
    <div class="row${first ? ' pop' : ''}${hitName && t.name.toLowerCase() === hitName.toLowerCase() ? ' hit' : ''}"
         style="animation-delay:${first ? (0.8 + i * 0.1) : 0}s">
      <span class="rank">${i + 1}</span>
      <span class="name">${esc(t.name)}</span>
      <span class="amt">${fmt(t.amount)} ${esc(fd.currency || '')}</span>
    </div>`).join('');
  lastTop = top;
}

function save() {
  if (fd.demo === 'yes' || IN_EDITOR) return;
  try {
    SE_API.store.get(STORE_KEY).then((stored) => {
      if (stored && stored.week === week.week && stored.tips) {
        Object.keys(stored.tips).forEach((k) => {
          const t = stored.tips[k];
          if (!week.tips[k] && !(t.t && known(t.n, t.a, t.t))) week.tips[k] = t;
        });
      }
      purge();
      SE_API.store.set(STORE_KEY, week);
      renderList(false);
    }).catch(() => { SE_API.store.set(STORE_KEY, week); });
  } catch (e) {}
}

function demoData() {
  const now = Date.now();
  const sample = [['widz_01', 70], ['widz_02', 50], ['widz_03', 20], ['widz_04', 20], ['widz_05', 15]];
  week = { week: weekId(new Date()), tips: {} };
  sample.forEach(([n, a], i) => { week.tips[`demo${i}`] = { n, a }; });
  goalAmount = (Number(fd.goalTarget) || 1) * 1.24;
}

let started = false;
function start(first) {
  if (started) return;
  started = true;
  document.getElementById('wrap').classList.add('in');
  renderGoal(first);
  renderList(first);
}

function onWidgetLoad(obj) {
  try {
    fd = obj.detail.fieldData || {};
    const data = (obj.detail.session && obj.detail.session.data) || {};
    const r = document.documentElement.style;
    if (fd.accent) r.setProperty('--acc', fd.accent);
    if (fd.bgOpacity != null) r.setProperty('--bg', `rgba(8, 10, 8, ${fd.bgOpacity})`);
    buildDom();
    buildSegments();
    goalAmount = readGoal(data, 0);
    weeklyTop = data['tip-weekly-top-donator'] || null;
    tipMarker = marker(data);
    const tl = data['tip-latest'];
    lastLatestKey = tl ? `${tl.name}|${tl.amount}` : '';

    if (fd.demo === 'yes') {
      demoData();
      start(true);
      return;
    }

    // Pokaż od razu; topkę uzupełnij, gdy odpowie pamięć StreamElements
    mergeRecent(data['tip-recent']);
    start(true);
    SE_API.store.get(STORE_KEY).then((stored) => {
      if (stored && stored.week === weekId(new Date()) && stored.tips) {
        const mine = week.tips;
        week = stored;
        Object.keys(mine).forEach((k) => { if (!week.tips[k]) week.tips[k] = mine[k]; });
      }
      mergeRecent(data['tip-recent']);
      purge();
      save();
      renderList(false);
    }).catch(() => {});
  } catch (e) {
    document.getElementById('wrap').classList.add('in');
  }
}

function onSessionUpdate(obj) {
  const sess = obj.detail.session || {};
  const data = sess[fd.goalSource] || sess['tip-recent'] || sess['tip-latest'] ? sess : (sess.data || sess);
  lastSessionAt = Date.now();
  goalAmount = readGoal(data, goalAmount);
  if (data['tip-weekly-top-donator']) weeklyTop = data['tip-weekly-top-donator'];
  renderGoal(false);

  // Nowa wpłata? Licznik/suma wpłat się zmieniły (albo zmieniła się ostatnia wpłata)
  const latest = data['tip-latest'];
  const m = marker(data);
  const latestKey = latest ? `${latest.name}|${latest.amount}` : '';
  const isNew = m !== null ? (tipMarker !== null && m !== tipMarker) : (latestKey && latestKey !== lastLatestKey);
  if (m !== null) tipMarker = m;
  lastLatestKey = latestKey || lastLatestKey;

  let changed = mergeRecent(data['tip-recent']);
  const isTest = Date.now() - lastMockAt < 2000
    || (lastMock && latest && lastMock.n === String(latest.name).toLowerCase() && Number(lastMock.a) === Number(latest.amount) && Date.now() - lastMockAt < 15000);
  if (isNew && !isTest && latest && latest.name && Number(latest.amount) > 0) {
    if (recordTip(latest.name, Number(latest.amount))) changed = true;
  }
  if (changed) save();
  lastTop = [];
  renderList(false, latest && latest.name);
}

function showTip(name, amt) {
  // Jeśli dane sesji przyszły przed chwilą, kwota już zawiera tę wpłatę
  if (Date.now() - lastSessionAt > 3000) goalAmount += amt;
  renderGoal(false);
  const fake = totals().map((t) => ({ ...t }));
  const ex = fake.find((t) => t.name.toLowerCase() === name.toLowerCase());
  if (ex) ex.amount += amt; else fake.push({ name, amount: amt });
  fake.sort((a, b) => b.amount - a.amount);
  document.getElementById('list').innerHTML = fake.slice(0, Number(fd.topCount) || 5).map((t, i) => `
    <div class="row${t.name === name ? ' hit' : ''}">
      <span class="rank">${i + 1}</span>
      <span class="name">${esc(t.name)}</span>
      <span class="amt">${fmt(t.amount)} ${esc(fd.currency || '')}</span>
    </div>`).join('');
  lastTop = [];
}

function onEventReceived(obj) {
  const l = obj.detail.listener;
  const ev = obj.detail.event || {};

  if (l === 'tip-latest') {
    const name = ev.name || 'Anonim';
    const amount = Number(ev.amount) || 0;
    if (ev.isMock || ev.isTest || ev.mock || IN_EDITOR) {
      lastMockAt = Date.now();
      lastMock = { n: String(name).toLowerCase(), a: amount };
      // jeśli aktualizacja sesji zdążyła ją zapisać, cofnij to
      Object.keys(week.tips).forEach((k) => {
        const t = week.tips[k];
        if (String(t.n).toLowerCase() === lastMock.n && Number(t.a) === amount && t.t && Date.now() - t.t < 10000) delete week.tips[k];
      });
      showTip(name, amount); // Emulate: tylko na ekranie, bez zapisu
    } else {
      if (Date.now() - lastSessionAt > 3000) goalAmount += amount;
      renderGoal(false);
      if (recordTip(name, amount)) save();
      lastTop = [];
      renderList(false, name);
    }
  }

  if (l !== 'widget-button') return;
  if (ev.field === 'testTip') showTip('widz_test', 25);
  if (ev.field === 'resetWeek') {
    week = { week: weekId(new Date()), tips: {} };
    try { SE_API.store.set(STORE_KEY, week); } catch (e) {}
    renderList(true);
  }
}

(function boot(h) {
  const S = window.SNK || (window.SNK = { queue: [] });
  const run = (n, d) => { try { if (h[n]) h[n]({ detail: d }); } catch (e) { console.error('[snkitr]', e); } };
  S.booted = true;
  ['onWidgetLoad', 'onEventReceived', 'onSessionUpdate'].forEach((n) => window.addEventListener(n, (e) => run(n, e.detail)));
  (S.queue || []).splice(0).forEach(([n, d]) => run(n, d));
})({ onWidgetLoad, onEventReceived, onSessionUpdate });
})();
