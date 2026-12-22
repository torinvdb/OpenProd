// Pitch detection (YIN) and pitch correction for one voice at a time (pitch-synchronous overlap-add).
import { SCALES } from "./scales.ts";

export type PitchTrack = { hop: number; f0: Float32Array }; // Hz per hop, 0 where there is no clear note

const LO = 65, HI = 1000; // Hz

export function detect(x: Float32Array, sampleRate: number): PitchTrack {
  // Work at about 12 kHz: plenty for a voice, and far less to add up.
  const dec = Math.max(1, Math.floor(sampleRate / 12000)), sr = sampleRate / dec;
  const d = new Float32Array(Math.floor(x.length / dec));
  for (let i = 0; i < d.length; i++) { let s = 0; for (let k = 0; k < dec; k++) s += x[i * dec + k]; d[i] = s / dec; }
  const maxLag = Math.ceil(sr / LO), minLag = Math.floor(sr / HI), win = maxLag, step = Math.round(sr * 0.005);
  const frames = Math.max(1, Math.ceil(d.length / step)), f0 = new Float32Array(frames), diff = new Float32Array(maxLag + 2);
  for (let f = 0; f < frames; f++) {
    const at = f * step - win; // centered on the frame
    let power = 0;
    for (let i = 0; i < win * 2; i++) { const v = d[at + i] ?? 0; power += v * v; }
    if (power / (win * 2) < 1e-6) continue;
    let sum = 0, lag = 0;
    diff[0] = 1;
    for (let t = 1; t <= maxLag; t++) {
      let s = 0;
      const a0 = at + ((maxLag - t) >> 1);
      for (let i = 0; i < win; i++) { const q = (d[a0 + i] ?? 0) - (d[a0 + i + t] ?? 0); s += q * q; }
      sum += s;
      diff[t] = sum > 0 ? (s * t) / sum : 1;
    }
    for (let t = Math.max(2, minLag); t < maxLag; t++) if (diff[t] < 0.15) { while (t + 1 < maxLag && diff[t + 1] < diff[t]) t++; lag = t; break; }
    if (!lag) continue;
    // Some vowels make the second harmonic louder than the note itself. Two cycles then fit clearly better than one.
    if (diff[lag] > 0.02 && lag * 2 < maxLag) {
      let two = lag * 2;
      for (let t = two - 3; t <= Math.min(maxLag - 1, two + 3); t++) if (diff[t] < diff[two]) two = t;
      if (diff[two] < diff[lag] * 0.45) lag = two;
    }
    const a = diff[lag - 1], b = diff[lag], c = diff[lag + 1], den = a - 2 * b + c;
    f0[f] = sr / (lag + (den > 0 ? (a - c) / (2 * den) : 0));
  }
  // One stray frame between two that agree is a glitch.
  for (let i = 1; i + 1 < frames; i++) {
    const a = f0[i - 1], b = f0[i + 1];
    if (a && b && Math.abs(a / b - 1) < 0.06 && (!f0[i] || Math.abs(f0[i] / a - 1) > 0.2)) f0[i] = (a + b) / 2;
  }
  tidy(f0);
  return { hop: (step * dec) / sampleRate, f0 };
}

// Breath and consonants can look like a very short or very high note. Those runs are left unpitched.
function tidy(f0: Float32Array) {
  const all = [...f0].filter(Boolean).sort((a, b) => a - b), mid = all[all.length >> 1];
  for (let i = 0; i < f0.length;) {
    if (!f0[i]) { i++; continue; }
    let e = i + 1;
    while (e < f0.length && f0[e] && Math.abs(Math.log2(f0[e] / f0[e - 1])) < 0.2) e++;
    const run = [...f0.subarray(i, e)].sort((a, b) => a - b), m = run[run.length >> 1];
    if (e - i < 8 || (e - i < 50 && Math.abs(Math.log2(m / mid)) > 0.95)) f0.fill(0, i, e);
    i = e;
  }
}

const toMidi = (hz: number) => 69 + 12 * Math.log2(hz / 440);

