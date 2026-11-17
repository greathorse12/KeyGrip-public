# Design notes

KeyGrip's widgets come from using a remote in a dark room with one hand, on a screen much smaller than the thing being controlled. These are the rules they follow and the numbers they were tuned to. When you change a widget, keep the rule, or write down why you broke it.

## Principles

1. **Nothing happens until the finger lifts.** Every drag shows what *would* happen, and only the release sends it. This makes every gesture safe to explore.
2. **Every gesture can be cancelled by undoing it.** Drag a dial back to the middle, or drag off the seek bar, and nothing is sent. No separate cancel button.
3. **The readout goes above the finger.** A thumb covers whatever is under it, so step sizes and target times float in a big bubble above the control.
4. **Answer every tap within a frame, and never eat a tap.** Each press glows for 0.3 s and goes straight through. Three fast taps are three presses, because that's how people move through menus.
5. **Only lock a control when the device truly needs time,** and show it with a pulse: the level dials after a change, the seek controls after a jump. Locks are short (1.5 to 2 s) and always visible.
6. **Show the new value immediately, then let the device confirm it.** The page shows its best guess straight away and ignores status reports for about 2.5 s, so the value doesn't flicker back to the old one while the device catches up.
7. **Grey out what can't do anything.** When the player is on its home screen, asleep or on a screensaver, the playback controls dim and stop taking touches, unless music is playing in the background.
8. **Dark-room first.** Dim amber on near-black. Gold keys are a dim amber rim fading to black, so the remote doesn't light the room. Status colors (green = on) are the only bright things.
9. **Big targets, no misses.** Touch targets are at least 52 px. The nav pad gives each arrow a whole wedge of the pad, and puts dead rings around OK and the corner keys, so a slightly-off tap does nothing.
10. **Tokens, not colors.** Widgets only use CSS custom properties from `widgets/keygrip.css`. A theme is just a different set of tokens.

## Widget by widget

### Seek bar

- **Tall bar (88 px)** so it's an easy target, with ticks every minute, 5 min or 10 min depending on length, and labels between.
- **Tap anywhere** jumps there. **Drag** moves a hairline and a ghost of the old spot, with the target time in a bubble above whichever is higher, the bar or the finger.
- **Fine-control lanes:** while dragging, slide the finger up. 0–40 px above the bar is full speed, 40–100 px is ¼ speed, and higher is 1/10 speed. Changing lanes re-anchors the drag, so the playhead never jumps.
- **Cancel:** drag 50 px below the bar and the bubble turns into "Cancel". Let go to stay put.
- **Between reports** (players report every few seconds) the bar moves on by itself from the last position and its age.
- **Unknown length** (Netflix, Hulu, Prime Video share position but not length): the bar becomes a one-hour window centered on now. It re-centers after a jump, or once playback drifts 5 min from the middle. Arrows at the edges show there's more.
- **After a jump:** the bar and the jump dial pulse and ignore touches for **1.5 s**. The bar holds the target for **2.5 s** and survives **8 s** of missing reports, which is usually buffering, instead of vanishing.

### Jump dial

- Sizes: **30 s, 2, 5, 10, 15, 30 min** each way. A tap is 30 s.
- The scale spans the full width of the dial, one cell per size. The cell under the dot is the jump you get, so dragging is direct, not a guess.
- The bubble shows the size *and* where you'll land ("+10:00 to 1:12:40").

### Level dial

- **Tap:** small step, by which half you tap. **Drag past 12 px:** small step. **Past 60 px:** medium. **Past 130 px:** large. **Back within 12 px:** cancel.
- Steps used: volume 2 / 4 / 6 dB, channel levels 1 / 2 / 3 dB. The server enforces the same steps, plus a volume ceiling (`maxDb`).
- Levels are sent as **absolute values** (read the level, add the step, set it), never as "up" and "down" steps, so a repeated request can't stack up.
- After a change, the box glows and ignores taps for **2 s** (`cooldown`). Receivers take a moment to apply level changes.

### Nav pad

- One SVG, 684 × 420. Four arrow wedges from the center to the edges, split along the diagonals to the corners.
- An **oval OK** (300 × 200) in the middle, and up to four **corner keys** (76 px circles). Each sits in a 12 px dead ring.
- OK is gold and glows through a halo, so it reads as the main key.

### Transport and play/pause

- Play/pause is a **124 px gold circle** that overlaps its neighbours, ringed in the card colour.
- It shows what a tap *will do* (pause while playing) and flips the moment it's tapped. The seek bar starts or stops moving at the same moment.

### Speaker map

- A top-down room: screen at the top, couch in the middle. Each speaker is a small badge.
- **Solid green** = the source has this channel. **Dotted blue** = the receiver is filling it in (upmixing). **Grey** = silent.
- These colors are fixed, not themed, so they always mean the same thing.

## Things that were tried and dropped

- **Blocking repeat taps** with a long "sending" glow made menus feel slow. Replaced by the 0.3 s flash and letting every tap through.
- **Hiding the seek bar** while the player caught up after a jump made it flash in and out. Replaced by the 1.5 s pulse plus the 8 s grace period.
