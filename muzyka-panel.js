// Snkitr — now playing ze Spotify, chowa się na pauzie, aktualizuje się sam z GitHuba
(function () {
  var CID = window.SNK_SPOTIFY_CLIENT_ID;
  var REDIRECT = location.origin + location.pathname;
  var LS = 'snkitr-spotify';
  var params = new URLSearchParams(location.search);
  var uklad = params.get('uklad') || localStorage.getItem('snk-uklad') || 'stopka';
  if (uklad !== 'naglowek') uklad = 'stopka';
  var state = { tok: null }, el = {}, now = null;

  function load() { try { return JSON.parse(localStorage.getItem(LS) || '{}'); } catch (e) { return {}; } }
  function save(o) { try { localStorage.setItem(LS, JSON.stringify(o)); } catch (e) {} }

  function b64url(buf) { return btoa(String.fromCharCode.apply(null, new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); }
  function rand(n) { var a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); }

  async function login() {
    localStorage.setItem('snk-uklad', uklad);
    var ver = rand(48);
    sessionStorage.setItem('snk-ver', ver);
    localStorage.setItem('snk-ver', ver);
    var ch = b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver)));
    var q = new URLSearchParams({ client_id: CID, response_type: 'code', redirect_uri: REDIRECT,
      code_challenge_method: 'S256', code_challenge: ch, scope: 'user-read-currently-playing user-read-playback-state' });
    location.href = 'https://accounts.spotify.com/authorize?' + q;
  }

  async function tokenReq(body) {
    body.client_id = CID;
    var r = await fetch('https://accounts.spotify.com/api/token', { method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(body) });
    if (!r.ok) throw new Error('token ' + r.status);
    var j = await r.json();
    var s = load();
    s.access = j.access_token; s.exp = Date.now() + (j.expires_in - 60) * 1000;
    if (j.refresh_token) s.refresh = j.refresh_token;
    save(s);
    return s;
  }

  async function access() {
    var s = load();
    if (s.access && Date.now() < s.exp) return s.access;
    if (!s.refresh) return null;
    try { return (await tokenReq({ grant_type: 'refresh_token', refresh_token: s.refresh })).access; }
    catch (e) { if (String(e).indexOf('400') > -1) { save({}); } return null; }
  }

  function build() {
    document.body.innerHTML =
      '<div class="snk hidden empty ' + uklad + '"><span class="edge"></span><div class="bar"><i></i></div>' +
      '<div class="line"><span class="note">♪</span><span class="track"></span><span class="artist"></span></div></div>';
    el.root = document.querySelector('.snk'); el.bar = document.querySelector('.bar > i');
    el.track = document.querySelector('.track'); el.artist = document.querySelector('.artist');
  }

  function showLogin(msg) {
    document.body.innerHTML = '<button class="login">' + msg + '</button>';
    document.querySelector('.login').onclick = login;
  }

  // Po zalogowaniu w zwykłej przeglądarce: gotowy adres do wklejenia w źródło OBS
  function showObsLink(ok) {
    document.documentElement.style.overflow = 'auto';
    document.body.style.cssText = 'background:#0b0d0b;color:#F2F4EF;font:16px sans-serif;padding:24px;overflow:auto';
    if (!ok) { document.body.innerHTML = '<p>Logowanie nie wyszło. Odśwież stronę i spróbuj jeszcze raz.</p>'; return; }
    var url = REDIRECT + (uklad === 'naglowek' ? '?uklad=naglowek' : '') + '#rt=' + encodeURIComponent(load().refresh || '');
    document.body.innerHTML = '<p style="color:#6BFF8A;font-weight:700">Połączono ze Spotify.</p>' +
      '<p>Skopiuj ten adres i wklej go jako URL źródła muzyki w OBS:</p>' +
      '<textarea readonly style="width:100%;height:120px;background:#000;color:#6BFF8A;border:1px solid #6BFF8A;padding:8px">' + url + '</textarea>' +
      '<p><button id="cp" style="background:#6BFF8A;border:0;padding:10px 16px;font-weight:700;cursor:pointer">KOPIUJ</button></p>' +
      '<p style="color:#B9BEB5">Nie pokazuj tego adresu na streamie. Po wklejeniu możesz zamknąć tę kartę.</p>';
    var ta = document.querySelector('textarea');
    document.getElementById('cp').onclick = function () { ta.select(); try { navigator.clipboard.writeText(url); } catch (e) { document.execCommand('copy'); } this.textContent = 'SKOPIOWANO'; };
  }

  function render() {
    if (!el.root) return;
    var play = !!(now && now.playing);
    if (play !== el.wasPlay) {
      if (play && el.wasPlay === false) {
        el.root.classList.add('showing');
        clearTimeout(el.showT); el.showT = setTimeout(function () { el.root.classList.remove('showing'); }, 650);
      }
      el.wasPlay = play;
    }
    el.root.classList.toggle('hidden', !play);
    // nic nie było jeszcze grane (brak utworu): nie pokazujemy nawet paska
    el.root.classList.toggle('empty', !now);
    if (!now) return;
    if (el.track.textContent !== now.track) el.track.textContent = now.track;
    if (el.artist.textContent !== now.artist) el.artist.textContent = now.artist;
    var pos = now.progress + (play ? Date.now() - now.at : 0);
    el.bar.style.width = Math.min(100, now.duration ? pos / now.duration * 100 : 0) + '%';
  }

  async function poll() {
    var t = await access();
    if (!t) { now = null; render(); if (!load().refresh) showLogin('' + (window.obsstudio ? 'Zaloguj Spotify w przeglądarce: snakeiter.github.io/overlay/muzyka.html' : 'POŁĄCZ SPOTIFY') + ''); return; }
    if (!el.root) build();
    try {
      var r = await fetch('https://api.spotify.com/v1/me/player/currently-playing', { headers: { Authorization: 'Bearer ' + t } });
      if (r.status === 204) { if (now) { now.playing = false; } }
      else if (r.status === 401) { var s = load(); s.exp = 0; save(s); }
      else if (r.ok) {
        var j = await r.json();
        var it = j.item;
        now = it ? { playing: !!j.is_playing, track: it.name || '',
          artist: (it.artists || (it.show ? [it.show] : [])).map(function (a) { return a.name; }).join(', '),
          progress: j.progress_ms || 0, duration: it.duration_ms || 0, at: Date.now() } : null;
      }
    } catch (e) {}
    render();
  }

  // Samoczynne odświeżenie, gdy w repo pojawi się nowa wersja (bez ruszania OBS)
  var ver = null;
  async function checkVersion() {
    try {
      var r = await fetch('version.txt?v=' + Date.now(), { cache: 'no-store' });
      if (!r.ok) return;
      var v = (await r.text()).trim();
      if (ver === null) ver = v; else if (v !== ver) location.reload();
    } catch (e) {}
  }

  async function start() {
    if (!CID) { document.body.innerHTML = '<button class="login">Brak Client ID w muzyka-config.js</button>'; return; }
    // Token przekazany z przeglądarki w adresie źródła OBS (#rt=...)
    var h = new URLSearchParams(location.hash.slice(1));
    if (h.get('rt')) {
      var s0 = load(); s0.refresh = h.get('rt'); s0.access = null; s0.exp = 0; save(s0);
      history.replaceState(null, '', REDIRECT + location.search);
    }
    var code = params.get('code');
    if (code) {
      var ver2 = sessionStorage.getItem('snk-ver') || localStorage.getItem('snk-ver');
      var ok = true;
      try { await tokenReq({ grant_type: 'authorization_code', code: code, redirect_uri: REDIRECT, code_verifier: ver2 }); } catch (e) { ok = false; }
      history.replaceState(null, '', REDIRECT);
      if (!window.obsstudio) { showObsLink(ok); return; }
    }
    if (params.get('error')) { showLogin('Spotify odmówił: ' + params.get('error') + ' (kliknij, by spróbować znowu)'); return; }
    if (load().refresh) build();
    poll(); setInterval(poll, 2000);
    setInterval(render, 250);
    checkVersion(); setInterval(checkVersion, 60000);
  }
  if (document.body) start(); else document.addEventListener('DOMContentLoaded', start);
})();
