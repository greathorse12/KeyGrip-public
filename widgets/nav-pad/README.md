# Nav pad

A D-pad drawn as one SVG. Each arrow owns a whole wedge of the pad, split along the diagonals to the corners, so arrows are huge targets. An oval OK sits in the middle, and up to four extra keys form the pad's corners: round keys its edges run into. A "back" key draws the U-turn arrow; put \n in a label for two lines. OK and the corner keys sit in dead rings, so a near-miss does nothing.

```js
import { navPad } from "../nav-pad/nav-pad.js";   // plus nav-pad.css and press-feel.css
navPad(document.querySelector("svg#pad"), {      // <svg viewBox="0 0 684 504">
  corners: { tr: ["home", "Home"], bl: ["back", "Back"], br: ["stop", "Stop"] },   // tl, tr, bl, br
  onKey: key => send(key),   // "up" | "down" | "left" | "right" | "ok" | a corner key
});
```

Add the class `off` to the SVG to grey it out. Every key works with Enter or Space.
