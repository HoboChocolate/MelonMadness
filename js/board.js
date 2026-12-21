/* Melon Madness - board state and the rules of the grid.
 * This file knows nothing about drawing or input: it holds the squares,
 * the fruit on them, and the logic for matches, gravity and legal moves. */

function shuffleArray(a) {
  for (var i = a.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1));
    var t = a[i]; a[i] = a[j]; a[j] = t;
  }
  return a;
}

/* Walk one row or column and collect every run of 3 or more of a kind.
 * entries is an array of {index, type} with null for a gap. */
function collectRuns(entries, cells, runs) {
  var i = 0;
  while (i < entries.length) {
    if (!entries[i]) { i++; continue; }
    var j = i + 1;
    while (j < entries.length && entries[j] && entries[j].type === entries[i].type) j++;
    if (j - i >= CONFIG.minMatch) {
      var run = [];
      for (var k = i; k < j; k++) {
        cells.add(entries[k].index);
        run.push(entries[k].index);
      }
      runs.push(run);
    }
    i = j;
  }
}

function Board(level) {
  this.cols = CONFIG.cols;
  this.rows = CONFIG.rows;
  this.fruitCount = Math.min(level.fruits || 6, FRUITS.length);

  var size = this.cols * this.rows;
  this.active = new Array(size);
  this.gold = new Array(size);
  this.tiles = new Array(size);

  for (var r = 0; r < this.rows; r++) {
    var line = level.pattern[r] || '';
    for (var c = 0; c < this.cols; c++) {
      var i = r * this.cols + c;
      this.active[i] = line.charAt(c) === '#';
      this.gold[i] = false;
      this.tiles[i] = null;
    }
  }

  this.deal();
}

Board.prototype.idx = function (c, r) { return r * this.cols + c; };

Board.prototype.inside = function (c, r) {
  return c >= 0 && c < this.cols && r >= 0 && r < this.rows;
};

Board.prototype.isActive = function (c, r) {
  return this.inside(c, r) && this.active[this.idx(c, r)];
};

Board.prototype.get = function (c, r) {
  return this.isActive(c, r) ? this.tiles[this.idx(c, r)] : null;
};

Board.prototype.put = function (c, r, tile) {
  this.tiles[this.idx(c, r)] = tile;
  if (tile) { tile.c = c; tile.r = r; }
};

Board.prototype.randomType = function () {
  return Math.floor(Math.random() * this.fruitCount);
};

Board.prototype.makeTile = function (type) {
  return {
    type: type, c: 0, r: 0,
    dx: 0, dy: 0, sdx: 0, sdy: 0, vy: 0,
    state: 'idle', t: 0, pop: 0,
    power: null        // null, 'line' (clears its row and column) or 'kind'
  };                   // ('kind' clears every fruit of its type)
};

/* True if dropping `type` at (c, r) would finish a run with squares
 * already dealt to the left or above. Used while filling the board. */
Board.prototype.wouldMatch = function (c, r, type) {
  var self = this;
  function typeAt(cc, rr) {
    var t = self.get(cc, rr);
    return t ? t.type : -1;
  }
  if (typeAt(c - 1, r) === type && typeAt(c - 2, r) === type) return true;
  if (typeAt(c, r - 1) === type && typeAt(c, r - 2) === type) return true;
  return false;
};

/* Fill every playable square with fruit: no free matches, at least one move. */
Board.prototype.deal = function () {
  var attempt = 0;
  do {
    for (var r = 0; r < this.rows; r++) {
      for (var c = 0; c < this.cols; c++) {
        if (!this.isActive(c, r)) { this.tiles[this.idx(c, r)] = null; continue; }
        var type, guard = 0;
        do {
          type = this.randomType();
          guard++;
        } while (guard < 40 && this.wouldMatch(c, r, type));
        this.put(c, r, this.makeTile(type));
      }
    }
    attempt++;
  } while (attempt < 25 && !this.hasMove());
};

/* Every fruit currently sitting in a run of 3 or more. */
Board.prototype.findMatches = function () {
  var cells = new Set();
  var runs = [];
  var c, r, entries, tile;

  for (r = 0; r < this.rows; r++) {
    entries = [];
    for (c = 0; c < this.cols; c++) {
      tile = this.get(c, r);
      entries.push(tile && tile.state !== 'clearing' ? { index: this.idx(c, r), type: tile.type } : null);
    }
    collectRuns(entries, cells, runs);
  }

  for (c = 0; c < this.cols; c++) {
    entries = [];
    for (r = 0; r < this.rows; r++) {
      tile = this.get(c, r);
      entries.push(tile && tile.state !== 'clearing' ? { index: this.idx(c, r), type: tile.type } : null);
    }
    collectRuns(entries, cells, runs);
  }

  return { cells: cells, runs: runs };
};

/* Swap the fruit sitting on two squares (used for real moves and for
 * testing whether a move would score). */
Board.prototype.swap = function (i, j) {
  var a = this.tiles[i];
  var b = this.tiles[j];
  this.tiles[i] = b;
  this.tiles[j] = a;
  if (b) { b.c = i % this.cols; b.r = Math.floor(i / this.cols); }
  if (a) { a.c = j % this.cols; a.r = Math.floor(j / this.cols); }
};

Board.prototype.neighbours = function () {
  var pairs = [];
  for (var r = 0; r < this.rows; r++) {
    for (var c = 0; c < this.cols; c++) {
      if (!this.get(c, r)) continue;
      if (this.get(c + 1, r)) pairs.push([this.idx(c, r), this.idx(c + 1, r)]);
      if (this.get(c, r + 1)) pairs.push([this.idx(c, r), this.idx(c, r + 1)]);
    }
  }
  return pairs;
};

