import { automate, chord, clip, drumTrack, emptySong, fx, line, place, steps, synthTrack, T, type Song } from "./build.ts";
import type { Note } from "../core/project.ts";

// "Night Drive": progressive techno, 128 BPM, F minor (Camelot 4A), 112 bars.
// Intro 1-16, bass 17-32, acid 33-48, breakdown 49-56, build 57-64, drop 65-96, DJ outro 97-112.

const S = { intro: 0, bass: 1, acid: 2, breakdown: 3, build: 4, drop: 5, drop2: 6, outro: 7 };

// Fm, Db, Ab, Eb, two bars each.
const PROG: [number, number[]][] = [[41, [53, 56, 60]], [37, [53, 56, 61]], [44, [51, 56, 60]], [39, [51, 55, 58]]];

const ACID_A = "41! 41 53 41 . 44 41 51! 41 41 48 - 53! 41 44 46";
const ACID_B = "41! 41 53 41 . 44 41 51! 41 . 56! 53 51 48 46 44";

export const nightDrive: Song = {
  id: "night-drive",
  name: "Night Drive",
  about: "Progressive techno in F minor at 128 BPM. Builds for 64 bars, then drops hard.",
  start: () => emptySong("Night Drive", 128, ["Intro", "Bass", "Acid", "Breakdown", "Build", "Drop", "Drop 2", "Outro"]),
  steps: [
    {
      title: "Set the tempo",
      say: "New project at 128 BPM in F minor. Eight scenes, one for each part of the track.",
      view: "session",
      apply() { /* the empty project is the first step */ },
    },
    {
      title: "Four on the floor",
      say: "A drum track with the 909 style kick from our own sound pack. One hit on every beat.",
      view: "session", detail: "clip", track: "Kick", clip: "Kick",
      apply(p) {
        const k = drumTrack(p, "Kick", 8, { bd: "kick-909", perc: { sample: "kick-dist", level: 0.5 } }, -3);
        clip(k, S.intro, "Kick", 4, steps("bd", "x...x...x...x...", 0.95));
        clip(k, S.drop, "Kick hard", 4, [...steps("bd", "x...x...x...x...", 1), ...steps("perc", "x...x...x...x...", 0.85)]);
        fx(k, "eq", { low: 2, mid: -3, high: 0, midFreq: 300, lowCut: 30, highCut: 16000 });
      },
    },
    {
      title: "Hats and claps",
      say: "Closed hats on every 16th with accents, an open hat on the off beat, and a clap on 2 and 4.",
      view: "session", detail: "clip", track: "Drums", clip: "Groove",
      apply(p) {
        const d = drumTrack(p, "Drums", 40, { hh: "hat-closed", oh: "hat-open", cp: "clap-wide", sd: "snare-tight", sh: "shaker", rd: "ride", rim: "rim" }, -9);
        clip(d, S.intro, "Hats", 4, [...steps("oh", "..x...x...x...x.", 0.6)]);
        clip(d, S.bass, "Groove", 4, [...steps("hh", "x.x.x.x.x.x.x.x.", 0.35), ...steps("oh", "..x...x...x...x.", 0.6), ...steps("cp", "....x.......x...", 0.85)]);
        clip(d, S.acid, "Groove+", 4, [...steps("hh", "xxXxxxXxxxXxxxXx", 0.32), ...steps("oh", "..x...x...x...x.", 0.6), ...steps("cp", "....x.......x...", 0.85), ...steps("sh", ".xx..xx..xx..xx.", 0.3)]);
        clip(d, S.drop, "Peak", 4, [...steps("hh", "xxXxxxXxxxXxxxXx", 0.35), ...steps("oh", "..x...x...x...x.", 0.65), ...steps("cp", "....x.......x...", 0.9), ...steps("rd", "x...x...x...x...", 0.3), ...steps("rim", "...x.....x....x.", 0.4)]);
        fx(d, "comp", { threshold: -18, ratio: 3, attack: 0.003, release: 0.1, makeup: 2 });
      },
    },
    {
      title: "Rolling bass",
      say: "A saw bass on the three 16ths between kicks, so kick and bass never collide. The second oscillator adds an octave below.",
      view: "session", detail: "device", track: "Bass",
      apply(p) {
        const b = synthTrack(p, "Bass", 200, { wave1: "sawtooth", wave2: "square", mix: 0.45, octave2: -1, cutoff: 420, res: 6, fenv: 1600, fa: 0.002, fd: 0.11, fs: 0.05, d: 0.14, s: 0.35, r: 0.06, mono: true, gain: 0.8, keytrack: 0 }, -9);
        const beat = (pitch: number): Note[] => [1, 2, 3].map((i) => ({ t: i / 4, d: 0.2, p: pitch, v: i === 2 ? 0.85 : 0.7 }));
        const roll = (ps: number[]) => ps.flatMap((pitch, i) => beat(pitch).map((n) => ({ ...n, t: n.t + i })));
        clip(b, S.bass, "Roll", 16, [...roll([41, 41, 41, 41]), ...roll([41, 41, 41, 41]).map((n) => ({ ...n, t: n.t + 4 })), ...roll([41, 41, 41, 41]).map((n) => ({ ...n, t: n.t + 8 })), ...roll([41, 41, 44, 39]).map((n) => ({ ...n, t: n.t + 12 }))]);
        fx(b, "drive", { amount: 0.25, tone: 3000, mix: 0.6 });
      },
    },
    {
      title: "Acid line",
      say: "A mono saw with high resonance and glide, the classic acid sound. Accents hit harder and open the filter more.",
      view: "session", detail: "clip", track: "Acid", clip: "Acid",
      apply(p) {
        const a = synthTrack(p, "Acid", 120, { wave1: "sawtooth", wave2: "square", mix: 0.08, cutoff: 300, res: 17, fenv: 2600, fa: 0.002, fd: 0.16, fs: 0, d: 0.2, s: 0.55, r: 0.05, mono: true, glide: 0.045, gain: 0.55, keytrack: 0.2 }, -10);
        clip(a, S.acid, "Acid", 8, [...line(ACID_A, 0.6), ...line(ACID_B, 0.6).map((n) => ({ ...n, t: n.t + 4 }))]);
        fx(a, "drive", { amount: 0.45, tone: 5000, mix: 0.5 });
        fx(a, "delay", { time: 0.75, feedback: 0.3, mix: 0.16, pingpong: 1 });
      },
    },
    {
      title: "Breakdown chords",
      say: "A wide pad playing F minor, D flat, A flat and E flat, two bars each, sent into the reverb.",
      view: "session", detail: "clip", track: "Pad", clip: "Chords",
      apply(p) {
        const pad = synthTrack(p, "Pad", 280, { wave1: "sawtooth", wave2: "triangle", mix: 0.45, unison: 5, spread: 22, a: 1.2, d: 1, s: 0.85, r: 2.5, cutoff: 1600, res: 1, fenv: 300, lfoRate: 0.25, lfoCutoff: 0.2, gain: 0.5 }, -12);
        clip(pad, S.breakdown, "Chords", 32, PROG.flatMap(([root, tri], i) => [...chord(i * 8, 7.8, tri, 0.55), { t: i * 8, d: 7.8, p: root, v: 0.45 }]));
        pad.sendA = 0.45;
        fx(pad, "eq", { low: -6, mid: 0, high: 2, midFreq: 1000, lowCut: 120, highCut: 14000 });
      },
    },
    {
      title: "Drop stabs and hook",
      say: "Chord stabs that follow the same progression, plus a lead hook for the second half of the drop.",
      view: "session", detail: "clip", track: "Stab", clip: "Stabs",
      apply(p) {
        const st = synthTrack(p, "Stab", 330, { wave1: "sawtooth", wave2: "sawtooth", mix: 0.5, unison: 3, spread: 16, cutoff: 1100, res: 4, fenv: 4200, fd: 0.13, fs: 0, d: 0.22, s: 0, r: 0.18, gain: 0.5 }, -11);
        const rhythm = [0.75, 1.5, 2.5, 3.25];
        clip(st, S.drop, "Stabs", 32, PROG.flatMap(([, tri], i) => [0, 4].flatMap((o) => rhythm.flatMap((r) => chord(i * 8 + o + r, 0.25, [...tri, tri[0] + 12], 0.75)))));
        st.sendB = 0.25; st.sendA = 0.15;
        const lead = synthTrack(p, "Hook", 50, { wave1: "sawtooth", wave2: "sawtooth", octave2: 1, mix: 0.35, fm: 0.12, cutoff: 3200, res: 3, fenv: 2500, fd: 0.25, s: 0.6, mono: true, glide: 0.04, gain: 0.45, lfoRate: 5.5, lfoPitch: 0.05 }, -13);
        const hook = "72 - - 70 68 - 67 - 68 - - 65 - - . . 72 - - 75 72 - 70 - 68 - - 67 - - 65 .";
        clip(lead, S.drop2, "Hook", 8, line(hook, 0.8, 0.95));
        lead.sendB = 0.3; lead.sendA = 0.2;
      },
    },
    {
      title: "Build: snare roll and riser",
      say: "A snare roll that speeds up from quarters to 32nds, a noise sweep and a riser, all landing on bar 65.",
      view: "session", detail: "clip", track: "Roll", clip: "Roll",
      apply(p) {
        const r = drumTrack(p, "Roll", 0, { sd: "snare-tight", cr: "crash", fx: "riser", perc: "impact", tb: "downlifter" }, -10);
        const roll: Note[] = [];
        const add = (fromBeat: number, toBeat: number, step: number) => {
          for (let b = fromBeat; b < toBeat - 1e-6; b += step) roll.push({ t: b, d: 0.1, p: 37, v: 0.35 + 0.6 * (b / 31) });
        };
        add(0, 16, 1); add(16, 24, 0.5); add(24, 28, 0.25); add(28, 31, 0.125);
        clip(r, S.build, "Roll", 32, roll);
        clip(r, S.drop, "Crash", 4, [{ t: 0, d: 1, p: 46, v: 0.8 }, { t: 0, d: 1, p: 50, v: 0.9 }]);
        clip(r, S.breakdown, "Down", 4, [{ t: 0, d: 1, p: 49, v: 0.8 }]);
        clip(r, S.drop2, "Riser", 12, [{ t: 12 - (4 * 128) / 60 - 0.05, d: 1, p: 51, v: 0.9 }]);
        r.sendA = 0.2;
        const sw = synthTrack(p, "Sweep", 0, { wave1: "sine", mix: 0, noise: 1, filter: "highpass", cutoff: 500, res: 1, fenv: 0, a: 0.01, s: 1, r: 0.3, gain: 0.6, keytrack: 0 }, -19);
        clip(sw, S.build, "Noise", 32, [{ t: 0, d: 31, p: 24, v: 0.9 }]);
        sw.sendA = 0.3;
      },
    },
    {
      title: "Arrange the track",
      say: "Lay the clips out on the timeline: intro, bass, acid, breakdown, build, drop and a DJ friendly outro. 112 bars.",
      view: "arrange",
      apply(p) {
        const k = T(p, "Kick"), d = T(p, "Drums"), b = T(p, "Bass"), a = T(p, "Acid"), pad = T(p, "Pad"), st = T(p, "Stab"), hk = T(p, "Hook"), r = T(p, "Roll"), sw = T(p, "Sweep");
        place(k, "Kick", 1, 49); place(k, "Kick", 61, 64.75); place(k, "Kick hard", 65, 97); place(k, "Kick", 97, 113);
        place(d, "Hats", 9, 17); place(d, "Groove", 17, 33); place(d, "Groove+", 33, 49); place(d, "Hats", 57, 64.75); place(d, "Peak", 65, 97); place(d, "Groove", 97, 105); place(d, "Hats", 105, 113);
        place(b, "Roll", 17, 49); place(b, "Roll", 65, 105);
        place(a, "Acid", 33, 64); place(a, "Acid", 65, 97);
        place(pad, "Chords", 49, 65); place(pad, "Chords", 81, 97);
        place(st, "Stabs", 65, 97);
        place(hk, "Hook", 81, 97);
        place(r, "Down", 49, 50); place(r, "Roll", 57, 65); place(r, "Riser", 62, 65); place(r, "Crash", 65, 66); place(r, "Crash", 81, 82); place(r, "Crash", 33, 34); place(r, "Crash", 97, 98);
        place(sw, "Noise", 57, 65);
        p.arrangeLen = 112;
      },
    },
    {
      title: "Automate the build",
      say: "Automation does the storytelling: the bass and acid filters open over 16 bars, the kick comes back filtered and the noise sweeps up.",
      view: "arrange", track: "Acid",
      apply(p) {
        automate(T(p, "Bass"), "cutoff", [[17, 220], [33, 520], [49, 520], [65, 700], [97, 700], [105, 300]]);
        automate(T(p, "Acid"), "cutoff", [[33, 160], [45, 650], [49, 400], [57, 220], [64, 900], [65, 450], [81, 1400], [97, 1800]]);
        automate(T(p, "Acid"), "res", [[33, 14], [57, 14], [64, 22], [65, 16], [97, 20]]);
        automate(T(p, "Acid"), "sendA", [[48, 0], [49, 0.45], [64, 0.45], [65, 0.05]]);
        automate(T(p, "Kick"), "filter", [[60.9, 0], [61, -0.62], [64.9, -0.1], [65, 0]]);
        automate(T(p, "Pad"), "filter", [[49, -0.35], [57, 0], [64.9, 0.55], [65, 0]]);
        automate(T(p, "Sweep"), "filter", [[57, -0.7], [64.75, 0.75]]);
        automate(T(p, "Sweep"), "vol", [[57, -30], [64.5, 0], [64.75, -60]]);
        automate(T(p, "Drums"), "filter", [[57, 0], [64.75, 0.45], [65, 0]]);
        automate(T(p, "Bass"), "filter", [[97, 0], [104.9, -0.55]]);
        automate(T(p, "Acid"), "vol", [[33, -14], [37, 0]]);
      },
    },
    {
      title: "Mix and master bus",
      say: "Set levels, a little glue compression and a -1 dB ceiling on the master. Then render and master to club loudness.",
      view: "master",
      apply(p) {
        p.master = { vol: 0, glue: 0.35, ceiling: -1, eqLow: 1, eqHigh: 1.5 };
      },
    },
  ],
};
