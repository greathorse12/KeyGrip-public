"""Android TV / Google TV boxes over adb on the network. Built and tested on a Walmart onn 4K Plus.

Config: {"type": "android_tv", "key": "onn", "adb": "adb", "serial": "192.0.2.12:5555",
         "homeApps": ["com.google.android.apps.tv.launcherx"],
         "apps": [["com.netflix.ninja", "Netflix"], ["com.google.android.youtube.tv", "YouTube"]]}
State:  {"app", "playing", "title", "pos", "dur", "canSeek", "age", "home", "asleep", "front", "apps"}
        pos/dur are milliseconds; dur 0 = the app doesn't share its length (Netflix, Hulu, Prime Video).
        front = the app on screen; apps = the quick-launch list from the config, as [package, label].
Commands (a=<key>): key=playpause|next|prev|rew|ff|up|down|left|right|ok|home|back|wake,
                    key=seek&ms=N (go to N ms), key=jump&ms=N (move by N ms), key=search&q=text,
                    key=launch&app=<package> (open one of the config's apps)
List the box's apps with:  adb shell cmd package query-activities --brief -a android.intent.action.MAIN
                               -c android.intent.category.LEANBACK_LAUNCHER

Turn on network debugging on the box first (Settings > System > Developer options), then accept the
adb prompt on the TV once.
"""
import json
import queue
import re
import subprocess
import threading
import time
from pathlib import Path

from devices import Base

KEYS = {"playpause": "KEYCODE_MEDIA_PLAY_PAUSE", "next": "KEYCODE_MEDIA_NEXT", "prev": "KEYCODE_MEDIA_PREVIOUS",
        "rew": "KEYCODE_MEDIA_REWIND", "ff": "KEYCODE_MEDIA_FAST_FORWARD",
        "up": "KEYCODE_DPAD_UP", "down": "KEYCODE_DPAD_DOWN", "left": "KEYCODE_DPAD_LEFT",
        "right": "KEYCODE_DPAD_RIGHT", "ok": "KEYCODE_DPAD_CENTER", "home": "KEYCODE_HOME",
        "back": "KEYCODE_BACK", "wake": "KEYCODE_WAKEUP"}
NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
HELPER_DEX = Path(__file__).parent / "helper" / "onnmedia.dex"


class KeyShell:
    """One adb shell kept open for key taps: ~40 ms a tap instead of ~190 ms, and taps land in the order sent.
    A heartbeat echoes through the shell every few seconds; if no echo comes back, the shell is replaced
    (re-running adb connect first), so a dead link is fixed before the next tap rather than by it."""

    HEARTBEAT_S = 5
    REPLY_S = 2

    def __init__(self, adb, serial):
        self.adb, self.serial = adb, serial
        self.proc = None
        self.lock = threading.Lock()
        self.echo = threading.Event()

    def _open(self):
        self.proc = subprocess.Popen([self.adb, "-s", self.serial, "shell"], stdin=subprocess.PIPE,
                                     stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
                                     creationflags=NO_WINDOW)
        threading.Thread(target=self._read, args=(self.proc,), daemon=True).start()

    def _read(self, proc):
        for line in proc.stdout:   # also drains output so the pipe never fills up
            if "__hb" in line:
                self.echo.set()

    def _ping(self):
        self.echo.clear()
        with self.lock:
            if not self.proc or self.proc.poll() is not None:
                self._open()
            try:
                self.proc.stdin.write("echo __hb\n")
                self.proc.stdin.flush()
            except OSError:
                return False
        return self.echo.wait(self.REPLY_S)

    def heartbeat(self):
        while True:
            if not self._ping():
                self.reset()
                try:
                    subprocess.run([self.adb, "connect", self.serial], capture_output=True, timeout=8,
                                   creationflags=NO_WINDOW)
                except subprocess.TimeoutExpired:
                    pass
                self._ping()
            time.sleep(self.HEARTBEAT_S)

    def reset(self):
        with self.lock:
            if self.proc and self.proc.poll() is None:
                self.proc.kill()
            self.proc = None

    def send(self, *keys):
        line = "input keyevent " + " ".join(keys) + "\n"   # one input call for all keys (each call costs ~40 ms)
        with self.lock:
            for _ in range(2):
                if not self.proc or self.proc.poll() is not None:
                    self._open()
                try:
                    self.proc.stdin.write(line)
                    self.proc.stdin.flush()
                    return True
                except OSError:
                    self.proc = None
        return False


class MediaHelper:
    """The media helper (helper/OnnMedia.java) kept running on the box: play position, length and jumps.
    Starting it costs ~1.5 s, so it stays open and each request is a line in, a line out.
    If it dies or stops answering, the next request starts a new one (pushing the helper file if it's gone)."""

    DEX_ON_BOX = "/data/local/tmp/onnmedia.dex"
    REPLY_S = 4

    def __init__(self, tv):
        self.tv = tv
        self.proc = None
        self.lock = threading.Lock()
        self.replies = None

    def _open(self):
        if "onnmedia.dex" not in self.tv.adb("shell", "ls", self.DEX_ON_BOX):
            self.tv.adb("push", str(HELPER_DEX), self.DEX_ON_BOX)
        self.replies = queue.Queue()
        self.proc = subprocess.Popen([self.tv.adb_path, "-s", self.tv.serial, "shell",
                                      f"CLASSPATH={self.DEX_ON_BOX} exec app_process / OnnMedia serve"],
                                     stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL,
                                     text=True, creationflags=NO_WINDOW)
        threading.Thread(target=self._read, args=(self.proc, self.replies), daemon=True).start()
        if self.replies.get(timeout=self.REPLY_S) != {"ready": True}:
            raise OSError("media helper didn't start")

    @staticmethod
    def _read(proc, replies):
        for line in proc.stdout:
            if line.startswith("@@"):
                try:
                    replies.put(json.loads(line[2:]))
                except ValueError:
                    replies.put({"ok": False, "error": "bad reply from the media helper"})

    def ask(self, cmd):
        with self.lock:
            try:
                if not self.proc or self.proc.poll() is not None:
                    self._open()
                self.proc.stdin.write(cmd + "\n")
                self.proc.stdin.flush()
                return self.replies.get(timeout=self.REPLY_S)
            except Exception:   # dead pipe, no reply, failed start: drop it so the next call starts fresh
                if self.proc and self.proc.poll() is None:
                    self.proc.kill()
                self.proc = None
                return None


