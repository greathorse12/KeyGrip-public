// Level dial: one control for "a little / some / a lot", up or down.
//   Tap the right half = small step up, left half = small step down.
//   Drag sideways = medium step, drag further = large step.
//   Drag back to the middle = cancel. Nothing is sent until the finger lifts.
//   A mostly up-or-down swipe is a page scroll, not a turn: the dial drops it and sends nothing.
// A big bubble above the knob shows the step, because a thumb on the knob hides the scale under it.
import { stepText } from "../util.js";

// box: the element that holds the dial (it gets the knob, bubble and scale appended).
// steps: [small, medium, large]. label: the knob's aria-label. onChange(delta): called once on release.
export function levelDial(box, { steps, label = "", onChange }) {
  const [sm, md, lg] = steps;
  box.insertAdjacentHTML("beforeend",
    `<button class="knob" aria-label="${label}"><span>‹</span><b></b><span>›</span></button>` +
    `<span class="bubble" aria-hidden="true"></span><div class="scale" aria-hidden="true"></div>`);
  const knob = box.querySelector(".knob"), bubble = box.querySelector(".bubble"), scale = box.querySelector(".scale");
  const dot = knob.querySelector("b");
  scale.innerHTML = [-lg, -md, -sm, 0, sm, md, lg]
    .map(v => `<span data-d="${v}"${v > 0 ? ' class="up"' : ""}>${stepText(v)}</span>`).join("");
  const cells = scale.querySelectorAll("[data-d]");
  let x0 = null, y0 = 0, side = 1, moved = false, delta = 0;
  const SLOP = 10;   // px of travel before a touch counts as a drag either way
  const show = dd => {
    for (const c of cells) c.classList.toggle("hit", +c.dataset.d === dd);
    bubble.classList.toggle("show", dd !== null);
    if (dd === null) return;
    bubble.classList.toggle("zero", dd === 0);
    bubble.textContent = stepText(dd);
    bubble.style.top = (knob.offsetTop - 10) + "px";
  };
  const stepFor = dx => {
    const a = Math.abs(dx);
    if (a < 12) return moved ? 0 : side * sm;   // a plain tap counts; dragging back to the middle cancels
    moved = true;
    return Math.sign(dx) * (a < 60 ? sm : a < 130 ? md : lg);
  };
  knob.addEventListener("pointerdown", e => {
    const r = knob.getBoundingClientRect();
    x0 = e.clientX; y0 = e.clientY; moved = false; side = e.clientX >= r.left + r.width / 2 ? 1 : -1;
    delta = stepFor(0); show(delta);
    knob.setPointerCapture(e.pointerId);
  });
  knob.addEventListener("pointermove", e => {
    if (x0 === null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    // Before a sideways drag has started, a steeper-than-about-40-degree move is a scroll: let it go
    if (!moved && Math.abs(dy) > SLOP && Math.abs(dy) > Math.abs(dx) * 0.85) {
      if (knob.hasPointerCapture(e.pointerId)) knob.releasePointerCapture(e.pointerId);
      return end(false);
    }
    delta = stepFor(dx); show(delta);
    dot.style.transform = `translateX(${Math.max(-40, Math.min(40, dx / 3))}px)`;
  });
  const end = send => {
    if (x0 === null) return;
    x0 = null; dot.style.transform = ""; show(null);
    if (send && delta) onChange(delta);
  };
  knob.addEventListener("pointerup", () => end(true));
  knob.addEventListener("pointercancel", () => end(false));
  knob.addEventListener("keydown", e => {   // keyboard: arrows = small step, shift+arrows = medium
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    e.preventDefault();
    onChange((e.key === "ArrowRight" ? 1 : -1) * (e.shiftKey ? md : sm));
  });
  knob.addEventListener("click", e => e.preventDefault());
  return { knob };
}

// After a change, the box glows and ignores taps for a moment so a second go
// doesn't land before the device has caught up.
export function cooldown(box, ms = 2000) {
  box.classList.remove("cooling"); void box.offsetWidth; box.classList.add("cooling");
  clearTimeout(box._coolT); box._coolT = setTimeout(() => box.classList.remove("cooling"), ms);
}
