# Changelog

All notable changes to KeyGrip. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- MIT license.
- Docs: two more animations in the README, the center speaker switch with a seat-shaker level change, and the Blu-ray tab.
- Docs: an animation of the preshow buttons in the README and docs/PRESHOW.md, showing queued taps, with a note that the clips are yours to supply.

## [0.4.0] - 2026-12-04

A preshow slideshow, https for the remote, and request bodies for devices, so a house can wire typed or spoken jobs for an agent into its own page.

### Added
- Preshow: a Slides button plays the library's `slides/` folder as a shuffled slideshow, 30 seconds a slide with fades, looping for about 40 minutes. The next Intro or trailer cuts it off, and a running slideshow is remembered across server restarts. See docs/PRESHOW.md.
- Server: an optional `tls` certificate in the config (`{"cert": ..., "key": ...}`) turns on https on the same port as http. Each connection is checked for a TLS greeting, so existing http bookmarks keep working. Browsers only allow the microphone on https pages.
- Server: `POST /api/act` passes a request body to the device as `_body` (with `_type`, the content type), for example a voice recording. Bodies are capped at 20 MB.

## [0.3.0] - 2026-11-26

Preshow (theater intro and trailers), quick app buttons, receiver changes that show up at once, and a page that's easier to scroll.

### Added
- Preshow: Intro, G/PG, PG-13 and R/NR buttons at the top of the Streaming tab play a theater intro or a rated trailer full screen on the TV box, each trailer led by its MPA band card. Taps while a clip plays are queued. See docs/PRESHOW.md.
- KeyGrip Player, a small Android app for the TV box: a black screen straight into the clips, no on-screen chrome, with a media session so the seek bar and play/pause work on it.
- Server: `media` folders in the config are served with byte ranges, for the player.
- Android TV boxes: an `apps` list in the config gives quick-launch buttons; `key=launch&app=<package>` opens one (only apps on the list). State adds `front`, the app on screen.
- Theater example, Streaming tab: square app buttons under the D-pad, five across, each showing a grey one-colour version of the app's icon (`icons/<package>.svg`, name shown if there's no icon). The app on screen switches to its own colours (`icons/<package>.color.svg`). Icons that don't say what they are (YouTube Music) get a small name.

### Changed
- Denon/Marantz receivers: the server keeps one line open and passes each change the receiver announces straight to the page, with a full status read every 15 s to catch anything missed.
- Theater example: the projector reads On, Light sleep (off, still answering on the network) or Deep sleep (off and not answering), instead of Off and a red "Not answering".
- Theater example: the preshow buttons sit at the top of the Streaming tab, next to the playback keys they work with.
- Theater example: a button-tall empty band between every section, so there's always a clear place to put a thumb and drag the page.

### Known limitations
- Sound switches are incomplete. On the Denon AVR-X3800H, Dynamic EQ, Dynamic Volume and Reference Level can be read but not changed over the network; every route (telnet, HTTP, the setup page) refuses. KeyGrip shows them as status only. Greying out switches that the current sound mode doesn't allow is not built yet.

## [0.2.0] - 2026-11-18

Nav pad and Blu-ray controls reworked after hands-on testing in the theater.

### Added
- Docs: starting the server automatically at boot on Windows, macOS and Linux (docs/AUTOSTART.md).
- Nav pad: corner keys can be sized one by one (`[key, label, size]`); a `back` corner draws the usual U-turn arrow; a `\n` in a label breaks it onto two lines.
- Theater example, Blu-ray tab: a row of small keys under the D-pad (Power, Eject, Stop, Option, Status, Audio, Subtitle). Power uses separate on and off codes and asks before switching off.
- Theater example, Blu-ray tab: fast forward and rewind follow the player's state. They show fast-search icons while playing and slow-motion icons while paused, with a five-step speed meter. In slow motion the other direction greys out and play/pause shows Play.
- Theme tokens for the gold keys (`--gold-0` to `--gold-3`), so play/pause and OK share one set of colours.

### Changed
- Nav pad: corner keys now form the pad's corners. The pad's edges run into them, with small fillets instead of sharp points. Corners without a key are rounded, and the dividers meet them without sharp tips.
- Nav pad: 20% taller, wider gaps, no outlines; OK uses the same dim gradient as play/pause, with larger lettering.
- Gold keys: borderless, and a brighter orange in place of mustard.
- Level dial: an up-or-down swipe that starts on a dial now scrolls the page and changes nothing. Knobs are narrower on phones, and the example page has wider side margins to scroll on.
- Play/pause draws its icon instead of using a text symbol. Android showed the symbol as a colour emoji with a stray box beside it.
- Theater example, Blu-ray tab: Pop up takes the D-pad's lower-right corner; the upper-right corner reads Top Menu.

## [0.1.0] - 2026-11-17

First layout as a widget collection.

### Added
- Widgets as standalone modules: seek bar, jump dial, level dial, nav pad, transport, press feel, speaker map, plus base tokens and a Blade Runner 2049 theme.
- A demo page that runs every widget on fake devices, with no server needed.
- Server core (`server/keygrip.py`) with one part per device: Denon/Marantz receivers, Android TV boxes over adb, and PJLink projectors.
- A `snapshot` device that replays a saved state, for page work without hardware.
- A private `local/` folder for each house's config, own device parts and page extras.
- Docs: design notes, architecture, contributing guide. Tests: server unit tests and a headless-browser smoke test.

### Changed
- The theater remote (formerly one `index.html` and one `server.py`) is now `examples/theater/`, built from the widgets.
- Streaming tab: waking the TV box is now its own command (`key=wake`), sent by the page after switching the receiver input.
