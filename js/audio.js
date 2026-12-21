/* Melon Madness - sound.
 *
 * Everything is synthesised with the Web Audio API: no audio files, nothing
 * to download, nothing to license. AudioBus owns the one audio context and
 * splits it into two channels so the music and the sound effects can be
 * turned off independently. */

var AudioBus = (function () {
  var actx = null;
  var master = null;
  var sfxGain = null;
  var musicGain = null;
  var verb = null;          // a cheap delay-based warmth, shared by both

  var SFX_BASE = 1.0;       // what each channel sits at when turned fully up
  var MUSIC_BASE = 0.85;
  var sfxVolume = 0.8;
  var musicVolume = 0.7;

  function stored(key, fallback) {
    try {
      var raw = localStorage.getItem(key);
      if (raw === null) return fallback;
      var v = parseFloat(raw);
      return (isNaN(v) || v < 0 || v > 1) ? fallback : v;
    } catch (e) { return fallback; }
  }

  sfxVolume = stored(CONFIG.storage.soundVol, 0.8);
  musicVolume = stored(CONFIG.storage.musicVol, 0.7);

  function apply() {
    if (sfxGain) sfxGain.gain.value = SFX_BASE * sfxVolume;
    if (musicGain) musicGain.gain.value = MUSIC_BASE * musicVolume;
  }

  function remember(key, v) {
    try { localStorage.setItem(key, String(v)); } catch (e) {}
  }

  function build() {
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;

    actx = new Ctor();
    master = actx.createGain();
    master.gain.value = 0.55;
    master.connect(actx.destination);

    // A short feedback delay through a lowpass: not a real reverb, but it
    // takes the hard edge off and makes the room feel like a room.
    var delay = actx.createDelay(0.5);
    delay.delayTime.value = 0.11;
    var feedback = actx.createGain();
    feedback.gain.value = 0.32;
    var damp = actx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2200;
    var wet = actx.createGain();
    wet.gain.value = 0.3;
    delay.connect(damp);
    damp.connect(feedback);
    feedback.connect(delay);
    damp.connect(wet);
    wet.connect(master);
    verb = delay;

    sfxGain = actx.createGain();
    sfxGain.connect(master);
    sfxGain.connect(verb);

    musicGain = actx.createGain();
    musicGain.connect(master);
    musicGain.connect(verb);
    apply();
    return true;
  }

  return {
    /* Browsers only allow audio after the player has touched something, so
       every entry point calls this first. */
    ready: function () {
      if (!actx && !build()) return false;
      if (actx.state === 'suspended') actx.resume();
      return true;
    },
    ctx: function () { return actx; },
    sfx: function () { return sfxGain; },
    music: function () { return musicGain; },
    now: function () { return actx ? actx.currentTime : 0; },

    /* Volumes are 0 to 1 and survive a reload. Kept here rather than in the
       two modules so one slider can't fight the other. */
    getSfxVolume: function () { return sfxVolume; },
    getMusicVolume: function () { return musicVolume; },
    setSfxVolume: function (v) {
      sfxVolume = Math.max(0, Math.min(1, v));
      remember(CONFIG.storage.soundVol, sfxVolume);
      apply();
      return sfxVolume;
    },
    setMusicVolume: function (v) {
      musicVolume = Math.max(0, Math.min(1, v));
      remember(CONFIG.storage.musicVol, musicVolume);
      apply();
      return musicVolume;
    }
  };
})();


var Sfx = (function () {
  var enabled = true;

  try {
    var saved = localStorage.getItem(CONFIG.storage.sound);
    if (saved !== null) enabled = saved === '1';
  } catch (e) { /* storage blocked - stay with the default */ }

  function ready() {
    return enabled && AudioBus.ready();
  }

  /* One short note. slideTo bends the pitch over the life of the note. */
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ready()) return;
    var actx = AudioBus.ctx();
    var t0 = actx.currentTime + (delay || 0);
    var osc = actx.createOscillator();
    var gain = actx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    gain.gain.setValueAtTime(0.0001, t0);
    gain.gain.exponentialRampToValueAtTime(vol || 0.12, t0 + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(gain);
    gain.connect(AudioBus.sfx());
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol) {
    if (!ready()) return;
    var actx = AudioBus.ctx();
    var frames = Math.floor(actx.sampleRate * dur);
    var buf = actx.createBuffer(1, frames, actx.sampleRate);
    var data = buf.getChannelData(0);
    for (var i = 0; i < frames; i++) {
      data[i] = (Math.random() * 2 - 1) * (1 - i / frames);
    }
    var src = actx.createBufferSource();
    var gain = actx.createGain();
    gain.gain.value = vol || 0.08;
    src.buffer = buf;
    src.connect(gain);
    gain.connect(AudioBus.sfx());
    src.start();
  }

  var lastLand = 0;

  return {
    unlock: function () { AudioBus.ready(); },
    isOn: function () { return enabled; },
    toggle: function () {
      enabled = !enabled;
      try { localStorage.setItem(CONFIG.storage.sound, enabled ? '1' : '0'); } catch (e) {}
      if (enabled) { AudioBus.ready(); tone(660, 0.09, 'triangle', 0.1); }
      return enabled;
    },

    select: function () { tone(540, 0.06, 'triangle', 0.09); },
    reject: function () { tone(180, 0.16, 'sawtooth', 0.07, 120); },
    swap:   function () { tone(360, 0.08, 'sine', 0.09, 440); },

    /* Each cascade step climbs the scale. */
    match: function (cascade, size) {
      var scale = [523, 587, 659, 784, 880, 988, 1175, 1319];
      var base = scale[Math.min(cascade, scale.length - 1)];
      tone(base, 0.13, 'triangle', 0.13);
      tone(base * 1.5, 0.11, 'sine', 0.07, null, 0.05);
      if (size >= 4) tone(base * 2, 0.16, 'sine', 0.08, null, 0.1);
    },

    gold: function () { tone(1046, 0.1, 'sine', 0.06, 1568, 0.04); },

    land: function () {
      var now = Date.now();
      if (now - lastLand < 55) return;   // one thud per handful of fruit
      lastLand = now;
      noise(0.05, 0.05);
    },

    shuffle: function () { tone(300, 0.3, 'sine', 0.08, 700); },

    /* Clock running down */
    warning: function () {
      tone(660, 0.14, 'triangle', 0.1);
      tone(560, 0.18, 'triangle', 0.1, null, 0.16);
    },

    tick: function () { tone(1200, 0.05, 'square', 0.05); },

    /* A charged fruit is created */
    charge: function () {
      tone(700, 0.18, 'triangle', 0.09, 1400);
      tone(1050, 0.22, 'sine', 0.06, null, 0.08);
    },

    /* A charged fruit goes off */
    power: function () {
      tone(180, 0.3, 'sawtooth', 0.1, 900);
      noise(0.22, 0.09);
      [784, 1046, 1318].forEach(function (f, i) {
        tone(f, 0.2, 'triangle', 0.09, null, 0.05 + i * 0.05);
      });
    },

    pause: function () { tone(440, 0.12, 'sine', 0.08, 330); },
    resume: function () { tone(330, 0.12, 'sine', 0.08, 520); },

    win: function () {
      [523, 659, 784, 1046].forEach(function (f, i) {
        tone(f, 0.22, 'triangle', 0.12, null, i * 0.11);
      });
    },

    lose: function () {
      [440, 370, 294, 220].forEach(function (f, i) {
        tone(f, 0.3, 'sawtooth', 0.09, null, i * 0.13);
      });
    }
  };
})();
