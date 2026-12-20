// Track analysis: tempo, beat grid, musical key and a 3-band waveform.
import { fft, hann } from "../master/fft.ts";

export function mono(chs: Float32Array[]): Float32Array {
  if (chs.length === 1) return chs[0];
  const out = new Float32Array(chs[0].length);
  for (const c of chs) for (let i = 0; i < out.length; i++) out[i] += c[i] / chs.length;
  return out;
}

// Onset strength envelope from rectified energy differences at ~100 Hz frame rate.
function onsetEnvelope(x: Float32Array, sr: number) {
  const hop = Math.round(sr / 100);
  const frames = Math.floor(x.length / hop);
  const env = new Float32Array(frames);
  // One-pole low-pass emphasizes kick and bass, which carry the beat in most dance music.
  let lp = 0, prev = 0;
  const a = Math.exp((-2 * Math.PI * 150) / sr);
  for (let f = 0; f < frames; f++) {
    let e = 0, eh = 0;
    for (let i = f * hop; i < (f + 1) * hop; i++) {
      lp = a * lp + (1 - a) * x[i];
      e += lp * lp;
      eh += x[i] * x[i];
    }
    const v = Math.log1p(1000 * e) + 0.5 * Math.log1p(100 * eh);
    env[f] = Math.max(0, v - prev);
    prev = v;
  }
  return { env, rate: sr / hop };
}

export function detectTempo(x: Float32Array, sr: number, min = 70, max = 180): { bpm: number; firstBeat: number; confidence: number } {
  // Analyse at most 2 minutes from the middle of the track.
  const span = Math.min(x.length, sr * 120);
  const start = Math.max(0, Math.floor((x.length - span) / 2));
  const { env, rate } = onsetEnvelope(x.subarray(start, start + span), sr);
  const mean = env.reduce((s, v) => s + v, 0) / env.length;
  for (let i = 0; i < env.length; i++) env[i] -= mean;
  let best = 0, bestLag = 0;
  const scores: number[] = [];
  const minLag = Math.floor((60 / max) * rate), maxLag = Math.ceil((60 / min) * rate);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let s = 0;
    for (let i = 0; i + lag * 4 < env.length; i++) s += env[i] * (env[i + lag] + 0.5 * env[i + lag * 2] + 0.25 * env[i + lag * 4]);
    scores[lag] = s;
    if (s > best) { best = s; bestLag = lag; }
  }
  if (!bestLag) return { bpm: 120, firstBeat: 0, confidence: 0 };
  // Refine the lag with parabolic interpolation.
  const l = bestLag, y0 = scores[l - 1] ?? best, y2 = scores[l + 1] ?? best;
  const delta = (y0 - y2) / (2 * (y0 - 2 * best + y2) || 1);
  let bpm = (60 * rate) / (l + (isFinite(delta) ? delta : 0));
  // Prefer the dance-floor octave.
  while (bpm < 85) bpm *= 2;
  while (bpm > 175) bpm /= 2;
  bpm = Math.round(bpm * 100) / 100;
  // Refine tempo and phase together: the beat comb that collects the most onset energy wins.
  const full = onsetEnvelope(x, sr);
  const at = (f: number) => {
    const i = Math.floor(f), t = f - i;
    return (full.env[i] ?? 0) * (1 - t) + (full.env[i + 1] ?? 0) * t;
  };
  let bestPhase = 0, bestScore = -Infinity, bestBpm = bpm;
  for (let cand = bpm - 1; cand <= bpm + 1.0001; cand += 0.02) {
    const period = (60 / cand) * full.rate;
    for (let ph = 0; ph < period; ph += 0.25) {
      let sc = 0;
      for (let k = ph; k < full.env.length; k += period) sc += at(k);
      if (sc > bestScore) { bestScore = sc; bestPhase = ph; bestBpm = cand; }
    }
  }
  bpm = Math.round(bestBpm * 100) / 100;
  if (Math.abs(bpm - Math.round(bpm)) < 0.06) bpm = Math.round(bpm);
  const confidence = Math.min(1, best / (scores.reduce((s, v) => s + Math.max(0, v || 0), 0) / scores.length || 1) / 10);
  return { bpm, firstBeat: Math.round((bestPhase / full.rate) * 1000) / 1000, confidence };
}

