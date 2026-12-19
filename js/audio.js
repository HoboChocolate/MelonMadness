/* Melon Madness - sound effects, synthesised with the Web Audio API.
 * No audio files, so nothing to download and nothing to license. */

var Sfx = (function () {
  var actx = null;
  var master = null;
  var enabled = true;

  try {
    var saved = localStorage.getItem(CONFIG.storage.sound);
    if (saved !== null) enabled = saved === '1';
  } catch (e) { /* storage blocked - stay with the default */ }

  function ready() {
    if (!enabled) return false;
    var Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return false;
    if (!actx) {
      actx = new Ctor();
      master = actx.createGain();
      master.gain.value = 0.5;
      master.connect(actx.destination);
    }
    if (actx.state === 'suspended') actx.resume();
    return true;
  }

  /* One short note. slideTo bends the pitch over the life of the note. */
  function tone(freq, dur, type, vol, slideTo, delay) {
    if (!ready()) return;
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
    gain.connect(master);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol) {
    if (!ready()) return;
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
    gain.connect(master);
    src.start();
  }

  var lastLand = 0;

  return {
    unlock: function () { ready(); },
    isOn: function () { return enabled; },
    toggle: function () {
      enabled = !enabled;
      try { localStorage.setItem(CONFIG.storage.sound, enabled ? '1' : '0'); } catch (e) {}
      if (enabled) { ready(); tone(660, 0.09, 'triangle', 0.1); }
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
