/* 星河花火 · 2027 — WebAudio 合成音效（无音频文件） */
(function () {
  'use strict';
  var NY = window.NY = window.NY || {};

  function AudioKit() {
    this.ctx = null;
    this.master = null;
    this.noiseBuf = null;
    this.muted = false;
    this.volume = 0.26;
    this.lastBoom = 0;
    this.ok = false;
  }

  AudioKit.prototype.init = function () {
    if (this.ctx) { this.resume(); return; }
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : this.volume;
      this.master.connect(this.ctx.destination);
      var len = Math.floor(this.ctx.sampleRate * 1.2);
      var buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      var d = buf.getChannelData(0);
      for (var i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this.noiseBuf = buf;
      this.ok = true;
      this._startPad();
      this.resume();
    } catch (e) {
      this.ctx = null;
      this.ok = false;
    }
  };

  AudioKit.prototype.resume = function () {
    if (this.ctx && this.ctx.state === 'suspended') {
      try { this.ctx.resume(); } catch (e) {}
    }
  };

  AudioKit.prototype.suspend = function () {
    if (this.ctx && this.ctx.state === 'running') {
      try { this.ctx.suspend(); } catch (e) {}
    }
  };

  AudioKit.prototype.setMuted = function (m) {
    this.muted = !!m;
    if (!this.master || !this.ctx) return;
    try {
      var t = this.ctx.currentTime;
      this.master.gain.cancelScheduledValues(t);
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, t, 0.05);
    } catch (e) {}
  };

  /* 极轻的环境垫音 */
  AudioKit.prototype._startPad = function () {
    if (!this.ctx) return;
    try {
      var c = this.ctx, t = c.currentTime;
      var g = c.createGain();
      g.gain.value = 0.0001;
      g.gain.setTargetAtTime(0.02, t + 0.6, 2.2);
      var lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 420;
      lp.Q.value = 0.4;
      var freqs = [130.81, 196.00, 261.63];
      for (var i = 0; i < freqs.length; i++) {
        var o = c.createOscillator();
        o.type = 'sine';
        o.frequency.value = freqs[i];
        var og = c.createGain();
        og.gain.value = i === 2 ? 0.3 : 0.7;
        o.connect(og);
        og.connect(lp);
        o.start(t);
      }
      lp.connect(g);
      g.connect(this.master);
    } catch (e) {}
  };

  /* 倒数钟磬 */
  AudioKit.prototype.tick = function (step) {
    if (!this.ok) return;
    try {
      var c = this.ctx, t = c.currentTime;
      var freqs = [659.25, 783.99, 1046.5];
      var f = freqs[step % 3];
      var list = [[f, 0.15, 0.9], [f * 2.005, 0.04, 0.45]];
      for (var i = 0; i < list.length; i++) {
        var o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.value = list[i][0];
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(list[i][1], t + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, t + list[i][2]);
        o.connect(g);
        g.connect(this.master);
        o.start(t);
        o.stop(t + list[i][2] + 0.05);
      }
    } catch (e) {}
  };

  /* 升空呼啸 */
  AudioKit.prototype.whoosh = function (dur) {
    if (!this.ok) return;
    dur = Math.max(0.25, dur || 0.55);
    try {
      var c = this.ctx, t = c.currentTime;
      var src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      src.loop = true;
      var bp = c.createBiquadFilter();
      bp.type = 'bandpass';
      bp.Q.value = 0.9;
      bp.frequency.setValueAtTime(320, t);
      bp.frequency.exponentialRampToValueAtTime(1600, t + dur * 0.75);
      var g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.065, t + dur * 0.35);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(bp);
      bp.connect(g);
      g.connect(this.master);
      src.start(t);
      src.stop(t + dur + 0.05);
    } catch (e) {}
  };

  /* 爆裂声：低频 thump + 噪声 + 噼啪 */
  AudioKit.prototype.boom = function (intensity) {
    if (!this.ok) return;
    try {
      var c = this.ctx, t = c.currentTime;
      if (t - this.lastBoom < 0.045) return;
      this.lastBoom = t;
      var k = Math.max(0.35, Math.min(1.25, intensity || 1));
      var o = c.createOscillator(), g = c.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(130, t);
      o.frequency.exponentialRampToValueAtTime(42, t + 0.28);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.32 * k, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.42);
      o.connect(g);
      g.connect(this.master);
      o.start(t);
      o.stop(t + 0.5);

      var src = c.createBufferSource();
      src.buffer = this.noiseBuf;
      var lp = c.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.setValueAtTime(1400, t);
      lp.frequency.exponentialRampToValueAtTime(300, t + 0.3);
      var ng = c.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.exponentialRampToValueAtTime(0.15 * k, t + 0.008);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
      src.connect(lp);
      lp.connect(ng);
      ng.connect(this.master);
      src.start(t, Math.random() * 0.6, 0.4);

      var n = 4 + Math.floor(Math.random() * 6);
      for (var i = 0; i < n; i++) {
        var tt = t + 0.08 + Math.random() * 0.55;
        var s2 = c.createBufferSource();
        s2.buffer = this.noiseBuf;
        var hp = c.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 2500 + Math.random() * 2500;
        var g2 = c.createGain();
        g2.gain.setValueAtTime(0.0001, tt);
        g2.gain.exponentialRampToValueAtTime(0.026 * k, tt + 0.004);
        g2.gain.exponentialRampToValueAtTime(0.0001, tt + 0.05);
        s2.connect(hp);
        hp.connect(g2);
        g2.connect(this.master);
        s2.start(tt, Math.random() * 0.8, 0.07);
      }
    } catch (e) {}
  };

  /* 高音铃音（五声音阶） */
  AudioKit.prototype.chime = function () {
    if (!this.ok) return;
    try {
      var c = this.ctx, t = c.currentTime;
      var notes = [1046.5, 1174.66, 1318.51, 1567.98, 1760.0, 2093.0];
      var f = notes[(Math.random() * notes.length) | 0];
      var list = [[f, 0.045, 1.2], [f * 2.0, 0.014, 0.7]];
      for (var i = 0; i < list.length; i++) {
        var o = c.createOscillator(), g = c.createGain();
        o.type = 'sine';
        o.frequency.value = list[i][0];
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(list[i][1], t + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, t + list[i][2]);
        o.connect(g);
        g.connect(this.master);
        o.start(t);
        o.stop(t + list[i][2] + 0.05);
      }
    } catch (e) {}
  };

  NY.AudioKit = AudioKit;
})();
