// Reference mastering: match the tonal balance and loudness of a finished track.
// Own implementation of the general approach (mid/side spectra of the loudest passages,
// a linear-phase correction filter, level matching, then a brickwall limiter).
import { averageSpectrum, fft, hann } from "./fft.ts";
import { integratedLufs, samplePeak, toDb, truePeak } from "./loudness.ts";
import { limit, type LimitStats } from "./limiter.ts";

export type MasterOptions = {
  reference?: Float32Array[]; // stereo reference track
  targetLufs?: number; // used when there is no reference
  amount?: number; // 0..1 how much of the EQ match to apply
  ceiling?: number; // dBTP
  width?: number; // side gain multiplier
  tone?: number; // 0..1 without a reference: nudge the tonal balance toward a neutral finished-master curve (max 3 dB)
  glue?: number; // 0..1 gentle bus compression before the limiter
  monoBass?: number; // Hz; below this the side signal is removed (0 = off)
};

export type MasterReport = {
  before: { lufs: number; peak: number; truePeak: number };
  after: { lufs: number; peak: number; truePeak: number };
  reference?: { lufs: number };
  curve: { freq: number; mid: number; side: number }[]; // dB
  glueDb?: number; // most gain reduction from the bus compressor
  limiter?: LimitStats;
};

const FFT = 4096;

function toMS(chs: Float32Array[]) {
  const l = chs[0], r = chs[1] ?? chs[0];
  const m = new Float32Array(l.length), s = new Float32Array(l.length);
  for (let i = 0; i < l.length; i++) { m[i] = (l[i] + r[i]) * 0.5; s[i] = (l[i] - r[i]) * 0.5; }
  return { m, s };
}

// Concatenate the louder half of 3 second pieces, so quiet intros do not skew the match.
function loudest(x: Float32Array, sr: number) {
  const piece = Math.max(FFT, Math.round(sr * 3));
  const pieces: { i: number; rms: number }[] = [];
  for (let i = 0; i + piece <= x.length; i += piece) {
    let e = 0;
    for (let k = i; k < i + piece; k++) e += x[k] * x[k];
    pieces.push({ i, rms: Math.sqrt(e / piece) });
  }
  if (!pieces.length) return x;
  const sorted = [...pieces].sort((a, b) => b.rms - a.rms).slice(0, Math.max(1, Math.ceil(pieces.length / 2)));
  const out = new Float32Array(sorted.length * piece);
  sorted.forEach((p, k) => out.set(x.subarray(p.i, p.i + piece), k * piece));
  return out;
}

function rms(x: Float32Array) {
  let e = 0;
  for (let i = 0; i < x.length; i++) e += x[i] * x[i];
  return Math.sqrt(e / Math.max(1, x.length));
}

// Smooth a dB curve over a fraction of an octave around each bin.
function smoothOctave(db: Float64Array, sr: number, fraction = 6) {
  const out = new Float64Array(db.length), binHz = sr / FFT;
  for (let k = 1; k < db.length; k++) {
    const f = k * binHz, lo = Math.max(1, Math.floor(f / Math.pow(2, 1 / (2 * fraction)) / binHz)), hi = Math.min(db.length - 1, Math.ceil(f * Math.pow(2, 1 / (2 * fraction)) / binHz));
    let s = 0;
    for (let j = lo; j <= hi; j++) s += db[j];
    out[k] = s / (hi - lo + 1);
  }
  out[0] = out[1];
  return out;
}

function correction(target: Float32Array, ref: Float32Array, sr: number, amount: number) {
  const a = averageSpectrum(target, FFT), b = averageSpectrum(ref, FFT);
  const db = new Float64Array(a.length);
  for (let k = 0; k < a.length; k++) db[k] = 20 * Math.log10((b[k] + 1e-9) / (a[k] + 1e-9));
  const sm = smoothOctave(db, sr);
  const binHz = sr / FFT;
  for (let k = 0; k < sm.length; k++) {
    const f = k * binHz;
    // Leave the extremes alone and cap boosts so noise is not amplified.
    const fade = f < 25 ? f / 25 : f > 18000 ? Math.max(0, 1 - (f - 18000) / 3000) : 1;
    sm[k] = Math.max(-12, Math.min(12, sm[k])) * amount * fade;
  }
  return sm;
}

// Linear-phase FIR from a dB magnitude curve.
function firFromCurve(db: Float64Array): Float64Array {
  const re = new Float64Array(FFT), im = new Float64Array(FFT);
  for (let k = 0; k <= FFT / 2; k++) { re[k] = Math.pow(10, db[k] / 20); if (k > 0 && k < FFT / 2) re[FFT - k] = re[k]; }
  fft(re, im, true);
  const h = new Float64Array(FFT), w = hann(FFT);
  for (let i = 0; i < FFT; i++) h[i] = re[(i + FFT / 2) % FFT] * w[i];
  return h;
}

