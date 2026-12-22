import type { ClipAudio, Mark, NoteFix } from "./project.ts";
import { bend, stretch, transpose } from "./stretch.ts";
import { tuneVoice, type Tune } from "./pitch.ts";
import type { TimeMap } from "./time.ts";

// How fast the source moves against the song: 1 is as recorded.
export const speedOf = (a: ClipAudio, bpm: number) => (a.warp === "off" || !a.bpm ? 1 : bpm / a.bpm);
export const follows = (a: ClipAudio) => a.warp !== "off" && !!a.bpm;

export type Job = {
  ratio: number; semis: number; reverse: boolean; tune?: Tune; fix?: NoteFix[];
  map?: number[]; // pairs of seconds: in the result, in the source
  tape?: boolean; // the map changes the pitch along with the speed
};

export const jobKey = (s: string, j: Job) => [s, j.ratio, j.semis, j.reverse ? 1 : 0, j.tune ? Object.values(j.tune).join(",") : "",
  j.fix?.map((f) => [f.a, f.b, f.st, f.flat].join(",")).join(";") ?? "", j.map ? (j.tape ? "t" : "s") + j.map.join(",") : ""].join("|");

export function work(chans: Float32Array[], sampleRate: number, j: Job): Float32Array[] {
  let out = chans;
  if (j.tune || j.fix?.length) out = tuneVoice(out, sampleRate, j.tune, j.fix);
  if (j.semis) out = transpose(out, j.semis, sampleRate);
  if (j.map) {
    if (j.reverse) out = out.map((c) => c.slice().reverse());
    return bend(out, j.map, sampleRate, j.tape);
  }
  if (j.ratio !== 1) out = stretch(out, j.ratio, sampleRate);
  if (j.reverse) out = out.map((c) => c.slice().reverse());
  return out;
}

// ---------- takes ----------

// The take the clip edits. Its latest changes are on the clip itself.
export function takeIndex(a: ClipAudio): number {
  if (a.take !== undefined && a.takes?.[a.take]) return a.take;
  return a.takes?.findIndex((k) => k.s === a.s && Math.abs(k.off - a.off) < 1e-3) ?? -1;
}
// Writes the clip's own edits back into the take they belong to.
export function stash(a: ClipAudio) {
  const i = takeIndex(a), k = a.takes?.[i];
  if (!k) return;
  a.take = i;
  k.s = a.s; k.off = a.off;
  if (a.marks?.length) k.marks = a.marks; else delete k.marks;
  if (a.fix?.length) k.fix = a.fix; else delete k.fix;
}
export function useTake(a: ClipAudio, i: number) { stash(a); loadTake(a, i); }
export function loadTake(a: ClipAudio, i: number) {
  const k = a.takes?.[i];
  if (!k) return;
  a.take = i; a.s = k.s; a.off = k.off;
  if (k.marks) a.marks = k.marks; else delete a.marks;
  if (k.fix) a.fix = k.fix; else delete a.fix;
}
// Plays take `take` between two beats and leaves the rest of the clip as it was.
export function paintComp(a: ClipAudio, len: number, from: number, to: number, take: number) {
  stash(a);
  const old = a.comp?.length ? a.comp : [{ at: 0, take: Math.max(0, takeIndex(a)) }];
  const at = (b: number) => [...old].reverse().find((c) => c.at <= b + 1e-6)?.take ?? old[0].take;
  const cuts = [...new Set([0, from, to, ...old.map((c) => c.at)])].filter((b) => b >= 0 && b < len - 1e-6).sort((x, y) => x - y);
  const next = cuts.map((b) => ({ at: b, take: b >= from - 1e-6 && b < to - 1e-6 ? take : at(b) }));
  a.comp = next.filter((c, i) => i === 0 || c.take !== next[i - 1].take);
}
// Removes a take and closes the gap in the numbering.
export function dropTake(a: ClipAudio, i: number) {
  if (!a.takes || a.takes.length < 2) return;
  stash(a);
  const was = takeIndex(a);
  a.takes.splice(i, 1);
  if (a.comp) {
    const c = a.comp.map((x) => ({ at: x.at, take: x.take === i ? Math.min(i, a.takes!.length - 1) : x.take > i ? x.take - 1 : x.take }));
    a.comp = c.filter((x, n) => n === 0 || x.take !== c[n - 1].take);
    if (a.comp.length < 2) { const only = a.comp[0]?.take ?? 0; delete a.comp; loadTake(a, only); return; }
  }
  loadTake(a, was === i ? Math.min(i, a.takes.length - 1) : was > i ? was - 1 : was);
}
// The stretches of a clip and what each one plays, in beats of the clip.
export type Part = { from: number; to: number; audio: ClipAudio; take: number };
export function partsOf(a: ClipAudio, len: number): Part[] {
  const me = takeIndex(a);
  if (!a.comp?.length || !a.takes?.length) return [{ from: 0, to: len, audio: a, take: me }];
  return a.comp.flatMap((c, i) => {
    const to = Math.min(len, a.comp![i + 1]?.at ?? len), k = a.takes![c.take];
    if (!k || to <= c.at) return [];
    return [{ from: c.at, to, take: c.take, audio: c.take === me ? a : { ...a, s: k.s, off: k.off, marks: k.marks, fix: k.fix } }];
  });
}

// ---------- time ----------

