# Changelog

All notable changes to KeyGrip. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- Docs: starting the server automatically at boot on Windows, macOS and Linux (docs/AUTOSTART.md).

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
