# Seek bar

Tap or drag anywhere on a tall bar to jump in a video. While dragging, slide up for ¼ and 1/10 speed, or drag down off the bar to cancel. The target time floats above the finger.

```js
import { seekBar } from "../seek-bar/seek-bar.js";   // plus seek-bar.css
const seek = seekBar(rootEl, {
  send: (kind, ms) => api(kind, ms),   // "seek" = go to ms, "jump" = move by ms; return a promise of {ok}
  notify: msg => toast(msg),           // optional: "Jumped to 1:02:13" after it lands
  appName: app => "Netflix",           // optional: name for "<app> doesn't share the length"
  linked: [jumpDialEl],                // optional: elements that hide, pulse and grey out with the bar
});
seek.update(media);    // on every state poll: {canSeek, pos, dur, playing, age, app}, times in ms
seek.jump(30);         // jump by seconds (the jump dial uses this)
seek.setPlaying(true); // play/pause tapped: start/stop the bar moving right away
seek.now();            // where playback is now, in seconds
```

Add the class `dim` to the root to grey it out (nothing to seek). `dur: 0` switches to a one-hour window around now.

**Tuned numbers:** lanes at 0–40 / 40–100 / 100–150 px above the bar (full, ¼, 1/10 speed). Cancel at 50 px below. 1.5 s busy pulse after a jump, 2.5 s hold on the target, 8 s grace for missing reports. Window ±30 min, re-centers after 5 min of drift.
