/* Melon Madness - stage check.
 *
 *   node tools/check-stages.js
 *
 * Three places, three bands. This walks the levels that cross from one to
 * the next and checks that everything moved together:
 *
 *   - the painting behind the page is the right one, and it really loads
 *   - the monkey is out in the jungle and nowhere else
 *   - he blinks on his own, and grins when something good happens
 *   - the band changed feel, and came back up after the dip
 *
 * Needs: npm install puppeteer-core, and Chrome on the machine. */

var puppeteer = require('puppeteer-core');
var path = require('path');

var ROOT = path.join(__dirname, '..');
var CHROME = process.env.CHROME || '/usr/bin/google-chrome';
var wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

var failures = [];
function check(ok, msg) {
  console.log((ok ? '  ok   ' : '  FAIL ') + msg);
  if (!ok) failures.push(msg);
}

var WANT = {
  harbour: { bpm: 72, monkey: false },
  jungle: { bpm: 82, monkey: true },
  space: { bpm: 90, monkey: false }
};

(async function () {
  var browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: 'new',
    args: ['--no-sandbox', '--allow-file-access-from-files', '--hide-scrollbars',
           '--autoplay-policy=no-user-gesture-required']
  });
  var page = await browser.newPage();
  await page.setViewport({ width: 460, height: 900, deviceScaleFactor: 1 });
  page.on('pageerror', function (e) { failures.push('pageerror: ' + e.message); });
  page.on('console', function (m) { if (m.type() === 'error') failures.push(m.text()); });

  var missing = [];
  page.on('requestfailed', function (r) { missing.push(r.url()); });

  await page.goto('file://' + path.join(ROOT, 'index.html'), { waitUntil: 'load' });
  await page.evaluate(function () { Game.newGame('free'); });
  await wait(400);

  // Every level from 1 to 11, so each boundary is crossed and the places
  // are seen to come round again.
  console.log('\nWalking the levels');
  var seen = [];
  for (var n = 1; n <= 11; n++) {
    await page.evaluate(function (lv) { Game.goToLevel(lv - 1); }, n);
    await wait(90);
    var state = await page.evaluate(function () {
      var monkey = document.getElementById('monkey');
      return {
        level: Game.peek().level,
        stage: Game.peek().stage,
        htmlClass: document.documentElement.className,
        monkeyShown: !!monkey && !monkey.hidden,
        monkeySrc: monkey ? monkey.querySelector('img').getAttribute('src') : null,
        bpm: Music.feel().bpm,
        musicStage: Music.stage()
      };
    });
    var want = WANT[state.stage];
    var ok = state.level === n &&
      state.htmlClass === 'scene-' + state.stage &&
      state.musicStage === state.stage &&
      state.monkeyShown === want.monkey;
    check(ok, 'level ' + n + ' -> ' + state.stage +
      ' (class ' + state.htmlClass + ', monkey ' + (state.monkeyShown ? 'out' : 'away') + ')');
    seen.push(state.stage);
  }
  check(seen.slice(0, 10).join(',') ===
    'harbour,harbour,harbour,jungle,jungle,jungle,jungle,space,space,space',
    'the three places come in the right order');
  check(seen[10] === 'harbour', 'level 11 starts the tour again');

  // The band only settles into the new feel after the dip, so give it time.
  console.log('\nThe band');
  await page.evaluate(function () { Game.goToLevel(3); });
  await wait(1200);
  var jungleFeel = await page.evaluate(function () {
    return { bpm: Music.feel().bpm, busy: Music.feel().busy };
  });
  check(jungleFeel.bpm === 82, 'the jungle band plays at 82 (forward)');
  await page.evaluate(function () { Game.goToLevel(7); });
  await wait(1200);
  var spaceFeel = await page.evaluate(function () { return Music.feel().bpm; });
  check(spaceFeel === 90, 'the orbit band plays at 90 (showoff)');
  await page.evaluate(function () { Game.goToLevel(0); });
  await wait(2600);
  var backUp = await page.evaluate(function () {
    return { bpm: Music.feel().bpm };
  });
  check(backUp.bpm === 72, 'and the harbour band at 72 (easy)');

  // The monkey
  console.log('\nThe monkey');
  await page.evaluate(function () { Game.goToLevel(3); });
  await wait(300);
  var idle = await page.evaluate(function () {
    return document.querySelector('#monkey img').getAttribute('src');
  });
  check(/idle/.test(idle), 'he is watching when nothing is happening');

  var blinked = await page.evaluate(function () {
    return new Promise(function (resolve) {
      var img = document.querySelector('#monkey img');
      var saw = false;
      var t = setInterval(function () {
        if (/blink/.test(img.getAttribute('src'))) saw = true;
      }, 30);
      setTimeout(function () { clearInterval(t); resolve(saw); }, 9000);
    });
  });
  check(blinked, 'he blinks on his own');

  var grin = await page.evaluate(function () {
    return new Promise(function (resolve) {
      var img = document.querySelector('#monkey img');
      window.__ui.cheer();
      setTimeout(function () { resolve(img.getAttribute('src')); }, 60);
    });
  });
  check(/grin/.test(grin), 'he grins at a good play');
  await wait(1400);
  var after = await page.evaluate(function () {
    return document.querySelector('#monkey img').getAttribute('src');
  });
  check(/idle/.test(after), 'and settles back down after');

  // The paintings
  console.log('\nThe paintings');
  for (var i = 0; i < 3; i++) {
    var id = ['harbour', 'jungle', 'space'][i];
    var loaded = await page.evaluate(function (name) {
      return new Promise(function (resolve) {
        var img = new Image();
        img.onload = function () { resolve(img.naturalWidth + 'x' + img.naturalHeight); };
        img.onerror = function () { resolve(null); };
        img.src = 'img/' + name + '.jpg';
      });
    }, id);
    check(!!loaded, id + '.jpg loads (' + loaded + ')');
  }

  check(missing.length === 0, 'nothing on the page failed to load' +
    (missing.length ? ': ' + missing.join(', ') : ''));

  await browser.close();
  console.log('');
  if (failures.length) {
    console.log(failures.length + ' problem(s):');
    failures.forEach(function (f) { console.log('  - ' + f); });
    process.exit(1);
  }
  console.log('Places and bands move together.');
})();
