"""Server tests that need no hardware.  Run:  python -m unittest discover -s tests"""
import json
import socket
import sys
import threading
import time
import unittest
import urllib.error
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "server"))

import keygrip  # noqa: E402
from devices import android_tv, denon  # noqa: E402

FIXTURE = "tests/fixtures/theater-state.json"


class DenonParsing(unittest.TestCase):
    def test_levels_and_volume(self):
        self.assertEqual(denon.level_db("50"), 0)
        self.assertEqual(denon.level_db("505"), 0.5)
        self.assertEqual(denon.level_db("38"), -12)
        self.assertEqual(denon.mv_db("38"), -42)
        self.assertEqual(denon.mv_db("385"), -41.5)

    def test_status_lines(self):
        out = denon.parse_status(["MV385", "MUOFF", "SIMPLAY", "MSDOLBY ATMOS", "PSSWL 43", "PSSWL2 435",
                                  "CVSL 50", "CVTTR 385", "SPPR 1"], {"MPLAY": "Streaming"})
        self.assertEqual(out["db"], -41.5)
        self.assertFalse(out["mute"])
        self.assertEqual(out["inputLabel"], "Streaming")
        self.assertTrue(out["dolby"])
        self.assertEqual((out["sub1"], out["sub2"]), (-7, -6.5))
        self.assertEqual(out["cv"], {"SL": 0, "TTR": -11.5})
        self.assertEqual(out["preset"], "1")

    def test_speaker_map(self):
        # Stereo source upmixed: fronts and subs direct, center and surrounds filled in, heights silent
        asp = "22221100" + "0" * 24
        ins = "22111111"
        m = denon.speaker_map(asp, ins, "PCM")
        self.assertEqual(m["FL"], "direct")
        self.assertEqual(m["C"], "virtual")
        self.assertEqual(m["SW"], "direct")
        self.assertEqual(m["SBL"], "idle")
        self.assertEqual(m["TML"], "idle")


class FakeReceiver:
    """A telnet stand-in: answers queries from a table and repeats every reply to every open line."""

    def __init__(self, answers):
        self.answers = answers
        self.clients = []
        self.srv = socket.create_server(("127.0.0.1", 0))
        self.port = self.srv.getsockname()[1]
        threading.Thread(target=self.accept, daemon=True).start()

    def accept(self):
        while True:
            c, _ = self.srv.accept()
            self.clients.append(c)
            threading.Thread(target=self.serve, args=(c,), daemon=True).start()

    def serve(self, c):
        buf = b""
        while chunk := c.recv(1024):
            *cmds, buf = (buf + chunk).split(b"\r")
            for cmd in cmds:
                if reply := self.answers.get(cmd.decode()):
                    self.say(reply)

    def say(self, line):
        for c in list(self.clients):
            try:
                c.sendall(line.encode() + b"\r")
            except OSError:
                self.clients.remove(c)

    def close(self):
        for c in self.clients + [self.srv]:
            c.close()


def wait_for(check, timeout=3.0):
    end = time.time() + timeout
    while time.time() < end:
        if check():
            return True
        time.sleep(0.02)
    return False


class DenonOpenLine(unittest.TestCase):
    def setUp(self):
        self.rx = FakeReceiver({"MV?": "MV385", "PSCES ?": "PSCES OFF", "SPPR ?": "SPPR 1", "CV?": "CVSL 50"})
        self.dev = denon.Device({"type": "denon", "host": "127.0.0.1", "port": self.rx.port,
                                 "presetSwitch": "center"})
        self.state = {}
        self.dev.publish = lambda v: self.state.__setitem__("denon", v)
        self.dev.start(self.state)

    def tearDown(self):
        self.rx.close()

    def test_full_read_then_pushed_change(self):
        # The answers to a status read arrive one by one, so wait for the last one this test checks
        self.assertTrue(wait_for(lambda: {"db", "ces", "center", "cv"} <= (self.state.get("denon") or {}).keys()))
        self.assertTrue(self.dev.line)
        d = self.state["denon"]
        self.assertEqual((d["ces"], d["center"], d["cv"]), (False, True, {"SL": 0}))
        # A change made on the receiver arrives without anyone asking, and keeps everything else
        self.rx.say("PSCES ON")
        self.rx.say("CVTTR 385")
        self.assertTrue(wait_for(lambda: self.state["denon"].get("ces") is True))
        self.assertTrue(wait_for(lambda: "TTR" in self.state["denon"]["cv"]))
        d = self.state["denon"]
        self.assertEqual((d["db"], d["center"], d["cv"]), (-41.5, True, {"SL": 0, "TTR": -11.5}))

    def test_line_comes_back(self):
        self.assertTrue(wait_for(lambda: self.dev.line))
        for c in list(self.rx.clients):
            c.close()
        self.rx.clients.clear()
        self.assertTrue(wait_for(lambda: not self.dev.line))
        self.assertTrue(wait_for(lambda: self.dev.line, timeout=denon.LINE_RETRY + 3))
        self.rx.say("MV40")
        self.assertTrue(wait_for(lambda: self.state["denon"].get("db") == -40))


