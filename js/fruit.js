/* Melon Madness - fruit artwork.
 * Every fruit is drawn with canvas paths and gradients, so the game ships
 * as plain text files with no images to load.
 * Each draw function fills a circle of radius r centred on (x, y). */

var FruitArt = (function () {

  function radial(ctx, x, y, r, inner, outer) {
    var g = ctx.createRadialGradient(x - r * 0.32, y - r * 0.36, r * 0.08, x, y, r * 1.05);
    g.addColorStop(0, inner);
    g.addColorStop(1, outer);
    return g;
  }

  function shine(ctx, x, y, r) {
    ctx.save();
    ctx.globalAlpha = 0.33;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.ellipse(x - r * 0.33, y - r * 0.4, r * 0.22, r * 0.13, -0.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  function leaf(ctx, x, y, size, angle, color) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(size * 0.55, -size * 0.52, size, 0);
    ctx.quadraticCurveTo(size * 0.55, size * 0.3, 0, 0);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
    ctx.restore();
  }

  var art = {

    /* A slice: green rind, pale pith, red flesh, five seeds. */
    watermelon: function (ctx, x, y, r) {
      ctx.save();
      ctx.translate(x, y + r * 0.34);
      function dome(radius, fill) {
        ctx.beginPath();
        ctx.arc(0, 0, radius, Math.PI, 0);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }
      dome(r * 0.98, '#2f7d32');
      dome(r * 0.86, '#eaf6e0');
      var flesh = ctx.createLinearGradient(0, -r, 0, 0);
      flesh.addColorStop(0, '#ff7183');
      flesh.addColorStop(1, '#d92b46');
      dome(r * 0.76, flesh);
      ctx.fillStyle = '#2b1b14';
      var seeds = [[-0.42, -0.24], [0, -0.44], [0.42, -0.24], [-0.19, -0.11], [0.19, -0.11]];
      seeds.forEach(function (s) {
        ctx.save();
        ctx.translate(s[0] * r, s[1] * r);
        ctx.rotate(s[0] * 0.7);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.07, r * 0.11, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      ctx.restore();
    },

    apple: function (ctx, x, y, r) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y - r * 0.5);
      ctx.bezierCurveTo(x - r * 0.42, y - r * 1.0, x - r * 1.1, y - r * 0.22, x - r * 0.82, y + r * 0.42);
      ctx.bezierCurveTo(x - r * 0.58, y + r * 1.02, x - r * 0.2, y + r * 0.84, x, y + r * 0.7);
      ctx.bezierCurveTo(x + r * 0.2, y + r * 0.84, x + r * 0.58, y + r * 1.02, x + r * 0.82, y + r * 0.42);
      ctx.bezierCurveTo(x + r * 1.1, y - r * 0.22, x + r * 0.42, y - r * 1.0, x, y - r * 0.5);
      ctx.closePath();
      ctx.fillStyle = radial(ctx, x, y, r, '#ff6f5e', '#b91f2d');
      ctx.fill();
      ctx.strokeStyle = '#6b4423';
      ctx.lineWidth = Math.max(2, r * 0.1);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y - r * 0.55);
      ctx.quadraticCurveTo(x + r * 0.08, y - r * 0.92, x + r * 0.26, y - r * 0.98);
      ctx.stroke();
      leaf(ctx, x + r * 0.12, y - r * 0.8, r * 0.52, -0.5, '#3f9d4a');
      shine(ctx, x, y, r);
      ctx.restore();
    },

    orange: function (ctx, x, y, r) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r * 0.9, 0, Math.PI * 2);
      ctx.fillStyle = radial(ctx, x, y, r, '#ffbe52', '#e2701a');
      ctx.fill();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = '#7d3500';
      for (var i = 0; i < 16; i++) {
        var a = i * 2.39996;
        var rr = r * 0.76 * Math.sqrt(i / 16);
        ctx.beginPath();
        ctx.arc(x + Math.cos(a) * rr, y + Math.sin(a) * rr, r * 0.045, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      leaf(ctx, x + r * 0.06, y - r * 0.82, r * 0.46, -0.35, '#2e8b45');
      shine(ctx, x, y, r);
      ctx.restore();
    },

    grapes: function (ctx, x, y, r) {
      ctx.save();
      ctx.strokeStyle = '#6b4423';
      ctx.lineWidth = Math.max(2, r * 0.09);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, y - r * 0.5);
      ctx.lineTo(x, y - r * 0.92);
      ctx.stroke();
      leaf(ctx, x + r * 0.04, y - r * 0.92, r * 0.5, -0.4, '#4a9b3c');
      var pts = [[0, -0.5], [-0.4, -0.22], [0.4, -0.22], [-0.2, 0.1], [0.2, 0.1],
                 [-0.42, 0.42], [0.42, 0.42], [0, 0.46], [0, 0.84]];
      pts.forEach(function (p) {
        var cx = x + p[0] * r;
        var cy = y + p[1] * r * 0.84;
        var rr = r * 0.3;
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fillStyle = radial(ctx, cx, cy, rr, '#a877dd', '#56268c');
        ctx.fill();
        ctx.save();
        ctx.globalAlpha = 0.28;
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(cx - rr * 0.3, cy - rr * 0.33, rr * 0.26, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      });
      ctx.restore();
    },

    lemon: function (ctx, x, y, r) {
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(-0.42);
      ctx.beginPath();
      ctx.moveTo(-r * 0.94, 0);
      ctx.bezierCurveTo(-r * 0.78, -r * 0.74, r * 0.78, -r * 0.74, r * 0.94, 0);
      ctx.bezierCurveTo(r * 0.78, r * 0.74, -r * 0.78, r * 0.74, -r * 0.94, 0);
      ctx.closePath();
      var g = ctx.createLinearGradient(-r, -r * 0.7, r, r * 0.7);
      g.addColorStop(0, '#fff5a8');
      g.addColorStop(1, '#e3ac00');
      ctx.fillStyle = g;
      ctx.fill();
      ctx.fillStyle = '#d19c00';
      [-1, 1].forEach(function (s) {
        ctx.beginPath();
        ctx.ellipse(s * r * 0.94, 0, r * 0.1, r * 0.07, 0, 0, Math.PI * 2);
        ctx.fill();
      });
      ctx.restore();
      shine(ctx, x, y, r * 0.88);
    },

    strawberry: function (ctx, x, y, r) {
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(x, y + r * 0.92);
      ctx.bezierCurveTo(x - r * 0.84, y + r * 0.34, x - r * 0.88, y - r * 0.58, x, y - r * 0.5);
      ctx.bezierCurveTo(x + r * 0.88, y - r * 0.58, x + r * 0.84, y + r * 0.34, x, y + r * 0.92);
      ctx.closePath();
      ctx.fillStyle = radial(ctx, x, y, r, '#ff7183', '#c41e3c');
      ctx.fill();
      ctx.fillStyle = '#ffe9a8';
      for (var row = 0; row < 4; row++) {
        var n = row < 2 ? 3 : 2;
        for (var i = 0; i < n; i++) {
          var sx = (i - (n - 1) / 2) * r * 0.42 * (1 - row * 0.1);
          var sy = y - r * 0.26 + row * r * 0.3;
          ctx.beginPath();
          ctx.ellipse(x + sx, sy, r * 0.055, r * 0.085, 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.fillStyle = '#3f9d4a';
      for (var k = 0; k < 5; k++) {
        ctx.save();
        ctx.translate(x, y - r * 0.46);
        ctx.rotate((k - 2) * 0.52);
        ctx.beginPath();
        ctx.ellipse(0, -r * 0.2, r * 0.13, r * 0.3, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    },

    blueberry: function (ctx, x, y, r) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(x, y, r * 0.85, 0, Math.PI * 2);
      ctx.fillStyle = radial(ctx, x, y, r, '#7b9ae8', '#1d2a63');
      ctx.fill();
      ctx.fillStyle = '#16224f';
      ctx.beginPath();
      ctx.arc(x, y - r * 0.08, r * 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#93a9ec';
      ctx.lineWidth = Math.max(1.5, r * 0.07);
      ctx.lineCap = 'round';
      for (var i = 0; i < 5; i++) {
        var a = i * Math.PI * 2 / 5 - Math.PI / 2;
        ctx.beginPath();
        ctx.moveTo(x, y - r * 0.08);
        ctx.lineTo(x + Math.cos(a) * r * 0.29, y - r * 0.08 + Math.sin(a) * r * 0.29);
        ctx.stroke();
      }
      shine(ctx, x, y, r * 0.88);
      ctx.restore();
    }
  };

  return {
    draw: function (ctx, id, x, y, r) {
      (art[id] || art.apple)(ctx, x, y, r);
    },
    /* Used for the pop burst, so the particles match the fruit. */
    tint: function (id) {
      return {
        watermelon: '#e8536a',
        apple: '#d8303c',
        orange: '#f08a1e',
        grapes: '#8a54c8',
        lemon: '#f0c419',
        strawberry: '#e0334f',
        blueberry: '#4f6ed0'
      }[id] || '#f2c14e';
    }
  };
})();
