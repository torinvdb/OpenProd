import { defaultDrums, defaultSynth, newClip, newTrack, uid, type AutoLane, type AutoTarget, type DrumPad, type Note, type Project, type SamplerParams, type SynthParams, type Track } from "../core/project.ts";
import { factoryInsts } from "../sounds/library.ts";
import type { View } from "../ui/app.ts";

// Helpers for writing songs as code, one step at a time. The guided build in the app
// plays these steps back so people can watch a track come together.

export type Step = {
  title: string;
  say: string; // one or two plain sentences shown on screen
  view?: View;
  detail?: "clip" | "device";
  track?: string; // track name to select
  clip?: string; // clip name to select
  apply(p: Project): void;
};

export type Song = { id: string; name: string; about: string; steps: Step[]; start(): Project };

export const bar = (n: number) => (n - 1) * 4; // bar number (from 1) to beats

export function emptySong(name: string, bpm: number, scenes: string[], key?: Project["key"]): Project {
  return {
    version: 1, name, bpm, ...(key ? { key } : {}), swing: 0, sig: [4, 4], scenes, tracks: [],
    master: { vol: 0, glue: 0, ceiling: -1, eqLow: 0, eqHigh: 0 }, arrangeLen: 112,
  };
}

export const T = (p: Project, name: string) => {
  const t = p.tracks.find((x) => x.name === name);
  if (!t) throw new Error(`no track ${name}`);
  return t;
};

export function synthTrack(p: Project, name: string, hue: number, params: Partial<SynthParams>, vol = -8): Track {
  const t = newTrack(name, { type: "synth", params: { ...defaultSynth(), ...params } }, hue, p.scenes.length);
  t.vol = vol;
  p.tracks.push(t);
  return t;
}

// Sampler track playing a factory instrument, such as "steel-guitar".
export function samplerTrack(p: Project, name: string, hue: number, inst: string, params: Partial<SamplerParams> = {}, vol = -8): Track {
  const lib = factoryInsts.find((i) => i.id === `factory/${inst}`);
  if (!lib) throw new Error(`no factory instrument ${inst}`);
  const t = newTrack(name, { type: "sampler", params: { root: 60, a: 0.002, r: 0.3, gain: 0.85, loop: false, zones: lib.zones, name: lib.name, ...params } }, hue, p.scenes.length);
  t.vol = vol;
  p.tracks.push(t);
  return t;
}

// Drum track with factory samples on named pads.
export function drumTrack(p: Project, name: string, hue: number, pads: Partial<Record<string, string | Partial<DrumPad>>>, vol = -6): Track {
  const params = defaultDrums();
  for (const pad of params.pads) {
    const v = pads[pad.name];
    if (typeof v === "string") pad.sample = `factory:${v}`;
    else if (v) Object.assign(pad, v, v.sample ? { sample: `factory:${v.sample}` } : {});
  }
  params.kit = "Custom";
  const t = newTrack(name, { type: "drums", params }, hue, p.scenes.length);
  t.vol = vol;
  p.tracks.push(t);
  return t;
}

const PAD = ["bd", "sd", "cp", "hh", "oh", "lt", "mt", "ht", "rim", "cb", "cr", "rd", "sh", "tb", "perc", "fx"];
export const padNote = (name: string) => 36 + PAD.indexOf(name);

// Step pattern: "x" hit, "X" accent, "." rest, one character per 16th.
export function steps(pad: string, pat: string, vel = 0.8, offset = 0): Note[] {
  const out: Note[] = [];
  [...pat.replace(/\s/g, "")].forEach((c, i) => {
    if (c === "x" || c === "X") out.push({ t: offset + i / 4, d: 0.2, p: padNote(pad), v: c === "X" ? Math.min(1, vel + 0.15) : vel });
  });
  return out;
}

// Melodic step line: tokens per 16th, a MIDI number, "-" to hold the previous note, "." for a rest.
export function line(tokens: string, vel = 0.8, gate = 0.9): Note[] {
  const out: Note[] = [];
  let cur: Note | null = null;
  tokens.trim().split(/\s+/).forEach((tok, i) => {
    if (tok === "-") { if (cur) cur.d += 0.25; return; }
    cur = null;
    if (tok === ".") return;
    const accent = tok.endsWith("!");
    const p = Number(tok.replace("!", ""));
    cur = { t: i / 4, d: 0.25 * gate, p, v: accent ? Math.min(1, vel + 0.2) : vel };
    out.push(cur);
  });
  return out;
}

export function chord(t: number, d: number, pitches: number[], v = 0.6): Note[] {
  return pitches.map((p) => ({ t, d, p, v }));
}

// A strummed chord: strings sound one after another, low to high on a downstroke ("down"),
// high to low on an upstroke ("up"). `gap` is the time between strings in beats.
export function strum(t: number, d: number, pitches: number[], dir: "down" | "up" = "down", v = 0.7, gap = 0.02): Note[] {
  const order = dir === "down" ? pitches : [...pitches].reverse();
  return order.map((p, i) => ({ t: t + i * gap, d: Math.max(0.05, d - i * gap), p, v: Math.max(0.05, Math.min(1, v * (dir === "down" ? 1 - i * 0.03 : 1 - i * 0.06))) }));
}

export function repeat(notes: Note[], len: number, times: number): Note[] {
  const out: Note[] = [];
  for (let k = 0; k < times; k++) for (const n of notes) out.push({ ...n, t: n.t + k * len });
  return out;
}

// Put a clip in a scene slot and return it.
export function clip(t: Track, scene: number, name: string, beats: number, notes: Note[]) {
  const c = newClip(name, beats, t.hue, notes);
  t.slots[scene] = c;
  return c;
}

// Place a clip on the arrangement from bar `from` up to (not including) bar `to`.
export function place(t: Track, clipName: string, from: number, to: number) {
  const c = t.slots.find((x) => x?.name === clipName);
  if (!c) throw new Error(`no clip ${clipName} on ${t.name}`);
  t.lane.push({ clip: c.id, start: bar(from), len: bar(to) - bar(from) });
}

// Automation points as [bar, value] pairs; bars may be fractional.
export function automate(t: Track, target: AutoTarget, pts: [number, number][]) {
  const lane: AutoLane = { target, points: pts.map(([b, v]) => [bar(b), v]) };
  t.auto = (t.auto ?? []).filter((l) => l.target !== target);
  t.auto.push(lane);
}

export function fx(t: Track, type: Track["fx"][number]["type"], p: Record<string, number>) {
  t.fx.push({ id: uid("f"), type, on: true, p });
}

export function run(song: Song): Project {
  const p = song.start();
  for (const s of song.steps) s.apply(p);
  return p;
}
