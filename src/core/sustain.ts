// Lets a sampled note last longer than its recording. A bowed, blown or held sound gets a loop with a crossfade baked
// in. A sound that dies away on its own, like a piano or a pluck, gets none.
// `sure` means the instrument is known to sustain, so a slow beat between its voices is not taken for a decay.
export type Hold = { start: number; end: number; chans: Float32Array[] }; // the loop in samples, and audio up to its end

const db = (v: number) => 20 * Math.log10(Math.max(1e-6, v));

export function findHold(src: Float32Array[], sr: number, sure = false): Hold | null {
  const x = src[0], win = Math.round(sr * 0.05), n = Math.floor(x.length / win);
  if (n < 16) return null;
  const level = Array.from({ length: n }, (_, k) => { let e = 0; for (let i = k * win; i < (k + 1) * win; i++) e += x[i] * x[i]; return db(Math.sqrt(e / win)); });
  const part = (a: number, b: number) => { const v = level.slice(Math.floor(a * n), Math.ceil(b * n)).sort((p, q) => p - q); return v[v.length >> 1]; };
  const peak = Math.max(...level), early = part(0.25, 0.4), late = part(0.55, 0.7);
  if (late < -60 || peak - late > 12 || early - late > (sure ? 9 : 3)) return null;
  // The loop ends before the recording starts to fade out.
  let last = Math.floor(0.7 * n);
  while (last + 1 < n && Math.abs(level[last + 1] - late) < 3) last++;
  const end = Math.max(Math.floor(0.6 * n), last - 1) * win, fade = Math.round(Math.min(0.3, (0.12 * x.length) / sr) * sr);
  const low = Math.floor(0.22 * x.length), high = Math.floor(end * 0.5);
  if (high - fade < 0 || high <= low) return null;
  // Of all starting points, take the one where the wave looks most like the wave at the end.
  const len = Math.min(fade, Math.round(0.05 * sr)), a0 = end - len;
  const alike = (s: number, step: number) => {
    let ab = 0, aa = 1e-9, bb = 1e-9;
    for (let i = 0; i < len; i += step) { const p = x[a0 + i], q = x[s - len + i]; ab += p * q; aa += p * p; bb += q * q; }
    return ab / Math.sqrt(aa * bb);
  };
  let best = -2, start = high;
  for (let s = Math.max(low, fade); s < high; s += 6) { const r = alike(s, 12); if (r > best) { best = r; start = s; } }
  best = -2;
  for (let s = start - 8, to = start + 8, at = start; s <= to; s++) { if (s < fade) continue; const r = alike(s, 1); if (r > best) { best = r; at = s; } if (s === to) start = at; }
  const chans = src.map((c) => {
    const out = c.slice(0, end + 1);
    let ab = 0, aa = 1e-9, bb = 1e-9;
    for (let i = 0; i < fade; i++) { const p = c[end - fade + i], q = c[start - fade + i]; ab += p * q; aa += p * p; bb += q * q; }
    const r = Math.max(-0.5, ab / Math.sqrt(aa * bb));
    // Keep the loudness level through the crossfade, however alike the two sides are.
    for (let i = 0; i < fade; i++) { const k = (i + 1) / fade, g = 1 / Math.sqrt((1 - k) ** 2 + k * k + 2 * k * (1 - k) * r); out[end - fade + i] = g * ((1 - k) * c[end - fade + i] + k * c[start - fade + i]); }
    out[end] = c[start];
    return out;
  });
  return { start, end, chans };
}

type Looped = { buffer: AudioBuffer; start: number; end: number } | null;
const cache = [new WeakMap<AudioBuffer, Looped>(), new WeakMap<AudioBuffer, Looped>()];
// The looped version of a sample, in seconds, or null when it should end by itself.
export function holdOf(ctx: BaseAudioContext, b: AudioBuffer, sure = false) {
  const hit = cache[+sure].get(b);
  if (hit !== undefined) return hit;
  const h = findHold(Array.from({ length: b.numberOfChannels }, (_, c) => b.getChannelData(c)), b.sampleRate, sure);
  let out: Looped = null;
  if (h) {
    const buffer = ctx.createBuffer(h.chans.length, h.chans[0].length, b.sampleRate);
    h.chans.forEach((c, i) => buffer.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    out = { buffer, start: h.start / b.sampleRate, end: h.end / b.sampleRate };
  }
  cache[+sure].set(b, out);
  return out;
}
// Multisampled instruments hold by default. Single samples and layers only when asked, because they are often loops or hits.
export const holds = (p: { hold?: boolean; zones?: unknown[]; layered?: boolean }) => p.hold ?? (!!p.zones?.length && !p.layered);
