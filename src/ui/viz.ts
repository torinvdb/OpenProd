import { app } from "./app.ts";
import { button, h, icon, select } from "./dom.ts";
import { tc } from "./theme.ts";

// Note visuals: every note that sounds (clips, live code, keyboard, MIDI) lands here with its audio time.
// Track headers, mixer strips and playing clips flash on the beat, the keyboard lights the keys,
// and the visualizer draws a note river, a spectrum, a scope or orbiting rings.

export type VizNote = { track: string; pitch: number; vel: number; time: number; dur: number; hue: number; user?: boolean };
export type VizSettings = {
  mode: "river" | "spectrum" | "scope" | "orbit";
  color: "track" | "pitch" | "accent";
  glow: number; // 0..1
  speed: number; // river scroll, 0.5..2
  flash: boolean; // pulse headers and clips with the notes
  keysRiver: boolean; // note river above the on-screen keyboard
};

const KEY = "openprod-viz";
export const viz: VizSettings = Object.assign({ mode: "river", color: "track", glow: 0.6, speed: 1, flash: true, keysRiver: true }, (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } })());
export const saveViz = () => localStorage.setItem(KEY, JSON.stringify(viz));

const notes: VizNote[] = [];
const sounding = new Map<number, number>(); // pitch -> count, for lighting keys during playback
const listeners = new Set<(n: VizNote) => void>();
export const onVizNote = (f: (n: VizNote) => void) => { listeners.add(f); return () => listeners.delete(f); };
export const isSounding = (p: number) => (sounding.get(p) ?? 0) > 0;

