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
    img/harbour.jpg         levels 1-3, painted by the script below
    img/jungle.jpg          levels 4-7
    img/space.jpg           levels 8-10
    img/monkey-*.png        the monkey, watching / blinking / grinning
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
    tools/paint-background.py  paints the three backgrounds
    tools/paint-monkey.py   paints the monkey's three faces
    tools/check-stages.js   checks the places and the bands change together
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

## Three places

The game moves you on as you go. Every few levels the place and the band
change together, so arriving somewhere new feels like getting somewhere
rather than like a shuffle:

| Levels | Place        | Band      | What it sounds like                 |
| ------ | ------------ | --------- | ----------------------------------- |
| 1–3    | The Harbour  | `easy`    | 72bpm, deep swing, plenty of space  |
| 4–7    | The Jungle   | `forward` | 82bpm, busier, the bass pushing on  |
| 8–10   | Orbit        | `showoff` | 90bpm, the band off the leash       |

The levels carry on past the hand-built ten, and the places come round
again with them, so level 11 is back at the harbour. The table lives in
`STAGES` in `js/config.js` and the three band settings in `STAGE_FEELS` in
`js/music.js` — they are the same three presets `tools/render-music.js`
auditions, so anything tried out there can be pasted straight across.

The band does not change gear mid-bar. Notes are scheduled a little way
ahead, so it dips for half a second, changes feel, and comes back up over
the next two — which reads as one set finishing and the next starting. The
swap happens behind the level-cleared panel, so the painting changes at the
same moment and neither is caught in the act.

### The monkey

There is a monkey in the jungle canopy, and only in the jungle. He is three
pictures of the same monkey — watching, blinking, grinning — swapped over by
`js/main.js`. He blinks by himself every few seconds, and grins for a second
when something good happens on the board: a charged fruit going off, a
cascade, a big turn of gold, or a new charge earned.

He is a picture laid over the page rather than part of the painting, because
the painting is cropped to fit whatever window the game is in and nothing in
it can be relied on to stay where it was put. On a wide window he has the
margin beside the board to himself; on a phone he peeks in at the top corner
and the HUD carries its own shade so the numbers stay readable over him.

    python3 tools/paint-monkey.py          # writes img/monkey-*.png

## The backgrounds

The three paintings are not photographs — they are painted in code, so they
can be changed and re-rendered rather than hunted down and licensed:

    pip install cairocffi pillow numpy
    python3 tools/paint-background.py harbour img/harbour.jpg
    python3 tools/paint-background.py jungle  img/jungle.jpg
    python3 tools/paint-background.py space   img/space.jpg

All three share the same machinery: a shader that lights a lump of fruit
from a given direction, a layer stack, and a blur per layer. That last part
is where the depth of field comes from — soft far away, sharp in the middle,
soft again at the near edge. `set_light()` is what makes them different
places: a low sun behind the crates, midday coming down through a canopy,
one hard star out in the dark.

- **harbour** — water and ship, far crates, main crates, nearest crate.
- **jungle** — canopy, trunks and fronds, the floor with its melon heaps and
  leaf litter, big leaves close to the lens, and shafts of sun over the lot.
  The heaps sit at the edges and along the bottom, where the board will not
  cover them.
- **space** — a starfield with a little nebula in it, the Earth built from a
  noise height field (sea, land, ice, weather) and lit on one side, and fruit
  drifting at three different distances.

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
