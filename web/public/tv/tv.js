/* La tele (#114). ES5 a propósito: el navegador de una tele se queda en el año en que se vendió, y aquí no pasa
   por el compilador. Nada de const, flechas, plantillas ni fetch. test/unit/tv.test.mjs lo vigila. */
(function () {
  'use strict';
  var API = '../api/tv';
  var LANG = /^es/i.test(navigator.language || navigator.userLanguage || '') ? 'es' : 'en';
  var TEXT = {
    es: {
      title: 'fiesta. en la tele', link: 'Pon fiesta en esta tele', codeLabel: 'Código de esta tele', wait: 'Esta pantalla cambia sola en cuanto lo escribas.',
      step1: 'Empieza la fiesta en tu móvil u ordenador.', step2a: 'Arriba, en tu panel, pulsa', step2b: '«Ver en la tele».', step3: 'Escribe el código.',
      now: 'Ahora suena', paused: 'En pausa', first: 'Esperando la primera canción', scan: 'Escanea el código y pon algo', by: 'Pedida por {x}', host: 'Relleno: playlist del anfitrión',
      next: 'A continuación', empty: 'La cola está vacía. ¡Escanea el código y pon algo!', more: 'y {x} más en la cola', who: ' · de {x}', fed: 'Ya va a sonar', pinned: 'Fijada por el anfitrión',
      join: 'Escanea y pon tu canción', qr: 'Código QR para entrar a la fiesta', waiting: 'Esperando a que empiece la fiesta…', recap: 'Resumen de la noche',
      best: 'Canción de la noche', dj: 'DJ de la noche', nobody: 'Nadie todavía', loved: 'Las más queridas', none: 'Sin likes ni votos todavía',
      songs: ['canción', 'canciones'], likes: ['like', 'likes'], votes: ['voto', 'votos'], guests: ['invitado', 'invitados'],
      busy: 'Spotify va saturado, un momento…', away: 'El anfitrión ha cerrado fiesta. La cola sigue en cuanto la vuelva a abrir.', stopped: 'La música está parada, avisando al anfitrión…',
      offline: 'Reconectando…', full: 'Con OK se ve a pantalla completa.'
    },
    en: {
      title: 'fiesta. on TV', link: 'Put fiesta on this TV', codeLabel: 'This TV’s code', wait: 'This screen changes by itself once you enter it.',
      step1: 'Start the party on your phone or computer.', step2a: 'At the top of your panel, press', step2b: '“Show on a TV”.', step3: 'Enter the code.',
      now: 'Now playing', paused: 'Paused', first: 'Waiting for the first song', scan: 'Scan the code and add a song', by: 'Requested by {x}', host: 'From the host’s playlist',
      next: 'Up next', empty: 'The queue is empty. Scan the code and add a song!', more: 'and {x} more in the queue', who: ' · by {x}', fed: 'Coming up next', pinned: 'Pinned by the host',
      join: 'Scan to add your song', qr: 'Scan this QR code to join the party', waiting: 'Waiting for the party to start…', recap: 'Tonight’s recap',
      best: 'Song of the night', dj: 'DJ of the night', nobody: 'Nobody yet', loved: 'Most loved', none: 'No likes or votes yet',
      songs: ['song', 'songs'], likes: ['like', 'likes'], votes: ['vote', 'votes'], guests: ['guest', 'guests'],
      busy: 'Spotify is busy. Give it a moment…', away: 'The host has closed fiesta. The queue carries on as soon as they open it again.', stopped: 'The music has stopped. Letting the host know…',
      offline: 'Reconnecting…', full: 'Press OK for full screen.'
    }
  }[LANG];
  var ICON = {
    screen: '<rect width="20" height="14" x="2" y="3" rx="2"/><path d="M8 21h8M12 17v4"/>',
    up: '<path d="m5 12 7-7 7 7M12 19V5"/>',
    heart: '<path fill="currentColor" d="M19 14c1.5-1.5 3-3.2 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.8 0-3 .5-4.5 2-1.5-1.5-2.7-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4 3 5.5l7 7Z"/>'
  };

  function byId(id) { return document.getElementById(id); }
  function say(key, x) { return TEXT[key].replace('{x}', x); }
  /** Los textos entran siempre como texto, nunca como HTML: los nombres los escriben los invitados. */
  function el(tag, cls, kids) {
    var node = document.createElement(tag), i;
    if (cls) node.className = cls;
    if (kids === undefined || kids === null) return node;
    if (!(kids instanceof Array)) kids = [kids];
    for (i = 0; i < kids.length; i++) if (kids[i] !== null) node.appendChild(typeof kids[i] === 'object' ? kids[i] : document.createTextNode(kids[i]));
    return node;
  }
  function icon(name) {
    var box = el('span');
    box.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICON[name] + '</svg>';
    return box.firstChild;
  }
  function picture(src, cls, alt) {
    var img = el('img', cls);
    img.alt = alt || '';
    img.src = src;
    return img;
  }
  function logo(cls) { return el('span', 'poster ' + cls, ['fiesta', el('span', 'tone', '.')]); }
  function show(node) {
    var screen = byId('screen');
    while (screen.firstChild) screen.removeChild(screen.firstChild);
    screen.appendChild(node);
  }
  function write(id, text) { if (byId(id).textContent !== text) byId(id).textContent = text; }

  // ---------- color: los mismos tonos que index.css, calculados aquí porque oklch() es de 2023 ----------
  function hex(l, c, h) {
    var a, b, x, y, z, rgb, i, v, out;
    for (;; c *= 0.96) {
      a = c * Math.cos(h * Math.PI / 180); b = c * Math.sin(h * Math.PI / 180);
      x = Math.pow(l + 0.3963377774 * a + 0.2158037573 * b, 3);
      y = Math.pow(l - 0.1055613458 * a - 0.0638541728 * b, 3);
      z = Math.pow(l - 0.0894841775 * a - 1.291485548 * b, 3);
      rgb = [4.0767416621 * x - 3.3077115913 * y + 0.2309699292 * z, -1.2684380046 * x + 2.6097574011 * y - 0.3413193965 * z, -0.0041960863 * x - 0.7034186147 * y + 1.707614701 * z];
      if (c < 0.004 || Math.min(rgb[0], rgb[1], rgb[2]) > -0.001 && Math.max(rgb[0], rgb[1], rgb[2]) < 1.001) break;
    }
    for (out = '#', i = 0; i < 3; i++) {
      v = Math.max(0, Math.min(1, rgb[i]));
      v = Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055));
      out += (v < 16 ? '0' : '') + v.toString(16);
    }
    return out;
  }
  var sheet = document.head.appendChild(el('style'));
  function paint(h, k) {
    var ink = hex(0.17, 0.05 * k, h), front = hex(0.97, 0.012 * k, h), back = hex(0.165, 0.032 * k, h), song = hex(0.76, 0.17 * k, h);
    sheet.textContent = 'body{background:' + back + ';color:' + front + '}.slab{background:' + song + ';color:' + ink + '}.tone{color:' + song + '}.slab .tone{color:inherit}' +
      '.tint{color:' + hex(0.86, 0.12 * k, h) + '}.soft{color:' + hex(0.79, 0.03 * k, h) + '}.band{background:' + hex(0.21, 0.04 * k, h) + ';border-color:' + song + '}' +
      '.next li{border-color:' + hex(0.36, 0.045 * k, h) + '}.final dl{border-color:' + ink + '}.eq i,.track div{background:' + ink + '}.track{background:' + hex(0.62, 0.14 * k, h) + '}' +
      '#toast{background:' + front + ';color:' + back + '}';
  }
  var rest = Math.random() * 360, painted = null;
  function lin(v) { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }
  function dominant(img) {
    var c = document.createElement('canvas'), g, d, i, mx, mn, sat, wt, r = 0, gr = 0, b = 0, w = 0, R, G, B, l, m, s, A, Q, chroma;
    c.width = c.height = 24;
    g = c.getContext('2d');
    g.drawImage(img, 0, 0, 24, 24);
    d = g.getImageData(0, 0, 24, 24).data;
    for (i = 0; i < d.length; i += 4) {
      mx = Math.max(d[i], d[i + 1], d[i + 2]); mn = Math.min(d[i], d[i + 1], d[i + 2]);
      sat = mx ? (mx - mn) / mx : 0; wt = 0.05 + sat * sat * (mx / 255);
      r += d[i] * wt; gr += d[i + 1] * wt; b += d[i + 2] * wt; w += wt;
    }
    R = lin(r / w); G = lin(gr / w); B = lin(b / w);
    l = Math.pow(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B, 1 / 3);
    m = Math.pow(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B, 1 / 3);
    s = Math.pow(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B, 1 / 3);
    A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s; Q = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
    chroma = Math.sqrt(A * A + Q * Q);
    paint((Math.atan2(Q, A) * 180 / Math.PI + 360) % 360, chroma < 0.025 ? 0.15 : Math.min(1, 0.45 + chroma * 4));
  }
  function colour(url) {
    var img;
    if (url === painted) return;
    painted = url;
    if (!url) { paint(rest, 1); return; }
    img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = function () { if (painted === url) try { dominant(img); } catch (e) { paint(rest, 1); } };
    img.onerror = function () { if (painted === url) paint(rest, 1); };
    img.src = url;
  }

  // ---------- pantallas ----------
  var shown = '', live = null, clock = 0;

  function codeScreen(code) {
    if (shown === code) return;
    shown = code; live = null;
    colour(null);
    var digits = el('p', 'poster nums code', [code.slice(0, 3), el('span', '', code.slice(3))]);
    show(el('div', 'link', [
      el('section', 'slab', [logo('logo'), el('div', '', [el('h1', 'poster', TEXT.link), el('p', 'hidden', TEXT.codeLabel), digits]), el('div', 'wait strong', [el('p', '', TEXT.wait), el('p', 'ok', TEXT.full)])]),
      el('ol', '', [
        el('li', '', [el('b', 'poster tone', '1'), el('span', '', TEXT.step1)]),
        el('li', '', [el('b', 'poster tone', '2'), el('span', '', [TEXT.step2a + ' ', icon('screen'), ' ' + TEXT.step2b])]),
        el('li', '', [el('b', 'poster tone', '3'), el('span', '', TEXT.step3)])
      ])
    ]));
  }
  function waitScreen() {
    if (shown === 'wait') return;
    shown = 'wait';
    show(el('div', 'slab wait-host', [el('p', 'poster giant', 'fiesta.'), el('div', '', [el('h1', 'poster', TEXT.waiting), el('p', 'ok strong', TEXT.full)])]));
  }

  function stats(s) {
    var rows = [['songs', s.songs], ['likes', s.playLikes], ['votes', s.queueLikes], ['guests', s.joined || 0]], out = [], i;
    for (i = 0; i < 4; i++) out.push(el('div', '', [el('dt', '', TEXT[rows[i][0]][rows[i][1] === 1 ? 0 : 1]), el('dd', 'poster nums', String(rows[i][1]))]));
    return el('dl', '', out);
  }
  function loved(list) {
    var out = [], i;
    for (i = 0; i < list.length; i++) out.push(el('li', '', [el('span', 'poster', String(i + 1)), el('span', 'cut', list[i].name), el('span', 'nums', '♥ ' + list[i].likes)]));
    return el('div', 'top3', [el('h2', 'soft', TEXT.loved), el('ol', '', out.length ? out : el('li', '', TEXT.none))]);
  }
  function band(s) {
    var song = s.songOfNight;
    return el('section', 'band', [stats(s),
      el('div', '', [el('h2', 'soft', TEXT.best), el('p', 'poster big cut', song ? song.name : TEXT.none), el('p', 'cut', song ? song.artists.join(', ') : '')]),
      el('div', '', [el('h2', 'soft', TEXT.dj), el('p', 'poster big cut', s.bestDj ? s.bestDj.name : TEXT.nobody)]),
      loved(s.top.slice(0, 3))]);
  }
  function finalScreen(s) {
    var song = s.songOfNight, key = 'final' + JSON.stringify(s);
    if (shown === key) return;
    shown = key;
    colour(song && song.image);
    show(el('div', 'slab final', [
      el('header', '', [el('h1', 'poster', TEXT.recap), el('p', 'strong', s.name || '')]),
      el('div', 'row', [
        song ? el('section', 'song', [song.image ? picture(song.image, 'cover') : null, el('div', '', [el('h2', '', TEXT.best), el('p', 'poster title', song.name), el('p', 'artists', song.artists.join(', '))])]) : null,
        el('section', 'dj', [el('h2', '', TEXT.dj), el('p', 'poster title', s.bestDj ? s.bestDj.name : TEXT.nobody), loved(s.top)])
      ]),
      stats(s)
    ]));
  }

  function time(ms) { var s = Math.max(0, Math.floor(ms / 1000)), r = s % 60; return Math.floor(s / 60) + ':' + (r < 10 ? '0' : '') + r; }
  function progress() {
    var np = live && live.nowPlaying, ms, bar = byId('bar');
    if (!np || !bar) return;
    ms = np.isPlaying ? Math.min(np.durationMs, np.progressMs + (new Date().getTime() + clock - np.at) * (live.timeScale || 1)) : np.progressMs;
    bar.style.transform = 'scaleX(' + (np.durationMs ? Math.max(0, Math.min(1, ms / np.durationMs)) : 0) + ')';
    write('spent', time(ms));
  }
  /** Solo las canciones que caben enteras; el resto se cuenta. */
  function queue() {
    var box = byId('next'), list = live.queue, room, n, i, q, row;
    if (!box) return;
    while (box.firstChild) box.removeChild(box.firstChild);
    write('more', '');
    if (!list.length) { box.appendChild(el('li', 'empty soft', TEXT.empty)); return; }
    room = Math.max(1, Math.floor(box.clientHeight / (parseFloat(getComputedStyle(document.documentElement).fontSize) * 1.02)));
    n = Math.min(list.length, room, 6);
    for (i = 0; i < n; i++) {
      q = list[i];
      row = el('li', '', [
        el('span', 'n poster tone nums', String(i + 1)),
        el('div', 'what', [el('p', 'name cut', q.name), el('p', 'who soft', [el('span', 'cut', q.fed ? TEXT.fed : q.pinned ? TEXT.pinned : q.artists.join(', ')), el('span', '', say('who', q.by))])]),
        !q.fed && q.votes ? el('span', 'votes tint nums', [icon('up'), String(q.votes), el('span', 'hidden', ' ' + TEXT.votes[q.votes === 1 ? 0 : 1])]) : null
      ]);
      box.appendChild(row);
    }
    if (list.length > n) write('more', say('more', list.length - n));
  }
  function partyScreen() {
    var np = live.nowPlaying, name = np ? np.name : TEXT.first, sum = live.summary, size, parts;
    // la cola se pinta aparte: así la carátula y el QR no parpadean con cada voto
    var key = 'party' + JSON.stringify([np && [np.trackId, np.isPlaying, np.by, np.likes], sum, live.code, live.party.name]);
    if (shown !== key) {
      shown = key;
      colour(np && np.image);
      size = (name.length > 34 ? 0.8 : name.length > 20 ? 1.1 : 1.5) * (sum ? 0.68 : 1);
      parts = [el('p', 'state strong', [el('span', 'eq' + (np && np.isPlaying ? ' on' : ''), [el('i'), el('i'), el('i')]), np && !np.isPlaying ? TEXT.paused : TEXT.now]), el('h1', 'poster', name),
        el('p', 'artists strong', np ? np.artists.join(', ') : TEXT.scan)];
      parts[1].style.fontSize = size + 'rem';
      if (np) {
        parts.push(el('p', 'by', np.by ? say('by', np.by) : TEXT.host), el('div', 'track', el('div')), el('p', 'times strong nums', [el('span'), el('span', '', time(np.durationMs))]));
        parts[4].firstChild.id = 'bar'; parts[5].firstChild.id = 'spent';
      }
      var qr = picture(API + '/qr.svg?' + live.code, '', TEXT.qr), next = el('ol', 'next'), more = el('p', 'more soft');
      next.id = 'next'; more.id = 'more';
      show(el('div', 'party' + (sum ? ' recap' : ''), [
        el('div', 'stage', [
          el('section', 'slab now', [
            el('div', 'top', [np && np.image ? picture(np.image, 'cover') : el('span', 'cover'), np && np.likes ? el('p', 'likes poster nums', [icon('heart'), String(np.likes), el('span', 'hidden', ' ' + TEXT.likes[np.likes === 1 ? 0 : 1])]) : null]),
            el('div', '', parts)
          ]),
          el('aside', 'side', [
            el('header', 'cut', [logo('logo'), live.party.name || '']),
            el('h2', 'poster', TEXT.next), next, more,
            el('section', 'join', [qr, el('div', '', [el('h2', 'poster', TEXT.join), el('p', 'where soft', live.publicHost.replace(/\/p\/[^\/]+$/, '/unirse')), el('p', 'key poster tone', live.code)])])
          ])
        ]),
        sum ? band(sum) : null
      ]));
    }
    queue();
    progress();
  }
  function render() {
    var status = live.party.active && live.status;
    write('note', status === 'rate_limited' ? TEXT.busy : status === 'host_offline' ? TEXT.away : /^(no_device|disconnected|not_configured|premium_required)$/.test(status || '') ? TEXT.stopped : '');
    if (live.party.active) partyScreen();
    else {
      write('toast', ''); // los avisos eran de la fiesta que acaba de terminar
      if (live.summary) finalScreen(live.summary);
      else { colour(null); waitScreen(); }
    }
  }

  // ---------- conexión: código mientras no está vinculada, y después avisos en directo ----------
  var source = null, timer = 0, toastTimer = 0, lost = 0;
  function later(ms) { clearTimeout(timer); timer = setTimeout(check, ms); }
  function offline() { if (!lost) lost = setTimeout(function () { write('note', TEXT.offline); }, 4000); }
  function online() { clearTimeout(lost); lost = 0; if (byId('note').textContent === TEXT.offline) write('note', ''); }
  function close() { if (source) source.close(); source = null; }
  function listen() {
    source = new EventSource(API + '/events');
    source.addEventListener('state', function (e) {
      online();
      live = JSON.parse(e.data);
      clock = live.serverNow - new Date().getTime();
      render();
    });
    source.addEventListener('toast', function (e) {
      write('toast', JSON.parse(e.data).text);
      clearTimeout(toastTimer);
      toastTimer = setTimeout(function () { write('toast', ''); }, 5200);
    });
    source.onerror = function () {
      offline();
      if (source && source.readyState === 2) { close(); later(3000); } // el servidor la ha rechazado: preguntar por qué
    };
  }
  function check() {
    var ask = new XMLHttpRequest();
    ask.open('POST', API, true);
    ask.setRequestHeader('Content-Type', 'application/json');
    ask.timeout = 15000;
    ask.onreadystatechange = function () {
      var answer;
      if (ask.readyState !== 4) return;
      if (ask.status !== 200) { offline(); later(ask.status === 429 ? 30000 : 5000); return; }
      answer = JSON.parse(ask.responseText);
      if (answer.linked) { if (!source) listen(); later(60000); return; }
      close(); online();
      write('note', '');
      codeScreen(answer.code);
      later(3000);
    };
    ask.send('{}');
  }

  // al volver de estar apagada, la conexión puede seguir pareciendo abierta
  var last = new Date().getTime();
  setInterval(function () {
    var t = new Date().getTime();
    if (t - last > 20000) { close(); check(); }
    last = t;
    progress();
  }, 500);

  // pantalla completa con el botón OK del mando, y sin que la tele se duerma si su navegador lo permite
  function isFull() { return document.fullscreenElement || document.webkitFullscreenElement; }
  function mark() { document.body.className = 'ready' + (isFull() ? ' full' : ''); }
  function full() {
    var root = document.documentElement, ask = root.requestFullscreen || root.webkitRequestFullscreen || root.webkitRequestFullScreen, wait;
    if (!ask || isFull()) return;
    wait = ask.call(root);
    if (wait && wait.then) wait.then(null, function () {});
  }
  function awake() {
    if (navigator.wakeLock && document.visibilityState === 'visible') navigator.wakeLock.request('screen').then(null, function () {});
  }
  document.addEventListener('click', full);
  document.addEventListener('keydown', function (e) { if (e.keyCode === 13) full(); });
  document.addEventListener('visibilitychange', awake);
  document.addEventListener('fullscreenchange', mark);
  document.addEventListener('webkitfullscreenchange', mark);
  window.addEventListener('resize', function () { if (live && live.party.active) queue(); });
  // el QR se mueve un poco cada tres minutos para no marcar la pantalla
  setInterval(function () {
    var join = document.querySelector('.join');
    if (join) join.style.transform = 'translate(' + ((Math.random() * 2 - 1) * 0.15).toFixed(3) + 'rem,' + ((Math.random() * 2 - 1) * 0.12).toFixed(3) + 'rem)';
  }, 180000);

  document.documentElement.lang = LANG;
  document.title = TEXT.title;
  paint(rest, 1);
  setTimeout(mark, 100);
  awake();
  check();
})();
