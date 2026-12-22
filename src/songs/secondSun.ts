import { automate, chord, clip, drumTrack, emptySong, fx, line, repeat, place, steps, synthTrack, T, type Song } from "./build.ts";

// Cm, Abmaj7, Eb6, Bbadd9. The upper G stays put for the first three chords.
const voicings = [[55, 60, 63], [56, 60, 63, 67], [55, 58, 60, 63], [53, 58, 60, 62]];
const roots = [36, 32, 39, 34];
const tune = [
  "67! - - . . . 70 - 72! - - - . . . .",
  ". . 75 - - 74 72 - . . 70 - . . . .",
  "67! - - . . . 70 - 72! - - - . . 67 .",
  ". . . . 68 - 67 - . . 63 - - . . .",
  "67! - - . . . 70 - 72! - - - . . . .",
  ". . 75 - - 74 72 - . . 70 - . . 67 .",
  "65! - - - . . 62 - 65 - - . . . . .",
  ". . 70 - - . 67 - . . 65 - - . . .",
];
const bass = roots.flatMap((root, i) => {
  const fifth = root + 7, high = root + 12;
  const bar = `. . ${root}! - . . . ${high} . ${root} - . . . ${fifth} .`;
  const reply = `. . ${root}! . . . ${root} - . . ${high} . . ${fifth} ${root} .`;
  return line(bar + " " + reply, 0.84, 0.74).map(n => ({ ...n, t: n.t + i * 8 }));
});