// Overlap-add FFT convolution. Output keeps the input length and removes the filter delay.
export function convolve(x: Float32Array, h: Float64Array): Float32Array {
  const m = h.length, size = 2 * m, block = m, delay = m / 2;
  const hr = new Float64Array(size), hi = new Float64Array(size);
  hr.set(h);
  fft(hr, hi);
  const out = new Float32Array(x.length + size);
  const re = new Float64Array(size), im = new Float64Array(size);
  for (let s = 0; s < x.length; s += block) {
    re.fill(0); im.fill(0);
    for (let i = 0; i < block && s + i < x.length; i++) re[i] = x[s + i];
    fft(re, im);
    for (let k = 0; k < size; k++) {
      const a = re[k] * hr[k] - im[k] * hi[k], b = re[k] * hi[k] + im[k] * hr[k];
      re[k] = a; im[k] = b;
    }
    fft(re, im, true);
    for (let i = 0; i < size && s + i < out.length; i++) out[s + i] += re[i];
  }
  return out.slice(delay, delay + x.length);
}

// Two-pole high-pass (RBJ), in place. Removes DC and subsonic rumble nobody can hear.
function highpass(x: Float32Array, sr: number, f: number) {
  const w = (2 * Math.PI * f) / sr, al = Math.sin(w) / (2 * Math.SQRT1_2), cw = Math.cos(w), a0 = 1 + al;
  const b0 = (1 + cw) / 2 / a0, b1 = -(1 + cw) / a0, b2 = b0, a1 = (-2 * cw) / a0, a2 = (1 - al) / a0;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}

// A broad correction toward the average tilt of finished masters: about -4.5 dB per octave
// per FFT bin above 150 Hz, flatter below. Smoothed over an octave and capped at +-3 dB, so it
// evens out a dull or harsh mix without reshaping it.
function autoTone(m: Float32Array, sr: number, amount: number) {
  const a = averageSpectrum(loudest(m, sr), FFT);
  const binHz = sr / FFT, db = new Float64Array(a.length);
  for (let k = 0; k < a.length; k++) db[k] = 20 * Math.log10(a[k] + 1e-9);
  const sm = smoothOctave(smoothOctave(db, sr, 1), sr, 1);
  const shape = (f: number) => f >= 150 ? -4.5 * Math.log2(f / 1000) : -4.5 * Math.log2(150 / 1000) - 1.5 * Math.log2(150 / f);
  // Anchor the target to the mix's own level between 200 Hz and 5 kHz.
  let off = 0, cnt = 0;
  for (let k = 1; k < a.length; k++) { const f = k * binHz; if (f >= 200 && f <= 5000) { off += sm[k] - shape(f); cnt++; } }
  off /= Math.max(1, cnt);
  const out = new Float64Array(a.length);
  for (let k = 0; k < a.length; k++) {
    const f = Math.max(1, k * binHz);
    const fade = f < 40 ? Math.max(0, (f - 20) / 20) : f > 16000 ? Math.max(0, 1 - (f - 16000) / 4000) : 1;
    out[k] = Math.max(-3, Math.min(3, shape(f) + off - sm[k])) * amount * fade;
  }
  return out;
}

// Feed-forward RMS bus compressor, stereo linked. The threshold follows the loud passages of
// the song, so `amount` sets roughly how many dB it takes off them (up to about 3).
function glueComp(l: Float32Array, r: Float32Array, sr: number, amount: number) {
  if (amount <= 0) return 0;
  const loud = loudest(Float32Array.from(l, (v, i) => (v + r[i]) * 0.5), sr);
  const thresh = 20 * Math.log10(rms(loud) + 1e-9) - 1 - amount * 3;
  const ratio = 1.5 + amount, knee = 6;
  const att = Math.exp(-1 / (sr * 0.03)), rel = Math.exp(-1 / (sr * 0.25)), det = Math.exp(-1 / (sr * 0.01));
  let p = 0, gr = 0, most = 0;
  for (let i = 0; i < l.length; i++) {
    p = det * p + (1 - det) * Math.max(l[i] * l[i], r[i] * r[i]);
    const lvl = 10 * Math.log10(p + 1e-12), over = lvl - thresh;
    const want = over <= -knee / 2 ? 0 : over >= knee / 2 ? over * (1 - 1 / ratio) : ((over + knee / 2) ** 2 / (2 * knee)) * (1 - 1 / ratio);
    gr = want > gr ? att * gr + (1 - att) * want : rel * gr + (1 - rel) * want;
    if (gr > most) most = gr;
    const g = Math.pow(10, -gr / 20);
    l[i] *= g; r[i] *= g;
  }
  return most;
}

// Soft clipper ahead of the limiter. Below `knee` (linear) nothing changes; above it, peaks
// bend smoothly toward `top`. Shaving the first dB or two of drum transients this way lets loud
// masters reach their target with far less limiter pumping.
function softClip(chs: Float32Array[], knee: number, top: number) {
  const span = top - knee;
  return chs.map((c) => c.map((v) => {
    const a = Math.abs(v);
    if (a <= knee) return v;
    return Math.sign(v) * (knee + span * Math.tanh((a - knee) / span));
  }));
}

