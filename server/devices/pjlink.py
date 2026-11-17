"""Projector power over PJLink (TCP 4352), the open standard many projector brands speak.

Config: {"type": "pjlink", "host": "192.0.2.11"}
State:  "on" | "off" | "warming" | "cooling" | "unreachable" | "unknown"
Command: a=projector&on=1|0
Only password-free PJLink ("PJLINK 0") is supported.
"""
import socket

from devices import Base

POWER = {"0": "off", "1": "on", "2": "cooling", "3": "warming"}


def _readcr(sock):
    buf = b""
    while not buf.endswith((b"\r", b"\n")):
        ch = sock.recv(1)
        if not ch:
            break
        buf += ch
    return buf.decode(errors="replace").strip()


class Device(Base):
    key = "projector"
    poll = 3.0

    def __init__(self, spec):
        super().__init__(spec)
        self.host = spec["host"]

    def pjlink(self, cmd):
        with socket.create_connection((self.host, 4352), timeout=3) as s:
            _readcr(s)  # "PJLINK 0" = no password
            s.sendall((cmd + "\r").encode())
            return _readcr(s)

    def read(self, state):
        try:
            return POWER.get(self.pjlink("%1POWR ?").split("=")[-1], "unknown")
        except OSError:
            return "unreachable"

    def on_error(self):
        return "unknown"

    def act(self, q):
        if q.get("on") not in ("0", "1"):
            return {"ok": False, "error": "unknown command"}
        r = self.pjlink("%1POWR " + q["on"])
        return {"ok": r.endswith("=OK"), "reply": r}
