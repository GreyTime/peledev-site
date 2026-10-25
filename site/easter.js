/* Easter Egg: Codeberg-Beiträge als Nachtseite.
   Trigger: Konami-Code oder fuenfmal auf "peledev.de" im Footer tippen.
   Die Daten liegen in codeberg.js und werden erst beim Oeffnen geladen. */
(function () {
  "use strict";
  var STORAGE_ID = "peledev_here_id";
  var STORAGE_PRESSED = "peledev_here_pressed";

  var self = document.currentScript;
  var DATA_URL = (self && self.getAttribute("data-cb")) || "codeberg.js";
  var CODE = ["ArrowUp", "ArrowUp", "ArrowDown", "ArrowDown", "ArrowLeft", "ArrowRight", "ArrowLeft", "ArrowRight", "b", "a"];
  var TAPS = 5;
  var TAP_WINDOW = 2500;
  var NARROW = 520;

  var out = null;
  var data = null;
  var loading = false;
  var pos = 0;
  var taps = 0;
  var tapTimer = 0;
  var lastFocus = null;
  var wide = true;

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
    return d.toLocaleDateString("de-DE", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      timeZone: "UTC"
    });
  }

  function hereUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  function hereGetId() {
    var id = null;
    try { id = localStorage.getItem(STORAGE_ID); } catch (e) { id = null; }
    if (!id) {
      id = hereUuid();
      try { localStorage.setItem(STORAGE_ID, id); } catch (e) {}
    }
    return id;
  }

  function build() {
    var wrap = el("div", "egg");
    wrap.hidden = true;
    wrap.setAttribute("aria-hidden", "true");

    var scrim = el("div", "egg-scrim");
    var panel = el("div", "egg-panel");
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");
    panel.setAttribute("aria-labelledby", "egg-kicker");

    var head = el("div", "egg-head");
    var kicker = el("p", "egg-kicker");
    kicker.id = "egg-kicker";
    kicker.appendChild(el("span", null, "Codeberg"));
    kicker.appendChild(el("span", "egg-kicker-right", "@pele"));
    var close = el("button", "egg-close", "\u00d7");
    close.type = "button";
    close.setAttribute("aria-label", "Nachtseite schlie\u00dfen");
    head.appendChild(kicker);
    head.appendChild(close);

    var body = el("div", "egg-body");

    var totalWrap = el("p", "egg-total");
    var total = el("span", "egg-total-num", "\u2026");
    total.setAttribute("data-cb-total", "");
    totalWrap.appendChild(total);
    totalWrap.appendChild(el("span", "egg-total-unit", "Beitr\u00e4ge"));

    var sub = el("p", "egg-sub");
    sub.setAttribute("data-cb-sub", "");
    var days = el("span", "egg-days", "Daten werden geladen.");
    var range = el("span", "egg-range");
    sub.appendChild(days);
    sub.appendChild(range);

    var months = el("div", "egg-months");
    months.setAttribute("aria-hidden", "true");

    var grid = el("div", "egg-grid");
    grid.setAttribute("data-cb-grid", "");
    grid.setAttribute("role", "img");
    grid.setAttribute("aria-label", "Codeberg-Beitr\u00e4ge der letzten Wochen");

    var legend = el("div", "egg-legend");
    legend.appendChild(el("span", "egg-legend-label", "weniger"));
    for (var i = 0; i < 5; i++) {
      var c = el("span", "egg-cell");
      c.setAttribute("data-level", String(i));
      legend.appendChild(c);
    }
    legend.appendChild(el("span", "egg-legend-label", "mehr"));

    body.appendChild(totalWrap);
    body.appendChild(sub);
    body.appendChild(months);
    body.appendChild(grid);
    body.appendChild(legend);

    var foot = el("div", "egg-foot");

    var hereWrap = el("div", "egg-here");
    var hereBtn = el("button", "egg-here-btn", "I was here");
    hereBtn.type = "button";
    var hereCount = el("span", "egg-here-count", "\u2014");
    hereWrap.appendChild(hereBtn);
    hereWrap.appendChild(hereCount);
    try {
      if (localStorage.getItem(STORAGE_PRESSED) === "1") {
        hereBtn.disabled = true;
        hereBtn.textContent = "Danke";
      }
    } catch (e) {}
    hereBtn.addEventListener("click", function () {
      if (hereBtn.disabled) return;
      hereBtn.disabled = true;
      fetch("/api/press", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: hereGetId() })
      }).then(function (r) { return r.json(); }).then(function (d) {
        if (typeof d.count === "number") {
          hereCount.textContent = new Intl.NumberFormat("de-DE").format(d.count);
        }
        hereBtn.textContent = "Danke";
        try { localStorage.setItem(STORAGE_PRESSED, "1"); } catch (e) {}
      }).catch(function () {
        hereBtn.disabled = false;
      });
    });

    var link = el("a", null, "codeberg.org/pele");
    link.href = "https://codeberg.org/pele";
    link.rel = "noopener";
    foot.appendChild(hereWrap);
    foot.appendChild(link);
    foot.appendChild(el("span", "egg-foot-note", "peledev.de"));

    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    wrap.appendChild(scrim);
    wrap.appendChild(panel);
    document.body.appendChild(wrap);

    close.addEventListener("click", shutdown);
    scrim.addEventListener("click", shutdown);

    // Auf Touch gibt es kein Hover: ein Tipp auf einen belegten Tag
    // schreibt Anzahl und Datum in die Zeile unter der Zahl.
    grid.addEventListener("click", function (ev) {
      var cell = ev.target.closest(".egg-cell");
      if (!cell || !cell.title) return;
      days.textContent = cell.title;
      range.textContent = "";
    });

    return {
      wrap: wrap,
      close: close,
      grid: grid,
      months: months,
      days: days,
      range: range,
      total: total,
      hereBtn: hereBtn,
      hereCount: hereCount
    };
  }

  function level(n, max) {
    if (!n) return 0;
    if (!max) return 1;
    var t = 1 + Math.floor(3 * Math.sqrt(n / max));
    return t > 4 ? 4 : t;
  }

  function render() {
    if (!data) return;
    var to = parseDate(data.to);
    var all = data.weeks || 53;
    var count = window.innerWidth < NARROW && all > 26 ? 26 : all;
    var daysMap = data.days || {};
    var max = 0;
    var key;

    for (key in daysMap) {
      if (daysMap[key] > max) max = daysMap[key];
    }

    // Raster beginnt sonntags, genau count Wochen; Tage nach heute bleiben leer.
    var first = new Date(to.getTime());
    first.setUTCDate(first.getUTCDate() - first.getUTCDay() - 7 * (count - 1));

    out.grid.textContent = "";
    out.months.textContent = "";
    var cells = document.createDocumentFragment();
    var labels = document.createDocumentFragment();
    var d = new Date(first.getTime());
    var lastMonth = -1;
    var pendingMonth = false;
    var lastLabel = -9;
    var total = 0;
    var active = 0;

    for (var col = 0; col < count; col++) {
      var month = d.getUTCMonth();
      var label = el("span", "egg-month");
      if (month !== lastMonth) {
        lastMonth = month;
        pendingMonth = true;
      }
      // Mindestens zwei Spalten Abstand, sonst ueberlappen die Labels.
      if (pendingMonth && col - lastLabel >= 2) {
        label.textContent = d.toLocaleDateString("de-DE", { month: "short", timeZone: "UTC" });
        pendingMonth = false;
        lastLabel = col;
      }
      labels.appendChild(label);

      for (var row = 0; row < 7; row++) {
        var k = iso(d);
        var n = daysMap[k] || 0;
        var cell = el("span", "egg-cell");
        cell.setAttribute("data-level", String(level(n, max)));
        if (d.getTime() > to.getTime()) cell.setAttribute("data-empty", "");
        if (n) {
          total += n;
          active += 1;
          cell.title = n + (n === 1 ? " Beitrag am " : " Beitr\u00e4ge am ") + germanDate(d);
          cell.style.animationDelay = col * 6 + "ms";
        }
        cells.appendChild(cell);
        d.setUTCDate(d.getUTCDate() + 1);
      }
    }
    out.grid.appendChild(cells);
    out.months.appendChild(labels);

    out.total.textContent = fmt(total);
    out.days.textContent =
      active === 0
        ? "Keine Beitr\u00e4ge"
        : active === 1
        ? "an einem Tag"
        : "an " + fmt(active) + " Tagen";
    out.range.textContent = germanDate(first) + " \u2013 " + germanDate(to);
    out.grid.setAttribute(
      "aria-label",
      fmt(total) + " Beitr\u00e4ge an " + fmt(active) + " Tagen auf Codeberg"
    );
  }

  function fail() {
    loading = false;
    out.total.textContent = "\u2014";
    out.days.textContent = "Daten gerade nicht erreichbar.";
    out.range.textContent = "";
    out.grid.textContent = "";
    out.months.textContent = "";
  }

  function load() {
    if (data) {
      render();
      return;
    }
    if (loading) return;
    loading = true;
    var s = document.createElement("script");
    s.src = DATA_URL;
    s.onload = function () {
      loading = false;
      if (window.PELEDEV_CB) {
        data = window.PELEDEV_CB;
        render();
      } else {
        fail();
      }
    };
    s.onerror = function () {
      fail();
    };
    document.head.appendChild(s);
  }

  function openPanel() {
    if (!out) out = build();
    lastFocus = document.activeElement;
    out.wrap.hidden = false;
    out.wrap.setAttribute("aria-hidden", "false");
    document.documentElement.classList.add("egg-open");
    out.close.focus({ preventScroll: true });
    fetch("/api/count").then(function (r) { return r.json(); }).then(function (d) {
      if (out && typeof d.count === "number") {
        out.hereCount.textContent = new Intl.NumberFormat("de-DE").format(d.count);
      }
    }).catch(function () {});
    load();
  }

  function shutdown() {
    if (!out || out.wrap.hidden) return;
    out.wrap.hidden = true;
    out.wrap.setAttribute("aria-hidden", "true");
    document.documentElement.classList.remove("egg-open");
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
  }

  function toggle() {
    if (out && !out.wrap.hidden) shutdown();
    else openPanel();
  }

  function onKey(ev) {
    if (ev.key === "Escape") {
      shutdown();
      return;
    }
    if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
    var k = ev.key.length === 1 ? ev.key.toLowerCase() : ev.key;
    if (k === CODE[pos]) {
      pos += 1;
      if (pos === CODE.length) {
        pos = 0;
        toggle();
      }
    } else {
      pos = k === CODE[0] ? 1 : 0;
    }
  }

  function onTap(ev) {
    if (out && !out.wrap.hidden) return;
    if (ev.target.closest("a,button")) return;
    taps += 1;
    window.clearTimeout(tapTimer);
    tapTimer = window.setTimeout(function () {
      taps = 0;
    }, TAP_WINDOW);
    if (taps >= TAPS) {
      taps = 0;
      window.clearTimeout(tapTimer);
      toggle();
    }
  }

  function onResize() {
    if (!out || out.wrap.hidden) return;
    var nowWide = window.innerWidth >= NARROW;
    if (nowWide !== wide) {
      wide = nowWide;
      render();
    }
  }

  function start() {
    wide = window.innerWidth >= NARROW;
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    var spot = document.querySelector("[data-egg-tap]");
    if (spot) spot.addEventListener("click", onTap);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", start);
  } else {
    start();
  }
})();
