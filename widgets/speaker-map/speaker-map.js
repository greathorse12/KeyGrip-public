// Speaker map: a top-down view of the room that shows, at a glance, which speakers the source feeds
// directly (solid), which the receiver is filling in (dotted outline) and which are silent (grey).

const WORDS = { direct: "from the source", virtual: "filled in by the receiver", idle: "silent" };
const COUCH = '<svg class="couch" viewBox="0 0 64 28" aria-hidden="true"><rect x="1" y="20" width="62" height="7" rx="2"/>' +
  '<rect x="1" y="3" width="7" height="24" rx="2"/><rect x="56" y="3" width="7" height="24" rx="2"/>' +
  '<rect x="9" y="4" width="15" height="15" rx="1.5"/><rect x="24.5" y="4" width="15" height="15" rx="1.5"/>' +
  '<rect x="40" y="4" width="15" height="15" rx="1.5"/></svg>';

// root: an empty element. layout: [{id, label, x, y, kind}], x/y in % of the room (screen at the top),
// kind "sub" or "top" (height speaker) for a rounder badge. Two badges can share an id (e.g. two subs on "SW").
export function speakerMap(root, layout) {
  root.classList.add("room");
  root.setAttribute("role", "img");
  root.innerHTML = layout.map(s =>
    `<i class="sp${s.kind ? " " + s.kind : ""}" data-sp="${s.id}" style="left:${s.x}%;top:${s.y}%">${s.label || s.id}</i>`
  ).join("") + COUCH;
  const badges = root.querySelectorAll("[data-sp]");
  // map: {id: "direct" | "virtual" | "idle"}
  return function update(map = {}) {
    for (const el of badges) {
      const s = map[el.dataset.sp] || "idle";
      el.classList.toggle("direct", s === "direct");
      el.classList.toggle("virtual", s === "virtual");
    }
    root.setAttribute("aria-label", "Speakers: " + Object.entries(map).map(([k, v]) => `${k} ${WORDS[v]}`).join(", "));
  };
}
