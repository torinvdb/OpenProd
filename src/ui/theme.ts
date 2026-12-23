import { EXTRA_PRESETS } from "./themePresets.ts";

// Themes: every color, the text size, corner radius, density and font are CSS variables.
// Presets are starting points; any value can be changed and the result exported as JSON.

export type ThemeColors = {
  bg0: string; bg1: string; bg2: string; bg3: string; bg4: string;
  line: string; line2: string; text: string; muted: string; dim: string;
  accent: string; accentText: string; warn: string; bad: string;
  deckA: string; deckB: string; meterLo: string; meterMid: string; meterHi: string;
  codeString: string; codeNumber: string;
};
export type Theme = {
  name: string;
  colors: ThemeColors;
  size: number; // base text size in px
  radius: number; // corner radius in px
  density: number; // 0.8 compact, 1 normal, 1.25 touch
  clipSat: number; // clip color saturation, percent
  clipLight: number; // clip color lightness, percent
  font: "system" | "rounded" | "mono" | "condensed";
  style: "glass" | "solid"; // glass: see-through panels over a soft colored glow
  opacity: number; // panel opacity in glass style, 0.3 to 0.95
  glow: number; // strength of the background glow in glass style, 0 to 1
};

const base = { size: 12, radius: 3, density: 1, clipSat: 58, clipLight: 52, font: "system" as const, style: "solid" as Theme["style"], opacity: 0.62, glow: 0.6 };

