// Look-ahead true-peak limiter for offline mastering.
// Peaks are found on a 4x oversampled copy, so the ceiling holds between samples too.
// Gain moves smoothly: a minimum held across the look-ahead, then averaged over the same
// window, so it reaches its lowest point exactly at the peak without clicks. Release is
// program dependent: fast after a lone transient, slower when the limiter works for a while.

const TAPS = 8, OS = 4;
const KERNEL: Float64Array[] = [];
for (let p = 1; p < OS; p++) {
  const row = new Float64Array(2 * TAPS);
  for (let t = -TAPS + 1; t <= TAPS; t++) {
    const x = t - p / OS;
    const w = 0.5 + 0.5 * Math.cos((Math.PI * x) / TAPS);
    row[t + TAPS - 1] = (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x)) * w;
  }
  KERNEL.push(row);
}

// Highest absolute value at or just after sample i, counting the oversampled points.
function peakAt(c: Float32Array, i: number) {
  let m = Math.abs(c[i]);
  if (i < TAPS || i >= c.length - TAPS) return m;
  for (const row of KERNEL) {
    let v = 0;
    for (let t = 0; t < row.length; t++) v += c[i - TAPS + 1 + t] * row[t];
    const a = Math.abs(v);
    if (a > m) m = a;
  }
  return m;
}

export type LimitStats = { maxReductionDb: number; avgReductionDb: number };

export function limit(chs: Float32Array[], sr: number, ceilingDb = -1, releaseMs = 60, lookaheadMs = 5, stats?: LimitStats): Float32Array[] {
  const ceiling = Math.pow(10, ceilingDb / 20);
  const n = chs[0].length, la = Math.max(1, Math.round((sr * lookaheadMs) / 1000));
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let p = 0;
    for (const c of chs) {
      const a = Math.abs(c[i]);
      // Only oversample near the ceiling; quieter material cannot overshoot it.
      const v = a > ceiling * 0.6 ? peakAt(c, i) : a;
      if (v > p) p = v;
    }
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  // Running minimum over [i, i + la], then a moving average over the window before it.
  const held = new Float32Array(n);
  const dq = new Int32Array(n);
  let head = 0, tail = 0;
  for (let i = n - 1; i >= 0; i--) {
    while (tail > head && need[dq[tail - 1]] >= need[i]) tail--;
    dq[tail++] = i;
    while (dq[head] > i + la) head++;
    held[i] = need[dq[head]];
  }
  // Every held value in the window covers sample i, so their average never exceeds need[i].
  const smooth = new Float32Array(n);
  let acc = 0;
  for (let i = 0; i < n; i++) {
    acc += held[i];
    if (i >= la) acc -= held[i - la];
    smooth[i] = i + 1 >= la ? acc / la : Math.min(acc / (i + 1), need[i]);
  }
  const fast = Math.exp(-1 / ((sr * releaseMs) / 1000)), slow = Math.exp(-1 / ((sr * releaseMs * 4) / 1000));
  const pressureK = Math.exp(-1 / (sr * 0.25));
  const out = chs.map(() => new Float32Array(n));
  let g = 1, pressure = 0, sumDb = 0, maxDb = 0, counted = 0;
  for (let i = 0; i < n; i++) {
    const target = smooth[i];
    if (target < g) g = target;
    else {
      // Sustained limiting (pressure near 1) recovers slowly so the mix does not pump.
      const r = fast + (slow - fast) * pressure;
      g = target + (g - target) * r;
    }
    const grDb = -20 * Math.log10(g);
    pressure = pressure * pressureK + (1 - pressureK) * Math.min(1, grDb / 6);
    if (grDb > maxDb) maxDb = grDb;
    sumDb += grDb; counted++;
    for (let c = 0; c < chs.length; c++) {
      const v = chs[c][i] * g;
      out[c][i] = v > ceiling ? ceiling : v < -ceiling ? -ceiling : v;
    }
  }
  if (stats) { stats.maxReductionDb = maxDb; stats.avgReductionDb = counted ? sumDb / counted : 0; }
  return out;
}
