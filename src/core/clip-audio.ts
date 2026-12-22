import type { ClipAudio } from "./project.ts";
import { stretch, transpose } from "./stretch.ts";
import { tuneVoice, type Tune } from "./pitch.ts";

// How fast the source moves against the song: 1 is as recorded.
export const speedOf = (a: ClipAudio, bpm: number) => (a.warp === "off" || !a.bpm ? 1 : bpm / a.bpm);

export type Job = { ratio: number; semis: number; reverse: boolean; tune?: Tune };

// What has to be worked out before a clip can play. Null when the source plays as it is.
export function jobOf(a: ClipAudio, bpm: number, key?: { root: number; scale: string }): Job | null {
  const ratio = a.warp === "stretch" ? Math.round(1e5 / speedOf(a, bpm)) / 1e5 : 1;
  const tune = a.tune ? { ...a.tune, root: key?.root ?? 0, scale: key?.scale ?? "chromatic" } : undefined;
  const job = { ratio, semis: a.semis ?? 0, reverse: !!a.reverse, tune };
  return ratio === 1 && !job.semis && !job.reverse && !tune ? null : job;
}

export const jobKey = (s: string, j: Job) => `${s}|${j.ratio}|${j.semis}|${j.reverse ? 1 : 0}|${j.tune ? Object.values(j.tune).join(",") : ""}`;

export function work(chans: Float32Array[], sampleRate: number, j: Job): Float32Array[] {
  let out = chans;
  if (j.tune) out = tuneVoice(out, sampleRate, j.tune);
  if (j.semis) out = transpose(out, j.semis, sampleRate);
  if (j.ratio !== 1) out = stretch(out, j.ratio, sampleRate);
  if (j.reverse) out = out.map((c) => c.slice().reverse());
  return out;
}

// Where to read for a point `sec` seconds into the clip, in seconds of the buffer that plays.
// `ready` is whether the processed buffer is used. Until it is, the source plays at a matching speed.
export function readAt(a: ClipAudio, bpm: number, sec: number, ready: boolean) {
  const speed = speedOf(a, bpm);
  if (ready && a.warp === "stretch") return { at: a.off / speed + sec, rate: 1 };
  return { at: a.off + sec * speed, rate: speed };
}

// Gain at `sec` into a clip that lasts `len` seconds.
export function fadeAt(a: ClipAudio, sec: number, len: number) {
  const i = a.fadeIn > 0 ? Math.min(1, sec / a.fadeIn) : 1, o = a.fadeOut > 0 ? Math.min(1, (len - sec) / a.fadeOut) : 1;
  return Math.max(0, Math.min(i, o));
}
