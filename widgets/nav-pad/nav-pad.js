// Nav pad: a D-pad drawn as one SVG, sized for thumbs in a dark room.
//   Four even arrow wedges whose dividing lines run to the pad's corners, so every arrow is a big target.
//   An oval OK in the middle, ringed by a dead "moat" so a near-miss does nothing.
//   Extra keys (Home, Back, Stop...) are the pad's corners: round keys the pad's edges run into,
//   ringed by a moat. Back draws the usual U-turn arrow; a label with \n breaks onto two lines.
// Every key uses press feel: a quick glow, and repeat taps all go through.
import { press } from "../press-feel/press-feel.js";

const PAD = { W: 684, H: 504, RX: 150, RY: 120, MOAT: 20, FENCE: 17, ROUND: 44, TIP: 10, CR: 46, FILLET: 7 };
// Drawn symbols for corner keys, in a 24-unit box (stroked)
const ICONS = { back: "M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" };

// svg: an empty <svg class="rpad" viewBox="0 0 684 504">.
// corners: {tl|tr|bl|br: [key, label, size]} (size scales the key, default 1). onKey(key): called on every press with up/down/left/right/ok or a corner key.
export function navPad(svg, { corners = {}, onKey }) {
  const { W, H, RX, RY, MOAT, CR } = PAD, CX = W / 2, CY = H / 2;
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
  // Pad outline, clockwise from the top-left corner. A corner with a key is cut away around the key's
  // dead ring, and the cut meets each edge through a small fillet, so the wedges never end in a
  // sharp point.
  const clip = el("clipPath", { id: svg.id + "-clip" }, el("defs", {}, svg));
  const F = PAD.FILLET;
  const crOf = pos => CR * (corners[pos][2] || 1);
  const arc = (r, [cx, cy], [x0, y0], [x1, y1]) =>   // short arc from the current point around (cx, cy)
    `A${r},${r} 0 0 ${(x0 - cx) * (y1 - cy) - (y0 - cy) * (x1 - cx) > 0 ? 1 : 0} ${x1.toFixed(2)},${y1.toFixed(2)}`;
  const toward = ([px, py], [qx, qy], r) => { const l = Math.hypot(qx - px, qy - py); return [px + (qx - px) * r / l, py + (qy - py) * r / l]; };
  const CORNER = { tl: [0, 0, 1, 1], tr: [W, 0, -1, 1], br: [W, H, -1, -1], bl: [0, H, 1, -1] };
  let d = "";
  for (const pos of ["tl", "tr", "br", "bl"]) {
    const [ox, oy, sx, sy] = CORNER[pos], pt = (u, v) => [ox + sx * u, oy + sy * v];
    // Clockwise, tl and br are entered along the vertical edge; tr and bl along the horizontal one
    const vertFirst = pos === "tl" || pos === "br";
    // A corner without a key is simply rounded, wide enough that the fence meets the curve
    // nearly square on, so neither wedge ends in a sharp point
    if (!corners[pos]) {
      const R = PAD.ROUND, [p0, p1] = vertFirst ? [pt(0, R), pt(R, 0)] : [pt(R, 0), pt(0, R)];
      d += `${d ? "L" : "M"}${p0}` + arc(R, pt(R, R), p0, p1);
      continue;
    }
    const cr = crOf(pos), RM = cr + MOAT, key = pt(cr, cr);
    const ALONG = cr + Math.sqrt((RM + F) ** 2 - (cr - F) ** 2);   // fillet's distance from the corner along an edge
    const fu = pt(ALONG, F), fv = pt(F, ALONG);                      // fillet centres by each edge
    const eu = pt(ALONG, 0), ev = pt(0, ALONG);                      // where the fillets leave the edges
    const tu = toward(key, fu, RM), tv = toward(key, fv, RM);        // where they meet the ring
    const [e0, f0, t0, t1, f1, e1] = vertFirst ? [ev, fv, tv, tu, fu, eu] : [eu, fu, tu, tv, fv, ev];
    d += `${d ? "L" : "M"}${e0.map(n => n.toFixed(2))}` + arc(F, f0, e0, t0) + arc(RM, key, t0, t1) + arc(F, f1, t1, e1);
  }
  el("path", { d: d + "Z" }, clip);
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
    el("line", { class: "fence", x1, y1, x2, y2, "stroke-width": PAD.FENCE }, g);
  }
  // Where a fence runs into a rounded (key-less) corner, fill in a small fillet on each side
  // so neither wedge ends in a point
  for (const [pos, [ox, oy, sx, sy]] of Object.entries(CORNER)) {
    if (corners[pos]) continue;
    const R = PAD.ROUND, f = PAD.TIP, w = PAD.FENCE / 2, c = [ox + sx * R, oy + sy * R];
    const l = Math.hypot(CX - ox, CY - oy), u = [(CX - ox) / l, (CY - oy) / l];
    for (const side of [1, -1]) {
      const n = [-side * u[1], side * u[0]];
      const v = [ox + (w + f) * n[0] - c[0], oy + (w + f) * n[1] - c[1]], vu = v[0] * u[0] + v[1] * u[1];
      const s = -vu - Math.sqrt(vu * vu - (v[0] ** 2 + v[1] ** 2) + (R - f) ** 2);
      const q = [ox + s * u[0] + (w + f) * n[0], oy + s * u[1] + (w + f) * n[1]];       // fillet centre
      const t1 = [q[0] - f * n[0], q[1] - f * n[1]];                                     // on the fence edge
      const t2 = toward(c, q, R);                                                         // on the corner curve
      const [ax, ay] = [t1[0] - 200 * u[0], t1[1] - 200 * u[1]];
      const out = toward(c, t2, R + 200);
      el("path", { class: "tip", d: `M${t1.map(n => n.toFixed(2))}L${ax.toFixed(2)},${ay.toFixed(2)}L${out.map(n => n.toFixed(2))}L${t2.map(n => n.toFixed(2))}` + arc(f, q, t2, t1) + "Z" }, g);
    }
  }
  // Corner keys touch both pad edges, inside a dead ring that separates them from the wedges
  for (const [pos, [key, label]] of Object.entries(corners)) {
    const cr = crOf(pos), k = cr / CR;
    const [x, y] = { tl: [cr, cr], tr: [W - cr, cr], bl: [cr, H - cr], br: [W - cr, H - cr] }[pos];
    wire(el("circle", { class: "key corner", cx: x, cy: y, r: cr }, svg), key, label.replace("\n", " "));
    if (ICONS[key]) {
      const size = 44 * k;
      el("path", { class: "icon", d: ICONS[key], transform: `translate(${x - size / 2},${y - size / 2}) scale(${size / 24})` }, svg);
      continue;
    }
    const lines = label.split("\n"), t = el("text", { x, y, class: "word" + (key === "stop" ? " stop" : ""), style: `font-size:${18 * k}px` }, svg);
    lines.forEach((line, i) => el("tspan", { x, dy: i === 0 ? `${-(lines.length - 1) * 0.55}em` : "1.1em" }, t).textContent = line);
  }
  // Oval OK: the same dim amber-to-black as the play/pause key; it glows through a halo on top
  el("ellipse", { class: "moat", cx: CX, cy: CY, rx: RX + MOAT, ry: RY + MOAT }, svg);
  const grad = el("radialGradient", { id: svg.id + "-gold", cx: "50%", cy: "50%", r: "71%" }, svg.querySelector("defs"));
  for (const [o, c] of [["0%", 0], ["40%", 1], ["70%", 2], ["100%", 3]]) el("stop", { offset: o, style: `stop-color: var(--gold-${c})` }, grad);
  const ok = el("ellipse", { class: "ok", cx: CX, cy: CY, rx: RX, ry: RY, fill: `url(#${svg.id}-gold)`, style: "cursor:pointer;outline:none" }, svg);
  wire(ok, "ok", "Select", svg, "ok-sent");
  el("ellipse", { class: "ok-halo", cx: CX, cy: CY, rx: RX - 2, ry: RY - 2 }, svg);
  el("text", { x: CX, y: CY, class: "ok-text" }, svg).textContent = "OK";
}
