/* peledev.de: background scene, boot sequence, menu, sound and clock.
   Loaded synchronously in <head> so the boot gate can hide the page
   before the first paint; everything else waits for DOMContentLoaded.
   Without JavaScript the page is fully readable, just without motion. */
(function () {
  "use strict";

  var root = document.documentElement;
  var self = document.currentScript;
  var REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var BOOT_KEY = "peledev-boot";
  var SOUND_KEY = "peledev-sound";

  function store(kind, key, value) {
    try {
      var s = kind === "session" ? sessionStorage : localStorage;
      if (value === undefined) return s.getItem(key);
      s.setItem(key, value);
    } catch (e) {
      return null;
    }
    return null;
  }

  root.classList.add("js");

  var wantsBoot = !!(self && self.hasAttribute("data-boot")) && !REDUCED && !store("session", BOOT_KEY);
  if (wantsBoot) {
    root.classList.add("booting");
    // Safety net: never leave the page hidden if something below fails.
    setTimeout(function () {
      root.classList.remove("booting");
    }, 7000);
  }

  var config = {
    memcard: (self && self.getAttribute("data-memcard")) || "memcard.js",
    cb: (self && self.getAttribute("data-cb")) || "codeberg.js"
  };

  function clamp(v, a, b) {
    return v < a ? a : v > b ? b : v;
  }

  function easeOut(t) {
    t = clamp(t, 0, 1);
    return 1 - Math.pow(1 - t, 3);
  }

  function easeOutBack(t) {
    t = clamp(t, 0, 1);
    var c = 1.4;
    return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
  }

  // Deterministic pseudo random, so the composition is the same on every visit.
  function rng(seed) {
    return function () {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
  }

  function sprite(size, r, g, b) {
    var c = document.createElement("canvas");
    c.width = c.height = size;
    var x = c.getContext("2d");
    var grad = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    grad.addColorStop(0, "rgba(" + r + "," + g + "," + b + ",1)");
    grad.addColorStop(0.35, "rgba(" + r + "," + g + "," + b + ",0.45)");
    grad.addColorStop(1, "rgba(" + r + "," + g + "," + b + ",0)");
    x.fillStyle = grad;
    x.fillRect(0, 0, size, size);
    return c;
  }

  /* ------------------------------------------------------------------
     Sound: synthesized with Web Audio, off by default. Nothing is
     downloaded; the AudioContext only exists after the user opts in.
     ------------------------------------------------------------------ */
  var Sound = {
    on: false,
    ctx: null,
    out: null,

    init: function () {
      if (this.ctx) return true;
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      var ctx = new AC();
      var master = ctx.createGain();
      master.gain.value = 0.7;
      // Short feedback echo through a low-pass: the shimmering tail of
      // console menu sounds.
      var delay = ctx.createDelay(1);
      delay.delayTime.value = 0.19;
      var fb = ctx.createGain();
      fb.gain.value = 0.32;
      var damp = ctx.createBiquadFilter();
      damp.type = "lowpass";
      damp.frequency.value = 2600;
      var wet = ctx.createGain();
      wet.gain.value = 0.35;
      master.connect(ctx.destination);
      master.connect(delay);
      delay.connect(damp);
      damp.connect(fb);
      fb.connect(delay);
      damp.connect(wet);
      wet.connect(ctx.destination);
      this.ctx = ctx;
      this.out = master;
      return true;
    },

    tone: function (freq, delay, dur, type, gain, endFreq) {
      var ctx = this.ctx;
      var t = ctx.currentTime + (delay || 0);
      var o = ctx.createOscillator();
      var g = ctx.createGain();
      o.type = type || "sine";
      o.frequency.setValueAtTime(freq, t);
      if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g);
      g.connect(this.out);
      o.start(t);
      o.stop(t + dur + 0.05);
    },

    ready: function () {
      if (!this.on || !this.ctx) return false;
      if (this.ctx.state === "suspended") this.ctx.resume();
      return true;
    },

    tick: function () {
      if (!this.ready()) return;
      this.tone(1560, 0, 0.07, "sine", 0.045, 1040);
    },

    select: function () {
      if (!this.ready()) return;
      this.tone(659, 0, 0.7, "sine", 0.06);
      this.tone(988, 0.045, 0.8, "sine", 0.04);
      this.tone(1319, 0.09, 0.9, "triangle", 0.015);
    },

    card: function () {
      if (!this.ready()) return;
      [392, 587, 784, 1175].forEach(function (f, i) {
        Sound.tone(f, i * 0.07, 1.1, "sine", 0.045 - i * 0.008);
      });
    },

    // Slow pad that opens up through a filter sweep.
    swell: function () {
      if (!this.ready()) return;
      var ctx = this.ctx;
      var t = ctx.currentTime;
      var lp = ctx.createBiquadFilter();
      lp.type = "lowpass";
      lp.Q.value = 3;
      lp.frequency.setValueAtTime(220, t);
      lp.frequency.exponentialRampToValueAtTime(2400, t + 1.8);
      lp.frequency.exponentialRampToValueAtTime(600, t + 4);
      var g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05, t + 0.9);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 4.2);
      lp.connect(g);
      g.connect(this.out);
      [110, 164.8, 220, 277.2, 329.6, 493.9].forEach(function (f, i) {
        var o = ctx.createOscillator();
        o.type = i < 2 ? "triangle" : "sawtooth";
        o.frequency.value = f;
        o.detune.value = (i % 2 ? 1 : -1) * 7;
        o.connect(lp);
        o.start(t);
        o.stop(t + 4.4);
      });
    },

    set: function (on) {
      if (on && !this.init()) return;
      this.on = on;
      store("local", SOUND_KEY, on ? "on" : "off");
      if (on) {
        this.ctx.resume();
        this.swell();
      }
    }
  };

  /* ------------------------------------------------------------------
     Background scene: fog volumes, a perspective floor, glass cubes
     and drifting motes, drawn on one 2D canvas.
     ------------------------------------------------------------------ */
  function Scene(canvas) {
    var ctx = canvas.getContext("2d");
    var w = 0;
    var h = 0;
    var dpr = 1;
    var f = 1;
    var running = false;
    var raf = 0;
    var start = performance.now();
    var pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    var rand = rng(7);

    var fogSprites = [sprite(256, 47, 91, 255), sprite(256, 90, 150, 255), sprite(256, 96, 70, 230)];
    var moteSprite = sprite(32, 210, 225, 255);
    var coreSprite = sprite(256, 140, 175, 255);

    var fog = [
      { u: 0.72, v: 0.22, r: 0.6, s: 0, a: 0.17, p: 0.0 },
      { u: 0.1, v: 0.86, r: 0.7, s: 0, a: 0.11, p: 1.7 },
      { u: 0.92, v: 0.74, r: 0.45, s: 2, a: 0.09, p: 3.1 },
      { u: 0.28, v: 0.18, r: 0.4, s: 1, a: 0.06, p: 4.4 },
      { u: 0.5, v: 0.62, r: 0.9, s: 0, a: 0.04, p: 5.2 }
    ];

    // Hand-placed in screen space (u, v in -1..1) plus depth.
    var cubes = [
      { u: 0.74, v: -0.6, z: 3.6, s: 0.42, sp: 0.16, hero: true },
      { u: -1.08, v: -0.45, z: 8, s: 0.3, sp: 0.22 },
      { u: 0.96, v: 0.24, z: 7.5, s: 0.32, sp: 0.27 },
      { u: -1.05, v: 0.88, z: 9, s: 0.34, sp: 0.19 },
      { u: 0.78, v: 0.76, z: 8.5, s: 0.26, sp: 0.3 },
      { u: 0.05, v: -0.7, z: 12, s: 0.3, sp: 0.25 }
    ];
    cubes.forEach(function (c, i) {
      c.ax = rand() * 6.28;
      c.ay = rand() * 6.28;
      c.az = rand() * 6.28;
      c.phase = i * 1.3;
    });

    var motes = [];
    for (var i = 0; i < 80; i++) {
      motes.push({ u: rand() * 2.4 - 1.2, v: rand() * 2.4 - 1.2, z: 2 + rand() * 12, tw: rand() * 6.28, sz: 0.6 + rand() });
    }

    var VERTS = [
      [-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1],
      [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]
    ];
    var FACES = [
      [0, 1, 2, 3], [5, 4, 7, 6], [4, 0, 3, 7],
      [1, 5, 6, 2], [4, 5, 1, 0], [3, 2, 6, 7]
    ];
    var LIGHT = norm([-0.5, -0.8, -0.6]);

    function norm(v) {
      var l = Math.hypot(v[0], v[1], v[2]) || 1;
      return [v[0] / l, v[1] / l, v[2] / l];
    }

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = window.innerWidth;
      h = window.innerHeight;
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      f = Math.min(Math.max(w, h) * 0.75, h * 1.1);
      if (!running) draw(REDUCED ? 8 : (performance.now() - start) / 1000);
    }

    function drawFog(t) {
      var m = Math.max(w, h);
      fog.forEach(function (b) {
        var x = (b.u + Math.sin(t * 0.05 + b.p) * 0.06) * w;
        var y = (b.v + Math.cos(t * 0.04 + b.p) * 0.05) * h;
        var r = b.r * m * (1 + Math.sin(t * 0.07 + b.p) * 0.08);
        ctx.globalAlpha = b.a;
        ctx.drawImage(fogSprites[b.s], x - r, y - r, r * 2, r * 2);
      });
      ctx.globalAlpha = 1;
    }

    // Perspective floor grid fading into a lit horizon.
    function drawFloor(t) {
      var horizon = h * 0.62;
      var cx = w * 0.5 + pointer.x * 20;
      var glow = ctx.createLinearGradient(0, horizon - h * 0.08, 0, horizon + h * 0.05);
      glow.addColorStop(0, "rgba(47,91,255,0)");
      glow.addColorStop(0.6, "rgba(90,130,255,0.06)");
      glow.addColorStop(1, "rgba(47,91,255,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, horizon - h * 0.08, w, h * 0.13);

      ctx.lineWidth = 1;
      var bottom = h;
      var depth = bottom - horizon;
      var scroll = (t * 0.06) % 1;
      for (var k = 0; k < 14; k++) {
        var z = (k + 1 - scroll) / 14;
        var y = horizon + depth * Math.pow(z, 2.2);
        ctx.strokeStyle = "rgba(120,155,255," + (0.07 * z).toFixed(3) + ")";
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      for (var j = -12; j <= 12; j++) {
        var xb = cx + j * w * 0.16;
        var grad = ctx.createLinearGradient(0, horizon, 0, bottom);
        grad.addColorStop(0, "rgba(120,155,255,0)");
        grad.addColorStop(1, "rgba(120,155,255,0.06)");
        ctx.strokeStyle = grad;
        ctx.beginPath();
        ctx.moveTo(cx + j * w * 0.012, horizon);
        ctx.lineTo(xb, bottom);
        ctx.stroke();
      }
    }

    function drawCube(c, t) {
      var wide = w >= 900;
      var u = c.hero && wide ? 0.1 : c.u;
      var v = c.hero && wide ? -0.4 : c.v;
      var size = c.hero && wide ? 0.46 : c.s;
      var z = c.z + Math.sin(t * 0.3 + c.phase) * 0.08;
      var half = (w / 2) / f;
      var halfV = (h / 2) / f;
      var cx = u * z * half - pointer.x * 0.35;
      var cy = (v + Math.sin(t * 0.45 + c.phase) * 0.025) * z * halfV - pointer.y * 0.25;
      var ax = c.ax + t * c.sp * 0.7;
      var ay = c.ay + t * c.sp;
      var az = c.az + t * c.sp * 0.3;
      var sx = Math.sin(ax), cxr = Math.cos(ax);
      var sy = Math.sin(ay), cyr = Math.cos(ay);
      var sz = Math.sin(az), czr = Math.cos(az);
      var fade = clamp(1.1 - (z - 3.6) / 9, 0.2, 1);

      var pts = VERTS.map(function (p) {
        var x = p[0] * size, y = p[1] * size, q = p[2] * size;
        var y1 = y * cxr - q * sx, z1 = y * sx + q * cxr;
        var x2 = x * cyr + z1 * sy, z2 = -x * sy + z1 * cyr;
        var x3 = x2 * czr - y1 * sz, y3 = x2 * sz + y1 * czr;
        var wx = x3 + cx, wy = y3 + cy, wz = z2 + z;
        return { x: w / 2 + (wx * f) / wz, y: h / 2 + (wy * f) / wz, wx: wx, wy: wy, wz: wz };
      });

      if (c.hero) {
        var center = { x: w / 2 + (cx * f) / z, y: h / 2 + (cy * f) / z };
        var cr = (size * f) / z * 2.6 * (1 + Math.sin(t * 0.8) * 0.05);
        ctx.globalAlpha = 0.16;
        ctx.drawImage(coreSprite, center.x - cr, center.y - cr, cr * 2, cr * 2);
        ctx.globalAlpha = 1;
      }

      var faces = FACES.map(function (fi) {
        var a = pts[fi[0]], b = pts[fi[1]], d = pts[fi[3]];
        var e1 = [b.wx - a.wx, b.wy - a.wy, b.wz - a.wz];
        var e2 = [d.wx - a.wx, d.wy - a.wy, d.wz - a.wz];
        var n = norm([e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]);
        var mid = [0, 0, 0];
        fi.forEach(function (k) {
          mid[0] += pts[k].wx / 4;
          mid[1] += pts[k].wy / 4;
          mid[2] += pts[k].wz / 4;
        });
        var front = n[0] * mid[0] + n[1] * mid[1] + n[2] * mid[2] < 0;
        var lit = Math.max(0, -(n[0] * LIGHT[0] + n[1] * LIGHT[1] + n[2] * LIGHT[2]));
        return { idx: fi, front: front, lit: lit, depth: mid[2] };
      }).sort(function (p, q) {
        return q.depth - p.depth;
      });

      faces.forEach(function (fc) {
        var p = fc.idx.map(function (k) { return pts[k]; });
        ctx.beginPath();
        ctx.moveTo(p[0].x, p[0].y);
        for (var k = 1; k < 4; k++) ctx.lineTo(p[k].x, p[k].y);
        ctx.closePath();
        if (fc.front) {
          var g = ctx.createLinearGradient(p[0].x, p[0].y, p[2].x, p[2].y);
          var a = (0.05 + fc.lit * 0.2) * fade;
          g.addColorStop(0, "rgba(150,180,255," + a.toFixed(3) + ")");
          g.addColorStop(0.55, "rgba(47,91,255," + (a * 0.45).toFixed(3) + ")");
          g.addColorStop(1, "rgba(200,220,255," + (a * 0.8 * fc.lit).toFixed(3) + ")");
          ctx.fillStyle = g;
        } else {
          ctx.fillStyle = "rgba(47,91,255," + (0.025 * fade).toFixed(3) + ")";
        }
        ctx.fill();
        ctx.lineJoin = "round";
        ctx.strokeStyle = "rgba(120,155,255," + ((fc.front ? 0.07 : 0.03) * fade).toFixed(3) + ")";
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.strokeStyle = "rgba(205,220,255," + ((fc.front ? 0.5 : 0.14) * fade).toFixed(3) + ")";
        ctx.lineWidth = 1;
        ctx.stroke();
      });
    }

    function drawMotes(t, dt) {
      motes.forEach(function (m) {
        if (!REDUCED) {
          m.z -= dt * 0.25;
          m.v -= dt * 0.012;
          if (m.z < 1.2 || m.v < -1.3) {
            m.z = 10 + Math.random() * 4;
            m.u = Math.random() * 2.4 - 1.2;
            m.v = Math.random() * 2.4 - 1.2;
          }
        }
        var x = w / 2 + (m.u * m.z * (w / 2) / f - pointer.x * 0.2) * f / m.z;
        var y = h / 2 + (m.v * m.z * (h / 2) / f - pointer.y * 0.15) * f / m.z;
        var r = clamp((m.sz * 14) / m.z, 1.5, 9);
        var a = clamp(1.1 - m.z / 12, 0, 1) * 0.7 * (0.55 + Math.sin(t * 1.7 + m.tw) * 0.45);
        ctx.globalAlpha = a;
        ctx.drawImage(moteSprite, x - r, y - r, r * 2, r * 2);
      });
      ctx.globalAlpha = 1;
    }

    var last = 0;
    function draw(t) {
      var dt = last ? Math.min(t - last, 0.1) : 0;
      last = t;
      pointer.x += (pointer.tx - pointer.x) * 0.04;
      pointer.y += (pointer.ty - pointer.y) * 0.04;

      ctx.globalCompositeOperation = "source-over";
      var bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, "#01020a");
      bg.addColorStop(0.55, "#040a2a");
      bg.addColorStop(1, "#01020a");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.globalCompositeOperation = "lighter";
      drawFog(t);
      drawFloor(t);
      cubes
        .slice()
        .sort(function (a, b) { return b.z - a.z; })
        .forEach(function (c) { drawCube(c, t); });
      drawMotes(t, dt);
      ctx.globalCompositeOperation = "source-over";
    }

    function frame(now) {
      if (!running) return;
      draw((now - start) / 1000);
      raf = requestAnimationFrame(frame);
    }

    function play() {
      if (running || REDUCED || document.hidden) return;
      running = true;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    function pause() {
      running = false;
      cancelAnimationFrame(raf);
    }

    window.addEventListener("resize", resize);
    document.addEventListener("visibilitychange", function () {
      if (document.hidden) pause();
      else if (!root.classList.contains("card-open")) play();
    });
    window.addEventListener("pointermove", function (e) {
      if (e.pointerType !== "mouse") return;
      pointer.tx = (e.clientX / w) * 2 - 1;
      pointer.ty = (e.clientY / h) * 2 - 1;
    });

    resize();
    play();
    return { play: play, pause: pause };
  }

  /* ------------------------------------------------------------------
     Boot sequence: motes in the void, a field of light pillars rising,
     a horizon flash and the wordmark. Tap or any key skips it.
     ------------------------------------------------------------------ */
  function boot(onDone) {
    var el = document.createElement("div");
    el.className = "boot";
    el.setAttribute("aria-hidden", "true");
    var canvas = document.createElement("canvas");
    var word = document.createElement("p");
    word.className = "boot-word";
    word.textContent = "peledev";
    var skip = document.createElement("span");
    skip.className = "boot-skip";
    skip.textContent = "Tippen zum Überspringen";
    el.appendChild(canvas);
    el.appendChild(word);
    el.appendChild(skip);
    document.body.appendChild(el);

    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = window.innerWidth;
    var h = window.innerHeight;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var rand = rng(42);
    var N = 9;
    var pillars = [];
    for (var i = 0; i < N; i++) {
      for (var j = 0; j < N; j++) {
        var dx = i - (N - 1) / 2;
        var dz = j - (N - 1) / 2;
        var d = Math.hypot(dx, dz);
        if (d > N / 2 + 0.3) continue;
        pillars.push({
          x: dx,
          z: dz,
          hgt: (0.25 + rand() * 0.9) * (1.6 - d / N),
          delay: 0.45 + d * 0.09 + rand() * 0.15
        });
      }
    }
    var stars = [];
    for (var k = 0; k < 140; k++) {
      stars.push({ x: rand() * 2 - 1, y: rand() * 2 - 1, z: rand() });
    }
    var star = sprite(32, 200, 220, 255);
    var glow = sprite(256, 60, 100, 255);

    var t0 = performance.now();
    var raf = 0;
    var finished = false;
    var wordShown = false;
    var timers = [];

    function project(x, y, z, yaw, s) {
      var cs = Math.cos(yaw), sn = Math.sin(yaw);
      var rx = x * cs - z * sn;
      var rz = x * sn + z * cs;
      return { x: w / 2 + rx * s, y: h * 0.58 + rz * s * 0.5 - y * s, d: rz };
    }

    function draw(t) {
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, w, h);
      ctx.globalCompositeOperation = "lighter";

      // Motes streaming towards the viewer.
      var fadeIn = clamp(t / 0.8, 0, 1);
      stars.forEach(function (s) {
        s.z -= 0.0035;
        if (s.z <= 0.02) s.z = 1;
        var px = w / 2 + (s.x / s.z) * w * 0.25;
        var py = h / 2 + (s.y / s.z) * h * 0.25;
        var r = clamp(1.4 / s.z, 1, 7);
        ctx.globalAlpha = fadeIn * clamp(1 - s.z, 0, 1) * 0.8;
        ctx.drawImage(star, px - r, py - r, r * 2, r * 2);
      });

      // Pillar field.
      var out = 1 - easeOut((t - 2.5) / 0.8);
      if (out > 0) {
        var yaw = 0.75 + t * 0.14;
        var s = Math.min(w, h) / (N + 1.5);
        ctx.globalAlpha = 0.5 * out * clamp((t - 0.3) / 1, 0, 1);
        var gr = Math.min(w, h) * 0.9;
        ctx.drawImage(glow, w / 2 - gr, h * 0.58 - gr * 0.7, gr * 2, gr * 1.4);
        var sorted = pillars.map(function (p) {
          var c = project(p.x, 0, p.z, yaw, s);
          return { p: p, d: c.d };
        }).sort(function (a, b) { return a.d - b.d; });

        sorted.forEach(function (it) {
          var p = it.p;
          var grow = easeOutBack((t - p.delay) / 0.9);
          if (grow <= 0) return;
          var hy = p.hgt * grow * 2.2;
          var q = 0.34;
          var corners = [[-q, -q], [q, -q], [q, q], [-q, q]];
          var top = corners.map(function (c) { return project(p.x + c[0], hy, p.z + c[1], yaw, s); });
          var bot = corners.map(function (c) { return project(p.x + c[0], 0, p.z + c[1], yaw, s); });
          ctx.globalAlpha = out;
          // Sides: draw all four, additive blending makes them glow.
          for (var e = 0; e < 4; e++) {
            var n = (e + 1) % 4;
            var g = ctx.createLinearGradient(0, top[e].y, 0, bot[e].y);
            g.addColorStop(0, "rgba(110,150,255,0.32)");
            g.addColorStop(1, "rgba(20,40,160,0.02)");
            ctx.fillStyle = g;
            ctx.beginPath();
            ctx.moveTo(top[e].x, top[e].y);
            ctx.lineTo(top[n].x, top[n].y);
            ctx.lineTo(bot[n].x, bot[n].y);
            ctx.lineTo(bot[e].x, bot[e].y);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = "rgba(190,210,255,0.55)";
          ctx.strokeStyle = "rgba(235,242,255,0.8)";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(top[0].x, top[0].y);
          for (var m = 1; m < 4; m++) ctx.lineTo(top[m].x, top[m].y);
          ctx.closePath();
          ctx.fill();
          ctx.stroke();
        });
      }

      // Horizon flash.
      var fl = t - 2.45;
      if (fl > 0 && fl < 1.4) {
        var wid = easeOut(fl / 0.5) * w;
        var a = fl < 0.5 ? 1 : 1 - (fl - 0.5) / 0.9;
        ctx.globalAlpha = a;
        var lg = ctx.createLinearGradient(w / 2 - wid / 2, 0, w / 2 + wid / 2, 0);
        lg.addColorStop(0, "rgba(140,170,255,0)");
        lg.addColorStop(0.5, "rgba(240,245,255,1)");
        lg.addColorStop(1, "rgba(140,170,255,0)");
        ctx.fillStyle = lg;
        ctx.fillRect(w / 2 - wid / 2, h / 2 - 1, wid, 2);
        ctx.globalAlpha = a * 0.5;
        ctx.drawImage(glow, w / 2 - wid / 2, h / 2 - 60, wid, 120);
      }
      ctx.globalAlpha = 1;
    }

    function frame(now) {
      var t = (now - t0) / 1000;
      draw(t);
      if (!wordShown && t > 2.65) {
        wordShown = true;
        el.classList.add("show-word");
      }
      if (t > 4.6) {
        finish();
        return;
      }
      raf = requestAnimationFrame(frame);
    }

    function finish() {
      if (finished) return;
      finished = true;
      store("session", BOOT_KEY, "1");
      el.classList.add("is-done");
      root.classList.add("revealing");
      // One frame later so the transition starts from the hidden state.
      requestAnimationFrame(function () {
        root.classList.remove("booting");
      });
      timers.push(setTimeout(function () {
        cancelAnimationFrame(raf);
        el.remove();
        root.classList.remove("revealing");
      }, 1400));
      document.removeEventListener("keydown", onKey, true);
      onDone();
    }

    function onKey() {
      finish();
    }

    el.addEventListener("pointerdown", finish);
    document.addEventListener("keydown", onKey, true);
    raf = requestAnimationFrame(frame);
  }

  /* ------------------------------------------------------------------
     Menu: one selected row like a console menu. Arrow keys move the
     selection, Enter opens. Touch and mouse select on contact.
     ------------------------------------------------------------------ */
  function menu() {
    var list = document.querySelector("[data-menu]");
    if (!list) return;
    var items = Array.prototype.slice.call(list.querySelectorAll(".menu-item"));
    var current = -1;

    function select(i, sound) {
      if (i === current) return;
      if (items[current]) items[current].classList.remove("is-active");
      current = i;
      items[i].classList.add("is-active");
      if (sound) Sound.tick();
    }

    items.forEach(function (it, i) {
      it.addEventListener("pointerenter", function (e) {
        if (e.pointerType === "mouse") select(i, true);
      });
      it.addEventListener("pointerdown", function () {
        select(i, false);
      });
      it.addEventListener("focus", function () {
        select(i, true);
      });
      it.addEventListener("click", function (e) {
        if (!Sound.on || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        // Let the chime start before the page changes.
        e.preventDefault();
        Sound.select();
        var href = it.href;
        setTimeout(function () {
          window.location.href = href;
        }, 170);
      });
    });

    document.addEventListener("keydown", function (e) {
      if (e.altKey || e.ctrlKey || e.metaKey || root.classList.contains("card-open")) return;
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      var inside = items.indexOf(document.activeElement);
      var from = inside >= 0 ? inside : current;
      var next = e.key === "ArrowDown" ? from + 1 : from - 1;
      if (inside < 0 && from < 0) next = 0;
      next = (next + items.length) % items.length;
      e.preventDefault();
      items[next].focus();
    });

    select(0, false);
  }

  function clock() {
    var el = document.querySelector("[data-clock]");
    if (!el) return;
    var fmt = new Intl.DateTimeFormat("de-DE", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Berlin" });
    function tick() {
      var now = new Date();
      el.textContent = fmt.format(now);
      el.setAttribute("datetime", now.toISOString());
    }
    tick();
    setInterval(tick, 10000);
  }

  function soundToggle() {
    var btn = document.querySelector("[data-sound]");
    if (!btn) return;
    function label() {
      btn.setAttribute("aria-pressed", Sound.on ? "true" : "false");
      btn.textContent = Sound.on ? "Ton an" : "Ton aus";
    }
    // A stored "on" still needs a gesture before audio may play, so the
    // context is created lazily on the first tap anywhere.
    if (store("local", SOUND_KEY) === "on" && Sound.init()) {
      Sound.on = true;
      var wake = function () {
        Sound.ctx.resume();
        document.removeEventListener("pointerdown", wake, true);
        document.removeEventListener("keydown", wake, true);
      };
      document.addEventListener("pointerdown", wake, true);
      document.addEventListener("keydown", wake, true);
    }
    label();
    btn.addEventListener("click", function () {
      Sound.set(!Sound.on);
      label();
    });
  }

  /* ------------------------------------------------------------------
     Easter egg trigger: Konami code, or five taps on the footer domain.
     The memory card module and its data load only when opened.
     ------------------------------------------------------------------ */
  function egg(scene) {
    var CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
    var pos = 0;
    var taps = 0;
    var tapTimer = 0;
    var loading = false;

    window.PELEDEV = { sound: Sound, scene: scene, cb: config.cb };

    function open() {
      if (window.PeledevCard) {
        window.PeledevCard.toggle();
        return;
      }
      if (loading) return;
      loading = true;
      var s = document.createElement("script");
      s.src = config.memcard;
      s.onload = function () {
        loading = false;
        if (window.PeledevCard) window.PeledevCard.toggle();
      };
      s.onerror = function () {
        loading = false;
      };
      document.head.appendChild(s);
    }

    document.addEventListener("keydown", function (e) {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var k = e.key.length === 1 ? e.key.toLowerCase() : e.key;
      if (k === CODE[pos]) {
        pos += 1;
        if (pos === CODE.length) {
          pos = 0;
          open();
        }
      } else {
        pos = k === CODE[0] ? 1 : 0;
      }
    });

    var spot = document.querySelector("[data-egg-tap]");
    if (spot) {
      spot.addEventListener("click", function () {
        taps += 1;
        clearTimeout(tapTimer);
        tapTimer = setTimeout(function () { taps = 0; }, 2500);
        if (taps >= 5) {
          taps = 0;
          open();
        }
      });
    }
  }

  function startPage() {
    var canvas = document.querySelector(".scene");
    var scene = canvas && canvas.getContext ? Scene(canvas) : { play: function () {}, pause: function () {} };
    menu();
    clock();
    soundToggle();
    egg(scene);
    if (wantsBoot) {
      boot(function () {
        Sound.swell();
      });
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", startPage);
  } else {
    startPage();
  }
})();