// The nearest note of the key. A small pull toward the note already held stops fluttering between two.
export function nearest(midi: number, root: number, scale: string, held = NaN): number {
  const steps = SCALES[scale] ?? SCALES.chromatic;
  let best = Math.round(midi), cost = Infinity;
  for (let n = Math.floor(midi) - 3; n <= midi + 4; n++) {
    if (!steps.includes((((n - root) % 12) + 12) % 12)) continue;
    const c = Math.abs(n - midi) - (n === held ? 0.3 : 0);
    if (c < cost) { cost = c; best = n; }
  }
  return best;
}

export type Tune = { amount: number; speed: number; root: number; scale: string }; // amount 0..1, speed 0 (instant) .. 1 (slow)

// Correction in semitones per hop.
export function plan(t: PitchTrack, tune: Tune): Float32Array {
  const out = new Float32Array(t.f0.length), slow = 0.002 + tune.speed * tune.speed * 0.3;
  const k = 1 - Math.exp(-t.hop / slow);
  let held = NaN, cur = 0, gap = 0;
  for (let i = 0; i < out.length; i++) {
    if (!t.f0[i]) { if (++gap > 8) { held = NaN; cur = 0; } out[i] = cur; continue; }
    const m = toMidi(t.f0[i]);
    held = nearest(m, tune.root, tune.scale, held);
    const want = (held - m) * tune.amount;
    cur = gap > 8 ? want : cur + (want - cur) * k;
    gap = 0;
    out[i] = cur;
  }
  return out;
}

// Moves the pitch by `semis` per hop and keeps the timing and the character of the voice.
export function shift(chans: Float32Array[], sampleRate: number, t: PitchTrack, semis: Float32Array): Float32Array[] {
  const n = chans[0].length, mono = new Float32Array(n);
  for (const c of chans) for (let i = 0; i < n; i++) mono[i] += c[i];
  const REST = Math.round(sampleRate * 0.006);
  const at = (i: number) => Math.min(t.f0.length - 1, Math.max(0, Math.round(i / sampleRate / t.hop)));
  // Pitch marks on the source: one per cycle, on the strongest sample near where it is expected.
  const marks: number[] = [], period: number[] = [];
  let sign = 1, hi = 0;
  for (let i = 0; i < n; i++) if (Math.abs(mono[i]) > hi) { hi = Math.abs(mono[i]); sign = Math.sign(mono[i]); }
  for (let i = 0; i < n;) {
    const f = t.f0[at(i)], p = f ? sampleRate / f : REST;
    let m = i;
    if (f) {
      const r = Math.floor(p * (marks.length && t.f0[at(marks[marks.length - 1])] ? 0.15 : 0.5));
      let top = -Infinity;
      for (let k = Math.max(0, i - r); k <= Math.min(n - 1, i + r); k++) if (mono[k] * sign > top) { top = mono[k] * sign; m = k; }
    }
    if (marks.length && m <= marks[marks.length - 1]) m = marks[marks.length - 1] + Math.max(1, Math.round(p / 2));
    if (m >= n) break;
    marks.push(m); period.push(p);
    i = Math.round(m + p);
  }
  const out = chans.map(() => new Float32Array(n)), weight = new Float32Array(n);
  let near = 0;
  for (let o = marks[0] ?? n; o < n;) {
    while (near + 1 < marks.length && Math.abs(marks[near + 1] - o) <= Math.abs(marks[near] - o)) near++;
    const p = period[near], voiced = t.f0[at(marks[near])] > 0, ratio = voiced ? Math.pow(2, semis[at(o)] / 12) : 1;
    const half = Math.round(p), src = marks[near], to = Math.round(o);
    for (let k = -half; k < half; k++) {
      const a = src + k, b = to + k;
      if (a < 0 || a >= n || b < 0 || b >= n) continue;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * k) / half);
      for (let c = 0; c < chans.length; c++) out[c][b] += chans[c][a] * w;
      weight[b] += w;
    }
    o += p / ratio;
  }
  // Windows closer together than one cycle add up to more than one.
  for (let i = 0; i < n; i++) if (weight[i] > 1) for (const c of out) c[i] /= weight[i];
  return out;
}

export function tuneVoice(chans: Float32Array[], sampleRate: number, tune: Tune): Float32Array[] {
  const mono = new Float32Array(chans[0].length);
  for (const c of chans) for (let i = 0; i < mono.length; i++) mono[i] += c[i] / chans.length;
  const t = detect(mono, sampleRate);
  return shift(chans, sampleRate, t, plan(t, tune));
}
