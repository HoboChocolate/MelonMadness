# Melon Madness

A fruit-themed match-3 board game where the board itself is the goal. Swap two fruit
side by side to line up three or more. The fruit pops, and the squares
underneath turn to gold. Turn **every** square on the board gold and the
level is yours.

Plain HTML, CSS and JavaScript. No build step, no frameworks, no sound
files — the fruit is drawn with canvas paths, the music and effects are
synthesised in the browser, and the only image is a background painted by a
script in `tools/`. Open `index.html` and it runs.

Live at **[hobochocolate.com/melon-madness](https://hobochocolate.com/melon-madness)**.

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
| Esc or P | Pause |

A move that makes no match slides back and costs you nothing but time.
If the board runs out of moves it reshuffles itself.

### Two ways to play

- **Timed game** — a clock per level. Run out and the level ends; you can
  try it again or go back to the start. Whatever is left on the clock when
  you finish turns into points.
- **Free play** — no clock, nothing to lose. The timer counts up instead so
  you can see how long a board took. Clearing a level is worth a flat bonus.

Scores for the two are kept apart, because a run with no clock is not the
same achievement.

## The rules

- Three or more of a kind in a row or column clears them.
- Every square a cleared fruit was sitting on turns gold. Gold squares stay
  gold — fruit keeps falling on top of them.
- **The polish rule.** Longer matches shine the squares around them too,
  without clearing the fruit there:
  - three in a row — one square further along the line, at each end
  - four in a row — every square touching the run
  - five or more — everything touching the run, corners included
  This is what lets you aim at the last few dull squares instead of waiting
  for a match to happen to land on them.
- **Charged fruit.** A run of four leaves one fruit behind with a ring round
  it; match it and it clears its whole row and column. A run of five or more
  leaves a golden melon, which clears every fruit of its kind on the board.
  Set one off inside another's blast and the whole chain goes up.
- Cascades count. Each follow-on match in the same chain is worth 50% more
  than the one before.

## Scoring

| | |
|---|---|
| Each fruit cleared | 50 |
| Each square turned gold | 25 |
| Four in a row | +150 |
| Five or more | +400 |
| Setting off a charged fruit | +250 |
| Cascade | x1.5, x2, x2.5 … |
| Time left when a timed level is cleared | 10 a second |
| Clearing a level in free play | 400 |

## Players and scores

The title screen keeps a list of players and a best score for each, split
between timed and free play, along with the furthest level reached. It all
lives in the browser's local storage on that machine — there is no server
and nothing leaves the computer.

## Sound

Music and effects have their own volume sliders, under **Sound** on the
title screen and in the pause panel. Tap a fruit to mute that side; both
the levels and the mutes are remembered. The music is a jazz trio — electric piano, upright bass and
brushes — played live by `js/music.js` rather than loaded from a file. It
works through an eight bar progression and makes small random choices each
time round, so it never repeats exactly. It ducks while the game is paused.

The bass is the voice doing the work. It is written a bar at a time rather
than a beat at a time, because a walking line has to know where it is going
before it sets off: root on one, chord tones through the middle, and beat
four leaning a semitone into whatever the next bar starts on. On top of that
the player is allowed to show off — ghost notes, passing eighths, a triplet
into the change, the odd double stop, and a four note run at the end of every
cycle. The tone is a plucked double bass rather than a synth: the string
stretches sharp for a moment when it is plucked, there is a bite that dies
long before the note does, the body rings at about 110Hz, and a finger leaves
noise on the way off.

The whole band's feel sits in one object at the top of `js/music.js` —
tempo, swing, how loud the bass is, how busy the bassist is, the piano and
brush levels. To hear a change without launching the game:

    npm install puppeteer-core
    node tools/render-music.js 20 preview.wav            # as it ships
    node tools/render-music.js 20 busier.wav showoff     # a mood

It renders through an OfflineAudioContext, writes a WAV, and reports peak,
RMS and how much of the mix is down in the bass, so a change to the low end
can be measured rather than guessed at.

## Layout

    index.html              the page
    css/style.css           HUD, overlays, layout
    img/harbour.jpg         the background, painted by the script below
    js/config.js            tuning numbers, the fruit list, the level shapes
    js/audio.js             the audio bus and the sound effects
    js/music.js             the jazz trio
    js/players.js           players and their best scores
    js/fruit.js             the fruit, drawn with canvas paths
    js/board.js             the grid: matches, gravity, legal moves
    js/game.js              turn flow, scoring, input, rendering
    js/main.js              the page: HUD, panels, buttons
    tools/check-levels.js   proves every level can actually be finished
    tools/screenshot.js     plays the game in a headless browser, saves pictures
    tools/paint-background.py  paints img/harbour.jpg
    tools/render-music.js   renders the music to a WAV, with mood presets
    tools/desktop/          menu entry, launcher and icon for Linux
    tools/check-powers.js   drives a browser through the life of a charged fruit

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

And after touching anything to do with clearing or power-ups:

    node tools/check-powers.js

It plays every level several times over, picking a sensible move each turn,
and reports how many moves a decent player needs. Each clock is set to
roughly five times the median solve.

To look at the game without opening a browser yourself:

    npm install puppeteer-core
    node tools/screenshot.js shots

## The background

`img/harbour.jpg` is not a photograph — it is painted in code, so it can be
changed and re-rendered rather than hunted down and licensed:

    pip install cairocffi pillow numpy
    python3 tools/paint-background.py img/harbour.jpg

The scene is built in four layers — water and ship, far crates, main
crates, nearest crate — and each is blurred by a different amount before
they are stacked. That is where the depth of field comes from: the water
soft, the middle sharp, the near edge soft again. The sky, the sun's path
on the water, the boards and each kind of produce are separate functions,
so any part of the scene can be changed on its own.

## Ideas for later

- A level-select screen
- A relaxed mode with no clock and no shuffle limit
- More board shapes, and a shape editor
- A packaged build for itch.io (the whole thing is already static files,
  so it is close to a zip-and-upload)

## A launcher on the desktop

To put it in the applications menu on Linux, with its own icon:

    bash tools/desktop/install.sh

Everything goes under `~/.local/share`, so it needs no root. The entry
points at wherever this folder currently sits, so run it again if you move
the game. Right-click the menu entry for **Open in its own window** to play
without tabs and an address bar around it, if you have a Chromium-based
browser. To take it back out:

    bash tools/desktop/install.sh --uninstall

The icon is drawn, not exported. `python3 tools/desktop/make-icon.py`
redraws it at every size a desktop asks for.

## On the site

The playable copy at hobochocolate.com is these same files, copied as they
are — there is nothing to compile. After a change here, run the sync script
in the site's repo and commit what it copies:

    bash play-builds/melon-madness/sync.sh ~/MelonMadness

## Licence

MIT — see [LICENSE](LICENSE). Do what you like with it.

## Credits

Game design, artwork, music and all code written by Claude (Anthropic),
directed by Randolph J Johnson.
