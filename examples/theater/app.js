// Example theater remote: wires the widgets to the devices in local/config.json.
// Denon receiver (sound + inputs), PJLink projector power, an onn 4K box over adb, and, from the
// private local/ folder, a Blu-ray player and a to-do list.
import { press } from "/widgets/press-feel/press-feel.js";
import { levelDial, cooldown } from "/widgets/level-dial/level-dial.js";
import { jumpDial } from "/widgets/jump-dial/jump-dial.js";
import { seekBar } from "/widgets/seek-bar/seek-bar.js";
import { navPad } from "/widgets/nav-pad/nav-pad.js";
import { showPlayPause } from "/widgets/transport/transport.js";
import { speakerMap } from "/widgets/speaker-map/speaker-map.js";

const $ = id => document.getElementById(id);
const qs = new URLSearchParams(location.search);
if (qs.get("theme")) document.body.dataset.theme = qs.get("theme");

let S = null;          // last state from the server
const hold = {};       // things the user just changed: ignore polls for a moment so they don't flicker back
const held = key => (hold[key] || 0) > Date.now();
const fmt = (n, sign = true) => (n > 0 && sign ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1);
const has = key => !!(S && S.devices && S.devices.includes(key));

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2500);
}
async function act(params, key, quiet = false) {
  if (key) hold[key] = Date.now() + 2500;
  try {
    const r = await fetch("/api/act?" + new URLSearchParams(params), { method: "POST" });
    const j = await r.json();
    if (!j.ok && !quiet) toast(j.error || "The device didn't take that");
    return j;
  } catch { if (!quiet) toast("Can't reach the theater PC"); }
}
window.KeyGrip = { act, toast };   // for local/web/extras.js

// ---- Widgets ----
const room = speakerMap($("room"), [
  { id: "SW", label: "SW1", x: 9, y: 11, kind: "sub" }, { id: "FL", x: 25, y: 11 }, { id: "C", x: 50, y: 11 },
  { id: "FR", x: 75, y: 11 }, { id: "TML", x: 34, y: 36, kind: "top" }, { id: "TMR", x: 66, y: 36, kind: "top" },
  { id: "SL", x: 8, y: 60 }, { id: "SR", x: 92, y: 60 }, { id: "SBL", x: 25, y: 89 },
  { id: "SW", label: "SW2", x: 50, y: 89, kind: "sub" }, { id: "SBR", x: 75, y: 89 },
]);

const APP_NAMES = { "com.netflix.ninja": "Netflix", "com.hulu.livingroomplus": "Hulu", "com.amazon.amazonvideo.livingroom": "Prime Video" };
const seek = seekBar($("seek"), {
  send: (key, ms) => act({ a: "onn", key, ms }),
  notify: toast,
  appName: app => APP_NAMES[app] || "This app",
  linked: [$("jump")],
});
jumpDial($("jump"), { enabled: () => seek.on, target: d => seek.cap(seek.now() + d), onJump: d => seek.jump(d) });

const dialLabel = name => `${name}. Tap right side to raise, left to lower. Drag further for bigger steps; drag back to the middle to cancel.`;
const clampLvl = v => Math.max(-12, Math.min(12, v));
levelDial($("vol-box"), { steps: [2, 4, 6], label: dialLabel("Volume"), onChange: delta => {
  const d = S && S.denon;
  if (d && d.db !== undefined) $("vol").textContent = fmt(delta > 0 ? Math.min(d.db + delta, d.maxDb) : d.db + delta, false);
  act({ a: "volume", delta }, "vol");
} });
levelDial($("shk-box"), { steps: [1, 2, 3], label: dialLabel("Seat shakers"), onChange: delta => {
  const cv = S && S.denon && S.denon.cv;
  if (cv && "TTR" in cv) $("shk").textContent = fmt(clampLvl(cv.TTR + delta));
  cooldown($("shk-box"));
  act({ a: "level", name: "shakers", delta }, "shk");
} });
levelDial($("subs-box"), { steps: [1, 2, 3], label: dialLabel("Subwoofers"), onChange: delta => {
  const d = S && S.denon;
  if (d && d.sub1 !== undefined) $("subs").textContent = fmt((clampLvl(d.sub1 + delta) + clampLvl(d.sub2 + delta)) / 2);
  cooldown($("subs-box"));
  act({ a: "level", name: "subs", delta }, "subs");
} });
levelDial($("surr-box"), { steps: [1, 2, 3], label: dialLabel("Surrounds"), onChange: delta => {
  const cv = S && S.denon && S.denon.cv;
  if (cv && "SL" in cv) $("surr").textContent = fmt(clampLvl(cv.SL + delta));
  cooldown($("surr-box"));
  act({ a: "level", name: "surrounds", delta }, "surr");
} });

