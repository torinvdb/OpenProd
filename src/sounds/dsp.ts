// Small DSP kit shared by the OpenProd Factory sounds. Everything is deterministic:
// the same arguments always give the same samples.
import type { Rendered } from "./factory.ts";

// ---------- small DSP kit ----------

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const TAU = Math.PI * 2;
export const buf = (sr: number, sec: number) => new Float32Array(Math.ceil(sr * sec));
export const expEnv = (t: number, tau: number) => Math.exp(-t / tau);

// RBJ biquad, processed in place.
export function biquad(x: Float32Array, sr: number, type: "lp" | "hp" | "bp" | "peak", f: number | ((i: number) => number), q = 0.707, gainDb = 0) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0, lastF = -1;
  const A = Math.pow(10, gainDb / 40);
  for (let i = 0; i < x.length; i++) {
    const fi = typeof f === "number" ? f : f(i);
    if (fi !== lastF) {
      lastF = fi;
      const w = (TAU * Math.min(fi, sr * 0.45)) / sr, cw = Math.cos(w), al = Math.sin(w) / (2 * q);
      let a0 = 1;
      if (type === "lp") { b0 = (1 - cw) / 2; b1 = 1 - cw; b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
      else if (type === "hp") { b0 = (1 + cw) / 2; b1 = -(1 + cw); b2 = b0; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
      else if (type === "bp") { b0 = al; b1 = 0; b2 = -al; a0 = 1 + al; a1 = -2 * cw; a2 = 1 - al; }
      else { b0 = 1 + al * A; b1 = -2 * cw; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * cw; a2 = 1 - al / A; }
      b0 /= a0; b1 /= a0; b2 /= a0; a1 /= a0; a2 /= a0;
    }
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y;
    x[i] = y;
  }
  return x;
}

export function noise(n: number, seed: number) {
  const r = rng(seed), x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = r() * 2 - 1;
  return x;
}

export function normalize(x: Float32Array, peak = 0.89) {
  let m = 0;
  for (const v of x) m = Math.max(m, Math.abs(v));
  if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m;
  // Short fade out so nothing clicks at the end.
  const f = Math.min(x.length, 256);
  for (let i = 0; i < f; i++) x[x.length - 1 - i] *= i / f;
  return x;
}

export const mono = (x: Float32Array, sr: number): Rendered => ({ ch: [normalize(x)], sr });

// Pitch-swept sine, the base of most electronic kicks and toms.
export function sweep(sr: number, sec: number, f0: number, f1: number, pTau: number, aTau: number, drive = 1) {
  const x = buf(sr, sec);
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    const f = f1 + (f0 - f1) * expEnv(t, pTau);
    ph += (TAU * f) / sr;
    x[i] = Math.tanh(Math.sin(ph) * drive) * expEnv(t, aTau);
  }
  return x;
}

// Six square waves at inharmonic ratios, the classic metallic source for analog hats and cymbals.
// The edges are rounded over one sample (polyBLEP), so nothing folds back as hiss.
export function metal(sr: number, sec: number, base: number, seed: number) {
  const ratios = [2, 3, 4.16, 5.43, 6.79, 8.21];
  const x = buf(sr, sec), r = rng(seed);
  for (const ratio of ratios) {
    const dt = (base * ratio) / sr;
    const edge = (p: number) => { if (p < dt) { const u = p / dt; return u + u - u * u - 1; } if (p > 1 - dt) { const u = (p - 1) / dt; return u * u + u + u + 1; } return 0; };
    let ph = r();
    for (let i = 0; i < x.length; i++) {
      ph = (ph + dt) % 1;
      x[i] += ((ph < 0.5 ? 1 : -1) + edge(ph) - edge((ph + 0.5) % 1)) / ratios.length;
    }
  }
  return x;
}

// A value read off a curve given as [frequency, value] points, straight between them on a log scale.
function onCurve(c: [number, number][], f: number) {
  let k = 0;
  while (k < c.length - 2 && f > c[k + 1][0]) k++;
  const [f0, v0] = c[k], [f1, v1] = c[k + 1];
  return v0 + (v1 - v0) * Math.min(1, Math.max(0, Math.log(f / f0) / Math.log(f1 / f0)));
}

export type Bronze = {
  sec: number;
  modes: number; // how many tones ring, spread evenly from `lo` to `hi` Hz as they are on a real plate
  lo: number; hi: number;
  level: [number, number][]; // Hz, dB per octave
  tau: [number, number][]; // Hz, seconds to fall by 1/e
  bloom?: number; // seconds the top takes to build up after the hit
  stick?: number; // loudness of the stick against the metal
  seed: number;
};

