// Project model. Plain JSON so it saves, diffs and travels between devices.
import type { NoteFx } from "./midi-fx.ts";
import type { SigChange, TempoPoint } from "./time.ts";

export type Note = { t: number; d: number; p: number; v: number };

// Recorded or imported audio inside a clip. `off` and the fades are in seconds of the source,
// `bpm` is the tempo the audio was played at. Takes are other passes over the same clip.
// Warp markers pin a point of the source, in seconds, to a beat of the clip.
export type Mark = { b: number; s: number };
// A corrected note: from `a` to `b` seconds in the source, moved by `st` semitones. `flat` 0..1 takes out its drift and vibrato.
export type NoteFix = { a: number; b: number; st: number; flat: number };
export type Take = { s: string; off: number; name: string; marks?: Mark[]; fix?: NoteFix[] };
export type ClipAudio = {
  s: string; off: number; gain: number; // dB
  fadeIn: number; fadeOut: number;
  bpm?: number;
  warp: "off" | "stretch" | "repitch"; // how the audio follows the project tempo
  semis?: number; // transpose without changing speed
  reverse?: boolean;
  tune?: { amount: number; speed: number }; // pull a voice toward the key of the song
  marks?: Mark[];
  fix?: NoteFix[];
  takes?: Take[];
  take?: number; // the take the clip shows and edits
  comp?: { at: number; take: number }[]; // from beat `at` on, play this take
};

export type Clip = {
  id: string;
  name: string;
  len: number; // beats
  notes: Note[];
  color: number; // hue
  audio?: ClipAudio;
};

export type Route = {
  source: "sine" | "triangle" | "velocity" | "key";
  target: "cutoff" | "pitch" | "pan";
  amount: number;
};
export type SynthParams = {
  routes?: Route[];
  frameB?: number[];
  morph?: number;
  harmonics?: number[]; // Optional sine partials for oscillator one
  wave1: Wave; wave2: Wave; mix: number; detune: number; octave2: number;
  unison: number; spread: number; sub: number; noise: number; fm: number;
  filter: "lowpass" | "highpass" | "bandpass"; cutoff: number; res: number;
  fenv: number; keytrack: number;
  a: number; d: number; s: number; r: number;
  fa: number; fd: number; fs: number; fr: number;
  lfoRate: number; lfoCutoff: number; lfoPitch: number;
  glide: number; mono: boolean; gain: number;
};
export type Wave = "sine" | "triangle" | "sawtooth" | "square" | "pulse" | "organ" | "vocal";

export type DrumPad = { name: string; tune: number; decay: number; level: number; sample?: string };
export type DrumParams = { pads: DrumPad[]; kit?: string };
// A multisample zone: plays sample `s` for keys lo..hi and velocities vlo..vhi (0..1), tuned from `root`.
export type Zone = { name?: string; gain?: number; start?: number; end?: number; loop?: boolean; seamMs?: number; s: string; root: number; lo: number; hi: number; vlo: number; vhi: number };
export type SamplerParams = { layered?: boolean; seamMs?: number; start?: number; end?: number; hold?: boolean; sample?: string; root: number; a: number; r: number; gain: number; loop: boolean; zones?: Zone[]; name?: string; cutoff?: number };
export type MidiOutParams = { port: string; channel: number };
// An audio track plays clips with `audio`. `input` is a device id, empty for the default.
export type AudioParams = { input: string; mono: boolean; monitor: boolean };

// A plugin made for browsers (Web Audio Modules 2), loaded from its web address.
export type PluginRef = { url: string; name: string; state?: unknown };

export type Instrument =
  | { type: "plugin"; params: PluginRef }
  | { type: "synth"; params: SynthParams }
  | { type: "drums"; params: DrumParams }
  | { type: "sampler"; params: SamplerParams }
  | { type: "midi"; params: MidiOutParams }
  | { type: "audio"; params: AudioParams };

export type FxType = "eq" | "filter" | "comp" | "drive" | "delay" | "reverb" | "chorus" | "crusher" | "duck" | "gate" | "phaser" | "tremolo" | "width" | "limiter" | "plugin";
// `key` is the track a ducker listens to.
export type Fx = { id: string; type: FxType; on: boolean; p: Record<string, number>; key?: string; plugin?: PluginRef };

// `off` is how far into the clip the block starts, in beats.
export type Placement = { clip: string; start: number; len: number; off?: number };

// Automation: points are [beat, value] in arrangement time, drawn as straight lines between points.
// `fx:<effect id>:<parameter>` drives an effect.
export type AutoTarget = "vol" | "filter" | "cutoff" | "res" | "pan" | "sendA" | "sendB" | `fx:${string}:${string}`;
export type AutoLane = { target: AutoTarget; points: [number, number][] };