navPad($("pad-str"), { corners: { tr: ["home", "Home", 1.15], bl: ["back", "Back", 1.3] }, onKey: key => act({ a: "onn", key }) });
navPad($("pad-bd"), { corners: { tr: ["home", "Top\nMenu", 1.15], bl: ["back", "Back", 1.3], br: ["popup", "Pop up", 1.15] }, onKey: key => act({ a: "bd", key }) });

// ---- Center switch: grey out everything below it until the receiver has switched and the subs are back ----
let switchingHere = false;
function showSwitching(on) {
  const below = $("below"), center = document.querySelector('[data-switch="center"]');
  if (below.classList.contains("busy") === on) return;
  below.classList.toggle("busy", on);
  below.inert = on;
  center.disabled = on;
  center.classList.toggle("busy", on);
  $("veil-msg").textContent = on ? "Switching center speaker…" : "";
}

// Video signal detail from the Denon. SSINFSIGPIX is undocumented: 2 digits [chroma][bit-depth],
// calibrated on one signal (4:4:4/12-bit = "33"); gamut is inferred from HDR. Confirm as content varies.
const PIX_CHROMA = { "0": "RGB", "1": "4:2:0", "2": "4:2:2", "3": "4:4:4" };
const PIX_DEPTH = { "1": "8-bit", "2": "10-bit", "3": "12-bit", "4": "16-bit" };
function videoDetail(d, known) {
  const parts = [], pix = d.pix || "";
  if (known && known[pix]) {
    parts.push(known[pix]);                    // a confirmed label
  } else if (pix.length >= 2) {
    const c = PIX_CHROMA[pix[0]], b = PIX_DEPTH[pix[1]];   // best guess until confirmed
    if (c) parts.push(c);
    if (b) parts.push(b);
    if (!c && !b) parts.push("sig " + pix);   // unknown code: show raw so a wrong guess is visible
  }
  const hdr = (d.hdrIn || "").replace(/-+/, "");
  if (hdr) parts.push(/SDR/i.test(hdr) ? "BT.709" : "BT.2020");
  return parts.join(" · ") || " ";
}

