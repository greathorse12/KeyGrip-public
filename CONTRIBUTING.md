# Contributing

Thanks for looking. KeyGrip is a small project with a clear scope. Read this first so your time isn't wasted.

## What fits

- **A widget set for a new type of device.** For example, controls that make sense for a turntable, a lighting scene or a game console. Open an issue first using the *Device widgets* template: what the device can report, what it can do, and how a thumb should drive it.
- **Better feel for an existing widget.** Tuning, accessibility, a gesture that's easier to discover. Explain the problem you hit, ideally with a screen recording.
- **A device part** (`server/devices/`) for widely-owned gear that fits the existing widgets.
- **Bug fixes**, and docs that make forking easier.

## What doesn't

- Making one remote that supports every brand. Forks are the plan; see the README.
- Frameworks, bundlers or a build step. Widgets are plain ES modules and CSS.
- Server dependencies. The server is standard-library Python.
- Cloud services or accounts in the shared code. (A fork can do what it likes in `local/`.)

## Ground rules

**Widgets** (see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md#widgets) and [docs/DESIGN.md](docs/DESIGN.md)):

- `widget(rootElement, options)`, builds its own markup, no `fetch`, callbacks only.
- Colors and fonts only through the tokens in `widgets/keygrip.css`.
- Touch targets of at least `var(--tap)` (52 px). Nothing is sent until the finger lifts. Every gesture can be cancelled.
- Every control is reachable by keyboard and has an `aria-label` that explains the gesture.
- A short `README.md` in the widget's folder: what it does, its options, and the numbers it was tuned to.
- Add it to `demo/` so people can try it without hardware.

**Device parts:**

- Allow-list every command and value. Never pass page text to a shell.
- Timeouts on every network call.
- Absolute values over relative steps.
- Note the model you tested on in the module's opening comment.

**Style:** match the code around you. Comments say *why*, in plain words. Python follows PEP 8 with long lines allowed (120). JavaScript uses `const` by default, semicolons, and small named functions.

## Testing

```sh
python -m unittest discover -s tests
```

Browser smoke test (Node 22+, Edge or Chrome):

```sh
python -I server/keygrip.py --config tests/fixtures/replay-config.json     # serves on 127.0.0.1:8766
node tests/ui-smoke.mjs http://127.0.0.1:8766/demo/ demo shots/
node tests/ui-smoke.mjs http://127.0.0.1:8766/ page shots/
```

`replay-config.json` runs the example page against a saved theater state (`tests/fixtures/theater-state.json`), so you can work on a page with no hardware. To capture your own: `curl http://<remote-pc>:8765/api/state > my-state.json`.

**Never point the `demo` or `page` modes at a live remote.** They tap real controls. The `look` mode only renders and screenshots, so it's safe on a live remote: `node tests/ui-smoke.mjs http://<remote-pc>:8765/ look shots/`.

If you change a device part, say in the pull request which hardware you tested it on.

## Pull requests

- One change per pull request. Small is good.
- Fill in the template: what changed, why, how you tested, and screenshots or a recording for anything visible.
- Update `CHANGELOG.md` under *Unreleased*.
