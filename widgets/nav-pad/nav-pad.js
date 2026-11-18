// Nav pad: a D-pad drawn as one SVG, sized for thumbs in a dark room.
//   Four even arrow wedges whose dividing lines run to the pad's corners, so every arrow is a big target.
//   An oval OK in the middle, ringed by a dead "moat" so a near-miss does nothing.
//   Extra keys (Home, Back, Stop...) are the pad's corners: round keys the pad's edges run into,
//   ringed by a moat. Back draws the usual U-turn arrow; a label with \n breaks onto two lines.
// Every key uses press feel: a quick glow, and repeat taps all go through.
import { press } from "../press-feel/press-feel.js";

const PAD = { W: 684, H: 420, RX: 150, RY: 100, MOAT: 14, R: 16, CR: 46 };
// Drawn symbols for corner keys, in a 24-unit box (stroked)
const ICONS = { back: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" };

// svg: an empty <svg class="rpad" viewBox="0 0 684 420">.
// corners: {tl|tr|bl|br: [key, label]}. onKey(key): called on every press with up/down/left/right/ok or a corner key.
export function navPad(svg, { corners = {}, onKey }) {
  const { W, H, RX, RY, MOAT, R, CR } = PAD, CX = W / 2, CY = H / 2;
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
  const rc = pos => corners[pos] ? CR : R;
  const [a, b, c, d] = ["tl", "tr", "br", "bl"].map(rc);
  el("path", { d: `M${a},0H${W - b}A${b},${b} 0 0 1 ${W},${b}V${H - c}A${c},${c} 0 0 1 ${W - c},${H}H${d}A${d},${d} 0 0 1 0,${H - d}V${a}A${a},${a} 0 0 1 ${a},0Z` }, clip);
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
  // Corner keys touch both pad edges, inside a dead ring that separates them from the wedges
  const POS = { tl: [CR, CR], tr: [W - CR, CR], bl: [CR, H - CR], br: [W - CR, H - CR] };
  for (const [pos, [key, label]] of Object.entries(corners)) {
    const [x, y] = POS[pos];
    el("circle", { class: "moat", cx: x, cy: y, r: CR + MOAT }, g);
    wire(el("circle", { class: "key corner", cx: x, cy: y, r: CR }, svg), key, label.replace("\n", " "));
    if (ICONS[key]) {
      const s = 44 / 24;
      el("path", { class: "icon", d: ICONS[key], transform: `translate(${x - 22},${y - 22}) scale(${s})` }, svg);
      continue;
    }
    const lines = label.split("\n"), t = el("text", { x, y, class: "word" + (key === "stop" ? " stop" : "") }, svg);
    lines.forEach((line, i) => el("tspan", { x, dy: i === 0 ? `${-(lines.length - 1) * 0.55}em` : "1.1em" }, t).textContent = line);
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