const reduced = () => document.documentElement.dataset.motion === "reduce" || matchMedia("(prefers-reduced-motion: reduce)").matches;
const now = () => (app.ctx ? app.ctx.currentTime - ((app.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0) : 0);

export function pushNote(n: VizNote) {
  notes.push(n);
  if (notes.length > 600) notes.splice(0, notes.length - 600);
  const delay = Math.max(0, (n.time - now()) * 1000);
  setTimeout(() => {
    sounding.set(n.pitch, (sounding.get(n.pitch) ?? 0) + 1);
    for (const f of listeners) f(n);
    if (viz.flash && !reduced()) flash(n.track, n.vel);
    if (!n.user) setTimeout(() => { sounding.set(n.pitch, Math.max(0, (sounding.get(n.pitch) ?? 1) - 1)); for (const f of listeners) f(n); }, Math.max(60, Math.min(n.dur, 4) * 1000));
  }, delay);
}

// User notes end when the key is released.
export function endUserNote(pitch: number) {
  const n = [...notes].reverse().find((x) => x.user && x.pitch === pitch && x.dur > 100);
  if (n) n.dur = Math.max(0.05, now() - n.time);
  sounding.set(pitch, Math.max(0, (sounding.get(pitch) ?? 1) - 1));
  if (n) for (const f of listeners) f(n);
}

function flash(track: string, vel: number) {
  for (const el of document.querySelectorAll<HTMLElement>(`[data-track="${CSS.escape(track)}"]`)) {
    el.style.setProperty("--hit", String(0.35 + vel * 0.65));
    el.classList.remove("hit");
    void el.offsetWidth; // restart the animation
    el.classList.add("hit");
  }
}

export function attachEngine() {
  app.engine.onNote = (track, pitch, time, vel, dur) => {
    const t = app.project.tracks.find((x) => x.id === track);
    pushNote({ track, pitch, vel, time, dur, hue: t?.hue ?? 160 });
  };
}

export function noteColor(n: VizNote, alpha = 1) {
  if (viz.color === "pitch") return `hsla(${((n.pitch % 12) / 12) * 360} 85% 62% / ${alpha})`;
  if (viz.color === "accent") return withAlpha(tc("accent"), alpha);
  return `hsla(${n.hue} 80% 62% / ${alpha})`;
}
const withAlpha = (hex: string, a: number) => `${hex}${Math.round(a * 255).toString(16).padStart(2, "0")}`;

// ---------- drawing ----------

let analyser: AnalyserNode | null = null;
function getAnalyser() {
  if (!analyser && app.engine) {
    analyser = app.ctx.createAnalyser();
    analyser.fftSize = 2048;
    analyser.smoothingTimeConstant = 0.78;
    app.engine.master.out.connect(analyser);
  }
  return analyser;
}

// A note river lined up with a keyboard range: notes rise from the keys and scroll up.
export function drawRiver(g: CanvasRenderingContext2D, w: number, hh: number, lo: number, hi: number, whites: number, keyX?: (p: number) => [number, number]) {
  const t = now(), pxs = 90 * viz.speed;
  const BLACK = [1, 3, 6, 8, 10];
  const x = keyX ?? ((p: number): [number, number] => {
    let wi = 0;
    for (let q = lo; q < p; q++) if (!BLACK.includes(q % 12)) wi++;
    const ww = w / whites;
    return BLACK.includes(p % 12) ? [wi * ww - ww * 0.31, ww * 0.62] : [wi * ww, ww];
  });
  g.shadowBlur = reduced() ? 0 : 14 * viz.glow;
  for (const n of notes) {
    if (n.pitch < lo || n.pitch > hi || n.time > t) continue;
    const end = n.user && n.dur > 100 ? t : n.time + n.dur;
    const y1 = hh - (t - n.time) * pxs, y0 = hh - (t - Math.min(end, t)) * pxs;
    if (y1 > hh || y0 < -20 && y1 < -20) continue;
    const [nx, nw] = x(n.pitch);
    g.fillStyle = noteColor(n, 0.35 + n.vel * 0.6);
    g.shadowColor = noteColor(n, 1);
    const r = Math.min(5, nw / 3);
    g.beginPath();
    g.roundRect(nx + 1, Math.min(y0, y1) - 1, nw - 2, Math.max(4, Math.abs(y0 - y1)), r);
    g.fill();
  }
  g.shadowBlur = 0;
}

function drawSpectrum(g: CanvasRenderingContext2D, w: number, hh: number) {
  const a = getAnalyser(); if (!a) return;
  const d = new Uint8Array(a.frequencyBinCount); a.getByteFrequencyData(d);
  const bars = Math.min(96, Math.floor(w / 9)), sr = app.ctx.sampleRate;
  g.shadowBlur = reduced() ? 0 : 18 * viz.glow;
  for (let b = 0; b < bars; b++) {
    const f0 = 30 * Math.pow(16000 / 30, b / bars), f1 = 30 * Math.pow(16000 / 30, (b + 1) / bars);
    const i0 = Math.floor((f0 / sr) * a.fftSize), i1 = Math.max(i0 + 1, Math.floor((f1 / sr) * a.fftSize));
    let m = 0; for (let i = i0; i < i1; i++) m = Math.max(m, d[i]);
    const v = (m / 255) ** 1.6, bw = w / bars;
    const col = viz.color === "accent" ? tc("accent") : `hsl(${viz.color === "pitch" ? (b / bars) * 300 : 160 + (b / bars) * 160} 85% 60%)`;
    g.fillStyle = col; g.shadowColor = col;
    g.fillRect(b * bw + 1, hh - v * hh * 0.92, bw - 2, v * hh * 0.92);
  }
  g.shadowBlur = 0;
}

function drawScope(g: CanvasRenderingContext2D, w: number, hh: number) {
  const a = getAnalyser(); if (!a) return;
  const d = new Float32Array(a.fftSize); a.getFloatTimeDomainData(d);
  // Start on a rising zero crossing so the wave stands still.
  let s = 0; for (let i = 1; i < d.length / 2; i++) if (d[i - 1] < 0 && d[i] >= 0) { s = i; break; }
  g.lineWidth = 2; g.strokeStyle = tc("accent"); g.shadowColor = tc("accent"); g.shadowBlur = reduced() ? 0 : 16 * viz.glow;
  g.beginPath();
  const n = d.length / 2;
  for (let i = 0; i < n; i++) { const x = (i / n) * w, y = hh / 2 - d[s + i] * hh * 0.45; i ? g.lineTo(x, y) : g.moveTo(x, y); }
  g.stroke(); g.shadowBlur = 0;
}

function drawOrbit(g: CanvasRenderingContext2D, w: number, hh: number) {
  // Notes ripple out from the center of a record, one ring per note, by pitch angle.
  const t = now(), cx = w / 2, cy = hh / 2, R = Math.min(w, hh) * 0.46;
  g.strokeStyle = tc("line2"); g.globalAlpha = 0.35;
  for (let k = 1; k <= 6; k++) { g.beginPath(); g.arc(cx, cy, (R * k) / 6, 0, Math.PI * 2); g.stroke(); }
  g.globalAlpha = 1;
  g.shadowBlur = reduced() ? 0 : 16 * viz.glow;
  for (const n of notes) {
    const age = t - n.time;
    if (age < 0 || age > 2.5) continue;
    const ang = ((n.pitch % 12) / 12) * Math.PI * 2 - Math.PI / 2 + Math.floor(n.pitch / 12) * 0.12;
    const r = R * (0.18 + age / 2.5 * 0.82);
    const a = (1 - age / 2.5) * (0.4 + n.vel * 0.6);
    g.fillStyle = noteColor(n, a); g.shadowColor = noteColor(n, 1);
    g.beginPath(); g.arc(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r, 3 + n.vel * 8 * (1 - age / 2.5), 0, Math.PI * 2); g.fill();
  }
  g.shadowBlur = 0;
}

export function vizCanvas(cls = "viz-canvas", mode?: VizSettings["mode"]): HTMLCanvasElement {
  const c = h("canvas", { class: cls }) as HTMLCanvasElement;
  const draw = () => {
    if (!c.isConnected) return;
    const dpr = devicePixelRatio || 1, w = c.clientWidth, hh = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr); }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    const m = mode ?? viz.mode;
    if (m === "river") drawRiver(g, w, hh, 24, 96, 42);
    else if (m === "spectrum") drawSpectrum(g, w, hh);
    else if (m === "scope") drawScope(g, w, hh);
    else drawOrbit(g, w, hh);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return c;
}