def replay_config():
    keys = ["denon", "projector", "onn", "bd"]
    devs = [{"type": "snapshot", "key": k, "file": FIXTURE} for k in keys]
    devs[0]["actions"] = ["volume", "mute", "switch", "level", "input"]
    return {"page": "examples/theater", "devices": devs}


class ServerRoutes(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.app = keygrip.App(replay_config())
        cls.app.start()
        cls.httpd = ThreadingHTTPServer(("127.0.0.1", 0), keygrip.make_handler(cls.app))
        threading.Thread(target=cls.httpd.serve_forever, daemon=True).start()
        cls.base = f"http://127.0.0.1:{cls.httpd.server_address[1]}"

    @classmethod
    def tearDownClass(cls):
        cls.httpd.shutdown()

    def get(self, path):
        try:
            with urllib.request.urlopen(self.base + path) as r:
                return r.status, r.headers.get("Content-Type", ""), r.read()
        except urllib.error.HTTPError as e:
            return e.code, "", b""

    def post(self, path):
        req = urllib.request.Request(self.base + path, method="POST")
        try:
            with urllib.request.urlopen(req) as r:
                return r.status, json.load(r)
        except urllib.error.HTTPError as e:
            return e.code, json.load(e)

    def test_page_and_widgets_served(self):
        self.assertEqual(self.get("/")[0], 200)
        code, ctype, _ = self.get("/widgets/seek-bar/seek-bar.js")
        self.assertEqual(code, 200)
        self.assertIn("javascript", ctype)
        self.assertEqual(self.get("/demo/")[0], 200)

    def test_nothing_outside_the_web_folders(self):
        for path in ("/config.json", "/..%2fserver%2fkeygrip.py", "/widgets/..%2f..%2fserver%2fkeygrip.py",
                     "/local/..%2fconfig.json", "/demo/..%2f..%2fREADME.md",
                     "/%2f%2fhost%2fshare%2fx.html", "/%5c%5chost%5cshare%5cx.html", "/C:%2fWindows%2fwin.ini"):
            self.assertEqual(self.get(path)[0], 404, path)

    def test_state_lists_devices(self):
        _, _, body = self.get("/api/state")
        st = json.loads(body)
        self.assertEqual(st["devices"], ["denon", "projector", "onn", "bd"])

    def test_events_push_changes(self):
        with urllib.request.urlopen(self.base + "/api/events", timeout=5) as r:
            self.assertIn("text/event-stream", r.headers.get("Content-Type", ""))

            def next_event():
                while not (ln := r.readline().decode()).startswith("data: "):
                    pass
                return json.loads(ln[6:])

            self.assertEqual(next_event()["devices"], ["denon", "projector", "onn", "bd"])
            self.app.set_state("bd", {"state": "paused"})
            self.assertEqual(next_event()["bd"]["state"], "paused")

    def test_commands_route_by_name(self):
        self.assertEqual(self.post("/api/act?a=volume&delta=2"), (200, {"ok": True, "snapshot": True}))
        self.assertEqual(self.post("/api/act?a=onn&key=ok")[0], 200)
        code, res = self.post("/api/act?a=format_disk")
        self.assertEqual(code, 409)
        self.assertEqual(res["error"], "unknown command")



class AndroidTvLaunch(unittest.TestCase):
    def make(self, resolved):
        tv = android_tv.Device({"type": "android_tv", "key": "onn", "adb": "adb", "serial": "x",
                                "apps": [["com.netflix.ninja", "Netflix"]]})
        tv.calls = []
        tv.adb = lambda *a: tv.calls.append(a) or (resolved if "resolve-activity" in a else "Starting: Intent")
        tv.keys.send = lambda *k: True
        tv.nudge = lambda *a: None
        return tv

    def test_only_config_apps_open(self):
        tv = self.make("priority=0\ncom.netflix.ninja/.MainActivity")
        self.assertEqual(tv.act({"key": "launch", "app": "com.evil.app"}), {"ok": False, "error": "unknown app"})
        self.assertEqual(tv.calls, [])
        self.assertEqual(tv.act({"key": "launch", "app": "com.netflix.ninja"}), {"ok": True})
        self.assertEqual(tv.calls[-1], ("shell", "am", "start", "-n", "com.netflix.ninja/.MainActivity"))

    def test_missing_app(self):
        tv = self.make("No activity found")
        self.assertFalse(tv.act({"key": "launch", "app": "com.netflix.ninja"})["ok"])

    def test_state_carries_the_app_list(self):
        tv = self.make("")
        self.assertEqual(tv.view({"home": True})["apps"], [["com.netflix.ninja", "Netflix"]])

if __name__ == "__main__":
    unittest.main()
