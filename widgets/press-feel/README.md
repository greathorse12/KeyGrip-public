# Press feel

The feedback every key shares: a 0.3 s amber glow on each tap, and the tap goes straight through. Repeat taps are never blocked, so three fast taps are three presses.

```js
import { press } from "../press-feel/press-feel.js";   // plus press-feel.css
button.onclick = () => press(button, () => send("ok"));
```

`press(el, send, glow = el, cls = "sent")`: `glow` is the element that shows the flash, and `cls` is the class that plays it. The nav pad's OK glows through its whole SVG with `"ok-sent"`.
