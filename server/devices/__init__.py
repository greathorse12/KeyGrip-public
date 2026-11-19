"""Device parts for the KeyGrip server.

Each device is a module with a `Device` class built on `Base`. The server makes one per entry in the
config's "devices" list, reads it on a timer, and hands it the page's commands. See docs/ARCHITECTURE.md.
"""
import threading

KEEP = object()   # read() returns this when the device has already published its state itself


class Base:
    key = "device"     # its name in /api/state (the config can override it with "key")
    actions = ()       # the "a" values it answers on /api/act; empty = just its key
    poll = 3.0         # seconds between reads; None = never read
    reread_after_act = True   # read again right after each command (off for slow reads, like a TV box)

    def __init__(self, spec):
        self.spec = spec
        self.key = spec.get("key", self.key)
        self.actions = tuple(self.actions) or (self.key,)
        self.wake = threading.Event()
        self.publish = lambda value: None   # the server swaps in a function that stores the value in the state

    def start(self, state):
        """Read on a timer. A command wakes the loop early so the page sees the result quickly."""
        if self.poll is not None:
            threading.Thread(target=self._loop, args=(state,), daemon=True).start()

    def _loop(self, state):
        while True:
            try:
                value = self.read(state)
                if value is not KEEP:
                    self.publish(value)
            except Exception:
                self.publish(self.on_error())
            self.wake.wait(self.poll)
            self.wake.clear()

    def read(self, state):
        """This device's part of the state the page sees. `state` is everyone's last values, read-only.

        A device that publishes on its own (for example from a line the gear keeps open) returns KEEP.
        """
        return None

    def on_error(self):
        return None

    def view(self, value):
        """Last change before the value goes out to the page (for example, how old a reading is)."""
        return value

    def act(self, q):
        """Run one command from the page. `q` is the query string as a dict. Return {"ok": ...}."""
        return {"ok": False, "error": "unknown command"}

    def nudge(self, delay=0.25):
        """Re-read soon, after a command."""
        threading.Timer(delay, self.wake.set).start()
