"""KeyGrip server: serves your remote page and passes its commands to the devices in your config.

Run:   python -I server/keygrip.py                     (reads local/config.json)
       python -I server/keygrip.py --config my.json
Then open http://<this-computer>:8765/ on the phone or tablet.

Standard library only. Home network only: there is no login, so never expose the port to the internet.
"""
import argparse
import importlib
import importlib.util
import json
import mimetypes
import socket
import ssl
import sys
import threading
import time
import urllib.parse
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))   # python -I leaves the script's own folder off the import path

mimetypes.add_type("text/javascript", ".js")   # Windows can map .js to text/plain, which breaks modules
mimetypes.add_type("text/css", ".css")
mimetypes.add_type("image/svg+xml", ".svg")
# Only page files go out, so a config or a script sitting next to a page is never served
WEB_FILES = {".html", ".js", ".css", ".svg", ".png", ".jpg", ".webp", ".gif", ".ico", ".woff2", ".crt"}   # .crt: a home certificate the tablet can install for https
# Video and art the "media" folders may hand out (to the TV box's player), with byte ranges so it can seek
MEDIA_FILES = {".mkv": "video/x-matroska", ".mp4": "video/mp4", ".webm": "video/webm", ".jpg": "image/jpeg",
               ".png": "image/png", ".webp": "image/webp"}
MEDIA_CHUNK = 1 << 20
EVENT_PING = 15.0     # s: an /api/events stream sends something at least this often
EVENT_GATHER = 0.05   # s to wait after a change so a burst goes out as one event


def load_device(spec):
    """A device type is a module in server/devices, or a file in local/devices (your own, never committed)."""
    kind = spec["type"]
    local = ROOT / "local" / "devices" / f"{kind}.py"
    if local.is_file():
        s = importlib.util.spec_from_file_location(f"local_devices.{kind}", local)
        mod = importlib.util.module_from_spec(s)
        s.loader.exec_module(mod)
    else:
        mod = importlib.import_module(f"devices.{kind}")
    return mod.Device(spec)


class App:
    def __init__(self, config):
        self.config = config
        self.devices = [load_device(spec) for spec in config.get("devices", [])]
        self.state = {d.key: None for d in self.devices}
        self.changed = threading.Condition()   # wakes the /api/events streams
        self.version = 0
        self.routes = {}
        for d in self.devices:
            d.publish = (lambda key: lambda value: self.set_state(key, value))(d.key)
            for a in d.actions:
                self.routes[a] = d
        self.page = (ROOT / config.get("page", "examples/theater")).resolve()
        # Folders the server may hand out files from: URL prefix -> folder
        self.static = {"/widgets/": ROOT / "widgets", "/demo/": ROOT / "demo", "/local/": ROOT / "local" / "web"}
        # Optional big-file folders (preshow clips): URL prefix -> folder, from the config's "media"
        self.media = {p if p.endswith("/") else p + "/": Path(f) for p, f in config.get("media", {}).items()}

    def start(self):
        for d in self.devices:
            d.start(self.state)

    def set_state(self, key, value):
        with self.changed:
            self.state[key] = value
            self.version += 1
            self.changed.notify_all()

    def wait_change(self, seen, timeout):
        """Block until the state moves past version `seen` (or timeout). Returns the current version."""
        with self.changed:
            self.changed.wait_for(lambda: self.version != seen, timeout)
            return self.version

    def snapshot(self):
        out = {d.key: d.view(self.state.get(d.key)) for d in self.devices}
        out["devices"] = [d.key for d in self.devices]
        out["t"] = time.time()
        return out

    def act(self, q):
        dev = self.routes.get(q.get("a", ""))
        if not dev:
            return {"ok": False, "error": "unknown command"}
        try:
            return dev.act(q)
        except (OSError, ValueError) as e:
            return {"ok": False, "error": str(e)[:120]}
        finally:
            if dev.reread_after_act:
                dev.nudge()   # re-read it soon so every screen sees the change

    def media_for(self, path):
        """Map a URL path to a clip in one of the media folders, with the same plain-name rules as page files."""
        for prefix, folder in self.media.items():
            if path.startswith(prefix):
                rel = urllib.parse.unquote(path[len(prefix):])
                if not rel or ":" in rel or "\\" in rel or rel.startswith("/") or "//" in rel or ".." in rel.split("/"):
                    return None
                base = folder.resolve()
                f = (base / rel).resolve()
                ok = f.is_file() and f.is_relative_to(base) and f.suffix.lower() in MEDIA_FILES
                return f if ok else None
        return None

    def file_for(self, path):
        """Map a URL path to a file, only inside the page folder and the static folders."""
        if path in ("/", "/index.html"):
            return self.page / "index.html"
        for prefix, folder in self.static.items():
            if path.startswith(prefix):
                base, rel = folder.resolve(), path[len(prefix):] or "index.html"
                break
        else:
            base, rel = self.page, path.lstrip("/")
        rel = urllib.parse.unquote(rel)
        # Plain relative names only: no drive letters, backslashes, network paths or "..", checked
        # before the disk is touched (a \\host\share path would make Windows reach out to that host)
        if ":" in rel or "\\" in rel or rel.startswith("/") or "//" in rel or ".." in rel.split("/"):
            return None
        f = (base / rel).resolve()
        if f.is_dir():
            f = f / "index.html"
        ok = f.is_file() and f.is_relative_to(base) and f.suffix.lower() in WEB_FILES
        return f if ok else None


