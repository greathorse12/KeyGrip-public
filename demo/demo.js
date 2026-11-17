// The widget demo: the real widgets, wired to a fake player and receiver that live in this page.
import { press } from "../widgets/press-feel/press-feel.js";
import { levelDial, cooldown } from "../widgets/level-dial/level-dial.js";
import { jumpDial } from "../widgets/jump-dial/jump-dial.js";
import { seekBar } from "../widgets/seek-bar/seek-bar.js";
import { navPad } from "../widgets/nav-pad/nav-pad.js";
import { showPlayPause } from "../widgets/transport/transport.js";
import { speakerMap } from "../widgets/speaker-map/speaker-map.js";
import { hms } from "../widgets/util.js";

const $ = id => document.getElementById(id);
const log = msg => { $("log").textContent = msg; };

// ---- A fake player: a 2 h 14 min film, playing, that reports every 3 s like a real one ----
const player = { app: "demo.player", dur: (2 * 3600 + 14 * 60) * 1000, pos: 41 * 60 * 1000, playing: true, at: Date.now() };
const posNow = () => Math.min(player.dur, player.pos + (player.playing ? Date.now() - player.at : 0));
const settle = () => { player.pos = posNow(); player.at = Date.now(); };
// An app that hides its length (like Netflix) reports dur 0
const report = () => ({ app: player.app, canSeek: true, pos: posNow(), dur: player.app === "demo.nolength" ? 0 : player.dur, playing: player.playing, age: 0 });
const lag = ms => new Promise(r => setTimeout(r, ms));
async function send(kind, ms) {
  await lag(400);   // a real box takes a moment
  settle();
  player.pos = Math.max(0, Math.min(player.dur - 1000, kind === "seek" ? ms : player.pos + ms));
  return { ok: true };
}

const seek = seekBar($("seek"), {
  send, notify: log, linked: [$("jump")],
  appName: () => "This app",
});
jumpDial($("jump"), { enabled: () => seek.on, target: d => seek.cap(seek.now() + d), onJump: d => seek.jump(d) });
seek.update(report());
setInterval(() => seek.update(report()), 3000);

$("nolen").onclick = () => {
  const hide = player.app === "demo.player";
  player.app = hide ? "demo.nolength" : "demo.player";
  $("nolen").textContent = hide ? "Switch back to an app that shares its length" : "Switch to an app that hides its length";
  seek.update(report());
};

for (const b of document.querySelectorAll("[data-k]")) b.onclick = () => press(b, () => {
  const k = b.dataset.k;
  if (k === "playpause") { settle(); player.playing = !player.playing; showPlayPause(b, player.playing); seek.setPlaying(player.playing); }
  log(`Sent: ${k} at ${hms(posNow() / 1000)}`);
});

// ---- Fake receiver levels ----
let vol = -32, sub = 0;
const fmt = (n, sign = true) => (n > 0 && sign ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1);
levelDial($("vol-box"), { steps: [2, 4, 6], label: "Volume", onChange: d => {
  vol = Math.min(3, vol + d); $("vol").textContent = fmt(vol, false); log(`Volume ${d > 0 ? "+" : ""}${d} dB`);
} });
levelDial($("sub-box"), { steps: [1, 2, 3], label: "Subwoofer", onChange: d => {
  sub = Math.max(-12, Math.min(12, sub + d)); $("sub").textContent = fmt(sub); cooldown($("sub-box")); log(`Subwoofer ${d > 0 ? "+" : ""}${d} dB`);
} });

// ---- Nav pad ----
let count = 0;
navPad($("pad"), { corners: { tr: ["home", "Home"], bl: ["back", "Back"] }, onKey: k => log(`Sent: ${k} (${++count} presses so far)`) });

// ---- Speaker map (a 7.2.2 room) ----
const room = speakerMap($("room"), [
  { id: "SW", label: "SW1", x: 9, y: 11, kind: "sub" }, { id: "FL", x: 25, y: 11 }, { id: "C", x: 50, y: 11 },
  { id: "FR", x: 75, y: 11 }, { id: "TML", x: 34, y: 36, kind: "top" }, { id: "TMR", x: 66, y: 36, kind: "top" },
  { id: "SL", x: 8, y: 60 }, { id: "SR", x: 92, y: 60 }, { id: "SBL", x: 25, y: 89 },
  { id: "SW", label: "SW2", x: 50, y: 89, kind: "sub" }, { id: "SBR", x: 75, y: 89 },
]);
const FORMATS = {
  stereo: { FL: "direct", FR: "direct", SW: "direct", C: "virtual", SL: "virtual", SR: "virtual", SBL: "virtual", SBR: "virtual", TML: "virtual", TMR: "virtual" },
  51: { FL: "direct", FR: "direct", C: "direct", SW: "direct", SL: "direct", SR: "direct", SBL: "virtual", SBR: "virtual", TML: "virtual", TMR: "virtual" },
  atmos: { FL: "direct", FR: "direct", C: "direct", SW: "direct", SL: "direct", SR: "direct", SBL: "direct", SBR: "direct", TML: "direct", TMR: "direct" },
};
for (const b of document.querySelectorAll("[data-fmt]")) b.onclick = () => room(FORMATS[b.dataset.fmt]);
room(FORMATS[51]);

// ---- Theme ----
$("theme").onclick = () => {
  const br = document.body.dataset.theme !== "bladerunner";
  if (br) document.body.dataset.theme = "bladerunner"; else delete document.body.dataset.theme;
  $("theme").textContent = "Theme: " + (br ? "Blade Runner 2049" : "default");
};
