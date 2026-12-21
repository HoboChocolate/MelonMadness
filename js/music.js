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

  var BPM = 82;
  var BEAT = 60 / BPM;
  var SWING = 0.62;          // where the second eighth lands in the beat
  var LOOKAHEAD = 0.14;      // seconds of music scheduled ahead
  var VOLUME = 0.34;

  /* Eight bars: a ii-V-I, then a turn around to the relative minor.
     keys  - the chord under the player's right hand
     bass  - the root the bass walks away from */
  var CHANGES = [
    { name: 'Dm9',   bass: 38, keys: [53, 57, 60, 64] },
    { name: 'G13',   bass: 43, keys: [53, 57, 59, 64] },
    { name: 'Cmaj9', bass: 36, keys: [52, 55, 59, 62] },
    { name: 'Cmaj9', bass: 36, keys: [52, 55, 59, 62] },
    { name: 'Fmaj9', bass: 41, keys: [57, 60, 64, 67] },
    { name: 'Bm7b5', bass: 47, keys: [50, 53, 57, 59] },
    { name: 'E7b9',  bass: 40, keys: [56, 59, 62, 65] },
    { name: 'Am9',   bass: 45, keys: [52, 55, 59, 64] }
  ];

  var enabled = true;
  var running = false;
  var timer = null;
  var out = null;            // this module's own volume control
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

  /* Upright bass: a triangle rolled right off, with a little fret noise. */
  function bass(midi, at, length) {
    var actx = AudioBus.ctx();
    var osc = actx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(hz(midi) * 1.01, at);
    osc.frequency.exponentialRampToValueAtTime(hz(midi), at + 0.05);

    var gain = actx.createGain();
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.09, at + length * 0.5);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);

    var warm = actx.createBiquadFilter();
    warm.type = 'lowpass';
    warm.frequency.value = 520;

    osc.connect(gain);
    gain.connect(warm);
    warm.connect(out);
    osc.start(at);
    osc.stop(at + length + 0.05);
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

  function walkingNote(chord, next, index) {
    var root = chord.bass;
    if (index === 0) return root;
    if (index === 1) return root + pick([3, 4, 7]);
    if (index === 2) return root + pick([7, 9, 12, 5]);
    // last beat of the bar leans into the next root from a semitone away
    return next.bass + pick([-1, 1]) + (next.bass < root - 6 ? 12 : 0);
  }

  function playBeat(chord, next, index, at) {
    var swungOffset = BEAT * SWING;

    // bass walks a note on every beat
    bass(walkingNote(chord, next, index), at, BEAT * 0.92);

    // brushes: a swish on 2 and 4, a quieter one on the swung eighths
    if (index === 1 || index === 3) brush(at, 0.1, false);
    brush(at + swungOffset, 0.035, true);
    if (index === 0) brush(at, 0.05, true);

    // the piano comps on the first beat and pushes somewhere later in the bar
    if (index === 0) {
      voiceChord(chord, at, BEAT * 2.4, 0.1);
    } else if (index === 2 && chance(0.75)) {
      voiceChord(chord, at + swungOffset, BEAT * 1.4, 0.07);
    }

    // a sparse single-note line on top, a few bars in every eight
    if (chance(0.12)) {
      var note = pick(chord.keys) + 12;
      rhodes(note, at + swungOffset, BEAT * 1.2, 0.05);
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
      playBeat(chord, next, beat, nextTime);
      nextTime += BEAT;
      beat++;
      if (beat >= 4) { beat = 0; bar++; }
    }
  }

  function begin() {
    if (running || !enabled) return;
    if (!AudioBus.ready()) return;
    var actx = AudioBus.ctx();
    out = actx.createGain();
    out.gain.setValueAtTime(0.0001, actx.currentTime);
    out.gain.linearRampToValueAtTime(VOLUME, actx.currentTime + 2.5);
    out.connect(AudioBus.music());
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
