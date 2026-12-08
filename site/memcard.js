/* Easter egg: Codeberg contributions as a memory card browser.
   Every day is a tile on an isometric field, active days rise as
   towers. Loaded by app.js on first open; the data comes from
   codeberg.js, written by scripts/codeberg-heatmap.py. */
(function () {
  "use strict";

  var env = window.PELEDEV || {};
  var REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var NARROW = 620;
  var root = document.documentElement;

  var ui = null;
  var data = null;
  var loading = false;
  var lastFocus = null;
  var raf = 0;

  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function fmt(n) {
    return new Intl.NumberFormat("de-DE").format(n);
  }

  function parseDate(s) {
    var p = String(s).split("-");
    return new Date(Date.UTC(+p[0], +p[1] - 1, +p[2]));
  }

  function iso(d) {
    return d.toISOString().slice(0, 10);
  }

  function germanDate(d) {
    return d.toLocaleDateString("de-DE", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  }

  function build() {
    var wrap = el("div", "card");
    wrap.hidden = true;

    var scrim = el("div", "card-scrim");
    var panel = el("div", "card-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "card-title");

    var head = el("div", "card-head");
    var title = el("p", "kicker", "Speicherkarte · Steckplatz 1");
    title.id = "card-title";
    var close = el("button", "card-close", "×");
    close.type = "button";
    close.setAttribute("aria-label", "Speicherkarte schließen");
    head.appendChild(title);
    head.appendChild(close);

    var body = el("div", "card-body");
    var total = el("p", "card-total");
    var num = el("span", "card-num", "…");
    total.appendChild(num);
    total.appendChild(el("span", "card-unit", "Beiträge auf Codeberg"));
    var sub = el("p", "card-sub", "Daten werden geladen.");
    var field = el("canvas", "card-field");
    field.setAttribute("role", "img");
    body.appendChild(total);
    body.appendChild(sub);
    body.appendChild(field);

    var foot = el("div", "card-foot");
    var link = el("a", null, "codeberg.org/pele");
    link.href = "https://codeberg.org/pele";
    link.rel = "noopener";
    var stamp = el("span", null, "");
    foot.appendChild(link);
    foot.appendChild(stamp);

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    wrap.appendChild(scrim);
    wrap.appendChild(panel);
    document.body.appendChild(wrap);

    close.addEventListener("click", hide);
    scrim.addEventListener("click", hide);
    panel.addEventListener("keydown", trapFocus);

    return { wrap: wrap, panel: panel, close: close, link: link, num: num, sub: sub, field: field, stamp: stamp };
  }

  function trapFocus(e) {
    if (e.key !== "Tab") return;
    var first = ui.close;
    var last = ui.link;
    if (e.shiftKey && document.activeElement === first) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && document.activeElement === last) {
      e.preventDefault();
      first.focus();
    }
  }

  function level(n, max) {
    if (!n) return 0;
    if (!max) return 1;
    return Math.min(4, 1 + Math.floor(3 * Math.sqrt(n / max)));
  }

  // Build the day grid: columns are weeks starting on Sunday.
  function cells() {
    var to = parseDate(data.to);
    var weeks = window.innerWidth < NARROW ? Math.min(26, data.weeks || 53) : data.weeks || 53;
    var days = data.days || {};
    var max = 0;
    for (var k in days) if (days[k] > max) max = days[k];

    var first = new Date(to.getTime());
    first.setUTCDate(first.getUTCDate() - first.getUTCDay() - 7 * (weeks - 1));
    var out = [];
    var d = new Date(first.getTime());
    var total = 0;
    var active = 0;
    var best = null;
    for (var col = 0; col < weeks; col++) {
      for (var row = 0; row < 7; row++) {
        var n = days[iso(d)] || 0;
        var future = d.getTime() > to.getTime();
        if (n) {
          total += n;
          active += 1;
          if (!best || n > best.n) best = { n: n, d: new Date(d.getTime()) };
        }
        out.push({ col: col, row: row, n: n, lvl: level(n, max), future: future });
        d.setUTCDate(d.getUTCDate() + 1);
      }
    }
    return { list: out, weeks: weeks, total: total, active: active, best: best, first: first, to: to };
  }

  function drawField(grid, t) {
    var canvas = ui.field;
    var ctx = canvas.getContext("2d");
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var cw = canvas.clientWidth;
    var ch = canvas.clientHeight;
    if (canvas.width !== Math.round(cw * dpr)) {
      canvas.width = Math.round(cw * dpr);
      canvas.height = Math.round(ch * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);

    // Dimetric axes: weeks run right and slightly up, weekdays run down-right.
    var cols = grid.weeks;
    // Tile size fits both width and height; the tallest tower is TOWER
    // tiles high, so field plus towers always stay inside the canvas.
    var TOWER = 10;
    var s = Math.min(
      (cw * 0.94) / (cols + 7 * 0.6),
      (ch * 0.84) / (cols * 0.18 + 7 * 0.42 + TOWER)
    );
    var H = TOWER * s;
    var ox = (cw - (cols + 7 * 0.6) * s) / 2;
    var oy = ch * 0.94 - 7 * 0.42 * s;

    function pt(c, r, y) {
      return { x: ox + c * s + r * s * 0.6, y: oy - c * s * 0.18 + r * s * 0.42 - y };
    }

    ctx.globalCompositeOperation = "lighter";
    var sorted = grid.list.slice().sort(function (a, b) {
      return (a.row - a.col) - (b.row - b.col) || a.col - b.col;
    });

    sorted.forEach(function (c) {
      var grow = REDUCED ? 1 : Math.min(1, Math.max(0, (t - c.col * 0.012) / 0.7));
      grow = 1 - Math.pow(1 - grow, 3);
      var g = 0.12;
      var top0 = pt(c.col + g, c.row + g, 0);
      var top1 = pt(c.col + 1 - g, c.row + g, 0);
      var top2 = pt(c.col + 1 - g, c.row + 1 - g, 0);
      var top3 = pt(c.col + g, c.row + 1 - g, 0);
      if (c.future) {
        ctx.strokeStyle = "rgba(120,155,255,0.08)";
        ctx.beginPath();
        ctx.moveTo(top0.x, top0.y);
        ctx.lineTo(top1.x, top1.y);
        ctx.lineTo(top2.x, top2.y);
        ctx.lineTo(top3.x, top3.y);
        ctx.closePath();
        ctx.stroke();
        return;
      }
      var hgt = c.n ? (0.12 + (c.lvl / 4) * 0.88) * H * grow : 0;
      var lift = function (p) { return { x: p.x, y: p.y - hgt }; };
      var a = lift(top0), b = lift(top1), cc = lift(top2), d = lift(top3);
      if (hgt > 0) {
        // Left and right visible faces.
        var gl = ctx.createLinearGradient(0, d.y, 0, top3.y);
        gl.addColorStop(0, "rgba(110,150,255,0.55)");
        gl.addColorStop(1, "rgba(30,60,200,0.08)");
        ctx.fillStyle = gl;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(d.x, d.y);
        ctx.lineTo(top3.x, top3.y);
        ctx.lineTo(top0.x, top0.y);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(d.x, d.y);
        ctx.lineTo(cc.x, cc.y);
        ctx.lineTo(top2.x, top2.y);
        ctx.lineTo(top3.x, top3.y);
        ctx.closePath();
        ctx.fill();
      }
      ctx.fillStyle = c.n ? "rgba(200,218,255,0.75)" : "rgba(70,100,220,0.16)";
      ctx.strokeStyle = c.n ? "rgba(240,245,255,0.9)" : "rgba(120,155,255,0.18)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.lineTo(cc.x, cc.y);
      ctx.lineTo(d.x, d.y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      if (c.n && hgt > 0) {
        var gx = (a.x + cc.x) / 2;
        var gy = (a.y + cc.y) / 2;
        var r = s * 3;
        var glow = ctx.createRadialGradient(gx, gy, 0, gx, gy, r);
        glow.addColorStop(0, "rgba(140,175,255,0.35)");
        glow.addColorStop(1, "rgba(140,175,255,0)");
        ctx.fillStyle = glow;
        ctx.fillRect(gx - r, gy - r, r * 2, r * 2);
      }
    });
    ctx.globalCompositeOperation = "source-over";
  }

  function render() {
    if (!data) return;
    var grid = cells();
    ui.num.textContent = fmt(grid.total);
    var parts = [];
    parts.push(grid.active === 1 ? "an einem Tag" : "an " + fmt(grid.active) + " Tagen");
    parts.push(germanDate(grid.first) + " – " + germanDate(grid.to));
    if (grid.best) parts.push("Höchster Tag: " + fmt(grid.best.n) + " am " + germanDate(grid.best.d));
    ui.sub.textContent = parts.join(" · ");
    ui.field.setAttribute("aria-label", fmt(grid.total) + " Beiträge an " + fmt(grid.active) + " Tagen, als Turmfeld dargestellt");
    ui.stamp.textContent = data.updated ? "Stand " + germanDate(parseDate(data.updated)) : "";

    cancelAnimationFrame(raf);
    var t0 = performance.now();
    var frame = function (now) {
      var t = (now - t0) / 1000;
      drawField(grid, t);
      if (!REDUCED && t < 1.6 && !ui.wrap.hidden) raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
  }

  function fail() {
    loading = false;
    ui.num.textContent = "—";
    ui.sub.textContent = "Speicherkarte gerade nicht lesbar.";
  }

  function load() {
    if (data) {
      render();
      return;
    }
    if (loading) return;
    loading = true;
    var s = document.createElement("script");
    s.src = env.cb || "codeberg.js";
    s.onload = function () {
      loading = false;
      if (window.PELEDEV_CB) {
        data = window.PELEDEV_CB;
        render();
      } else {
        fail();
      }
    };
    s.onerror = fail;
    document.head.appendChild(s);
  }

  function show() {
    if (!ui) ui = build();
    lastFocus = document.activeElement;
    ui.wrap.hidden = false;
    root.classList.add("card-open");
    if (env.scene) env.scene.pause();
    if (env.sound) env.sound.card();
    ui.close.focus({ preventScroll: true });
    load();
  }

  function hide() {
    if (!ui || ui.wrap.hidden) return;
    ui.wrap.hidden = true;
    root.classList.remove("card-open");
    cancelAnimationFrame(raf);
    if (env.scene) env.scene.play();
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  var wasNarrow = window.innerWidth < NARROW;
  window.addEventListener("resize", function () {
    if (!ui || ui.wrap.hidden) return;
    var narrow = window.innerWidth < NARROW;
    if (narrow !== wasNarrow) {
      wasNarrow = narrow;
      render();
    } else if (data) {
      drawField(cells(), 99);
    }
  });

  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") hide();
  });

  window.PeledevCard = {
    toggle: function () {
      if (ui && !ui.wrap.hidden) hide();
      else show();
    }
  };
})();
