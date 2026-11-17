// Seek bar: a tall bar you can tap or drag to jump anywhere in a video, built for a thumb on a small screen.
//   Tap or drag anywhere on the bar to jump; nothing is sent until the finger lifts.
//   While dragging, slide up into slower lanes for finer control (¼ speed, then 1/10 speed).
//   Drag down off the bar to cancel.
//   A big time readout floats above the finger, so the hand never covers it.
// The player reports the play position every few seconds; between reports the bar moves on by itself.
// Apps that don't share their length (Netflix, Hulu, Prime Video) get a window 30 min either side of now,
// which re-centers after a jump or once playback drifts 5 min from the middle.
import { hms, signed } from "../util.js";

const HALF = 30 * 60, RECENTER = 5 * 60;
const LANES = [[40, 1, "full speed"], [100, 1 / 4, "fine · ¼ speed"], [Infinity, 1 / 10, "finest · 1/10 speed"]];
const TEMPLATE = `
  <div class="sk-times"><b class="sk-pos">&nbsp;</b><span class="sk-left">&nbsp;</span></div>
  <div class="sk-bar" role="slider" tabindex="0" aria-label="Playback position. Tap or drag to jump; slide up while dragging for finer control; drag below the bar to cancel. Arrow keys jump 30 seconds.">
    <div class="sk-fill"></div><div class="sk-ticks"></div><div class="sk-ghost"></div><div class="sk-head"></div>
    <span class="sk-more l" aria-hidden="true">‹</span><span class="sk-more r" aria-hidden="true">›</span>
  </div>
  <div class="sk-labels" aria-hidden="true"></div>
  <p class="sk-note">Tap or drag anywhere on the bar to jump · while dragging, slide up for finer control · drag down off the bar to cancel</p>
  <div class="sk-lanes" aria-hidden="true">
    <div data-lane="${LANES[0][2]}" style="bottom:0;height:40px">${LANES[0][2]}</div>
    <div data-lane="${LANES[1][2]}" style="bottom:40px;height:60px">${LANES[1][2]}</div>
    <div data-lane="${LANES[2][2]}" style="bottom:100px;height:50px">${LANES[2][2]}</div>
  </div>
  <span class="sk-line" aria-hidden="true"></span>
  <div class="sk-tip" aria-hidden="true"><b class="sk-tip-t"></b><small class="sk-tip-d"></small><span class="zone sk-tip-z"></span></div>`;

