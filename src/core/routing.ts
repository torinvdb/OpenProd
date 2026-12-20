import type { Route } from "./project.ts";

export const sources = { sine: "Sine LFO", triangle: "Triangle LFO", velocity: "Velocity", key: "Key position" };
export const targets = { cutoff: "Filter cutoff", pitch: "Oscillator pitch", pan: "Stereo pan" };
export const limits = { cutoff: 2400, pitch: 100, pan: 1 };
export const maxRoutes = 6;
export function validRoute(r: Route) {
  return r && Object.hasOwn(sources, r.source) && Object.hasOwn(targets, r.target)
    && Number.isFinite(r.amount) && Math.abs(r.amount) <= 1;
}

// Keep the sum of absolute depths within one destination's budget, even when
// two LFOs align. Existing per-note offsets and the original LFO take priority.
export function depths(routes: Route[], cutoffLfo: number, pitchLfo: number, pan: number) {
  const totals = { cutoff: 0, pitch: 0, pan: 0 };
  const used = { cutoff: cutoffLfo, pitch: pitchLfo, pan: Math.abs(pan) };
  for (const r of routes) totals[r.target] += Math.abs(r.amount);
  return routes.map(({ target, amount }) => amount * limits[target] *
    Math.max(0, 1 - used[target]) / Math.max(1, totals[target]));
}

// Symmetric raised-cosine blend across a loop boundary. Keep the loop period
// and the source file intact, including the original channel phase relationship.
export function smoothSeam(data: Float32Array, start: number, end: number, frames: number) {
  const n = Math.min(frames, Math.floor((end - start) / 4));
  if (n < 2) return;
  for (let i = 0; i < n; i++) {
    const a = start + i, b = end - 1 - i;
    const shift = (data[b] - data[a]) * 0.25 * (1 + Math.cos(Math.PI * i / (n - 1)));
    data[a] += shift;
    data[b] -= shift;
  }
}

const cache = new WeakMap<AudioBuffer, { key: string; buffer: AudioBuffer }>();
export function loopCopy(ctx: BaseAudioContext, source: AudioBuffer, start: number, end: number, ms: number) {
  const sr = source.sampleRate;
  const a = Math.max(0, Math.round(start * sr)), b = Math.min(source.length, Math.round(end * sr));
  const n = Math.round(sr * Math.min(ms, 30) / 1000);
  if (n < 2 || b - a < 8) return source;
  const key = [a, b, n].join("/");
  const hit = cache.get(source);
  if (hit?.key === key) return hit.buffer;
  const buffer = ctx.createBuffer(source.numberOfChannels, source.length, sr);
  for (let ch = 0; ch < source.numberOfChannels; ch++) {
    const data = buffer.getChannelData(ch);
    data.set(source.getChannelData(ch));
    smoothSeam(data, a, b, n);
  }
  cache.set(source, { key, buffer });
  return buffer;
}
