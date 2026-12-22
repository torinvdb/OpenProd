import { fft } from "../master/fft.ts";

const BANDS = 48;

// Finds where notes start in a recording: moments where new sound appears in some part of the spectrum. Seconds, in order.
// A band only counts when it is louder than it and its neighbors were just before, so vibrato and slides are not new notes.
export function onsets(x: Float32Array, sampleRate: number): number[] {
  // Half the sample rate is enough to tell sounds apart, and takes half the time.
  const full = x, rate = sampleRate;
  x = Float32Array.from({ length: x.length >> 1 }, (_, i) => (full[i * 2] + full[i * 2 + 1]) / 2);
  sampleRate /= 2;
  const hop = Math.round(sampleRate * 0.005), size = sampleRate > 30000 ? 2048 : 1024, n = Math.ceil(x.length / hop), lag = 4;
  const win = Float64Array.from({ length: size }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / size)), re = new Float64Array(size), im = new Float64Array(size);
  const edge = Array.from({ length: BANDS + 1 }, (_, i) => Math.max(i + 1, Math.round((60 * (9000 / 60) ** (i / BANDS) * size) / sampleRate)));
  const past: Float32Array[] = [], flux = new Float32Array(n);
  let peak = 0;
  for (const v of x) peak = Math.max(peak, Math.abs(v));
  if (peak < 1e-3) return [];
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < size; i++) { re[i] = ((x[f * hop - size / 2 + i] ?? 0) / peak) * win[i]; im[i] = 0; }
    fft(re, im);
    const now = new Float32Array(BANDS), old = past[past.length - lag];
    for (let b = 0; b < BANDS; b++) { let m = 0; for (let k = edge[b]; k < Math.max(edge[b] + 1, edge[b + 1]); k++) m = Math.max(m, Math.hypot(re[k], im[k])); now[b] = Math.log1p(m); }
    let sum = 0;
    for (let b = 0; b < BANDS; b++) sum += Math.max(0, now[b] - (old ? Math.max(old[b], old[b - 1] ?? 0, old[b + 1] ?? 0) : 0));
    flux[f] = sum;
    past.push(now);
    if (past.length > lag) past.shift();
  }
  const out: number[] = [], near = Math.round(0.06 / 0.005), wide = Math.round(0.5 / 0.005), top = flux.reduce((a, b) => Math.max(a, b), 0);
  for (let f = 0; f < n; f++) {
    let sum = 0, count = 0, best = true;
    for (let k = Math.max(0, f - wide); k <= Math.min(n - 1, f + wide); k++) { sum += flux[k]; count++; if (Math.abs(k - f) <= near && (flux[k] > flux[f] || (flux[k] === flux[f] && k < f))) best = false; }
    if (!best || flux[f] < 0.2 * top || flux[f] < (sum / count) * 2) continue;
    const at = start(full, f * hop * 2, rate);
    if (!out.length || at - out[out.length - 1] > 0.06) out.push(at);
  }
  return out;
}

// The place near `at` where the level rises fastest, to a couple of milliseconds.
function start(x: Float32Array, at: number, sampleRate: number) {
  const w = Math.round(sampleRate * 0.006), step = Math.round(sampleRate * 0.001), reach = Math.round(sampleRate * 0.035);
  const level = (i: number) => { let s = 0; for (let k = Math.max(0, i); k < Math.min(x.length, i + w); k++) s += x[k] * x[k]; return Math.sqrt(s / w); };
  let best = Math.max(0, at), rise = 0;
  for (let i = Math.max(0, at - reach); i <= at + reach; i += step) { const d = level(i) - level(i - w); if (d > rise) { rise = d; best = i; } }
  return best / sampleRate;
}