// Seconds of the source heard at a beat of a clip that follows the tempo.
export function sourceAt(a: ClipAudio, beat: number): number {
  const per = 60 / (a.bpm ?? 120), m = a.marks;
  if (!m?.length) return a.off + beat * per;
  if (beat <= m[0].b) return m[0].s - (m[0].b - beat) * per;
  for (let i = 1; i < m.length; i++) if (beat <= m[i].b) return m[i - 1].s + ((beat - m[i - 1].b) / (m[i].b - m[i - 1].b)) * (m[i].s - m[i - 1].s);
  const e = m[m.length - 1];
  return e.s + (beat - e.b) * per;
}
// The beat where a second of the source is heard.
export function beatOf(a: ClipAudio, sec: number): number {
  const per = 60 / (a.bpm ?? 120), m = a.marks;
  if (!m?.length) return (sec - a.off) / per;
  if (sec <= m[0].s) return m[0].b - (m[0].s - sec) / per;
  for (let i = 1; i < m.length; i++) if (sec <= m[i].s) return m[i - 1].b + ((sec - m[i - 1].s) / (m[i].s - m[i - 1].s)) * (m[i].b - m[i - 1].b);
  const e = m[m.length - 1];
  return e.b + (sec - e.s) / per;
}
export const tidyMarks = (m: Mark[]) => m.sort((x, y) => x.b - y.b).filter((k, i, all) => i === 0 || (k.b - all[i - 1].b > 0.01 && k.s - all[i - 1].s > 0.005));

const PAD = 0.05; // seconds made on both sides of a bent clip, for crossfades
const r5 = (v: number) => Math.round(v * 1e5) / 1e5;

// How one part of a clip plays when its clip starts at `base` beats of the song. `read` gives the place in
// the finished audio for a beat of the clip. `raw` does the same for the plain source, used until the work is done.
export type Plan = { job: Job | null; rate: number; read: (beat: number) => number; rawRate: number; raw: (beat: number) => number };
export function planOf(a: ClipAudio, from: number, to: number, base: number, time: TimeMap, key?: { root: number; scale: string }): Plan {
  const tune = a.tune ? { ...a.tune, root: key?.root ?? 0, scale: key?.scale ?? "chromatic" } : undefined;
  const fix = a.fix?.length ? a.fix : undefined;
  const job: Job = { ratio: 1, semis: a.semis ?? 0, reverse: !!a.reverse, tune, fix };
  const plain = !job.semis && !job.reverse && !tune && !fix;
  const zero = time.sec(base), sec = (b: number) => time.sec(base + b) - zero;
  if (!follows(a)) {
    const read = (b: number) => a.off + sec(b);
    return { job: plain ? null : job, rate: 1, read, rawRate: 1, raw: read };
  }
  const raw = (b: number) => sourceAt(a, b), bpm = a.marks?.length ? null : time.steady(base + from, base + to);
  if (bpm !== null) {
    const speed = speedOf(a, bpm);
    if (a.warp === "repitch") return { job: plain ? null : job, rate: speed, read: raw, rawRate: speed, raw };
    job.ratio = r5(1 / speed);
    return { job: plain && job.ratio === 1 ? null : job, rate: 1, read: (b) => raw(b) / speed, rawRate: speed, raw };
  }
  // Warp markers or a changing tempo: the source is bent along straight lines between these points.
  const span = Math.max(1e-6, sec(to) - sec(from)), lead = 60 / time.bpm(base + from), tail = 60 / time.bpm(base + to);
  const pts = [from - PAD / lead, from, ...(a.marks ?? []).map((m) => m.b), ...time.bends(base + from, base + to).map((b) => b - base), to, to + PAD / tail];
  const start = sec(from), map: number[] = [];
  for (const b of [...new Set(pts)].filter((b) => b >= pts[0] && b <= pts[pts.length - 1]).sort((x, y) => x - y)) map.push(r5(sec(b) - start + PAD), r5(raw(b)));
  // A performance recorded over tempo changes already fits them.
  if (map.every((_, i) => i < 4 || i > map.length - 3 || i % 2 || Math.abs(map[i + 1] - map[i - 1] - (map[i] - map[i - 2])) < 3e-4)) return { job: plain ? null : job, rate: 1, read: (b) => raw(from) + sec(b) - start, rawRate: 1, raw };
  Object.assign(job, { map, tape: a.warp === "repitch" });
  const rate = Math.min(8, Math.max(0.05, (raw(to) - raw(from)) / span));
  return { job, rate: 1, read: (b) => PAD + sec(b) - start, rawRate: rate, raw };
}

// Straight pieces of the source under a clip, for drawing: beats of the clip and seconds of the source as played.
export function pieces(a: ClipAudio, len: number, base: number, time: TimeMap): { from: number; to: number; s0: number; s1: number; part: Part }[] {
  return partsOf(a, len).flatMap((part) => {
    const at = planOf(part.audio, part.from, part.to, base, time).raw, bends = follows(part.audio) ? (part.audio.marks ?? []).map((m) => m.b) : time.bends(base + part.from, base + part.to).map((b) => b - base);
    const cuts = [part.from, ...bends.filter((b) => b > part.from && b < part.to), part.to];
    return cuts.slice(1).map((to, i) => ({ from: cuts[i], to, s0: at(cuts[i]), s1: at(to), part }));
  });
}

// Gain at `sec` into a clip that lasts `len` seconds.
export function fadeAt(a: ClipAudio, sec: number, len: number) {
  const i = a.fadeIn > 0 ? Math.min(1, sec / a.fadeIn) : 1, o = a.fadeOut > 0 ? Math.min(1, (len - sec) / a.fadeOut) : 1;
  return Math.max(0, Math.min(i, o));
}
