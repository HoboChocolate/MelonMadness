/* Melon Madness - wires the page to the game: the HUD, the overlay panels
   (title, players, pause, level cleared, out of time) and the buttons. */

(function () {
  var el = {
    canvas: document.getElementById('board'),
    score: document.getElementById('score'),
    level: document.getElementById('level'),
    gold: document.getElementById('gold'),
    best: document.getElementById('best'),
    tip: document.getElementById('tip'),
    row: document.getElementById('timerow'),
    label: document.getElementById('timelabel'),
    time: document.getElementById('timevalue'),
    fill: document.getElementById('timerfill'),
    pause: document.getElementById('pausebtn'),
    overlay: document.getElementById('overlay'),
    title: document.getElementById('ov-title'),
    body: document.getElementById('ov-body'),
    extra: document.getElementById('ov-extra'),
    btn: document.getElementById('ov-btn'),
    btn2: document.getElementById('ov-btn2')
  };

  var action1 = null, action2 = null;
  var playerName = '';

  function clockText(seconds) {
    var whole = Math.max(0, Math.ceil(seconds));
    var mins = Math.floor(whole / 60);
    var secs = whole % 60;
    return mins + ':' + (secs < 10 ? '0' : '') + secs;
  }

  /* ---------------------------------------------------- small builders */

  function node(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;   // never innerHTML: names
    return n;                                        // are typed by players
  }

  function miniButton(text, onClick, cls) {
    var b = node('button', 'mini' + (cls ? ' ' + cls : ''), text);
    b.type = 'button';
    b.addEventListener('click', function (ev) {
      ev.preventDefault();
      Sfx.unlock();
      Music.start();
      onClick();
    });
    return b;
  }

  function audioToggles(onChange) {
    var row = node('div', 'prow');
    var music = miniButton(Music.isOn() ? 'Music on' : 'Music off', function () {
      Music.toggle();
      onChange();
    }, Music.isOn() ? 'on' : 'off');
    var sfx = miniButton(Sfx.isOn() ? 'Effects on' : 'Effects off', function () {
      Sfx.toggle();
      onChange();
    }, Sfx.isOn() ? 'on' : 'off');
    row.appendChild(music);
    row.appendChild(sfx);
    return row;
  }

  function scoreTable() {
    var rows = Players.all().map(function (p) {
      return { name: p.name, timed: p.timed, free: p.free, top: Math.max(p.timed.score, p.free.score) };
    }).filter(function (r) { return r.top > 0; })
      .sort(function (a, b) { return b.top - a.top; })
      .slice(0, 6);

    if (!rows.length) return null;

    var table = node('table', 'scores');
    var caption = node('caption', null, 'Best scores on this computer');
    table.appendChild(caption);

    var head = node('tr');
    ['Player', 'Timed', 'Free'].forEach(function (h) { head.appendChild(node('th', null, h)); });
    table.appendChild(head);

    rows.forEach(function (r) {
      var tr = node('tr', r.name === playerName ? 'me' : null);
      tr.appendChild(node('td', null, r.name));
      var timed = node('td', r.timed.score ? null : 'dim',
        r.timed.score ? r.timed.score.toLocaleString() + '  L' + r.timed.level : '-');
      var free = node('td', r.free.score ? null : 'dim',
        r.free.score ? r.free.score.toLocaleString() + '  L' + r.free.level : '-');
      tr.appendChild(timed);
      tr.appendChild(free);
      table.appendChild(tr);
    });
    return table;
  }

  /* ---------------------------------------------------- the ui object */

  var ui = {
    setScore: function (v) { el.score.textContent = v.toLocaleString(); },

    setLevel: function (n, name) {
      el.level.textContent = n;
      el.tip.textContent = name || '';
    },

    setSquares: function (v) { el.gold.textContent = v; },

    /* Timed games count down and drain the bar; free play counts up. */
    setTime: function (seconds, max, mode) {
      el.time.textContent = clockText(seconds);
      if (mode === 'free') {
        el.row.className = 'free';
        el.label.textContent = 'Free play';
        return;
      }
      el.label.textContent = 'Time';
      el.fill.style.width = (max > 0 ? Math.max(0, Math.min(1, seconds / max)) * 100 : 0).toFixed(1) + '%';
      el.row.className = seconds <= CONFIG.panicAt ? 'danger'
                       : (seconds <= CONFIG.warnAt ? 'warn' : '');
    },

    setBest: function (v, mode) {
      el.best.textContent = v > 0
        ? 'Best ' + v.toLocaleString() + (mode === 'free' ? ' (free)' : '')
        : '';
    },

    setMode: function () { /* mode now lives on the title and pause panels */ },

    setPlayer: function (name) { playerName = name; },

    setBlur: function (on) { el.canvas.classList.toggle('blurred', !!on); },

    showOverlay: function (title, body, btnText, onBtn, btn2Text, onBtn2, extra) {
      el.title.textContent = title;
      el.body.textContent = body || '';
      el.extra.textContent = '';
      if (extra) el.extra.appendChild(extra);
      el.btn.textContent = btnText || 'Play';
      action1 = onBtn || null;
      if (btn2Text) {
        el.btn2.textContent = btn2Text;
        el.btn2.classList.remove('hidden');
        action2 = onBtn2 || null;
      } else {
        el.btn2.classList.add('hidden');
        action2 = null;
      }
      el.overlay.classList.remove('hidden');
    },

    hideOverlay: function () {
      el.overlay.classList.add('hidden');
      el.extra.textContent = '';
      el.canvas.focus();
    },

    showTitle: showTitle,
    showPause: showPause
  };

  /* ---------------------------------------------------- the panels */

  function showTitle() {
    Game.goToMenu();
    var extra = document.createDocumentFragment();

    var who = node('div', 'prow');
    var label = node('span', 'pwho', 'Playing as ');
    var strong = node('b', null, playerName || Players.currentName());
    label.appendChild(strong);
    who.appendChild(label);
    who.appendChild(miniButton('Change player', showPlayers));
    extra.appendChild(who);

    var table = scoreTable();
    if (table) extra.appendChild(table);

    extra.appendChild(audioToggles(showTitle));

    ui.showOverlay(
      'Melon Madness',
      'Line up three or more fruit. Every square you clear turns to gold - ' +
      'turn them all gold to finish the level.\n' +
      'Four in a row leaves a charged fruit behind; five leaves a golden melon.',
      'Timed game',
      function () { ui.hideOverlay(); Game.newGame('timed'); },
      'Free play - no clock',
      function () { ui.hideOverlay(); Game.newGame('free'); },
      extra
    );
  }

  function showPlayers() {
    var extra = document.createDocumentFragment();

    var list = node('div', 'plist');
    Players.all().forEach(function (p) {
      var isMe = p.name === Players.currentName();
      var b = miniButton(p.name, function () {
        Players.setCurrent(p.name);
        ui.setPlayer(Players.currentName());
        showTitle();
      }, isMe ? 'current' : null);
      list.appendChild(b);
    });
    extra.appendChild(list);

    var input = node('input', 'pname');
    input.type = 'text';
    input.placeholder = 'New player name';
    input.maxLength = 14;
    input.autocomplete = 'off';
    extra.appendChild(input);

    function addPlayer() {
      var name = input.value;
      if (!name.trim()) { input.focus(); return; }
      Players.add(name);
      ui.setPlayer(Players.currentName());
      showTitle();
    }
    input.addEventListener('keydown', function (ev) {
      if (ev.key === 'Enter') { ev.preventDefault(); addPlayer(); }
    });

    var row = node('div', 'prow');
    row.appendChild(miniButton('Add player', addPlayer));
    if (Players.all().length > 1) {
      row.appendChild(miniButton('Remove ' + Players.currentName(), function () {
        Players.remove(Players.currentName());
        ui.setPlayer(Players.currentName());
        showPlayers();
      }, 'danger'));
    }
    extra.appendChild(row);

    ui.showOverlay(
      'Who is playing?',
      'Scores are kept for each player on this computer.',
      'Back',
      showTitle,
      null, null,
      extra
    );
    setTimeout(function () { input.focus(); }, 50);
  }

  function showPause() {
    var extra = document.createDocumentFragment();
    extra.appendChild(audioToggles(showPause));
    ui.showOverlay(
      'Paused',
      'Take your time.',
      'Resume',
      function () { Game.resume(); },
      'Back to the start',
      function () { Game.resume(); showTitle(); },
      extra
    );
  }

  /* ---------------------------------------------------- buttons */

  el.btn.addEventListener('click', function () {
    Sfx.unlock();
    Music.start();
    if (action1) action1();
  });

  el.btn2.addEventListener('click', function () {
    Sfx.unlock();
    Music.start();
    if (action2) action2();
  });

  el.pause.addEventListener('click', function () {
    Sfx.unlock();
    Game.togglePause();
    el.canvas.focus();
  });

  Game.init(el.canvas, ui);
  ui.setBlur(true);
  showTitle();
})();
