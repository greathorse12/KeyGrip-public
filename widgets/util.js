// Small helpers shared by the widgets.

// Seconds as h:mm:ss (or m:ss under an hour)
export const hms = s => {
  s = Math.max(0, Math.round(s));
  const h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), x = s % 60;
  return (h ? h + ":" + String(m).padStart(2, "0") : m) + ":" + String(x).padStart(2, "0");
};

// Seconds as a signed distance, e.g. +2:00 or −0:30
export const signed = s => (s < 0 ? "−" : "+") + hms(Math.abs(s));

// A step as shown on a dial's scale: +3, −2, 0 (a true minus sign, so it lines up with the plus)
export const stepText = (v, label = String) => v > 0 ? "+" + label(v) : v < 0 ? "−" + label(-v) : "0";
