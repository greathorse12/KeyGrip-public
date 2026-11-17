# Transport

A row of five keys (previous, rewind, play/pause, fast-forward, next), with a big gold play/pause that overlaps its neighbours.

```html
<div class="transport">
  <button data-k="prev" aria-label="Previous">⏮︎</button>
  <button data-k="rew" aria-label="Rewind">⏪︎</button>
  <button data-k="playpause" class="play" aria-label="Play">▶︎</button>
  <button data-k="ff" aria-label="Fast forward">⏩︎</button>
  <button data-k="next" aria-label="Next">⏭︎</button>
</div>
```

```js
import { showPlayPause } from "../transport/transport.js";
showPlayPause(button, playing);   // shows what a tap will do: ⏸ while playing, ▶ otherwise
```

Flip it the moment it's tapped, and hold off on overwriting it from status reports for about 2.5 s. Wire every key through [press feel](../press-feel/).
