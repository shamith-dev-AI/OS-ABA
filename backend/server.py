"""
Web server for the Smart Restaurant Order Buffer dashboard.

- Runs the synchronization Engine (producer_consumer.py) in this process.
- Streams every engine event + state snapshot to browsers via Server-Sent Events.
- Accepts commands at POST /api/command.
- Serves the prebuilt dashboard from ../static.

The server keeps NO buffer of its own: it only caches the last snapshot the
engine reported (so a newly opened tab can draw immediately) and recent log lines.

Standard library only:  python server.py   ->  http://localhost:8080
"""
from __future__ import annotations

import json
import mimetypes
import os
import queue
import threading
from collections import deque
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import unquote, urlparse

from producer_consumer import Engine

ROOT = Path(__file__).resolve().parent.parent
STATIC_DIR = ROOT / "static"
PORT = int(os.environ.get("PORT", "8080"))
LOG_HISTORY = 300

clients: set[queue.Queue] = set()
clients_lock = threading.Lock()
recent_events: deque = deque(maxlen=LOG_HISTORY)
last_state: dict | None = None


def on_engine_message(msg: dict) -> None:
    """Called by the engine (in order) for every event and snapshot."""
    global last_state
    if msg["type"] == "state":
        last_state = msg
    else:
        recent_events.append(msg)
    frame = f"event: {msg['type']}\ndata: {json.dumps(msg, separators=(',', ':'))}\n\n".encode()
    with clients_lock:
        for q in list(clients):
            try:
                q.put_nowait(frame)
            except queue.Full:            # a stalled browser tab; drop it
                clients.discard(q)


engine = Engine(listener=on_engine_message)


def build_command(body: dict) -> dict | None:
    """Only these exact command shapes reach the engine."""
    cmd = str(body.get("cmd", "")).upper()
    if cmd in ("START", "PAUSE", "RESUME", "RESET", "ADD", "COLLECT", "STATE"):
        return {"cmd": cmd}
    if cmd == "AUTO":
        return {"cmd": cmd, "value": bool(body.get("value"))}
    try:
        if cmd == "SPEED" and body.get("target") in ("producer", "consumer"):
            return {"cmd": cmd, "target": body["target"], "ms": int(float(body["ms"]))}
        if cmd == "HOLD":
            return {"cmd": cmd, "ms": int(float(body["ms"]))}
    except (KeyError, TypeError, ValueError):
        return None
    return None


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def log_message(self, fmt, *args):     # keep the console quiet
        pass

    def _json(self, status: int, obj) -> None:
        data = json.dumps(obj).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # ---------------------------------------------------------------- GET
    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/api/events":
            return self._sse()
        if path == "/api/state":
            return self._json(200, last_state)
        if path == "/api/events/recent":
            return self._json(200, list(recent_events))
        if path.startswith("/api/"):
            return self._json(404, {"ok": False, "error": "Not found"})
        self._static(path)

    def _sse(self):
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("Connection", "keep-alive")
        self.end_headers()
        q: queue.Queue = queue.Queue(maxsize=20000)
        try:
            self.wfile.write(f"event: history\ndata: {json.dumps(list(recent_events))}\n\n".encode())
            if last_state:
                self.wfile.write(f"event: state\ndata: {json.dumps(last_state)}\n\n".encode())
            self.wfile.flush()
            with clients_lock:
                clients.add(q)
            while True:
                try:
                    frame = q.get(timeout=15)
                except queue.Empty:
                    frame = b": ping\n\n"
                self.wfile.write(frame)
                self.wfile.flush()
        except (BrokenPipeError, ConnectionResetError, OSError):
            pass
        finally:
            with clients_lock:
                clients.discard(q)

    def _static(self, path: str):
        if not STATIC_DIR.exists():
            return self._json(404, {"error": "static/ folder missing"})
        file = (STATIC_DIR / unquote(path).lstrip("/")).resolve()
        if STATIC_DIR.resolve() not in file.parents and file != STATIC_DIR.resolve():
            return self._json(403, {"error": "forbidden"})
        if not file.is_file():
            file = STATIC_DIR / "index.html"
        data = file.read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", mimetypes.guess_type(file.name)[0] or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    # --------------------------------------------------------------- POST
    def do_POST(self):
        if urlparse(self.path).path != "/api/command":
            return self._json(404, {"ok": False, "error": "Not found"})
        try:
            length = min(int(self.headers.get("Content-Length", 0)), 4096)
            body = json.loads(self.rfile.read(length) or b"{}")
        except (ValueError, json.JSONDecodeError):
            body = None
        command = build_command(body) if isinstance(body, dict) else None
        if not command:
            return self._json(400, {"ok": False, "error": "Unknown or malformed command"})
        engine.command(**command)
        self._json(202, {"ok": True, "sent": command})


def main() -> None:
    mimetypes.add_type("text/javascript", ".js")
    mimetypes.add_type("text/css", ".css")
    server = ThreadingHTTPServer((os.environ.get("HOST", "127.0.0.1"), PORT), Handler)
    server.daemon_threads = True
    engine.emit(None, "READY", 0, f"Python engine ready (pid {os.getpid()}). Buffer capacity 5.")
    print(f"Dashboard running at http://127.0.0.1:{PORT}  (Ctrl+C to stop)", flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down: joining producer and consumer threads...", flush=True)
    finally:
        engine.stop()
        server.server_close()
        print("Engine shut down cleanly.", flush=True)


if __name__ == "__main__":
    main()