// root: an empty element; the bar is built inside it.
// send(kind, ms): kind "seek" = go to ms from the start, "jump" = move by ms. Returns a promise of {ok}.
// notify(msg): a short message after a jump lands. appName(app): a friendly name for the "no length" note.
// linked: other elements (like the jump dial) that hide, pulse and grey out with the bar.
export function seekBar(root, { send, notify = () => {}, appName = () => "This app", linked = [],
                                holdMs = 2500, busyMs = 1500, graceMs = 8000 }) {
  root.classList.add("seek");
  root.innerHTML = TEMPLATE;
  const $ = sel => root.querySelector(sel);
  const bar = $(".sk-bar");
  const SK = { on: false, app: "", known: true, dur: 0, pos: 0, base: 0, t0: 0, playing: false,
               lo: 0, span: 1, center: null, drag: false, seen: 0, hold: 0 };
  const held = () => SK.hold > Date.now();
  const frac = t => (t - SK.lo) / SK.span;
  const tAt = f => SK.lo + f * SK.span;
  const onBar = t => Math.max(SK.lo, Math.min(SK.lo + SK.span, t));
  const cap = t => Math.max(0, Math.min(SK.known ? SK.dur - 1 : Infinity, t));
  const now = () => cap(SK.base + (SK.playing ? (Date.now() - SK.t0) / 1000 : 0));

  function seekWindow() {
    if (SK.known) { SK.lo = 0; SK.span = SK.dur; SK.center = null; }
    else if (SK.center === null || Math.abs(SK.pos - SK.center) > RECENTER) {
      SK.center = SK.pos; SK.lo = Math.max(0, SK.pos - HALF); SK.span = 2 * HALF;
    }
    root.classList.toggle("nolen", !SK.known); root.classList.toggle("past", SK.lo > 0);
  }
  function ticks() {
    // Known length over an hour: ticks every 10 min, labels every 30. Window: ticks every 5 min, labels every 15.
    // Short videos: a tick a minute (labels every 5 min past 10 min long)
    const step = !SK.known ? 300 : SK.dur > 3600 ? 600 : SK.dur > 1200 ? 300 : 60;
    const every = step === 60 ? (SK.dur > 600 ? 300 : 60) : step * 3;
    let t = "", l = "";
    for (let s = Math.ceil(SK.lo / step) * step || step; s < SK.lo + SK.span; s += step) {
      const pct = 100 * frac(s), big = s % every === 0;
      t += `<span class="sk-tick${big ? " big" : ""}" style="left:${pct}%"></span>`;
      if (big && pct > 4 && pct < 96) l += `<span style="left:${pct}%">${hms(s)}</span>`;
    }
    if ($(".sk-ticks").innerHTML !== t) { $(".sk-ticks").innerHTML = t; $(".sk-labels").innerHTML = l; }
  }
  function draw() {
    SK.pos = now();
    seekWindow(); ticks();
    const pct = 100 * frac(SK.pos);
    $(".sk-fill").style.width = pct + "%"; $(".sk-head").style.left = pct + "%";
    $(".sk-pos").textContent = hms(SK.pos);
    $(".sk-left").textContent = SK.known ? `−${hms(SK.dur - SK.pos)} left · ${hms(SK.dur)}` : `${appName(SK.app)} doesn't share the length`;
    bar.setAttribute("aria-valuemin", Math.round(SK.lo)); bar.setAttribute("aria-valuemax", Math.round(SK.lo + SK.span));
    bar.setAttribute("aria-valuenow", Math.round(SK.pos)); bar.setAttribute("aria-valuetext", hms(SK.pos));
  }

  // The player's report: {canSeek, pos, dur, playing, age, app}; pos, dur and age in ms, dur 0 = unknown length
  function update(media) {
    const ok = !!(media && media.canSeek && "pos" in media);
    if (ok) SK.seen = Date.now();
    else if (SK.on && (held() || Date.now() - SK.seen < graceMs)) return;   // e.g. buffering right after a jump
    for (const el of [root, ...linked]) el.hidden = !ok;
    if (!ok) { SK.on = false; return; }
    const known = media.dur > 0;
    if (!SK.on || known !== SK.known || media.app !== SK.app) SK.center = null;
    SK.on = true; SK.app = media.app; SK.known = known; SK.dur = media.dur / 1000;
    if (!held()) {   // just jumped: keep showing the target until the player has caught up
      SK.playing = !!media.playing;
      SK.base = media.pos / 1000 + (media.playing ? (media.age || 0) / 1000 : 0); SK.t0 = Date.now();
    }
    if (!SK.drag) draw();
  }
  setInterval(() => { if (SK.on && SK.playing && !SK.drag) draw(); }, 500);

  // Send a jump: show it right away, pulse while the player catches up, then let its reports confirm it
  function go(kind, sec, to, msg) {
    SK.base = cap(to); SK.t0 = Date.now(); SK.center = null; SK.hold = Date.now() + holdMs; draw();
    for (const el of [root, ...linked]) el.classList.add("busy");
    clearTimeout(go.t); go.t = setTimeout(() => { for (const el of [root, ...linked]) el.classList.remove("busy"); }, busyMs);
    Promise.resolve(send(kind, Math.round(sec * 1000))).then(j => { if (j && j.ok) notify(msg); });
  }
  const seekTo = t => go("seek", cap(t), t, "Jumped to " + hms(cap(t)));
  const jump = d => go("jump", d, now() + d, "Jumped " + signed(d));

  // Draw the drag view: playhead at t, finger at (fx, fy) relative to the root
  function dragView(t, fx, fy, lane, cancel) {
    const w = bar.clientWidth, barTop = bar.offsetTop, barBot = barTop + bar.offsetHeight;
    root.classList.add("drag");
    const lanes = $(".sk-lanes"); lanes.style.top = (barTop - 150) + "px";
    for (const l of lanes.children) l.classList.toggle("on", !cancel && l.dataset.lane === lane);
    if (cancel) t = SK.pos;   // cancelling: show the playhead back where it was
    const x = w * frac(t);
    $(".sk-head").style.left = x + "px"; $(".sk-fill").style.width = x + "px";
    $(".sk-ghost").style.left = (w * frac(SK.pos)) + "px";
    // The tip sits above whichever is higher, the bar or the finger, so the hand never covers it
    const tipX = Math.max(80, Math.min(w - 80, x)), tipBottom = Math.min(barTop, fy - 44) - 14;
    const tip = $(".sk-tip");
    tip.style.left = tipX + "px"; tip.style.top = tipBottom + "px";
    tip.classList.toggle("cancel", !!cancel);
    $(".sk-tip-t").textContent = cancel ? "Cancel" : hms(t);
    $(".sk-tip-d").textContent = cancel ? "let go to stay at " + hms(SK.pos)
      : signed(t - SK.pos) + (SK.known ? "  ·  " + hms(SK.dur - t) + " left" : "  from now");
    $(".sk-tip-z").textContent = cancel ? "" : lane;
    $(".sk-tip-z").style.display = cancel ? "none" : "";
    const line = $(".sk-line");
    line.style.left = x + "px"; line.style.top = tipBottom + "px"; line.style.height = (barBot - tipBottom) + "px";
    line.style.display = cancel ? "none" : "";
  }

  let drag = null;
  const rel = e => { const r = root.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  const laneAt = fy => { const up = bar.offsetTop - fy; return up < 0 ? LANES[0] : LANES.find(l => up < l[0]); };
  bar.addEventListener("pointerdown", e => {
    if (!SK.on || root.classList.contains("busy")) return;
    SK.drag = true; SK.pos = now();   // freeze the bar while the finger is down
    const [fx, fy] = rel(e), w = bar.clientWidth;
    drag = { ax: fx, at: onBar(tAt(fx / w)), speed: 1 };
    drag.t = drag.at;
    bar.setPointerCapture(e.pointerId);
    dragView(drag.t, fx, fy, LANES[0][2], false);
  });
  bar.addEventListener("pointermove", e => {
    if (!drag) return;
    const [fx, fy] = rel(e), w = bar.clientWidth, lane = laneAt(fy);
    if (lane[1] !== drag.speed) { drag.ax = fx; drag.at = drag.t; drag.speed = lane[1]; }   // re-anchor so the playhead never jumps
    drag.t = onBar(drag.at + (fx - drag.ax) * SK.span / w * drag.speed);
    drag.cancel = fy > bar.offsetTop + bar.offsetHeight + 50;
    dragView(drag.t, fx, fy, lane[2], drag.cancel);
  });
  const end = ok => {
    if (!drag) return;
    const d = drag; drag = null; SK.drag = false;
    root.classList.remove("drag");
    if (ok && !d.cancel) seekTo(d.t);
    else draw();
  };
  bar.addEventListener("pointerup", () => end(true));
  bar.addEventListener("pointercancel", () => end(false));
  bar.addEventListener("keydown", e => {
    const d = { ArrowRight: 30, ArrowLeft: -30 }[e.key];
    if (!d || !SK.on) return;
    e.preventDefault();
    jump(e.shiftKey ? d * 4 : d);
  });

  return {
    update, now, cap, jump, seekTo,
    get on() { return SK.on; },
    // Play/pause tapped: move the bar on (or stop it) right away, before the player reports back
    setPlaying(playing) { SK.base = now(); SK.t0 = Date.now(); SK.playing = playing; },
  };
}
