"""Denon / Marantz AV receivers over telnet (TCP 23). Built and tested on a Denon AVR-X3800H.

Config (see examples/theater/config.json for a full one):
  {"type": "denon", "host": "192.0.2.10", "maxDb": 3.0,
   "inputs": {"str": "SIMPLAY"}, "inputLabels": {"MPLAY": "Streaming"},
   "switches": {"ces": ["PSCES ON", "PSCES OFF"]},
   "presetSwitch": "center",
   "levels": {"subs": {"query": ["PSSWL ?", "PSSWL2 ?"], "until": "...", "channels": ["PSSWL", "PSSWL2"]}}}

Commands (a=...): volume&delta=N, mute&on=1|0, switch&name=X&on=1|0, level&name=X&delta=N, input&name=X

Updates: the server keeps one telnet line open. The receiver sends every change on it the moment it happens
(and repeats every reply to every open line, so a status read only has to ask). A full status read still
runs every LINE_POLL s to catch anything missed. While the line is down it falls back to reading every 1 s.
"""
import re
import socket
import threading
import time

from devices import KEEP, Base

VOLUME_STEPS = (-6, -4, -2, 2, 4, 6)   # must match the steps on the page's volume dial
LEVEL_STEPS = (-3, -2, -1, 1, 2, 3)

LINE_POLL = 15.0          # s between full status reads while the open line is up
LINE_QUIET = 3 * LINE_POLL  # nothing heard for this long = the line died without closing; reconnect
LINE_RETRY = 5.0          # s to wait before reopening a dropped line

STATUS_QUERIES =["MV?", "MU?", "SI?", "MS?", "PSSWL ?", "PSSWL2 ?", "CV?", "CVTTR ?", "PSCES ?", "PSCINEMA EQ. ?",
                  "PSDEH ?", "SPPR ?", "SSINFSIGRES ?", "SSINFSIGHDR ?", "SSINFSIGPIX ?", "SSINFAISFSV ?",
                  "SSINFAISSIG ?", "OPINFINS ?", "OPINFASP ?"]

# OPINFASP / OPINFINS digit positions (confirmed on the X3800H by switching to Stereo and back):
# 0 FL, 1 FR, 2 C, 3 SW (all subs), 4 SL, 5 SR, 6 SBL, 7 SBR, 9/10 FHL/FHR, 25/26 TML/TMR.
# OPINFASP digit: 2 = playing, 1 = set up but silent, 0 = not set up.
ASP_POS = {"FL": 0, "FR": 1, "C": 2, "SW": 3, "SL": 4, "SR": 5, "SBL": 6, "SBR": 7, "TML": 25, "TMR": 26}
INS_POS = {"FL": 0, "FR": 1, "C": 2, "SW": 3, "SL": 4, "SR": 5, "SBL": 6, "SBR": 7}
HEIGHT_FORMATS = ("ATMOS", "DTS:X", "DTS-X", "AURO", "IMAX")


def level_db(v):
    """Channel level reply ("50" = 0 dB, "505" = +0.5 dB) to dB."""
    return int(v[:2]) + (0.5 if len(v) > 2 else 0) - 50


def mv_db(v):
    """Master volume reply ("38" = -42 dB, "385" = -41.5 dB) to dB."""
    return int(v[:2]) + (0.5 if len(v) > 2 else 0) - 80


def speaker_map(asp, ins, fmt):
    """Each speaker: 'direct' (input has that channel), 'virtual' (the receiver fills it in) or 'idle'."""
    heights_in_source = any(k in fmt.upper() for k in HEIGHT_FORMATS)
    res = {}
    for name, pos in ASP_POS.items():
        playing = len(asp) > pos and asp[pos] == "2"
        if not playing:
            res[name] = "idle"
        elif name == "SW":
            res[name] = "direct"  # subs always carry the source's bass
        elif name in ("TML", "TMR"):
            res[name] = "direct" if heights_in_source else "virtual"
        else:
            p = INS_POS[name]
            res[name] = "direct" if len(ins) > p and ins[p] == "2" else "virtual"
    return res