const OWN: Theme[] = [
  { ...base, name: "Tempered Glass", style: "glass", size: 13, radius: 8, clipSat: 70, clipLight: 62, opacity: 0.78, glow: 0.35, colors: {
    bg0: "#071015", bg1: "#14222b", bg2: "#1a2b36", bg3: "#243845", bg4: "#2f4655", line: "#03080b", line2: "#4a6577",
    text: "#eaf4f7", muted: "#a3bac5", dim: "#6c8794", accent: "#7ff5e0", accentText: "#03201a", warn: "#ffc46b", bad: "#ff6b6b",
    deckA: "#5cc8ff", deckB: "#ff6b9a", meterLo: "#5ef0b0", meterMid: "#f2dc6b", meterHi: "#ff6b6b", codeString: "#ffd9a0", codeNumber: "#a8dcff" } },
  { ...base, name: "Studio Linen", size: 13, font: "rounded", radius: 8, density: 1.08, clipLight: 65, colors: {
    bg0: "#eee7db", bg1: "#fffaf1", bg2: "#faf2e6", bg3: "#e8ddcc", bg4: "#e2d3bd", line: "#cdbfae", line2: "#a29480",
    text: "#271e18", muted: "#584839", dim: "#615344", accent: "#913619", accentText: "#fffcf4", warn: "#815200", bad: "#a02019",
    deckA: "#006667", deckB: "#a12a4e", meterLo: "#146f5c", meterMid: "#916000", meterHi: "#ad3023", codeString: "#8a3817", codeNumber: "#185c55" } },
  { ...base, name: "Signal Terminal", size: 12, font: "mono", density: 0.93, radius: 1, clipSat: 52, clipLight: 62, colors: {
    bg0: "#070e11", bg1: "#0a1417", bg2: "#102023", bg3: "#13272a", bg4: "#193538", line: "#354d50", line2: "#638585",
    text: "#f1fff8", muted: "#c4e2d7", dim: "#adcac1", accent: "#a4ff82", accentText: "#082415", warn: "#ffdc76", bad: "#ff8585",
    deckA: "#90f2ff", deckB: "#ffc287", meterLo: "#9aff99", meterMid: "#ffe08a", meterHi: "#ff8787", codeString: "#ffc18c", codeNumber: "#95ecff" } },
  { ...base, name: "Graphite", colors: {
    bg0: "#18191b", bg1: "#232427", bg2: "#2b2c30", bg3: "#36373c", bg4: "#424349", line: "#111214", line2: "#4a4b51",
    text: "#e4e5e7", muted: "#a2a4a9", dim: "#6f7177", accent: "#5ef0c0", accentText: "#06140f", warn: "#ffb02e", bad: "#ff5a4e",
    deckA: "#3aa0ff", deckB: "#ff4d6d", meterLo: "#2fd39a", meterMid: "#e9d75a", meterHi: "#ff5a4e", codeString: "#ffd48a", codeNumber: "#9ad1ff" } },
  { ...base, name: "Studio Grey", clipLight: 60, clipSat: 48, colors: {
    bg0: "#5c5d60", bg1: "#6b6c70", bg2: "#77787c", bg3: "#86878b", bg4: "#929397", line: "#4c4d50", line2: "#9a9b9f",
    text: "#101112", muted: "#2b2c2e", dim: "#3f4043", accent: "#ffb347", accentText: "#1a1000", warn: "#ffe14d", bad: "#e8382c",
    deckA: "#1e6fd9", deckB: "#d9263f", meterLo: "#1fbf7a", meterMid: "#e0c63c", meterHi: "#ff3b2f", codeString: "#5c3b00", codeNumber: "#003f7a" } },
  { ...base, name: "Midnight", radius: 7, colors: {
    bg0: "#0d0e11", bg1: "#121318", bg2: "#16181d", bg3: "#1d2027", bg4: "#262a33", line: "#22252c", line2: "#2f333c",
    text: "#e7e9ee", muted: "#8a909b", dim: "#5d636e", accent: "#5ef0c0", accentText: "#07140f", warn: "#ffb02e", bad: "#ff5a4e",
    deckA: "#5ef0c0", deckB: "#c58bff", meterLo: "#2fd39a", meterMid: "#e9d75a", meterHi: "#ff5a4e", codeString: "#ffd48a", codeNumber: "#9ad1ff" } },
  { ...base, name: "Booth", radius: 4, clipSat: 70, colors: {
    bg0: "#060708", bg1: "#0e1013", bg2: "#15181d", bg3: "#1e2229", bg4: "#2a2f38", line: "#000000", line2: "#323844",
    text: "#f2f4f8", muted: "#9aa3b2", dim: "#5f6877", accent: "#2f9bff", accentText: "#ffffff", warn: "#ffb02e", bad: "#ff3b3b",
    deckA: "#2f9bff", deckB: "#ff3b3b", meterLo: "#22d46b", meterMid: "#f5d33b", meterHi: "#ff3b3b", codeString: "#ffcf70", codeNumber: "#8cc8ff" } },
  { ...base, name: "Daylight", clipLight: 62, colors: {
    bg0: "#c9cac6", bg1: "#dcddd9", bg2: "#e8e9e5", bg3: "#f6f6f3", bg4: "#ffffff", line: "#b2b3ae", line2: "#a3a49f",
    text: "#18191b", muted: "#4d4f53", dim: "#7b7d80", accent: "#0a8f6c", accentText: "#ffffff", warn: "#c46a00", bad: "#d42a1e",
    deckA: "#1662d0", deckB: "#d01f4a", meterLo: "#12a86c", meterMid: "#c9a400", meterHi: "#e0281d", codeString: "#8a4b00", codeNumber: "#0b4fa8" } },
  { ...base, name: "Warm Tape", radius: 5, colors: {
    bg0: "#17130f", bg1: "#211b16", bg2: "#2a231c", bg3: "#352c24", bg4: "#41372d", line: "#100d0a", line2: "#4d4237",
    text: "#f1e6d6", muted: "#b8a68e", dim: "#7d6e5c", accent: "#ff9e3d", accentText: "#1a0d00", warn: "#ffd166", bad: "#ef5b45",
    deckA: "#ff9e3d", deckB: "#62c3b0", meterLo: "#8fd16a", meterMid: "#ffd166", meterHi: "#ef5b45", codeString: "#ffd166", codeNumber: "#9fd8cf" } },
  { ...base, name: "Neon Grid", radius: 2, clipSat: 85, clipLight: 55, colors: {
    bg0: "#07021a", bg1: "#0e0628", bg2: "#150b36", bg3: "#1f1148", bg4: "#2c1a5e", line: "#05010f", line2: "#3b2580",
    text: "#f3edff", muted: "#b3a2e0", dim: "#6f5fa3", accent: "#00f0ff", accentText: "#001417", warn: "#ff2bd6", bad: "#ff3864",
    deckA: "#00f0ff", deckB: "#ff2bd6", meterLo: "#00f0ff", meterMid: "#ff2bd6", meterHi: "#ff3864", codeString: "#ff9de8", codeNumber: "#7df9ff" } },
  { ...base, name: "High Contrast", size: 13, radius: 2, clipSat: 90, clipLight: 50, colors: {
    bg0: "#000000", bg1: "#000000", bg2: "#0c0c0c", bg3: "#1a1a1a", bg4: "#333333", line: "#777777", line2: "#bbbbbb",
    text: "#ffffff", muted: "#dddddd", dim: "#aaaaaa", accent: "#ffe500", accentText: "#000000", warn: "#ff9900", bad: "#ff3333",
    deckA: "#00c8ff", deckB: "#ff4fd8", meterLo: "#00ff6a", meterMid: "#ffe500", meterHi: "#ff3333", codeString: "#ffe500", codeNumber: "#00e5ff" } },
];

export const PRESETS: (Theme & { group?: string })[] = [...OWN.map((t) => ({ ...t, group: "OpenProd" })), ...EXTRA_PRESETS];