export type Track = {
  id: string;
  name: string;
  hue: number;
  instrument: Instrument;
  group?: GroupId;
  noteFx?: NoteFx[]; // before the instrument
  fx: Fx[];
  vol: number; // dB
  pan: number;
  mute: boolean;
  solo: boolean;
  sendA: number;
  sendB: number;
  slots: (Clip | null)[]; // one per scene
  pool?: Clip[]; // clips that only live on the timeline
  lane: Placement[]; // arrangement
  code?: string; // live code track source
  auto?: AutoLane[];
};

export const groupIds = ["Drums", "Bass", "Music"] as const;
export type GroupId = typeof groupIds[number];
export type Subgroup = { vol: number; mute: boolean; solo: boolean; insert: "Off" | "Warm" | "Bright" | "Dark" };
export type Project = {
  generator?: { recipe: import("../songs/generate.ts").Recipe; form: import("../songs/generate.ts").Form; seed:number; name:string };
  groups?: Partial<Record<GroupId, Subgroup>>;
  version: 1;
  name: string;
  bpm: number; // at the start
  tempo?: TempoPoint[]; // changes along the timeline
  swing: number;
  sig: [number, number]; // at the start
  sigs?: SigChange[];
  scenes: string[];
  tracks: Track[];
  master: { vol: number; glue: number; ceiling: number; eqLow: number; eqHigh: number };
  arrangeLen: number; // bars
  key?: { root: number; scale: string }; // guides the piano roll and the chord tool
  markers?: { beat: number; name: string }[];
  returns?: { a: Record<string, number>; b: Record<string, number> }; // reverb and delay on the sends
};

let counter = 0;
// The random part keeps two people who edit the same song from making the same id.
const salt = Math.random().toString(36).slice(2, 5);
export const uid = (p = "x") => `${p}${Date.now().toString(36)}${(counter++).toString(36)}${salt}`;

export const defaultSynth = (): SynthParams => ({
  wave1: "sawtooth", wave2: "square", mix: 0.35, detune: 7, octave2: 0,
  unison: 1, spread: 12, sub: 0, noise: 0, fm: 0,
  filter: "lowpass", cutoff: 2400, res: 4, fenv: 2400, keytrack: 0.3,
  a: 0.005, d: 0.25, s: 0.6, r: 0.25,
  fa: 0.002, fd: 0.3, fs: 0.2, fr: 0.3,
  lfoRate: 4, lfoCutoff: 0, lfoPitch: 0,
  glide: 0, mono: false, gain: 0.7,
});

// Pads keep the short names that code patterns use. The screen shows the full word.
const PAD_WORDS: Record<string, string> = { bd: "Kick", sd: "Snare", cp: "Clap", hh: "Hat", oh: "Open hat", lt: "Low tom", mt: "Mid tom", ht: "High tom", rim: "Rim", cb: "Cowbell", cr: "Crash", rd: "Ride", sh: "Shaker", tb: "Tamb", perc: "Perc", fx: "FX" };
export const padName = (n: string) => PAD_WORDS[n] ?? n;
export const DRUM_NAMES = ["bd", "sd", "cp", "hh", "oh", "lt", "mt", "ht", "rim", "cb", "cr", "rd", "sh", "tb", "perc", "fx"];
export const defaultDrums = (): DrumParams => ({
  pads: DRUM_NAMES.map((name) => ({ name, tune: 0, decay: 1, level: 0.9 })),
});

export const newTrack = (name: string, instrument: Instrument, hue: number, scenes: number): Track => ({
  id: uid("t"), name, hue, instrument, fx: [], vol: -6, pan: 0, mute: false, solo: false,
  sendA: 0, sendB: 0, slots: Array(scenes).fill(null), lane: [],
});

export const newClip = (name: string, len: number, hue: number, notes: Note[] = []): Clip => ({
  id: uid("c"), name, len, notes, color: hue,
});

export function findClip(p: Project, id: string): { track: Track; clip: Clip } | null {
  for (const track of p.tracks) { const clip = clipOf(track, id); if (clip) return { track, clip }; }
  return null;
}

export const clipOf = (t: Track, id: string): Clip | undefined => t.slots.find((c) => c?.id === id) ?? t.pool?.find((c) => c.id === id);
export const clipsOf = (t: Track): Clip[] => [...t.slots.filter((c): c is Clip => !!c), ...(t.pool ?? [])];

// The notes a block on the timeline plays, with loops written out. Times count from the start of the block.
export function unroll(c: Clip, pl: Placement): Note[] {
  const off = pl.off ?? 0, out: Note[] = [];
  for (let o = Math.floor(off / c.len) * c.len - off; o < pl.len; o += c.len)
    for (const n of c.notes) if (o + n.t >= -1e-9 && o + n.t < pl.len) out.push({ ...n, t: o + n.t });
  return out;
}

