/* 星河花火 · 2027 — 粒子文字烟花（文字 → 采样点 → 粒子聚合成字） */
(function () {
  'use strict';
  var NY = window.NY = window.NY || {};

  var FONT = '"Songti SC", "STSong", "Noto Serif CJK SC", "Source Han Serif SC", "SimSun", "Times New Roman", serif';

  /* 文字粒子的配色（按权重随机）：香槟金为主，点缀玫瑰金与暖白 */
  var TEXT_PAL = [
    [1.0, 0.78, 0.36],
    [1.0, 0.88, 0.60],
    [1.0, 0.96, 0.86],
    [1.0, 0.58, 0.55],
    [1.0, 0.62, 0.24]
  ];
  function pickTextColor(mode) {
    var ws = [0.50, 0.22, 0.07, 0.13, 0.08];
    if (mode === 'finale') { ws[0] *= 1.2; ws[3] *= 1.35; }
    var total = 0, i;
    for (i = 0; i < ws.length; i++) total += ws[i];
    var r = Math.random() * total, acc = 0;
    for (i = 0; i < ws.length; i++) {
      acc += ws[i];
      if (r <= acc) return TEXT_PAL[i];
    }
    return TEXT_PAL[0];
  }

  function clamp01(v) { return v < 0 ? 0 : v > 1 ? 1 : v; }
  function gauss() { return (Math.random() + Math.random() + Math.random() - 1.5) * 1.15; }

  function samplePts(data, w, h, step) {
    var pts = [];
    var row = 0;
    for (var y = 0; y < h; y += step, row++) {
      var off = (row & 1) ? (step >> 1) : 0;
      for (var x = off; x < w; x += step) {
        if (data[(y * w + x) * 4 + 3] > 128) pts.push(x, y);
      }
    }
    return pts;
  }

  function thinFlat(arr, max) {
    var n = arr.length / 2;
    var idx = new Array(n);
    for (var i = 0; i < n; i++) idx[i] = i;
    for (i = n - 1; i > 0; i--) {
      var j = (Math.random() * (i + 1)) | 0;
      var t = idx[i]; idx[i] = idx[j]; idx[j] = t;
    }
    var out = new Array(max * 2);
    for (i = 0; i < max; i++) {
      out[i * 2] = arr[idx[i] * 2];
      out[i * 2 + 1] = arr[idx[i] * 2 + 1];
    }
    return out;
  }

  function TextFireworks() {
    this.items = [];
    this.W = 800;
    this.H = 600;
    this.scale = 1;
    this.onDust = null;
  }

  TextFireworks.prototype.resize = function (W, H, scale) {
    this.W = W;
    this.H = H;
    this.scale = scale;
  };

  TextFireworks.prototype.reset = function () {
    this.items.length = 0;
  };

  TextFireworks.prototype.spawn = function (o) {
    var scale = this.scale;
    var text = String(o.text || '');
    if (!text) return null;

    /* 1) 用离屏 Canvas 把文字画出来，再按像素采样 */
    var mc = document.createElement('canvas').getContext('2d');
    var f0 = 200;
    mc.font = '600 ' + f0 + 'px ' + FONT;
    var tw0 = mc.measureText(text).width || 1;
    var f = Math.max(40, Math.floor(f0 * o.maxWidth / tw0));
    mc.font = '600 ' + f + 'px ' + FONT;
    var tw = mc.measureText(text).width;
    var pad = Math.ceil(f * 0.2);
    var cw = Math.ceil(tw + pad * 2), ch = Math.ceil(f * 1.12 + pad * 2);
    var cv = document.createElement('canvas');
    cv.width = cw;
    cv.height = ch;
    var g = cv.getContext('2d');
    g.font = '600 ' + f + 'px ' + FONT;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ffffff';
    g.fillText(text, cw / 2, ch / 2);
    var data = g.getImageData(0, 0, cw, ch).data;

    var area = this.W * this.H;
    var countMul = area < 520000 ? 0.72 : area < 900000 ? 0.9 : 1;
    var maxCount = Math.round((o.maxCount || 1200) * countMul);
    var pts = samplePts(data, cw, ch, 3);
    var n = pts.length / 2;
    if (n > maxCount) {
      pts = thinFlat(pts, maxCount);
    } else if (n < 260) {
      var p2 = samplePts(data, cw, ch, 2);
      if (p2.length) pts = (p2.length / 2 > maxCount) ? thinFlat(p2, maxCount) : p2;
    }
    n = pts.length / 2;
    if (!n) return null;

    /* 2) 生成粒子：从四周散落点飞向目标字位 */
    var cx = o.cx, cy = o.cy;
    var spreadX = o.spreadX || o.maxWidth * 0.38;
    var spreadY = o.spreadY || o.maxWidth * 0.30;
    var parts = new Array(n);
    for (var i = 0; i < n; i++) {
      var tx = cx + (pts[i * 2] - cw / 2) + (Math.random() - 0.5) * 1.3;
      var ty = cy + (pts[i * 2 + 1] - ch / 2) + (Math.random() - 0.5) * 1.3;
      var col = pickTextColor(o.mode);
      var j = (Math.random() - 0.5) * 0.08;
      parts[i] = {
        tx: tx, ty: ty,
        sx: cx + gauss() * spreadX, sy: cy + gauss() * spreadY,
        delay: Math.random() * 0.24, ph: Math.random() * 6.28,
        size: (2.2 + Math.random() * 1.2) * Math.max(scale, 0.7),
        r: clamp01(col[0] + j), g: clamp01(col[1] + j * 0.8), b: clamp01(col[2] + j * 0.5),
        twF: 1.5 + Math.random() * 3.4, twP: Math.random() * 6.28,
        dvx: (Math.random() - 0.5) * 60, dvy: -(10 + Math.random() * 46)
      };
    }
    var it = {
      particles: parts, t: 0,
      formDur: o.formDur || 1.5, hold: o.hold || 1.6, disperse: o.disperse || 1.1,
      dustAcc: 0
    };
    it.total = 0.24 + it.formDur + it.hold + it.disperse;
    this.items.push(it);
    return it;
  };

  TextFireworks.prototype.update = function (dt, time) {
    for (var i = this.items.length - 1; i >= 0; i--) {
      var it = this.items[i];
      it.t += dt;
      var holdStart = 0.24 + it.formDur;
      if (it.t > holdStart + 0.25 && it.t < holdStart + it.hold) {
        it.dustAcc += dt * 15;
        while (it.dustAcc >= 1) {
          it.dustAcc -= 1;
          if (this.onDust) {
            var p = it.particles[(Math.random() * it.particles.length) | 0];
            this.onDust(p.tx, p.ty);
          }
        }
      }
      if (it.t >= it.total) this.items.splice(i, 1);
    }
  };

  TextFireworks.prototype.render = function (engine, time, step) {
    /* 静止粒子会被拖尾缓冲反复叠加，若每帧用满亮度会饱和成白色；
       乘以 step 后，稳态亮度≈(0.7~1.0)×原色，文字能保持金 / 玫瑰色 */
    if (!(step > 0.01)) step = 0.1;
    var holdGain = step * 2.5;
    for (var i = 0; i < this.items.length; i++) {
      var it = this.items[i], ps = it.particles, t = it.t;
      var fd = it.formDur, hs = fd + it.hold, disp = it.disperse;
      for (var j = 0; j < ps.length; j++) {
        var p = ps[j];
        var tl = t - p.delay;
        if (tl < 0) continue;
        var x, y, a, size = p.size;
        var tw = 0.72 + 0.28 * Math.sin(p.twP + tl * p.twF);
        if (tl < fd) {
          var u = tl / fd;
          var e = 1 - Math.pow(1 - u, 3);
          x = p.sx + (p.tx - p.sx) * e;
          y = p.sy + (p.ty - p.sy) * e;
          var sw = Math.sin(u * 6.283 + p.ph) * (1 - u) * 9 * this.scale;
          x -= sw * 0.7;
          y += sw * 0.5;
          a = Math.min(1, tl / 0.09) * ((1 - e) * 0.92 + e * tw * holdGain);
        } else if (tl < hs) {
          x = p.tx + Math.sin(time * 1.4 + p.ph) * 0.7;
          y = p.ty + Math.cos(time * 1.2 + p.ph * 1.7) * 0.7;
          a = tw * holdGain;
          size = p.size * (0.92 + 0.16 * (tw - 0.72) / 0.28);
        } else {
          var td = tl - hs;
          var u2 = td / disp;
          if (u2 >= 1) continue;
          x = p.tx + p.dvx * td + Math.sin(td * 2.2 + p.ph) * 5;
          y = p.ty + p.dvy * td - 16 * td * td;
          a = Math.pow(1 - u2, 1.5) * 0.95;
        }
        if (a > 0.004) engine.sprite(x, y, size, p.r, p.g, p.b, a);
      }
    }
  };

  NY.TextFireworks = TextFireworks;
})();
