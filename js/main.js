/* Melon Madness - wires the page to the game. */

(function () {
  var el = {
    canvas: document.getElementById('board'),
    score: document.getElementById('score'),
    level: document.getElementById('level'),
    gold: document.getElementById('gold'),
    best: document.getElementById('best'),
    tip: document.getElementById('tip'),
    fill: document.getElementById('timerfill'),
    sound: document.getElementById('sound'),
    overlay: document.getElementById('overlay'),
    title: document.getElementById('ov-title'),
    body: document.getElementById('ov-body'),
    btn: document.getElementById('ov-btn'),
    btn2: document.getElementById('ov-btn2')
  };

  var action1 = null, action2 = null;

  var ui = {
    setScore: function (v) { el.score.textContent = v.toLocaleString(); },

    setLevel: function (n, name) {
      el.level.textContent = n;
      el.tip.textContent = name ? name : '';
    },

    setSquares: function (v) { el.gold.textContent = v; },

    setTime: function (seconds, max) {
      var pct = max > 0 ? Math.max(0, Math.min(1, seconds / max)) : 0;
      el.fill.style.width = (pct * 100).toFixed(1) + '%';
      el.fill.className = pct < 0.15 ? 'danger' : (pct < 0.35 ? 'warn' : '');
    },

    setBest: function (v) { el.best.textContent = v > 0 ? 'Best ' + v.toLocaleString() : ''; },

    showOverlay: function (title, body, btnText, onBtn, btn2Text, onBtn2) {
      el.title.textContent = title;
      el.body.textContent = body || '';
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
      el.canvas.focus();
    }
  };

  el.btn.addEventListener('click', function () {
    Sfx.unlock();
    if (action1) action1();
  });

  el.btn2.addEventListener('click', function () {
    Sfx.unlock();
    if (action2) action2();
  });

  function paintSoundButton() {
    el.sound.classList.toggle('off', !Sfx.isOn());
  }

  el.sound.addEventListener('click', function () {
    Sfx.toggle();
    paintSoundButton();
    el.canvas.focus();
  });

  paintSoundButton();

  Game.init(el.canvas, ui);

  ui.showOverlay(
    'Melon Madness',
    'Swap two fruit side by side to line up three or more.\n' +
    'Every square you clear fruit from turns to gold.\n' +
    'Turn every square gold before the clock runs out.',
    'Start picking',
    function () { ui.hideOverlay(); Game.newGame(); }
  );
})();
