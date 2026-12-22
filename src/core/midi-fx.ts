import type { Note } from "./project.ts";
import { CHORDS, SCALES, chordOn } from "./scales.ts";

// Effects that change notes before the instrument hears them. The clip keeps the notes you wrote.
// Pure functions of the notes and the beat, so an export plays exactly what you heard.
export type NoteFxType = "arp" | "chord" | "scale";
export type NoteFx = { id: string; type: NoteFxType; on: boolean; p: Record<string, number> };
export type FxNote = { t: number; d: number; p: number; v: number; params?: Record<string, number | string> };
type Key = { root: number; scale: string } | undefined;

export const NOTE_FX_LABEL: Record<NoteFxType, string> = { arp: "Arpeggiator", chord: "Chord", scale: "Scale" };
export const NOTE_FX_ABOUT: Record<NoteFxType, string> = {
  arp: "Play held notes one after another, in time.",
  chord: "Turn each note into a chord.",
  scale: "Move wrong notes onto the key.",
};
export const NOTE_FX_DEFAULTS: Record<NoteFxType, Record<string, number>> = {
  arp: { rate: 0.25, mode: 0, octaves: 1, gate: 0.8, hold: 0 },
  chord: { shape: 0, inversion: 0, strum: 0, octave: 0 },
  scale: { own: 0, root: 0, scale: 1, shift: 0 },
};
export const ARP_MODES = ["Up", "Down", "Up and down", "As played", "Random", "Whole chord"];
export const SCALE_IDS = Object.keys(SCALES);

const EPS = 1e-6;
const major = { root: 0, scale: "major" };

function chordNotes(p: Record<string, number>, key: Key, pitch: number): number[] {
  const shape = CHORDS[Math.round(p.shape)] ?? CHORDS[0];
  const out = chordOn(pitch, shape[0], key && key.scale !== "chromatic" ? key : major);
  for (let i = 0; i < Math.min(p.inversion, out.length - 1); i++) out[i] += 12;
  return out.sort((a, b) => a - b).map((n) => n + 12 * Math.round(p.octave)).filter((n) => n >= 0 && n <= 127);
}

function scaleNote(p: Record<string, number>, key: Key, pitch: number): number {
  const k = p.own ? { root: Math.round(p.root), scale: SCALE_IDS[Math.round(p.scale)] ?? "minor" } : key;
  const steps = SCALES[k?.scale ?? "chromatic"] ?? SCALES.chromatic, root = k?.root ?? 0;
  let n = pitch;
  for (let d = 0; d < 7; d++) {
    if (steps.includes((((pitch - d - root) % 12) + 12) % 12)) { n = pitch - d; break; }
    if (steps.includes((((pitch + d - root) % 12) + 12) % 12)) { n = pitch + d; break; }
  }
  return Math.min(127, Math.max(0, n + Math.round(p.shift)));
}

// What one played note becomes in a chord or scale device: its pitches and how much later each one starts, in beats.
function spread(f: NoteFx, key: Key, pitch: number): [number, number][] {
  if (f.type === "scale") return [[scaleNote(f.p, key, pitch), 0]];
  return chordNotes(f.p, key, pitch).map((n, i) => [n, i * f.p.strum]);
}