// ---- Render ----
function render(st) {
  S = st;
  const d = st.denon || {};
  showSwitching(switchingHere || (!!d.switching && !held("veil")));   // also covers a switch started from another screen
  // Projector
  const p = st.projector, pw = $("power");
  pw.classList.toggle("on", p === "on");
  pw.classList.toggle("busy", p === "warming" || p === "cooling");
  pw.classList.toggle("down", p === "unreachable");
  pw.setAttribute("aria-pressed", String(p === "on" || p === "warming"));
  $("power-state").textContent = { on: "On", off: "Off", warming: "Warming up", cooling: "Cooling down", unreachable: "Not answering", unknown: "…" }[p] || p || "…";
  $("t-bd").hidden = !has("bd");   // before the receiver check, so the tab shows even while it's unreachable

  if (!d.reachable) { $("subtitle").textContent = "Can't reach the receiver"; return; }
  // Header
  const onn = st.onn || {};
  const streaming = d.input === "MPLAY", disc = d.input === "BD";
  $("title").textContent = streaming && onn.title ? onn.title : d.inputLabel || "KeyGrip";
  $("subtitle").textContent = [streaming && onn.title ? "Streaming" : "", d.modeName].filter(Boolean).join(" · ");
  $("poster").textContent = disc ? "💿" : streaming ? "📺" : "🎬";

  // Signal
  const res = (d.resIn || "").replace(/-+/, "").replace(/(\d+)$/, "/$1");
  const hdr = (d.hdrIn || "").replace(/-+/, "");
  $("video").textContent = res ? [res, hdr].filter(Boolean).join(" · ") : "No video";
  const pixKnown = st.pixLabels;   // only when the signal-code logger is in the config
  $("video-sub").textContent = res ? videoDetail(d, pixKnown) : " ";
  const pix = d.pix || "", newPix = !!(pixKnown && res && pix && !(pix in pixKnown));
  $("newcode").hidden = !newPix;
  if (newPix) $("newcode").textContent =
    `New video signal (code ${pix}) — open the Denon's Info screen and add its Color Space + Pixel Depth to local/pix_labels.json.`;
  $("audio").textContent = d.audioFormat || "—";
  $("audio-sub").textContent = [d.modeName, d.sampleRate && d.sampleRate !== "NON" ? d.sampleRate : ""].filter(Boolean).join(" · ") || " ";
  room(d.speakers);

  showPreshow(st.show, onn);

  // Switches
  for (const b of document.querySelectorAll("[data-switch]")) {
    const k = b.dataset.switch;
    if (!held("sw-" + k) && k in d) b.setAttribute("aria-checked", String(!!d[k]));
  }

  // Levels
  if (!held("vol") && d.db !== undefined) $("vol").textContent = fmt(d.db, false);
  if (!held("mute")) $("mute").setAttribute("aria-pressed", String(!!d.mute));
  if (d.sub1 !== undefined) {
    if (!held("subs")) $("subs").textContent = fmt((d.sub1 + d.sub2) / 2);
    $("subs-detail").textContent = `SW1 ${fmt(d.sub1)} · SW2 ${fmt(d.sub2)}`;
  }
  const cv = d.cv || {};
  if ("SL" in cv && !held("surr")) $("surr").textContent = fmt(cv.SL);
  if ("TTR" in cv && !held("shk")) $("shk").textContent = fmt(cv.TTR);
  if (d.shakersOn !== undefined) $("shk-detail").textContent = d.shakersOn ? "SUB 4 jack" : "turned off in Denon";

  // Tabs follow the receiver's input
  for (const t of document.querySelectorAll(".tab")) {
    if (held("input")) break;
    const sel = (t.dataset.input === "str" && streaming) || (t.dataset.input === "bd" && disc);
    t.setAttribute("aria-selected", String(sel));
    $(t.getAttribute("aria-controls")).hidden = !sel;
  }
  // Streaming controls
  const onnOk = has("onn");
  for (const b of document.querySelectorAll("[data-onn], [data-onn-search], #q")) b.disabled = !onnOk;
  $("pad-str").classList.toggle("off", !onnOk);
  $("onn-note").hidden = onnOk;
  $("onn-title").textContent = onn.title ? `${onn.playing ? "▶" : "❚❚"} ${onn.title}` : " ";
  showApps(onnOk ? onn.apps : null, onn.front);

  // Blu-ray status
  const bd = st.bd || {};
  const bdIcon = { playing: "▶", paused: "❙❙", stopped: "■", "fast-forward": "▶▶", rewinding: "◀◀" }[bd.state] || "";
  $("bd-state").textContent = bd.reachable === false ? "Player not answering" : bd.state ? `${bdIcon} ${bd.state}` : " ";
  $("bd-elapsed").textContent = bd.elapsed || " ";

  seek.update(st.onn);
  const idle = onnOk && (!!onn.home || !!onn.asleep) && !onn.playing;   // home screen, screensaver or asleep
  for (const b of document.querySelectorAll(".transport [data-onn]")) b.disabled = !onnOk || idle;
  $("seek").classList.toggle("dim", idle); $("jump").classList.toggle("dim", idle);
  if (!held("pp-onn")) showPlayPause(document.querySelector('[data-onn="playpause"]'), !!onn.playing);
  bdSeekCheck(bd);
  if (!held("pp-bd")) showPlayPause(document.querySelector('[data-bd="playpause"]'), bd.state === "playing" && !bdSeek.dir);
}

function show(st) {
  render(st);
  window.dispatchEvent(new CustomEvent("keygrip:state", { detail: st }));
}

