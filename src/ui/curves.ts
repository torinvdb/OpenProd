import { app } from "./app.ts";
import { h } from "./dom.ts";
import { tc } from "./theme.ts";
import type { SynthParams, Track } from "../core/project.ts";

// Pictures of what an effect does, drawn from its settings. Points on them can be dragged.
type P = Record<string, number>;
const LO = 20, HI = 20000;
const fx = (f: number, w: number) => (Math.log(f / LO) / Math.log(HI / LO)) * w;
const xf = (x: number, w: number) => LO * Math.pow(HI / LO, Math.min(1, Math.max(0, x / w)));

function canvas(w: number, hh: number, label: string, paint: (g: CanvasRenderingContext2D, w: number, h: number) => void, live = false) {
  const el = h("canvas", { class: "curve-cv", style: `width:${w}px;height:${hh}px`, role: "img", "aria-label": label });
  const draw = () => {
    const dpr = devicePixelRatio || 1;
    el.width = w * dpr; el.height = hh * dpr;
    const g = el.getContext("2d")!;
    g.scale(dpr, dpr);
    paint(g, w, hh);
  };
  if (live) { let last = 0; const tick = (t: number) => { if (!el.isConnected) return; requestAnimationFrame(tick); if (t - last < 40) return; last = t; draw(); }; requestAnimationFrame(tick); }
  requestAnimationFrame(draw);
  return { el, draw };
}

