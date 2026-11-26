"""Preshow: theater slides, a theater intro or a rated trailer, played full screen on an Android TV box by
KeyGrip Player.

Config: {"type": "preshow", "key": "show", "library": "D:/theater-media/library",
         "mediaUrl": "http://192.0.2.10:8765/media/",
         "adb": "adb", "serial": "192.0.2.12:5555", "history": "local/preshow-history.json"}
  library   folder with library.json and the clips (see docs/PRESHOW.md for its layout)
  mediaUrl  where the box fetches the clips: this server's "media" folder, as the box sees it
  adbReverse  true = the box reaches mediaUrl's port on its own localhost through adb (adb reverse), so no
              firewall opening is needed; use "http://127.0.0.1:<port>/media/" as mediaUrl then
  slideSeconds  length of each clip in the library's slides/ folder (default 30), to know where a slideshow
              that was cut off got to (the deck repeats to fill about 40 minutes)
The server's config also needs "media": {"/media/": "<the same library folder>"} so the clips are served.

State:    {"counts": {"slides": n, "intro": n, "g": n, "pg13": n, "r": n}, "last": {"kind", "title", "rating", "t"},
           "kinds": {title: kind} for the last few clips sent (the player reports the title of what's on)}
Commands (a=<key>): kind=intro|g|pg13|r   play the next clip of that kind (queued if one is playing)
                    kind=slides           the theater slideshow: every clip in slides/ (.mp4 or .mkv), picking up
                                          where the last one stopped. It replaces whatever is playing, and the
                                          next Intro or trailer tap replaces the slideshow instead of queueing.
                    kind=play&id=<id>     play that clip (a trailer still gets its band card)
                    kind=list             the whole library, with "hidden" flags (for the library page)
                    kind=hide&id=<id>&on=1|0   leave a clip out of the buttons' picks, or put it back
                    kind=stop             close the player
Buckets:  g = G and PG, pg13 = PG-13, r = R, NC-17 and not yet rated. Each trailer is preceded by its MPA
          band card from the library's "bands_by_type": green_all (G/PG), green_appropriate (PG-13, R, not
          yet rated) or red (red-band trailers). Both green slots may point at the same card.
Picks:    the clip played longest ago (never-played first), random among ties, so taps don't repeat.
"""
import json
import random
import subprocess
import threading
import time
import urllib.parse
from pathlib import Path

from devices import Base

NO_WINDOW = getattr(subprocess, "CREATE_NO_WINDOW", 0)
PLAYER = "dev.keygrip.player/.Player"
KINDS = ("intro", "g", "pg13", "r")
BAND_FOR = {"g": "green_all", "pg13": "green_appropriate", "r": "green_appropriate"}
LABEL = {"intro": "Intro", "g": "G/PG trailer", "pg13": "PG-13 trailer", "r": "R/NR trailer"}
SLIDES_TITLE = "Preshow slides"