// The server pushes the state the moment it changes. Polling only covers a dropped stream.
let lastPush = 0;
if (window.EventSource) {
  const events = new EventSource("/api/events");   // reconnects by itself
  events.onmessage = (e) => { lastPush = Date.now(); show(JSON.parse(e.data)); };
  events.onerror = () => { lastPush = 0; };   // poll until it's back
}

async function poll() {
  if (Date.now() - lastPush > 20000) {   // the stream sends at least every 15 s
    try {
      show(await (await fetch("/api/state")).json());
    } catch { $("subtitle").textContent = "Can't reach the theater PC"; }
  }
  setTimeout(poll, 1500);
}
poll();

// ---- Projector power ----
$("power").onclick = () => {
  const turnOn = !(S && (S.projector === "on" || S.projector === "warming"));
  if (!turnOn && !confirm("Turn the projector off?")) return;
  act({ a: "projector", on: turnOn ? "1" : "0" });
  $("power").classList.add("busy");
};

// ---- Preshow: Intro, then trailers by rating. A tap plays the next one on the TV box, black screen
// straight into the clip. The receiver goes to Streaming first if it's on another input. ----
const SHOW_WORD = { intro: ["intro", "intros"], g: ["trailer", "trailers"], pg13: ["trailer", "trailers"], r: ["trailer", "trailers"] };
const PLAYER_APP = "dev.keygrip.player";
function showPreshow(show, onn) {
  $("preshow").hidden = !show;
  if (!show) return;
  const counts = show.counts || {};
  for (const k of Object.keys(SHOW_WORD)) {
    const n = counts[k] || 0;
    $("n-" + k).textContent = n ? `${n} ${SHOW_WORD[k][n === 1 ? 0 : 1]}` : "none yet";
    document.querySelector(`[data-show="${k}"]`).disabled = !n;
  }
  // While the player is on screen and playing, light the button it came from and say what it is
  const live = !!(onn && onn.front === PLAYER_APP && onn.playing);
  const kind = live && (show.kinds || {})[onn.title];
  for (const b of document.querySelectorAll("[data-show]")) b.classList.toggle("playing", b.dataset.show === kind);
  if (!held("show")) $("show-now").textContent = live && onn.title ? `▶ ${onn.title}` : " ";
}
for (const b of document.querySelectorAll("[data-show]")) b.onclick = () => press(b, async () => {
  const d = (S && S.denon) || {}, onn = (S && S.onn) || {};
  const queued = onn.front === PLAYER_APP && onn.playing;
  if (d.reachable && d.input !== "MPLAY") await act({ a: "input", name: "str" }, "input", true);
  const j = await act({ a: "show", kind: b.dataset.show });
  if (j && j.ok) {
    $("show-now").textContent = queued ? `Up next: ${j.title}` : `▶ ${j.title}`;
    hold["show"] = Date.now() + (queued ? 4000 : 2500);
  }
});

// ---- Switches ----
for (const b of document.querySelectorAll("[data-switch]")) {
  b.onclick = async () => {
    const on = b.getAttribute("aria-checked") !== "true";
    b.setAttribute("aria-checked", String(on));
    if (b.dataset.switch !== "center") {
      act({ a: "switch", name: b.dataset.switch, on: on ? "1" : "0" }, "sw-" + b.dataset.switch);
      return;
    }
    // The server answers only once the preset has switched and the sub levels are carried over (~3 s)
    switchingHere = true; showSwitching(true);
    await act({ a: "switch", name: "center", on: on ? "1" : "0" }, "sw-center");
    switchingHere = false; showSwitching(false);
    hold["sw-center"] = hold["veil"] = Date.now() + 1600;   // a poll sent mid-switch may still be stale
  };
}

$("mute").onclick = () => {
  const on = $("mute").getAttribute("aria-pressed") !== "true";
  $("mute").setAttribute("aria-pressed", String(on));
  act({ a: "mute", on: on ? "1" : "0" }, "mute");
};