class Device(Base):
    key = "tv"
    poll = 3.0
    reread_after_act = False   # a read is three adb calls; key taps would keep it busy. Jumps re-read below.

    def __init__(self, spec):
        super().__init__(spec)
        self.adb_path = spec["adb"]
        self.serial = spec["serial"]
        self.home_apps = tuple(spec.get("homeApps", ["com.google.android.apps.tv.launcherx"]))
        self.apps = [list(a) for a in spec.get("apps", [])]
        self.launchers = {}   # package -> its TV launch activity, looked up on first use
        self.keys = KeyShell(self.adb_path, self.serial)
        self.media = MediaHelper(self)

    def adb(self, *args):
        return subprocess.run([self.adb_path, "-s", self.serial, *args], capture_output=True, text=True, timeout=6,
                              creationflags=NO_WINDOW).stdout

    def start(self, state):
        threading.Thread(target=self.keys.heartbeat, daemon=True).start()
        super().start(state)

    def read(self, state):
        best = {}
        for block in self.adb("shell", "dumpsys", "media_session").split("package=")[1:]:
            m = re.search(r"state=PlaybackState \{state=(\w+)", block)
            d = re.search(r"description=([^\n]*)", block)
            if m and m.group(1).startswith(("PLAYING", "PAUSED", "BUFFERING")):
                best = {"app": block.split()[0], "playing": m.group(1).startswith("PLAYING"),
                        "title": d.group(1).split(", ")[0] if d else ""}
                if best["playing"]:
                    break
        # Position and length for the seek bar; "dur" 0 = the app doesn't share its length
        if best:
            m = self.media.ask("state") or {}
            if m.get("pkg") == best["app"]:
                best.update(pos=m["pos"], dur=m["dur"], canSeek=m["canSeek"], playing=m["playing"], read=time.time())
        top = self.adb("shell", "dumpsys activity activities | grep -m1 topResumedActivity; "
                                "dumpsys power | grep -m1 mWakefulness=")
        best["home"] = any(f" {app}/" in top for app in self.home_apps)
        m = re.search(r" u0 ([\w.]+)/", top)
        best["front"] = m.group(1) if m else ""
        # Screensaver (Dreaming) or asleep: the page greys out playback there
        best["asleep"] = "mWakefulness=" in top and "mWakefulness=Awake" not in top
        return best

    def view(self, value):
        if value and "read" in value:   # how old the play position is, so the page can move it on by itself
            value = {**value, "age": round((time.time() - value["read"]) * 1000)}
        if value is not None and self.apps:
            value = {**value, "apps": self.apps}
        return value

    def launch(self, pkg):
        # Only apps from the config, so the page can't start anything else on the box
        if pkg not in (a[0] for a in self.apps):
            return {"ok": False, "error": "unknown app"}
        if pkg not in self.launchers:
            out = self.adb("shell", "cmd", "package", "resolve-activity", "--brief", "-a", "android.intent.action.MAIN",
                           "-c", "android.intent.category.LEANBACK_LAUNCHER", pkg).split()
            if not out or "/" not in out[-1]:
                return {"ok": False, "error": "That app isn't on the TV box"}
            self.launchers[pkg] = out[-1]
        self.keys.send("KEYCODE_WAKEUP")
        if "Error" in self.adb("shell", "am", "start", "-n", self.launchers[pkg]):
            self.launchers.pop(pkg, None)   # moved or uninstalled: look it up again next time
            return {"ok": False, "error": "The app didn't open"}
        self.nudge(1.0)   # re-read soon, so the page shows the new app
        return {"ok": True}

    def act(self, q):
        key = q.get("key")
        if key in ("seek", "jump"):
            # seek: go to ms from the start (seek bar). jump: move by ms from where playback is now (Jump dial)
            try:
                ms = int(q.get("ms", ""))
            except ValueError:
                return {"ok": False, "error": "bad time"}
            if (key == "seek" and ms < 0) or abs(ms) > 24 * 3600 * 1000:
                return {"ok": False, "error": "bad time"}
            r = self.media.ask(f"{key} {ms}")
            if r is None:
                return {"ok": False, "error": "Can't reach the TV box"}
            if r.get("ok"):
                self.nudge(0.6)   # re-read soon, so the bar shows where the app actually landed
            return r
        if key in KEYS:
            # Media keys don't wake a sleeping box, so every tap leads with WAKEUP (a no-op when awake)
            if not self.keys.send(*dict.fromkeys(("KEYCODE_WAKEUP", KEYS[key])).keys()):
                return {"ok": False, "error": "Can't reach the TV box"}
            return {"ok": True}
        if key == "launch":
            return self.launch(q.get("app", ""))
        if key == "search":
            self.adb("shell", "am", "start", "-a", "android.search.action.GLOBAL_SEARCH", "--es", "query",
                     q.get("q", "")[:100])
            return {"ok": True}
        return {"ok": False, "error": "unknown command"}
