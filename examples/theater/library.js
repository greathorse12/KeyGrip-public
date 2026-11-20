// Preshow library: every clip the Intro and trailer buttons can pick, to preview here, play on the big
// screen, or hide from the buttons' picks. Reads and changes it through the preshow device (a=show).
import { press } from "/widgets/press-feel/press-feel.js";

const $ = id => document.getElementById(id);
const BUCKET = { g: "G/PG", pg13: "PG-13", r: "R/NR" };
const BUCKET_ORDER = { g: 0, pg13: 1, r: 2 };
let L = null, tab = "intros";

function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove("show"), 2500);
}
async function act(params) {
  try {
    const j = await (await fetch("/api/act?" + new URLSearchParams({ a: "show", ...params }), { method: "POST" })).json();
    if (!j.ok) toast(j.error || "That didn't work");
    return j;
  } catch { toast("Can't reach the theater PC"); }
}
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;

function card(e, { playable }) {
  const hidden = L.hidden.includes(e.id);
  const el = document.createElement("article");
  el.className = "clip" + (hidden ? " hidden" : "");
  const shot = document.createElement("div");
  shot.className = "shot";
  const img = new Image();
  img.loading = "lazy"; img.src = e.thumb; img.alt = "";
  img.onerror = () => img.remove();
  shot.append(img);
  if (e.bucket) {
    const tag = document.createElement("span");
    tag.className = "tag" + (e.red_band ? " r" : "");
    tag.textContent = (e.rating || "NR") + (e.rating_expected ? "?" : "") + (e.red_band ? " · red band" : "");
    shot.append(tag);
  }
  if (e.duration) {
    const len = document.createElement("span");
    len.className = "len"; len.textContent = mmss(e.duration);
    shot.append(len);
  }
  const info = document.createElement("div");
  info.className = "info";
  const b = document.createElement("b"), sub = document.createElement("span");
  b.textContent = e.movie || e.chain || e.title;
  sub.textContent = e.movie ? [BUCKET[e.bucket], e.published].filter(Boolean).join(" · ")
    : [e.era, e.country, e.chain ? e.title : ""].filter(Boolean).join(" · ");
  info.append(b, sub);

  const acts = document.createElement("div");
  acts.className = "acts";
  const pv = document.createElement("button");
  pv.textContent = "Preview";
  pv.onclick = () => {   // plays here, on the phone, with sound
    const v = document.createElement("video");
    v.src = e.url; v.controls = true; v.autoplay = true; v.playsInline = true;
    shot.replaceChildren(v);
  };
  acts.append(pv);
  if (playable) {
    const tv = document.createElement("button");
    tv.textContent = "Play on TV";
    tv.onclick = () => press(tv, async () => { if ((await act({ kind: "play", id: e.id }))?.ok) toast("Playing on the big screen"); });
    const hide = document.createElement("button");
    hide.textContent = hidden ? "Hidden" : "Hide";
    hide.setAttribute("aria-pressed", String(hidden));
    hide.title = "Hidden clips are never picked by the buttons";
    hide.onclick = async () => {
      const on = hide.getAttribute("aria-pressed") !== "true";
      if ((await act({ kind: "hide", id: e.id, on: on ? "1" : "0" }))?.ok) {
        L.hidden = on ? [...L.hidden, e.id] : L.hidden.filter(x => x !== e.id);
        hide.setAttribute("aria-pressed", String(on));
        hide.textContent = on ? "Hidden" : "Hide";
        el.classList.toggle("hidden", on);
        note();
      }
    };
    acts.append(tv, hide);
  }
  el.append(shot, info, acts);
  return el;
}

function note() {
  const n = (list) => list.filter(e => e.onDisk).length;
  const hid = (list) => list.filter(e => L.hidden.includes(e.id)).length;
  const t = {
    intros: `${n(L.intros)} theater intros. Hidden ones are never picked by the Intro button.` + (hid(L.intros) ? ` ${hid(L.intros)} hidden.` : ""),
    trailers: `${n(L.trailers)} trailers from the last 3 weeks: ` +
      Object.entries(BUCKET).map(([k, v]) => `${L.trailers.filter(e => e.bucket === k && e.onDisk).length} ${v}`).join(", ") +
      ". A rating with ? is a guess for a film not rated yet.",
    bands: "The cards that play before each trailer.",
    extra: "Downloaded, not on any button: classic snipes and sound-system intros (Dolby, THX, DTS), for before the feature later.",
  }[tab];
  $("note").textContent = t;
}

function show() {
  if (!L) return;
  const grid = $("grid");
  grid.textContent = "";
  let list, playable = tab === "intros" || tab === "trailers";
  if (tab === "intros") list = [...L.intros].sort((a, b) => (a.chain || "").localeCompare(b.chain || "") || (a.era || "").localeCompare(b.era || ""));
  else if (tab === "trailers") list = [...L.trailers].sort((a, b) => (BUCKET_ORDER[a.bucket] ?? 3) - (BUCKET_ORDER[b.bucket] ?? 3) || (b.published || "").localeCompare(a.published || ""));
  else if (tab === "bands") list = L.bands;
  else list = [...L.snipes, ...L.sound];
  for (const e of list.filter(e => e.onDisk)) grid.append(card(e, { playable }));
  note();
}

for (const t of document.querySelectorAll("[data-tab]")) t.onclick = () => {
  tab = t.dataset.tab;
  for (const x of document.querySelectorAll("[data-tab]")) x.setAttribute("aria-selected", String(x === t));
  show();
};

(async () => {
  L = await act({ kind: "list" });
  if (L && L.ok) show();
  else $("note").textContent = "The preshow isn't set up on this server.";
})();