// ---- Player tabs switch the receiver input ----
for (const t of document.querySelectorAll(".tab")) {
  t.onclick = async () => {
    for (const x of document.querySelectorAll(".tab")) {
      x.setAttribute("aria-selected", String(x === t));
      $(x.getAttribute("aria-controls")).hidden = x !== t;
    }
    const j = await act({ a: "input", name: t.dataset.input }, "input");
    // Media keys don't wake a sleeping onn, so picking Streaming wakes it (best effort, no message)
    if (j && j.ok && t.dataset.input === "str" && has("onn")) act({ a: "onn", key: "wake" }, null, true);
  };
}

// ---- Streaming (onn) transport ----
for (const b of document.querySelectorAll("[data-onn]")) b.onclick = () => {
  if (b.dataset.onn === "playpause") {
    const playing = b.getAttribute("aria-label") !== "Pause";
    showPlayPause(b, playing); hold["pp-onn"] = Date.now() + 2500;
    seek.setPlaying(playing);
  }
  press(b, () => act({ a: "onn", key: b.dataset.onn }));
};
// ---- Quick app buttons under the D-pad (the "apps" list in the onn's config) ----
let appsShown = "";
const NAMED_APPS = new Set(["com.google.android.youtube.tvmusic"]);
// Logo sizing: share of the button's area, the widest/tallest a logo may get, and nudges for
// logos whose thin strokes or empty space make them look smaller than they measure
const LOGO_AREA = .17, LOGO_MAX_W = .8, LOGO_MAX_H = .5;
const LOGO_WEIGHT = {
  "com.disney.disneyplus": 1.35,                            // thin script
  "com.wbd.stream": .72, "com.hulu.livingroomplus": .8, "com.tubitv": .72,   // heavy bold wordmarks
  "com.plexapp.android": .85,
  "com.pbs.video": 1.1, "com.spotify.tv.android": 1.1, "com.google.android.youtube.tvmusic": 1.1,   // circles read small
};
function showApps(apps, front) {
  const box = $("apps"), key = JSON.stringify(apps || []);
  if (key !== appsShown) {   // the state poll repeats every 1.5 s; only rebuild on a change
    appsShown = key;
    box.textContent = "";
    for (const [pkg, label] of apps || []) {
      const b = document.createElement("button"), ico = `icons/${pkg}.svg`;
      b.dataset.app = pkg; b.setAttribute("aria-label", label); b.title = label;
      // Monochrome icon from icons/<package>.svg; the app's name shows instead if there isn't one
      const img = new Image();
      img.onload = () => {
        // Grey icon normally; the app's own colours (icons/<package>.color.svg) while it's on screen
        const s = document.createElement("span"), color = document.createElement("img");
        s.className = "ico"; s.style.setProperty("--ico", `url("${ico}")`);
        color.className = "ico color"; color.alt = ""; color.src = `icons/${pkg}.color.svg`;
        color.onerror = () => color.remove();
        // Same visual area for every logo: wide wordmarks get wider, tall marks shorter
        const a = img.naturalWidth / img.naturalHeight, area = LOGO_AREA * (LOGO_WEIGHT[pkg] || 1);
        let w = Math.sqrt(area * a), h = Math.sqrt(area / a);
        const fit = Math.min(1, LOGO_MAX_W / w, LOGO_MAX_H / h);
        for (const el of [s, color]) { el.style.width = `${w * fit * 100}%`; el.style.height = `${h * fit * 100}%`; }
        b.replaceChildren(s, color);
        if (NAMED_APPS.has(pkg)) {   // icons that don't say what they are get a small name
          const name = document.createElement("small");
          name.textContent = label; name.setAttribute("aria-hidden", "true");
          b.append(name);
        }
      };
      img.onerror = () => { b.textContent = label; };
      img.src = ico;
      b.onclick = () => press(b, () => act({ a: "onn", key: "launch", app: pkg }));
      box.append(b);
    }
  }
  box.hidden = !(apps && apps.length);
  for (const b of box.children) b.setAttribute("aria-current", String(b.dataset.app === front));
}
$("search").onsubmit = e => { e.preventDefault(); const q = $("q").value.trim(); if (q) act({ a: "onn", key: "search", q }); };

