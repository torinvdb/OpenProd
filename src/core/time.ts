import type { Project } from "./project.ts";

// Where beats fall in seconds and in bars. A beat is always a quarter note.
// The song starts at `bpm` and `sig`. `tempo` and `sigs` hold the changes after that.
export type TempoPoint = { beat: number; bpm: number; glide?: boolean }; // glide: move evenly to the next point
export type SigChange = { bar: number; sig: [number, number] }; // bar counts from 0

type Tempo = Pick<Project, "bpm" | "tempo">;
type Bars = Pick<Project, "sig" | "sigs">;

type Leg = { at: number; sec: number; from: number; to: number; len: number }; // len is Infinity for the last leg

// Seconds for `x` beats into a leg. A glide is even per beat, so the time is a logarithm.
const legSec = (g: Leg, x: number) => {
  const k = (g.to - g.from) / g.len;
  return Math.abs(k) < 1e-9 ? (60 * x) / g.from : (60 / k) * Math.log(1 + (k * x) / g.from);
};
const legBeat = (g: Leg, s: number) => {
  const k = (g.to - g.from) / g.len;
  return Math.abs(k) < 1e-9 ? (s * g.from) / 60 : (g.from * (Math.exp((s * k) / 60) - 1)) / k;
};

export class TimeMap {
  private legs: Leg[];
  constructor(p: Tempo) {
    const pts = [...(p.tempo ?? [])].filter((x) => x.beat >= 0 && x.bpm > 0).sort((a, b) => a.beat - b.beat);
    if (!pts.length || pts[0].beat > 0) pts.unshift({ beat: 0, bpm: p.bpm });
    let sec = 0;
    this.legs = pts.map((t, i) => {
      const next = pts[i + 1], len = next ? next.beat - t.beat : Infinity;
      const leg = { at: t.beat, sec, from: t.bpm, to: next && t.glide ? next.bpm : t.bpm, len };
      if (next && len > 0) sec += legSec(leg, len);
      return leg;
    }).filter((g) => g.len > 0);
  }
  private find(v: number, k: "at" | "sec") {
    let i = this.legs.length - 1;
    while (i > 0 && this.legs[i][k] > v) i--;
    return this.legs[i];
  }
  // Count-in beats before the song run at its first tempo.
  sec(beat: number): number {
    const g = this.find(beat, "at"), x = beat - g.at;
    return x < 0 ? (60 * x) / g.from : g.sec + legSec(g, x);
  }
  beat(sec: number): number {
    const g = this.find(sec, "sec"), s = sec - g.sec;
    return g.at + (s < 0 ? (s * g.from) / 60 : legBeat(g, s));
  }
  bpm(beat: number): number {
    const g = this.find(beat, "at");
    return g.from + (g.to - g.from) * (g.len === Infinity ? 0 : Math.max(0, beat - g.at) / g.len);
  }
  // The one tempo between two beats, or null when it changes on the way.
  steady(from: number, to: number): number | null {
    const v = this.legs.filter((g) => g.at < to - 1e-9 && g.at + g.len > from + 1e-9);
    if (!v.length) return this.legs[0].from;
    return v.every((g) => g.from === v[0].from && g.to === v[0].from) ? v[0].from : null;
  }
  // Beats between `from` and `to` where the time map bends, close enough together that straight lines fit.
  bends(from: number, to: number): number[] {
    const out: number[] = [];
    for (const g of this.legs) {
      if (g.at > from && g.at < to) out.push(g.at);
      if (g.from === g.to) continue;
      const end = Math.min(to, g.at + g.len);
      for (let b = Math.floor(Math.max(from, g.at) * 2) / 2 + 0.5; b < end; b += 0.5) if (b > g.at) out.push(b);
    }
    return out;
  }
}

const maps = new WeakMap<object, { key: string; map: TimeMap }>();
// The map of a song, kept until its tempo changes.
export function timeMap(p: Tempo): TimeMap {
  const key = p.tempo?.length ? `${p.bpm}|${p.tempo.map((t) => `${t.beat},${t.bpm},${t.glide ? 1 : 0}`).join(";")}` : String(p.bpm);
  const hit = maps.get(p);
  if (hit?.key === key) return hit.map;
  const map = new TimeMap(p);
  maps.set(p, { key, map });
  return map;
}
const flats = new Map<number, TimeMap>();
// One tempo from start to end, for the clip grid.
export function flatTime(bpm: number) {
  let m = flats.get(bpm);
  if (!m) { if (flats.size > 50) flats.clear(); flats.set(bpm, (m = new TimeMap({ bpm }))); }
  return m;
}

