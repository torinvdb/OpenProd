import { automate, chord, clip, drumTrack, emptySong, fx, line, place, repeat, steps, synthTrack, T, type Song } from "./build.ts";

// A short F minor question. The last two notes fall away on the first pass.
const call = ". 60! - . . . 65 63 . . . 60 . 56 - .";
const answer = ". . 53! . . 56 . . 60! - . . . 58 56 .";
const turn = ". . 53! . . 56 . 60 . 63! - . 60 . 56 .";
const bass = [
  ". . 41! - . 41 41 . . . 41 - . . 44 .",
  ". . 41! - . . 41 . . 41 41 . . 48 39 .",
  ". . 41! - . 41 41 . . . 41 - . . 44 .",
  ". . 41! . . . 41 . . 44 41 . . . 39 .",
].join(" ");
const harmony = [[53, 56, 60], [51, 55, 58], [49, 53, 56], [51, 55, 58]];

export const nightDrive: Song = {
  id: "night-drive", name: "Night Drive",
  about: "Dry, swinging tech house in F minor. A low pluck answers the bass and returns an octave higher.",
  start: () => emptySong("Night Drive", 128, ["Pulse", "Pocket", "Call", "Hush", "Lift", "Drop", "Answer", "Exit"], { root: 5, scale: "minor" }),
  steps: [
    {
      title: "Find the pocket", say: "The kick stays straight. The quieter sixteenths sit just behind it.",
      view: "session", apply(p) { p.swing = 0.23; p.arrangeLen = 128; },
    },
    {
      title: "Short kick", say: "Hear the low pulse and the space before the bass comes in.",
      view: "session", track: "Kick", clip: "Pocket",
      apply(p) {
        const k = drumTrack(p, "Kick", 8, { bd: "kick-floor-f" }, -4.3);
        clip(k, 0, "Pocket", 4, steps("bd", "x...x...x...x...", 0.97));
      },
    },
    {
      title: "Shuffle the edges", say: "A quiet tick leans into a soft brush. The clap sits on two and four.",
      view: "session", track: "Drums", clip: "Skip",
      apply(p) {
        const d = drumTrack(p, "Drums", 36, { hh: { sample: "hat-tight", level: 0.48 }, oh: { sample: "brush", tune: -2, level: 0.58 }, cp: { sample: "clap-dry", tune: -2, level: 0.52 }, rim: { sample: "rim", tune: -7 }, sh: { sample: "brush", tune: 3, level: 0.41 } }, -8);
        const back = steps("cp", "....x.......x...", 0.7).map(n => ({ ...n, t: n.t + 0.009 }));
        const ticks = [...steps("hh", "x..x.....x.....x", 0.22), ...steps("oh", "..x...x...x...x.", 0.47)];
        const groove = [...ticks, ...back, ...steps("rim", ".......x......x.", 0.28)];
        clip(d, 0, "Tick", 4, ticks);
        clip(d, 1, "Skip", 8, [...repeat(groove, 4, 2), ...steps("hh", ".....x.......xx.", 0.23, 4)]);
        clip(d, 5, "Push", 8, [...repeat(groove, 4, 2), ...steps("sh", ".x.....x...x.... .x.....x.....x.x", 0.28)]);
        fx(d, "eq", { lowCut: 165, low: 0, mid: -1.5, midFreq: 3500, high: -2, highCut: 12700 });
        fx(d, "reverb", { size: 0.38, damp: 5300, mix: 0.085 });
      },
    },
    {
      title: "Roll around the kick", say: "The deep note lands between kicks. Short pickups pull it forward.",
      view: "session", detail: "device", track: "Bass",
      apply(p) {
        const b = synthTrack(p, "Bass", 213, { wave1: "triangle", wave2: "sawtooth", mix: 0.57, detune: 0, sub: 0.29, mono: true, cutoff: 195, res: 0.7, fenv: 490, fd: 0.085, fs: 0, a: 0.006, d: 0.16, s: 0.9, r: 0.021, gain: 1, keytrack: 0 }, -1.4);
        clip(b, 1, "Low roll", 16, line(bass, 0.77, 0.66));
        clip(b, 5, "Turnaround", 16, line(bass.replace("48 39", "51 48").replace(/39 \.$/, "36! ."), 0.86, 0.74));
      },
    },
    {
      title: "Ask and answer", say: "Follow the pluck up to F, then listen for the lower reply.",
      view: "session", detail: "clip", track: "Acid", clip: "Question",
      apply(p) {
        const a = synthTrack(p, "Acid", 133, { wave1: "sawtooth", wave2: "square", mix: 0.19, detune: -3, cutoff: 535, res: 5.4, fenv: 1830, fd: 0.128, fs: 0.03, a: 0.006, d: 0.17, s: 0.21, r: 0.091, mono: true, glide: 0.018, gain: 0.81 }, -9.2);
        clip(a, 2, "Question", 16, line([call, answer, call, turn].join(" "), 0.74, 0.71));
        clip(a, 3, "Fragment", 8, line(call, 0.69));
        clip(a, 5, "Return", 16, line([call.replace(". 60!", "60! -"), turn, call, ". 53! . 56 . . 60 . 63! - 65 . 63 . 60 ."].join(" "), 0.79, 0.77));
        a.pan = -0.15;
        fx(a, "delay", { time: 0.75, feedback: 0.22, mix: 0.135, pingpong: 1 });
      },
    },
    {
      title: "Change the light", say: "The same short phrase feels different over four lower chords.",
      view: "session", track: "Pad", clip: "Chords",
      apply(p) {
        const pad = synthTrack(p, "Pad", 263, { wave1: "sawtooth", wave2: "triangle", mix: 0.53, detune: 8, unison: 2, spread: 10, a: 0.24, d: 0.9, s: 0.63, r: 0.64, cutoff: 890, res: 1.3, fenv: 420, gain: 0.56 }, -13);
        clip(pad, 3, "Chords", 32, harmony.flatMap((tri, i) => chord(8 * i, 6.75, tri, 0.68)));
        pad.sendA = 0.21;
      },
    },
    {
      title: "Answer in the gaps", say: "Low hand drums move left. The high answer comes from the right.",
      view: "session", track: "Stab", clip: "Hands",
      apply(p) {
        const st = drumTrack(p, "Stab", 320, { lt: { sample: "palm", tune: -5, level: 0.72 }, mt: "palm", perc: { sample: "palm", tune: 5 } }, -11);
        clip(st, 1, "Hands", 8, [...steps("lt", "...x......x..x.. ...x.... .x....x.", 0.61), ...steps("mt", ".....x.........x .......x...x....", 0.46), ...steps("perc", ".............x..", 0.25, 4)]);
        st.pan = -0.35;
        fx(st, "reverb", { size: 0.42, mix: 0.12, damp: 4100 });
        const hook = synthTrack(p, "Hook", 50, { wave1: "triangle", wave2: "sawtooth", mix: 0.54, detune: -4, a: 0.016, d: 0.16, s: 0.39, r: 0.076, cutoff: 1950, fenv: 600, res: 1, gain: 0.78 }, -8.4);
        clip(hook, 6, "High reply", 16, [...line(". 72! - . . . 77 75 . . . . . . . .", 0.67),
          ...line(". . . . . . . . . . 72! - . 70 68 .", 0.64).map(n => ({ ...n, t: n.t + 4 })),
          ...line(". . . . . . . . 75! - 77 . 75 . 72 .", 0.69).map(n => ({ ...n, t: n.t + 12 }))]);
        hook.pan = 0.31; hook.sendB = 0.09;
      },
    },
    {
      title: "Leave a breath", say: "The snare gets closer, then the pluck leads the return.",
      view: "session", track: "Roll", clip: "Climb",
      apply(p) {
        const r = drumTrack(p, "Roll", 5, { sd: { sample: "snare-tight", tune: -4, level: 0.68 }, fx: "riser" }, -11.5);
        clip(r, 4, "Climb", 32, [...Array.from({ length: 16 }, (_, i) => ({ t: 16 + i * 0.75, p: 37, v: 0.16 + i * 0.021, d: 0.1 })), ...steps("sd", "x.x.xx.xxxx.....", 0.38, 28), { t: 22.4, p: 51, v: 0.21, d: 1 }]);
        const sw = synthTrack(p, "Sweep", 188, { wave1: "sine", mix: 0, noise: 0.93, filter: "highpass", cutoff: 3000, res: 1, fenv: 0, a: 0.8, s: 0.75, r: 0.16, gain: 0.43 }, -19);
        clip(sw, 4, "Air", 32, [{ t: 23, d: 7.65, p: 36, v: 0.6 }]);
      },
    },
    {
      title: "Strip it back", say: "Eight bars without the low end set up the return at bar 65.",
      view: "arrange",
      apply(p) {
        const k = T(p, "Kick"), d = T(p, "Drums"), a = T(p, "Acid"), b = T(p, "Bass");
        place(k, "Pocket", 1, 57); place(k, "Pocket", 65, 129);
        place(d, "Tick", 1, 9); place(d, "Skip", 9, 57); place(d, "Tick", 61, 64.5);
        place(d, "Push", 65, 89); place(d, "Skip", 89, 113); place(d, "Tick", 113, 129);
        place(b, "Low roll", 33, 57); place(b, "Turnaround", 65, 81); place(b, "Low roll", 81, 97);
        place(a, "Fragment", 37, 41); place(a, "Question", 41, 57); place(a, "Fragment", 57, 64);
        place(a, "Return", 65, 81); place(a, "Question", 81, 89); place(a, "Fragment", 89, 97);
        const pad = T(p, "Pad"), hands = T(p, "Stab"), lead = T(p, "Hook"), r = T(p, "Roll");
        place(pad, "Chords", 49, 65); place(pad, "Chords", 81, 89);
        place(hands, "Hands", 17, 57); place(hands, "Hands", 65, 113);
        place(lead, "High reply", 65, 73); place(lead, "High reply", 77, 89);
        place(r, "Climb", 57, 65); place(T(p, "Sweep"), "Air", 57, 65);
      },
    },
    {
      title: "Open the filter", say: "The answer gets brighter as the bass drops away.",
      view: "arrange", track: "Acid",
      apply(p) {
        automate(T(p, "Acid"), "cutoff", [[37, 185], [49, 410], [57, 810], [59, 260], [64, 1680], [65, 960], [72, 545], [81, 1240], [96, 214]]);
        automate(T(p, "Acid"), "sendB", [[53, 0], [57, 0.13], [63, 0.32], [64.75, 0], [81, 0.08], [96, 0.27]]);
        automate(T(p, "Drums"), "pan", [[65, -0.08], [67, 0.09], [69, -0.08], [71, 0.09], [73, 0]]);
        automate(T(p, "Drums"), "filter", [[1, -0.24], [17, -0.05], [49, 0], [57, -0.24], [64, -0.03], [65, 0], [113, -0.08], [128, -0.28]]);
        automate(T(p, "Roll"), "filter", [[57, -0.23], [62, -0.17], [64.6, -0.05], [65, 0]]);
        automate(T(p, "Hook"), "pan", [[65, 0.23], [68, 0.39], [73, 0.18], [81, 0.34]]);
        automate(T(p, "Pad"), "vol", [[49, -9], [57, 0], [63, 2], [64.75, -60], [80, -12], [81, -6]]);
        automate(T(p, "Bass"), "cutoff", [[33, 120], [56, 280], [65, 315], [81, 200], [97, 135]]);
        automate(T(p, "Kick"), "vol", [[1, -3], [17, 0], [113, 0], [129, -4]]);
      },
    },
    {
      title: "Keep the punch", say: "Use a light master compressor so the kick still has room to move.",
      view: "master",
      apply(p) { p.master = { vol: -1, glue: 0.17, ceiling: -1.2, eqLow: 0, eqHigh: 0 }; },
    },
  ],
};
