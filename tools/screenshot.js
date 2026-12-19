/* Melon Madness - plays the game in a headless browser and saves pictures.
 *
 *   node tools/screenshot.js [shots-folder]
 *
 * Opens index.html, starts a game, makes real moves through the same pointer
 * events a player would send, and reports anything the console complains
 * about. Needs: npm install puppeteer-core, and Chrome on the machine. */

var puppeteer = require('puppeteer-core');
var path = require('path');
var fs = require('fs');

var root = path.join(__dirname, '..');
var out = path.resolve(process.argv[2] || path.join(root, 'shots'));
var CHROME = process.env.CHROME || '/usr/bin/google-chrome';

(async function () {
  fs.mkdirSync(out, { recursive: true });

  var browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--allow-file-access-from-files', '--hide-scrollbars']
  });

  var page = await browser.newPage();
  await page.setViewport({ width: 480, height: 940, deviceScaleFactor: 2 });

  var complaints = [];
  page.on('console', function (m) {
    if (m.type() === 'error' || m.type() === 'warning') complaints.push(m.type() + ': ' + m.text());
  });
  page.on('pageerror', function (e) { complaints.push('pageerror: ' + e.message); });

  await page.goto('file://' + path.join(root, 'index.html'), { waitUntil: 'load' });
  await page.screenshot({ path: path.join(out, '1-title.png') });

  await page.click('#ov-btn');
  await new Promise(function (r) { setTimeout(r, 600); });
  await page.screenshot({ path: path.join(out, '2-fresh-board.png') });

  var box = await page.$eval('#board', function (el) {
    var r = el.getBoundingClientRect();
    return { x: r.left, y: r.top, w: r.width, h: r.height };
  });

  async function playMove() {
    var move = await page.evaluate(function () {
      var p = Game.peek();
      if (p.phase !== 'idle' || p.state !== 'playing') return null;
      var mv = p.board.findMove(true);
      if (!mv) return null;
      return [
        { c: mv[0] % p.board.cols, r: Math.floor(mv[0] / p.board.cols) },
        { c: mv[1] % p.board.cols, r: Math.floor(mv[1] / p.board.cols) }
      ];
    });
    if (!move) return false;
    var cell = box.w / 8;
    for (var i = 0; i < 2; i++) {
      await page.mouse.click(box.x + (move[i].c + 0.5) * cell, box.y + (move[i].r + 0.5) * cell);
      await new Promise(function (r) { setTimeout(r, 90); });
    }
    await new Promise(function (r) { setTimeout(r, 850); });
    return true;
  }

  var played = 0;
  for (var i = 0; i < 10; i++) { if (await playMove()) played++; }
  await page.screenshot({ path: path.join(out, '3-ten-moves.png') });

  for (var j = 0; j < 25; j++) { await playMove(); played++; }
  await page.screenshot({ path: path.join(out, '4-later.png') });

  var status = await page.evaluate(function () {
    var p = Game.peek();
    return {
      state: p.state,
      phase: p.phase,
      score: p.score,
      level: p.level,
      squaresLeft: p.board.squaresLeft(),
      squares: p.board.squareCount(),
      holes: p.board.tiles.filter(function (t, i) { return p.board.active[i] && !t; }).length,
      hudScore: document.getElementById('score').textContent,
      hudSquares: document.getElementById('gold').textContent
    };
  });

  console.log('moves played      : ' + played);
  console.log('state / phase     : ' + status.state + ' / ' + status.phase);
  console.log('squares turned    : ' + (status.squares - status.squaresLeft) + ' of ' + status.squares);
  console.log('score             : ' + status.score + '   (HUD shows ' + status.hudScore + ')');
  console.log('squares left      : ' + status.squaresLeft + '  (HUD shows ' + status.hudSquares + ')');
  console.log('empty squares     : ' + status.holes + ' (must be 0)');
  console.log('console complaints: ' + (complaints.length ? '\n  ' + complaints.join('\n  ') : 'none'));
  console.log('pictures in       : ' + out);

  await browser.close();
  if (status.holes > 0 || complaints.length) process.exit(1);
})();
