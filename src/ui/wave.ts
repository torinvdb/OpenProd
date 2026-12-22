// Waveform drawing for recorded and imported audio.
const STEP = 128;
const cache = new WeakMap<AudioBuffer, Float32Array>();

// Lowest and highest sample of every 128, both channels together.
export function peaks(b: AudioBuffer): Float32Array {
  const hit = cache.get(b);
  if (hit) return hit;
  const n = Math.ceil(b.length / STEP), out = new Float32Array(n * 2), chans = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  for (let i = 0; i < n; i++) {
    let lo = 0, hi = 0;
    for (const c of chans) for (let k = i * STEP, e = Math.min(b.length, k + STEP); k < e; k++) { const v = c[k]; if (v < lo) lo = v; else if (v > hi) hi = v; }
    out[i * 2] = lo; out[i * 2 + 1] = hi;
  }
  cache.set(b, out);
  return out;
}

// Draws seconds `from`..`to` of a buffer into a box. `gain` scales the height, `env` shapes it (fades).
export function drawWave(g: CanvasRenderingContext2D, b: AudioBuffer, from: number, to: number, x: number, y: number, w: number, h: number, gain = 1, env?: (k: number) => number) {
  const p = peaks(b), n = p.length / 2, per = b.sampleRate / STEP, mid = y + h / 2;
  g.beginPath();
  const low: number[] = [];
  const cols = Math.max(1, Math.ceil(w));
  for (let i = 0; i <= cols; i++) {
    const a = Math.floor((from + ((to - from) * i) / cols) * per), e = Math.max(a + 1, Math.floor((from + ((to - from) * (i + 1)) / cols) * per));
    let lo = 0, hi = 0;
    for (let k = Math.max(0, Math.min(a, e)); k < Math.min(n, e); k++) { if (p[k * 2] < lo) lo = p[k * 2]; if (p[k * 2 + 1] > hi) hi = p[k * 2 + 1]; }
    const v = gain * (env ? env(i / cols) : 1), px = x + (w * i) / cols;
    g.lineTo(px, mid - Math.max(0.6, Math.min(1, hi * v) * (h / 2)));
    low.push(mid + Math.max(0.6, Math.min(1, -lo * v) * (h / 2)));
  }
  for (let i = cols; i >= 0; i--) g.lineTo(x + (w * i) / cols, low[i]);
  g.closePath();
  g.fill();
}