// A cymbal: hundreds of tones that ring and die at their own rate, highs first. Every tone leans
// to a side of its own, so it is wide and still whole in mono.
export function bronze(sr: number, o: Bronze): [Float32Array, Float32Array] {
  const L = buf(sr, o.sec), R = buf(sr, o.sec), r = rng(o.seed), B = 32;
  const step = (o.hi - o.lo) / o.modes;
  for (let m = 0; m < o.modes; m++) {
    const f = o.lo + (m + r()) * step;
    if (f > sr * 0.45) break;
    const tau = onCurve(o.tau, f) * (0.7 + 0.6 * r());
    // An octave holds more tones the higher it is, so each one has to be quieter.
    const amp = Math.pow(10, onCurve(o.level, f) / 20) * Math.sqrt(step / f) * (0.35 + 1.3 * r());
    const rise = 0.0004 + (o.bloom ?? 0) * Math.min(1, f / 8000);
    const side = r() * TAU, l = Math.cos(side) * amp, q = Math.sin(side) * amp;
    const w = (TAU * f) / sr, cw = Math.cos(w), sw = Math.sin(w), start = r() * TAU;
    let c = Math.cos(start), s = Math.sin(start), e0 = 0;
    const end = Math.min(L.length, Math.ceil(tau * 6.5 * sr));
    for (let i = 0; i < end; i += B) {
      const t = (i + B) / sr, e1 = i + B < end ? expEnv(t, tau) * (1 - expEnv(t, rise)) : 0, d = (e1 - e0) / B;
      for (let k = i, n = Math.min(end, i + B); k < n; k++) {
        e0 += d;
        const v = s * e0;
        L[k] += v * l; R[k] += v * q;
        const c2 = c * cw - s * sw;
        s = s * cw + c * sw; c = c2;
      }
      e0 = e1;
    }
  }
  if (o.stick) {
    const tick = noise(Math.floor(sr * 0.03), o.seed + 1);
    biquad(tick, sr, "hp", 3000, 0.7);
    for (let i = 0; i < tick.length; i++) tick[i] *= expEnv(i / sr, 0.004);
    addInto(L, tick, o.stick); addInto(R, tick, o.stick);
  }
  // Let the end fade out instead of stopping.
  const fade = Math.floor(L.length * 0.25);
  for (let i = 0; i < fade; i++) { const g = i / fade, k = L.length - 1 - i; L[k] *= g; R[k] *= g; }
  return [L, R];
}

export function addInto(dst: Float32Array, src: Float32Array, gain = 1, offset = 0) {
  for (let i = 0; i < src.length && i + offset < dst.length; i++) dst[i + offset] += src[i] * gain;
  return dst;
}

export function crush(x: Float32Array, bits: number, hold: number) {
  const q = Math.pow(2, bits - 1);
  let last = 0;
  for (let i = 0; i < x.length; i++) {
    if (i % hold === 0) last = Math.round(x[i] * q) / q;
    x[i] = last;
  }
  return x;
}

export function stereoize(x: Float32Array, sr: number, ms = 11): Rendered {
  normalize(x);
  const d = Math.floor((sr * ms) / 1000), r = new Float32Array(x.length);
  for (let i = d; i < x.length; i++) r[i] = x[i - d];
  for (let i = 0; i < d; i++) r[i] = 0;
  return { ch: [x, r], sr };
}


// Karplus-Strong plucked string.
export function pluck(sr: number, f: number, sec: number, bright: number, decay: number, seed: number) {
  const x = buf(sr, sec);
  const period = sr / f, n = Math.max(2, Math.floor(period)), frac = period - n;
  const line = noise(n + 2, seed);
  biquad(line, sr, "lp", 1500 + bright * 9000);
  let idx = 0, last = 0;
  const loss = Math.pow(0.5, 1 / (f * decay));
  for (let i = 0; i < x.length; i++) {
    const a = line[idx], b = line[(idx + 1) % n];
    const v = (a * (1 - frac) + b * frac);
    const y = loss * (0.5 * (v + last));
    last = v;
    line[idx] = y;
    idx = (idx + 1) % n;
    x[i] = v;
  }
  return x;
}

// Plucked string family. A string loop (Karplus-Strong with an allpass for exact tuning),
// excited by a filtered noise burst with a pick-position comb, plus extra courses (a second
// string in unison or an octave up), body resonances and a pick or finger click.
// Layer 0 is a soft touch, layer 1 a hard one.
export type StringOpts = {
  t60: (f: number) => number; // seconds for the fundamental to fall 60 dB
  loss: [number, number]; // loop low-pass weight, soft and hard: higher is darker
  pick: number; // pick position as a fraction of the string
  excite: [(f: number) => number, (f: number) => number]; // burst low-pass in Hz, soft and hard
  courses: [number, number][]; // extra strings: [cents from the note, gain]
  body: [number, number, number][]; // peaking filters: [Hz, Q, dB]
  bright?: [number, number]; // dB at 3.2 kHz, soft and hard
  click: [number, number]; // attack noise level, soft and hard
  clickHz: [number, number];
  lowCut?: number;
};

