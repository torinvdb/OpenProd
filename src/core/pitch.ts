// Pitch detection (YIN) and pitch correction for one voice at a time (pitch-synchronous overlap-add).
import { SCALES } from "./scales.ts";
import type { NoteFix } from "./project.ts";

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

// One sung or played note: from `a` to `b` seconds, around `mid` (a MIDI note with decimals).
export type Sung = { a: number; b: number; mid: number };

// Splits a pitch track into notes. A new note starts after a gap, or where the pitch settles somewhere else.
export function notesOf(t: PitchTrack): Sung[] {
  const n = t.f0.length, m = new Float32Array(n), out: Sung[] = [];
  // Smooth over 60 ms, so vibrato does not look like a change of note.
  const w = Math.max(1, Math.round(0.03 / t.hop));
  for (let i = 0; i < n; i++) if (t.f0[i]) { let s = 0, c = 0; for (let k = Math.max(0, i - w); k <= Math.min(n - 1, i + w); k++) if (t.f0[k]) { s += toMidi(t.f0[k]); c++; } m[i] = s / c; }
  const need = Math.max(2, Math.round(0.07 / t.hop)), mid = (a: number, b: number) => { const v = [...m.subarray(a, b)].filter(Boolean).sort((x, y) => x - y); return v[v.length >> 1]; };
  const push = (a: number, b: number) => { if (b - a >= need) out.push({ a: a * t.hop, b: b * t.hop, mid: mid(a, b) }); };
  for (let i = 0; i < n;) {
    if (!m[i]) { i++; continue; }
    let a = i, c = m[i], count = 1, off = 0;
    for (i++; i < n; i++) {
      if (!m[i]) { let g = i; while (g < n && !m[g] && g - i < 6) g++; if (g >= n || !m[g]) break; i = g; }
      if (Math.abs(m[i] - c) > 0.7) {
        // Away for long enough to be a note of its own.
        if (++off >= need) { const cut = i - off + 1; push(a, cut); a = cut; c = mid(cut, i + 1); count = off; off = 0; }
      } else { off = 0; count++; c += (m[i] - c) / Math.min(count, 60); }
    }
    push(a, i);
  }
  // A slide between two notes is not a note: it belongs to the one it leads to.
  for (let i = out.length - 2; i > 0; i--) {
    const [x, k, y] = out.slice(i - 1, i + 2), part = m.subarray(Math.round(k.a / t.hop), Math.round(k.b / t.hop));
    if (k.b - k.a < 0.14 && k.a - x.b < 0.02 && y.a - k.b < 0.02 && (k.mid - x.mid) * (y.mid - k.mid) > 0 && Math.max(...part) - Math.min(...part) > 0.7) { y.a = k.a; out.splice(i, 1); }
  }
  return out;
}

// Correction in semitones per hop. Notes that were set by hand win over the automatic tuning.
export function plan(t: PitchTrack, tune?: Tune, fixes: NoteFix[] = []): Float32Array {
  const out = tune ? follow(t, tune) : new Float32Array(t.f0.length), k = 1 - Math.exp(-t.hop / 0.008);
  for (const f of fixes) {
    const a = Math.max(0, Math.round(f.a / t.hop)), b = Math.min(out.length, Math.round(f.b / t.hop));
    const v = [...t.f0.subarray(a, b)].filter(Boolean).map(toMidi).sort((x, y) => x - y), mid = v[v.length >> 1];
    if (!v.length) continue;
    // Ease in from the note before, so a corrected note does not start with a step.
    let cur = a > 0 && t.f0[a - 1] ? out[a - 1] : NaN;
    for (let i = a; i < b; i++) {
      const want = f.st + (t.f0[i] ? (mid - toMidi(t.f0[i])) * f.flat : 0);
      cur = Number.isNaN(cur) ? want : cur + (want - cur) * k;
      out[i] = cur;
    }
  }
  return out;
}

function follow(t: PitchTrack, tune: Tune): Float32Array {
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

export function tuneVoice(chans: Float32Array[], sampleRate: number, tune?: Tune, fixes?: NoteFix[]): Float32Array[] {
  const mono = new Float32Array(chans[0].length);
  for (const c of chans) for (let i = 0; i < mono.length; i++) mono[i] += c[i] / chans.length;
  const t = detect(mono, sampleRate);
  return shift(chans, sampleRate, t, plan(t, tune, fixes));
}