export const COLOR_GROUPS: [string, [keyof ThemeColors, string][]][] = [
  ["Surfaces", [["bg0", "Background"], ["bg1", "Panels"], ["bg2", "Raised"], ["bg3", "Controls"], ["bg4", "Hover"], ["line", "Dividers"], ["line2", "Borders"]]],
  ["Text", [["text", "Text"], ["muted", "Secondary"], ["dim", "Labels"]]],
  ["Accents", [["accent", "Accent"], ["accentText", "Text on accent"], ["warn", "Cue and warning"], ["bad", "Error and clip"]]],
  ["DJ and meters", [["deckA", "Deck A"], ["deckB", "Deck B"], ["meterLo", "Meter low"], ["meterMid", "Meter mid"], ["meterHi", "Meter high"]]],
  ["Code", [["codeString", "Strings"], ["codeNumber", "Numbers"]]],
];

const FONTS: Record<Theme["font"], string> = {
  system: `"Inter Variable", ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif`,
  rounded: `ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", system-ui, sans-serif`,
  mono: `ui-monospace, "SF Mono", "JetBrains Mono", Menlo, Consolas, monospace`,
  condensed: `"Arial Narrow", "Roboto Condensed", "Helvetica Neue", system-ui, sans-serif`,
};

const KEY = "openprod-theme";
let current: Theme = load();

function load(): Theme {
  try {
    const t = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (t && t.colors) return sanitize(t);
  } catch { /* fall through */ }
  return structuredClone(PRESETS[0]);
}

// Accept only known keys and safe values, so an imported file cannot inject CSS.
export function sanitize(t: Partial<Theme>): Theme {
  const out = structuredClone(PRESETS[0]);
  if (typeof t.name === "string") out.name = t.name.slice(0, 40);
  for (const k of Object.keys(out.colors) as (keyof ThemeColors)[]) {
    const v = t.colors?.[k];
    if (typeof v === "string" && /^#[0-9a-f]{6}$/i.test(v)) out.colors[k] = v;
  }
  const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
  out.size = num(t.size, 10, 18, out.size);
  out.radius = num(t.radius, 0, 14, out.radius);
  out.density = num(t.density, 0.75, 1.4, out.density);
  out.clipSat = num(t.clipSat, 0, 100, out.clipSat);
  out.clipLight = num(t.clipLight, 15, 85, out.clipLight);
  if (t.font && t.font in FONTS) out.font = t.font;
  out.style = t.style === "glass" ? "glass" : "solid";
  out.opacity = num(t.opacity, 0.3, 0.95, 0.62);
  out.glow = num(t.glow, 0, 1, 0.6);
  return out;
}

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

export function applyTheme(t: Theme = current) {
  current = t;
  const s = document.documentElement.style;
  const glass = t.style === "glass";
  for (const [k, v] of Object.entries(t.colors)) s.setProperty(`--${k.replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}`, v);
  // Glass: surfaces become see-through tints of their color. The solid colors stay available as --bgN-s.
  const alpha: Record<string, number> = { bg0: 0.55, bg1: 1, bg2: 1.05, bg3: 1.1, bg4: 1.15, line: 0.8, line2: 0.7 };
  for (const [k, a] of Object.entries(alpha)) {
    const v = t.colors[k as keyof ThemeColors];
    s.setProperty(`--${k}-s`, v);
    if (glass) s.setProperty(`--${k}`, `color-mix(in srgb, ${v} ${Math.round(Math.min(1, t.opacity * a) * 100)}%, transparent)`);
  }
  s.setProperty("--glow", String(glass ? t.glow : 0));
  document.documentElement.dataset.style = t.style;
  s.setProperty("--fs", `${t.size}px`);
  s.setProperty("--r", `${t.radius}px`);
  s.setProperty("--d", String(t.density));
  s.setProperty("--clip-s", `${t.clipSat}%`);
  s.setProperty("--clip-l", `${t.clipLight}%`);
  s.setProperty("--font", FONTS[t.font]);
  const light = luminance(t.colors.bg1) > 0.45;
  s.setProperty("color-scheme", light ? "light" : "dark");
  document.documentElement.dataset.light = light ? "1" : "";
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.colors.bg1);
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* storage full */ }
  applyA11y();
}

export const theme = () => current;

