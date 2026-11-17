// Jump dial: fixed-size skips through a video, on the same tap/drag feel as the level dial.
//   Tap the right half = skip ahead the smallest size (30 s), left half = go back.
//   Drag: the scale spans the dial, one cell per size, and the cell under the dot is the jump you get.
//   Drag back to the middle = cancel. The bubble shows the size and the time you'll land on.
import { hms, stepText } from "../util.js";

const LABEL = s => s < 60 ? s + "s" : s % 60 ? hms(s) : s / 60 + "m";

// box: the element that holds the dial. steps: jump sizes in seconds, smallest first.
// enabled(): false while nothing can be jumped. target(delta): where a jump would land, in seconds.
// onJump(delta): called once on release.
export function jumpDial(box, { steps = [30, 120, 300, 600, 900, 1800], enabled = () => true, target, onJump }) {
  const label = `Jump. Tap right side to skip ahead ${LABEL(steps[0])}, left to go back. ` +
    "Drag further for bigger jumps; drag back to the middle to cancel.";
  box.insertAdjacentHTML("beforeend",
    `<button class="knob" aria-label="${label}"><span>‹</span><b></b><span>›</span></button>` +
    `<span class="bubble" aria-hidden="true"></span><div class="scale" aria-hidden="true"></div>`);
  const knob = box.querySelector(".knob"), bubble = box.querySelector(".bubble"), scale = box.querySelector(".scale");
  const dot = knob.querySelector("b");
  scale.style.gridTemplateColumns = `repeat(${steps.length * 2 + 1}, 1fr)`;
  scale.innerHTML = [...steps].reverse().map(v => -v).concat([0], steps)
    .map(v => `<span data-d="${v}"${v > 0 ? ' class="up"' : ""}>${stepText(v, LABEL)}</span>`).join("");
  const cells = scale.querySelectorAll("[data-d]");
  let x0 = null, side = 1, moved = false, delta = 0;
  const show = dd => {
    for (const c of cells) c.classList.toggle("hit", +c.dataset.d === dd);
    bubble.classList.toggle("show", dd !== null);
    if (dd === null) return;
    bubble.classList.toggle("zero", dd === 0);
    bubble.innerHTML = dd ? `${dd > 0 ? "+" : "−"}${hms(Math.abs(dd))}<small>to ${hms(target(dd))}</small>` : "0<small>cancel</small>";
    bubble.style.top = (knob.offsetTop - 10) + "px";
  };
  const cellW = () => knob.clientWidth / cells.length;
  const stepFor = dx => {
    if (Math.abs(dx) < 12 && !moved) return side * steps[0];
    moved = true;
    const i = Math.max(-steps.length, Math.min(steps.length, Math.round(dx / cellW())));
    return i === 0 ? 0 : Math.sign(i) * steps[Math.abs(i) - 1];
  };
  knob.addEventListener("pointerdown", e => {
    if (!enabled() || box.classList.contains("busy")) return;
    const r = knob.getBoundingClientRect();
    x0 = e.clientX; moved = false; side = e.clientX >= r.left + r.width / 2 ? 1 : -1;
    delta = stepFor(0); show(delta); knob.setPointerCapture(e.pointerId);
  });
  knob.addEventListener("pointermove", e => {
    if (x0 === null) return;
    const dx = e.clientX - x0;
    delta = stepFor(dx); show(delta);
    const lim = steps.length * cellW();
    dot.style.transform = `translateX(${Math.max(-lim, Math.min(lim, dx))}px)`;
  });
  const end = send => {
    if (x0 === null) return;
    x0 = null; dot.style.transform = ""; show(null);
    if (send && delta) onJump(delta);
  };
  knob.addEventListener("pointerup", () => end(true));
  knob.addEventListener("pointercancel", () => end(false));
  knob.addEventListener("click", e => e.preventDefault());
  knob.addEventListener("keydown", e => {
    const d = { ArrowRight: steps[0], ArrowLeft: -steps[0] }[e.key];
    if (!d || !enabled()) return;
    e.preventDefault(); onJump(d);
  });
  return { knob };
}