class Device(Base):
    key = "show"
    poll = 30.0   # only re-reads library.json, so new downloads show up in the counts

    def __init__(self, spec):
        super().__init__(spec)
        self.lib_dir = Path(spec["library"])
        self.media_url = spec["mediaUrl"].rstrip("/") + "/"
        self.adb_path = spec.get("adb", "adb")
        self.serial = spec["serial"]
        self.reverse = urllib.parse.urlparse(self.media_url).port if spec.get("adbReverse") else None
        root = Path(__file__).resolve().parents[2]
        here = lambda p: p if p.is_absolute() else root / p
        self.history_file = here(Path(spec.get("history", "local/preshow-history.json")))
        self.hidden_file = here(Path(spec.get("hidden", "local/preshow-hidden.json")))
        self.lock = threading.Lock()
        self.last = None
        self.kinds = {}   # title -> button, for the last few clips sent, so the page lights the right button
        self.history = self.load(self.history_file, {})
        self.hidden = set(self.load(self.hidden_file, []))
        self.slide_secs = float(spec.get("slideSeconds", 30))
        # (start time, first index, count) while the slides are on, else None. Kept in the history file too, so a
        # server restart mid-slideshow still lets the next Intro or trailer cut in.
        live = self.history.get("_slides", {}).get("live")
        self.slideshow = tuple(live[:3]) if live and live[3] > time.time() else None

    @staticmethod
    def load(path, empty):
        try:
            return json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return empty

    @staticmethod
    def save(path, value):
        try:
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(json.dumps(value), encoding="utf-8")
        except OSError:
            pass

    def library(self):
        try:
            return json.loads((self.lib_dir / "library.json").read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return {}

    def pools(self, lib):
        """Playable clips by kind: file present on disk, and not hidden on the library page."""
        ok = lambda e: e["id"] not in self.hidden and (self.lib_dir / e["file"]).is_file()
        out = {"slides": self.slide_files(), "intro": [e for e in lib.get("intros", []) if ok(e)]}
        for b in ("g", "pg13", "r"):
            out[b] = [e for e in lib.get("trailers", []) if e.get("bucket") == b and ok(e)]
        return out

    def read(self, state):
        pools = self.pools(self.library())
        return {"counts": {k: len(v) for k, v in pools.items()}, "last": self.last, "kinds": self.kinds}

    def slide_files(self):
        d = self.lib_dir / "slides"
        return sorted(f"slides/{f.name}" for f in d.glob("*") if f.suffix.lower() in (".mp4", ".mkv")) if d.is_dir() else []

    def slides_done(self):
        """The slideshow is being replaced: remember how far it got, so the next one carries on from there."""
        if not self.slideshow:
            return
        start, first, count = self.slideshow
        state = self.history.setdefault("_slides", {})
        state["next"] = (first + int((time.time() - start) // self.slide_secs)) % count
        state.pop("live", None)
        self.save(self.history_file, self.history)
        self.slideshow = None

    def start_slides(self):
        files = self.slide_files()
        if not files:
            return {"ok": False, "error": "No slides yet"}
        state = self.history.get("_slides", {})
        order = state.get("order", [])
        if sorted(order) != files:   # new or changed slides: a fresh shuffle
            order = random.sample(files, len(files))
            state = {"order": order, "next": 0}
        first = state.get("next", 0) % len(order)
        # Loop: repeat the deck to fill about 40 minutes, so short slides don't run out before the show starts
        passes = max(1, int(2400 // (self.slide_secs * len(order))) + 1)
        deck = (order[first:] + order[:first]) * passes
        r = self.send(deck, [SLIDES_TITLE] * len(deck), append=False)
        if not r["ok"]:
            return r
        self.slideshow = (time.time(), first, len(order))
        state["live"] = [*self.slideshow, time.time() + self.slide_secs * len(deck)]
        self.history["_slides"] = state
        self.save(self.history_file, self.history)
        self.last = {"kind": "slides", "title": SLIDES_TITLE, "rating": "", "t": time.time()}
        self.kinds = {**{k: v for k, v in list(self.kinds.items())[-7:] if k != SLIDES_TITLE}, SLIDES_TITLE: "slides"}
        self.publish(self.read(None))
        return {"ok": True, **self.last}

    def send(self, files, titles, append):
        urls = ",".join(self.url(f) for f in files)
        names = ",".join(urllib.parse.quote(t or "-", safe="") for t in titles)
        if self.reverse:
            self.adb("reverse", f"tcp:{self.reverse}", f"tcp:{self.reverse}")
        # Wake first: am start doesn't end the screensaver, and the wake also turns the receiver's input over
        self.adb("shell", "input", "keyevent", "KEYCODE_WAKEUP")
        # append = queue behind what's playing, so Intro + two trailers can be tapped in a row
        r = self.adb("shell", "am", "start", "-n", PLAYER, "--esa", "urls", urls, "--esa", "titles", names,
                     "--ez", "append", "true" if append else "false")
        out = r.stdout + r.stderr
        if r.returncode or "Error" in out:
            if any(s in out for s in ("not found", "offline", "timed out", "unauthorized", "no devices")):
                return {"ok": False, "error": "Can't reach the TV box"}
            return {"ok": False, "error": "The player didn't start. Is KeyGrip Player installed on the box?"}
        return {"ok": True}

    def pick(self, clips):
        oldest = min(self.history.get(e["id"], 0) for e in clips)
        return random.choice([e for e in clips if self.history.get(e["id"], 0) == oldest])

    def url(self, rel):
        return self.media_url + urllib.parse.quote(rel)

    def adb(self, *args):
        try:
            return subprocess.run([self.adb_path, "-s", self.serial, *args], capture_output=True, text=True,
                                  timeout=8, creationflags=NO_WINDOW)
        except subprocess.TimeoutExpired:
            return subprocess.CompletedProcess(args, 1, "", "timed out: device offline")

    def listing(self):
        lib = self.library()
        out = {"ok": True, "hidden": sorted(self.hidden)}
        for k in ("intros", "trailers", "snipes", "sound", "bands"):
            # The page gets paths on this server (the box's mediaUrl may be its own localhost, through adb)
            web = urllib.parse.urlparse(self.media_url).path
            out[k] = [{**e, "url": web + urllib.parse.quote(e["file"]), "thumb": web + f"thumbs/{e['id']}.jpg",
                       "onDisk": (self.lib_dir / e["file"]).is_file()} for e in lib.get(k, [])]
        return out

    def act(self, q):
        kind = q.get("kind", "")
        if kind == "stop":
            with self.lock:
                self.slides_done()
            self.adb("shell", "am", "start", "-n", PLAYER, "--ez", "stop", "true")
            return {"ok": True}
        if kind == "slides":
            with self.lock:
                self.slides_done()
                return self.start_slides()
        if kind == "list":
            return self.listing()
        if kind == "hide":
            cid = q.get("id", "")
            lib = self.library()
            if not any(e["id"] == cid for k in ("intros", "trailers") for e in lib.get(k, [])):
                return {"ok": False, "error": "unknown clip"}
            (self.hidden.add if q.get("on") == "1" else self.hidden.discard)(cid)
            self.save(self.hidden_file, sorted(self.hidden))
            self.publish(self.read(None))
            return {"ok": True}
        if kind not in KINDS and kind != "play":
            return {"ok": False, "error": "unknown preshow button"}
        with self.lock:
            lib = self.library()
            if kind == "play":
                clip = next((e for k in ("intros", "trailers") for e in lib.get(k, []) if e["id"] == q.get("id")), None)
                if not clip or not (self.lib_dir / clip["file"]).is_file():
                    return {"ok": False, "error": "That clip isn't on disk"}
                kind = "intro" if clip in lib.get("intros", []) else clip.get("bucket") if clip.get("bucket") in KINDS else "r"
            else:
                clips = self.pools(lib)[kind]
                if not clips:
                    return {"ok": False, "error": f"No {LABEL[kind].lower()}s downloaded yet"}
                clip = self.pick(clips)
            files = [clip["file"]]
            if kind != "intro":
                band = "red" if clip.get("red_band") else BAND_FOR.get(kind, "green_appropriate")
                band_file = lib.get("bands_by_type", {}).get(band)
                if band_file and (self.lib_dir / band_file).is_file():
                    files.insert(0, band_file)
            title = clip.get("movie") or clip.get("chain") or clip.get("title") or ""
            # The slideshow fills the wait; the first Intro or trailer tap cuts it off instead of queueing behind it
            after_slides = self.slideshow is not None
            r = self.send(files, [title] * len(files), append=not after_slides)
            if not r["ok"]:
                return r
            if after_slides:
                self.slides_done()
            self.history[clip["id"]] = time.time()
            self.save(self.history_file, self.history)
            self.last = {"kind": kind, "title": title, "rating": clip.get("rating", ""), "t": time.time()}
            self.kinds = {**{k: v for k, v in list(self.kinds.items())[-7:] if k != title}, title: kind}
            self.publish(self.read(None))
            return {"ok": True, **self.last}