export const secondSun: Song = {
  id: "second-sun", name: "Second Sun",
  about: "Bright tech house in C minor. Skipping bass, warm keys and a rising three-note refrain.",
  start: () => emptySong("Second Sun", 128, ["Sand", "Clap", "Bounce", "Keys", "Open", "Break", "Chorus", "Exit"], { root: 0, scale: "minor" }),
  steps: [
    {
      title: "Swing and snap", say: "The kick is steady. A light shaker and a late snap dance around it.",
      view: "session", track: "Drums", clip: "Bounce",
      apply(p) {
        p.swing = 0.14; p.arrangeLen = 128;
        const d = drumTrack(p, "Drums", 24, {
          bd: { sample: "kick-floor-g", level: 0.9 }, cp: { sample: "clap-dry", tune: 1, level: 0.53 }, rim: { sample: "snap", level: 0.5 }, sh: { sample: "brush", tune: -4, level: 0.62 },
          hh: { sample: "hat-tight", level: 0.45 }, oh: { sample: "brush", tune: 2, level: 0.52 }, mt: { sample: "palm", tune: 3, level: 0.73 }, fx: "riser", sd: { sample: "snare-tight", tune: -2, level: 0.65 },
        }, -4.2);
        const sand = [...steps("bd", "x...x...x...x...", 0.98), ...steps("sh", ".....x.x.....x.x", 0.18)];
        const clap = [...sand, ...steps("cp", "....x.......x...", 0.31), ...steps("rim", "....x.......x...", 0.24).map(n => ({ ...n, t: n.t + 0.017 }))];
        const bounce = [...repeat(clap, 4, 2), ...steps("oh", "..x...x...x...x. ..x...x...x...x.", 0.24), ...steps("mt", "...x.....x...... .......x.....x..", 0.29)];
        clip(d, 0, "Sand", 4, sand);
        clip(d, 1, "Clap", 4, clap);
        clip(d, 2, "Bounce", 8, bounce);
        clip(d, 6, "Wide", 8, [...bounce, ...steps("hh", ".x.......x...... ...x.....x......", 0.13)]);
        clip(d, 5, "Wind up", 32, [...steps("sh", "..x...x...x...x.", 0.21, 12), ...steps("rim", "....x.......x... ....x.......x...", 0.47, 16),
          ...steps("mt", "x..x..x...x.x...", 0.3, 24), ...steps("sd", "x..x..x.x.x.....", 0.24, 28), { t: 22.45, p: 51, v: 0.12, d: 1 }]);
      },
    },
    {
      title: "Bounce up an octave", say: "The bass holds the first offbeat and skips up for a short reply.",
      view: "session", track: "Bass",
      apply(p) {
        const b = synthTrack(p, "Bass", 202, { wave1: "triangle", wave2: "sawtooth", mix: 0.45, octave2: 0, detune: 0, sub: 0.12, fm: 0, cutoff: 385, res: 0.75, fenv: 480, fd: 0.086, fs: 0, a: 0.007, d: 0.195, s: 0.9, r: 0.018, mono: true, gain: 1, keytrack: 0 }, 0);
        clip(b, 2, "Spring", 32, bass.map(n => ({ ...n })));
        // A quiet root before the octave skip, then a fifth on the answering bar.
        const leap = bass.map(n => n.t % 8 === 6.5 ? { ...n, p: n.p - 5, v: 0.82 } : { ...n });
        roots.forEach((p, i) => leap.push({ t: i * 8 + 1.5, p, v: 0.58, d: 0.15 }));
        clip(b, 6, "Leap", 32, leap.sort((a, b) => a.t - b.t));
      },
    },
    {
      title: "Make a wooden echo", say: "A pair of soft mallet hits answers the bass from the left.",
      view: "session", track: "Arp", clip: "Marimba",
      apply(p) {
        const a = synthTrack(p, "Arp", 158, { wave1: "sine", wave2: "triangle", octave2: 1, mix: 0.28, fm: 0.24, detune: 2, a: 0.004, d: 0.135, s: 0.03, r: 0.105, cutoff: 2400, res: 0.8, fenv: 850, gain: 0.76 }, -11);
        clip(a, 3, "Marimba", 32, voicings.flatMap((v, i) =>
          line(`. . . ${v[1]} . . . . . . ${v[0]} . . . . . . ${v[2]} . . . . . ${v[1]} . . . . . . ${v[0]} .`, 0.63, 0.59)
            .map(n => ({ ...n, t: n.t + 8 * i }))));
        // The first three notes of the tune climb through the last two bars.
        clip(a, 5, "Pickup", 8, line("55! - . 58 . . 60 . 62 - 63 . . 65 . . 67! - 70 . 72 - . 74 75! - - . . . . .", 0.68, 0.72));
        a.pan = -0.35;
        fx(a, "delay", { time: 0.75, feedback: 0.25, mix: 0.23, pingpong: 1 });
      },
    },
    {
      title: "Turn chords into rhythm", say: "Hold the same high note as the bass changes underneath it.",
      view: "session", track: "Strings", clip: "Chords",
      apply(p) {
        const s = synthTrack(p, "Strings", 295, { wave1: "triangle", wave2: "sawtooth", mix: 0.36, detune: -6, unison: 2, spread: 8, cutoff: 1260, fenv: 1780, fd: 0.17, fs: 0.04, res: 1.2, a: 0.013, d: 0.32, s: 0.27, r: 0.26, gain: 0.59 }, -12);
        clip(s, 3, "Chords", 32, voicings.flatMap((v, i) => [
          ...chord(i * 8, 0.56, v, 0.7), ...chord(i * 8 + 1.5, 0.27, v, 0.49),
          ...chord(i * 8 + 3.25, 0.41, v, 0.61), ...chord(i * 8 + 4.5, 0.68, v, 0.71),
          ...chord(i * 8 + 6.5, 0.28, v, 0.56),
        ]));
        clip(s, 5, "Suspended", 32, voicings.flatMap((v, i) => [
          ...chord(i * 8, 4.65, [roots[i] + 12, ...v], 0.6), ...chord(i * 8 + 5.5, 0.88, v, 0.66),
        ]));
        s.pan = 0.21;
        fx(s, "chorus", { rate: 0.31, depth: 0.0025, mix: 0.22 });
        s.sendA = 0.16;
      },
    },
    {
      title: "Sing it back", say: "Three notes rise, hang in the air, then tumble back down.",
      view: "session", track: "Lead", clip: "Sunrise",
      apply(p) {
        const l = synthTrack(p, "Lead", 47, { wave1: "triangle", wave2: "square", mix: 0.27, detune: 4, unison: 2, spread: 6, a: 0.014, d: 0.4, s: 0.58, r: 0.24, cutoff: 1580, fenv: 1400, res: 1.3, fm: 0.12, lfoRate: 4.9, lfoPitch: 0.047, gain: 0.76 }, -7.3);
        const melody = line(tune.join(" "), 0.69, 0.88);
        clip(l, 4, "Sunrise", 32, melody);
        clip(l, 5, "Distant", 32, melody.filter(n => n.t % 8 < 4).map(n => ({ ...n, p: n.p - 12 })));
        clip(l, 6, "Lift", 32, [...melody, ...melody.filter(n => n.v > 0.75 || n.t % 8 === 2).map(n => ({ ...n, p: n.p - 12, v: 0.4 }))]);
        l.pan = -0.065; l.sendA = 0.16;
        fx(l, "delay", { time: 0.75, feedback: 0.29, mix: 0.205, pingpong: 1 });
      },
    },
    {
      title: "Pull the floor away", say: "Let the chord ring on its own. Eight bars later, bring the tune back up an octave.",
      view: "arrange",
      apply(p) {
        const d = T(p, "Drums"), b = T(p, "Bass"), a = T(p, "Arp"), s = T(p, "Strings"), l = T(p, "Lead");
        place(d, "Sand", 1, 9); place(d, "Clap", 9, 17); place(d, "Bounce", 17, 57);
        place(d, "Wind up", 57, 65); place(d, "Wide", 65, 81);
        place(d, "Bounce", 81, 89); place(d, "Wide", 89, 97); place(d, "Bounce", 97, 113);
        place(d, "Clap", 113, 121); place(d, "Sand", 121, 129);
        place(b, "Spring", 33, 57); place(b, "Leap", 65, 81); place(b, "Spring", 81, 97);
        place(a, "Marimba", 41, 49); place(a, "Marimba", 53, 57); place(a, "Marimba", 61, 63); place(a, "Pickup", 63, 65);
        place(a, "Marimba", 69, 89);
        place(s, "Chords", 33, 57); place(s, "Suspended", 57, 65); place(s, "Chords", 65, 97);
        place(l, "Distant", 41, 49); place(l, "Sunrise", 49, 57); place(l, "Distant", 57, 64.5);
        place(l, "Lift", 65, 81); place(l, "Sunrise", 89, 97);
        automate(a, "vol", [[41, -1], [57, 0], [63, 2], [64.7, 3], [65, -1]]);
        automate(s, "cutoff", [[33, 440], [49, 1150], [57, 770], [61, 530], [64, 2100], [65, 1850], [81, 780], [89, 1420], [97, 420]]);
        automate(s, "sendA", [[53, 0.12], [57, 0.38], [63, 0.56], [64.6, 0.08], [89, 0.14]]);
        automate(l, "cutoff", [[41, 710], [49, 1370], [57, 1030], [61, 920], [65, 2690], [81, 1360], [89, 2090], [97, 840]]);
        automate(l, "vol", [[41, -4], [49, 0], [57, -1], [64, 1], [65, -0.25], [89, 0]]);
        automate(b, "cutoff", [[33, 250], [57, 540], [65, 660], [81, 260], [97, 530]]);
        automate(d, "filter", [[1, -0.21], [17, -0.08], [33, 0], [57, -0.13], [65, 0], [113, -0.07], [129, -0.22]]);
        p.master = { vol: -1, glue: 0.16, ceiling: -1.2, eqLow: 0, eqHigh: -0.4 };
      },
    },
  ],
};
