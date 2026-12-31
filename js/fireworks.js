/* 星河花火 · 2027 — 粒子、火箭与各种花型 */
(function () {
  'use strict';
  var NY = window.NY = window.NY || {};

  function rnd(a, b) { return a + Math.random() * (b - a); }
  function pick(arr) { return arr[(Math.random() * arr.length) | 0]; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  var PALETTES = {
    gold:  [[1.0, 0.80, 0.42], [1.0, 0.90, 0.62], [1.0, 0.68, 0.28], [1.0, 0.95, 0.80]],
    rose:  [[1.0, 0.58, 0.60], [1.0, 0.72, 0.68], [1.0, 0.45, 0.52], [1.0, 0.86, 0.80]],
    lilac: [[0.76, 0.68, 1.0], [0.88, 0.82, 1.0], [0.58, 0.50, 0.98], [0.94, 0.90, 1.0]],
    cyan:  [[0.52, 0.88, 1.0], [0.72, 0.94, 1.0], [0.36, 0.74, 0.95], [0.88, 0.97, 1.0]],
    white: [[1.0, 0.95, 0.85], [1.0, 1.0, 1.0], [0.85, 0.90, 1.0], [1.0, 0.88, 0.66]]
  };
  var INNER = { gold: 'rose', rose: 'gold', lilac: 'cyan', cyan: 'gold', white: 'rose' };
  NY.PALETTES = PALETTES;

  function jitter(c) {
    var k = (Math.random() - 0.5) * 0.16;
    return [clamp(c[0] + k, 0, 1), clamp(c[1] + k * 0.8, 0, 1), clamp(c[2] + k * 0.5, 0, 1)];
  }
  function dir3() {
    var z = Math.random() * 2 - 1;
    var a = Math.random() * Math.PI * 2;
    var r = Math.sqrt(Math.max(0, 1 - z * z));
    return [r * Math.cos(a), r * Math.sin(a), z];
  }
  function cross(a, b) { return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]]; }
  function norm3(a) {
    var l = Math.sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2]) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  }

  function Fireworks() {
    this.W = 800;
    this.H = 600;
    this.U = 600;
    this.scale = 1;
    this.density = 1;
    this.particles = [];
    this.rockets = [];
    this.onLaunch = null;
    this.onBurst = null;
    this.flashCb = null;
  }

  Fireworks.prototype.resize = function (W, H, density) {
    this.W = W;
    this.H = H;
    this.U = Math.min(W, H);
    this.scale = clamp(this.U / 800, 0.62, 1.12);
    this.density = density || 1;
  };

  Fireworks.prototype.reset = function () {
    this.particles.length = 0;
    this.rockets.length = 0;
  };

  Fireworks.prototype._p = function (o) {
    if (o.px === undefined) { o.px = o.x; o.py = o.y; }
    this.particles.push(o);
    return o;
  };

  /* 发射一枚火箭，飞向屏幕像素坐标 (tx, ty) */
  Fireworks.prototype.launchTo = function (tx, ty, opts) {
    opts = opts || {};
    var W = this.W, H = this.H;
    var x0 = tx + (Math.random() - 0.5) * W * 0.12;
    x0 = clamp(x0, W * 0.04, W * 0.96);
    var y0 = H + 14;
    var dist = Math.sqrt((tx - x0) * (tx - x0) + (y0 - ty) * (y0 - ty));
    var dur = clamp(0.32 + dist / (H * 1.05), 0.5, 1.2);
    var r = {
      x0: x0, y0: y0, x1: tx, y1: ty, t: 0, dur: dur, opts: opts,
      x: x0, y: y0, px: x0, py: y0, trailAcc: 0, phase: Math.random() * 6.28
    };
    this.rockets.push(r);
    if (this.onLaunch) this.onLaunch(r, opts);
    return r;
  };

  Fireworks.prototype.update = function (dt, time) {
    var W = this.W, H = this.H, sc = this.scale;
    var i, j;

    /* 火箭 */
    for (i = this.rockets.length - 1; i >= 0; i--) {
      var r = this.rockets[i];
      r.t += dt;
      var u = Math.min(1, r.t / r.dur);
      var e = 1 - Math.pow(1 - u, 2.3);
      var px = r.x0 + (r.x1 - r.x0) * e + Math.sin(r.t * 16 + r.phase) * 2.2 * (1 - u);
      var py = r.y0 + (r.y1 - r.y0) * e;
      r.px = r.x;
      r.py = r.y;
      r.x = px;
      r.y = py;
      /* 沿本帧走过的线段均匀撒出细小火星，避免低速帧率下出现断点 */
      r.trailAcc += dt;
      var stepT = 0.02;
      if (r.trailAcc >= stepT) {
        var num = Math.floor(r.trailAcc / stepT);
        r.trailAcc -= num * stepT;
        if (num > 4) num = 4;
        for (var k = 1; k <= num; k++) {
          var f = k / num;
          var ex = r.px + (px - r.px) * f;
          var ey = r.py + (py - r.py) * f;
          this._p({
            kind: 0, x: ex + (Math.random() - 0.5) * 2, y: ey + Math.random() * 2,
            vx: (Math.random() - 0.5) * 12, vy: 10 + Math.random() * 20,
            life: 0, max: 0.28 + Math.random() * 0.30,
            size: (1.1 + Math.random() * 0.7) * sc,
            r: 1.0, g: 0.78 + Math.random() * 0.12, b: 0.42 + Math.random() * 0.16,
            drag: 1.5, grav: 36, twAmp: 0.75, twFreq: 22 + Math.random() * 18,
            twPhase: Math.random() * 6.28, fadeIn: 0.02, tail: 1.0, alpha: 0.75
          });
        }
      }
      if (u >= 1) {
        this.rockets.splice(i, 1);
        this.burst(px, py, r.opts);
      }
    }

    /* 粒子 */
    var ps = this.particles;
    for (j = ps.length - 1; j >= 0; j--) {
      var p = ps[j];
      p.life += dt;
      if (p.life >= p.max) {
        ps[j] = ps[ps.length - 1];
        ps.pop();
        continue;
      }
      p.px = p.x;
      p.py = p.y;
      var d = Math.exp(-p.drag * dt);
      p.vx *= d;
      p.vy = p.vy * d + p.grav * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  };

  Fireworks.prototype.render = function (engine, time) {
    var ps = this.particles, sc = this.scale;
    var i, j;

    /* 火箭头（沿本帧轨迹补几段，保证拖尾连续） */
    for (i = 0; i < this.rockets.length; i++) {
      var r = this.rockets[i];
      var tw = 0.8 + 0.2 * Math.sin(time * 40 + r.phase);
      var rx = r.x - r.px, ry = r.y - r.py;
      var rdist = Math.sqrt(rx * rx + ry * ry);
      var headSize = 4.6 * sc;
      var steps = Math.min(10, Math.max(1, Math.ceil(rdist / Math.max(1.5, headSize * 0.7))));
      for (var k = 1; k <= steps; k++) {
        var f = k / steps;
        engine.sprite(r.px + rx * f, r.py + ry * f, headSize, 1.0, 0.86, 0.60, (0.25 + 0.65 * f) * tw);
      }
      engine.sprite(r.x, r.y, 11 * sc, 1.0, 0.80, 0.50, 0.15 * tw);
      engine.sprite(r.x, r.y, 5.2 * sc, 1.0, 0.92, 0.72, tw);
      engine.sprite(r.x, r.y, 2.4 * sc, 1.0, 1.0, 1.0, 0.85 * tw);
    }

    for (j = 0; j < ps.length; j++) {
      var p = ps[j];
      var t = p.life / p.max;
      var a;
      if (p.kind === 1) {
        a = (1 - t) * (1 - t);
      } else {
        var fi = p.fadeIn ? Math.min(1, p.life / p.fadeIn) : 1;
        var fo = Math.pow(1 - t, p.tail || 1.15);
        a = fi * fo * (p.alpha == null ? 1 : p.alpha);
        if (p.twAmp) {
          a *= 1 - p.twAmp + p.twAmp * (0.5 + 0.5 * Math.sin(p.twPhase + p.life * p.twFreq));
        }
      }
      if (a <= 0.004) continue;

      var dx = p.x - p.px, dy = p.y - p.py;
      var dist = Math.sqrt(dx * dx + dy * dy);
      var steps = Math.min(3, 1 + Math.floor(dist / Math.max(1.5, p.size * 1.1)));
      if (steps === 1) {
        engine.sprite(p.x, p.y, p.size, p.r, p.g, p.b, a);
      } else {
        for (var k = 1; k <= steps; k++) {
          var f = k / steps;
          engine.sprite(p.px + dx * f, p.py + dy * f, p.size, p.r, p.g, p.b, a * (0.45 + 0.55 * f));
        }
      }
    }
  };

  /* 随机挑一种互动花型 */
  Fireworks.prototype.randomOpts = function () {
    var r = Math.random();
    var type = r < 0.30 ? 'peony' : r < 0.50 ? 'chrysanthemum' : r < 0.66 ? 'ring' : r < 0.86 ? 'glitter' : 'willow';
    var pal = pick(['gold', 'rose', 'gold', 'lilac', 'cyan', 'white', 'rose']);
    return { type: type, palette: pal, size: rnd(0.82, 1.05) };
  };

  /* 绽放 */
  Fireworks.prototype.burst = function (x, y, opts) {
    opts = opts || {};
    var type = opts.type || 'peony';
    var sizeMul = opts.size || 1;
    var sc = this.scale, U = this.U;
    var baseR = clamp(U * 0.235, 84, 250) * sizeMul;
    var palName = opts.palette || 'gold';
    var pal = PALETTES[palName] || PALETTES.gold;
    var density = this.density * (opts.density || 1);
    var self = this;

    /* 中心闪光 */
    this._p({
      kind: 1, x: x, y: y, px: x, py: y, vx: 0, vy: 0, life: 0, max: 0.17,
      size: Math.max(26, baseR * 0.52), r: 1.0, g: 0.94, b: 0.80, drag: 0, grav: 0
    });
    if (this.flashCb) this.flashCb(clamp(0.035 * sizeMul * (opts.big ? 1.5 : 1), 0.02, 0.09));

    function add(vx, vy, o) {
      self.particles.push({
        kind: 0,
        x: x + (o.ox || 0) + (Math.random() - 0.5) * 2,
        y: y + (o.oy || 0) + (Math.random() - 0.5) * 2,
        vx: vx, vy: vy, life: 0, max: o.life, size: o.size,
        r: o.c[0], g: o.c[1], b: o.c[2],
        drag: o.drag, grav: o.grav,
        twAmp: o.twAmp || 0, twFreq: o.twFreq || 0, twPhase: Math.random() * 6.28,
        tail: o.tail || 1.15, alpha: o.alpha == null ? 1 : o.alpha, fadeIn: 0.03
      });
    }

    function shellPeony(palette, count, radius, o) {
      o = o || {};
      var drag = o.drag || 1.55;
      var grav = o.grav == null ? 68 : o.grav;
      var speedK = o.speedK || 2.15;
      var n = Math.round(count * density);
      for (var i = 0; i < n; i++) {
        var d = dir3();
        var depth = d[2] * 0.5 + 0.5;
        var sp = radius * speedK * rnd(0.86, 1.05) * (0.86 + 0.14 * depth);
        var c = jitter(pick(palette));
        if (Math.random() < 0.08) c = [1, 0.97, 0.9];
        add(d[0] * sp, d[1] * sp, {
          drag: drag, grav: grav, life: rnd(0.95, 1.5) * (o.lifeK || 1),
          size: rnd(2.3, 3.4) * sc * (0.8 + 0.32 * depth),
          c: c, twAmp: 0.22, twFreq: rnd(3, 7), tail: o.tail || 1.1
        });
      }
    }

    function shellWillow(palette, count, radius) {
      var n = Math.round(count * density);
      for (var i = 0; i < n; i++) {
        var d = dir3();
        var depth = d[2] * 0.5 + 0.5;
        var sp = radius * 2.3 * rnd(0.78, 1.02) * (0.88 + 0.12 * depth);
        var c = jitter(pick(palette));
        add(d[0] * sp, d[1] * sp, {
          drag: 1.8, grav: 30, life: rnd(2.2, 3.3),
          size: rnd(2.2, 3.1) * sc, c: c, twAmp: 0.35, twFreq: rnd(2, 5), tail: 1.35, alpha: 0.95
        });
      }
    }

    function shellRing(palette, count, radius, o) {
      o = o || {};
      var n = Math.max(24, Math.round(count * density));
      var nz = dir3();
      var ax = Math.abs(nz[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      var u = norm3(cross(nz, ax));
      var v = cross(nz, u);
      var drag = 1.45;
      var grav = o.grav == null ? 55 : o.grav;
      /* 让环的一小段断开，更像真烟花 */
      var gap = Math.random() * Math.PI * 2;
      var gapW = 0.22;
      for (var i = 0; i < n; i++) {
        var ang = (i / n) * Math.PI * 2;
        var da = Math.abs(((ang - gap + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        if (da < gapW && Math.random() < 0.85) continue;
        var aa = ang + rnd(-0.03, 0.03);
        var ca = Math.cos(aa), sa = Math.sin(aa);
        var dx = u[0] * ca + v[0] * sa;
        var dy = u[1] * ca + v[1] * sa;
        var dz = u[2] * ca + v[2] * sa;
        var depth = dz * 0.5 + 0.5;
        var sp = radius * 2.2 * rnd(0.97, 1.03) * (0.9 + 0.1 * depth);
        var c = jitter(pick(palette));
        if (Math.random() < 0.1) c = [1, 0.97, 0.9];
        add(dx * sp, dy * sp, {
          drag: drag, grav: grav, life: rnd(1.1, 1.65),
          size: rnd(2.3, 3.1) * sc * (0.8 + 0.3 * depth),
          c: c, twAmp: 0.3, twFreq: rnd(3, 8), tail: 1.15
        });
      }
      var g = Math.round((o.glitter == null ? 34 : o.glitter) * density);
      for (i = 0; i < g; i++) {
        var dd = dir3();
        var s2 = radius * rnd(0.45, 0.95);
        add(dd[0] * s2, dd[1] * s2, {
          drag: 2.3, grav: 42, life: rnd(0.5, 1.05),
          size: rnd(1.4, 2.2) * sc, c: jitter(pick(palette)),
          twAmp: 0.9, twFreq: rnd(24, 44), tail: 1.2
        });
      }
    }

    function shellGlitter(palette, count, radius) {
      var n = Math.round(count * density);
      for (var i = 0; i < n; i++) {
        var d = dir3();
        var sp = radius * rnd(0.85, 1.45);
        add(d[0] * sp, d[1] * sp, {
          drag: 2.3, grav: 46, life: rnd(0.55, 1.15),
          size: rnd(1.3, 2.3) * sc, c: jitter(pick(palette)),
          twAmp: 0.9, twFreq: rnd(24, 46), tail: 1.15
        });
      }
      shellPeony(PALETTES.white, 16 * sizeMul, radius * 0.5, { lifeK: 0.7, tail: 1.0 });
    }

    function shellHeart(palette, count, radius) {
      var n = Math.round(count * density);
      var drag = 1.5, grav = 52, life = 2.4;
      var eff = (1 - Math.exp(-drag * life)) / drag;
      var K = radius * 1.1 / eff;
      for (var i = 0; i < n; i++) {
        var t = (i / n) * Math.PI * 2 + rnd(-0.025, 0.025);
        var s = Math.sin(t);
        var hx = s * s * s;
        var hy = -(13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
        var k = K * rnd(0.94, 1.04);
        var c = jitter(pick(palette));
        if (Math.random() < 0.18) c = jitter(pick(PALETTES.gold));
        add(hx * k, hy * k, {
          drag: drag, grav: grav, life: life * rnd(0.9, 1.08),
          size: rnd(2.3, 3.2) * sc, c: c, twAmp: 0.25, twFreq: rnd(2.5, 6),
          tail: 1.05, oy: -0.41 * radius
        });
      }
      var g = Math.round(26 * density);
      for (i = 0; i < g; i++) {
        var d = dir3();
        var sp = radius * rnd(0.4, 0.9);
        add(d[0] * sp, d[1] * sp, {
          drag: 2.3, grav: 40, life: rnd(0.5, 1.0),
          size: rnd(1.4, 2.2) * sc, c: jitter(pick(PALETTES.white)),
          twAmp: 0.9, twFreq: rnd(22, 42), tail: 1.2
        });
      }
    }

    if (type === 'peony') {
      shellPeony(pal, 140 * sizeMul, baseR);
    } else if (type === 'chrysanthemum') {
      shellPeony(pal, 108 * sizeMul, baseR, { drag: 1.7, tail: 1.22, lifeK: 1.15 });
      shellPeony(PALETTES[opts.innerPalette || INNER[palName] || 'rose'], 56 * sizeMul, baseR * 0.42, { drag: 1.7, tail: 1.15 });
    } else if (type === 'willow') {
      shellWillow(palName === 'gold' ? PALETTES.gold : pal, 92 * sizeMul, baseR);
    } else if (type === 'ring') {
      shellRing(pal, 96 * sizeMul, baseR);
    } else if (type === 'glitter') {
      shellGlitter(pal, 120 * sizeMul, baseR);
    } else if (type === 'heart') {
      shellHeart(pal, 165 * sizeMul, baseR);
    } else {
      shellPeony(pal, 140 * sizeMul, baseR);
    }

    if (this.onBurst) this.onBurst(opts, x, y);
  };

  /* 扩散光环（倒数 / 文字烟花开场用） */
  Fireworks.prototype.ringPulse = function (x, y, radius, opts) {
    opts = opts || {};
    var sc = this.scale;
    var n = Math.max(46, Math.round(96 * this.density));
    var pal = PALETTES[opts.palette || 'gold'] || PALETTES.gold;
    var life = opts.life || 0.8;
    var drag = 2.2;
    var k = drag / (1 - Math.exp(-drag * life)) / 0.92;
    var v0 = radius * k;
    for (var i = 0; i < n; i++) {
      var a = (i / n) * Math.PI * 2;
      var col = jitter(pal[i % pal.length]);
      this._p({
        kind: 0, x: x + Math.cos(a) * 3, y: y + Math.sin(a) * 3,
        vx: Math.cos(a) * v0, vy: Math.sin(a) * v0,
        life: 0, max: life, size: (2.0 + Math.random()) * sc,
        r: col[0], g: col[1], b: col[2], drag: drag, grav: 0,
        twAmp: 0.35, twFreq: 9, twPhase: Math.random() * 6.28,
        tail: 1.4, alpha: 0.75, fadeIn: 0.03
      });
    }
    this._p({
      kind: 1, x: x, y: y, px: x, py: y, vx: 0, vy: 0, life: 0, max: 0.22,
      size: Math.max(30, radius * 0.45) * sc, r: 1, g: 0.9, b: 0.7, drag: 0, grav: 0
    });
    if (this.flashCb) this.flashCb(0.03);
  };

  NY.Fireworks = Fireworks;
})();
