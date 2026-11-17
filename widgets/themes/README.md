# Themes

Every widget draws with the CSS tokens in [`../keygrip.css`](../keygrip.css) (`--bg`, `--card`, `--accent`, `--glow-text`, `--title-font` and the rest). A theme is a stylesheet that overrides those tokens for `body[data-theme="<name>"]`, and optionally adds a backdrop.

- `bladerunner.css`: Blade Runner 2049. Neon pink accent, cyan "on", condensed titles, scanlines.

To add one, copy `bladerunner.css`, change the tokens, and turn it on with `document.body.dataset.theme = "<name>"`. The example page takes `?theme=<name>` in the address.

Keep the dark-room rule: dim surfaces, with only the accent and status colors bright.
