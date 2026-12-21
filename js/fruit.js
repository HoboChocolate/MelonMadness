/* Melon Madness - fruit artwork.
 *
 * Every fruit is drawn with canvas paths - there are no image files. To let
 * each one carry proper shading (cast shadow, core shadow, bounce light,
 * surface texture, specular gloss) without paying for it on every frame,
 * each fruit is painted once into an offscreen canvas at twice the size it
 * will be shown, and the game blits that sprite. Change the size and the
 * sprites are thrown away and repainted.
 *
 * Light comes from the upper left throughout. */

var FruitArt = (function () {

  var SUPERSAMPLE = 2;
  var BOX = 2.9;            // sprite is this many fruit-radii across
  var cache = {};

  /* ----------------------------------------------------------- helpers */

  function cover(g, r, style) {
    g.fillStyle = style;
    g.fillRect(-r * BOX, -r * BOX, r * BOX * 2, r * BOX * 2);
  }

  /* The lit body of a round fruit. */
  function orb(g, r, light, mid, dark) {
    var grad = g.createRadialGradient(-r * 0.36, -r * 0.42, r * 0.04, -r * 0.05, -r * 0.05, r * 1.12);
    grad.addColorStop(0, light);
    grad.addColorStop(0.42, mid);
    grad.addColorStop(1, dark);
    return grad;
  }

  /* Darkening that gathers on the far side, the way it does on anything round. */
  function coreShadow(g, r, alpha) {
    var grad = g.createRadialGradient(-r * 0.2, -r * 0.25, r * 0.2, 0, 0, r * 1.05);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.62, 'rgba(0,0,0,0)');
    grad.addColorStop(1, 'rgba(0,0,0,' + alpha + ')');
    return grad;
  }

  /* Light bouncing back up off the board onto the underside. */
  function bounce(g, r, color, alpha) {
    var grad = g.createRadialGradient(r * 0.28, r * 0.72, r * 0.03, r * 0.28, r * 0.72, r * 0.95);
    grad.addColorStop(0, color.replace('ALPHA', alpha));
    grad.addColorStop(1, color.replace('ALPHA', 0));
    return grad;
  }

  /* A soft elliptical specular. Kept wide and low-contrast on purpose - a
     small bright dot is what makes drawn fruit look like plastic. */
  function highlight(g, cx, cy, rx, ry, rot, alpha) {
    g.save();
    g.translate(cx, cy);
    g.rotate(rot);
    g.scale(rx, ry);
    var grad = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    grad.addColorStop(0, 'rgba(255,255,255,' + alpha + ')');
    grad.addColorStop(0.35, 'rgba(255,255,255,' + (alpha * 0.5).toFixed(3) + ')');
    grad.addColorStop(0.7, 'rgba(255,255,255,' + (alpha * 0.14).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  /* A broad wash of light across the lit shoulder, under the specular. */
  function sheen(g, r, alpha) {
    var grad = g.createRadialGradient(-r * 0.4, -r * 0.46, r * 0.02, -r * 0.3, -r * 0.34, r * 0.95);
    grad.addColorStop(0, 'rgba(255,255,255,' + alpha + ')');
    grad.addColorStop(0.55, 'rgba(255,255,255,' + (alpha * 0.25).toFixed(3) + ')');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    return grad;
  }

  /* Jittered specks, for peel texture. Regular dots read as polka dots, so
     every position and size is nudged. */
  function speckle(g, r, count, spread, dark, light, size) {
    for (var i = 0; i < count; i++) {
      var a = i * 2.39996 + Math.sin(i * 7.3) * 0.5;
      var rr = r * spread * Math.sqrt((i + 0.6) / count) + Math.sin(i * 3.1) * r * 0.03;
      var px = Math.cos(a) * rr;
      var py = Math.sin(a) * rr;
      var sz = size * (0.65 + 0.7 * Math.abs(Math.sin(i * 2.7)));
      g.fillStyle = dark;
      g.beginPath();
      g.ellipse(px, py, sz, sz * 0.86, a, 0, Math.PI * 2);
      g.fill();
      if (light) {
        g.fillStyle = light;
        g.beginPath();
        g.ellipse(px - sz * 0.28, py - sz * 0.32, sz * 0.52, sz * 0.44, a, 0, Math.PI * 2);
        g.fill();
      }
    }
  }

  /* Contact shadow: darkest and tightest where the fruit meets the square,
     fading out fast. A wide soft ellipse low down just looks like a saucer. */
  function castShadow(g, r, spread, atY) {
    var w = r * (spread || 0.68);
    var cy = atY === undefined ? r * 0.84 : atY;
    var cx = r * 0.04;
    var grad = g.createRadialGradient(cx, cy, r * 0.02, cx, cy, w);
    grad.addColorStop(0, 'rgba(0,0,0,0.42)');
    grad.addColorStop(0.45, 'rgba(0,0,0,0.2)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    g.save();
    g.translate(cx, cy);
    g.scale(1, 0.3);
    g.translate(-cx, -cy);
    g.fillStyle = grad;
    g.beginPath();
    g.arc(cx, cy, w, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  /* Canvas clipping has hard, un-antialiased edges, which show up as a
     staircase along a fruit's outline. So the body is drawn with clipping
     for convenience and then masked by a real path fill, which is smooth. */
  function smooth(g, r, shape) {
    g.save();
    g.globalCompositeOperation = 'destination-in';
    shape(g, r);
    g.fillStyle = '#ffffff';
    g.fill();
    g.restore();
  }

  /* The contact shadow has to go on after that mask, underneath everything
     already drawn, or the mask would wipe it out. */
  function shadowBehind(g, r, spread, atY) {
    g.save();
    g.globalCompositeOperation = 'destination-over';
    castShadow(g, r, spread, atY);
    g.restore();
  }

  function fillCircle(g, radius, style) {
    g.beginPath();
    g.arc(0, 0, radius, 0, Math.PI * 2);
    g.fillStyle = style;
    g.fill();
  }

  /* An inner stroke just inside the silhouette: rim light on the shadow side,
     and a dark line elsewhere so fruit stays readable on a gold square. */
  function edge(g, r, shape, lightColor) {
    g.save();
    shape(g, r);
    g.clip();
    g.lineWidth = r * 0.12;
    g.strokeStyle = 'rgba(0,0,0,0.3)';
    shape(g, r);
    g.stroke();
    if (lightColor) {
      g.lineWidth = r * 0.075;
      g.strokeStyle = lightColor;
      g.save();
      g.translate(-r * 0.05, -r * 0.06);
      shape(g, r);
      g.stroke();
      g.restore();
    }
    g.restore();
  }

  function circleShape(g, r) {
    g.beginPath();
    g.arc(0, 0, r * 0.88, 0, Math.PI * 2);
  }

  function leaf(g, x, y, size, angle, dark, light) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(size * 0.52, -size * 0.54, size, 0);
    g.quadraticCurveTo(size * 0.52, size * 0.3, 0, 0);
    g.closePath();
    var grad = g.createLinearGradient(0, -size * 0.3, size * 0.6, size * 0.3);
    grad.addColorStop(0, light);
    grad.addColorStop(1, dark);
    g.fillStyle = grad;
    g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.25)';
    g.lineWidth = size * 0.05;
    g.beginPath();
    g.moveTo(size * 0.06, 0);
    g.quadraticCurveTo(size * 0.5, -size * 0.1, size * 0.92, -0.01);
    g.stroke();
    g.restore();
  }

  function stem(g, x1, y1, x2, y2, cx, cy, width) {
    g.save();
    g.lineCap = 'round';
    g.lineWidth = width;
    g.strokeStyle = '#4c3418';
    g.beginPath();
    g.moveTo(x1, y1);
    g.quadraticCurveTo(cx, cy, x2, y2);
    g.stroke();
    g.lineWidth = width * 0.45;
    g.strokeStyle = 'rgba(190,150,96,0.75)';
    g.beginPath();
    g.moveTo(x1 - width * 0.15, y1);
    g.quadraticCurveTo(cx - width * 0.15, cy, x2 - width * 0.1, y2);
    g.stroke();
    g.restore();
  }

  /* ----------------------------------------------------------- the fruit */

  var art = {

    /* A cut slice: rind, pith, wet flesh, seeds, and a sheen across the cut. */
    watermelon: function (g, r) {
      function shape(gg, rr) {
        gg.beginPath();
        gg.arc(0, rr * 0.34, rr * 0.98, Math.PI, 0);
        gg.closePath();
      }
      g.save();
      shape(g, r);
      g.clip();

      var rind = g.createLinearGradient(-r, -r * 0.3, r * 0.6, r * 0.4);
      rind.addColorStop(0, '#53a74f');
      rind.addColorStop(0.5, '#2f7d32');
      rind.addColorStop(1, '#17461c');
      cover(g, r, rind);

      // rind bands: wedges radiating from the centre of the cut, so they
      // follow the curve of the rind the way the real markings do
      g.save();
      g.globalAlpha = 0.34;
      g.fillStyle = '#10381a';
      var bands = 9;
      for (var k = 0; k < bands; k++) {
        var mid = Math.PI + (k + 0.5) * Math.PI / bands;
        var half = (Math.PI / bands) * 0.32;
        g.beginPath();
        g.arc(0, r * 0.34, r * 1.02, mid - half, mid + half);
        g.arc(0, r * 0.34, r * 0.8, mid + half, mid - half, true);
        g.closePath();
        g.fill();
      }
      g.restore();

      g.beginPath();
      g.arc(0, r * 0.34, r * 0.86, Math.PI, 0);
      g.closePath();
      var pith = g.createLinearGradient(0, -r * 0.5, 0, r * 0.34);
      pith.addColorStop(0, '#f4fbe9');
      pith.addColorStop(1, '#cfe3bd');
      g.fillStyle = pith;
      g.fill();

      g.beginPath();
      g.arc(0, r * 0.34, r * 0.76, Math.PI, 0);
      g.closePath();
      g.save();
      g.clip();
      var flesh = g.createRadialGradient(-r * 0.25, -r * 0.25, r * 0.05, 0, r * 0.2, r * 1.0);
      flesh.addColorStop(0, '#ff8d97');
      flesh.addColorStop(0.45, '#f04256');
      flesh.addColorStop(1, '#a3122c');
      cover(g, r, flesh);
      // the grain of the flesh: faint, short, and nowhere near the edge
      g.globalAlpha = 0.06;
      g.strokeStyle = '#ffd5d9';
      g.lineWidth = r * 0.03;
      for (var v = 0; v < 9; v++) {
        var a = Math.PI + (v + 0.5) * Math.PI / 9;
        g.beginPath();
        g.moveTo(Math.cos(a) * r * 0.16, r * 0.34 + Math.sin(a) * r * 0.16);
        g.lineTo(Math.cos(a) * r * 0.66, r * 0.34 + Math.sin(a) * r * 0.66);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.restore();

      // seeds, each with a lit top and a shadow under it
      var seeds = [[-0.44, -0.2], [-0.15, -0.42], [0.18, -0.42], [0.46, -0.18],
                   [-0.28, 0.02], [0.3, 0.02], [0, -0.14]];
      seeds.forEach(function (s) {
        g.save();
        g.translate(s[0] * r, r * 0.34 + s[1] * r - r * 0.18);
        g.rotate(s[0] * 0.8);
        g.fillStyle = 'rgba(80,10,24,0.5)';
        g.beginPath();
        g.ellipse(r * 0.02, r * 0.03, r * 0.075, r * 0.115, 0, 0, Math.PI * 2);
        g.fill();
        var sg = g.createLinearGradient(-r * 0.05, -r * 0.08, r * 0.05, r * 0.08);
        sg.addColorStop(0, '#4a332a');
        sg.addColorStop(1, '#1c1009');
        g.fillStyle = sg;
        g.beginPath();
        g.ellipse(0, 0, r * 0.07, r * 0.11, 0, 0, Math.PI * 2);
        g.fill();
        g.restore();
      });

      cover(g, r, coreShadow(g, r, 0.34));
      cover(g, r, sheen(g, r, 0.1));
      g.restore();
      edge(g, r, shape, null);
      smooth(g, r, shape);
      shadowBehind(g, r, 0.8, r * 0.42);

      highlight(g, -r * 0.26, -r * 0.12, r * 0.44, r * 0.13, -0.42, 0.2);
    },

    apple: function (g, r) {
      function shape(gg, rr) {
        gg.beginPath();
        gg.moveTo(0, -rr * 0.5);
        gg.bezierCurveTo(-rr * 0.42, -rr * 1.0, -rr * 1.08, -rr * 0.22, -rr * 0.8, rr * 0.42);
        gg.bezierCurveTo(-rr * 0.57, rr * 1.0, -rr * 0.2, rr * 0.82, 0, rr * 0.68);
        gg.bezierCurveTo(rr * 0.2, rr * 0.82, rr * 0.57, rr * 1.0, rr * 0.8, rr * 0.42);
        gg.bezierCurveTo(rr * 1.08, -rr * 0.22, rr * 0.42, -rr * 1.0, 0, -rr * 0.5);
        gg.closePath();
      }
      g.save();
      shape(g, r);
      g.clip();
      cover(g, r, orb(g, r, '#ff8a6a', '#e03127', '#7c0f17'));

      // vertical striping, the way a red apple is streaked
      g.save();
      g.globalAlpha = 0.09;
      for (var i = -6; i <= 6; i++) {
        var x = i * r * 0.15 + Math.sin(i * 2.1) * r * 0.03;
        var sg = g.createLinearGradient(x, -r, x, r);
        sg.addColorStop(0, 'rgba(255,220,140,0)');
        sg.addColorStop(0.45, i % 2 ? 'rgba(255,214,120,0.9)' : 'rgba(120,10,16,0.9)');
        sg.addColorStop(1, 'rgba(255,220,140,0)');
        g.fillStyle = sg;
        g.beginPath();
        g.moveTo(x, -r);
        g.quadraticCurveTo(x + r * 0.08, 0, x, r);
        g.lineTo(x + r * 0.07, r);
        g.quadraticCurveTo(x + r * 0.15, 0, x + r * 0.07, -r);
        g.closePath();
        g.fill();
      }
      g.restore();

      // golden blush low on the sunny side
      var blush = g.createRadialGradient(-r * 0.4, r * 0.3, r * 0.05, -r * 0.4, r * 0.3, r * 0.85);
      blush.addColorStop(0, 'rgba(255,196,84,0.42)');
      blush.addColorStop(1, 'rgba(255,196,84,0)');
      cover(g, r, blush);

      // lenticels - the pale flecks on an apple's skin, barely there
      g.globalAlpha = 0.3;
      speckle(g, r, 14, 0.72, 'rgba(255,240,208,0.8)', null, r * 0.016);
      g.globalAlpha = 1;

      cover(g, r, coreShadow(g, r, 0.5));
      cover(g, r, bounce(g, r, 'rgba(255,150,120,ALPHA)', 0.3));

      // the dimple the stem sits in
      var dip = g.createRadialGradient(0, -r * 0.6, r * 0.02, 0, -r * 0.6, r * 0.34);
      dip.addColorStop(0, 'rgba(60,4,10,0.6)');
      dip.addColorStop(1, 'rgba(60,4,10,0)');
      cover(g, r, dip);

      cover(g, r, sheen(g, r, 0.13));
      g.restore();
      edge(g, r, shape, 'rgba(255,170,130,0.32)');
      smooth(g, r, shape);
      shadowBehind(g, r, 0.68);

      stem(g, 0, -r * 0.56, r * 0.26, -r * 0.98, r * 0.06, -r * 0.9, r * 0.11);
      leaf(g, r * 0.14, -r * 0.84, r * 0.56, -0.52, '#2c7a35', '#6fc45a');
      highlight(g, -r * 0.36, -r * 0.32, r * 0.34, r * 0.17, -0.62, 0.4);
    },

    orange: function (g, r) {
      g.save();
      circleShape(g, r);
      g.clip();
      cover(g, r, orb(g, r, '#ffd27a', '#f08a1e', '#9c4404'));

      // dimpled peel: small pits with a lit upper edge, jittered so the eye
      // reads texture rather than a pattern
      g.globalAlpha = 0.5;
      speckle(g, r, 150, 0.88, 'rgba(120,52,4,0.4)', 'rgba(255,228,168,0.5)', r * 0.028);
      g.globalAlpha = 1;

      // navel
      var navel = g.createRadialGradient(r * 0.18, r * 0.5, r * 0.01, r * 0.18, r * 0.5, r * 0.2);
      navel.addColorStop(0, 'rgba(120,52,2,0.55)');
      navel.addColorStop(0.6, 'rgba(160,74,6,0.2)');
      navel.addColorStop(1, 'rgba(160,74,6,0)');
      cover(g, r, navel);

      cover(g, r, coreShadow(g, r, 0.5));
      cover(g, r, bounce(g, r, 'rgba(255,186,96,ALPHA)', 0.34));
      cover(g, r, sheen(g, r, 0.12));
      g.restore();
      edge(g, r, circleShape, 'rgba(255,200,130,0.32)');
      smooth(g, r, circleShape);
      shadowBehind(g, r, 0.7);

      stem(g, 0, -r * 0.8, r * 0.04, -r * 0.92, 0, -r * 0.88, r * 0.1);
      leaf(g, r * 0.03, -r * 0.88, r * 0.5, -0.38, '#1f6b31', '#5bb04c');
      highlight(g, -r * 0.35, -r * 0.35, r * 0.3, r * 0.15, -0.6, 0.34);
    },

    grapes: function (g, r) {
      castShadow(g, r, 0.66);
      stem(g, 0, -r * 0.46, -r * 0.03, -r * 0.95, r * 0.1, -r * 0.75, r * 0.1);
      leaf(g, r * 0.0, -r * 0.92, r * 0.54, -0.42, '#2d7330', '#72bd54');

      var pts = [[0, -0.52, 0.95], [-0.4, -0.24, 1.04], [0.4, -0.24, 0.98],
                 [-0.21, 0.08, 1.06], [0.21, 0.08, 1.0], [-0.42, 0.4, 0.95],
                 [0.42, 0.4, 1.02], [0, 0.44, 1.08], [0, 0.82, 0.9]];
      pts.forEach(function (p) {
        var cx = p[0] * r;
        var cy = p[1] * r * 0.86;
        var rr = r * 0.31 * p[2];

        // shadow this grape casts on the ones behind it
        g.save();
        g.fillStyle = 'rgba(30,8,48,0.45)';
        g.shadowColor = 'rgba(20,4,36,0.6)';
        g.shadowBlur = rr * 0.5;
        g.beginPath();
        g.arc(cx + rr * 0.1, cy + rr * 0.16, rr * 0.95, 0, Math.PI * 2);
        g.fill();
        g.restore();

        g.save();
        g.translate(cx, cy);
        // filled paths rather than clipped rectangles, so each berry's edge
        // is antialiased against the one behind it
        fillCircle(g, rr, orb(g, rr, '#c79ae8', '#7b3fb8', '#240a44'));
        fillCircle(g, rr, coreShadow(g, rr, 0.62));
        fillCircle(g, rr, bounce(g, rr, 'rgba(190,140,230,ALPHA)', 0.4));
        var dust = g.createRadialGradient(-rr * 0.3, -rr * 0.4, rr * 0.05, 0, 0, rr * 1.1);
        dust.addColorStop(0, 'rgba(226,214,240,0.3)');
        dust.addColorStop(0.7, 'rgba(226,214,240,0.07)');
        dust.addColorStop(1, 'rgba(226,214,240,0)');
        fillCircle(g, rr, dust);
        g.restore();

        highlight(g, cx - rr * 0.34, cy - rr * 0.38, rr * 0.32, rr * 0.17, -0.6, 0.45);
      });
    },

    lemon: function (g, r) {
      function shape(gg, rr) {
        gg.save();
        gg.rotate(-0.42);
        gg.beginPath();
        gg.moveTo(-rr * 0.95, 0);
        gg.bezierCurveTo(-rr * 0.78, -rr * 0.76, rr * 0.78, -rr * 0.76, rr * 0.95, 0);
        gg.bezierCurveTo(rr * 0.78, rr * 0.76, -rr * 0.78, rr * 0.76, -rr * 0.95, 0);
        gg.closePath();
        gg.restore();
      }
      g.save();
      shape(g, r);
      g.clip();
      var skin = g.createRadialGradient(-r * 0.36, -r * 0.4, r * 0.04, 0, 0, r * 1.1);
      skin.addColorStop(0, '#fffde0');
      skin.addColorStop(0.4, '#f7d31b');
      skin.addColorStop(1, '#a87a00');
      cover(g, r, skin);

      // waxy, faintly pitted skin
      g.save();
      g.scale(1, 0.78);
      g.globalAlpha = 0.42;
      speckle(g, r, 120, 0.95, 'rgba(158,114,0,0.3)', 'rgba(255,253,214,0.42)', r * 0.028);
      g.globalAlpha = 1;
      g.restore();

      cover(g, r, coreShadow(g, r, 0.46));
      cover(g, r, bounce(g, r, 'rgba(255,240,150,ALPHA)', 0.36));
      cover(g, r, sheen(g, r, 0.14));
      g.restore();

      // the little nubs at each end
      g.save();
      g.rotate(-0.42);
      [-1, 1].forEach(function (s) {
        var ng = g.createRadialGradient(s * r * 0.82, -r * 0.03, r * 0.01, s * r * 0.84, 0, r * 0.1);
        ng.addColorStop(0, '#fff6b0');
        ng.addColorStop(1, '#c9980a');
        g.fillStyle = ng;
        g.beginPath();
        g.ellipse(s * r * 0.84, 0, r * 0.07, r * 0.05, 0, 0, Math.PI * 2);
        g.fill();
      });
      g.restore();

      edge(g, r, shape, 'rgba(255,248,180,0.34)');
      smooth(g, r, shape);
      shadowBehind(g, r, 0.7);
      highlight(g, -r * 0.3, -r * 0.3, r * 0.36, r * 0.13, -0.45, 0.4);
    },

    strawberry: function (g, r) {
      function shape(gg, rr) {
        gg.beginPath();
        gg.moveTo(0, rr * 0.94);
        gg.bezierCurveTo(-rr * 0.86, rr * 0.3, -rr * 0.9, -rr * 0.6, 0, -rr * 0.52);
        gg.bezierCurveTo(rr * 0.9, -rr * 0.6, rr * 0.86, rr * 0.3, 0, rr * 0.94);
        gg.closePath();
      }
      g.save();
      shape(g, r);
      g.clip();
      cover(g, r, orb(g, r, '#ff8d84', '#df203c', '#79091f'));
      // deeper red towards the tip
      var tip = g.createLinearGradient(0, 0, 0, r);
      tip.addColorStop(0, 'rgba(120,8,28,0)');
      tip.addColorStop(1, 'rgba(120,8,28,0.55)');
      cover(g, r, tip);

      // seeds sunk into dimples
      for (var row = 0; row < 5; row++) {
        var n = row < 2 ? 4 : (row < 4 ? 3 : 2);
        for (var i = 0; i < n; i++) {
          var jitter = Math.sin(row * 3.7 + i * 2.3);
          var sx = (i - (n - 1) / 2) * r * 0.38 * (1 - row * 0.11) + jitter * r * 0.03;
          var sy = -r * 0.32 + row * r * 0.27 + Math.cos(row * 2.1 + i) * r * 0.025;
          var tilt = sx * 0.9 / r;
          g.save();
          g.translate(sx, sy);
          g.rotate(tilt);
          var pit = g.createRadialGradient(0, r * 0.03, r * 0.01, 0, 0, r * 0.1);
          pit.addColorStop(0, 'rgba(96,4,22,0.75)');
          pit.addColorStop(1, 'rgba(96,4,22,0)');
          g.fillStyle = pit;
          g.beginPath();
          g.arc(0, 0, r * 0.1, 0, Math.PI * 2);
          g.fill();
          var sg = g.createLinearGradient(0, -r * 0.06, 0, r * 0.06);
          sg.addColorStop(0, '#fff3c4');
          sg.addColorStop(1, '#c89a3c');
          g.fillStyle = sg;
          g.beginPath();
          g.ellipse(0, 0, r * 0.045, r * 0.07, 0, 0, Math.PI * 2);
          g.fill();
          g.restore();
        }
      }

      cover(g, r, coreShadow(g, r, 0.5));
      cover(g, r, bounce(g, r, 'rgba(255,140,140,ALPHA)', 0.3));
      cover(g, r, sheen(g, r, 0.12));
      g.restore();
      edge(g, r, shape, 'rgba(255,165,155,0.32)');
      smooth(g, r, shape);
      shadowBehind(g, r, 0.6);


      // calyx
      for (var k = 0; k < 6; k++) {
        g.save();
        g.translate(0, -r * 0.46);
        g.rotate((k - 2.5) * 0.46 + Math.sin(k) * 0.05);
        var lg = g.createLinearGradient(0, -r * 0.5, r * 0.1, 0);
        lg.addColorStop(0, '#8ed468');
        lg.addColorStop(0.6, '#4a9b42');
        lg.addColorStop(1, '#1d5b26');
        g.fillStyle = lg;
        g.beginPath();
        g.moveTo(0, r * 0.05);
        g.quadraticCurveTo(-r * 0.13, -r * 0.22, 0, -r * 0.48);
        g.quadraticCurveTo(r * 0.13, -r * 0.22, 0, r * 0.05);
        g.closePath();
        g.fill();
        g.restore();
      }
      stem(g, 0, -r * 0.62, r * 0.04, -r * 0.88, r * 0.1, -r * 0.8, r * 0.09);
      highlight(g, -r * 0.3, -r * 0.14, r * 0.28, r * 0.12, -0.5, 0.3);
    },

    blueberry: function (g, r) {
      g.save();
      circleShape(g, r);
      g.clip();
      cover(g, r, orb(g, r, '#8ba6ef', '#32408f', '#0b1030'));
      cover(g, r, coreShadow(g, r, 0.58));
      cover(g, r, bounce(g, r, 'rgba(120,150,235,ALPHA)', 0.42));

      // waxy bloom, heaviest where the light hits
      var dust = g.createRadialGradient(-r * 0.3, -r * 0.36, r * 0.04, 0, 0, r * 1.05);
      dust.addColorStop(0, 'rgba(206,216,240,0.42)');
      dust.addColorStop(0.65, 'rgba(206,216,240,0.1)');
      dust.addColorStop(1, 'rgba(206,216,240,0)');
      cover(g, r, dust);

      // the crown: a sunken ring with a five-point star
      var well = g.createRadialGradient(r * 0.02, -r * 0.08, r * 0.02, r * 0.02, -r * 0.08, r * 0.3);
      well.addColorStop(0, 'rgba(6,10,30,0.85)');
      well.addColorStop(0.8, 'rgba(6,10,30,0.35)');
      well.addColorStop(1, 'rgba(6,10,30,0)');
      cover(g, r, well);

      g.save();
      g.translate(r * 0.02, -r * 0.08);
      // the dried calyx: five little flaps, not a drawn star
      for (var i = 0; i < 5; i++) {
        var a = i * Math.PI * 2 / 5 - Math.PI / 2 + 0.2;
        g.save();
        g.rotate(a);
        var fg = g.createLinearGradient(0, 0, 0, -r * 0.24);
        fg.addColorStop(0, 'rgba(126,146,205,0.9)');
        fg.addColorStop(1, 'rgba(52,66,122,0.85)');
        g.fillStyle = fg;
        g.beginPath();
        g.moveTo(0, 0);
        g.quadraticCurveTo(-r * 0.08, -r * 0.14, 0, -r * 0.24);
        g.quadraticCurveTo(r * 0.08, -r * 0.14, 0, 0);
        g.closePath();
        g.fill();
        g.restore();
      }
      g.fillStyle = 'rgba(8,11,32,0.95)';
      g.beginPath();
      g.arc(0, 0, r * 0.055, 0, Math.PI * 2);
      g.fill();
      g.restore();
      g.restore();
      edge(g, r, circleShape, 'rgba(150,172,236,0.34)');
      smooth(g, r, circleShape);
      shadowBehind(g, r, 0.64);

      highlight(g, -r * 0.34, -r * 0.34, r * 0.28, r * 0.13, -0.6, 0.3);
    }
  };

  /* ----------------------------------------------------------- sprites */

  function sprite(id, r) {
    var key = id + '|' + Math.round(r * 2);
    if (cache[key]) return cache[key];

    var side = Math.ceil(r * BOX);
    var canvas = document.createElement('canvas');
    canvas.width = Math.ceil(side * SUPERSAMPLE);
    canvas.height = Math.ceil(side * SUPERSAMPLE);
    var g = canvas.getContext('2d');
    g.scale(SUPERSAMPLE, SUPERSAMPLE);
    g.translate(side / 2, side / 2);
    (art[id] || art.apple)(g, r);

    var entry = { canvas: canvas, side: side, half: side / 2 };
    cache[key] = entry;
    return entry;
  }

  return {
    draw: function (ctx, id, x, y, r) {
      var sp = sprite(id, r);
      ctx.drawImage(sp.canvas, x - sp.half, y - sp.half, sp.side, sp.side);
    },

    /* Called when the board is resized - the old sprites are the wrong size. */
    clearCache: function () { cache = {}; },

    /* Used for the burst when a fruit pops, so the bits match the fruit. */
    tint: function (id) {
      return {
        watermelon: '#f04256',
        apple: '#e03127',
        orange: '#f08a1e',
        grapes: '#8348c0',
        lemon: '#f7d31b',
        strawberry: '#df203c',
        blueberry: '#3a4fa3'
      }[id] || '#f2c14e';
    }
  };
})();