def parse_status(lines, input_labels=None):
    out = {"cv": {}}
    for ln in lines:
        if re.fullmatch(r"MV\d{2,3}", ln):
            out["db"] = mv_db(ln[2:])
        elif ln.startswith("MU"):
            out["mute"] = ln == "MUON"
        elif ln.startswith("SI"):
            out["input"] = ln[2:]
        elif ln.startswith("MS") and not ln.startswith("MSQUICK"):
            out["soundMode"] = ln[2:]
        elif ln.startswith("SYSMI "):
            out["modeName"] = ln[6:].strip()
        elif ln.startswith("SYSDA "):
            out["audioFormat"] = ln[6:].strip()
        elif ln.startswith("PSSWL2 "):
            out["sub2"] = level_db(ln[7:])
        elif ln.startswith("PSSWL "):
            out["sub1"] = level_db(ln[6:])
        elif ln in ("CVTTR ON", "CVTTR OFF"):
            out["shakersOn"] = ln == "CVTTR ON"
        elif m := re.fullmatch(r"CV([A-Z0-9]+) (\d{2,3})", ln):
            out["cv"][m.group(1)] = level_db(m.group(2))
        elif ln.startswith("PSCES "):
            out["ces"] = ln.endswith("ON")
        elif ln.startswith("PSCINEMA EQ."):
            out["cinemaeq"] = ln.endswith("ON")
        elif ln.startswith("PSDEH "):
            out["dialog"] = not ln.endswith("OFF")
        elif ln.startswith("SPPR "):
            out["preset"] = ln[5:]
        elif ln.startswith("SSINFSIGRES I"):
            out["resIn"] = ln[13:].strip()
        elif ln.startswith("SSINFSIGRES O"):
            out["resOut"] = ln[13:].strip()
        elif ln.startswith("SSINFSIGHDR I"):
            out["hdrIn"] = ln[13:].strip()
        elif ln.startswith("SSINFSIGPIX "):
            out["pix"] = ln[12:].strip()  # undocumented: 2 digits [chroma][bit-depth], decoded in the page
        elif ln.startswith("SSINFAISFSV "):
            out["sampleRate"] = ln[12:].strip()
        elif ln.startswith("SSINFAISSIG "):
            out["aissig"] = ln[12:].strip()  # undocumented audio signal-type code
        elif ln.startswith("OPINFINS "):
            out["ins"] = ln[9:]
        elif ln.startswith("OPINFASP "):
            out["asp"] = ln[9:]
    if "soundMode" in out:
        out["dolby"] = out["soundMode"].startswith("DOLBY")
    if "input" in out:
        out["inputLabel"] = (input_labels or {}).get(out["input"], out["input"])
    return out