// Magnitude in dB of a biquad, from the Web Audio formulas, so the picture matches the sound.
function mag(type: string, f0: number, f: number, gain: number, q: number, sr = 48000): number {
  const w0 = (2 * Math.PI * f0) / sr, A = Math.pow(10, gain / 40), c = Math.cos(w0), s = Math.sin(w0);
  let b0 = 1, b1 = 0, b2 = 0, a0 = 1, a1 = 0, a2 = 0;
  const al = type === "peaking" || type === "bandpass" ? s / (2 * q) : s / (2 * Math.pow(10, q / 20)), sh = (s / 2) * Math.SQRT2 * 2 * Math.sqrt(A);
  if (type === "peaking") { b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A; }
  else if (type === "lowshelf") { b0 = A * (A + 1 - (A - 1) * c + sh); b1 = 2 * A * (A - 1 - (A + 1) * c); b2 = A * (A + 1 - (A - 1) * c - sh); a0 = A + 1 + (A - 1) * c + sh; a1 = -2 * (A - 1 + (A + 1) * c); a2 = A + 1 + (A - 1) * c - sh; }
  else if (type === "highshelf") { b0 = A * (A + 1 + (A - 1) * c + sh); b1 = -2 * A * (A - 1 + (A + 1) * c); b2 = A * (A + 1 + (A - 1) * c - sh); a0 = A + 1 - (A - 1) * c + sh; a1 = 2 * (A - 1 - (A + 1) * c); a2 = A + 1 - (A - 1) * c - sh; }
  else if (type === "bandpass") { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else if (type === "highpass") { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  else { b0 = (1 - c) / 2; b1 = 1 - c; b2 = b0; a0 = 1 + al; a1 = -2 * c; a2 = 1 - al; }
  const w = (2 * Math.PI * f) / sr, c1 = Math.cos(w), c2 = Math.cos(2 * w), s1 = Math.sin(w), s2 = Math.sin(2 * w);
  const n = (b0 + b1 * c1 + b2 * c2) ** 2 + (b1 * s1 + b2 * s2) ** 2, d = (a0 + a1 * c1 + a2 * c2) ** 2 + (a1 * s1 + a2 * s2) ** 2;
  return 10 * Math.log10(Math.max(1e-9, n / d));
}
export const eqDb = (p: P, f: number) => mag("highpass", p.lowCut, f, 0, 1) + mag("lowshelf", p.lowFreq, f, p.low, 1) + mag("peaking", p.midFreq, f, p.mid, p.midQ) + mag("peaking", p.mid2Freq, f, p.mid2, p.mid2Q) + mag("highshelf", p.highFreq, f, p.high, 1) + mag("lowpass", p.highCut, f, 0, 1);

function gridLines(g: CanvasRenderingContext2D, w: number, hh: number) {
  g.fillStyle = tc("bg0"); g.fillRect(0, 0, w, hh);
  g.font = "9.5px sans-serif";
  for (const [f, l] of [[50, "50"], [100, "100"], [200, "200"], [500, "500"], [1000, "1k"], [2000, "2k"], [5000, "5k"], [10000, "10k"]] as const) {
    const x = fx(f, w);
    g.fillStyle = tc("text"); g.globalAlpha = 0.08; g.fillRect(x, 0, 1, hh); g.globalAlpha = 0.55; g.fillText(l, x + 3, hh - 4);
  }
  g.globalAlpha = 1;
}

const BANDS: [string, string, string?][] = [["low", "lowFreq"], ["mid", "midFreq", "midQ"], ["mid2", "mid2Freq", "mid2Q"], ["high", "highFreq"]];
// The EQ: drag a point to boost or cut, scroll on it to make it wider or narrower. The live spectrum sits behind.
export function eqCurve(t: Track, p: P, set: (k: string, v: number) => void) {
  const W = 380, H = 168, R = 18, y = (db: number) => H / 2 - (db / R) * (H / 2 - 10);
  let bins: Uint8Array<ArrayBuffer> | null = null, hot = -1;
  const pts = () => [{ x: fx(p.lowCut, W), y: y(0), k: "lowCut" }, ...BANDS.map(([g, f]) => ({ x: fx(p[f], W), y: y(p[g]), k: g })), { x: fx(p.highCut, W), y: y(0), k: "highCut" }];
  const c = canvas(W, H, "EQ curve", (g) => {
    gridLines(g, W, H);
    const an = app.engine.channels.get(t.id)?.meter;
    if (an && app.engine.playing) {
      bins ??= new Uint8Array(an.frequencyBinCount);
      an.getByteFrequencyData(bins);
      g.fillStyle = tc("deckA"); g.globalAlpha = 0.22; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 3) { const b = (xf(x, W) / (app.ctx.sampleRate / 2)) * bins.length, i = Math.floor(b), v = (bins[i] ?? 0) + ((bins[i + 1] ?? 0) - (bins[i] ?? 0)) * (b - i); g.lineTo(x, H - (v / 255) * H * 0.85); }
      g.lineTo(W, H); g.fill(); g.globalAlpha = 1;
    }
    g.beginPath();
    for (let x = 0; x <= W; x += 2) g.lineTo(x, y(Math.max(-40, eqDb(p, xf(x, W)))));
    g.strokeStyle = tc("accent"); g.lineWidth = 2; g.stroke();
    g.lineTo(W, y(0)); g.lineTo(0, y(0)); g.fillStyle = tc("accent"); g.globalAlpha = 0.12; g.fill(); g.globalAlpha = 1;
    pts().forEach((q, i) => { g.beginPath(); g.arc(Math.min(W - 7, Math.max(7, q.x)), q.y, i === hot ? 7 : 5.5, 0, 7); g.fillStyle = i === 0 || i === 5 ? tc("muted") : tc("accent"); g.fill(); g.strokeStyle = tc("bg0"); g.lineWidth = 2; g.stroke(); });
  }, true);
  const near = (e: MouseEvent) => { const r = c.el.getBoundingClientRect(), k = W / r.width, x = (e.clientX - r.left) * k, yy = (e.clientY - r.top) * k; let best = -1, d = 22; pts().forEach((q, i) => { const v = Math.hypot(Math.min(W - 7, Math.max(7, q.x)) - x, q.y - yy); if (v < d) { d = v; best = i; } }); return best; };
  c.el.addEventListener("pointermove", (e) => { if (!e.buttons) { hot = near(e); c.el.style.cursor = hot >= 0 ? "grab" : "default"; } });
  c.el.addEventListener("pointerdown", (e) => {
    const i = (hot = near(e));
    if (i < 0) return;
    app.checkpoint();
    c.el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const r = c.el.getBoundingClientRect(), k = W / r.width, f = xf((ev.clientX - r.left) * k, W), db = Math.min(R, Math.max(-R, ((H / 2 - (ev.clientY - r.top) * k) / (H / 2 - 10)) * R));
      const lim = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
      if (i === 0) set("lowCut", lim(f, 20, 1000)); else if (i === 5) set("highCut", lim(f, 1000, 20000));
      else { const [g, q] = BANDS[i - 1], range: [number, number] = [[30, 1000], [100, 8000], [300, 16000], [1000, 16000]][i - 1] as [number, number]; set(q, lim(f, ...range)); set(g, Math.abs(db) < 0.4 ? 0 : db); }
    };
    c.el.addEventListener("pointermove", move);
    c.el.addEventListener("pointerup", () => c.el.removeEventListener("pointermove", move), { once: true });
  });
  c.el.addEventListener("dblclick", (e) => { const i = near(e); if (i === 0) set("lowCut", 20); else if (i === 5) set("highCut", 20000); else if (i > 0) set(BANDS[i - 1][0], 0); });
  c.el.addEventListener("wheel", (e) => { const b = BANDS[near(e) - 1]; if (!b?.[2]) return; e.preventDefault(); set(b[2], Math.min(12, Math.max(0.2, p[b[2]] * (e.deltaY < 0 ? 1.15 : 0.87)))); }, { passive: false });
  return c;
}

