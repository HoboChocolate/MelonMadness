/* Melon Madness - tuning values, fruit list and level layouts.
 * Loaded first; everything else reads from here. */

var CONFIG = {
  cols: 8,
  rows: 8,
  minMatch: 3,

  swapTime: 0.15,     // seconds for a swap animation
  clearTime: 0.26,    // seconds for fruit to pop
  gravity: 46,        // cells per second squared
  landPop: 0.16,      // squash time after a fruit lands
  hintDelay: 7,       // idle seconds before the board shows a hint

  score: {
    perFruit: 50,
    perGold: 25,
    bonus4: 150,
    bonus5: 400,
    cascadeStep: 0.5, // each extra cascade adds 50% to the run
    timeBonus: 10,    // points per second left when a timed level is cleared
    freeClear: 400,   // flat bonus for clearing a level in free play
    powerFired: 250   // for setting off a charged fruit
  },

  // Seconds left when the clock starts shouting. The first is a colour
  // change and a word on the board, the second adds a tick every second.
  warnAt: 45,
  panicAt: 15,

  storage: {
    best: 'melonmadness.best',
    bestFree: 'melonmadness.best.free',
    sound: 'melonmadness.sound',
    music: 'melonmadness.music',
    soundVol: 'melonmadness.sound.vol',
    musicVol: 'melonmadness.music.vol',
    mode: 'melonmadness.mode',
    players: 'melonmadness.players',
    player: 'melonmadness.player'
  }
};

/* Fruit types. Order matters: a level using 5 fruits uses the first five. */
var FRUITS = [
  { id: 'watermelon', name: 'Watermelon' },
  { id: 'apple',      name: 'Apple' },
  { id: 'orange',     name: 'Orange' },
  { id: 'grapes',     name: 'Grapes' },
  { id: 'lemon',      name: 'Lemon' },
  { id: 'strawberry', name: 'Strawberry' },
  { id: 'blueberry',  name: 'Blueberry' }
];

/* Board shapes. '#' is a playable square, '.' is empty space.
 * Fruit falls straight down a column and skips over the gaps,
 * so any shape with at least one square per column refills fine.
 * Shape rule: every playable square must sit in a straight line of at
 * least three playable squares, across or down. A square that doesn't
 * can never be part of a match, so it can never turn gold and the level
 * can never be finished. tools/check-levels.js enforces this.
 * time: null means "work it out from how many squares the level has". */
var LEVELS = [
  { name: 'Fruit Stand',   fruits: 5, time: 135, pattern: [
    '########',
    '########',
    '########',
    '########',
    '########',
    '########',
    '########',
    '########'
  ]},
  { name: 'Clipped Crate', fruits: 5, time: 135, pattern: [
    '.######.',
    '########',
    '########',
    '########',
    '########',
    '########',
    '########',
    '.######.'
  ]},
  { name: 'Orchard Cross', fruits: 6, time: 160, pattern: [
    '..####..',
    '..####..',
    '########',
    '########',
    '########',
    '########',
    '..####..',
    '..####..'
  ]},
  { name: 'Melon Seed',    fruits: 6, time: 140, pattern: [
    '...##...',
    '..####..',
    '.######.',
    '########',
    '########',
    '.######.',
    '..####..',
    '...##...'
  ]},
  { name: 'Juice Glass',   fruits: 6, time: 135, pattern: [
    '..####..',
    '.######.',
    '########',
    '########',
    '########',
    '########',
    '.######.',
    '..####..'
  ]},
  { name: 'Fruit Bowl',    fruits: 7, time: 190, pattern: [
    '########',
    '########',
    '##....##',
    '##....##',
    '##....##',
    '##....##',
    '########',
    '########'
  ]},
  { name: 'Fruit Crate',   fruits: 6, time: 250, pattern: [
    '########',
    '########',
    '########',
    '..####..',
    '..####..',
    '########',
    '########',
    '########'
  ]},
  { name: 'Market Steps',  fruits: 6, time: 145, pattern: [
    '#####...',
    '#####...',
    '#####...',
    '.#####..',
    '..#####.',
    '...#####',
    '...#####',
    '...#####'
  ]},
  { name: 'Double Door',   fruits: 6, time: 210, pattern: [
    '########',
    '########',
    '###..###',
    '###..###',
    '###..###',
    '###..###',
    '########',
    '########'
  ]},
  { name: 'Market Day',    fruits: 7, time: 195, pattern: [
    '########',
    '########',
    '########',
    '########',
    '########',
    '########',
    '########',
    '########'
  ]}
];

/* Clocks come from tools/check-levels.js: it plays each level a number of
 * times picking a sensible move each turn. Each clock is set to roughly five
 * times the median solve - enough room to think, still short enough to feel
 * the pressure. Free play ignores them entirely. Levels past the handcrafted
 * set reuse a shape with a tighter clock and, later on, one more fruit. */
/* Three places, three bands. The scene and the music change together at a
   level boundary, so arriving somewhere new feels like progress rather
   than a shuffle. Scene art: tools/paint-background.py <id>. */
var STAGES = [
  { id: 'harbour', name: 'The Harbour', from: 1, to: 3,
    blurb: 'crates on the dock, sun going down' },
  { id: 'jungle', name: 'The Jungle', from: 4, to: 7,
    blurb: 'melons on the forest floor' },
  { id: 'space', name: 'Orbit', from: 8, to: 10,
    blurb: 'fruit adrift, Earth over your shoulder' }
];

/* Takes a level number counting from one, the way the HUD shows it. The
   levels carry on past the ten that are hand-built, so the places come
   round again with them. */
function getStage(levelNumber) {
  var n = ((levelNumber - 1) % LEVELS.length + LEVELS.length) % LEVELS.length + 1;
  for (var si = 0; si < STAGES.length; si++) {
    if (n >= STAGES[si].from && n <= STAGES[si].to) return STAGES[si];
  }
  return STAGES[STAGES.length - 1];
}

function getLevel(n) {
  if (n < LEVELS.length) {
    return LEVELS[n];
  }
  var base = LEVELS[2 + (n % (LEVELS.length - 2))];
  var lap = Math.floor(n / LEVELS.length);
  return {
    name: base.name + ' ' + roman(lap + 1),
    fruits: Math.min(FRUITS.length, (base.fruits || 6) + (lap > 1 ? 1 : 0)),
    time: Math.max(105, Math.round(levelTime(base) * Math.pow(0.92, lap))),
    pattern: base.pattern
  };
}

function roman(n) {
  return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][n - 1] || ('x' + n);
}

function countSquares(pattern) {
  var n = 0;
  for (var r = 0; r < pattern.length; r++) {
    for (var c = 0; c < pattern[r].length; c++) {
      if (pattern[r][c] === '#') n++;
    }
  }
  return n;
}

function levelTime(level) {
  if (level.time) return level.time;
  return Math.round(45 + countSquares(level.pattern) * 1.45);
}
