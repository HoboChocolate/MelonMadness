/* Melon Madness - background music.
 *
 * A slow jazz trio, played live in the browser rather than loaded from a
 * file: electric piano, upright bass and brushes working through an eight
 * bar progression, with small random choices each time round so it never
 * repeats exactly. Everything is quiet and mid-range on purpose - it has to
 * sit under the game, not compete with it.
 *
 * Notes are midi numbers. Timing uses the audio clock, not setTimeout:
 * a short loop schedules the next fraction of a second of music ahead of
 * time, which is the only way to get steady rhythm out of a browser. */

var Music = (function () {

  /* The feel of the band, in one place. tools/render-music.js overrides
     these to audition a different mood without touching anything else. */
  var FEEL = {
    bpm: 82,
    swing: 0.62,       // where the second eighth of a beat lands
    bass: 0.26,        // the bass leads this trio, but it is still a trio
    busy: 1.0,         // how often the bassist decorates the line
    piano: 1.0,
    brush: 1.0,
    melody: 0.12       // chance per beat of a single note over the top
  };

  var BEAT = 60 / FEEL.bpm;
  var SWING = FEEL.swing;
  var LOOKAHEAD = 0.14;      // seconds of music scheduled ahead
  var VOLUME = 0.34;

  function setFeel(over) {
    for (var key in over) {
      if (Object.prototype.hasOwnProperty.call(over, key)) FEEL[key] = over[key];
    }
    BEAT = 60 / FEEL.bpm;
    SWING = FEEL.swing;
  }

  /* A probability, scaled by how showy the player is feeling. */
  function busy(p) { return Math.min(0.9, p * FEEL.busy); }

  /* One band per place. These are the three settings auditioned with
     tools/render-music.js - 'easy', 'forward' and 'showoff' - so anything
     tried out there can be pasted straight in here. */
  var STAGE_FEELS = {
    harbour: { bpm: 72, swing: 0.66, busy: 0.45, bass: 0.24, piano: 1.15, brush: 0.85, melody: 0.09 },
    jungle:  { bpm: 82, swing: 0.62, busy: 1.35, bass: 0.34, piano: 0.90, brush: 0.90, melody: 0.10 },
    space:   { bpm: 90, swing: 0.60, busy: 2.00, bass: 0.27, piano: 0.95, brush: 1.10, melody: 0.18 }
  };
  var stageId = null;
  var stageSwap = null;

  /* Move to another place's band. Notes are scheduled a little way ahead,
     so the band dips for half a second, changes feel, and comes back up.
     That reads as one set ending and the next starting, rather than as a
     tempo glitch halfway through a bar. */
  function setStage(id) {
    var next = STAGE_FEELS[id];
    if (!next || id === stageId) return;
    stageId = id;
    if (!running || !out) { setFeel(next); return; }
    var t = AudioBus.ctx().currentTime;
    out.gain.cancelScheduledValues(t);
    out.gain.setValueAtTime(out.gain.value, t);
    out.gain.linearRampToValueAtTime(0.0001, t + 0.55);
    out.gain.linearRampToValueAtTime(VOLUME, t + 2.1);
    clearTimeout(stageSwap);
    stageSwap = setTimeout(function () { setFeel(next); }, 620);
  }

  /* Eight bars: a ii-V-I, then a turn around to the relative minor.
     keys  - the chord under the player's right hand
     bass  - the root the bass walks away from */
  /* keys  - the chord under the player's right hand
     bass  - the root the bass walks away from
     tones - semitones above that root the bass can land on and still be
             inside the chord; the walk fills the gaps chromatically */
  var CHANGES = [
    { name: 'Dm9',   bass: 38, keys: [53, 57, 60, 64], tones: [0, 3, 5, 7, 10, 12] },
    { name: 'G13',   bass: 43, keys: [53, 57, 59, 64], tones: [0, 4, 7, 9, 10, 12] },
    { name: 'Cmaj9', bass: 36, keys: [52, 55, 59, 62], tones: [0, 4, 7, 9, 11, 12] },
    { name: 'Cmaj9', bass: 36, keys: [52, 55, 59, 62], tones: [0, 4, 7, 9, 11, 12] },
    { name: 'Fmaj9', bass: 41, keys: [57, 60, 64, 67], tones: [0, 4, 7, 9, 11, 12] },
    { name: 'Bm7b5', bass: 47, keys: [50, 53, 57, 59], tones: [0, 3, 6, 8, 10, 12] },
    { name: 'E7b9',  bass: 40, keys: [56, 59, 62, 65], tones: [0, 4, 7, 10, 13, 12] },
    { name: 'Am9',   bass: 45, keys: [52, 55, 59, 64], tones: [0, 3, 5, 7, 10, 12] }
  ];

  var enabled = true;
  var running = false;
  var timer = null;
  var out = null;            // this module's own volume control
  var bassBus = null;        // the bass gets its own low shelf
  var nextTime = 0;
  var bar = 0, beat = 0;

  try {
    var saved = localStorage.getItem(CONFIG.storage.music);
    if (saved !== null) enabled = saved === '1';
  } catch (e) { /* storage blocked - stay with the default */ }

  function hz(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  function chance(p) { return Math.random() < p; }

  function pick(list) { return list[Math.floor(Math.random() * list.length)]; }

  /* ------------------------------------------------------------ voices */

  /* Electric piano: a sine body with a short bright knock on the attack,
     which is roughly how a Rhodes behaves. */
  function rhodes(midi, at, length, level) {
    var actx = AudioBus.ctx();
    var f = hz(midi);

    var body = actx.createOscillator();
    body.type = 'sine';
    body.frequency.value = f;

    var knock = actx.createOscillator();
    knock.type = 'sine';
    knock.frequency.value = f * 4;

    var knockGain = actx.createGain();
    knockGain.gain.setValueAtTime(level * 0.5, at);
    knockGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.1);
    knock.connect(knockGain);

    var tone = actx.createGain();
    tone.gain.setValueAtTime(0.0001, at);
    tone.gain.exponentialRampToValueAtTime(level, at + 0.012);
    tone.gain.exponentialRampToValueAtTime(level * 0.35, at + 0.22);
    tone.gain.exponentialRampToValueAtTime(0.0001, at + length);

    var soften = actx.createBiquadFilter();
    soften.type = 'lowpass';
    soften.frequency.value = 2400;

    body.connect(tone);
    knockGain.connect(tone);
    tone.connect(soften);
    soften.connect(out);

    body.start(at); body.stop(at + length + 0.05);
    knock.start(at); knock.stop(at + 0.12);
  }

  /* Upright bass.
   *
   * A plucked double bass is not a sine wave. What makes it sound like wood
   * and gut rather than a synth is: the string stretches sharp for a moment
   * when it is plucked and settles back; there is a bright bite in the first
   * fraction of a second that dies long before the note does; the body of
   * the instrument rings around 110Hz; and a finger dragging off the string
   * leaves a bit of noise. All four are here, and the whole thing runs
   * through its own low shelf so it carries the bottom of the mix. */
  function bass(midi, at, length, level, opts) {
    var actx = AudioBus.ctx();
    opts = opts || {};
    level = (level === undefined ? 1 : level) * FEEL.bass;
    var f = hz(midi);

    // the string itself
    var string = actx.createOscillator();
    string.type = 'triangle';
    if (opts.slide) {
      // dragged up into the note from a couple of frets below
      string.frequency.setValueAtTime(hz(midi - opts.slide), at);
      string.frequency.exponentialRampToValueAtTime(f, at + 0.09);
    } else {
      string.frequency.setValueAtTime(f * 1.04, at);
      string.frequency.exponentialRampToValueAtTime(f, at + 0.07);
    }

    var stringGain = actx.createGain();
    stringGain.gain.setValueAtTime(0.0001, at);
    stringGain.gain.exponentialRampToValueAtTime(level, at + 0.015);
    stringGain.gain.exponentialRampToValueAtTime(level * 0.5, at + length * 0.4);
    stringGain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    string.connect(stringGain);

    // the bite of the pluck, gone almost at once
    var bite = actx.createOscillator();
    bite.type = 'sawtooth';
    bite.frequency.setValueAtTime(f * 2, at);
    var biteGain = actx.createGain();
    biteGain.gain.setValueAtTime(0.0001, at);
    biteGain.gain.exponentialRampToValueAtTime(level * (opts.ghost ? 0.1 : 0.34), at + 0.008);
    biteGain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    bite.connect(biteGain);

    // finger leaving the string
    var dur = 0.04;
    var frames = Math.floor(actx.sampleRate * dur);
    var buf = actx.createBuffer(1, frames, actx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frames, 3);
    }
    var pluck = actx.createBufferSource();
    pluck.buffer = buf;
    var pluckBand = actx.createBiquadFilter();
    pluckBand.type = 'bandpass';
    pluckBand.frequency.value = 1500;
    pluckBand.Q.value = 0.9;
    var pluckGain = actx.createGain();
    pluckGain.gain.value = level * (opts.ghost ? 0.5 : 0.22);
    pluck.connect(pluckBand);
    pluckBand.connect(pluckGain);

    // the body of the instrument
    var bodyRing = actx.createBiquadFilter();
    bodyRing.type = 'peaking';
    bodyRing.frequency.value = 112;
    bodyRing.Q.value = 1.3;
    bodyRing.gain.value = 4.5;

    var woody = actx.createBiquadFilter();
    woody.type = 'lowpass';
    // a ghost note is a muted thump: the hand stays on the string
    woody.frequency.value = opts.ghost ? 320 : 1150;
    woody.Q.value = 0.7;

    stringGain.connect(bodyRing);
    biteGain.connect(bodyRing);
    pluckGain.connect(bodyRing);
    bodyRing.connect(woody);
    woody.connect(bassBus || out);

    string.start(at); string.stop(at + length + 0.06);
    bite.start(at); bite.stop(at + 0.24);
    pluck.start(at);
  }

  /* Brushes on a snare: filtered noise, swept so it swishes rather than hits. */
  function brush(at, level, bright) {
    var actx = AudioBus.ctx();
    var dur = 0.22;
    var frames = Math.floor(actx.sampleRate * dur);
    var buf = actx.createBuffer(1, frames, actx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / frames, 1.8);
    }
    var src = actx.createBufferSource();
    src.buffer = buf;

    var band = actx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(bright ? 5200 : 2400, at);
    band.frequency.exponentialRampToValueAtTime(bright ? 3200 : 1200, at + dur);
    band.Q.value = 0.8;

    var gain = actx.createGain();
    gain.gain.setValueAtTime(level, at);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur);

    src.connect(band);
    band.connect(gain);
    gain.connect(out);
    src.start(at);
  }

  /* ------------------------------------------------------------ writing */

  /* ---------------------------------------------------- the bass player

     The bass is written a bar at a time rather than a beat at a time,
     because a walking line is a sentence: it has to know where it is going
     before it sets off. The shape is the standard one - root on one, chord
     tones through the middle, and beat four leaning a semitone into
     whatever the next bar starts on - and then the player is allowed to
     show off a little on top of it: ghost notes, passing eighths, a triplet
     into the change, the odd double stop, and a four note run at the end of
     every cycle. Mostly he keeps time. Now and then he reminds you he could
     be doing something harder. */

  var LOWEST = 28, HIGHEST = 57;       // the range of a double bass, near enough

  function inRange(midi) {
    while (midi < LOWEST) midi += 12;
    while (midi > HIGHEST) midi -= 12;
    return midi;
  }

  /* Put the next root within a hand's reach of where we already are, so the
     line walks rather than jumps. */
  function near(target, from) {
    while (target - from > 7) target -= 12;
    while (target - from < -7) target += 12;
    return inRange(target);
  }

  /* Pick a chord tone that isn't the note we just played. Walking onto the
     same pitch twice in a row is the one thing that makes a bass line sound
     like a machine filling beats rather than a player going somewhere. */
  function nextTone(root, tones, avoid, skipRoot) {
    var pool = skipRoot ? tones.slice(1) : tones;
    for (var tries = 0; tries < 8; tries++) {
      var note = inRange(root + pick(pool));
      if (note !== avoid) return note;
    }
    return inRange(avoid + (avoid > root ? -2 : 2));
  }

  function playBassBar(chord, next, at, bar) {
    var swing = BEAT * SWING;
    var root = chord.bass;
    var tones = chord.tones;
    var line = [];

    // --- one: the root. Every so often he takes it up an octave, or lays a
    //     fifth underneath it.
    var high = chance(busy(0.1));
    var first = inRange(high ? root + 12 : root);
    line.push({ t: 0, midi: first, len: BEAT * 0.9, level: 1 });
    if (!high && chance(busy(0.1))) {
      line.push({ t: 0.014, midi: inRange(root + 7), len: BEAT * 0.5, level: 0.4 });
    }

    // --- two: a chord tone, never the note we just played
    var two = nextTone(root, tones, first, true);
    line.push({ t: BEAT, midi: two, len: BEAT * 0.9, level: 0.9 });

    // decide how the bar ends before filling in the middle
    var ending = (bar % 8 === 7) ? 'run' : (chance(busy(0.22)) ? 'triplet' : 'approach');
    var target = near(next.bass, two);
    var from = chance(0.68) ? -1 : 1;        // leaning up into the root, usually

    // --- three
    var three = two;
    if (ending !== 'run') {
      three = nextTone(root, tones, two, false);
      if (chance(busy(0.28))) {
        // a passing eighth, played into the note rather than on it
        var step = three > two ? -1 : 1;
        line.push({ t: BEAT * 2, midi: inRange(three + step), len: swing * 0.9, level: 0.76 });
        line.push({ t: BEAT * 2 + swing, midi: three, len: (BEAT - swing) * 0.9, level: 0.86 });
      } else {
        line.push({ t: BEAT * 2, midi: three, len: BEAT * 0.9, level: 0.92 });
      }
    }

    // --- four: into the change
    if (ending === 'run') {
      // end of the cycle: four eighths walking into the next bar
      [[BEAT * 2, 5, 0.78], [BEAT * 2 + swing, 4, 0.8],
       [BEAT * 3, 2, 0.88], [BEAT * 3 + swing, 1, 0.96]].forEach(function (step) {
        line.push({
          t: step[0],
          midi: inRange(target + from * step[1]),
          len: swing * 0.92,
          level: step[2]
        });
      });
    } else if (ending === 'triplet') {
      var trip = BEAT / 3;
      [3, 2, 1].forEach(function (away, i) {
        line.push({
          t: BEAT * 3 + trip * i,
          midi: inRange(target + from * away),
          len: trip * 0.9,
          level: 0.8 + i * 0.07
        });
      });
    } else {
      // don't lean into the change from the note we are already sitting on
      if (inRange(target + from) === three) from = -from;
      line.push({
        t: BEAT * 3,
        midi: inRange(target + from),
        len: BEAT * 0.85,
        level: 1,
        opts: chance(busy(0.22)) ? { slide: 2 } : null
      });
    }

    // --- ghost notes: the dead thump between the walking notes that makes
    //     the line breathe. Never on the downbeat.
    if (ending === 'approach' && chance(busy(0.5))) {
      var where = pick([BEAT, BEAT * 2, BEAT * 3]);
      line.push({
        t: where + swing,
        midi: inRange(root - 12 + pick([0, 7])),
        len: 0.09,
        level: 0.34,
        opts: { ghost: true }
      });
    }

    line.forEach(function (n) {
      bass(n.midi, at + n.t, n.len, n.level, n.opts);
    });
  }

  function playBeat(chord, next, index, at) {
    var swungOffset = BEAT * SWING;

    // brushes: a swish on 2 and 4, a quieter one on the swung eighths
    if (index === 1 || index === 3) brush(at, 0.16 * FEEL.brush, false);
    brush(at + swungOffset, 0.055 * FEEL.brush, true);
    if (index === 0) brush(at, 0.08 * FEEL.brush, true);

    // the piano comps on the first beat and pushes somewhere later in the bar
    if (index === 0) {
      voiceChord(chord, at, BEAT * 2.4, 0.16 * FEEL.piano);
    } else if (index === 2 && chance(0.75)) {
      voiceChord(chord, at + swungOffset, BEAT * 1.4, 0.11 * FEEL.piano);
    }

    // a sparse single-note line on top, a few bars in every eight
    if (chance(FEEL.melody)) {
      var note = pick(chord.keys) + 12;
      rhodes(note, at + swungOffset, BEAT * 1.2, 0.09 * FEEL.piano);
    }
  }

  function voiceChord(chord, at, length, level) {
    // spread the notes by a few milliseconds, the way fingers actually land
    chord.keys.forEach(function (note, i) {
      rhodes(note, at + i * 0.012, length, level * (i === 0 ? 0.9 : 1));
    });
  }

  /* ------------------------------------------------------------ clock */

  function pump() {
    var actx = AudioBus.ctx();
    if (!actx) return;
    while (nextTime < actx.currentTime + LOOKAHEAD) {
      var chord = CHANGES[bar % CHANGES.length];
      var next = CHANGES[(bar + 1) % CHANGES.length];
      if (beat === 0) playBassBar(chord, next, nextTime, bar);
      playBeat(chord, next, beat, nextTime);
      nextTime += BEAT;
      beat++;
      if (beat >= 4) { beat = 0; bar++; }
    }
  }

  function buildBus(fadeIn) {
    var actx = AudioBus.ctx();
    out = actx.createGain();
    if (fadeIn) {
      out.gain.setValueAtTime(0.0001, actx.currentTime);
      out.gain.linearRampToValueAtTime(VOLUME, actx.currentTime + 2.5);
    } else {
      out.gain.value = VOLUME;
    }
    out.connect(AudioBus.music());

    // everything the bass plays goes through here, so it can be lifted
    // underneath the piano without dragging the whole mix down with it
    bassBus = actx.createGain();
    bassBus.gain.value = 1.0;
    var shelf = actx.createBiquadFilter();
    shelf.type = 'lowshelf';
    shelf.frequency.value = 185;
    shelf.gain.value = 3.5;
    bassBus.connect(shelf);
    shelf.connect(out);
  }

  function begin() {
    if (running || !enabled) return;
    if (!AudioBus.ready()) return;
    var actx = AudioBus.ctx();
    buildBus(true);
    nextTime = actx.currentTime + 0.2;
    bar = 0;
    beat = 0;
    running = true;
    timer = setInterval(pump, 25);
    pump();
  }

  function end() {
    if (!running) return;
    running = false;
    clearInterval(timer);
    timer = null;
    var actx = AudioBus.ctx();
    if (out && actx) {
      var node = out;
      node.gain.cancelScheduledValues(actx.currentTime);
      node.gain.setValueAtTime(node.gain.value, actx.currentTime);
      node.gain.linearRampToValueAtTime(0.0001, actx.currentTime + 0.6);
      setTimeout(function () { try { node.disconnect(); } catch (e) {} }, 1200);
    }
    out = null;
    bassBus = null;
  }

  return {
    start: begin,
    stop: end,
    isOn: function () { return enabled; },
    isPlaying: function () { return running; },

    toggle: function () {
      enabled = !enabled;
      try { localStorage.setItem(CONFIG.storage.music, enabled ? '1' : '0'); } catch (e) {}
      if (enabled) begin(); else end();
      return enabled;
    },

    /* Change the feel of the band. tools/render-music.js uses this to
       audition moods; pass nothing to read the current settings. */
    setFeel: setFeel,
    feel: function () { return FEEL; },

    /* The band follows the player from place to place. */
    setStage: setStage,
    stage: function () { return stageId; },

    /* Lay down whole bars with no real-time scheduler, for
       tools/render-music.js. Returns the time the last bar ends. */
    writeBars: function (bars, startAt) {
      if (!AudioBus.ready()) return 0;
      buildBus(false);
      var t = startAt;
      for (var b = 0; b < bars; b++) {
        var chord = CHANGES[b % CHANGES.length];
        var next = CHANGES[(b + 1) % CHANGES.length];
        playBassBar(chord, next, t, b);
        for (var beat = 0; beat < 4; beat++) {
          playBeat(chord, next, beat, t + beat * BEAT);
        }
        t += BEAT * 4;
      }
      return t;
    },

    /* Pull the music down without stopping it - used while paused. */
    duck: function (down) {
      var actx = AudioBus.ctx();
      if (!out || !actx) return;
      out.gain.cancelScheduledValues(actx.currentTime);
      out.gain.setValueAtTime(out.gain.value, actx.currentTime);
      out.gain.linearRampToValueAtTime(down ? VOLUME * 0.25 : VOLUME, actx.currentTime + 0.4);
    }
  };
})();