const dice = (k: number) => { const x = Math.sin(k * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

// The notes an arpeggiator plays on its step number `idx`, given what is held. `seed` picks the random ones.
export function arpStep(p: Record<string, number>, held: FxNote[], idx: number, seed = idx): FxNote[] {
  const mode = Math.round(p.mode), up = [...held].sort((a, b) => a.p - b.p || a.t - b.t);
  const base = mode === 3 ? [...held].sort((a, b) => a.t - b.t || a.p - b.p) : up;
  const oct = Math.max(1, Math.round(p.octaves));
  if (mode === 5) { const o = (((idx % oct) + oct) % oct) * 12; return base.map((n) => ({ ...n, p: n.p + o })).filter((n) => n.p <= 127); }
  let all = Array.from({ length: oct }, (_, o) => base.map((n) => ({ ...n, p: n.p + o * 12 }))).flat().filter((n) => n.p <= 127);
  if (!all.length) return [];
  if (mode === 1) all.reverse();
  if (mode === 2 && all.length > 2) all = [...all, ...all.slice(1, -1).reverse()];
  return [all[mode === 4 ? Math.floor(dice(seed) * all.length) : ((idx % all.length) + all.length) % all.length]];
}

export const active = (fx: NoteFx[] | undefined) => (fx ?? []).filter((f) => f.on);

// Notes that start in [from, to) once `raw` has gone through every device.
export function runNoteFx(fx: NoteFx[], key: Key, raw: FxNote[], from: number, to: number): FxNote[] {
  // Notes that sound anywhere in [a, b) after device `i`.
  const pull = (i: number, a: number, b: number): FxNote[] => {
    if (i < 0) return raw.filter((n) => n.t < b && n.t + n.d > a);
    const f = fx[i], out: FxNote[] = [];
    if (f.type !== "arp") {
      for (const n of pull(i - 1, a - 4 * (f.p.strum ?? 0), b)) for (const [p, later] of spread(f, key, n.p)) if (n.t + later < b && n.d > later) out.push({ ...n, p, t: n.t + later, d: n.d - later });
      return out;
    }
    const rate = Math.max(1 / 32, f.p.rate), len = rate * f.p.gate, src = pull(i - 1, a - len, b);
    for (let k = Math.floor((a - len) / rate + EPS); k * rate < b - EPS; k++) {
      const t = k * rate;
      if (t + len <= a) continue;
      const held = src.filter((n) => n.t <= t + EPS && n.t + n.d > t + EPS);
      if (!held.length) continue;
      // A new note starts the pattern over, so every chord begins from its first note.
      const first = Math.ceil((Math.max(...held.map((n) => n.t)) - EPS) / rate);
      for (const n of arpStep(f.p, held, k - first, k)) out.push({ ...n, t, d: len });
    }
    return out;
  };
  return pull(fx.length - 1, from, to).filter((n) => n.t >= from - 1e-9 && n.t < to - 1e-9).sort((a, b) => a.t - b.t || a.p - b.p);
}

// One held key, for live playing: the chord and scale devices of a chain, without the arpeggiator.
export function mapPitch(fx: NoteFx[], key: Key, pitch: number): [number, number][] {
  let out: [number, number][] = [[pitch, 0]];
  for (const f of fx) if (f.type !== "arp") out = out.flatMap(([p, later]) => spread(f, key, p).map(([q, l]) => [q, later + l] as [number, number]));
  const seen = new Set<number>();
  return out.filter(([p]) => !seen.has(p) && !!seen.add(p));
}

export function validNoteFx(list: unknown): list is NoteFx[] {
  return Array.isArray(list) && list.length <= 16 && list.every((f) => f && typeof f.id === "string" && typeof f.type === "string" && Object.hasOwn(NOTE_FX_DEFAULTS, f.type) && typeof f.on === "boolean" &&
    f.p && Object.values(f.p).every((v) => Number.isFinite(v)) && Object.keys(NOTE_FX_DEFAULTS[f.type as NoteFxType]).every((k) => Number.isFinite(f.p[k])) && (f.type !== "arp" || (f.p.rate >= 1 / 32 && f.p.octaves <= 6 && f.p.gate <= 4)));
}

// The notes a block on the timeline ends up playing, with loops written out. Times count from the start of the block.
export function played(fx: NoteFx[] | undefined, key: Key, clip: { len: number; notes: Note[] }, pl: { len: number; off?: number }): Note[] {
  const on = active(fx), off = pl.off ?? 0, raw = on.length ? clip.notes.filter((n) => n.t < clip.len) : clip.notes, out: Note[] = [];
  for (let o = Math.floor(off / clip.len) * clip.len - off; o < pl.len; o += clip.len)
    for (const n of on.length ? runNoteFx(on, key, raw, 0, clip.len) : raw) if (o + n.t >= -1e-9 && o + n.t < pl.len) out.push({ t: o + n.t, d: n.d, p: n.p, v: n.v });
  return out;
}