/* Find a legal move, or null if the board is stuck. */
Board.prototype.findMove = function (random) {
  var pairs = this.neighbours();
  if (random) shuffleArray(pairs);
  for (var k = 0; k < pairs.length; k++) {
    var i = pairs[k][0], j = pairs[k][1];
    this.swap(i, j);
    var scores = this.findMatches().cells.size > 0;
    this.swap(i, j);
    if (scores) return pairs[k];
  }
  return null;
};

Board.prototype.hasMove = function () { return this.findMove(false) !== null; };

/* Re-deal the fruit already on the board when no move is left. */
Board.prototype.reshuffle = function () {
  var tiles = [];
  for (var i = 0; i < this.tiles.length; i++) if (this.tiles[i]) tiles.push(this.tiles[i]);
  var guard = 0;
  do {
    var types = tiles.map(function (t) { return t.type; });
    shuffleArray(types);
    tiles.forEach(function (t, k) { t.type = types[k]; });
    guard++;
  } while (guard < 80 && (this.findMatches().cells.size > 0 || !this.hasMove()));

  // Small or hollow boards can run out of arrangements; deal fresh fruit
  // instead. The gold squares already won stay exactly as they are.
  if (!this.hasMove()) this.deal();
};

/* Drop everything down its column and top it up with new fruit.
 * Fruit skips over gaps, so hollow shapes still refill.
 * Offsets are in grid cells; the renderer scales them to pixels. */
Board.prototype.collapse = function () {
  var falling = [];
  for (var c = 0; c < this.cols; c++) {
    var slots = [];
    for (var r = this.rows - 1; r >= 0; r--) {
      if (this.isActive(c, r)) slots.push(r);     // bottom square first
    }
    var kept = [];
    for (var s = 0; s < slots.length; s++) {
      var t = this.tiles[this.idx(c, slots[s])];
      if (t) kept.push(t);
      this.tiles[this.idx(c, slots[s])] = null;
    }
    var fresh = 0;
    for (var k = 0; k < slots.length; k++) {
      var row = slots[k];
      var tile = kept[k];
      if (tile) {
        var from = tile.r;
        this.put(c, row, tile);
        if (from !== row) {
          tile.dy = from - row;                    // start above its new home
          tile.vy = 0;
          tile.state = 'fall';
          falling.push(tile);
        }
      } else {
        tile = this.makeTile(this.randomType());
        this.put(c, row, tile);
        tile.dy = -(row + 1 + fresh);              // stacked just off the top
        tile.vy = 0;
        tile.state = 'fall';
        fresh++;
        falling.push(tile);
      }
    }
  }
  return falling;
};

/* Matching polishes squares around the run as well as under it. The fruit
 * on those squares is not cleared - only the square underneath turns gold.
 *   three in a row  -> one square further along the line, each end
 *   four in a row   -> every square touching the run
 *   five or more    -> everything touching the run, corners included
 * This is what lets a player aim at the dull squares that are left instead
 * of waiting for a match to happen to land on them, and it keeps one
 * stubborn corner from stalling a whole level. */
Board.prototype.splash = function (run) {
  var self = this;
  var out = [];
  var horizontal = run.length > 1 && Math.abs(run[1] - run[0]) === 1;

  function add(c, r) {
    if (self.isActive(c, r)) out.push(self.idx(c, r));
  }

  if (run.length <= CONFIG.minMatch) {
    var first = run[0], last = run[run.length - 1];
    var fc = first % this.cols, fr = Math.floor(first / this.cols);
    var lc = last % this.cols, lr = Math.floor(last / this.cols);
    if (horizontal) { add(fc - 1, fr); add(lc + 1, lr); }
    else { add(fc, fr - 1); add(lc, lr + 1); }
    return out;
  }

  var corners = run.length >= CONFIG.minMatch + 2;
  run.forEach(function (i) {
    var c = i % self.cols, r = Math.floor(i / self.cols);
    add(c - 1, r); add(c + 1, r); add(c, r - 1); add(c, r + 1);
    if (corners) {
      add(c - 1, r - 1); add(c + 1, r - 1); add(c - 1, r + 1); add(c + 1, r + 1);
    }
  });
  return out;
};

/* Every square in this square's row and column that currently holds fruit.
 * What a charged fruit takes out when it goes off. */
Board.prototype.lineCells = function (index) {
  var c = index % this.cols;
  var r = Math.floor(index / this.cols);
  var out = [];
  var i;
  for (i = 0; i < this.cols; i++) if (this.get(i, r)) out.push(this.idx(i, r));
  for (i = 0; i < this.rows; i++) if (this.get(c, i)) out.push(this.idx(c, i));
  return out;
};

/* Every square holding fruit of one kind. What a golden melon takes out. */
Board.prototype.cellsOfType = function (type) {
  var out = [];
  for (var i = 0; i < this.tiles.length; i++) {
    if (this.tiles[i] && this.tiles[i].type === type) out.push(i);
  }
  return out;
};

Board.prototype.squaresLeft = function () {
  var n = 0;
  for (var i = 0; i < this.active.length; i++) {
    if (this.active[i] && !this.gold[i]) n++;
  }
  return n;
};

Board.prototype.squareCount = function () {
  var n = 0;
  for (var i = 0; i < this.active.length; i++) if (this.active[i]) n++;
  return n;
};
