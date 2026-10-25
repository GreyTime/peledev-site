(function () {
  "use strict";
  var STORAGE_ID = "peledev_here_id";
  var STORAGE_PRESSED = "peledev_here_pressed";
  var countEl = document.getElementById("here-count");
  var btn = document.getElementById("here-btn");
  if (!btn || !countEl) return;

  function uuid() {
    if (window.crypto && typeof window.crypto.randomUUID === "function") {
      return window.crypto.randomUUID();
    }
    return "id-" + Math.random().toString(36).slice(2) + Date.now().toString(36);
  }
  function getId() {
    var id = null;
    try { id = localStorage.getItem(STORAGE_ID); } catch (e) { id = null; }
    if (!id) {
      id = uuid();
      try { localStorage.setItem(STORAGE_ID, id); } catch (e) {}
    }
    return id;
  }
  function setCount(n) {
    countEl.textContent = new Intl.NumberFormat("de-DE").format(n);
  }
  function markPressed() {
    btn.disabled = true;
    btn.textContent = "Danke";
    try { localStorage.setItem(STORAGE_PRESSED, "1"); } catch (e) {}
  }
  try {
    if (localStorage.getItem(STORAGE_PRESSED) === "1") markPressed();
  } catch (e) {}

  fetch("/api/count").then(function (r) { return r.json(); }).then(function (d) {
    if (typeof d.count === "number") setCount(d.count);
  }).catch(function () {});

  btn.addEventListener("click", function () {
    if (btn.disabled) return;
    btn.disabled = true;
    fetch("/api/press", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: getId() })
    }).then(function (r) { return r.json(); }).then(function (d) {
      if (typeof d.count === "number") setCount(d.count);
      markPressed();
    }).catch(function () {
      btn.disabled = false;
    });
  });
})();