// ---- Blu-ray seek keys. The same two IR codes mean different things by player state:
//   playing -> fast forward / rewind;  paused -> slow forward / slow back.
// Each press steps the speed up, five steps at most (the fifth slow step is about normal speed).
// In slow motion the player ignores the other direction, so that key greys out.
// Play or Pause ends either mode. The player doesn't report the speed, so the page counts presses.
const BD_SEEK_ICONS = {
  fast: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><path d="M3 5v14l10-7zM11 5v14l10-7z"/></svg>',
  // Slow motion = the pause bar joined to the play arrow
  slow: '<svg viewBox="0 0 24 24" width="1em" height="1em" aria-hidden="true"><rect x="3" y="5" width="3.2" height="14" rx="1"/><path d="M9 5v14l11-7z"/></svg>',
};
const bdSeek = { dir: null, kind: null, level: 0, until: 0, active: false };
const bdOff = bd => bd.reachable === false || bd.state === "off";

function bdSeekReset() { Object.assign(bdSeek, { dir: null, kind: null, level: 0, until: 0, active: false }); showBdSeek(); }

// Keep the count in step with what the player reports. Search and slow states mean a mode is on;
// once one was seen, playing/paused/stopped means it ended (from here or the handheld remote).
function bdSeekCheck(bd) {
  const st = bd.state || "";
  if (["fast-forward", "rewinding", "slow"].includes(st)) bdSeek.active = true;
  else if (bdSeek.dir && Date.now() > bdSeek.until) {
    const ended = bdOff(bd) || st === "stopped" || st === "playing" || (bdSeek.active && st === "paused");
    if (ended) bdSeekReset();
  }
  showBdSeek(st);
}

function showBdSeek(st = (S && S.bd && S.bd.state) || "") {
  const kind = bdSeek.kind || (st === "paused" ? "slow" : "fast");
  for (const b of document.querySelectorAll(".seekkey")) {
    const dir = b.dataset.bd;
    if (b.dataset.kind !== kind) {
      b.innerHTML = BD_SEEK_ICONS[kind] + '<span class="pips" aria-hidden="true">' + "<i></i>".repeat(5) + "</span>";
      if (dir === "rew") b.firstChild.style.transform = "scaleX(-1)";
      b.dataset.kind = kind;
      b.setAttribute("aria-label", (kind === "slow" ? "Slow " : "Fast ") + (dir === "ff" ? "forward" : "back"));
    }
    const lvl = bdSeek.dir === dir ? bdSeek.level : 0;
    b.querySelectorAll(".pips i").forEach((p, i) => p.classList.toggle("on", i < lvl));
    b.disabled = bdSeek.kind === "slow" && !!bdSeek.dir && bdSeek.dir !== dir;
  }
}

function bdSeekPress(dir) {
  const st = (S && S.bd && S.bd.state) || "";
  if (!bdSeek.dir) Object.assign(bdSeek, { kind: st === "paused" ? "slow" : "fast", level: 0, active: false });
  bdSeek.level = bdSeek.dir === dir ? Math.min(5, bdSeek.level + 1) : 1;
  bdSeek.dir = dir;
  bdSeek.until = Date.now() + 3000;   // give the player a few polls to report the new mode
  showBdSeek(st);
}

// ---- Blu-ray transport. One button plays or pauses by live state. ----
for (const b of document.querySelectorAll("[data-bd]")) b.onclick = () => {
  let key = b.dataset.bd;
  const bd = (S && S.bd) || {};
  if (key === "playpause") key = (bd.state === "playing" && !bdSeek.dir) ? "pause" : "play";
  if (key === "power") {
    if (bdOff(bd)) key = "power_on";
    else if (confirm("Turn the Blu-ray player off?")) key = "power_off";
    else return;
  }
  if (key === "ff" || key === "rew") bdSeekPress(key);
  else if (["play", "pause", "stop", "power_on", "power_off"].includes(key)) bdSeekReset();
  if (b.dataset.bd === "playpause") { showPlayPause(b, key === "play"); hold["pp-bd"] = Date.now() + 2500; }
  press(b, () => act({ a: "bd", key }));
};
showBdSeek();

// ---- This house's extras (local/web/extras.js), if any ----
import("/local/extras.js").catch(() => {});
