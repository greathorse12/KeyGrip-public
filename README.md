# KeyGrip

**Touch widgets for running a home theater from a phone or tablet.**

KeyGrip is a set of small, carefully tuned controls for moving through films and music from a small screen in a dark room: a seek bar you can work with one thumb, a jump dial, level dials, a D-pad you can't miss and a speaker map. It also includes a tiny server that connects them to real gear.

![A working theater remote, built from the KeyGrip widgets](docs/img/remote.png)

![Switching the center speaker on: the levels lock while the receiver switches, then the C speaker lights up in the speaker map; then one drag raises the seat shakers by 2 dB](docs/img/switches.gif)

## What this is, and what it isn't

KeyGrip is a **collection of design decisions**, not a works-with-everything remote. Every home theater is different, so the expected path is:

1. Try the widgets in the [demo](#try-the-demo).
2. Fork the repo.
3. Wire the widgets to *your* equipment.

The repo ships one complete, working example, the remote for the author's own theater (`examples/theater/`), and connectors for the gear it runs on. Pull requests that add a sensible set of widgets for a new type of device are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## The widgets

| Widget | What it does | The idea behind it |
|---|---|---|
| [Seek bar](widgets/seek-bar/) | Tap or drag anywhere to jump in a video | Slide up while dragging for ¼ and 1/10 speed. Drag off the bar to cancel. The time floats above your finger. |
| [Jump dial](widgets/jump-dial/) | Fixed skips: 30 s, 2, 5, 10, 15, 30 min | One control for every jump size. The cell under the dot is the jump you get. |
| [Level dial](widgets/level-dial/) | Volume and channel levels | Tap a side for a small step, drag further for bigger ones, return to the middle to cancel. |
| [Nav pad](widgets/nav-pad/) | Up/down/left/right/OK plus corner keys | Arrow wedges run to the corners, so every arrow is a huge target. Dead rings around OK and the corner keys absorb near-misses. |
| [Transport](widgets/transport/) | Previous, rewind, play/pause, fast-forward, next | A big gold play/pause that flips the moment you tap it. |
| [Press feel](widgets/press-feel/) | The feedback every key shares | A 0.3 s glow on every tap, and repeat taps always go through. |
| [Speaker map](widgets/speaker-map/) | Which speakers the source is feeding | Solid = from the source, dotted = filled in by the receiver, grey = silent. |
| [Themes](widgets/themes/) | Colors and type | Everything is a CSS token. A movie theme (Blade Runner 2049) is only a token swap. |

Why each one behaves the way it does, with the tuned numbers: [docs/DESIGN.md](docs/DESIGN.md).

### In motion

Seek bar: drag to a spot, slide up to fine-tune, let go to jump.

![The seek bar: dragging to a new time, sliding up for fine control, then letting go](docs/img/seek-bar.gif)

Jump dial: tap for a quick skip, or drag out to a bigger one.

![The jump dial: a tap skips ahead, then a drag out to a five-minute jump](docs/img/jump-dial.gif)

Level dial, set up for volume: drag further for a bigger step, or back to the middle to cancel.

![The level dial raising the volume by 6 dB with one drag, then a second drag cancelled by returning to the middle](docs/img/volume-dial.gif)

Blu-ray: picking the Blu-ray tab switches the receiver's input. One button plays or pauses, and each tap on fast forward steps the speed up, counted by the dots under the key.

![The Blu-ray tab: tapping the tab, then Play, then fast forward three times, then Play again to return to normal speed](docs/img/bluray.gif)

Preshow: tap Slides while people find their seats, then Intro and a couple of trailers on the way in. Taps made while a clip plays are queued, and each trailer follows its rating band card. More in [docs/PRESHOW.md](docs/PRESHOW.md).

![The preshow buttons: Slides, then Intro, then two trailer buttons tapped while the intro plays; the trailers play back to back on the theater screen](docs/img/preshow.gif)

**\* Bring your own clips.** No intros, trailers or slides come with KeyGrip. The footage above is from the author's own library.

## Try the demo

The demo runs every widget against a fake player and receiver in your browser. Nothing needs to be installed beyond Python:

```sh
python -m http.server 8000
```

Then open <http://localhost:8000/demo/>, ideally on a phone or tablet on the same network. (The widgets are ES modules, so they need a web server. Opening the file directly won't work.)

## Run it on your gear

Needs Python 3.10 or newer, nothing else. The server uses the standard library only.

1. Copy the example config into your private folder:
   ```sh
   mkdir local
   cp examples/theater/config.json local/config.json
   ```
2. Edit `local/config.json`: your devices' addresses, inputs and switches. See [Devices](#built-in-devices).
3. Start the server:
   ```sh
   python -I server/keygrip.py
   ```
4. On your tablet, open `http://<that-computer>:8765/`. In Safari, use **Share › Add to Home Screen** to make it full-screen.

On Windows, `pythonw -I server/keygrip.py` runs it without a console window. To start it at boot, see [docs/AUTOSTART.md](docs/AUTOSTART.md).

### Built-in devices

| Type | Gear | Connection | Tested on |
|---|---|---|---|
| `denon` | Denon / Marantz AV receivers | Telnet (TCP 23) | Denon AVR-X3800H |
| `android_tv` | Android TV / Google TV boxes | adb over the network, plus a small helper for play position and jumps | Walmart onn 4K Plus |
| `pjlink` | Projectors that speak PJLink (most brands) | TCP 4352 | XGIMI Titan |
| `preshow` | A theater intro and rated trailers, full screen on an Android TV box | adb, plus KeyGrip Player on the box | Walmart onn 4K Plus |
| `snapshot` | None: replays a saved state | A JSON file | Page design without hardware |

Each device file's opening comment lists its config keys and commands. The preshow (intro and trailer buttons) has its own guide: [docs/PRESHOW.md](docs/PRESHOW.md).

## Make it yours

- **`local/`** is your house. It's in `.gitignore`, so your config, your own device parts (`local/devices/*.py`), extra page cards (`local/web/extras.js`) and any saved data never get committed. The author's Blu-ray player and to-do list live there.
- **Your page:** copy `examples/theater/` to a new folder, point `"page"` in your config at it and rearrange the widgets.
- **New gear:** write a device part. It's one class with `read()` and `act()`. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#adding-a-device).

## Repo layout

```
KeyGrip/
  widgets/        the product: one folder per widget (JS module + CSS + notes), plus base styles and themes
  server/         keygrip.py (the small core) and devices/ (the built-in device parts)
  examples/theater/  a complete remote: page, wiring and config for one real theater
  demo/           every widget on fake devices, no server needed
  docs/           design notes and architecture
  tests/          server tests and a headless-browser smoke test
  local/          yours, never committed (config, private devices, extras)
```

## Safety

The server has **no login**. Run it on your home network only and never forward its port to the internet. It only accepts the commands each device part explicitly allows, and it never passes text from the page to a shell.

## Status

- Used daily in one theater: Denon AVR-X3800H, XGIMI Titan projector, onn 4K Plus.
- Laid out for an iPad mini held upright. A phone layout is next.
- Apps that don't share their length (Netflix, Hulu, Prime Video) still get a seek bar: a sliding one-hour window around now.
- Sound switches are incomplete. On the AVR-X3800H, Dynamic EQ, Dynamic Volume and Reference Level can be read but not changed over the network (telnet, HTTP and the setup page all refuse), so KeyGrip shows them as status only. Greying out switches a sound mode doesn't allow is not built yet.

## Tests

```sh
python -m unittest discover -s tests          # server, no hardware needed
node tests/ui-smoke.mjs http://localhost:8000/demo/ demo   # taps the widgets in headless Edge/Chrome
```

See [CONTRIBUTING.md](CONTRIBUTING.md#testing) for testing a full page against a saved theater state.

## Changes

See [CHANGELOG.md](CHANGELOG.md).

## License

[MIT](LICENSE). It covers KeyGrip's code and docs. The app icons in `examples/theater/icons/` and the film and theater clips shown in the preshow animation belong to their owners and are not covered.