// ---------- accessibility ----------
// Color vision modes swap the colors that carry meaning (decks, meters, cues, clip colors) for palettes
// that stay distinct with that kind of color blindness. Okabe-Ito for red-green, Paul Tol's for blue-yellow.
export type A11y = { vision: "normal" | "redgreen" | "blueyellow" | "mono"; motion: "auto" | "reduce"; focus: boolean; underline: boolean };
const A11Y_KEY = "openprod-a11y";
export const a11y: A11y = Object.assign({ vision: "normal", motion: "auto", focus: false, underline: false }, (() => { try { return JSON.parse(localStorage.getItem(A11Y_KEY) ?? "{}"); } catch { return {}; } })());
const SAFE: Record<Exclude<A11y["vision"], "normal">, { a: string; b: string; lo: string; mid: string; hi: string; warn: string; bad: string; cues: string[]; hues: number[] }> = {
  redgreen: { a: "#0072b2", b: "#e69f00", lo: "#56b4e9", mid: "#f0e442", hi: "#d55e00", warn: "#e69f00", bad: "#d55e00",
    cues: ["#e69f00", "#56b4e9", "#009e73", "#f0e442", "#0072b2", "#d55e00", "#cc79a7", "#ffffff"], hues: [205, 40, 165, 55, 25, 320, 195, 0] },
  blueyellow: { a: "#cc3311", b: "#009988", lo: "#009988", mid: "#ee7733", hi: "#cc3311", warn: "#ee7733", bad: "#cc3311",
    cues: ["#cc3311", "#009988", "#ee3377", "#33bbee", "#ee7733", "#bbbbbb", "#882255", "#ffffff"], hues: [8, 175, 335, 195, 25, 300, 0, 160] },
  mono: { a: "#ffffff", b: "#8a8a8a", lo: "#bdbdbd", mid: "#e0e0e0", hi: "#ffffff", warn: "#d0d0d0", bad: "#ffffff",
    cues: ["#ffffff", "#d9d9d9", "#b3b3b3", "#8c8c8c", "#ffffff", "#d9d9d9", "#b3b3b3", "#8c8c8c"], hues: [0, 0, 0, 0, 0, 0, 0, 0] },
};
export const DEFAULT_CUES = ["#ff4d6d", "#ff9f1c", "#ffd60a", "#3ddc84", "#2ec4b6", "#3a86ff", "#8338ec", "#ff5ec4"];
export const cueColor = (n: number) => (a11y.vision === "normal" ? DEFAULT_CUES : SAFE[a11y.vision].cues)[n % 8];
// Track hues snap to the safe set so neighbouring clips stay tellable apart.
export const safeHue = (hue: number) => {
  if (a11y.vision === "normal") return hue;
  const hs = SAFE[a11y.vision].hues;
  return hs[Math.abs(Math.round(hue / 45)) % hs.length];
};

export function applyA11y() {
  const d = document.documentElement, s = d.style;
  d.dataset.vision = a11y.vision;
  d.dataset.motion = a11y.motion === "reduce" ? "reduce" : "";
  d.dataset.focus = a11y.focus ? "strong" : "";
  d.dataset.underline = a11y.underline ? "1" : "";
  if (a11y.vision !== "normal") {
    const p = SAFE[a11y.vision];
    s.setProperty("--deck-a", p.a); s.setProperty("--deck-b", p.b);
    s.setProperty("--meter-lo", p.lo); s.setProperty("--meter-mid", p.mid); s.setProperty("--meter-hi", p.hi);
    s.setProperty("--warn", p.warn); s.setProperty("--bad", p.bad);
    if (a11y.vision === "mono") s.setProperty("--clip-s", "0%");
  }
  try { localStorage.setItem(A11Y_KEY, JSON.stringify(a11y)); } catch { /* storage full */ }
}

// Text that can be read on a color.
export const textOn = (hex: string) => (luminance(hex) > 0.5 ? "#0b0b0b" : "#ffffff");

// Themes name two deck colors. C and D take the two others in the theme that stand out most from those already used.
let four: string[] = [];
export function deckColors() {
  const a = tc("deckA"), b = tc("deckB");
  const pool = a11y.vision === "normal" ? (["meterMid", "meterLo", "accent", "warn", "meterHi", "codeNumber", "codeString"] as const).map(tc) : SAFE[a11y.vision].cues;
  const key = [a, b, ...pool].join();
  if (key !== fourKey) {
    fourKey = key;
    four = [a, b];
    const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
    const apart = (c: string) => Math.min(...four.map((f) => Math.hypot(...rgb(c).map((v, i) => v - rgb(f)[i]))));
    while (four.length < 4) four.push(pool.reduce((best, c) => (apart(c) > apart(best) ? c : best)));
  }
  return four;
}
let fourKey = "";

// Read a theme color for canvas drawing.
export const tc = (k: keyof ThemeColors) => {
  if (a11y.vision !== "normal") {
    const p = SAFE[a11y.vision];
    const o: Partial<Record<keyof ThemeColors, string>> = { deckA: p.a, deckB: p.b, meterLo: p.lo, meterMid: p.mid, meterHi: p.hi, warn: p.warn, bad: p.bad };
    if (o[k]) return o[k]!;
  }
  return current.colors[k];
};
