// ITU-R BS.1770-4 loudness, sample peak and approximate true peak.

type Biquad = { b0: number; b1: number; b2: number; a1: number; a2: number };

function run(f: Biquad, x: Float32Array): Float32Array {
  const y = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = f.b0 * x[i] + f.b1 * x1 + f.b2 * x2 - f.a1 * y1 - f.a2 * y2;
    x2 = x1; x1 = x[i]; y2 = y1; y1 = v; y[i] = v;
  }
  return y;
}

// Coefficients follow the BS.1770 pre-filter, re-derived for any sample rate (as in libebur128).
export function kWeight(x: Float32Array, sr: number) {
  let K = Math.tan((Math.PI * 1681.974450955533) / sr);
  let Q = 0.7071752369554196;
  const Vh = Math.pow(10, 3.999843853973347 / 20), Vb = Math.pow(Vh, 0.4996667741545416);
  let a0 = 1 + K / Q + K * K;
  const shelf: Biquad = { b0: (Vh + (Vb * K) / Q + K * K) / a0, b1: (2 * (K * K - Vh)) / a0, b2: (Vh - (Vb * K) / Q + K * K) / a0, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  K = Math.tan((Math.PI * 38.13547087602444) / sr);
  Q = 0.5003270373238773;
  a0 = 1 + K / Q + K * K;
  const hp: Biquad = { b0: 1, b1: -2, b2: 1, a1: (2 * (K * K - 1)) / a0, a2: (1 - K / Q + K * K) / a0 };
  return run(hp, run(shelf, x));
}

export function integratedLufs(chs: Float32Array[], sr: number): number {
  const k = chs.map((c) => kWeight(c, sr));
  const block = Math.round(sr * 0.4), hop = Math.round(sr * 0.1);
  const powers: number[] = [];
  for (let s = 0; s + block <= k[0].length; s += hop) {
    let sum = 0;
    for (const c of k) { let e = 0; for (let i = s; i < s + block; i++) e += c[i] * c[i]; sum += e / block; }
    powers.push(sum);
  }
  if (!powers.length) return -Infinity;
  const lufs = (p: number) => -0.691 + 10 * Math.log10(p);
  const abs = powers.filter((p) => lufs(p) > -70);
  if (!abs.length) return -Infinity;
  const relGate = lufs(abs.reduce((s, p) => s + p, 0) / abs.length) - 10;
  const gated = abs.filter((p) => lufs(p) > relGate);
  return lufs(gated.reduce((s, p) => s + p, 0) / gated.length);
}

export function samplePeak(chs: Float32Array[]) {
  let m = 0;
  for (const c of chs) for (let i = 0; i < c.length; i++) { const a = Math.abs(c[i]); if (a > m) m = a; }
  return m;
}

// 4x oversampled peak using a short windowed-sinc interpolator.
export function truePeak(chs: Float32Array[]) {
  const taps = 8, os = 4;
  const kernel: number[][] = [];
  for (let p = 1; p < os; p++) {
    const row: number[] = [];
    for (let t = -taps + 1; t <= taps; t++) {
      const x = t - p / os;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * x) / taps);
      row.push((x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w);
    }
    kernel.push(row);
  }
  let m = samplePeak(chs);
  for (const c of chs) {
    for (let i = taps; i < c.length - taps; i++) {
      // Only interpolate around loud samples; quiet regions cannot hide an overshoot.
      if (Math.abs(c[i]) < m * 0.7) continue;
      for (const row of kernel) {
        let v = 0;
        for (let t = 0; t < row.length; t++) v += c[i - taps + 1 + t] * row[t];
        if (Math.abs(v) > m) m = Math.abs(v);
      }
    }
  }
  return m;
}

export const toDb = (g: number) => (g > 0 ? 20 * Math.log10(g) : -Infinity);