// A small demo so a first visit plays something within one click.
export function demoProject(): Project {
  const scenes = ["Intro", "Groove", "Drop", "Break"];
  const p: Project = {
    version: 1, name: "First Session", bpm: 122, key: { root: 9, scale: "minor" }, swing: 0, sig: [4, 4], scenes, tracks: [],
    master: { vol: 0, glue: 0.3, ceiling: -1, eqLow: 0, eqHigh: 0 }, arrangeLen: 32,
  };
  const drums = newTrack("Drums", { type: "drums", params: defaultDrums() }, 12, scenes.length);
  const kick = (bars: number) => Array.from({ length: bars * 4 }, (_, i) => ({ t: i, d: 0.25, p: 36, v: 0.95 }));
  const hats = (bars: number) => Array.from({ length: bars * 4 }, (_, i) => ({ t: i + 0.5, d: 0.2, p: 39, v: 0.6 }));
  const snare = (bars: number) => Array.from({ length: bars * 2 }, (_, i) => ({ t: i * 2 + 1, d: 0.25, p: 37, v: 0.85 }));
  drums.slots[0] = newClip("Kick", 4, 12, kick(1));
  drums.slots[1] = newClip("Beat", 4, 12, [...kick(1), ...hats(1), ...snare(1)]);
  drums.slots[2] = newClip("Beat+", 4, 12, [...kick(1), ...hats(1), ...snare(1),
    ...[0.75, 1.75, 2.75, 3.75].map((t) => ({ t, d: 0.1, p: 39, v: 0.35 }))]);
  drums.fx.push({ id: uid("f"), type: "comp", on: true, p: { threshold: -14, ratio: 4, attack: 0.005, release: 0.12 } });

  const bass = newTrack("Bass", { type: "synth", params: { ...defaultSynth(), wave1: "sawtooth", wave2: "square", mix: 0.5, octave2: -1, cutoff: 600, res: 6, fenv: 1800, d: 0.18, s: 0.5, fd: 0.18, fs: 0.05, mono: true, glide: 0.02 } }, 200, scenes.length);
  const bl = [33, 33, 45, 33, 36, 33, 43, 31];
  bass.slots[1] = newClip("Bassline", 4, 200, bl.map((p, i) => ({ t: i * 0.5 + 0.5, d: 0.35, p, v: 0.8 })));
  bass.slots[2] = newClip("Bassline", 4, 200, bl.map((p, i) => ({ t: i * 0.5 + 0.5, d: 0.35, p, v: 0.8 })));

  const keys = newTrack("Keys", { type: "synth", params: { ...defaultSynth(), wave1: "sawtooth", wave2: "sawtooth", unison: 3, spread: 18, cutoff: 3200, a: 0.02, r: 0.6, s: 0.7, gain: 0.45 } }, 280, scenes.length);
  const chord = (t: number, ps: number[], d = 2) => ps.map((p) => ({ t, d, p, v: 0.6 }));
  const prog = [...chord(0, [57, 60, 64]), ...chord(2, [53, 57, 60]), ...chord(4, [55, 59, 62]), ...chord(6, [52, 55, 59])];
  keys.slots[0] = newClip("Chords", 8, 280, prog.map((n) => ({ ...n })));
  keys.slots[2] = newClip("Chords", 8, 280, prog.map((n) => ({ ...n })));
  keys.slots[3] = newClip("Pad", 8, 280, prog.map((n) => ({ ...n, d: 2 })));
  keys.sendA = 0.35;
  keys.fx.push({ id: uid("f"), type: "delay", on: true, p: { time: 0.75, feedback: 0.35, mix: 0.25, pingpong: 1 } });

  const code = newTrack("Code", { type: "synth", params: { ...defaultSynth(), wave1: "triangle", wave2: "sine", cutoff: 5000, a: 0.002, d: 0.15, s: 0.0, r: 0.2, gain: 0.5 } }, 160, scenes.length);
  code.code = `// Ctrl+Enter to run, Ctrl+. to stop
n("<0 2 4 [6 4]>*4")
  .scale("A4:minor")
  .every(4, rev)
  .gain(0.6)`;
  code.sendB = 0.25;

  p.tracks.push(drums, bass, keys, code);
  // Simple arrangement from the scenes.
  const place = (t: Track, scene: number, bar: number, bars: number) => {
    const c = t.slots[scene];
    if (c) t.lane.push({ clip: c.id, start: bar * 4, len: bars * 4 });
  };
  place(drums, 0, 0, 4); place(keys, 0, 0, 8);
  place(drums, 1, 4, 4); place(bass, 1, 4, 4);
  place(drums, 2, 8, 8); place(bass, 2, 8, 8); place(keys, 2, 8, 8);
  place(keys, 3, 16, 8);
  return p;
}