export function plucked(sr: number, f: number, sec: number, layer: number, seed: number, o: StringOpts) {
  const x = buf(sr, sec);
  const hard = layer > 0 ? 1 : 0;
  const t60 = o.t60(f), b = o.loss[hard];
  const string = (fq: number, s: number, gain: number) => {
    const period = sr / fq - b; // the loop filter adds b samples of delay
    const n = Math.floor(period), frac = period - n;
    if (n < 2) return;
    const r = rng(s);
    const ex = new Float32Array(n);
    for (let i = 0; i < n; i++) ex[i] = r() * 2 - 1;
    biquad(ex, sr, "lp", o.excite[hard](fq), 0.6);
    const pos = Math.max(1, Math.round(n * o.pick));
    const shaped = new Float32Array(n);
    for (let i = 0; i < n; i++) shaped[i] = ex[i] - ex[(i - pos + n) % n];
    let mean = 0;
    for (const v of shaped) mean += v / n;
    const line = new Float32Array(n + 2);
    for (let i = 0; i < n; i++) line[i] = shaped[i] - mean;
    const g = Math.pow(10, -3 / (t60 * fq));
    let idx = 0, last = 0, ap = 0, apIn = 0;
    const c = (1 - frac) / (1 + frac);
    for (let i = 0; i < x.length; i++) {
      const v = line[idx];
      const lp = (1 - b) * v + b * last;
      last = v;
      const y = c * lp + apIn - c * ap;
      apIn = lp; ap = y;
      line[idx] = g * y;
      idx = (idx + 1) % n;
      x[i] += v * gain;
    }
  };
  string(f, seed, 1);
  o.courses.forEach(([cents, gain], k) => { if (f * Math.pow(2, cents / 1200) < sr * 0.4) string(f * Math.pow(2, cents / 1200), seed + 7 * (k + 1), gain); });
  for (const [hz, q, db] of o.body) biquad(x, sr, "peak", hz, q, db);
  if (o.bright) biquad(x, sr, "peak", 3200, 1.4, o.bright[hard]);
  biquad(x, sr, "hp", o.lowCut ?? 70, 0.7);
  const click = noise(Math.floor(sr * 0.012), seed + 11);
  biquad(click, sr, "bp", o.clickHz[hard], 0.9);
  for (let i = 0; i < click.length; i++) click[i] *= expEnv(i / sr, hard ? 0.0025 : 0.004);
  const fade = Math.floor(sr * 0.0015);
  for (let i = 0; i < fade && i < x.length; i++) x[i] *= i / fade;
  let peak = 0;
  for (let i = 0; i < Math.min(x.length, sr * 0.1); i++) peak = Math.max(peak, Math.abs(x[i]));
  return addInto(x, click, peak * o.click[hard]);
}

export const STEEL: StringOpts = {
  t60: (f) => Math.max(3.5, Math.min(12, 11 - 1.9 * Math.log2(f / 82.4))),
  loss: [0.26, 0.18], pick: 1 / 7,
  excite: [(f) => Math.min(3200, 700 + f * 5), (f) => Math.min(9000, 1800 + f * 14)],
  courses: [[1.6, 0.28]],
  body: [[102, 3.5, 7], [205, 2.5, 5], [410, 2, 2.5], [1500, 1, -3]],
  bright: [-1, 3], click: [0.18, 0.35], clickHz: [1600, 3800],
};

// Steel-string acoustic guitar: spruce top, air cavity near 100 Hz, plates near 200 and 400 Hz.
export const steelString = (sr: number, f: number, sec: number, layer: number, seed: number) => plucked(sr, f, sec, layer, seed, STEEL);

export function fmVoice(sr: number, f: number, sec: number, ratio: number, index: number, iTau: number, aTau: number, attack = 0.002) {
  const x = buf(sr, sec);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    const mod = Math.sin(TAU * f * ratio * t) * index * expEnv(t, iTau);
    x[i] = Math.sin(TAU * f * t + mod) * expEnv(t, aTau) * Math.min(1, t / attack);
  }
  return x;
}

export function additive(sr: number, f: number, sec: number, partials: [number, number, number][], attack: number) {
  // partials: [ratio, amplitude, decay seconds]
  const x = buf(sr, sec);
  for (const [r, a, tau] of partials) {
    if (f * r > sr * 0.45) continue;
    const w = (TAU * f * r) / sr;
    for (let i = 0; i < x.length; i++) x[i] += Math.sin(w * i) * a * expEnv(i / sr, tau);
  }
  for (let i = 0; i < Math.min(x.length, attack * sr); i++) x[i] *= i / (attack * sr);
  return x;
}

export function sawStack(sr: number, f: number, sec: number, voices: number, detune: number, seed: number) {
  const x = buf(sr, sec), r = rng(seed);
  for (let v = 0; v < voices; v++) {
    const fv = f * Math.pow(2, ((v - (voices - 1) / 2) * detune) / 1200);
    let ph = r();
    for (let i = 0; i < x.length; i++) {
      ph += fv / sr;
      if (ph >= 1) ph -= 1;
      x[i] += (2 * ph - 1) / voices;
    }
  }
  return x;
}

export function shape(x: Float32Array, sr: number, a: number, rel: number) {
  const n = x.length, r = Math.floor(rel * sr);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    x[i] *= Math.min(1, t / a) * (i > n - r ? (n - i) / r : 1);
  }
  return x;
}

