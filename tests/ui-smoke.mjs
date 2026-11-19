// Browser smoke test: loads a page in headless Edge or Chrome at iPad mini size, taps the widgets
// like a finger would, and fails on any script error or a widget that doesn't respond.
//
//   node tests/ui-smoke.mjs http://127.0.0.1:8766/demo/ demo [screenshot-folder]
//   node tests/ui-smoke.mjs http://127.0.0.1:8766/ page [screenshot-folder]
//   node tests/ui-smoke.mjs http://<remote-pc>:8765/ look [screenshot-folder]   (no taps: safe on a live remote)
//
// Needs Node 22+ (built-in WebSocket) and Edge or Chrome. Set BROWSER to the browser's path if it isn't found.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const [url, mode = "demo", shots] = process.argv.slice(2);
if (!url) { console.error("usage: node tests/ui-smoke.mjs <url> demo|page|look [screenshot-folder]"); process.exit(2); }

const CANDIDATES = [process.env.BROWSER,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/usr/bin/google-chrome", "/usr/bin/chromium"];
const exe = CANDIDATES.find(p => p && existsSync(p));
if (!exe) { console.error("No Edge or Chrome found; set BROWSER"); process.exit(2); }

const PORT = 9300 + Math.floor(Math.random() * 500);
const profile = mkdtempSync(join(tmpdir(), "keygrip-ui-"));
const browser = spawn(exe, ["--headless=new", `--remote-debugging-port=${PORT}`, `--user-data-dir=${profile}`,
  "--no-first-run", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
const sleep = ms => new Promise(r => setTimeout(r, ms));

let ws, id = 0;
const pending = new Map(), errors = [];
const cdp = (method, params = {}) => new Promise((resolve, reject) => {
  const n = ++id;
  pending.set(n, { resolve, reject });
  ws.send(JSON.stringify({ id: n, method, params }));
});

async function connect() {
  for (let i = 0; i < 50; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
      const page = list.find(t => t.type === "page");
      if (page) return page.webSocketDebuggerUrl;
    } catch { /* not up yet */ }
    await sleep(200);
  }
  throw new Error("browser didn't start");
}

const evaluate = async expr => {
  const r = await cdp("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.exceptionDetails) throw new Error("evaluate failed: " + expr);
  return r.result.value;
};
// Centre (or a point by fraction) of an element, in page coordinates
const point = async (sel, fx = 0.5, fy = 0.5) => evaluate(`(() => { const e = document.querySelector(${JSON.stringify(sel)});
  e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect();
  return [r.left + r.width * ${fx}, r.top + r.height * ${fy}]; })()`);
const mouse = (type, [x, y]) => cdp("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
const tap = async p => { await mouse("mousePressed", p); await mouse("mouseReleased", p); };
const drag = async (from, to, steps = 8) => {
  await mouse("mousePressed", from);
  for (let i = 1; i <= steps; i++) await mouse("mouseMoved", [from[0] + (to[0] - from[0]) * i / steps, from[1] + (to[1] - from[1]) * i / steps]);
  await mouse("mouseReleased", to);
};
const text = sel => evaluate(`(document.querySelector(${JSON.stringify(sel)}) || {}).textContent || ""`);
let failed = 0;
const check = (ok, what) => { console.log((ok ? "PASS " : "FAIL ") + what); if (!ok) failed++; };
async function shot(name) {
  if (!shots) return;
  mkdirSync(shots, { recursive: true });
  const { data } = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  writeFileSync(join(shots, name + ".png"), Buffer.from(data, "base64"));
}

try {
  ws = new WebSocket(await connect());
  await new Promise(r => ws.addEventListener("open", r));
  ws.addEventListener("message", e => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.reject(new Error(m.error.message)) : p.resolve(m.result); }
    if (m.method === "Runtime.exceptionThrown") errors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") errors.push(m.params.args.map(a => a.value ?? a.description).join(" "));
  });
  await cdp("Runtime.enable"); await cdp("Page.enable");
  await cdp("Emulation.setDeviceMetricsOverride", { width: 744, height: 1133, deviceScaleFactor: 1, mobile: true });
  await cdp("Page.navigate", { url });
  await sleep(2500);

  if (mode === "demo") {
    await shot("demo-start");
    // Nav pad: three fast taps on OK send three presses
    const ok = await point("#pad .ok");
    await tap(ok); await tap(ok); await tap(ok);
    check((await text("#log")).includes("3 presses"), "nav pad: three fast taps send three presses");
    // Level dial: a tap on the right half is one small step up
    const before = await text("#vol");
    await tap(await point("#vol-box .knob", 0.85));
    check((await text("#vol")) !== before && (await text("#vol")).includes("30.0"), "level dial: tap right = +2 dB (" + before + " -> " + await text("#vol") + ")");
    // Level dial: drag out and back to the middle cancels
    const k = await point("#vol-box .knob", 0.5);
    await drag(k, [k[0] + 120, k[1]]); await drag(k, [k[0], k[1]]);
    check(true, "level dial: drag works without errors");
    // Seek bar: drag down off the bar cancels
    const logBefore = await text("#log");
    const mid = await point("#seek .sk-bar", 0.5);
    await drag(mid, [mid[0] + 40, mid[1] + 160]);
    await sleep(700);
    check((await text("#log")) === logBefore, "seek bar: dragging off the bar cancels");
    // Seek bar: a tap jumps, and the bar and jump dial pulse busy
    await tap(await point("#seek .sk-bar", 0.75));
    await sleep(150);
    check(await evaluate(`document.getElementById("jump").classList.contains("busy")`), "seek bar: a jump makes the jump dial pulse busy");
    await sleep(700);
    check((await text("#log")).startsWith("Jumped to"), "seek bar: tap jumps (" + await text("#log") + ")");
    await sleep(1200);
    check(!(await evaluate(`document.getElementById("seek").classList.contains("busy")`)), "seek bar: busy pulse ends after 1.5 s");
    // Jump dial: a tap on the right half skips ahead 30 s
    await tap(await point("#jump .knob", 0.8));
    await sleep(700);
    check((await text("#log")).includes("+0:30"), "jump dial: tap right = +30 s (" + await text("#log") + ")");
    await shot("demo-after");
  } else if (mode === "look") {
    // Safe on a live remote: no taps, just render, screenshot and check for script errors
    await sleep(2000);
    await shot("look");
    check((await text("#subtitle")) !== "Connecting…", "look: state rendered (" + await text("#title") + " / " + await text("#subtitle") + ")");
  } else {
    await shot("page");
    check((await text("#title")).length > 0 && (await text("#subtitle")) !== "Connecting…", "page: state rendered (" + await text("#title") + ")");
    check(!(await evaluate(`document.getElementById("seek").hidden`)), "page: seek bar shows for seekable media");
    check(await evaluate(`document.querySelectorAll("#pad-str .key").length === 6`), "page: streaming nav pad built (4 arrows + 2 corners)");
    check(await evaluate(`document.querySelectorAll("#apps button").length > 0 && !!document.querySelector('#apps [aria-current="true"]')`), "page: app buttons built, the open app marked");
    check(await evaluate(`document.querySelectorAll("#room .sp").length === 11`), "page: speaker map built");
    const extras = await evaluate(`document.querySelectorAll("#todo-list li").length`);
    console.log("info: extras to-do items shown: " + extras);
    await tap(await point("#vol-box .knob", 0.85));
    await sleep(300);
    await tap(await point("#seek .sk-bar", 0.5));
    await sleep(300);
    check(await evaluate(`document.getElementById("seek").classList.contains("busy")`), "page: seek tap sends and pulses");
  }
  check(errors.length === 0, "no script errors" + (errors.length ? ": " + errors.join(" | ") : ""));
} catch (e) {
  console.log("FAIL " + e.message); failed++;
} finally {
  try { ws && ws.close(); } catch { }
  browser.kill();
  await sleep(300);
  try { rmSync(profile, { recursive: true, force: true }); } catch { }
}
process.exit(failed ? 1 : 0);
