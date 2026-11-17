"""A stand-in device that replays a saved state, for working on a page without the hardware.

Config: {"type": "snapshot", "key": "denon", "file": "tests/fixtures/theater-state.json"}
It serves file[key] as its state and says yes to every command (and changes nothing).
Save a real state with:  curl http://<remote-pc>:8765/api/state > my-state.json
"""
import json
from pathlib import Path

from devices import Base

ROOT = Path(__file__).resolve().parents[2]


class Device(Base):
    poll = 5.0

    def __init__(self, spec):
        super().__init__(spec)
        self.actions = tuple(spec.get("actions", [])) or (self.key,)
        self.file = ROOT / spec["file"]

    def read(self, state):
        return json.loads(self.file.read_text(encoding="utf-8")).get(self.key)

    def act(self, q):
        return {"ok": True, "snapshot": True}
