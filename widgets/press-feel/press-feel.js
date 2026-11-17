// Press feel: every tap gets a quick 0.3 s glow and goes straight through.
// Repeat taps are never blocked, so three fast taps send three presses.
export const FLASH_MS = 300;

// el: what was tapped. send: does the work. glow: the element that shows the flash (defaults to el).
// cls: the class that plays the flash (the nav pad's OK oval glows through its SVG with "ok-sent").
export function press(el, send, glow = el, cls = "sent") {
  glow.classList.remove(cls);
  void glow.getBoundingClientRect();   // restart the flash on a quick second tap
  glow.classList.add(cls);
  clearTimeout(glow._flash);
  glow._flash = setTimeout(() => glow.classList.remove(cls), FLASH_MS);
  send();
}
