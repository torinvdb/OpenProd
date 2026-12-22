import { onsets } from "./onsets.ts";

// Time stretch by overlapping short windows of the source (WSOLA). Each new window is
// nudged to where it lines up best with the one before, which keeps beats and voices intact.
// Attacks are copied whole and once, at their exact place, so drums stay sharp.
// Pure functions over Float32Arrays, so they run in a worker, offline and in tests.

// Four-point interpolation between b and c.
function hermite(a: number, b: number, c: number, d: number, f: number) {
  const c1 = (c - a) / 2, c2 = a - 2.5 * b + 2 * c - d / 2, c3 = (d - a) / 2 + 1.5 * (b - c);
  return ((c3 * f + c2) * f + c1) * f + b;
}

export function resample(ch: Float32Array, step: number): Float32Array {
  const n = Math.max(1, Math.floor(ch.length / step)), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = i * step, k = Math.floor(x), f = x - k;
    const a = ch[k - 1] ?? ch[0], b = ch[k] ?? 0, c = ch[k + 1] ?? b, d = ch[k + 2] ?? c;
    out[i] = hermite(a, b, c, d, f);
  }
  return out;
}

// `ratio` is the new length over the old one. All channels move together so the image stays put.
export function stretch(chans: Float32Array[], ratio: number, sampleRate: number): Float32Array[] {
  if (Math.abs(ratio - 1) < 1e-4) return chans.map((c) => c.slice());
  return overlap(chans, Math.max(1, Math.round(chans[0].length * ratio)), (o) => o / ratio, sampleRate);
}

// Lays windows of the source over each other. `from` says which source sample belongs at an output sample.
function overlap(chans: Float32Array[], outLen: number, from: (out: number) => number, sampleRate: number): Float32Array[] {
  const len = chans[0].length;
  const win = Math.round(sampleRate * 0.06) & ~1, hop = win / 2, seek = Math.round(sampleRate * 0.012);
  const fade = new Float32Array(win);
  for (let i = 0; i < win; i++) fade[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / win);
  const mono = new Float32Array(len);
  for (const c of chans) for (let i = 0; i < len; i++) mono[i] += c[i];
  const out = chans.map(() => new Float32Array(outLen + win));
  const STEP = 8; // coarse search and correlation stride
  const score = (at: number, want: number, stride: number) => {
    let s = 0, e = 1e-9;
    for (let i = 0; i < hop; i += stride) { const x = mono[at + i] ?? 0; s += x * (mono[want + i] ?? 0); e += x * x; }
    return s / Math.sqrt(e);
  };
  // Where each attack of the source lands. The first sample of a file is not an attack.
  const hits = onsets(mono, sampleRate).map((s) => Math.round(s * sampleRate) - Math.round(sampleRate * 0.004)).filter((s) => s > hop).flatMap((src) => {
    let a = 0, b = outLen;
    if (from(0) > src || from(outLen) < src) return [];
    while (b - a > 1) { const m = (a + b) >> 1; from(m) < src ? (a = m) : (b = m); }
    return [{ src, out: b }];
  });
  let prev = 0, next = 0;
  for (let k = 0; k * hop < outLen; k++) {
    const pos = k * hop;
    let at = Math.round(from(pos)), lo = at - seek, hi = at + seek;
    while (next < hits.length && hits[next].out < pos) next++;
    const hit = hits[next], last = hits[next - 1];
    if (last) { lo = Math.max(lo, last.src); hi = Math.max(hi, lo); }
    if (hit) { hi = Math.min(hi, hit.src - win); lo = Math.min(lo, hi - seek); }
    if (hit && hit.out < pos + win) at = hit.src - (hit.out - pos);
    else if (k > 0) {
      const want = prev + hop; // where the last window would continue
      let best = -Infinity, pick = at;
      for (let d = lo; d <= hi; d += STEP) { const s = score(d, want, STEP); if (s > best) { best = s; pick = d; } }
      best = -Infinity;
      const mid = pick;
      for (let d = -STEP; d <= STEP; d++) { const s = score(mid + d, want, 4); if (s > best && mid + d <= hi) { best = s; pick = mid + d; } }
      at = pick;
    }
    prev = at;
    for (let c = 0; c < chans.length; c++) {
      const src = chans[c], dst = out[c], o = k * hop;
      for (let i = 0; i < win; i++) {
        const w = k === 0 && i < hop ? 1 : fade[i];
        dst[o + i] += (src[at + i] ?? 0) * w;
      }
    }
  }
  return out.map((c) => c.subarray(0, outLen).slice());
}

// Change pitch and keep the length.
export function transpose(chans: Float32Array[], semis: number, sampleRate: number): Float32Array[] {
  const r = Math.pow(2, semis / 12), n = chans[0].length;
  return stretch(chans, r, sampleRate).map((c) => { const o = new Float32Array(n); o.set(resample(c, r).subarray(0, n)); return o; });
}

// Follows a map of [seconds in the result, seconds in the source] pairs, joined by straight lines.
// With `tape` the pitch moves with the speed, otherwise it stays.
export function bend(chans: Float32Array[], map: number[], sampleRate: number, tape = false): Float32Array[] {
  const n = map.length / 2, outLen = Math.max(1, Math.round(map[map.length - 2] * sampleRate));
  let i = 0;
  const from = (o: number) => {
    const t = o / sampleRate;
    while (i > 0 && t < map[i * 2]) i--;
    while (i + 2 < n && t >= map[(i + 1) * 2]) i++;
    const x0 = map[i * 2], y0 = map[i * 2 + 1], w = map[(i + 1) * 2] - x0;
    return (y0 + (w > 0 ? ((t - x0) / w) * (map[(i + 1) * 2 + 1] - y0) : 0)) * sampleRate;
  };
  if (!tape) return overlap(chans, outLen, from, sampleRate);
  const out = chans.map(() => new Float32Array(outLen));
  for (let o = 0; o < outLen; o++) {
    const x = from(o), k = Math.floor(x), f = x - k;
    chans.forEach((ch, c) => { out[c][o] = hermite(ch[k - 1] ?? 0, ch[k] ?? 0, ch[k + 1] ?? 0, ch[k + 2] ?? 0, f); });
  }
  return out;
}
