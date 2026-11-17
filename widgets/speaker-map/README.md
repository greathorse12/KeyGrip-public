# Speaker map

A top-down room that shows, at a glance, which speakers the source feeds (solid green), which the receiver is filling in (dotted blue) and which are silent (grey).

```js
import { speakerMap } from "../speaker-map/speaker-map.js";   // plus speaker-map.css
const room = speakerMap(rootEl, [
  { id: "FL", x: 25, y: 11 }, { id: "C", x: 50, y: 11 }, { id: "FR", x: 75, y: 11 },
  { id: "SW", label: "SW", x: 9, y: 11, kind: "sub" },
  { id: "SL", x: 8, y: 60 }, { id: "SR", x: 92, y: 60 },
  { id: "TML", x: 34, y: 36, kind: "top" }, { id: "TMR", x: 66, y: 36, kind: "top" },
]);
room({ FL: "direct", FR: "direct", C: "virtual", SW: "direct" });   // anything missing = idle
```

`x` and `y` are percentages of the room, with the screen at the top. Two badges can share an id (for example, two subwoofers on one "SW" channel). The colors are fixed and not themed, so they always mean the same thing.
