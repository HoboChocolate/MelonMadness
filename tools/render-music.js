/* Melon Madness - render the background music to a WAV file.
 *
 *   node tools/render-music.js [bars] [out.wav]
 *
 * The music is generated live in the browser, which makes it awkward to
 * judge a change to it. This loads the real js/music.js into a headless
 * Chrome, points it at an OfflineAudioContext instead of the speakers,
 * lays down however many bars you ask for, and writes the result out as a
 * WAV. It also prints what is in the mix: peak and RMS level, and how much
 * of the energy is down in the bass, so a change to the bass can be
 * measured and not just guessed at.
 *
 * Needs: npm install puppeteer-core, and Chrome on the machine. */

var puppeteer = require('puppeteer-core');
var fs = require('fs');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var CHROME = process.env.CHROME || '/usr/bin/google-chrome';
var BARS = parseInt(process.argv[2] || '16', 10);
var OUT = process.argv[3] || path.join(ROOT, 'music-preview.wav');
var FEEL = process.argv[4] || 'house';
var RATE = 44100;

/* Moods to audition. Pass one as the third argument. The knobs are the
   ones in FEEL at the top of js/music.js. */
var FEELS = {
  house:    {},
  easy:     { bpm: 72, swing: 0.66, busy: 0.45, bass: 0.24, piano: 1.15, brush: 0.85, melody: 0.09 },
  showoff:  { bpm: 90, swing: 0.60, busy: 2.0,  bass: 0.27, piano: 0.95, brush: 1.1,  melody: 0.18 },
  forward:  { bpm: 82, swing: 0.62, busy: 1.35, bass: 0.34, piano: 0.9,  brush: 0.9,  melody: 0.1 },
  straight: { bpm: 96, swing: 0.5,  busy: 0.8,  bass: 0.28, piano: 1.1,  brush: 1.0,  melody: 0.14 }
};

function wav(left, right, rate) {
  var frames = left.length;
  var buffer = Buffer.alloc(44 + frames * 4);
  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + frames * 4, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20);            // PCM
  buffer.writeUInt16LE(2, 22);            // stereo
  buffer.writeUInt32LE(rate, 24);
  buffer.writeUInt32LE(rate * 4, 28);
  buffer.writeUInt16LE(4, 32);
  buffer.writeUInt16LE(16, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(frames * 4, 40);
  for (var i = 0; i < frames; i++) {
    buffer.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(left[i] * 32767))), 44 + i * 4);
    buffer.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(right[i] * 32767))), 46 + i * 4);
  }
  return buffer;
}

(async function () {
  var browser = await puppeteer.launch({
    executablePath: CHROME, headless: 'new',
    args: ['--no-sandbox', '--allow-file-access-from-files']
  });
  var page = await browser.newPage();
  page.on('pageerror', function (e) { console.log('page error:', e.message); });

  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });

  var result = await page.evaluate(async function (bars, rate, feel) {
    Music.setFeel(feel);
    var beats = bars * 4;
    var seconds = beats * (60 / Music.feel().bpm) + 3;
    var offline = new OfflineAudioContext(2, Math.ceil(rate * seconds), rate);
    offline.resume = function () { return Promise.resolve(); };

    // point the audio bus at the offline context instead of the speakers
    window.AudioContext = function () { return offline; };
    window.webkitAudioContext = window.AudioContext;

    Music.writeBars(bars, 0.1);
    var rendered = await offline.startRendering();
    return {
      seconds: rendered.duration,
      left: Array.from(rendered.getChannelData(0)),
      right: Array.from(rendered.getChannelData(1))
    };
  }, BARS, RATE, FEELS[FEEL] || {});

  await browser.close();

  var left = Float64Array.from(result.left);
  var right = Float64Array.from(result.right);
  fs.writeFileSync(OUT, wav(left, right, RATE));

  // what is actually in it
  var peak = 0, sum = 0;
  for (var i = 0; i < left.length; i++) {
    var v = Math.abs(left[i]);
    if (v > peak) peak = v;
    sum += left[i] * left[i];
  }
  var rms = Math.sqrt(sum / left.length);

  // a one-pole low pass at roughly 200Hz, to see how much is down low
  var a = Math.exp(-2 * Math.PI * 200 / RATE);
  var lp = 0, lowSum = 0;
  for (var j = 0; j < left.length; j++) {
    lp = (1 - a) * left[j] + a * lp;
    lowSum += lp * lp;
  }
  var lowRms = Math.sqrt(lowSum / left.length);

  var db = function (x) { return (20 * Math.log10(Math.max(x, 1e-9))).toFixed(1) + ' dB'; };
  console.log('wrote        ' + OUT);
  console.log('feel         ' + FEEL + '  ' + JSON.stringify(FEELS[FEEL] || {}));
  console.log('length       ' + result.seconds.toFixed(1) + 's  (' + BARS + ' bars)');
  console.log('peak         ' + peak.toFixed(3) + '  ' + db(peak) + (peak >= 1 ? '   CLIPPING' : ''));
  console.log('rms          ' + rms.toFixed(4) + '  ' + db(rms));
  console.log('below 200Hz  ' + lowRms.toFixed(4) + '  ' + db(lowRms) +
              '   (' + (100 * lowRms / Math.max(rms, 1e-9)).toFixed(0) + '% of rms)');
})();
