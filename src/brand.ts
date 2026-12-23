export const NAME = "OpenProd";
export const SLUG = "openprod";
export const SITE = "https://torinvdb.github.io/OpenProd/";

type Ink = "theme" | "dark" | "light" | "mono";
const inks = {
  theme: ["currentColor", "var(--accent)", "#10141a"],
  dark: ["#f1f5f7", "#5ef0c0", "#10141a"],
  light: ["#14202a", "#00765c", "#10141a"],
  mono: ["#101010", "#101010", "#101010"],
};

// The same 80-unit pressing is used for the O and the standalone icon.
function pressing(ink: Ink, tiny = false) {
  const [text, accent, disc] = inks[ink];
  const groove = ink === "mono" ? "#fff" : "#bac9ce";
  const label = ink === "mono" ? "#fff" : ink === "light" ? "#5ef0c0" : accent;
  return `<g class="pressing">
    <circle cx="40" cy="40" r="38" fill="${disc}" stroke="${tiny ? "#cadbd9" : text}" stroke-width="${tiny ? 3 : 2.5}"/>
    ${(tiny ? [27] : [20, 25, 30, 35]).map(r => `<circle cx="40" cy="40" r="${r}" fill="none" stroke="${groove}" stroke-width="${tiny ? 3 : 1.3}" opacity="${tiny ? 0.8 : 0.5}"/>`).join("")}
${tiny ? "" : `<path d="M13 27A30 30 0 0 1 29 12 M67 53A30 30 0 0 1 51 68" fill="none" stroke="${groove}" stroke-width="2.2"/>`}
    <circle cx="40" cy="40" r="${tiny ? 16 : 14}" fill="${label}"/>
    <circle cx="40" cy="40" r="${tiny ? 5 : 3.5}" fill="${disc}"/>
  </g>`;
}

export function iconSvg(tiny = false, ink: Ink = "dark") {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" role="img" aria-label="OpenProd">${pressing(ink, tiny)}</svg>`;
}

// Draw each letter so spacing and the p pivot are independent of installed fonts.
export function wordmarkSvg(ink: Ink = "theme") {
  const [text, accent, disc] = inks[ink];
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 513 108" role="img" aria-label="OpenProd">
  ${pressing(ink)}
  <g fill="none" stroke="${text}" stroke-width="12">
    <path d="M97 22V77"/>
    <circle cx="120" cy="50" r="23"/>
    <g class="brand-arm">
      <path d="M97 68V89Q97 96 90 96H86L69 65" stroke-width="7" stroke-linejoin="round"/>
      <path d="M75 76L68 65" stroke="${accent}" stroke-width="11"/>
      <circle cx="67" cy="63" r="2.5" fill="${ink === "mono" ? "#fff" : accent}" stroke="none"/>
    </g>
    <circle cx="97" cy="68" r="4" stroke-width="3" stroke="${disc}" fill="${accent}"/>
    <path d="M163 49H207C207 21 162 17 162 50C162 75 191 79 204 64"/>
    <path d="M226 22V78M226 48C226 21 267 18 267 47V78"/>
    <g stroke="${accent}">
      <path d="M292 78V8H315C347 8 347 49 315 49H292"/>
      <path d="M359 22V78M359 49Q359 27 383 27"/>
      <circle cx="415" cy="50" r="23"/>
      <circle cx="481" cy="50" r="23"/>
      <path d="M504 2V78"/>
    </g>
  </g>
</svg>`;
}

export function wordmark(playing = false, compact = false) {
  const wrap = document.createElement("span");
  wrap.className = "wordmark" + (playing ? " is-playing" : "");
  wrap.dataset.turn = "brand";
  wrap.innerHTML = wordmarkSvg() + (compact ? iconSvg(true, "theme").replace("<svg ", '<svg class="brand-small" ') : "");
  return wrap;
}

export function socialSvg() {
  const grooves = Array.from({ length: 56 }, (_, i) =>
    `<circle cx="1110" cy="553" r="${174 + i * 7}" stroke-opacity="${i % 12 ? 0.13 : 0.32}"/>`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#0b1117"/>
  <g fill="none" stroke="#5ef0c0">${grooves.join("")}</g>
  <circle cx="1110" cy="553" r="133" fill="#5ef0c0"/><circle cx="1110" cy="553" r="16" fill="#0b1117"/>
  ${wordmarkSvg("dark").replace("<svg ", '<svg x="80" y="211" width="880" height="186" ')}
</svg>`;
}
