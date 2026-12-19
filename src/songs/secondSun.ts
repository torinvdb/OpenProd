import { automate, chord, clip, drumTrack, emptySong, fx, line, place, steps, synthTrack, T, type Song } from "./build.ts";
import type { Note } from "../core/project.ts";

// "Second Sun": melodic techno, 128 BPM, C minor (Camelot 5A, one step from Night Drive's 4A).
// 16 bar drum intro and outro so it mixes cleanly. 96 bars.

const S = { intro: 0, groove: 1, arp: 2, peak: 3 };
// Cm, Ab, Eb, Bb, two bars each.
const PROG: [number, number[]][] = [[36, [55, 60, 63]], [32, [56, 60, 63]], [39, [55, 58, 63]], [34, [53, 58, 62]]];

export const secondSun: Song = {
  id: "second-sun",
  name: "Second Sun",
  about: "Melodic techno in C minor at 128 BPM. Long drum intro and outro for DJ mixing.",
  start: () => emptySong("Second Sun", 128, ["Intro", "Groove", "Arp", "Peak"]),
  steps: [
    {
      title: "Drums",
      say: "Punchy kick, tight hats, a rim pattern and a shaker.",
      view: "session", track: "Drums", clip: "Full",
      apply(p) {
        const d = drumTrack(p, "Drums", 20, { bd: "kick-punch", hh: "hat-tight", oh: "hat-open", cp: "clap", rim: "rim", sh: "shaker", cr: "crash", perc: "conga-low" }, -4);
        clip(d, S.intro, "Kick+hats", 4, [...steps("bd", "x...x...x...x...", 0.95), ...steps("hh", "..x...x...x...x.", 0.5)]);
        clip(d, S.groove, "Full", 4, [...steps("bd", "x...x...x...x...", 0.95), ...steps("hh", "x.xxx.xxx.xxx.xx", 0.3), ...steps("oh", "..x...x...x...x.", 0.5), ...steps("cp", "....x.......x...", 0.75), ...steps("rim", "..x..x.....x..x.", 0.4), ...steps("sh", "xxxxxxxxxxxxxxxx", 0.18)]);
        clip(d, S.peak, "Crash", 4, [{ t: 0, d: 1, p: 46, v: 0.7 }]);
        fx(d, "comp", { threshold: -16, ratio: 3, attack: 0.004, release: 0.12, makeup: 1 });
      },
    },
    {
      title: "Deep bass",
      say: "A rounded bass on the off beats with a sine sub underneath.",
      view: "session", track: "Bass",
      apply(p) {
        const b = synthTrack(p, "Bass", 210, { wave1: "sawtooth", wave2: "sine", mix: 0.5, octave2: -1, sub: 0.3, cutoff: 380, res: 3, fenv: 900, fd: 0.15, fs: 0.1, d: 0.2, s: 0.5, r: 0.08, mono: true, gain: 0.75, keytrack: 0 }, -10);
        const notes: Note[] = [];
        PROG.forEach(([root], i) => { for (let beat = 0; beat < 8; beat++) notes.push({ t: i * 8 + beat + 0.5, d: 0.35, p: root + 12, v: 0.8 }, { t: i * 8 + beat + 0.75, d: 0.2, p: root + 12, v: 0.55 }); });
        clip(b, S.groove, "Bass", 32, notes);
      },
    },
    {
      title: "Arpeggio",
      say: "A plucked arpeggio climbing through each chord, with a ping pong delay.",
      view: "session", track: "Arp", clip: "Arp",
      apply(p) {
        const a = synthTrack(p, "Arp", 170, { wave1: "square", wave2: "sawtooth", mix: 0.4, cutoff: 700, res: 5, fenv: 4200, fd: 0.14, fs: 0, d: 0.3, s: 0, r: 0.25, gain: 0.5 }, -12);
        const notes: Note[] = [];
        PROG.forEach(([, tri], i) => {
          const up = [tri[0], tri[1], tri[2], tri[0] + 12, tri[1] + 12, tri[2], tri[1], tri[0] + 12];
          for (let k = 0; k < 32; k++) notes.push({ t: i * 8 + k / 4, d: 0.2, p: up[k % up.length], v: k % 4 === 0 ? 0.8 : 0.6 });
        });
        clip(a, S.arp, "Arp", 32, notes);
        fx(a, "delay", { time: 0.75, feedback: 0.4, mix: 0.25, pingpong: 1 });
        a.sendA = 0.25;
      },
    },
    {
      title: "Chords",
      say: "Warm string chords: C minor, A flat, E flat, B flat.",
      view: "session", track: "Strings", clip: "Chords",
      apply(p) {
        const s = synthTrack(p, "Strings", 300, { wave1: "sawtooth", wave2: "sawtooth", mix: 0.5, detune: 8, unison: 5, spread: 24, a: 0.6, d: 0.5, s: 0.9, r: 1.5, cutoff: 2400, res: 1, fenv: 0, gain: 0.45 }, -14);
        clip(s, S.peak, "Chords", 32, PROG.flatMap(([, tri], i) => chord(i * 8, 7.9, tri, 0.55)));
        s.sendA = 0.4;
        fx(s, "eq", { low: -8, mid: 0, high: 1, midFreq: 1000, lowCut: 150, highCut: 15000 });
      },
    },
    {
      title: "Lead",
      say: "A soft lead for the peak.",
      view: "session", track: "Lead",
      apply(p) {
        const l = synthTrack(p, "Lead", 40, { wave1: "triangle", wave2: "sawtooth", mix: 0.3, cutoff: 4200, res: 2, fenv: 800, a: 0.02, s: 0.8, r: 0.4, mono: true, glide: 0.05, gain: 0.45, lfoRate: 5, lfoPitch: 0.06 }, -13);
        clip(l, S.peak, "Melody", 16, line("75 - - - 74 - 72 - 70 - - - 72 - - - 67 - - - - - - - . . . . . . . . 75 - - - 77 - 79 - 77 - - - 75 - 74 - 72 - - - - - - - . . . . . . . .", 0.8, 0.95));
        l.sendA = 0.3; l.sendB = 0.25;
      },
    },
    {
      title: "Arrange",
      say: "16 bars of drums to mix in, then groove, arp, peak and 16 bars of drums to mix out.",
      view: "arrange",
      apply(p) {
        const d = T(p, "Drums"), b = T(p, "Bass"), a = T(p, "Arp"), s = T(p, "Strings"), l = T(p, "Lead");
        place(d, "Kick+hats", 1, 17); place(d, "Full", 17, 81); place(d, "Kick+hats", 81, 97); place(d, "Crash", 49, 50);
        place(b, "Bass", 17, 41); place(b, "Bass", 49, 81);
        place(a, "Arp", 25, 81);
        place(s, "Chords", 41, 81);
        place(l, "Melody", 49, 81);
        automate(a, "cutoff", [[25, 300], [41, 1400], [49, 900], [65, 2200], [81, 2200]]);
        automate(b, "filter", [[41, 0], [48.9, -0.5], [49, 0]]);
        automate(s, "vol", [[41, -24], [49, 0]]);
        p.arrangeLen = 96;
        p.master = { vol: 0, glue: 0.3, ceiling: -1, eqLow: 0.5, eqHigh: 1 };
      },
    },
  ],
};
