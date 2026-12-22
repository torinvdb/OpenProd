// Time stretch by overlapping short windows of the source (WSOLA). Each new window is
// nudged to where it lines up best with the one before, which keeps beats and voices intact.
// Pure functions over Float32Arrays, so they run in a worker, offline and in tests.

export function resample(ch: Float32Array, step: number): Float32Array {
  const n = Math.max(1, Math.floor(ch.length / step)), out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    // Four-point Hermite interpolation.
    const x = i * step, k = Math.floor(x), f = x - k;
    const a = ch[k - 1] ?? ch[0], b = ch[k] ?? 0, c = ch[k + 1] ?? b, d = ch[k + 2] ?? c;
    const c1 = (c - a) / 2, c2 = a - 2.5 * b + 2 * c - d / 2, c3 = (d - a) / 2 + 1.5 * (b - c);
    out[i] = ((c3 * f + c2) * f + c1) * f + b;
  }
  return out;
}

// `ratio` is the new length over the old one. All channels move together so the image stays put.
export function stretch(chans: Float32Array[], ratio: number, sampleRate: number): Float32Array[] {
  const len = chans[0].length, outLen = Math.max(1, Math.round(len * ratio));
  if (Math.abs(ratio - 1) < 1e-4) return chans.map((c) => c.slice());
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
  let prev = 0;
  for (let k = 0; k * hop < outLen; k++) {
    let at = Math.round((k * hop) / ratio);
    if (k > 0) {
      const want = prev + hop; // where the last window would continue
      let best = -Infinity, pick = at;
      for (let d = -seek; d <= seek; d += STEP) { const s = score(at + d, want, STEP); if (s > best) { best = s; pick = at + d; } }
      best = -Infinity;
      const mid = pick;
      for (let d = -STEP; d <= STEP; d++) { const s = score(mid + d, want, 4); if (s > best) { best = s; pick = mid + d; } }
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