class Device(Base):
    key = "denon"
    actions = ("volume", "mute", "switch", "level", "input")

    @property
    def poll(self):
        return LINE_POLL if self.line else 1.0

    def __init__(self, spec):
        super().__init__(spec)
        self.host = spec["host"]
        self.port = int(spec.get("port", 23))
        self.max_db = float(spec.get("maxDb", 0.0))
        self.inputs = spec.get("inputs", {})
        self.input_labels = spec.get("inputLabels", {})
        self.switches = {k: tuple(v) for k, v in spec.get("switches", {}).items()}
        # One switch can flip between speaker presets 1 and 2 while keeping the sub levels (see switch_preset)
        self.preset_switch = spec.get("presetSwitch")
        self.levels = {k: (v["query"], v["until"].encode(), v["channels"]) for k, v in spec.get("levels", {}).items()}
        self.lock = threading.Lock()
        self.urgent = threading.Event()   # set while a command waits for the receiver; the status read steps aside
        self.switching = False
        self.state = {}
        self.line = None                       # the open telnet line, while it's up
        self.ask_lock = threading.Lock()
        self.state_lock = threading.Lock()     # the line and the status read both publish

    def start(self, state):
        self.state = state
        threading.Thread(target=self.listen, daemon=True).start()
        super().start(state)

    # ---------- Open line ----------
    def listen(self):
        """Keep one telnet line open and publish each line the receiver sends, as it arrives."""
        while True:
            try:
                with socket.create_connection((self.host, self.port), timeout=3) as s:
                    s.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
                    s.settimeout(LINE_QUIET)
                    self.line = s
                    self.wake.set()   # full read now: anything that changed while the line was down
                    buf = b""
                    while chunk := s.recv(8192):
                        *done, buf = (buf + chunk).split(b"\r")
                        lines = [ln.decode(errors="replace").strip() for ln in done]
                        if lines := [ln for ln in lines if ln]:
                            self.heard(lines)
            except OSError:
                pass
            finally:
                self.line = None
            time.sleep(LINE_RETRY)

    def ask(self, cmds):
        """Send queries on the open line. The answers come back through listen()."""
        s = self.line
        if s is None:
            return
        try:
            with self.ask_lock:
                for c in cmds:
                    if self.urgent.is_set() or self.switching:
                        break
                    s.sendall((c + "\r").encode())
                    time.sleep(0.06)
        except OSError:
            pass   # listen() sees the drop and reconnects

    def heard(self, lines):
        """Merge status lines into the last state and publish it."""
        new = parse_status(lines, self.input_labels)
        with self.state_lock:
            prev = self.state.get(self.key) or {}
            # Keep last-known values for everything these lines didn't mention
            base = prev if prev.get("reachable") else {}
            cur = {**base, "reachable": True, **new}
            cv = {**base.get("cv", {}), **new["cv"]}
            if cv:
                cur["cv"] = cv
            else:
                cur.pop("cv")
            # SYSDA only arrives when the format changes, so build the map from the merged state
            if "asp" in cur and "ins" in cur:
                cur["speakers"] = speaker_map(cur["asp"], cur["ins"], cur.get("audioFormat", ""))
            if self.preset_switch and "preset" in cur:
                cur[self.preset_switch] = cur["preset"] == "1"
            self.publish(cur)

    def denon(self, *cmds, wait=0.3, until=None, until_re=None, limit=1.5, yields=False):
        """Send commands on one short telnet session and return the reply lines.

        Stops when every `until` prefix ("A|B") has arrived (or the `until_re` bytes regex matches),
        after `wait` s of quiet, or after `limit` s: the receiver keeps pushing status lines, so waiting
        for silence alone can take seconds. With `yields`, it also stops early when a command is waiting
        (a full status read takes ~2.4 s).
        """
        with self.lock, socket.create_connection((self.host, self.port), timeout=2) as s:
            for c in cmds:
                if yields and self.urgent.is_set():
                    break
                s.sendall((c + "\r").encode())
                time.sleep(0.06)
            s.settimeout(wait)
            data, end = b"", time.time() + limit
            try:
                while time.time() < end and (chunk := s.recv(8192)):
                    data += chunk
                    if yields and self.urgent.is_set():
                        data = data[:data.rfind(b"\r") + 1]  # drop a half-received last line
                        break
                    if until and all(u.encode() in data for u in until.split("|")) and data.endswith(b"\r"):
                        break
                    if until_re and re.search(until_re, data):
                        break
            except socket.timeout:
                pass
        return [ln.strip() for ln in data.decode(errors="replace").split("\r") if ln.strip()]

    # ---------- Status ----------
    def read(self, state):
        if self.switching:   # stay off the receiver's line while a preset switch runs
            return KEEP
        if self.line:
            self.ask(["PW?", *STATUS_QUERIES])   # PW? is answered even in standby, so the line never goes quiet
            return KEEP
        self.heard(self.denon(*STATUS_QUERIES, until="OPINFASP |SYSDA |SYSMI ", limit=2.0, yields=True))
        return KEEP

    def on_error(self):
        return {"reachable": False}

    def view(self, value):
        return {**(value or {}), "maxDb": self.max_db, "switching": self.switching, "live": bool(self.line)}

    # ---------- Commands ----------
    def act(self, q):
        self.urgent.set()
        try:
            return self._act(q)
        finally:
            self.urgent.clear()

    def _act(self, q):
        a = q.get("a", "")
        d = self.state.get(self.key) or {}
        if a == "volume":
            return self.volume(int(q.get("delta", "0")), d)
        if a == "mute" and q.get("on") in ("0", "1"):
            self.denon("MUON" if q["on"] == "1" else "MUOFF", wait=0.2)
            return {"ok": True}
        if self.switching and a in ("switch", "level"):
            return {"ok": False, "error": "Wait, the speakers are still switching"}
        name = q.get("name")
        if a == "switch" and name and name == self.preset_switch:
            return self.switch_preset("1" if q.get("on") == "1" else "2")
        if a == "switch" and name in self.switches:
            on_cmd, off_cmd = self.switches[name]
            if on_cmd.startswith("MSDOLBY") and "2" not in d.get("ins", "")[2:]:
                off_cmd = "MSSTEREO"  # 2-channel source: Auto just picks Dolby Surround again
            self.denon(on_cmd if q.get("on") == "1" else off_cmd, wait=0.2, limit=0.5)
            return {"ok": True}
        if a == "level" and name in self.levels:
            return self.level(name, int(q.get("delta", "0")))
        if a == "input" and name in self.inputs:
            self.denon(self.inputs[name], wait=0.2)
            return {"ok": True}
        return {"ok": False, "error": "unknown command"}

    def volume(self, delta, d):
        if delta not in VOLUME_STEPS:
            return {"ok": False, "error": "bad volume step"}
        now = next((mv_db(ln[2:]) for ln in self.denon("MV?", until="MV", wait=0.4)
                    if re.fullmatch(r"MV\d{2,3}", ln)), None)
        if now is None:
            return {"ok": False, "error": "couldn't read the volume"}
        target = now + delta
        if delta > 0:
            target = min(target, self.max_db)
            if target <= now:
                return {"ok": False, "error": f"capped at {self.max_db:g} dB"}
        v = max(0.0, round((target + 80) * 2) / 2)
        self.denon(f"MV{int(v):02d}" + ("5" if v % 1 else ""), wait=0.2)
        d["db"] = v - 80
        return {"ok": True, "db": d["db"]}

    def level(self, name, delta):
        if delta not in LEVEL_STEPS:
            return {"ok": False, "error": "bad level step"}
        query, done, chans = self.levels[name]
        now = {}
        for ln in self.denon(*query, until_re=done, wait=0.4, limit=2.0):
            m = re.fullmatch(r"([A-Z0-9]+) (\d{2,3})", ln)
            if m and m.group(1) in chans:
                now[m.group(1)] = level_db(m.group(2))
        if len(now) < len(chans):
            return {"ok": False, "error": "couldn't read the levels"}
        # Absolute values, not UP/DOWN steps, so a repeated request can't stack up
        new = {ch: max(-12.0, min(12.0, now[ch] + delta)) + 50 for ch in chans}
        self.denon(*(f"{ch} {int(v):02d}" + ("5" if v % 1 else "") for ch, v in new.items()), wait=0.2, limit=0.5)
        return {"ok": True, "db": {ch: v - 50 for ch, v in new.items()}}

    def read_subs(self):
        """Current sub levels as the exact commands that would set them, e.g. {"PSSWL 575", "PSSWL2 565"}."""
        return {ln for ln in self.denon("PSSWL ?", "PSSWL2 ?", until="PSSWL |PSSWL2 ", wait=0.4)
                if re.fullmatch(r"PSSWL2? \d{2,3}", ln)}

    def switch_preset(self, preset):
        """Change speaker preset but keep the sub levels, which the receiver stores per preset.

        It ignores sub changes for about 2 s after a preset switch, so keep re-sending
        the exact levels until they read back (absolute values, so repeats can't stack up).
        """
        self.switching = True
        try:
            subs = self.read_subs()
            # Short limits: after a preset change the receiver streams dozens of status lines
            self.denon(f"SPPR {preset}", wait=0.2, limit=0.3)
            time.sleep(1.0)
            end = time.time() + 6
            while subs and time.time() < end:
                self.denon(*sorted(subs), wait=0.2, limit=0.3)
                time.sleep(0.3)
                if subs <= self.read_subs():
                    return {"ok": True}
            return {"ok": not subs, "error": "Switched, but the sub levels didn't carry over"}
        finally:
            self.switching = False
