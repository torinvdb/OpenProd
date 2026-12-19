import type { Theme, ThemeColors } from "./theme.ts";

// Extra presets in the spirit of the live coding editor themes people know, under our own names.
// Each is built from a handful of colors; borders, labels, meters and text-on-accent are derived.

type Seed = {
  bg: string; panel: string; raised: string; ctl: string; hover?: string;
  text: string; muted: string; accent: string; a: string; b: string;
  str?: string; num?: string; warn?: string; bad?: string; light?: boolean;
};

const hex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
const rgb = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (x: string, y: string, t: number) => { const a = rgb(x), b = rgb(y); return `#${a.map((v, i) => hex(v + (b[i] - v) * t)).join("")}`; };
const lum = (c: string) => { const [r, g, b] = rgb(c).map((v) => v / 255); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };

function colors(s: Seed): ThemeColors {
  const light = s.light ?? lum(s.panel) > 0.45;
  return {
    bg0: s.bg, bg1: s.panel, bg2: s.raised, bg3: s.ctl, bg4: s.hover ?? mix(s.ctl, s.text, 0.1),
    line: light ? mix(s.bg, "#000000", 0.18) : mix(s.bg, "#000000", 0.35), line2: mix(s.ctl, s.text, light ? 0.22 : 0.16),
    text: s.text, muted: s.muted, dim: mix(s.muted, s.panel, 0.38),
    accent: s.accent, accentText: lum(s.accent) > 0.5 ? mix(s.accent, "#000000", 0.85) : "#ffffff",
    warn: s.warn ?? "#f0b429", bad: s.bad ?? "#ef4b4b",
    deckA: s.a, deckB: s.b, meterLo: s.accent, meterMid: s.warn ?? "#f0d43a", meterHi: s.bad ?? "#ef4b4b",
    codeString: s.str ?? s.warn ?? "#f0b429", codeNumber: s.num ?? s.a,
  };
}

const T = (name: string, group: string, s: Seed, extra: Partial<Theme> = {}): Theme & { group: string } => ({
  name, group, colors: colors(s), size: 12, radius: 4, density: 1, clipSat: 62, clipLight: s.light ? 64 : 54, font: "system", style: "solid", opacity: 0.62, glow: 0.6, ...extra,
});

