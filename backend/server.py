#!/usr/bin/env python3
"""Tiny 'I was here' counter backend for peledev.de."""
import json
import os
import sqlite3
import threading
import time
import urllib.request
import urllib.error
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from urllib.parse import urlparse

DB_PATH = os.environ.get("DB_PATH", "/data/here.db")
PORT = int(os.environ.get("PORT", "8080"))
NTFY_URL = os.environ.get("NTFY_URL", "").rstrip("/")
NTFY_TOPIC = os.environ.get("NTFY_TOPIC", "").strip()
NTFY_TOKEN = os.environ.get("NTFY_TOKEN", "").strip()

lock = threading.Lock()
notify_lock = threading.Lock()
last_notify = 0.0


def init_db():
    os.makedirs(os.path.dirname(DB_PATH) or ".", exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.execute(
        "CREATE TABLE IF NOT EXISTS presses "
        "(device_id TEXT PRIMARY KEY, created_at INTEGER NOT NULL)"
    )
    conn.commit()
    conn.close()


def current_count(conn):
    return conn.execute("SELECT COUNT(*) FROM presses").fetchone()[0]


def send_ntfy(count):
    global last_notify
    if not NTFY_URL or not NTFY_TOPIC:
        return
    with notify_lock:
        now = time.time()
        if now - last_notify < 3:
            return
        last_notify = now
    url = NTFY_URL
    payload = {
        "topic": NTFY_TOPIC,
        "title": "I was here",
        "message": f"Neuer Besucher. Zaehler: {count}",
        "priority": 3,
        "tags": ["wave"],
    }
    data = json.dumps(payload).encode("utf-8")
    req = urllib.request.Request(url, data=data, method="POST")
    req.add_header("Content-Type", "application/json")
    if NTFY_TOKEN:
        req.add_header("Authorization", f"Bearer {NTFY_TOKEN}")
    try:
        with urllib.request.urlopen(req, timeout=5) as resp:
            body = resp.read()
            print(f"ntfy send ok: {resp.status} {body[:120]!r}", flush=True)
    except Exception as e:
        print(f"ntfy send failed: {e}", flush=True)


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _send(self, code, obj):
        data = json.dumps(obj).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/health":
            self._send(200, {"ok": True})
            return
        if path == "/api/count":
            conn = sqlite3.connect(DB_PATH)
            n = current_count(conn)
            conn.close()
            self._send(200, {"count": n})
            return
        self._send(404, {"error": "not found"})

    def do_POST(self):
        path = urlparse(self.path).path
        if path != "/api/press":
            self._send(404, {"error": "not found"})
            return
        length = int(self.headers.get("Content-Length", "0"))
        if length < 0 or length > 1024:
            self._send(413, {"error": "too large"})
            return
        try:
            body = json.loads(self.rfile.read(length) or b"{}")
        except Exception:
            self._send(400, {"error": "bad json"})
            return
        device_id = body.get("id")
        if not isinstance(device_id, str) or not (8 <= len(device_id) <= 128):
            self._send(400, {"error": "bad id"})
            return
        if not all(c.isalnum() or c in "-_" for c in device_id):
            self._send(400, {"error": "bad id"})
            return
        pressed = False
        with lock:
            conn = sqlite3.connect(DB_PATH)
            try:
                conn.execute(
                    "INSERT INTO presses (device_id, created_at) VALUES (?, ?)",
                    (device_id, int(time.time())),
                )
                conn.commit()
                pressed = True
            except sqlite3.IntegrityError:
                pressed = False
            n = current_count(conn)
            conn.close()
        if pressed:
            print(f"starting ntfy thread for count {n}", flush=True)
            threading.Thread(target=send_ntfy, args=(n,), daemon=True).start()
        self._send(200, {"count": n, "pressed": pressed})

    def log_message(self, fmt, *args):
        return


if __name__ == "__main__":
    init_db()
    httpd = ThreadingHTTPServer(("0.0.0.0", PORT), Handler)
    print(f"here-api listening on {PORT}", flush=True)
    print(f"ntfy configured: {bool(NTFY_URL and NTFY_TOPIC)}", flush=True)
    httpd.serve_forever()
