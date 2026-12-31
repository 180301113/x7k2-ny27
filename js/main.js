/* 星河花火 · 2027 — 编排、交互与 DOM */
(function () {
  'use strict';
  var NY = window.NY || {};
  var CFG = window.NY_CONFIG || {};
  var $ = function (id) { return document.getElementById(id); };

  /* 调试参数（不影响正常使用）：?renderer=2d  ?seek=秒  ?noAdapt=1  ?density=0.8 */
  var params = {};
  try {
    location.search.replace(/[?&]([^=&]+)=?([^&]*)/g, function (m, k, v) {
      params[decodeURIComponent(k)] = decodeURIComponent(v || '');
    });
  } catch (e) {}

  var canvas = $('stage');
  var gate = $('gate'), countEl = $('countdown'), countNum = $('countNum');
  var card = $('card'), soundBtn = $('soundBtn'), replayBtn = $('replayBtn');

  var audio = new NY.AudioKit();
  var fw = new NY.Fireworks();
  var textFw = new NY.TextFireworks();

  var W = window.innerWidth || 390;
  var H = window.innerHeight || 844;
  var engine = null;
  var state = 'gate';           /* gate | show */
  var showT = 0, cues = [], cueIdx = 0, cardShown = false;
  var time = 0, lastNow = 0, paused = false;
  var ambientTimer = 1.8, shootTimer = 3.5;
  var quality = 1, frameAcc = 0, frameCount = 0, badStreak = 0, goodStreak = 0;
  var noAdapt = params.noAdapt === '1' || params.seek != null;
  var soundOn = CFG.sound !== false;
  var holdTimer = null, holdX = 0, holdY = 0;
  var YEAR = String(CFG.year || '2027');

  try {
    var ls = localStorage.getItem('ny_sound');
    if (ls === '0') soundOn = false;
    else if (ls === '1') soundOn = true;
  } catch (e) {}

  /* ---------------- 配置 → 页面 ---------------- */

  function applyConfig() {
    var yEls = document.querySelectorAll('.js-year');
    for (var i = 0; i < yEls.length; i++) yEls[i].textContent = YEAR;
    document.title = '新年快乐 · ' + YEAR;

    var to = String(CFG.to || '').trim();
    var from = String(CFG.from || '').trim();
    var msg = (CFG.message && CFG.message.length) ? CFG.message : ['新岁将至，愿你平安喜乐，', '万事胜意，所愿皆所得。'];
    var toEl = $('cardTo'), fromEl = $('cardFrom'), msgEl = $('cardMsg');

    if (to) { toEl.textContent = '致 ' + to; toEl.hidden = false; } else { toEl.hidden = true; }
    msgEl.innerHTML = '';
    for (i = 0; i < msg.length; i++) {
      var p = document.createElement('p');
      p.className = 'rv';
      p.textContent = msg[i];
      msgEl.appendChild(p);
    }
    if (from) { fromEl.textContent = '—— ' + from; fromEl.hidden = false; } else { fromEl.hidden = true; }

    /* 依次浮现的延迟 */
    var d = 0.15;
    function setD(el) { el.style.setProperty('--d', d.toFixed(2) + 's'); d += 0.34; }
    setD(card.querySelector('.card-orn'));
    if (to) setD(toEl);
    if (d < 0.72) d = 0.72;
    var lines = msgEl.children;
    for (i = 0; i < lines.length; i++) setD(lines[i]);
    var after = d + 0.15;
    if (from) { d = after; setD(fromEl); after = d + 0.32; }
    d = after;
    setD(replayBtn);
  }

  function syncSoundUI() {
    soundBtn.classList.toggle('muted', !soundOn);
    soundBtn.setAttribute('aria-pressed', soundOn ? 'true' : 'false');
  }

  /* ---------------- 加密的个人祝福（密钥在分享链接的 ?k= 参数里） ---------------- */

  function b64ToBytes(b64) {
    var bin = atob(b64), n = bin.length, u8 = new Uint8Array(n);
    for (var i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
    return u8;
  }

  function getLinkKey() {
    var m = /[?&]k=([^&#]*)/.exec(location.search);
    if (!m) return '';
    try { return decodeURIComponent(m[1]); } catch (e) { return m[1]; }
  }

  /* 链接里带 k、且页面里有密文时尝试解密；没有密钥 / 密钥不对 / 环境不支持都静默回退到公开默认配置 */
  function loadPrivateConfig() {
    return new Promise(function (resolve) {
      var enc = window.NY_PRIVATE;
      var key = getLinkKey();
      var c = window.crypto;
      if (!enc || !key || !c || !c.subtle || typeof TextEncoder === 'undefined' || typeof TextDecoder === 'undefined') {
        resolve(null);
        return;
      }
      try {
        c.subtle.importKey('raw', new TextEncoder().encode(key), 'PBKDF2', false, ['deriveKey']).then(function (base) {
          return c.subtle.deriveKey(
            { name: 'PBKDF2', salt: b64ToBytes(enc.salt), iterations: enc.iter || 120000, hash: 'SHA-256' },
            base, { name: 'AES-GCM', length: 256 }, false, ['decrypt']
          );
        }).then(function (aes) {
          return c.subtle.decrypt({ name: 'AES-GCM', iv: b64ToBytes(enc.iv) }, aes, b64ToBytes(enc.data));
        }).then(function (buf) {
          var obj = JSON.parse(new TextDecoder().decode(buf));
          resolve(obj && typeof obj === 'object' ? obj : null);
        }).catch(function () { resolve(null); });
      } catch (e) { resolve(null); }
    });
  }

  function applyPrivate(obj) {
    if (!obj) return;
    if (typeof obj.to === 'string') CFG.to = obj.to;
    if (typeof obj.from === 'string') CFG.from = obj.from;
    if (Array.isArray(obj.message) && obj.message.length) CFG.message = obj.message;
    if (typeof obj.heartFirework === 'boolean') CFG.heartFirework = obj.heartFirework;
    if (obj.texts && typeof obj.texts === 'object') {
      CFG.texts = CFG.texts || {};
      if (typeof obj.texts.intro === 'string') CFG.texts.intro = obj.texts.intro;
      if (Array.isArray(obj.texts.mid) && obj.texts.mid.length) CFG.texts.mid = obj.texts.mid;
      if (typeof obj.texts.finale === 'string') CFG.texts.finale = obj.texts.finale;
    }
  }

  /* ---------------- 引擎 ---------------- */

  function density() {
    var px = W * H;
    var d = px < 520000 ? 0.62 : px < 1000000 ? 0.8 : 1.0;
    if (params.density) {
      var pd = parseFloat(params.density);
      if (pd > 0) d = pd;
    }
    return d * (quality < 0.9 ? 0.78 : 1);
  }

  function initEngine(force2d) {
    engine = NY.createEngine(canvas, { force2d: force2d });
    if (!engine) {
      var nc = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(nc, canvas);
      canvas = nc;
      engine = NY.createEngine(canvas, { force2d: true });
    }
    document.body.classList.toggle('mode-2d', !!(engine && engine.info.mode === '2d'));
    if (!engine) return;
    engine.onLost = function () {
      var nc = canvas.cloneNode(false);
      canvas.parentNode.replaceChild(nc, canvas);
      canvas = nc;
      engine = NY.createEngine(canvas, { force2d: true });
      document.body.classList.add('mode-2d');
      if (engine) engine.resize(W, H, quality);
    };
    engine.resize(W, H, quality);
  }

  function onResize() {
    W = window.innerWidth || W;
    H = window.innerHeight || H;
    if (engine) engine.resize(W, H, quality);
    fw.resize(W, H, density());
    textFw.resize(W, H, fw.scale);
  }

  /* ---------------- 音效挂钩 ---------------- */

  function wireAudio() {
    fw.onLaunch = function (r, opts) {
      audio.whoosh((opts && opts.whoosh) || 0.55);
    };
    fw.onBurst = function (opts) {
      var k = (opts && opts.size) ? opts.size : 1;
      if (opts && opts.big) k = 1.25;
      if (opts && opts.ambient) k = Math.min(k, 0.62) * 0.7;
      audio.boom(k);
    };
    fw.flashCb = function (amt) { if (engine) engine.flash(amt); };
    textFw.onDust = function (x, y) {
      var c = Math.random() < 0.55 ? [1.0, 0.86, 0.55] : [1.0, 0.70, 0.62];
      fw._p({
        kind: 0, x: x, y: y, px: x, py: y,
        vx: (Math.random() - 0.5) * 16, vy: -4 - Math.random() * 16,
        life: 0, max: 0.7 + Math.random() * 0.8, size: 1.2 + Math.random() * 1.0,
        r: c[0], g: c[1], b: c[2], drag: 0.8, grav: -3,
        twAmp: 0.85, twFreq: 20 + Math.random() * 22, twPhase: Math.random() * 6.28,
        tail: 1.3, alpha: 0.85, fadeIn: 0.05
      });
    };
  }

  /* ---------------- 编排 ---------------- */

  function showCount(txt, step) {
    countNum.textContent = txt;
    countEl.classList.add('on');
    countNum.style.animation = 'none';
    void countNum.offsetWidth;
    countNum.style.animation = '';
    audio.tick(step);
    fw.ringPulse(W / 2, H * 0.43, Math.min(W, H) * (0.21 + step * 0.035), { palette: 'gold', life: 0.85 });
  }

  function spawnText(text, cyf, widthK, formDur, hold, disperse, mode) {
    if (!text) return;
    var len = Math.max(1, String(text).length);
    var maxW = Math.min(W * widthK, H * 0.36 * len);
    var cx = W / 2, cy = H * cyf;
    var maxCount = mode === 'finale' ? 2300 : 1600;
    textFw.spawn({
      text: text, cx: cx, cy: cy, maxWidth: maxW, maxCount: maxCount,
      formDur: formDur, hold: hold, disperse: disperse,
      spreadX: maxW * 0.44, spreadY: maxW * 0.34, mode: mode
    });
    fw.ringPulse(cx, cy, maxW * (mode === 'intro' ? 0.34 : 0.30), {
      palette: mode === 'finale' ? 'gold' : 'rose', life: 0.95
    });
    audio.chime();
    if (mode === 'finale') audio.chime();
    if (fw.flashCb) fw.flashCb(mode === 'finale' ? 0.05 : 0.03);
  }

  function cueLaunch(xf, yf, opts) {
    return function () { fw.launchTo(xf * W, yf * H, opts); };
  }
  function cueText(text, cyf, widthK, formDur, hold, disperse, mode) {
    return function () { spawnText(text, cyf, widthK, formDur, hold, disperse, mode); };
  }

  function buildCues() {
    var tx = CFG.texts || {};
    var intro = tx.intro || YEAR;
    var mid = (tx.mid && tx.mid.length) ? tx.mid : ['平安喜乐', '万事胜意'];
    var finale = tx.finale || '新年快乐';
    var heart = !!CFG.heartFirework;

    var list = [
      /* 倒数 */
      { t: 0.00, fn: function () { showCount('3', 0); } },
      { t: 1.00, fn: function () { showCount('2', 1); } },
      { t: 2.00, fn: function () { showCount('1', 2); } },
      { t: 2.82, fn: function () { countEl.classList.remove('on'); } },
      /* 序章 */
      { t: 2.90, fn: cueLaunch(0.50, 0.34, { type: 'peony', palette: 'gold', size: 1.12, big: true }) },
      { t: 3.55, fn: cueLaunch(0.27, 0.36, { type: 'peony', palette: 'rose', size: 0.92 }) },
      { t: 4.15, fn: cueLaunch(0.74, 0.30, { type: 'chrysanthemum', palette: 'gold', size: 1.02 }) },
      { t: 5.20, fn: cueText(intro, 0.40, 0.70, 1.5, 1.6, 1.1, 'intro') },
      { t: 5.90, fn: cueLaunch(0.15, 0.45, { type: 'willow', palette: 'gold', size: 0.88 }) },
      { t: 6.70, fn: cueLaunch(0.85, 0.42, { type: 'ring', palette: 'lilac', size: 0.85 }) },
      { t: 7.55, fn: cueLaunch(0.32, 0.22, { type: 'glitter', palette: 'white', size: 0.8 }) },
      /* 烟花秀 */
      { t: 9.55, fn: cueLaunch(0.22, 0.37, { type: 'willow', palette: 'gold', size: 0.95 }) },
      { t: 9.95, fn: cueLaunch(0.78, 0.33, { type: 'ring', palette: 'lilac', size: 0.88 }) },
      { t: 10.40, fn: cueLaunch(0.68, 0.24, { type: 'chrysanthemum', palette: 'gold', size: 0.98 }) },
      { t: 10.85, fn: cueLaunch(0.30, 0.30, { type: 'peony', palette: 'lilac', size: 0.9 }) },
      { t: 11.20, fn: cueText(mid[0], 0.38, 0.82, 1.5, 1.6, 1.1, 'mid') },
      { t: 11.60, fn: cueLaunch(0.82, 0.19, { type: 'glitter', palette: 'white', size: 0.8 }) },
      { t: 12.70, fn: cueLaunch(0.13, 0.47, { type: 'peony', palette: 'gold', size: 0.9 }) },
      { t: 13.20, fn: cueLaunch(0.87, 0.45, { type: 'ring', palette: 'cyan', size: 0.85 }) },
      { t: 13.70, fn: cueLaunch(0.72, 0.58, { type: 'willow', palette: 'gold', size: 0.9 }) },
      { t: 14.30, fn: cueLaunch(0.26, 0.21, { type: 'glitter', palette: 'white', size: 0.8 }) },
      { t: 14.90, fn: cueLaunch(0.42, 0.29, { type: 'chrysanthemum', palette: 'rose', size: 0.95 }) },
      { t: 15.60, fn: cueText(mid[1] || mid[0], 0.38, 0.82, 1.5, 1.6, 1.1, 'mid') },
      { t: 16.50, fn: cueLaunch(0.18, 0.36, { type: 'peony', palette: 'rose', size: 0.95 }) },
      { t: 17.00, fn: cueLaunch(0.82, 0.30, { type: 'chrysanthemum', palette: 'cyan', size: 0.95 }) },
      { t: 17.50, fn: cueLaunch(0.30, 0.23, { type: 'glitter', palette: 'white', size: 0.8 }) }
    ];

    if (heart) {
      /* 爱心彩蛋版：约 19.8s 绽放玫瑰金爱心，给它留一段专属的干净天空（约到 21.6s），再进终章 */
      list.push(
        { t: 17.95, fn: cueLaunch(0.85, 0.62, { type: 'willow', palette: 'gold', size: 0.9 }) },
        { t: 18.85, fn: cueLaunch(0.50, 0.36, { type: 'heart', palette: 'rose', size: 1.35, big: true }) },
        /* 终章 */
        { t: 21.45, fn: cueLaunch(0.22, 0.30, { type: 'peony', palette: 'gold', size: 1.1, big: true }) },
        { t: 21.60, fn: cueLaunch(0.78, 0.28, { type: 'peony', palette: 'rose', size: 1.1, big: true }) },
        { t: 21.75, fn: cueLaunch(0.50, 0.23, { type: 'chrysanthemum', palette: 'gold', size: 1.15, big: true }) },
        { t: 21.90, fn: cueLaunch(0.35, 0.34, { type: 'ring', palette: 'lilac', size: 1.05 }) },
        { t: 22.05, fn: cueLaunch(0.65, 0.32, { type: 'glitter', palette: 'white', size: 1.0 }) },
        { t: 22.55, fn: cueLaunch(0.10, 0.42, { type: 'willow', palette: 'gold', size: 0.95 }) },
        { t: 22.75, fn: cueLaunch(0.90, 0.42, { type: 'willow', palette: 'gold', size: 0.95 }) }
      );
    } else {
      list.push(
        { t: 18.00, fn: cueLaunch(0.75, 0.42, { type: 'willow', palette: 'gold', size: 0.9 }) },
        { t: 18.60, fn: cueLaunch(0.55, 0.21, { type: 'ring', palette: 'white', size: 0.85 }) },
        { t: 19.10, fn: cueLaunch(0.24, 0.44, { type: 'peony', palette: 'cyan', size: 0.9 }) },
        { t: 19.75, fn: cueLaunch(0.50, 0.34, { type: 'chrysanthemum', palette: 'gold', size: 1.05, big: true }) },
        /* 终章 */
        { t: 20.85, fn: cueLaunch(0.22, 0.30, { type: 'peony', palette: 'gold', size: 1.1, big: true }) },
        { t: 21.00, fn: cueLaunch(0.78, 0.28, { type: 'peony', palette: 'rose', size: 1.1, big: true }) },
        { t: 21.15, fn: cueLaunch(0.50, 0.23, { type: 'chrysanthemum', palette: 'gold', size: 1.15, big: true }) },
        { t: 21.30, fn: cueLaunch(0.35, 0.34, { type: 'ring', palette: 'lilac', size: 1.05 }) },
        { t: 21.45, fn: cueLaunch(0.65, 0.32, { type: 'glitter', palette: 'white', size: 1.0 }) },
        { t: 21.95, fn: cueLaunch(0.10, 0.40, { type: 'willow', palette: 'gold', size: 0.95 }) },
        { t: 22.10, fn: cueLaunch(0.90, 0.40, { type: 'willow', palette: 'gold', size: 0.95 }) }
      );
    }

    list.push(
      { t: 22.30, fn: cueText(finale, 0.42, 0.90, 1.7, 2.6, 1.2, 'finale') },
      { t: 25.00, fn: cueLaunch(0.14, 0.63, { type: 'willow', palette: 'gold', size: 0.85 }) },
      { t: 25.80, fn: cueLaunch(0.86, 0.63, { type: 'willow', palette: 'gold', size: 0.85 }) },
      { t: 27.60, fn: function () { showCard(); } }
    );
    list.sort(function (a, b) { return a.t - b.t; });
    return list;
  }

  function showCard() {
    if (cardShown) return;
    cardShown = true;
    card.hidden = false;
    void card.offsetWidth;
    card.classList.add('show');
    ambientTimer = 1.4;
    audio.chime();
    setTimeout(function () { if (cardShown && state === 'show') audio.chime(); }, 350);
  }

  function startShow() {
    if (state !== 'gate') return;
    audio.muted = !soundOn;
    audio.init();
    audio.setMuted(!soundOn);
    gate.classList.add('hide');
    state = 'show';
    showT = 0;
    cueIdx = 0;
    cardShown = false;
  }

  function replay() {
    endHold();
    audio.muted = !soundOn;
    audio.init();
    audio.resume();
    audio.setMuted(!soundOn);
    fw.reset();
    textFw.reset();
    if (engine) engine.clearTrails();
    card.classList.remove('show');
    card.hidden = true;
    countEl.classList.remove('on');
    state = 'show';
    showT = 0;
    cueIdx = 0;
    cardShown = false;
  }

  /* ---------------- 环境（入场门 / 贺卡出现后的慢节奏烟花 + 流星 + 星星） ---------------- */

  var stars = [];
  (function initStars() {
    for (var i = 0; i < 120; i++) {
      var r = Math.random();
      var col = r < 0.6 ? [0.86, 0.90, 1.0] : r < 0.85 ? [1.0, 0.92, 0.78] : [0.82, 0.78, 1.0];
      stars.push({
        nx: Math.random(), ny: Math.pow(Math.random(), 0.9) * 0.94,
        size: 0.9 + Math.random() * 1.5, a: 0.18 + Math.random() * 0.42,
        sp: 0.5 + Math.random() * 1.6, ph: Math.random() * 6.28,
        r: col[0], g: col[1], b: col[2]
      });
    }
  })();

  function drawStars(dt, time) {
    var step = engine.trailStep(dt) * 1.5;
    for (var i = 0; i < stars.length; i++) {
      var s = stars[i];
      var tw = 0.55 + 0.45 * Math.sin(s.ph + time * s.sp);
      tw *= tw;
      var a = s.a * (0.25 + 0.75 * tw) * step;
      if (a < 0.0008) continue;
      engine.sprite(s.nx * W, s.ny * H, s.size, s.r, s.g, s.b, a);
    }
  }

  function ambientTick(dt) {
    ambientTimer -= dt;
    shootTimer -= dt;
    if (ambientTimer <= 0) {
      var range = cardShown ? [3.0, 4.4] : [2.2, 3.6];
      ambientTimer = range[0] + Math.random() * (range[1] - range[0]);
      var xf;
      if (state === 'gate') {
        xf = Math.random() < 0.5 ? 0.12 + Math.random() * 0.16 : 0.72 + Math.random() * 0.16;
      } else {
        xf = 0.14 + Math.random() * 0.72;
      }
      var yf = 0.18 + Math.random() * 0.30;
      var r = Math.random();
      var pals = ['gold', 'rose', 'lilac', 'cyan'];
      var opts;
      if (state === 'gate') {
        opts = r < 0.45 ? { type: 'peony', palette: pals[(Math.random() * 3) | 0], size: 0.62 }
          : r < 0.75 ? { type: 'chrysanthemum', palette: r < 0.6 ? 'gold' : 'rose', size: 0.66 }
          : r < 0.9 ? { type: 'ring', palette: r < 0.82 ? 'lilac' : 'cyan', size: 0.6 }
          : { type: 'willow', palette: 'gold', size: 0.6 };
      } else {
        opts = r < 0.3 ? { type: 'willow', palette: 'gold', size: 0.62 }
          : r < 0.6 ? { type: 'peony', palette: pals[(Math.random() * pals.length) | 0], size: 0.66 }
          : r < 0.8 ? { type: 'chrysanthemum', palette: r < 0.7 ? 'gold' : 'rose', size: 0.68 }
          : r < 0.92 ? { type: 'ring', palette: r < 0.86 ? 'lilac' : 'white', size: 0.62 }
          : { type: 'glitter', palette: 'white', size: 0.6 };
      }
      opts.ambient = true;
      opts.whoosh = 0.5;
      fw.launchTo(xf * W, yf * H, opts);
    }
    if (shootTimer <= 0) {
      shootTimer = 4 + Math.random() * 5;
      var fromLeft = Math.random() < 0.5;
      var sx = fromLeft ? W * (0.05 + Math.random() * 0.3) : W * (0.65 + Math.random() * 0.3);
      var sy = H * (0.05 + Math.random() * 0.2);
      var dirx = fromLeft ? 1 : -1;
      var sp = Math.max(W, H) * (0.55 + Math.random() * 0.25);
      var ang = 0.32 + Math.random() * 0.18;
      fw._p({
        kind: 0, x: sx, y: sy, px: sx, py: sy,
        vx: dirx * sp * Math.cos(ang), vy: sp * Math.sin(ang),
        life: 0, max: 0.85, size: 2.4, r: 1.0, g: 0.95, b: 0.82,
        drag: 0.5, grav: 30, twAmp: 0.3, twFreq: 14, twPhase: 0, tail: 1.6, alpha: 0.9, fadeIn: 0.03
      });
    }
  }

  /* ---------------- 交互 ---------------- */

  function isUI(t) {
    return !!(t && t.closest && t.closest('#soundBtn, .card-inner'));
  }

  function launchInteractive(x, y) {
    if (fw.rockets.length > 26) return;
    x = Math.max(W * 0.06, Math.min(W * 0.94, x));
    y = Math.max(H * 0.08, Math.min(H * 0.74, y));
    var opts = fw.randomOpts();
    opts.whoosh = 0.42;
    fw.launchTo(x, y, opts);
  }

  function endHold() {
    if (holdTimer) {
      clearInterval(holdTimer);
      holdTimer = null;
    }
  }

  function onDown(e) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    if (isUI(e.target)) return;
    if (state === 'gate') {
      startShow();
      return;
    }
    holdX = e.clientX;
    holdY = e.clientY;
    launchInteractive(holdX, holdY);
    endHold();
    holdTimer = setInterval(function () {
      launchInteractive(holdX + (Math.random() - 0.5) * 80, holdY + (Math.random() - 0.5) * 80);
    }, 250);
  }

  function bindInput() {
    soundBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      soundOn = !soundOn;
      try { localStorage.setItem('ny_sound', soundOn ? '1' : '0'); } catch (err) {}
      audio.muted = !soundOn;
      audio.init();
      audio.setMuted(!soundOn);
      syncSoundUI();
    });
    replayBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      replay();
    });
    document.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    if (window.PointerEvent) {
      document.addEventListener('pointerdown', onDown);
      document.addEventListener('pointermove', function (e) {
        if (holdTimer) { holdX = e.clientX; holdY = e.clientY; }
      });
      document.addEventListener('pointerup', endHold);
      document.addEventListener('pointercancel', endHold);
    } else {
      document.addEventListener('touchstart', function (e) {
        var t = e.touches[0];
        if (t) onDown({ clientX: t.clientX, clientY: t.clientY, target: e.target });
      }, { passive: true });
      document.addEventListener('touchmove', function (e) {
        var t = e.touches[0];
        if (holdTimer && t) { holdX = t.clientX; holdY = t.clientY; }
      }, { passive: true });
      document.addEventListener('touchend', endHold);
      document.addEventListener('touchcancel', endHold);
      document.addEventListener('mousedown', onDown);
      document.addEventListener('mouseup', endHold);
    }
    window.addEventListener('blur', endHold);

    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space' || e.key === ' ') {
        if (isUI(e.target)) return;
        e.preventDefault();
        if (state === 'gate') startShow();
        else launchInteractive(W * (0.22 + Math.random() * 0.56), H * (0.18 + Math.random() * 0.32));
      }
    });
    window.addEventListener('resize', onResize);
    window.addEventListener('orientationchange', function () { setTimeout(onResize, 260); });
    document.addEventListener('visibilitychange', function () {
      paused = document.hidden;
      lastNow = performance.now();
      if (paused) audio.suspend();
      else audio.resume();
    });
  }

  /* ---------------- 画质自适应 ---------------- */

  function applyQuality() {
    if (engine) engine.resize(W, H, quality);
    fw.resize(W, H, density());
    textFw.resize(W, H, fw.scale);
  }

  function adaptQuality(dt) {
    if (noAdapt || state === 'gate') { frameAcc = 0; frameCount = 0; return; }
    frameAcc += dt;
    frameCount++;
    if (frameCount < 60) return;
    var avg = frameAcc / frameCount;
    frameAcc = 0;
    frameCount = 0;
    if (avg > 0.026 && quality > 0.62) {
      badStreak++;
      goodStreak = 0;
      if (badStreak >= 2) {
        quality = Math.max(0.6, quality - 0.2);
        badStreak = 0;
        applyQuality();
      }
    } else if (avg < 0.0185 && quality < 1) {
      goodStreak++;
      badStreak = 0;
      if (goodStreak >= 8) {
        quality = Math.min(1, quality + 0.2);
        goodStreak = 0;
        applyQuality();
      }
    } else {
      badStreak = 0;
      goodStreak = 0;
    }
  }

  /* ---------------- 主循环 ---------------- */

  function frame(now) {
    requestAnimationFrame(frame);
    if (paused) { lastNow = now; return; }
    var dt = (now - lastNow) / 1000;
    lastNow = now;
    if (!(dt > 0)) return;
    if (dt > 0.05) dt = 0.05;
    time += dt;

    if (state === 'show') {
      showT += dt;
      while (cueIdx < cues.length && cues[cueIdx].t <= showT) {
        var c = cues[cueIdx++];
        try { c.fn(); } catch (err) { if (window.console) console.error(err); }
      }
      if (cardShown) ambientTick(dt);
    } else {
      ambientTick(dt);
    }

    fw.update(dt, time);
    textFw.update(dt, time);

    if (engine) {
      drawStars(dt, time);
      fw.render(engine, time);
      textFw.render(engine, time, engine.trailStep(dt));
      engine.endFrame(dt, time);
    }
    adaptQuality(dt);
  }

  /* ---------------- 启动 ---------------- */

  function boot() {
    applyConfig();
    syncSoundUI();
    initEngine(params.renderer === '2d');
    fw.resize(W, H, density());
    textFw.resize(W, H, fw.scale);
    wireAudio();
    cues = buildCues();
    bindInput();

    /* 调试句柄（不影响正常使用） */
    window.__NY = {
      fw: fw, textFw: textFw, cfg: CFG,
      get engine() { return engine; },
      get state() { return state; },
      get showT() { return showT; },
      get cardShown() { return cardShown; },
      get quality() { return quality; }
    };

    /* 带 ?k= 密钥的专属链接：先解密个人祝福，再开始时间线；密钥不对或无密钥则用公开默认配置 */
    loadPrivateConfig().then(function (obj) {
      if (obj) {
        applyPrivate(obj);
        applyConfig();
        if (state === 'gate') cues = buildCues();
      }
      if (params.seek != null) {
        /* 截图 / 调试：直接跳到时间线某一时刻 */
        state = 'show';
        gate.classList.add('hide');
        showT = parseFloat(params.seek) || 0;
        cueIdx = 0;
      }
      lastNow = performance.now();
      requestAnimationFrame(frame);
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
