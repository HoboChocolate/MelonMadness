# Melon Madness

A fruit-themed match-3 board game in the Jewel Quest mould. Swap two fruit
side by side to line up three or more. The fruit pops, and the squares
underneath turn to gold. Turn **every** square on the board gold before the
clock runs out and the level is yours.

Plain HTML, CSS and JavaScript. No build step, no frameworks, no images, no
sound files — the fruit is drawn with canvas paths and the sound effects are
synthesised in the browser. Open `index.html` and it runs.

## Playing it

Open `index.html` in a browser. That is the whole install.

If you would rather serve it (handy when testing on your phone over the
house wifi):

    cd ~/MelonMadness
    python3 -m http.server 8000
    # then visit http://localhost:8000  (or http://<this-machine-ip>:8000)

### Controls

| | |
|---|---|
| Mouse / touch | Tap a fruit then tap a neighbour, or drag one onto a neighbour |
| Arrow keys | Move the cursor (click the board once first) |
| Space / Enter | Pick up a fruit, then pick the neighbour to swap with |
| H | Show a move |

A move that makes no match slides back and costs you nothing but time.
If the board runs out of moves it reshuffles itself.

## The rules

- Three or more of a kind in a row or column clears them.
- Every square a cleared fruit was sitting on turns gold. Gold squares stay
  gold — the fruit keeps falling on top of them.
- **The polish rule.** Longer matches shine the squares around the run too,
  without clearing the fruit there:
  - three in a row — one square further along the line, at each end
  - four in a row — every square touching the run
  - five or more — everything touching the run, corners included
  This is what lets you aim at the last few dull squares instead of waiting
  for a match to happen to land on them.
- Cascades count. Each follow-on match in the same chain is worth 50% more
  than the one before.
- Clear the level and the time left on the clock turns into points.

## Scoring

| | |
|---|---|
| Each fruit cleared | 50 |
| Each square turned gold | 25 |
| Four in a row | +150 |
| Five or more | +400 |
| Cascade | x1.5, x2, x2.5 … |
| Time left when the level is cleared | 10 a second |

Your best score is kept in the browser's local storage, as is the sound
setting. Nothing is sent anywhere; there is no server.

## Layout

    index.html              the page
    css/style.css           HUD, overlays, layout
    js/config.js            tuning numbers, the fruit list, the level shapes
    js/audio.js             synthesised sound effects
    js/fruit.js             the fruit, drawn with canvas paths
    js/board.js             the grid: matches, gravity, legal moves
    js/game.js              turn flow, scoring, input, rendering
    js/main.js              wires the page to the game
    tools/check-levels.js   proves every level can actually be finished
    tools/screenshot.js     plays the game in a headless browser, saves pictures

## Levels

Ten hand-built board shapes, then the shapes come round again with a tighter
clock and an extra kind of fruit. Shapes live in `js/config.js` as rows of
`#` (a playable square) and `.` (empty space).

Two rules a new shape has to follow:

1. Every playable square must sit in a straight line of at least three
   playable squares, across or down. A square that can't be part of a match
   can never turn gold, so the level could never be finished.
2. Fruit falls down its column and skips over gaps, so any column with at
   least one playable square refills properly. Hollow shapes are fine.

Rule 1 is easy to break by accident. Run the checker after editing a shape:

    node tools/check-levels.js

It plays every level several times over, picking a sensible move each turn,
and reports how many moves a decent player needs. Each level's clock is set
to roughly three and a half times the median solve.

To look at the game without opening a browser yourself:

    npm install puppeteer-core
    node tools/screenshot.js shots

## Ideas for later

- A level-select screen and a saved "furthest level reached"
- Power-ups earned from five-in-a-row
- A relaxed mode with no clock
- A packaged build for itch.io (the whole thing is already static files,
  so it is close to a zip-and-upload)

## Credits

Game design and all code written by Claude (Anthropic), directed by
Randolph J Johnson.