// Full-screen visualizer with its settings.
export function vizPanel(close: () => void): HTMLElement {
  const set = <K extends keyof VizSettings>(k: K, v: VizSettings[K]) => { viz[k] = v; saveViz(); app.render(); };
  return h("div", { class: "viz-panel" },
    vizCanvas("viz-full"),
    h("div", { class: "viz-bar" },
      h("strong", null, "Visualizer"),
      ...(["river", "spectrum", "scope", "orbit"] as const).map((m) => button(m === "river" ? "Note river" : m[0].toUpperCase() + m.slice(1), () => set("mode", m), { class: `xs ${viz.mode === m ? "on" : ""}` })),
      h("span", { class: "dim xs" }, "Color"),
      select(viz.color, [["track", "Track colors"], ["pitch", "By note"], ["accent", "Accent"]], (v) => set("color", v), "xs"),
      h("label", { class: "xs row" }, "Glow", h("input", { type: "range", min: 0, max: 1, step: 0.05, value: viz.glow, oninput: (e: Event) => { viz.glow = Number((e.target as HTMLInputElement).value); saveViz(); } })),
      h("label", { class: "xs row" }, "Speed", h("input", { type: "range", min: 0.4, max: 2.5, step: 0.05, value: viz.speed, oninput: (e: Event) => { viz.speed = Number((e.target as HTMLInputElement).value); saveViz(); } })),
      button("Flash on notes", () => set("flash", !viz.flash), { class: `xs ${viz.flash ? "on" : ""}`, title: "Pulse track headers, clips and mixer strips with their notes" }),
      button("River on keys", () => set("keysRiver", !viz.keysRiver), { class: `xs ${viz.keysRiver ? "on" : ""}`, title: "Show rising notes above the on-screen keyboard" }),
      h("span", { class: "grow" }),
      button(icon("x"), close, { class: "xs ghost", title: "Close (Esc)" })));
}
