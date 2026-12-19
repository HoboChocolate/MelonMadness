/* Melon Madness - level checker.
 *
 *   node tools/check-levels.js
 *
 * Loads the real config and board code and makes sure every level is
 * actually finishable before it ships:
 *   - every playable square sits in a line of three or more, so it can match
 *   - the opening deal has no free matches and at least one legal move
 *   - a player picking the most useful move each turn can turn every square
 *     gold, and roughly how many moves that takes
 * Run it after editing any pattern in js/config.js. */

var fs = require('fs');
var path = require('path');
var vm = require('vm');

var root = path.join(__dirname, '..');
var sandbox = { console: console, Set: Set, Math: Math };
vm.createContext(sandbox);
['js/config.js', 'js/board.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(root, f), 'utf8'), sandbox, { filename: f });
});

var CONFIG = sandbox.CONFIG;
var LEVELS = sandbox.LEVELS;
var Board = sandbox.Board;
var getLevel = sandbox.getLevel;
var levelTime = sandbox.levelTime;

var failures = [];
function check(ok, msg) { if (!ok) failures.push(msg); }

/* Each playable square must be in a horizontal or vertical run of 3+. */
function unmatchableSquares(pattern) {
  var rows = pattern.length, cols = pattern[0].length;
  var on = function (c, r) {
    return r >= 0 && r < rows && c >= 0 && c < cols && pattern[r][c] === '#';
  };
  var bad = [];
  for (var r = 0; r < rows; r++) {
    for (var c = 0; c < cols; c++) {
      if (!on(c, r)) continue;
      var across = 1, down = 1, k;
      for (k = c - 1; on(k, r); k--) across++;
      for (k = c + 1; on(k, r); k++) across++;
      for (k = r - 1; on(c, k); k--) down++;
      for (k = r + 1; on(c, k); k++) down++;
      if (across < CONFIG.minMatch && down < CONFIG.minMatch) bad.push('(' + c + ',' + r + ')');
    }
  }
  return bad;
}

/* Pick a move the way a player who is paying attention would: take the one
 * that turns the most new squares gold, and when several tie, favour the one
 * nearest a square still to be won (then pick at random among equals). */
function bestMove(b) {
  var pairs = b.neighbours();
  var todo = [];
  for (var i = 0; i < b.active.length; i++) {
    if (b.active[i] && !b.gold[i]) todo.push([i % b.cols, Math.floor(i / b.cols)]);
  }
  function distanceToTodo(index) {
    var c = index % b.cols, r = Math.floor(index / b.cols), min = 99;
    for (var k = 0; k < todo.length; k++) {
      var d = Math.abs(todo[k][0] - c) + Math.abs(todo[k][1] - r);
      if (d < min) min = d;
    }
    return min;
  }
  var best = [], bestGain = -1, bestDist = 99;
  for (var k = 0; k < pairs.length; k++) {
    b.swap(pairs[k][0], pairs[k][1]);
    var result = b.findMatches();
    var cells = result.cells;
    var gain = 0;
    var counted = new Set();
    cells.forEach(function (i) { if (b.active[i] && !b.gold[i]) { gain++; counted.add(i); } });
    result.runs.forEach(function (run) {
      b.splash(run).forEach(function (i) {
        if (!b.gold[i] && !counted.has(i)) { gain++; counted.add(i); }
      });
    });
    b.swap(pairs[k][0], pairs[k][1]);
    if (cells.size === 0) continue;
    var dist = gain > 0 ? 0 : distanceToTodo(pairs[k][0]);
    if (gain > bestGain || (gain === bestGain && dist < bestDist)) {
      bestGain = gain; bestDist = dist; best = [pairs[k]];
    } else if (gain === bestGain && dist === bestDist) {
      best.push(pairs[k]);
    }
  }
  if (!best.length) return null;
  return best[Math.floor(Math.random() * best.length)];
}

function resolve(b) {
  var guard = 0;
  while (guard++ < 300) {
    var res = b.findMatches();
    var cells = res.cells;
    if (cells.size === 0) return true;
    cells.forEach(function (i) {
      b.tiles[i] = null;
      if (b.active[i]) b.gold[i] = true;
    });
    res.runs.forEach(function (run) {
      b.splash(run).forEach(function (i) { b.gold[i] = true; });
    });
    b.collapse();
    for (var i = 0; i < b.tiles.length; i++) {
      if (b.tiles[i]) { b.tiles[i].state = 'idle'; b.tiles[i].dy = 0; }
    }
  }
  return false;
}

var total = LEVELS.length + 4;
for (var n = 0; n < total; n++) {
  var level = getLevel(n);
  var label = 'L' + (n + 1) + ' ' + level.name;

  var bad = unmatchableSquares(level.pattern);
  check(bad.length === 0, label + ': squares that can never match: ' + bad.join(' '));

  var b = new Board(level);
  check(b.findMatches().cells.size === 0, label + ': dealt with a free match');
  check(b.hasMove(), label + ': dealt with no legal move');
  for (var i = 0; i < b.tiles.length; i++) {
    check(!!b.tiles[i] === !!b.active[i], label + ': square ' + i + ' dealt wrong');
  }

  if (bad.length) { console.log(label + ': SKIPPED play test'); continue; }

  var runs = [];
  var TRIALS = parseInt(process.env.TRIALS || '6', 10);
  for (var trial = 0; trial < TRIALS; trial++) {
    var t = trial === 0 ? b : new Board(level);
    var moves = 0, stuck = 0;
    while (t.squaresLeft() > 0 && moves < 900) {
      var mv = bestMove(t);
      if (!mv) { t.reshuffle(); stuck++; if (stuck > 40) break; continue; }
      t.swap(mv[0], mv[1]);
      moves++;
      check(resolve(t), label + ': cascade never settled');
      for (var k = 0; k < t.tiles.length; k++) {
        if (t.active[k] && !t.tiles[k]) { check(false, label + ': hole left after a collapse'); break; }
      }
    }
    check(t.squaresLeft() === 0, label + ': could not be cleared (' + t.squaresLeft() + ' squares left)');
    runs.push(moves);
    if (trial === 0) b = t;
  }
  runs.sort(function (a, b) { return a - b; });
  var worst = runs[runs.length - 1];
  var median = runs[Math.floor(runs.length / 2)];
  var moves = worst;

  var seconds = levelTime(level);
  console.log(
    label.padEnd(20) +
    'squares ' + String(b.squareCount()).padStart(2) +
    '   clock ' + String(seconds).padStart(3) + 's' +
    '   moves: median ' + String(median).padStart(3) +
    ', worst ' + String(worst).padStart(3) +
    '   clock gives ' + (seconds / Math.max(worst, 1)).toFixed(1) + 's per move at worst'
  );
}

if (failures.length) {
  console.log('\n' + failures.length + ' problem(s):');
  failures.forEach(function (f) { console.log('  - ' + f); });
  process.exit(1);
}
console.log('\nAll levels check out.');
