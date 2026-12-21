/* Melon Madness - charged fruit check.
 *
 *   node tools/check-powers.js
 *
 * Drives a real browser, sets the board up by hand so a four in a row is
 * guaranteed, and then checks the whole life of a charged fruit:
 *
 *   - a run of four leaves one behind
 *   - the fruit it leaves is a normal, visible, matchable tile
 *   - matching it clears its row and column
 *   - nothing is left stuck mid-pop (an invisible square that can never be
 *     matched, which is exactly what a bug here produced once before)
 *
 * Needs: npm install puppeteer-core, and Chrome on the machine. */

var puppeteer = require('puppeteer-core');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var CHROME = process.env.CHROME || '/usr/bin/google-chrome';
var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

var failures = [];
function check(ok, msg) {
  console.log((ok ? '  ok   ' : '  FAIL ') + msg);
  if (!ok) failures.push(msg);
}

(async function () {
  var browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--allow-file-access-from-files', '--hide-scrollbars']
  });
  var page = await browser.newPage();
  await page.setViewport({ width: 460, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', function (e) { failures.push('pageerror: ' + e.message); });
  page.on('console', function (m) { if (m.type() === 'error') failures.push(m.text()); });

  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
  await page.click('#ov-btn');                   // timed game, level 1 (full board)
  await wait(700);

  var box = await page.$eval('#board', function (el) {
    var r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width };
  });

  /* Put the board in a known state: a pattern with no matches in it. */
  await page.evaluate(function () {
    window.T = {
      reset: function () {
        var b = Game.peek().board;
        for (var r = 0; r < b.rows; r++) {
          for (var c = 0; c < b.cols; c++) {
            var t = b.get(c, r);
            if (!t) continue;
            t.type = (c + 2 * r) % b.fruitCount;
            t.power = null;
            t.state = 'idle';
            t.dx = t.dy = t.t = t.pop = t.vy = 0;
          }
        }
      },
      set: function (c, r, type) { Game.peek().board.get(c, r).type = type; },
      matches: function () { return Game.peek().board.findMatches().cells.size; },
      stuck: function () {
        var b = Game.peek().board, n = 0;
        b.tiles.forEach(function (t) { if (t && t.state === 'clearing') n++; });
        return n;
      },
      charged: function () {
        var b = Game.peek().board, out = [];
        b.tiles.forEach(function (t, i) {
          if (t && t.power) out.push({ i: i, c: i % b.cols, r: Math.floor(i / b.cols),
                                       power: t.power, state: t.state });
        });
        return out;
      },
      goldIn: function (col, row) {
        var b = Game.peek().board, total = 0, gold = 0, i;
        for (i = 0; i < b.cols; i++) {
          if (b.isActive(i, row)) { total++; if (b.gold[b.idx(i, row)]) gold++; }
        }
        for (i = 0; i < b.rows; i++) {
          if (b.isActive(col, i)) { total++; if (b.gold[b.idx(col, i)]) gold++; }
        }
        return { total: total, gold: gold };
      },
      clearGold: function () {
        var b = Game.peek().board;
        for (var i = 0; i < b.gold.length; i++) b.gold[i] = false;
      },
      phase: function () { return Game.peek().phase; }
    };
  });

  async function swapCells(a, b) {
    var cell = box.w / 8;
    for (var i = 0; i < 2; i++) {
      var p = i === 0 ? a : b;
      await page.mouse.click(box.x + (p[0] + 0.5) * cell, box.y + (p[1] + 0.5) * cell);
      await wait(90);
    }
    for (var k = 0; k < 30; k++) {
      await wait(200);
      if (await page.evaluate(function () { return T.phase() === 'idle'; })) break;
    }
    await wait(200);
  }

  /* ---- 1. a run of four leaves a charged fruit behind ---- */
  console.log('\nFour in a row leaves a charged fruit');
  await page.evaluate(function () {
    T.reset();
    T.set(1, 4, 0); T.set(2, 4, 0); T.set(4, 4, 0);   // three of a kind, gap at c3
    T.set(3, 4, 1);
    T.set(3, 5, 0);                                   // the one to swap up
    T.clearGold();
  });
  check(await page.evaluate(function () { return T.matches(); }) === 0,
        'the set-up board starts with no match in it');

  await swapCells([3, 5], [3, 4]);

  var charged = await page.evaluate(function () { return T.charged(); });
  check(charged.length === 1, 'exactly one charged fruit was created (got ' + charged.length + ')');
  if (charged.length) {
    check(charged[0].power === 'line',
          'a run of four gives the row-and-column kind (got ' + charged[0].power + ')');
    check(charged[0].state === 'idle',
          'the charged fruit is a normal visible tile, not stuck mid-pop (state ' +
          charged[0].state + ')');
  }
  check(await page.evaluate(function () { return T.stuck(); }) === 0,
        'no tile is left stuck mid-pop');

  /* ---- 2. matching it clears its row and column ---- */
  console.log('\nMatching a charged fruit clears its row and column');
  var placed = await page.evaluate(function () {
    var c = T.charged()[0];
    if (!c) return null;
    var b = Game.peek().board;
    // rebuild everything around it, keeping the charge where it is
    for (var r = 0; r < b.rows; r++) {
      for (var cc = 0; cc < b.cols; cc++) {
        var t = b.get(cc, r);
        if (!t || t.power) continue;
        t.type = (cc + 2 * r) % b.fruitCount;
        t.state = 'idle';
        t.dx = t.dy = t.t = t.pop = t.vy = 0;
      }
    }
    // the charged fruit sits at (c.c, c.r). Line up two of its kind on the
    // row below, then swap it down into them.
    var below = c.r + 1;
    b.get(c.c, c.r).type = 0;
    // two of a kind below it, with the neighbours set so nothing matches
    // until the charge is swapped down into them
    var around = [[-3, 4], [-2, 0], [-1, 0], [0, 1], [1, 2], [2, 3]];
    around.forEach(function (pair) {
      var tile = b.get(c.c + pair[0], below);
      if (tile) tile.type = pair[1];
    });
    T.clearGold();
    return { c: c.c, r: c.r, below: below, matches: T.matches() };
  });

  check(placed && placed.matches === 0, 'the second set-up also starts clean');
  await swapCells([placed.c, placed.r], [placed.c, placed.below]);

  var after = await page.evaluate(function () { return T.charged(); });
  check(after.length === 0, 'the charged fruit went off and is gone (left ' + after.length + ')');

  var cover = await page.evaluate(function (p) {
    return T.goldIn(p.c, p.below);
  }, placed);
  check(cover.gold === cover.total,
        'its whole row and column turned gold (' + cover.gold + ' of ' + cover.total + ')');
  check(await page.evaluate(function () { return T.stuck(); }) === 0,
        'still nothing stuck mid-pop');

  /* ---- 3. and nothing is stuck after ordinary play ---- */
  console.log('\nOrdinary play leaves nothing stuck');
  for (var m = 0; m < 25; m++) {
    var mv = await page.evaluate(function () {
      var p = Game.peek();
      if (p.phase !== 'idle' || p.state !== 'playing') return null;
      var move = p.board.findMove(true);
      return move ? [[move[0] % 8, Math.floor(move[0] / 8)],
                     [move[1] % 8, Math.floor(move[1] / 8)]] : null;
    });
    if (!mv) break;
    await swapCells(mv[0], mv[1]);
  }
  check(await page.evaluate(function () { return T.stuck(); }) === 0,
        'no invisible squares after 25 moves');

  await browser.close();
  if (failures.length) {
    console.log('\n' + failures.length + ' problem(s).');
    process.exit(1);
  }
  console.log('\nCharged fruit behaves.');
})();