// Krumhansl-Kessler key profiles.
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const NAMES = ["C", "Db", "D", "Eb", "E", "F", "F#", "G", "Ab", "A", "Bb", "B"];
const CAMELOT_MAJOR = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1];
const CAMELOT_MINOR = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10];

export function detectKey(x: Float32Array, sr: number, report?: (score:number)=>void) {
  const size = 8192, win = hann(size), chroma = new Float64Array(12);
  const re = new Float64Array(size), im = new Float64Array(size);
  const hop = Math.max(size, Math.floor(x.length / 200));
  for (let s = 0; s + size <= x.length; s += hop) {
    for (let i = 0; i < size; i++) { re[i] = x[s + i] * win[i]; im[i] = 0; }
    fft(re, im);
    for (let k = 1; k < size / 2; k++) {
      const f = (k * sr) / size;
      if (f < 55 || f > 2000) continue;
      const midi = 69 + 12 * Math.log2(f / 440);
      chroma[((Math.round(midi) % 12) + 12) % 12] += Math.hypot(re[k], im[k]);
    }
  }
  return keyFromChroma(chroma, report);
}

export function keyFromChroma(chroma: Float64Array, report?: (score:number)=>void) {
  const corr = (prof: number[], root: number) => {
    const n = 12, mx = chroma.reduce((s, v) => s + v, 0) / n, mp = prof.reduce((s, v) => s + v, 0) / n;
    let num = 0, dx = 0, dp = 0;
    for (let i = 0; i < n; i++) {
      const a = chroma[(i + root) % 12] - mx, b = prof[i] - mp;
      num += a * b; dx += a * a; dp += b * b;
    }
    return num / Math.sqrt(dx * dp || 1);
  };
  let best = -2, name = "C", camelot = "8B";
  for (let r = 0; r < 12; r++) {
    const ma = corr(MAJOR, r), mi = corr(MINOR, r);
    if (ma > best) { best = ma; name = NAMES[r]; camelot = `${CAMELOT_MAJOR[r]}B`; }
    if (mi > best) { best = mi; name = `${NAMES[r]}m`; camelot = `${CAMELOT_MINOR[r]}A`; }
  }
  report?.(Math.max(0,best));
  return { name, camelot };
}

// Peaks per column for low, mid and high bands, scaled to 0..255.
export function waveform(chs: Float32Array[], sr: number, columns: number): { low: Uint8Array; mid: Uint8Array; high: Uint8Array } {
  const x = mono(chs);
  const per = Math.max(1, Math.floor(x.length / columns));
  const low = new Uint8Array(columns), mid = new Uint8Array(columns), high = new Uint8Array(columns);
  const al = Math.exp((-2 * Math.PI * 200) / sr), ah = Math.exp((-2 * Math.PI * 2500) / sr);
  let l = 0, m = 0;
  for (let c = 0; c < columns; c++) {
    let pl = 0, pm = 0, ph = 0;
    for (let i = c * per; i < (c + 1) * per && i < x.length; i++) {
      l = al * l + (1 - al) * x[i];
      m = ah * m + (1 - ah) * x[i];
      pl = Math.max(pl, Math.abs(l));
      pm = Math.max(pm, Math.abs(m - l));
      ph = Math.max(ph, Math.abs(x[i] - m));
    }
    low[c] = Math.min(255, pl * 300); mid[c] = Math.min(255, pm * 300); high[c] = Math.min(255, ph * 300);
  }
  return { low, mid, high };
}

export function keyName(camelot: string) {
  const minor = camelot.endsWith("A");
  return NAMES[(minor ? CAMELOT_MINOR : CAMELOT_MAJOR).indexOf(parseInt(camelot))] + (minor ? "m" : "");
}
