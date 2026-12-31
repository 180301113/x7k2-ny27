/* 星河花火 · 2027 — 渲染引擎：WebGL 主渲染（长曝光拖尾 + 辉光）+ Canvas 2D 降级 */
(function () {
  'use strict';
  var NY = window.NY = window.NY || {};

  /* 拖尾的衰减时间常数（秒）：越大拖尾越长 */
  var TRAIL_TAU = 0.16;

  /* ---------------- 着色器 ---------------- */

  var QUAD_VS =
    'attribute vec2 aPos; varying vec2 vUv;' +
    'void main(){ vUv = aPos * 0.5 + 0.5; gl_Position = vec4(aPos, 0.0, 1.0); }';

  var FADE_FS =
    'precision mediump float; varying vec2 vUv; uniform sampler2D uTex; uniform float uFade;' +
    'void main(){ gl_FragColor = vec4(texture2D(uTex, vUv).rgb * uFade, 1.0); }';

  var SPRITE_VS =
    'attribute vec2 aCenter; attribute vec2 aCorner; attribute float aSize; attribute vec3 aColor;' +
    'uniform vec2 uRes; varying vec2 vCorner; varying vec3 vColor;' +
    'void main(){' +
    '  vec2 clip = (aCenter / uRes) * 2.0 - 1.0;' +
    '  clip.y = -clip.y;' +
    '  clip.x += aCorner.x * aSize * 2.0 / uRes.x;' +
    '  clip.y -= aCorner.y * aSize * 2.0 / uRes.y;' +
    '  gl_Position = vec4(clip, 0.0, 1.0);' +
    '  vCorner = aCorner; vColor = aColor;' +
    '}';

  var SPRITE_FS =
    'precision mediump float; varying vec2 vCorner; varying vec3 vColor;' +
    'void main(){' +
    '  float r2 = dot(vCorner, vCorner);' +
    '  if (r2 > 1.0) discard;' +
    '  float edge = 1.0 - r2;' +
    '  edge *= edge;' +
    '  float core = exp(-r2 * 14.0);' +
    '  float halo = exp(-r2 * 3.2) * edge;' +
    '  float a = halo * 0.42 + core * 0.75;' +
    '  gl_FragColor = vec4(vColor * a, 1.0);' +
    '}';

  var BLUR_FS =
    'precision mediump float; varying vec2 vUv; uniform sampler2D uTex; uniform vec2 uTexel; uniform vec2 uDir;' +
    'void main(){' +
    '  vec2 o = uTexel * uDir;' +
    '  vec3 c = texture2D(uTex, vUv).rgb * 0.227027;' +
    '  c += (texture2D(uTex, vUv + o * 1.384615).rgb + texture2D(uTex, vUv - o * 1.384615).rgb) * 0.316216;' +
    '  c += (texture2D(uTex, vUv + o * 3.230769).rgb + texture2D(uTex, vUv - o * 3.230769).rgb) * 0.070270;' +
    '  gl_FragColor = vec4(c, 1.0);' +
    '}';

  var COMP_FS =
    'precision mediump float; varying vec2 vUv;' +
    'uniform sampler2D uTrail; uniform sampler2D uBloom;' +
    'uniform float uTime; uniform float uFlash; uniform vec2 uRes;' +
    'uniform float uTrailGain; uniform float uBloomGain; uniform float uExposure;' +
    'void main(){' +
    '  vec2 uv = vUv;' +
    '  float t = uTime;' +
    '  float asp = uRes.x / uRes.y;' +
    '  vec2 p = vec2((uv.x - 0.5) * asp, uv.y - 0.5);' +
    '  vec3 top = vec3(0.008, 0.012, 0.045);' +
    '  vec3 mid = vec3(0.028, 0.045, 0.135);' +
    '  vec3 bot = vec3(0.070, 0.036, 0.120);' +
    '  vec3 bg = mix(bot, mid, smoothstep(0.0, 0.55, uv.y));' +
    '  bg = mix(bg, top, smoothstep(0.5, 1.0, uv.y));' +
    '  float y1 = 0.58 + 0.10 * sin(p.x * 2.2 + t * 0.11) + 0.035 * sin(p.x * 5.1 - t * 0.07);' +
    '  float d1 = uv.y - y1;' +
    '  float band = exp(-d1 * d1 * 34.0);' +
    '  float shimmer = 0.55 + 0.45 * sin(p.x * 7.0 - t * 0.35 + sin(p.x * 3.0 + t * 0.2));' +
    '  vec3 auroraCol = mix(vec3(0.20, 0.30, 0.75), vec3(0.42, 0.25, 0.72), 0.5 + 0.5 * sin(p.x * 1.6 + 0.7));' +
    '  bg += auroraCol * band * shimmer * 0.085;' +
    '  float y2 = 0.30 + 0.07 * sin(p.x * 1.7 - t * 0.08 + 1.5);' +
    '  float d2 = uv.y - y2;' +
    '  float band2 = exp(-d2 * d2 * 30.0);' +
    '  bg += vec3(0.10, 0.42, 0.52) * band2 * (0.5 + 0.5 * sin(p.x * 5.0 + t * 0.25)) * 0.05;' +
    '  bg += vec3(0.25, 0.12, 0.35) * exp(-length(p - vec2(-0.45 * asp, -0.42)) * 2.4) * 0.10;' +
    '  bg += vec3(0.35, 0.20, 0.10) * exp(-length(p - vec2(0.50 * asp, -0.45)) * 2.8) * 0.06;' +
    '  vec3 trail = texture2D(uTrail, uv).rgb;' +
    '  vec3 bloom = texture2D(uBloom, uv).rgb;' +
    '  vec3 col = bg + trail * uTrailGain + bloom * uBloomGain;' +
    '  col += vec3(1.0, 0.86, 0.62) * uFlash;' +
    '  col = 1.0 - exp(-col * uExposure);' +
    '  vec2 q = uv - 0.5;' +
    '  col *= 1.0 - dot(q, q) * 0.5;' +
    '  gl_FragColor = vec4(col, 1.0);' +
    '}';

  /* ---------------- WebGL 引擎 ---------------- */

  function createGL(canvas) {
    var glOpts = {
      alpha: false, antialias: false, depth: false, stencil: false,
      premultipliedAlpha: false, preserveDrawingBuffer: false, powerPreference: 'high-performance'
    };
    var gl = null;
    try {
      gl = canvas.getContext('webgl', glOpts) || canvas.getContext('experimental-webgl', glOpts);
    } catch (e) { gl = null; }
    if (!gl) return null;

    function compile(type, src) {
      var s = gl.createShader(type);
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        throw new Error('shader: ' + (gl.getShaderInfoLog(s) || 'compile error'));
      }
      return s;
    }
    function makeProgram(vsSrc, fsSrc, attrs, uniforms) {
      var p = gl.createProgram();
      gl.attachShader(p, compile(gl.VERTEX_SHADER, vsSrc));
      gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fsSrc));
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        throw new Error('link: ' + (gl.getProgramInfoLog(p) || 'link error'));
      }
      var o = { p: p, a: {}, u: {} };
      (attrs || []).forEach(function (n) { o.a[n] = gl.getAttribLocation(p, n); });
      (uniforms || []).forEach(function (n) { o.u[n] = gl.getUniformLocation(p, n); });
      return o;
    }

    var fade = makeProgram(QUAD_VS, FADE_FS, ['aPos'], ['uTex', 'uFade']);
    var sprite = makeProgram(SPRITE_VS, SPRITE_FS, ['aCenter', 'aCorner', 'aSize', 'aColor'], ['uRes']);
    var blur = makeProgram(QUAD_VS, BLUR_FS, ['aPos'], ['uTex', 'uTexel', 'uDir']);
    var comp = makeProgram(QUAD_VS, COMP_FS, ['aPos'], [
      'uTrail', 'uBloom', 'uTime', 'uFlash', 'uRes', 'uTrailGain', 'uBloomGain', 'uExposure'
    ]);

    var quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    function drawQuad(loc) {
      gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      gl.disableVertexAttribArray(loc);
    }

    /* 精灵批次：每帧最多 14000 个发光点 */
    var MAX_SPRITES = 14000;
    var spriteData = new Float32Array(MAX_SPRITES * 32);
    var spriteCount = 0;
    var spriteVBO = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, spriteVBO);
    gl.bufferData(gl.ARRAY_BUFFER, spriteData.byteLength, gl.DYNAMIC_DRAW);
    var indexData = new Uint16Array(MAX_SPRITES * 6);
    for (var ii = 0, oo = 0; ii < MAX_SPRITES; ii++, oo += 4) {
      indexData[ii * 6] = oo;
      indexData[ii * 6 + 1] = oo + 1;
      indexData[ii * 6 + 2] = oo + 2;
      indexData[ii * 6 + 3] = oo;
      indexData[ii * 6 + 4] = oo + 2;
      indexData[ii * 6 + 5] = oo + 3;
    }
    var spriteIBO = gl.createBuffer();
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spriteIBO);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, indexData, gl.STATIC_DRAW);

    var CSSW = 1, CSSH = 1, rawW = 1, rawH = 1;
    var trail = [], bloom = [], trailIdx = 0, bw = 1, bh = 1;
    var flashAmt = 0;

    function makeTarget(w, h) {
      var tex = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      var fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      return { tex: tex, fbo: fbo, w: w, h: h };
    }
    function disposeTarget(t) {
      if (!t) return;
      gl.deleteFramebuffer(t.fbo);
      gl.deleteTexture(t.tex);
    }
    function clearTarget(t) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
      gl.viewport(0, 0, t.w, t.h);
      gl.clearColor(0, 0, 0, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    function clearTrails() {
      for (var i = 0; i < trail.length; i++) clearTarget(trail[i]);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    }

    function resize(cssW, cssH, quality) {
      CSSW = Math.max(1, cssW);
      CSSH = Math.max(1, cssH);
      var baseDpr = Math.min(window.devicePixelRatio || 1, 2);
      var d = baseDpr * (quality || 1);
      var maxPixels = 2.4e6;
      if (CSSW * CSSH * d * d > maxPixels) d = Math.sqrt(maxPixels / (CSSW * CSSH));
      if (d < 0.5) d = 0.5;
      rawW = Math.max(2, Math.round(CSSW * d));
      rawH = Math.max(2, Math.round(CSSH * d));
      canvas.width = rawW;
      canvas.height = rawH;
      for (var i = 0; i < trail.length; i++) disposeTarget(trail[i]);
      for (i = 0; i < bloom.length; i++) disposeTarget(bloom[i]);
      trail = [makeTarget(rawW, rawH), makeTarget(rawW, rawH)];
      trailIdx = 0;
      bw = Math.max(2, rawW >> 2);
      bh = Math.max(2, rawH >> 2);
      bloom = [makeTarget(bw, bh), makeTarget(bw, bh)];
      clearTrails();
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, rawW, rawH);
      gl.clearColor(0.01, 0.012, 0.035, 1);
      gl.clear(gl.COLOR_BUFFER_BIT);
    }

    function pushSprite(x, y, size, r, g, b, a) {
      if (spriteCount >= MAX_SPRITES) return;
      if (!(size > 0.05) || !(a > 0.002)) return;
      if (x < -size || x > CSSW + size || y < -size || y > CSSH + size) return;
      var i = spriteCount * 32, d = spriteData;
      var cr = r * a, cg = g * a, cb = b * a;
      /* 顶点顺序按索引 [0,1,2, 0,2,3] 排成两个三角形：BL, BR, TR, TL */
      d[i] = x; d[i + 1] = y; d[i + 2] = -1; d[i + 3] = -1; d[i + 4] = size; d[i + 5] = cr; d[i + 6] = cg; d[i + 7] = cb;
      d[i + 8] = x; d[i + 9] = y; d[i + 10] = 1; d[i + 11] = -1; d[i + 12] = size; d[i + 13] = cr; d[i + 14] = cg; d[i + 15] = cb;
      d[i + 16] = x; d[i + 17] = y; d[i + 18] = 1; d[i + 19] = 1; d[i + 20] = size; d[i + 21] = cr; d[i + 22] = cg; d[i + 23] = cb;
      d[i + 24] = x; d[i + 25] = y; d[i + 26] = -1; d[i + 27] = 1; d[i + 28] = size; d[i + 29] = cr; d[i + 30] = cg; d[i + 31] = cb;
      spriteCount++;
    }

    function endFrame(dt, time) {
      flashAmt *= Math.exp(-dt * 5.0);
      if (flashAmt < 0.0005) flashAmt = 0;
      var fadeT = Math.exp(-dt / TRAIL_TAU);

      /* 1) 上一帧拖尾 × 衰减 → 当前帧目标 */
      var src = trail[trailIdx], dst = trail[1 - trailIdx];
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, rawW, rawH);
      gl.disable(gl.BLEND);
      gl.useProgram(fade.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(fade.u.uTex, 0);
      gl.uniform1f(fade.u.uFade, fadeT);
      drawQuad(fade.a.aPos);

      /* 2) 本帧粒子（加色混合） */
      if (spriteCount > 0) {
        gl.enable(gl.BLEND);
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.useProgram(sprite.p);
        gl.uniform2f(sprite.u.uRes, CSSW, CSSH);
        gl.bindBuffer(gl.ARRAY_BUFFER, spriteVBO);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, spriteData.subarray(0, spriteCount * 32));
        var stride = 32;
        gl.enableVertexAttribArray(sprite.a.aCenter);
        gl.vertexAttribPointer(sprite.a.aCenter, 2, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(sprite.a.aCorner);
        gl.vertexAttribPointer(sprite.a.aCorner, 2, gl.FLOAT, false, stride, 8);
        gl.enableVertexAttribArray(sprite.a.aSize);
        gl.vertexAttribPointer(sprite.a.aSize, 1, gl.FLOAT, false, stride, 16);
        gl.enableVertexAttribArray(sprite.a.aColor);
        gl.vertexAttribPointer(sprite.a.aColor, 3, gl.FLOAT, false, stride, 20);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, spriteIBO);
        gl.drawElements(gl.TRIANGLES, spriteCount * 6, gl.UNSIGNED_SHORT, 0);
        gl.disableVertexAttribArray(sprite.a.aCenter);
        gl.disableVertexAttribArray(sprite.a.aCorner);
        gl.disableVertexAttribArray(sprite.a.aSize);
        gl.disableVertexAttribArray(sprite.a.aColor);
        gl.disable(gl.BLEND);
      }
      spriteCount = 0;
      trailIdx = 1 - trailIdx;
      var cur = trail[trailIdx];

      /* 3) 1/4 分辨率高斯模糊 → 廉价辉光 */
      gl.bindFramebuffer(gl.FRAMEBUFFER, bloom[0].fbo);
      gl.viewport(0, 0, bw, bh);
      gl.useProgram(blur.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cur.tex);
      gl.uniform1i(blur.u.uTex, 0);
      gl.uniform2f(blur.u.uTexel, 1 / bw, 1 / bh);
      gl.uniform2f(blur.u.uDir, 1, 0);
      drawQuad(blur.a.aPos);

      gl.bindFramebuffer(gl.FRAMEBUFFER, bloom[1].fbo);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, bloom[0].tex);
      gl.uniform2f(blur.u.uDir, 0, 1);
      drawQuad(blur.a.aPos);

      /* 4) 合成到屏幕：深空背景 + 拖尾 + 辉光 + 色调映射 */
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, rawW, rawH);
      gl.useProgram(comp.p);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, cur.tex);
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, bloom[1].tex);
      gl.uniform1i(comp.u.uTrail, 0);
      gl.uniform1i(comp.u.uBloom, 1);
      gl.uniform1f(comp.u.uTime, time);
      gl.uniform1f(comp.u.uFlash, flashAmt);
      gl.uniform2f(comp.u.uRes, CSSW, CSSH);
      gl.uniform1f(comp.u.uTrailGain, 1.0);
      gl.uniform1f(comp.u.uBloomGain, 0.55);
      gl.uniform1f(comp.u.uExposure, 1.4);
      drawQuad(comp.a.aPos);
      gl.activeTexture(gl.TEXTURE0);
    }

    var engine = {
      info: { mode: 'webgl' },
      onLost: null,
      trailStep: function (dt) { return 1 - Math.exp(-dt / TRAIL_TAU); },
      resize: resize,
      clearTrails: clearTrails,
      flash: function (a) { flashAmt = Math.min(0.5, flashAmt + a); },
      sprite: pushSprite,
      endFrame: endFrame
    };
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      if (engine.onLost) engine.onLost();
    }, false);
    return engine;
  }

  /* ---------------- Canvas 2D 降级引擎 ---------------- */

  function create2D(canvas) {
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;
    var FADE_TAU = 0.16;
    var cssW = 1, cssH = 1, rawW = 1, rawH = 1;
    var cache = {};
    var sprites = [];
    var flashAmt = 0;

    function makeGlow(r, g, b) {
      var c = document.createElement('canvas');
      c.width = c.height = 64;
      var x = c.getContext('2d');
      var grd = x.createRadialGradient(32, 32, 0, 32, 32, 32);
      function col(a) {
        return 'rgba(' + Math.round(r * 255) + ',' + Math.round(g * 255) + ',' + Math.round(b * 255) + ',' + a + ')';
      }
      grd.addColorStop(0, col(1));
      grd.addColorStop(0.25, col(0.55));
      grd.addColorStop(0.6, col(0.14));
      grd.addColorStop(1, col(0));
      x.fillStyle = grd;
      x.fillRect(0, 0, 64, 64);
      return c;
    }

    var engine = {
      info: { mode: '2d' },
      onLost: null,
      trailStep: function (dt) { return 1 - Math.exp(-dt / FADE_TAU); },
      resize: function (w, h, q) {
        cssW = Math.max(1, w);
        cssH = Math.max(1, h);
        var d = Math.min(window.devicePixelRatio || 1, 1.5) * (q || 1);
        var maxPixels = 1.6e6;
        if (cssW * cssH * d * d > maxPixels) d = Math.sqrt(maxPixels / (cssW * cssH));
        rawW = Math.max(2, Math.round(cssW * d));
        rawH = Math.max(2, Math.round(cssH * d));
        canvas.width = rawW;
        canvas.height = rawH;
        ctx.setTransform(d, 0, 0, d, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);
      },
      clearTrails: function () {
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, rawW, rawH);
        ctx.restore();
      },
      flash: function (a) { flashAmt = Math.min(0.3, flashAmt + a); },
      sprite: function (x, y, size, r, g, b, a) {
        if (!(size > 0.05) || !(a > 0.004)) return;
        if (x < -size || x > cssW + size || y < -size || y > cssH + size) return;
        sprites.push(x, y, size, r, g, b, a);
      },
      endFrame: function (dt) {
        var fadeA = 1 - Math.exp(-dt / FADE_TAU);
        ctx.save();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.globalCompositeOperation = 'destination-out';
        ctx.fillStyle = 'rgba(0,0,0,' + fadeA.toFixed(4) + ')';
        ctx.fillRect(0, 0, rawW, rawH);
        ctx.restore();

        ctx.globalCompositeOperation = 'lighter';
        for (var i = 0; i < sprites.length; i += 7) {
          var r = sprites[i + 3], g = sprites[i + 4], b = sprites[i + 5], a = sprites[i + 6];
          var key = ((r * 15 + 0.5) | 0) << 8 | ((g * 15 + 0.5) | 0) << 4 | ((b * 15 + 0.5) | 0);
          var img = cache[key];
          if (!img) img = cache[key] = makeGlow(((key >> 8) & 15) / 15, ((key >> 4) & 15) / 15, (key & 15) / 15);
          ctx.globalAlpha = a > 1 ? 1 : a;
          var size = sprites[i + 2];
          ctx.drawImage(img, sprites[i] - size, sprites[i + 1] - size, size * 2, size * 2);
        }
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-over';
        sprites.length = 0;

        if (flashAmt > 0.002) {
          ctx.save();
          ctx.globalCompositeOperation = 'lighter';
          ctx.fillStyle = 'rgba(255,220,160,' + (flashAmt * 0.35).toFixed(3) + ')';
          ctx.fillRect(0, 0, cssW, cssH);
          ctx.restore();
          flashAmt *= Math.exp(-dt * 5.0);
        }
      }
    };
    return engine;
  }

  NY.createEngine = function (canvas, opts) {
    opts = opts || {};
    if (!opts.force2d) {
      try {
        var e = createGL(canvas);
        if (e) return e;
      } catch (err) {
        if (window.console) console.warn('WebGL 初始化失败，改用 2D 渲染：', err);
      }
    }
    try { return create2D(canvas); } catch (e2) { return null; }
  };
})();