// ---------- bars ----------

export const barLen = (sig: [number, number]) => (sig[0] * 4) / sig[1];
export type Bar = { bar: number; start: number; len: number; sig: [number, number] };

function runs(p: Bars) {
  const out = [{ bar: 0, start: 0, sig: p.sig }];
  for (const c of [...(p.sigs ?? [])].sort((a, b) => a.bar - b.bar)) {
    const last = out[out.length - 1];
    if (c.bar <= 0) { out[0] = { bar: 0, start: 0, sig: c.sig }; continue; }
    if (c.bar === last.bar) last.sig = c.sig;
    else out.push({ bar: c.bar, start: last.start + (c.bar - last.bar) * barLen(last.sig), sig: c.sig });
  }
  return out;
}

export function barAt(p: Bars, beat: number): Bar {
  const all = runs(p);
  let i = all.length - 1;
  while (i > 0 && all[i].start > beat + 1e-6) i--;
  const r = all[i], len = barLen(r.sig), n = Math.floor((beat - r.start) / len + 1e-6);
  return { bar: r.bar + n, start: r.start + n * len, len, sig: r.sig };
}
export function barStart(p: Bars, bar: number): number {
  const all = runs(p);
  let i = all.length - 1;
  while (i > 0 && all[i].bar > bar) i--;
  return all[i].start + (bar - all[i].bar) * barLen(all[i].sig);
}
export const floorBar = (p: Bars, beat: number) => barAt(p, beat).start;
export function ceilBar(p: Bars, beat: number) {
  const b = barAt(p, beat);
  return beat - b.start < 1e-6 ? b.start : b.start + b.len;
}
export function roundBar(p: Bars, beat: number) {
  const b = barAt(p, beat);
  return beat - b.start < b.len / 2 ? b.start : b.start + b.len;
}
// Every bar that starts in [from, to).
export function bars(p: Bars, from: number, to: number): Bar[] {
  const out: Bar[] = [];
  let b = barAt(p, Math.max(0, from));
  if (b.start < from - 1e-6) b = barAt(p, b.start + b.len);
  while (b.start < to - 1e-9 && out.length < 20000) { out.push(b); b = barAt(p, b.start + b.len); }
  return out;
}
export const evenBars = (p: Bars) => !p.sigs?.length;

// Where the metronome clicks: once per note of the lower number. 6/8, 9/8 and 12/8 also stress each group of three.
export function clicks(p: Bars, from: number, to: number): { beat: number; level: 0 | 1 | 2 }[] {
  const out: { beat: number; level: 0 | 1 | 2 }[] = [];
  for (let b = barAt(p, from); b.start < to; b = barAt(p, b.start + b.len)) {
    const [n, d] = b.sig, step = 4 / d, threes = d >= 8 && n % 3 === 0 && n > 3;
    for (let i = 0; i < n; i++) {
      const beat = b.start + i * step;
      if (beat >= from - 1e-9 && beat < to - 1e-9) out.push({ beat, level: i === 0 ? 2 : threes && i % 3 === 0 ? 1 : 0 });
    }
  }
  return out;
}

// Bar, beat and sixteenth, counted from 1, the way the display shows them.
export function position(p: Bars, beat: number): [number, number, number] {
  const b = barAt(p, beat), unit = 4 / b.sig[1], x = Math.max(0, beat - b.start), n = Math.floor(x / unit + 1e-6);
  return [b.bar + 1, n + 1, Math.floor((x - n * unit) * 4 + 1e-6) + 1];
}

export const SIGS: [number, number][] = [[4, 4], [3, 4], [2, 4], [5, 4], [6, 4], [7, 4], [6, 8], [7, 8], [9, 8], [12, 8], [5, 8]];
export const validSig = (s: unknown): s is [number, number] => Array.isArray(s) && s.length === 2 && Number.isInteger(s[0]) && s[0] >= 1 && s[0] <= 32 && [1, 2, 4, 8, 16].includes(s[1]);
