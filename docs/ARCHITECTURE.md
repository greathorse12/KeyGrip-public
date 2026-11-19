# Architecture

```
 tablet (browser)                              home-theater PC                         gear
 ┌──────────────────────────┐  GET /api/events   ┌──────────────────────────┐
 │ page (index.html, app.js)│ ◀─ on each change ─│ server/keygrip.py        │   telnet   ┌──────────┐
 │                          │                    │   state cache            │ ◀────────▶ │ receiver │
 │  widgets ── callbacks ──▶│ POST /api/act?a=…  │   one reader per device  │   adb      ┌──────────┐
 │                          │ ──────────────────▶│   commands by name ─────▶│ ◀────────▶ │ TV box   │
 └──────────────────────────┘                    │ server/devices/*.py      │   PJLink   ┌──────────┐
                                                 │ local/devices/*.py       │ ◀────────▶ │ projector│
                                                 └──────────────────────────┘            └──────────┘
```

There are three layers, and each one only talks to its neighbour:

1. **Widgets** (`widgets/`) know nothing about devices or the network. They take an element and some callbacks, and call the callbacks when the user does something.
2. **The page** (`examples/theater/`) places the widgets, wires their callbacks to commands, and draws the server's state.
3. **The server** (`server/`) keeps a state cache that one reader per device fills, and passes each command to the device that owns it.

## Widgets

Every widget is a plain ES module plus a CSS file. There's no framework and no build step.

```js
import { seekBar } from "/widgets/seek-bar/seek-bar.js";
const seek = seekBar(document.getElementById("seek"), {
  send: (kind, ms) => act({ a: "onn", key: kind, ms }),   // "seek" to ms, or "jump" by ms
  notify: toast,
});
seek.update(state.onn);   // on every state poll
```

Rules for widgets:

- **Signature:** `widget(rootElement, options)`. The widget builds its own markup inside the root and returns a small handle (or nothing).
- **No network.** A widget never calls `fetch`. It calls the callbacks it was given.
- **Styling through tokens only** (`var(--accent)` and the rest), so themes work.
- **Accessible:** real buttons or `role`/`tabindex`, an `aria-label` that explains the gesture, and arrow keys where it makes sense.

### The media state the seek bar expects

`seekBar(...).update(media)` takes what a player reports:

| Field | Meaning |
|---|---|
| `canSeek` | the app accepts jumps (no bar when false) |
| `pos` | play position, ms |
| `dur` | length, ms. **0 = the app won't say** (window mode) |
| `playing` | true while playing |
| `age` | how old `pos` is, ms (the bar moves on by this much) |
| `app` | an app id, so the bar knows when the app changed |

Any player that can fill these in gets the full seek bar.

## Server

`server/keygrip.py` is about 150 lines (including blanks) of standard-library Python:

- Loads the config (`local/config.json` by default) and makes one device part per entry in `"devices"`.
- Starts each device's reader. The state cache maps each device's `key` to its last reading.
- `GET /api/state` returns `{<key>: <reading>, …, "devices": [keys], "t": time}`.
- `GET /api/events` streams the same state as server-sent events: one the moment anything changes, and at least one every 15 s. The page listens to it and falls back to polling `/api/state` every 1.5 s while the stream is down.
- `POST /api/act?a=<name>&…` finds the device that answers `a`, runs its `act()`, and returns `{"ok": true|false, …}`. A failure comes back as HTTP 409 with `"error"`. After every command the device is re-read soon, so all screens catch up.
- Serves the page folder at `/`, plus `/widgets/`, `/demo/` and `/local/` (from `local/web/`). Only web file types are served (`.html .js .css` and images), and only from inside those folders.

## Adding a device

A device part is a module with a `Device` class built on `devices.Base`:

```python
from devices import Base

class Device(Base):
    key = "lights"        # its name in /api/state; the config can override it with "key"
    actions = ()          # the "a" names it answers; empty = just its key
    poll = 2.0            # seconds between reads; None = never read

    def __init__(self, spec):           # spec = this device's entry in the config
        super().__init__(spec)
        self.host = spec["host"]

    def read(self, state):              # return this device's state; `state` is everyone's, read-only
        return {"level": 40}

    def act(self, q):                   # q = the query string as a dict
        if q.get("key") == "dim":
            ...
            return {"ok": True}
        return {"ok": False, "error": "unknown command"}
```

By default a device is re-read right after each of its commands. Set `reread_after_act = False` when a read is slow (the TV box does) and call `self.nudge(delay)` yourself where it matters.

Optional hooks: `start(state)` for background threads (call `super().start(state)` to keep the reader; a thread can call `self.publish(value)` itself, and `read()` then returns `devices.KEEP`, the way `denon.py` publishes each line from its open telnet line), `on_error()` for the state to show when `read()` raises, and `view(value)` for a last change before the value goes out (for example, adding how old a reading is).

Put it in `server/devices/<type>.py` to share it, or `local/devices/<type>.py` to keep it private. A file in `local/devices/` wins over a built-in with the same name. Then add `{"type": "<type>", …}` to your config.

Rules for device parts:

- **Allow-list commands.** Check every value against a fixed set or a range, the way `denon.py` checks volume steps.
- **Never build shell commands from page text.** Pass argument lists to `subprocess`.
- **Prefer absolute values over relative steps**, so a repeated request can't stack up.
- **No secrets in config files that get committed.** Read them at run time from your own secret store, inside `local/`.
- **Timeouts on everything.** A device that's off must not hang the server.

## The private `local/` folder

```
local/
  config.json        your config (the server's default)
  devices/*.py       your own device parts, loaded by type name
  web/extras.js      optional: adds cards to the example page (loaded if present)
  web/extras.css
```

The example page tries `import("/local/extras.js")` and carries on without it if it's missing. Extras get the page's `window.KeyGrip.act` and a `keygrip:state` event on every state update.
