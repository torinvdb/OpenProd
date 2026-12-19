// The OpenProd mark: a vinyl record drawn from code. Grooves, label and sheen are generated,
// so the same function makes the app logo, the intro and the icon files.

export type RecordOpts = {
  id?: string; // unique prefix for gradient ids when several records are on one page
  labelA?: string; // label gradient colors; CSS colors or var(--x)
  labelB?: string;
  ring?: boolean; // the text ring on the label
  grooves?: number;
};

const f = (n: number) => Math.round(n * 100) / 100;

export function recordSvg(o: RecordOpts = {}): string {
  const id = o.id ?? "rec";
  const a = o.labelA ?? "var(--accent)", b = o.labelB ?? "var(--deck-a)";
  const n = o.grooves ?? 26;
  // Grooves: fine rings with two wider gaps between "tracks", like a real pressing.
  const rings: string[] = [];
  for (let i = 0; i < n; i++) {
    const r = 19 + (i / (n - 1)) * 27;
    const gap = Math.abs(r - 30) < 0.6 || Math.abs(r - 38.5) < 0.6;
    const op = gap ? 0.02 : 0.05 + ((i * 7) % 5) * 0.012;
    rings.push(`<circle cx="50" cy="50" r="${f(r)}" fill="none" stroke="#fff" stroke-opacity="${f(op)}" stroke-width="${gap ? 1.1 : 0.32}"/>`);
  }
  // Sheen: two opposite light wedges that stay still while the disc turns under them.
  const wedge = (start: number, span: number) => {
    const p = (ang: number, r: number) => `${f(50 + Math.cos(ang) * r)} ${f(50 + Math.sin(ang) * r)}`;
    return `M50 50 L${p(start, 47.6)} A47.6 47.6 0 0 1 ${p(start + span, 47.6)} Z`;
  };
  const text = "OPENPROD \u00b7 FREE MUSIC STUDIO \u00b7 ";
  return `<svg class="record" viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="OpenProd">
<defs>
<radialGradient id="${id}-disc" cx="50%" cy="50%" r="50%"><stop offset="0.3" stop-color="#16171b"/><stop offset="0.92" stop-color="#0b0b0d"/><stop offset="1" stop-color="#1d1e22"/></radialGradient>
<linearGradient id="${id}-label" x1="0" y1="0" x2="1" y2="1"><stop offset="0" style="stop-color:${a}"/><stop offset="1" style="stop-color:${b}"/></linearGradient>
<linearGradient id="${id}-sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.16"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.03"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
<path id="${id}-arc" d="M50 38.5 a11.5 11.5 0 1 1 -0.01 0"/>
</defs>
<circle cx="50" cy="50" r="48" fill="url(#${id}-disc)"/>
<g class="record-spin">
${rings.join("\n")}
<circle cx="50" cy="50" r="16" fill="url(#${id}-label)"/>
<path d="M50 34 A16 16 0 0 1 66 50 L58 50 A8 8 0 0 0 50 42 Z" fill="#fff" fill-opacity="0.16"/>
${o.ring === false ? "" : `<text font-family="ui-sans-serif, system-ui, sans-serif" font-size="2.6" font-weight="700" letter-spacing="0.42" textLength="70" fill="#000" fill-opacity="0.55"><textPath href="#${id}-arc">${text}</textPath></text>`}
<circle cx="50" cy="50" r="5.2" fill="#000" fill-opacity="0.22"/>
</g>
<path d="${wedge(-2.45, 0.75)}" fill="url(#${id}-sheen)"/>
<path d="${wedge(0.7, 0.75)}" fill="url(#${id}-sheen)" transform="rotate(0)" opacity="0.6"/>
<circle cx="50" cy="50" r="47.6" fill="none" stroke="#fff" stroke-opacity="0.12" stroke-width="0.6"/>
<circle cx="50" cy="50" r="1.7" fill="#050506"/>
</svg>`;
}

// Turns markup into a node for the DOM.
export function recordEl(o: RecordOpts = {}, cls = ""): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = `record-wrap ${cls}`;
  wrap.innerHTML = recordSvg(o);
  // Keep the angle continuous across re-renders: every record runs on the same clock.
  const spin = wrap.querySelector<SVGGElement>(".record-spin");
  if (spin) spin.style.animationDelay = `-${((performance.now() / 1000) % 1.8).toFixed(3)}s`;
  return wrap;
}

// Play control drawn as a small turntable: the tonearm swings onto the record and the record turns while playing.
export function needle(playing: boolean, cls = ""): HTMLElement {
  const wrap = document.createElement("span");
  wrap.className = `needle ${playing ? "is-playing" : ""} ${cls}`;
  wrap.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
<g class="needle-disc"><circle cx="10" cy="13" r="8.4" class="nd-disc"/><circle cx="10" cy="13" r="5.6" class="nd-groove"/><circle cx="10" cy="13" r="2.6" class="nd-label"/><path d="M10 10.4a2.6 2.6 0 0 1 2.6 2.6" class="nd-mark"/><circle cx="10" cy="13" r="0.7" class="nd-hole"/></g>
<g class="needle-arm"><circle cx="20.2" cy="3.6" r="1.9" class="na-pivot"/><path d="M20.2 3.6 L19.4 12.6 L15.6 16.4" class="na-arm"/><rect x="13.6" y="15.4" width="3.4" height="2.2" rx="0.6" transform="rotate(-45 15.3 16.5)" class="na-head"/></g>
</svg>`;
  return wrap;
}

// The big tonearm for the intro record, in the record's 100-unit space.
export function introArm(): SVGElement {
  const ns = "http://www.w3.org/2000/svg";
  const g = document.createElementNS(ns, "svg");
  g.setAttribute("viewBox", "0 0 100 100");
  g.setAttribute("class", "intro-arm");
  g.innerHTML = `<defs><linearGradient id="arm-metal" x1="0" x2="1"><stop offset="0" stop-color="#e9eef2"/><stop offset="0.5" stop-color="#9aa6ae"/><stop offset="1" stop-color="#dfe6ea"/></linearGradient></defs>
<g class="ia-arm"><circle cx="104" cy="2" r="7" fill="#2a2f35" stroke="#ffffff30" stroke-width="0.6"/><circle cx="104" cy="2" r="3" fill="url(#arm-metal)"/>
<path d="M104 2 L101 46 Q100 56 90 64 L80 72" fill="none" stroke="url(#arm-metal)" stroke-width="2.2" stroke-linecap="round"/>
<rect x="73" y="68.5" width="11" height="7" rx="1.4" fill="#1d2126" stroke="#ffffff40" stroke-width="0.5" transform="rotate(-40 78.5 72)"/>
<circle cx="111" cy="-4" r="3.6" fill="#3a4047"/></g>`;
  return g;
}
