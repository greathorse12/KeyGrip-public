// Nav pad: a D-pad drawn as one SVG, sized for thumbs in a dark room.
//   Four even arrow wedges whose dividing lines run to the pad's corners, so every arrow is a big target.
//   An oval OK in the middle, ringed by a dead "moat" so a near-miss does nothing.
//   Extra keys (Home, Back, Stop...) float as circles in the corners, also ringed by a moat.
// Every key uses press feel: a quick glow, and repeat taps all go through.
import { press } from "../press-feel/press-feel.js";

const PAD = { W: 684, H: 420, RX: 150, RY: 100, MOAT: 12, R: 16, CR: 38, INSET: 16 };

// svg: an empty <svg class="rpad" viewBox="0 0 684 420">.
// corners: {tl|tr|bl|br: [key, label]}. onKey(key): called on every press with up/down/left/right/ok or a corner key.
export function navPad(svg, { corners = {}, onKey }) {
  const { W, H, RX, RY, MOAT, R, CR, INSET } = PAD, CX = W / 2, CY = H / 2;
  const NS = "http://www.w3.org/2000/svg";
  const el = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent.appendChild(e); return e; };
  const rad = d => d * Math.PI / 180;
  const edge = d => Math.min((W / 2) / Math.max(Math.abs(Math.cos(rad(d))), 1e-9), (H / 2) / Math.max(Math.abs(Math.sin(rad(d))), 1e-9));
  const oval = d => 1 / Math.hypot(Math.cos(rad(d)) / RX, Math.sin(rad(d)) / RY);
  const at = (d, r) => [CX + r * Math.cos(rad(d)), CY + r * Math.sin(rad(d))];
  const CA = Math.atan2(H / 2, W / 2) * 180 / Math.PI;   // centre-to-corner angle
  if (!svg.id) svg.id = "pad-" + Math.random().toString(36).slice(2, 8);
  svg.classList.add("rpad");
  const wire = (node, key, label, glow = node, cls) => {
    node.dataset.key = key;
    node.setAttribute("role", "button"); node.setAttribute("tabindex", "0"); node.setAttribute("aria-label", label);
    const go = () => press(node, () => onKey(key), glow, cls);
    node.addEventListener("click", go);
    node.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
  };
  const clip = el("clipPath", { id: svg.id + "-clip" }, el("defs", {}, svg));
  el("rect", { width: W, height: H, rx: R }, clip);
  const g = el("g", { "clip-path": `url(#${svg.id}-clip)` }, svg);
  // Arrow wedges: centre to pad edge, each spanning the pad corner to corner on its side
  const arrows = [["right", -CA, CA, "▶", "Right"], ["down", CA, 180 - CA, "▼", "Down"], ["left", 180 - CA, 180 + CA, "◀", "Left"], ["up", 180 + CA, 360 - CA, "▲", "Up"]];
  for (const [key, from, to, glyph, label] of arrows) {
    const [x1, y1] = at(from, edge(from)), [x2, y2] = at(to, edge(to));
    const mid = (from + to) / 2;
    wire(el("path", { class: "key", d: `M${CX},${CY}L${x1.toFixed(1)},${y1.toFixed(1)}L${x2.toFixed(1)},${y2.toFixed(1)}Z` }, g), key, label);
    const [tx, ty] = at(mid, (oval(mid) + MOAT + edge(mid)) / 2);
    el("text", { x: tx, y: ty, class: "glyph" }, svg).textContent = glyph;
  }
  for (const [, from] of arrows) {
    const [x1, y1] = at(from, oval(from)), [x2, y2] = at(from, edge(from) + 20);
    el("line", { class: "fence", x1, y1, x2, y2 }, g);
  }
  // Corner circles float above the wedges inside a dead ring
  const POS = { tl: [INSET + CR, INSET + CR], tr: [W - INSET - CR, INSET + CR], bl: [INSET + CR, H - INSET - CR], br: [W - INSET - CR, H - INSET - CR] };
  for (const [pos, [key, label]] of Object.entries(corners)) {
    const [x, y] = POS[pos];
    el("circle", { class: "moat", cx: x, cy: y, r: CR + MOAT }, g);
    wire(el("circle", { class: "key corner", cx: x, cy: y, r: CR }, svg), key, label);
    el("text", { x, y, class: "word" + (key === "stop" ? " stop" : "") }, svg).textContent = label;
  }
  // Oval OK: dim amber rim fading to black; it glows through a halo on top
  el("ellipse", { class: "moat", cx: CX, cy: CY, rx: RX + MOAT, ry: RY + MOAT }, svg);
  const grad = el("radialGradient", { id: svg.id + "-gold", cx: "50%", cy: "50%", r: "50%" }, svg.querySelector("defs"));
  for (const [o, c] of [["0%", "#0c0803"], ["40%", "#1d1406"], ["70%", "#3d2a0d"], ["100%", "#8a6224"]]) el("stop", { offset: o, "stop-color": c }, grad);
  const ok = el("ellipse", { class: "ok", cx: CX, cy: CY, rx: RX, ry: RY, fill: `url(#${svg.id}-gold)`, style: "cursor:pointer;outline:none" }, svg);
  wire(ok, "ok", "Select", svg, "ok-sent");
  el("ellipse", { class: "ok-halo", cx: CX, cy: CY, rx: RX - 2, ry: RY - 2 }, svg);
  el("text", { x: CX, y: CY, class: "ok-text" }, svg).textContent = "OK";
}
