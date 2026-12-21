/* Melon Madness - the game itself: layout, input, the turn state machine,
 * scoring and all the drawing. Talks to the page through the `ui` object
 * handed in by main.js. */

var Game = (function () {

  var canvas, ctx, ui;
  var cell = 0, pad = 0, dpr = 1;

  var board = null;
  var levelIndex = 0, level = null;
  var score = 0;
  var clock = 0, clockMax = 0, elapsed = 0;
  var mode = 'timed';                 // 'timed' or 'free'
  var stage = null;                   // which of CONFIG's STAGES we are in
  var warnedWarn = false, warnedPanic = false, lastTick = -1;

  var state = 'menu';     // menu | playing | won | lost
  var phase = 'idle';     // idle | swap | clear | fall | shuffle
  var phaseTimer = 0;
  var cascade = 0;

  var selected = null;    // index of the held fruit
  var lastSwap = [];      // the two squares the player last swapped, by choice
  var cursor = { c: 0, r: 0 };
  var pending = null;     // { a, b, reversed } swap in progress
  var clearing = null;    // match result waiting to pop

  var idleTime = 0, hint = null, keyboardMode = false;
  var nowMs = 0;
  var particles = [], popups = [], toast = null;

  /* ---------------------------------------------------------- helpers */

  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function cellCentre(c, r) {
    return { x: c * cell + cell / 2, y: r * cell + cell / 2 };
  }

  function adjacent(i, j) {
    var ac = i % board.cols, ar = Math.floor(i / board.cols);
    var bc = j % board.cols, br = Math.floor(j / board.cols);
    return Math.abs(ac - bc) + Math.abs(ar - br) === 1;
  }

  function clockText(seconds) {
    var whole = Math.max(0, Math.ceil(seconds));
    var mins = Math.floor(whole / 60);
    var secs = whole % 60;
    return mins + ':' + (secs < 10 ? '0' : '') + secs;
  }

  /* Scores belong to whoever is playing; Players keeps them, split by mode. */
  function currentBest() { return Players.best(mode); }

  function saveBest() { Players.record(mode, score, levelIndex + 1); }

  /* ---------------------------------------------------------- layout */

  function resize() {
    var css = canvas.clientWidth || 480;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.round(css * dpr);
    canvas.height = Math.round(css * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    cell = css / CONFIG.cols;
    pad = cell * 0.08;
    FruitArt.clearCache();   // sprites are painted for one size only
  }

  /* ---------------------------------------------------------- level flow */

  function loadLevel(n) {
    levelIndex = n;
    level = getLevel(n);

    // Somewhere new? Change the place and the band together.
    var nextStage = getStage(n + 1);
    if (!stage || nextStage.id !== stage.id) {
      stage = nextStage;
      Music.setStage(stage.id);
      ui.setStage(stage);
    }

    board = new Board(level);
    clockMax = levelTime(level);
    clock = clockMax;
    elapsed = 0;
    warnedWarn = false;
    warnedPanic = false;
    lastTick = -1;
    selected = null;
    pending = null;
    clearing = null;
    cascade = 0;
    hint = null;
    idleTime = 0;
    particles = [];
    popups = [];
    toast = null;
    phase = 'idle';
    cursor = { c: 0, r: 0 };
    var first = board.neighbours()[0];
    if (first) { cursor.c = first[0] % board.cols; cursor.r = Math.floor(first[0] / board.cols); }
    state = 'playing';
    refreshHud();
  }

  function refreshHud() {
    ui.setScore(score);
    ui.setLevel(levelIndex + 1, level ? level.name : '');
    ui.setSquares(board ? board.squaresLeft() : 0);
    ui.setTime(mode === 'free' ? elapsed : clock, clockMax, mode);
    ui.setBest(currentBest(), mode);
    ui.setMode(mode);
    ui.setPlayer(Players.currentName());
  }

  function win() {
    state = 'won';
    phase = 'idle';
    var bonus, line;
    if (mode === 'free') {
      bonus = CONFIG.score.freeClear;
      line = 'Cleared in ' + clockText(elapsed) + '.\nBonus: ' + bonus + ' points';
    } else {
      bonus = Math.floor(clock) * CONFIG.score.timeBonus;
      line = 'With ' + clockText(clock) + ' to spare.\nTime bonus: ' + bonus + ' points';
    }
    score += bonus;
    saveBest();
    refreshHud();
    Sfx.win();
    var ahead = getStage(levelIndex + 2);
    var heading = (stage && ahead.id !== stage.id)
      ? '\nNext: ' + ahead.name + ' - ' + ahead.blurb : '';
    ui.showOverlay(
      'Level ' + (levelIndex + 1) + ' cleared',
      'Every square is gold.\n' + line + '\nScore: ' + score + heading,
      'Next level', function () { ui.hideOverlay(); loadLevel(levelIndex + 1); }
    );
  }

  function lose() {
    state = 'lost';
    phase = 'idle';
    selected = null;
    saveBest();
    Sfx.lose();
    ui.showOverlay(
      'Out of time',
      'You had ' + board.squaresLeft() + ' square' + (board.squaresLeft() === 1 ? '' : 's') +
        ' left to turn.\nScore: ' + score,
      'Try this level again', function () { ui.hideOverlay(); loadLevel(levelIndex); },
      'Back to the start', function () { ui.showTitle(); }
    );
  }

  function pause() {
    if (state !== 'playing') return;
    state = 'paused';
    selected = null;
    Music.duck(true);
    Sfx.pause();
    ui.setBlur(true);
    ui.showPause();
  }

  function resume() {
    if (state !== 'paused') return;
    state = 'playing';
    Music.duck(false);
    Sfx.resume();
    ui.setBlur(false);
    ui.hideOverlay();
  }

  function newGame(chosenMode) {
    if (chosenMode) mode = chosenMode;
    try { localStorage.setItem(CONFIG.storage.mode, mode); } catch (e) {}
    ui.setBlur(false);
    score = 0;
    loadLevel(0);
    Music.start();
  }

  /* The clock gets louder as it runs down: a colour change and a word on the
     board at CONFIG.warnAt, then a tick every second from CONFIG.panicAt. */
  function checkClockWarnings() {
    if (!warnedWarn && clock <= CONFIG.warnAt) {
      warnedWarn = true;
      toast = { text: CONFIG.warnAt + ' seconds left', t: 0, life: 1.8 };
      Sfx.warning();
    }
    if (!warnedPanic && clock <= CONFIG.panicAt) {
      warnedPanic = true;
      toast = { text: 'Last ' + CONFIG.panicAt + ' seconds', t: 0, life: 1.4 };
    }
    if (clock <= CONFIG.panicAt && clock > 0) {
      var whole = Math.ceil(clock);
      if (whole !== lastTick) { lastTick = whole; Sfx.tick(); }
    }
  }

  /* ---------------------------------------------------------- moves */

  function beginSwap(i, j, reversed) {
    board.swap(i, j);
    var a = board.tiles[i], b = board.tiles[j];
    var ac = i % board.cols, ar = Math.floor(i / board.cols);
    var bc = j % board.cols, br = Math.floor(j / board.cols);
    if (a) { a.sdx = a.dx = bc - ac; a.sdy = a.dy = br - ar; }
    if (b) { b.sdx = b.dx = ac - bc; b.sdy = b.dy = ar - br; }
    pending = { a: i, b: j, reversed: !!reversed };
    if (!reversed) lastSwap = [i, j];
    phase = 'swap';
    phaseTimer = CONFIG.swapTime;
    if (!reversed) Sfx.swap();
  }

  function tryMove(i, j) {
    if (state !== 'playing' || phase !== 'idle') return;
    if (!board.tiles[i] || !board.tiles[j] || !adjacent(i, j)) return;
    selected = null;
    hint = null;
    idleTime = 0;
    beginSwap(i, j, false);
  }

  /* ---------------------------------------------------------- matching */

  function beginClear(result) {
    clearing = result;
    cascade++;
    result.cells.forEach(function (i) {
      var t = board.tiles[i];
      if (t) { t.state = 'clearing'; t.t = 0; }
    });
    var biggest = 0;
    result.runs.forEach(function (run) { if (run.length > biggest) biggest = run.length; });
    Sfx.match(cascade - 1, biggest);
    phase = 'clear';
    phaseTimer = CONFIG.clearTime;
  }

  /* Where a charged fruit should appear: the square the player moved, if it
     is in this run, otherwise the middle of the run. */
  function pickAnchor(run) {
    for (var k = 0; k < run.length; k++) {
      if (lastSwap.indexOf(run[k]) !== -1) return run[k];
    }
    return run[Math.floor(run.length / 2)];
  }

  function finishClear() {
    var multiplier = 1 + (cascade - 1) * CONFIG.score.cascadeStep;
    var gained = 0;
    var newGold = 0;
    var cells = new Set();
    clearing.cells.forEach(function (i) { cells.add(i); });

    /* 1. A run of four or more leaves a charged fruit behind rather than
          clearing that square: four gives one that clears its row and
          column, five or more a golden melon that clears a whole kind. */
    var promote = {};
    clearing.runs.forEach(function (run) {
      if (run.length < CONFIG.minMatch + 1) return;
      var anchor = pickAnchor(run);
      if (promote[anchor]) return;
      promote[anchor] = run.length >= CONFIG.minMatch + 2 ? 'kind' : 'line';
    });
    Object.keys(promote).forEach(function (key) { cells.delete(parseInt(key, 10)); });

    /* 2. Any charged fruit caught in this clear goes off, and what it takes
          out can set off more - so work through a queue until it settles. */
    var queue = [];
    var fired = [];
    cells.forEach(function (i) { queue.push(i); });
    while (queue.length) {
      var at = queue.pop();
      var tile = board.tiles[at];
      if (!tile || !tile.power) continue;
      var kind = tile.power;
      tile.power = null;                       // never fires twice
      fired.push({ index: at, kind: kind, type: tile.type });
      var extra = kind === 'line' ? board.lineCells(at) : board.cellsOfType(tile.type);
      extra.forEach(function (j) {
        if (promote[j]) return;                // leave a brand new charge alone
        if (!cells.has(j)) { cells.add(j); queue.push(j); }
      });
    }

    /* 3. Score the runs the player actually made. */
    clearing.runs.forEach(function (run) {
      var pts = CONFIG.score.perFruit * run.length;
      if (run.length === CONFIG.minMatch + 1) pts += CONFIG.score.bonus4;
      if (run.length >= CONFIG.minMatch + 2) pts += CONFIG.score.bonus5;
      pts = Math.round(pts * multiplier);
      gained += pts;
      var mid = run[Math.floor(run.length / 2)];
      var p = cellCentre(mid % board.cols, Math.floor(mid / board.cols));
      popups.push({ x: p.x, y: p.y, text: '+' + pts, t: 0, life: 0.9 });
    });

    /* 4. Everything that was caught goes, and its square turns gold. */
    cells.forEach(function (i) {
      var t = board.tiles[i];
      if (t) spawnBurst(i, t.type);
      board.tiles[i] = null;
      if (board.active[i] && !board.gold[i]) {
        board.gold[i] = true;
        newGold++;
      }
    });

    /* 5. Long matches spread the shine to the squares around them. */
    var splashed = 0;
    clearing.runs.forEach(function (run) {
      board.splash(run).forEach(function (i) {
        if (!board.gold[i]) {
          board.gold[i] = true;
          newGold++;
          splashed++;
          spawnSparkle(i);
        }
      });
    });
    if (splashed) {
      var long = clearing.runs.filter(function (r) { return r.length >= CONFIG.minMatch + 1; });
      if (long.length) {
        var head = long[0][0];
        var sp = cellCentre(head % board.cols, Math.floor(head / board.cols));
        popups.push({ x: sp.x, y: sp.y - cell * 0.5, text: 'Polish +' + splashed, t: 0, life: 1.0 });
      }
    }

    /* 6. Pay out and announce anything that went off. */
    if (fired.length) {
      gained += fired.length * CONFIG.score.powerFired;
      fired.forEach(function (f) {
        var p = cellCentre(f.index % board.cols, Math.floor(f.index / board.cols));
        popups.push({
          x: p.x, y: p.y - cell * 0.45,
          text: f.kind === 'line' ? 'Row & column!' : FRUITS[f.type].name + ' sweep!',
          t: 0, life: 1.2
        });
        if (f.kind === 'line') spawnBeam(f.index);
      });
      Sfx.power();
    }

    if (newGold) {
      gained += newGold * CONFIG.score.perGold;
      Sfx.gold();
    }

    // Anyone watching from the canopy enjoys a big one.
    if (fired.length || cascade > 1 || newGold >= 6 || Object.keys(promote).length) ui.cheer();
    if (cascade > 1) {
      // stack them down the board so a long chain stays readable
      var centre = cellCentre(board.cols / 2 - 0.5, 1 + Math.min(4, cascade - 2));
      popups.push({ x: centre.x, y: centre.y, text: 'Cascade x' + cascade, t: 0, life: 1.1 });
    }

    /* 7. Hand out the new charges. Their square turns gold too - the fruit
          that was matched there did its job. */
    Object.keys(promote).forEach(function (key) {
      var i = parseInt(key, 10);
      var t = board.tiles[i];
      if (!t) return;
      // beginClear marked this one for clearing along with the rest of its
      // run, and it is staying instead. Put it back to normal: a tile left
      // in the clearing state is drawn at zero size and is skipped by
      // findMatches, so it would sit there invisible and unmatchable.
      t.state = 'idle';
      t.t = 0;
      t.dx = 0;
      t.dy = 0;
      t.power = promote[key];
      t.pop = 1;
      if (board.active[i] && !board.gold[i]) { board.gold[i] = true; gained += CONFIG.score.perGold; }
      spawnSparkle(i);
    });
    if (Object.keys(promote).length) Sfx.charge();

    score += gained;
    clearing = null;
    board.collapse();
    phase = 'fall';
    refreshHud();
  }

  function settle() {
    // Once everything has landed nothing should still be mid-pop. If
    // anything is, put it back rather than leave an invisible square that
    // can never be matched.
    for (var k = 0; k < board.tiles.length; k++) {
      var stuck = board.tiles[k];
      if (stuck && stuck.state === 'clearing') { stuck.state = 'idle'; stuck.t = 0; }
    }

    var result = board.findMatches();
    if (result.cells.size > 0) {
      beginClear(result);
      return;
    }
    cascade = 0;
    if (board.squaresLeft() === 0) { win(); return; }
    if (!board.hasMove()) {
      board.reshuffle();
      Sfx.shuffle();
      toast = { text: 'No moves left - shuffling the fruit', t: 0, life: 1.6 };
      phase = 'idle';
      idleTime = 0;
      return;
    }
    phase = 'idle';
    idleTime = 0;
  }

  /* ---------------------------------------------------------- effects */

  function spawnBurst(i, type) {
    if (particles.length > 180) return;
    var p = cellCentre(i % board.cols, Math.floor(i / board.cols));
    var color = FruitArt.tint(FRUITS[type].id);
    for (var k = 0; k < 7; k++) {
      var a = Math.random() * Math.PI * 2;
      var speed = cell * (0.8 + Math.random() * 1.6);
      particles.push({
        x: p.x, y: p.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - cell * 0.6,
        r: cell * (0.04 + Math.random() * 0.06),
        color: color, t: 0, life: 0.45 + Math.random() * 0.3
      });
    }
  }

  function spawnBeam(i) {
    var c = i % board.cols, r = Math.floor(i / board.cols);
    var mid = cellCentre(c, r);
    for (var k = 0; k < 26; k++) {
      var along = (Math.random() * 2 - 1) * cell * 4;
      var horizontal = k % 2 === 0;
      particles.push({
        x: horizontal ? mid.x + along : mid.x,
        y: horizontal ? mid.y : mid.y + along,
        vx: horizontal ? (along > 0 ? 1 : -1) * cell * 3 : 0,
        vy: horizontal ? 0 : (along > 0 ? 1 : -1) * cell * 3,
        r: cell * 0.05,
        color: '#fff0c0', t: 0, life: 0.35, float: true
      });
    }
  }

  function spawnSparkle(i) {
    if (particles.length > 200) return;
    var p = cellCentre(i % board.cols, Math.floor(i / board.cols));
    for (var k = 0; k < 5; k++) {
      var a = Math.random() * Math.PI * 2;
      var speed = cell * (0.3 + Math.random() * 0.8);
      particles.push({
        x: p.x, y: p.y,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed - cell * 0.4,
        r: cell * (0.03 + Math.random() * 0.04),
        color: '#fff2b8', t: 0, life: 0.4 + Math.random() * 0.25
      });
    }
  }

  /* ---------------------------------------------------------- update */

  function update(dt, realDt) {
    var i, t;

    if (state === 'playing') {
      // Time follows the wall, not the frame rate, so a slow device doesn't
      // hand out extra. Capped so a backgrounded tab coming back doesn't
      // swallow the whole level at once.
      var step = Math.min(realDt, 0.5);
      if (mode === 'free') {
        elapsed += step;
        ui.setTime(elapsed, 0, mode);
      } else {
        clock -= step;
        ui.setTime(Math.max(0, clock), clockMax, mode);
        checkClockWarnings();
        if (clock <= 0) { clock = 0; lose(); }
      }
    }

    if (board) {
      for (i = 0; i < board.tiles.length; i++) {
        t = board.tiles[i];
        if (!t) continue;
        if (t.pop > 0) t.pop = Math.max(0, t.pop - dt / CONFIG.landPop);
        if (t.state === 'clearing') t.t += dt;
      }
    }

    if (phase === 'swap') {
      phaseTimer -= dt;
      var p = Math.max(0, phaseTimer / CONFIG.swapTime);
      var ease = p * p;
      [pending.a, pending.b].forEach(function (k) {
        var tile = board.tiles[k];
        if (!tile) return;
        tile.dx = tile.sdx * ease;
        tile.dy = tile.sdy * ease;
      });
      if (phaseTimer <= 0) {
        [pending.a, pending.b].forEach(function (k) {
          var tile = board.tiles[k];
          if (tile) { tile.dx = 0; tile.dy = 0; tile.sdx = 0; tile.sdy = 0; }
        });
        var result = board.findMatches();
        if (result.cells.size > 0) {
          pending = null;
          beginClear(result);
        } else if (!pending.reversed) {
          var a = pending.a, b = pending.b;
          Sfx.reject();
          beginSwap(a, b, true);
        } else {
          pending = null;
          phase = 'idle';
        }
      }
    } else if (phase === 'clear') {
      phaseTimer -= dt;
      if (phaseTimer <= 0) finishClear();
    } else if (phase === 'fall') {
      var moving = false;
      for (i = 0; i < board.tiles.length; i++) {
        t = board.tiles[i];
        if (!t || t.state !== 'fall') continue;
        t.vy += CONFIG.gravity * dt;
        t.dy += t.vy * dt;
        if (t.dy >= 0) {
          t.dy = 0; t.vy = 0; t.state = 'idle'; t.pop = 1;
          Sfx.land();
        } else {
          moving = true;
        }
      }
      if (!moving) settle();
    } else if (phase === 'idle' && state === 'playing') {
      idleTime += dt;
      if (idleTime > CONFIG.hintDelay && !hint) hint = board.findMove(true);
    }

    for (i = particles.length - 1; i >= 0; i--) {
      var q = particles[i];
      q.t += dt;
      if (!q.float) q.vy += cell * 9 * dt;
      q.x += q.vx * dt;
      q.y += q.vy * dt;
      if (q.t >= q.life) particles.splice(i, 1);
    }
    for (i = popups.length - 1; i >= 0; i--) {
      popups[i].t += dt;
      if (popups[i].t >= popups[i].life) popups.splice(i, 1);
    }
    if (toast) {
      toast.t += dt;
      if (toast.t >= toast.life) toast = null;
    }
  }

  /* ---------------------------------------------------------- drawing */

  function drawSquare(c, r, isGold) {
    var x = c * cell + pad / 2;
    var y = r * cell + pad / 2;
    var w = cell - pad;
    var radius = cell * 0.16;
    var g;

    if (isGold) {
      g = ctx.createLinearGradient(x, y, x, y + w);
      g.addColorStop(0, '#ffe39a');
      g.addColorStop(0.45, '#f2c14e');
      g.addColorStop(1, '#c08a16');
      roundRect(x, y, w, w, radius);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 246, 214, 0.75)';
      ctx.lineWidth = Math.max(1, cell * 0.025);
      roundRect(x + 1.5, y + 1.5, w - 3, w - 3, radius * 0.85);
      ctx.stroke();
      ctx.save();
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = '#ffffff';
      roundRect(x + w * 0.1, y + w * 0.1, w * 0.8, w * 0.22, radius * 0.6);
      ctx.fill();
      ctx.restore();
    } else {
      g = ctx.createLinearGradient(x, y, x, y + w);
      g.addColorStop(0, '#2c3a28');
      g.addColorStop(1, '#1a241a');
      roundRect(x, y, w, w, radius);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.lineWidth = Math.max(1, cell * 0.02);
      ctx.stroke();
    }
  }

  function drawTile(t) {
    var x = (t.c + t.dx) * cell + cell / 2;
    var y = (t.r + t.dy) * cell + cell / 2;
    var r = cell * 0.40;
    var alpha = 1;
    var sx = 1, sy = 1;

    if (t.state === 'clearing') {
      var p = Math.min(1, t.t / CONFIG.clearTime);
      var grow = p < 0.3 ? 1 + p * 0.9 : 1.27 * (1 - (p - 0.3) / 0.7);
      sx = sy = Math.max(0, grow);
      alpha = p < 0.45 ? 1 : 1 - (p - 0.45) / 0.55;
    } else if (t.pop > 0) {
      sx = 1 + 0.22 * t.pop;
      sy = 1 - 0.22 * t.pop;
      y += cell * 0.1 * t.pop;
    }

    ctx.save();
    ctx.globalAlpha = Math.max(0, alpha);
    ctx.translate(x, y);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    if (t.power) drawCharge(t, r);
    FruitArt.draw(ctx, FRUITS[t.type].id, 0, 0, r);
    if (t.power === 'line') drawChargeRing(t, r);
    ctx.restore();
  }

  /* A charged fruit glows; a golden melon sits in a halo. Drawn with the
     canvas already moved to the fruit's centre. */
  function drawCharge(t, r) {
    var pulse = 0.5 + 0.5 * Math.sin(nowMs / 240 + t.c + t.r);
    ctx.save();
    ctx.globalAlpha = 0.45 + 0.4 * pulse;
    var halo = ctx.createRadialGradient(0, 0, r * 0.55, 0, 0, r * 1.5);
    halo.addColorStop(0, t.power === 'kind' ? 'rgba(255,228,140,0.85)' : 'rgba(255,255,255,0.6)');
    halo.addColorStop(0.55, t.power === 'kind' ? 'rgba(255,206,74,0.5)' : 'rgba(210,236,255,0.35)');
    halo.addColorStop(1, 'rgba(255,214,90,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(0, 0, r * 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function drawChargeRing(t, r) {
    var pulse = 0.5 + 0.5 * Math.sin(nowMs / 200 + t.c);
    ctx.save();
    ctx.rotate(nowMs / 900);
    ctx.strokeStyle = 'rgba(255,255,255,' + (0.4 + 0.45 * pulse).toFixed(2) + ')';
    ctx.lineWidth = r * 0.13;
    ctx.lineCap = 'round';
    for (var i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(0, 0, r * 1.0, i * Math.PI / 2 + 0.35, i * Math.PI / 2 + 1.0);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawMarker(index, color, width) {
    var c = index % board.cols, r = Math.floor(index / board.cols);
    var x = c * cell + pad / 2, y = r * cell + pad / 2, w = cell - pad;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    roundRect(x, y, w, w, cell * 0.16);
    ctx.stroke();
    ctx.restore();
  }

  function draw(now) {
    nowMs = now;
    var size = CONFIG.cols * cell;
    ctx.clearRect(0, 0, size, size);

    // Only a wash, not a solid fill: the painting behind the page shows
    // through the gaps between the squares.
    var bg = ctx.createLinearGradient(0, 0, size, size);
    bg.addColorStop(0, 'rgba(84, 57, 42, 0.62)');
    bg.addColorStop(1, 'rgba(32, 21, 13, 0.78)');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, size, size);

    if (!board) return;

    var c, r, i;
    for (r = 0; r < board.rows; r++) {
      for (c = 0; c < board.cols; c++) {
        i = board.idx(c, r);
        if (board.active[i]) drawSquare(c, r, board.gold[i]);
      }
    }

    if (hint && phase === 'idle') {
      var pulse = 0.4 + 0.4 * Math.sin(now / 160);
      drawMarker(hint[0], 'rgba(255, 255, 255, ' + pulse.toFixed(2) + ')', Math.max(2, cell * 0.05));
      drawMarker(hint[1], 'rgba(255, 255, 255, ' + pulse.toFixed(2) + ')', Math.max(2, cell * 0.05));
    }

    for (i = 0; i < board.tiles.length; i++) {
      if (board.tiles[i] && board.tiles[i].state !== 'clearing') drawTile(board.tiles[i]);
    }
    for (i = 0; i < board.tiles.length; i++) {
      if (board.tiles[i] && board.tiles[i].state === 'clearing') drawTile(board.tiles[i]);
    }

    if (selected !== null) drawMarker(selected, '#ffffff', Math.max(2, cell * 0.07));
    if (keyboardMode && document.activeElement === canvas &&
        board.active[board.idx(cursor.c, cursor.r)]) {
      drawMarker(board.idx(cursor.c, cursor.r), 'rgba(242, 193, 78, 0.9)', Math.max(2, cell * 0.04));
    }

    particles.forEach(function (q) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - q.t / q.life);
      ctx.fillStyle = q.color;
      ctx.beginPath();
      ctx.arc(q.x, q.y, q.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    });

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    popups.forEach(function (p) {
      var k = p.t / p.life;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - k);
      ctx.font = '700 ' + Math.round(cell * 0.34) + 'px "Trebuchet MS", sans-serif';
      ctx.lineWidth = Math.max(2, cell * 0.05);
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.6)';
      ctx.fillStyle = '#fff4cf';
      var y = p.y - k * cell * 0.9;
      ctx.strokeText(p.text, p.x, y);
      ctx.fillText(p.text, p.x, y);
      ctx.restore();
    });

    if (toast) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, 2 - 2 * (toast.t / toast.life));
      ctx.fillStyle = 'rgba(0, 0, 0, 0.65)';
      roundRect(size * 0.08, size * 0.44, size * 0.84, cell * 0.8, cell * 0.2);
      ctx.fill();
      ctx.fillStyle = '#f6efdd';
      ctx.font = '600 ' + Math.round(cell * 0.26) + 'px "Trebuchet MS", sans-serif';
      ctx.fillText(toast.text, size / 2, size * 0.44 + cell * 0.4);
      ctx.restore();
    }
  }

  /* ---------------------------------------------------------- input */

  function cellFromEvent(ev) {
    var rect = canvas.getBoundingClientRect();
    var c = Math.floor((ev.clientX - rect.left) / rect.width * CONFIG.cols);
    var r = Math.floor((ev.clientY - rect.top) / rect.height * CONFIG.rows);
    if (!board || !board.isActive(c, r) || !board.get(c, r)) return null;
    return { c: c, r: r, index: board.idx(c, r) };
  }

  var drag = null;

  function onDown(ev) {
    Sfx.unlock();
    canvas.focus();
    if (state !== 'playing' || phase !== 'idle') return;
    var hitCell = cellFromEvent(ev);
    keyboardMode = false;
    if (!hitCell) { selected = null; return; }
    idleTime = 0;
    hint = null;
    cursor = { c: hitCell.c, r: hitCell.r };
    drag = hitCell;
    if (selected !== null && adjacent(selected, hitCell.index)) {
      tryMove(selected, hitCell.index);
    } else if (selected === hitCell.index) {
      selected = null;
    } else {
      selected = hitCell.index;
      Sfx.select();
    }
  }

  function onMove(ev) {
    if (!drag || state !== 'playing' || phase !== 'idle') return;
    var hitCell = cellFromEvent(ev);
    if (!hitCell || hitCell.index === drag.index) return;
    if (adjacent(drag.index, hitCell.index)) {
      var from = drag.index;
      drag = null;
      tryMove(from, hitCell.index);
    }
  }

  function onUp() { drag = null; }

  function onKey(ev) {
    if (state !== 'playing') return;
    keyboardMode = true;
    var dc = 0, dr = 0;
    if (ev.key === 'ArrowLeft') dc = -1;
    else if (ev.key === 'ArrowRight') dc = 1;
    else if (ev.key === 'ArrowUp') dr = -1;
    else if (ev.key === 'ArrowDown') dr = 1;
    else if (ev.key === 'h' || ev.key === 'H') {
      hint = board.findMove(true);
      ev.preventDefault();
      return;
    } else if (ev.key === ' ' || ev.key === 'Enter') {
      var here = board.idx(cursor.c, cursor.r);
      if (!board.get(cursor.c, cursor.r)) return;
      if (selected !== null && adjacent(selected, here)) tryMove(selected, here);
      else if (selected === here) selected = null;
      else { selected = here; Sfx.select(); }
      ev.preventDefault();
      return;
    } else {
      return;
    }

    ev.preventDefault();
    idleTime = 0;
    hint = null;
    if (selected !== null) {
      var sc = selected % board.cols, sr = Math.floor(selected / board.cols);
      var tc = sc + dc, tr = sr + dr;
      if (board.get(tc, tr)) {
        cursor = { c: tc, r: tr };
        tryMove(selected, board.idx(tc, tr));
        return;
      }
    }
    var nc = Math.min(board.cols - 1, Math.max(0, cursor.c + dc));
    var nr = Math.min(board.rows - 1, Math.max(0, cursor.r + dr));
    if (board.isActive(nc, nr)) cursor = { c: nc, r: nr };
  }

  /* ---------------------------------------------------------- boot */

  var last = 0;

  function frame(now) {
    var realDt = (now - last) / 1000 || 0;
    var dt = Math.min(0.05, realDt);
    last = now;
    if (state === 'playing' || state === 'won' || state === 'lost') update(dt, realDt);
    // 'paused' and 'menu' deliberately fall through to draw only
    draw(now);
    requestAnimationFrame(frame);
  }

  return {
    init: function (canvasEl, uiHooks) {
      canvas = canvasEl;
      ctx = canvas.getContext('2d');
      ui = uiHooks;
      canvas.tabIndex = 0;
      try {
        var saved = localStorage.getItem(CONFIG.storage.mode);
        if (saved === 'free' || saved === 'timed') mode = saved;
      } catch (e) {}
      resize();
      window.addEventListener('resize', resize);
      canvas.addEventListener('pointerdown', onDown);
      canvas.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
      window.addEventListener('pointercancel', onUp);
      canvas.addEventListener('keydown', onKey);
      window.addEventListener('keydown', function (ev) {
        if (ev.key === 'Escape' || ev.key === 'p' || ev.key === 'P') {
          if (state === 'playing' || state === 'paused') {
            ev.preventDefault();
            if (state === 'playing') pause(); else resume();
          }
        }
      });
      ui.setBest(currentBest(), mode);
      ui.setMode(mode);
      ui.setPlayer(Players.currentName());
      var first = levelTime(getLevel(0));
      ui.setTime(first, first, mode);
      requestAnimationFrame(function (t) { last = t; frame(t); });
    },

    newGame: newGame,
    retryLevel: function () { loadLevel(levelIndex); },
    getMode: function () { return mode; },
    setMode: function (m) {
      mode = (m === 'free') ? 'free' : 'timed';
      try { localStorage.setItem(CONFIG.storage.mode, mode); } catch (e) {}
      ui.setMode(mode);
      ui.setBest(currentBest(), mode);
      return mode;
    },
    goToMenu: function () { state = 'menu'; ui.setBlur(true); },
    pause: pause,
    resume: resume,
    togglePause: function () {
      if (state === 'playing') pause();
      else if (state === 'paused') resume();
    },
    isPlaying: function () { return state === 'playing'; },
    isPaused: function () { return state === 'paused'; },

    /* Handles for tools/screenshot.js and anything else that wants to drive
     * the game from outside. Not used by the game itself. */
    peek: function () {
      return { board: board, state: state, phase: phase, score: score,
               level: levelIndex + 1, stage: stage ? stage.id : null };
    },
    setClock: function (seconds) { clock = seconds; },
    goToLevel: function (n) { loadLevel(n); },

    getBest: function () { return currentBest(); },
    getScore: function () { return score; }
  };
})();
