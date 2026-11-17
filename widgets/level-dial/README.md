# Level dial

"A little, some, a lot", up or down, on one knob. Tap the right or left half for a small step. Drag further for medium and large steps, and drag back to the middle to cancel. A big bubble above the knob shows the step.

```js
import { levelDial, cooldown } from "../level-dial/level-dial.js";   // plus level-dial.css
levelDial(boxEl, {
  steps: [2, 4, 6],                 // small, medium, large
  label: "Volume. Tap right to raise…",
  onChange: delta => { send(delta); cooldown(boxEl); },   // cooldown is optional
});
```

`boxEl` is usually a `.lvl` card with your own title and value. The widget adds the knob, bubble and scale. `cooldown(box, ms = 2000)` makes the box glow and ignore taps while the device catches up.

**Tuned numbers:** 12 px dead zone (tap vs drag, and cancel), medium step past 60 px, large past 130 px. Arrow keys: small step, Shift + arrow: medium.
