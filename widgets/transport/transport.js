// Transport row: previous, rewind, a big gold play/pause, fast-forward, next.
// Play/pause shows what a tap will do (pause while playing, play otherwise) and flips the moment
// it's tapped, before the player answers. The page holds off on overwriting it for a moment.
export function showPlayPause(button, playing) {
  button.textContent = playing ? "⏸︎" : "▶︎";
  button.setAttribute("aria-label", playing ? "Pause" : "Play");
}