def make_handler(app):
    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def send_body(self, body, ctype, code=200):
            self.send_response(code)
            self.send_header("Content-Type", ctype)
            self.send_header("Cache-Control", "no-store")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def send_json(self, obj, code=200):
            self.send_body(json.dumps(obj).encode(), "application/json", code)

        def do_GET(self):
            path = urllib.parse.urlparse(self.path).path
            if path == "/api/state":
                self.send_json(app.snapshot())
                return
            if path == "/api/events":
                self.stream_events()
                return
            if any(path.startswith(p) for p in app.media):
                self.send_media(app.media_for(path))
                return
            f = app.file_for(path)
            if f is None:
                self.send_json({"error": "not found"}, 404)
                return
            ctype = mimetypes.guess_type(f.name)[0] or "application/octet-stream"
            if ctype.startswith("text/") or ctype.endswith(("javascript", "json", "svg+xml")):
                ctype += "; charset=utf-8"
            self.send_body(f.read_bytes(), ctype)

        def do_HEAD(self):
            path = urllib.parse.urlparse(self.path).path
            if any(path.startswith(p) for p in app.media):
                self.send_media(app.media_for(path), head=True)
            else:
                self.send_json({"error": "not found"}, 404)

        def send_media(self, f, head=False):
            """A clip, whole or one byte range (players ask for ranges to seek and to read the index at the end)."""
            if f is None:
                self.send_json({"error": "not found"}, 404)
                return
            size = f.stat().st_size
            start, end, code = 0, size - 1, 200
            rng = self.headers.get("Range", "")
            if rng.startswith("bytes="):
                a, _, b = rng[6:].split(",")[0].strip().partition("-")
                try:
                    if a:
                        start, end = int(a), min(int(b), size - 1) if b else size - 1
                    elif b:
                        start = max(0, size - int(b))
                except ValueError:
                    start, end = 0, size - 1
                if start >= size or start > end:
                    self.send_response(416)
                    self.send_header("Content-Range", f"bytes */{size}")
                    self.end_headers()
                    return
                code = 206
            self.send_response(code)
            self.send_header("Content-Type", MEDIA_FILES[f.suffix.lower()])
            self.send_header("Accept-Ranges", "bytes")
            self.send_header("Content-Length", str(end - start + 1))
            if code == 206:
                self.send_header("Content-Range", f"bytes {start}-{end}/{size}")
            self.end_headers()
            if head:
                return
            try:
                with f.open("rb") as fh:
                    fh.seek(start)
                    left = end - start + 1
                    while left > 0:
                        chunk = fh.read(min(MEDIA_CHUNK, left))
                        if not chunk:
                            break
                        self.wfile.write(chunk)
                        left -= len(chunk)
            except OSError:
                pass   # the player hung up (seek, skip, stop)

        def stream_events(self):
            """Server-sent events: the whole state each time it changes, so screens update at once."""
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.send_header("Cache-Control", "no-store")
            self.end_headers()
            seen, last, sent = -1, None, 0.0
            try:
                while True:
                    seen = app.wait_change(seen, EVENT_PING)
                    time.sleep(EVENT_GATHER)   # a burst of receiver lines goes out as one event
                    snap = app.snapshot()
                    body = json.dumps({k: v for k, v in snap.items() if k != "t"})
                    # Unchanged state still goes out every EVENT_PING s: the page counts on it to know
                    # the stream is alive, and a write is how a screen that went away is noticed
                    if body != last or time.time() - sent >= EVENT_PING:
                        last, sent = body, time.time()
                        self.wfile.write(f"data: {json.dumps(snap)}\n\n".encode())
                        self.wfile.flush()
            except OSError:
                pass   # the screen went away

        def do_POST(self):
            url = urllib.parse.urlparse(self.path)
            if url.path != "/api/act":
                self.send_json({"error": "not found"}, 404)
                return
            q = {k: v[0] for k, v in urllib.parse.parse_qs(url.query).items()}
            size = int(self.headers.get("Content-Length") or 0)
            if size > MAX_BODY:
                self.send_json({"ok": False, "error": "too big"}, 413)
                return
            if size:
                q["_body"] = self.rfile.read(size)   # for example a voice recording
                q["_type"] = self.headers.get("Content-Type", "")
            res = app.act(q)
            self.send_json(res, 200 if res.get("ok") else 409)

    return Handler