export function compCurve(type: "comp" | "limiter", p: P, gr: () => number) {
  const W = 150, H = 130, S = W - 22;
  return canvas(W, H, "Level in against level out, and how much is being turned down", (g) => {
    g.fillStyle = tc("bg0"); g.fillRect(0, 0, W, H);
    const x = (d: number) => ((d + 60) / 60) * S, y = (d: number) => H - ((d + 60) / 60) * H;
    g.strokeStyle = tc("text"); g.globalAlpha = 0.15; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H); g.lineTo(S, 0); g.stroke(); g.globalAlpha = 1;
    const th = type === "comp" ? p.threshold : p.ceiling, ratio = type === "comp" ? p.ratio : 100, up = type === "comp" ? p.makeup : 0, push = type === "comp" ? 0 : p.drive;
    g.beginPath();
    for (let d = -60; d <= 0; d += 1) { const i = d + push, o = i <= th ? i : th + (i - th) / ratio; g.lineTo(x(d), y(Math.min(0, o + up))); }
    g.strokeStyle = tc("accent"); g.lineWidth = 2; g.stroke();
    const k = Math.min(1, -gr() / 20);
    g.fillStyle = tc("bg3"); g.fillRect(W - 14, 0, 10, H); g.fillStyle = tc("warn"); g.fillRect(W - 14, 0, 10, H * k);
  }, true);
}

export function filterCurve(p: P, set: (k: string, v: number) => void) {
  const W = 220, H = 110;
  const c = canvas(W, H, "Filter curve", (g) => {
    gridLines(g, W, H);
    const type = ["lowpass", "highpass", "bandpass"][Math.round(p.mode)] ?? "lowpass";
    g.beginPath();
    for (let x = 0; x <= W; x += 2) g.lineTo(x, H * 0.4 - (Math.max(-36, mag(type, p.freq, xf(x, W), 0, p.q)) / 24) * H * 0.4);
    g.strokeStyle = tc("accent"); g.lineWidth = 2; g.stroke();
    g.lineTo(W, H); g.lineTo(0, H); g.globalAlpha = 0.12; g.fillStyle = tc("accent"); g.fill(); g.globalAlpha = 1;
  });
  const go = (e: PointerEvent) => { const r = c.el.getBoundingClientRect(); set("freq", Math.min(18000, Math.max(30, xf(e.clientX - r.left, r.width)))); set("q", 0.1 * Math.pow(200, Math.min(1, Math.max(0, 1 - (e.clientY - r.top) / r.height)))); };
  c.el.style.cursor = "crosshair";
  c.el.addEventListener("pointerdown", (e) => { app.checkpoint(); c.el.setPointerCapture(e.pointerId); go(e); c.el.addEventListener("pointermove", go); c.el.addEventListener("pointerup", () => c.el.removeEventListener("pointermove", go), { once: true }); });
  return c;
}

// The synth pictures repaint while a knob next to them moves.
const watch = (c: { el: HTMLCanvasElement; draw: () => void }) => { requestAnimationFrame(() => { const box = c.el.closest(".kgroup"); for (const e of ["pointermove", "wheel", "keydown", "change", "dblclick"]) box?.addEventListener(e, () => requestAnimationFrame(c.draw)); }); return c.el; };

export function filterShape(p: SynthParams, big = false) {
  return watch(canvas(big ? 320 : 120, big ? 130 : 52, "Filter curve", (g, w, hh) => {
    g.fillStyle = tc("bg0"); g.fillRect(0, 0, w, hh);
    g.beginPath();
    for (let x = 0; x <= w; x += 2) g.lineTo(x, hh * 0.42 - (Math.max(-40, mag(p.filter, p.cutoff, xf(x, w), 0, p.res)) / 28) * hh * 0.42);
    g.strokeStyle = tc("accent"); g.lineWidth = 2; g.stroke(); g.lineTo(w, hh); g.lineTo(0, hh); g.globalAlpha = 0.14; g.fillStyle = tc("accent"); g.fill();
  }));
}

export function ampShape(p: SynthParams, a: "a" | "fa", d: "d" | "fd", s: "s" | "fs", r: "r" | "fr", big = false) {
  return watch(canvas(big ? 320 : 120, big ? 130 : 52, "Envelope shape", (g, w, hh) => {
    g.fillStyle = tc("bg0"); g.fillRect(0, 0, w, hh);
    const t = (v: number) => 5 + Math.sqrt(Math.min(4, v)) * (w / 7), y = (v: number) => hh - 4 - v * (hh - 10);
    const x1 = t(p[a]), x2 = x1 + t(p[d]), x3 = Math.max(x2 + 12, w - t(p[r]) - 3);
    g.beginPath(); g.moveTo(2, y(0)); g.lineTo(x1, y(1)); g.quadraticCurveTo(x1 + (x2 - x1) * 0.3, y(p[s]), x2, y(p[s])); g.lineTo(x3, y(p[s])); g.quadraticCurveTo(x3 + (w - x3) * 0.3, y(0), w - 2, y(0));
    g.strokeStyle = tc("accent"); g.lineWidth = 2; g.stroke(); g.lineTo(2, y(0)); g.globalAlpha = 0.14; g.fillStyle = tc("accent"); g.fill();
  }));
}