export const EXTRA_PRESETS: (Theme & { group: string })[] = [
  // Editor classics
  T("Vampire Lounge", "Editor classics", { bg: "#1e1f29", panel: "#282a36", raised: "#2f3241", ctl: "#44475a", text: "#f8f8f2", muted: "#a6accd", accent: "#bd93f9", a: "#8be9fd", b: "#ff79c6", str: "#f1fa8c", num: "#bd93f9", warn: "#ffb86c", bad: "#ff5555" }),
  T("Fjord", "Editor classics", { bg: "#242933", panel: "#2e3440", raised: "#3b4252", ctl: "#434c5e", text: "#eceff4", muted: "#b3bccc", accent: "#88c0d0", a: "#81a1c1", b: "#b48ead", str: "#a3be8c", num: "#b48ead", warn: "#ebcb8b", bad: "#bf616a" }),
  T("Deep Sea", "Editor classics", { bg: "#00212b", panel: "#002b36", raised: "#073642", ctl: "#0b4452", text: "#eee8d5", muted: "#93a1a1", accent: "#2aa198", a: "#268bd2", b: "#d33682", str: "#859900", num: "#6c71c4", warn: "#b58900", bad: "#dc322f" }),
  T("Campfire", "Editor classics", { bg: "#1d2021", panel: "#282828", raised: "#32302f", ctl: "#504945", text: "#ebdbb2", muted: "#bdae93", accent: "#fabd2f", a: "#83a598", b: "#fb4934", str: "#b8bb26", num: "#d3869b", warn: "#fe8019", bad: "#fb4934" }),
  T("Night City", "Editor classics", { bg: "#16161e", panel: "#1a1b26", raised: "#1f2335", ctl: "#292e42", text: "#c0caf5", muted: "#9aa5ce", accent: "#7aa2f7", a: "#7dcfff", b: "#bb9af7", str: "#9ece6a", num: "#ff9e64", warn: "#e0af68", bad: "#f7768e" }),
  T("Storm Front", "Editor classics", { bg: "#1f2335", panel: "#24283b", raised: "#292e42", ctl: "#363b54", text: "#c0caf5", muted: "#a9b1d6", accent: "#7dcfff", a: "#7aa2f7", b: "#f7768e", str: "#9ece6a", num: "#ff9e64", warn: "#e0af68", bad: "#f7768e" }),
  T("Arcade Cabinet", "Editor classics", { bg: "#1e1f1c", panel: "#272822", raised: "#2f302a", ctl: "#3e3d32", text: "#f8f8f2", muted: "#c2c1b4", accent: "#a6e22e", a: "#66d9ef", b: "#f92672", str: "#e6db74", num: "#ae81ff", warn: "#fd971f", bad: "#f92672" }),
  T("Atomic", "Editor classics", { bg: "#21252b", panel: "#282c34", raised: "#2c313a", ctl: "#3e4451", text: "#d7dae0", muted: "#abb2bf", accent: "#61afef", a: "#56b6c2", b: "#c678dd", str: "#98c379", num: "#d19a66", warn: "#e5c07b", bad: "#e06c75" }),
  T("Material Night", "Editor classics", { bg: "#1e272c", panel: "#263238", raised: "#2e3c43", ctl: "#37474f", text: "#eeffff", muted: "#b0bec5", accent: "#89ddff", a: "#82aaff", b: "#c792ea", str: "#c3e88d", num: "#f78c6c", warn: "#ffcb6b", bad: "#f07178" }),
  T("Octocat Night", "Editor classics", { bg: "#010409", panel: "#0d1117", raised: "#161b22", ctl: "#21262d", text: "#e6edf3", muted: "#8d96a0", accent: "#58a6ff", a: "#79c0ff", b: "#ff7b72", str: "#a5d6ff", num: "#d2a8ff", warn: "#ffa657", bad: "#f85149" }),
  T("Studio Ink", "Editor classics", { bg: "#232525", panel: "#2b2b2b", raised: "#313335", ctl: "#3c3f41", text: "#d0d7de", muted: "#a9b7c6", accent: "#cc7832", a: "#6897bb", b: "#9876aa", str: "#6a8759", num: "#6897bb", warn: "#ffc66d", bad: "#bc3f3c" }),
  T("Robot Room", "Editor classics", { bg: "#222426", panel: "#282b2e", raised: "#2f3236", ctl: "#3b3f43", text: "#d6dde3", muted: "#a9b7c6", accent: "#a4c639", a: "#6897bb", b: "#cc7832", str: "#6a8759", num: "#6897bb", warn: "#ffc66d", bad: "#e06c75" }),
  T("Aurora", "Editor classics", { bg: "#110f18", panel: "#15141b", raised: "#1c1b22", ctl: "#29263c", text: "#edecee", muted: "#bdbdbd", accent: "#a277ff", a: "#61ffca", b: "#f694ff", str: "#61ffca", num: "#ffca85", warn: "#ffca85", bad: "#ff6767" }),
  T("Sublime Night", "Editor classics", { bg: "#2b323a", panel: "#303841", raised: "#363f49", ctl: "#4a5562", text: "#d8dee9", muted: "#a6acb9", accent: "#f9ae58", a: "#5fb4b4", b: "#c695c6", str: "#99c794", num: "#f9ae58", warn: "#fac761", bad: "#ec5f66" }),
  T("Two Tone Dusk", "Editor classics", { bg: "#221f2b", panel: "#2a2734", raised: "#322e3f", ctl: "#3d3851", text: "#eeebff", muted: "#a7a5b2", accent: "#ffcc99", a: "#9a86fd", b: "#ffad5c", str: "#ffcc99", num: "#c4b8fe", warn: "#ffb870", bad: "#ff7a7a" }),
  // Light
  T("Sunlit Paper", "Light", { bg: "#eee8d5", panel: "#fdf6e3", raised: "#f5efdc", ctl: "#e9e2cb", text: "#073642", muted: "#586e75", accent: "#268bd2", a: "#2aa198", b: "#d33682", str: "#859900", num: "#6c71c4", warn: "#b58900", bad: "#dc322f", light: true }),
  T("Campfire Day", "Light", { bg: "#ebdbb2", panel: "#fbf1c7", raised: "#f2e5bc", ctl: "#e5d5ad", text: "#3c3836", muted: "#665c54", accent: "#af3a03", a: "#076678", b: "#9d0006", str: "#79740e", num: "#8f3f71", warn: "#b57614", bad: "#9d0006", light: true }),
  T("City Morning", "Light", { bg: "#d0d5e3", panel: "#e1e2e7", raised: "#e9e9ed", ctl: "#d5d6db", text: "#343b58", muted: "#565a6e", accent: "#2e7de9", a: "#007197", b: "#9854f1", str: "#587539", num: "#b15c00", warn: "#8c6c3e", bad: "#f52a65", light: true }),
  T("Material Day", "Light", { bg: "#eceff1", panel: "#fafafa", raised: "#f3f5f6", ctl: "#e4e8ea", text: "#37474f", muted: "#607d8b", accent: "#39adb5", a: "#6182b8", b: "#7c4dff", str: "#91b859", num: "#f76d47", warn: "#ffb62c", bad: "#e53935", light: true }),
  T("Octocat Day", "Light", { bg: "#eaeef2", panel: "#ffffff", raised: "#f6f8fa", ctl: "#eaeef2", text: "#1f2328", muted: "#59636e", accent: "#0969da", a: "#0550ae", b: "#cf222e", str: "#0a3069", num: "#8250df", warn: "#953800", bad: "#cf222e", light: true }),
  T("Two Tone Dawn", "Light", { bg: "#ede9e1", panel: "#faf8f5", raised: "#f3efe8", ctl: "#e7e1d6", text: "#2d2006", muted: "#6a5a3d", accent: "#063289", a: "#1659df", b: "#b29762", str: "#896724", num: "#063289", warn: "#b29762", bad: "#c0392b", light: true }),
  T("Lilac", "Light", { bg: "#e2dff6", panel: "#f2f1f8", raised: "#ebe9f5", ctl: "#dcd8f0", text: "#0c006b", muted: "#5c5891", accent: "#5c49e9", a: "#0094f0", b: "#e64100", str: "#00b368", num: "#7060eb", warn: "#e5b600", bad: "#e34e1c", light: true }),
  T("Eclipse Day", "Light", { bg: "#e8e8e8", panel: "#ffffff", raised: "#f5f5f5", ctl: "#e6e6e6", text: "#000000", muted: "#444444", accent: "#7f0055", a: "#2a00ff", b: "#7f0055", str: "#2a00ff", num: "#116644", warn: "#bb7700", bad: "#cc0000", light: true }),
  T("Pastel Pi", "Light", { bg: "#f6eef4", panel: "#ffffff", raised: "#fbf6fa", ctl: "#f1e6ef", text: "#3c3341", muted: "#7b6f80", accent: "#ff6fb5", a: "#6fc3ff", b: "#b98cff", str: "#4cc38a", num: "#ff9b5e", warn: "#e8a33d", bad: "#e5484d", light: true }),
  // Retro and terminal
  T("Blackout", "Retro and terminal", { bg: "#000000", panel: "#000000", raised: "#0a0a0a", ctl: "#161616", text: "#ffffff", muted: "#bbbbbb", accent: "#ffffff", a: "#ffffff", b: "#9a9a9a", str: "#ffffff", num: "#ffffff" }, { radius: 0 }),
  T("Blue Screen", "Retro and terminal", { bg: "#03158f", panel: "#051db5", raised: "#0a25c4", ctl: "#1733d4", text: "#ffffff", muted: "#c9d1ff", accent: "#ffffff", a: "#80cbc4", b: "#ffeb3b", str: "#ffeb3b", num: "#80cbc4" }, { radius: 0, font: "mono" }),
  T("Phosphor", "Retro and terminal", { bg: "#000000", panel: "#020a02", raised: "#041204", ctl: "#0a200a", text: "#41ff00", muted: "#2fbf00", accent: "#41ff00", a: "#41ff00", b: "#b6ff9e", str: "#b6ff9e", num: "#41ff00", warn: "#d8ff00", bad: "#ff5b3a" }, { radius: 0, font: "mono" }),
  T("Red Alert", "Retro and terminal", { bg: "#000000", panel: "#0a0000", raised: "#140303", ctl: "#250707", text: "#ff3b30", muted: "#c22a22", accent: "#ff3b30", a: "#ff3b30", b: "#ff9a8f", str: "#ff9a8f", num: "#ff3b30", warn: "#ff9500", bad: "#ffffff" }, { radius: 0, font: "mono" }),
  T("Ceefax", "Retro and terminal", { bg: "#000000", panel: "#000000", raised: "#0b0b14", ctl: "#16162a", text: "#ffffff", muted: "#00ffff", accent: "#ffff00", a: "#00ffff", b: "#ff00ff", str: "#00ff00", num: "#ffff00", warn: "#ffff00", bad: "#ff0000" }, { radius: 0, font: "mono" }),
  T("Pocket Console", "Retro and terminal", { bg: "#0f380f", panel: "#1d4a1d", raised: "#306230", ctl: "#3c7a3c", text: "#9bbc0f", muted: "#8bac0f", accent: "#9bbc0f", a: "#8bac0f", b: "#c4dc5a", str: "#c4dc5a", num: "#9bbc0f", warn: "#c4dc5a", bad: "#e0f8d0" }, { radius: 0, font: "mono", clipSat: 40 }),
  T("Arch Terminal", "Retro and terminal", { bg: "#0b0e11", panel: "#111519", raised: "#161b20", ctl: "#1f272e", text: "#e6eef4", muted: "#93a4b1", accent: "#1793d1", a: "#1793d1", b: "#e0e0e0", str: "#7fd1ff", num: "#1793d1" }, { font: "mono" }),
  T("Fruit Basket", "Retro and terminal", { bg: "#2a3137", panel: "#343c43", raised: "#3c454d", ctl: "#4a545d", text: "#e8eef2", muted: "#b2bec7", accent: "#ff9f1a", a: "#7ed957", b: "#ff6b6b", str: "#ffd166", num: "#7ed957", warn: "#ffd166" }),
  T("Pink Wave", "Retro and terminal", { bg: "#000000", panel: "#07020a", raised: "#120614", ctl: "#220b25", text: "#ffd6f0", muted: "#ff8fd0", accent: "#ff1493", a: "#ff1493", b: "#00e5ff", str: "#ff8fd0", num: "#00e5ff", warn: "#ffe066", bad: "#ff3355" }, { font: "mono" }),
  T("Pastry", "Retro and terminal", { bg: "#1b1b1b", panel: "#222222", raised: "#2a2a2a", ctl: "#363636", text: "#ffffff", muted: "#bdbdbd", accent: "#ffcc00", a: "#80cbc4", b: "#ff8a65", str: "#c3e88d", num: "#ffcc00" }),
];
