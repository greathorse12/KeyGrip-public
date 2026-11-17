# Jump dial

Fixed-size skips on one control. Tap a side to skip 30 s. Drag, and the cell under the dot is the jump you get. Drag back to the middle to cancel. The bubble shows the size and where you'll land.

```js
import { jumpDial } from "../jump-dial/jump-dial.js";   // plus level-dial.css and jump-dial.css
jumpDial(boxEl, {
  steps: [30, 120, 300, 600, 900, 1800],   // seconds, smallest first (this is the default)
  enabled: () => seek.on,                  // false = ignore touches
  target: d => seek.cap(seek.now() + d),   // where a jump of d seconds lands, for the bubble
  onJump: d => seek.jump(d),               // called once on release
});
```

It shares the knob, bubble and scale styles with the level dial. Give the box `busy` to pulse and lock it, or `dim` to grey it out. The seek bar does both when it's `linked`.