// Remove the side signal below `hz` with a linear-phase low cut on the side channel.
function monoBelow(s: Float32Array, sr: number, hz: number) {
  const binHz = sr / FFT, db = new Float64Array(FFT / 2 + 1);
  for (let k = 0; k < db.length; k++) { const f = k * binHz; db[k] = f >= hz * 1.5 ? 0 : f <= hz / 1.5 ? -60 : -60 * (1 - Math.log(f / (hz / 1.5)) / Math.log(2.25)); }
  return convolve(s, firFromCurve(db));
}

export function master(chs: Float32Array[], sr: number, opt: MasterOptions): { out: Float32Array[]; report: MasterReport } {
  const amount = opt.amount ?? 1, ceiling = opt.ceiling ?? -1, width = opt.width ?? 1;
  const tone = opt.tone ?? 0.5, glue = opt.glue ?? 0.4, monoBass = opt.monoBass ?? 0;
  const before = { lufs: integratedLufs(chs, sr), peak: toDb(samplePeak(chs)), truePeak: toDb(truePeak(chs)) };
  let { m, s }: { m: Float32Array; s: Float32Array } = toMS(chs);
  highpass(m, sr, 22); highpass(s, sr, 22);
  const curve: MasterReport["curve"] = [];
  let refLufs: number | undefined;

  if (opt.reference) {
    const ref = toMS(opt.reference);
    refLufs = integratedLufs(opt.reference, sr);
    const tm = loudest(m, sr), rm = loudest(ref.m, sr);
    const ts = loudest(s, sr), rs = loudest(ref.s, sr);
    const cm = correction(tm, rm, sr, amount), cs = correction(ts, rs, sr, amount);
    for (const f of [30, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 12000, 16000]) {
      const k = Math.round((f * FFT) / sr);
      curve.push({ freq: f, mid: Math.round(cm[k] * 10) / 10, side: Math.round(cs[k] * 10) / 10 });
    }
    m = convolve(m, firFromCurve(cm));
    s = convolve(s, firFromCurve(cs));
    // Level match on the loud passages so the limiter sees what the reference does.
    const g = rms(rm) / (rms(loudest(m, sr)) || 1);
    for (let i = 0; i < m.length; i++) { m[i] *= g; s[i] *= g; }
  }
  else if (tone > 0) {
    const c = autoTone(m, sr, tone);
    for (const f of [30, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 12000, 16000]) {
      const v = Math.round(c[Math.round((f * FFT) / sr)] * 10) / 10;
      curve.push({ freq: f, mid: v, side: v });
    }
    const h = firFromCurve(c);
    m = convolve(m, h); s = convolve(s, h);
  }
  if (monoBass > 0) s = monoBelow(s, sr, monoBass);
  for (let i = 0; i < s.length; i++) s[i] *= width;
  let lr: Float32Array[] = [new Float32Array(m.length), new Float32Array(m.length)];
  for (let i = 0; i < m.length; i++) { lr[0][i] = m[i] + s[i]; lr[1][i] = m[i] - s[i]; }
  const glueDb = glueComp(lr[0], lr[1], sr, glue);

  const target = refLufs ?? opt.targetLufs ?? -14;
  // Limiting lowers loudness and the FIR can create inter-sample peaks, so iterate:
  // push the input gain until the limited result reaches the target, and tighten the
  // limiter's sample ceiling until the true peak sits under the requested ceiling.
  const src = lr;
  let gainDb = 0, limitAt = ceiling - 0.1;
  const stats: LimitStats = { maxReductionDb: 0, avgReductionDb: 0 };
  const now0 = integratedLufs(src, sr);
  if (isFinite(now0)) gainDb = target - now0;
  for (let pass = 0; pass < 5; pass++) {
    const g = Math.pow(10, gainDb / 20);
    const top = Math.pow(10, (limitAt + 1.5) / 20);
    lr = limit(softClip(src.map((c) => c.map((v) => v * g)), top * Math.pow(10, -4 / 20), top), sr, limitAt, 60, 5, stats);
    const l = integratedLufs(lr, sr), tp = toDb(truePeak(lr));
    const loudOk = !isFinite(l) || Math.abs(l - target) < 0.3;
    const peakOk = tp <= ceiling + 0.05;
    if (loudOk && peakOk) break;
    if (isFinite(l)) gainDb += Math.max(-6, Math.min(6, target - l));
    if (!peakOk) limitAt -= tp - ceiling + 0.05;
  }
  const after = { lufs: integratedLufs(lr, sr), peak: toDb(samplePeak(lr)), truePeak: toDb(truePeak(lr)) };
  return { out: lr, report: { before, after, reference: refLufs !== undefined ? { lufs: refLufs } : undefined, curve, glueDb, limiter: stats } };
}
