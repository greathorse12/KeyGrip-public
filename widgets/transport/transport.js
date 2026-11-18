// Transport row: previous, rewind, a big gold play/pause, fast-forward, next.
// Play/pause shows what a tap will do (pause while playing, play otherwise) and flips the moment
// it's tapped, before the player answers. The page holds off on overwriting it for a moment.
// The icons are drawn, not typed: Android shows ⏸ and ▶ as colour emoji, and some fonts draw the
// text-style selector after them as a stray box.
const ICONS = {
  pause: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><rect x="5" y="4" width="5" height="16" rx="1"/><rect x="14" y="4" width="5" height="16" rx="1"/></svg>',
  play: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path d="M7 4.5v15a1 1 0 0 0 1.5.86l12.5-7.5a1 1 0 0 0 0-1.72L8.5 3.64A1 1 0 0 0 7 4.5z"/></svg>',
};

export function showPlayPause(button, playing) {
  const want = playing ? "pause" : "play";
  if (button.dataset.icon !== want) { button.innerHTML = ICONS[want]; button.dataset.icon = want; }
  button.setAttribute("aria-label", playing ? "Pause" : "Play");
}