MAX_BODY = 20 * 1024 * 1024


class Server(ThreadingHTTPServer):
    """Answers plain http and, if the config has a "tls" certificate, https on the same port.

    Browsers only allow the microphone on https pages, but switching the port would break every pinned
    icon. A TLS connection always opens with byte 0x16, so each connection is peeked and wrapped if needed.
    """
    daemon_threads = True

    def __init__(self, addr, handler, tls=None):
        super().__init__(addr, handler)
        self.tls = None
        if tls:
            self.tls = ssl.create_default_context(ssl.Purpose.CLIENT_AUTH)
            self.tls.load_cert_chain(ROOT / tls["cert"], ROOT / tls["key"])

    def finish_request(self, request, client_address):
        # Runs on the connection's own thread, so a slow client can't hold up the others.
        if self.tls:
            try:
                request.settimeout(15)
                first = request.recv(1, socket.MSG_PEEK)
                request.settimeout(None)
                if first == b"\x16":
                    request = self.tls.wrap_socket(request, server_side=True)
            except (OSError, ssl.SSLError):
                return   # a refused certificate or a dropped connection: nothing to answer
        super().finish_request(request, client_address)


def main():
    ap = argparse.ArgumentParser(description="KeyGrip home theater remote server")
    ap.add_argument("--config", default=str(ROOT / "local" / "config.json"))
    args = ap.parse_args()
    cfg_path = Path(args.config)
    if not cfg_path.is_file():
        sys.exit(f"No config at {cfg_path}. Copy examples/theater/config.json to local/config.json and edit it.")
    config = json.loads(cfg_path.read_text(encoding="utf-8"))
    app = App(config)
    app.start()
    port = int(config.get("port", 8765))
    Server((config.get("bind", "0.0.0.0"), port), make_handler(app), config.get("tls")).serve_forever()


if __name__ == "__main__":
    main()
