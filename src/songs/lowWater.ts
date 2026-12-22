import { automate, clip, drumTrack, emptySong, fx, line, place, samplerTrack, steps, strum, T, type Song } from "./build.ts";
import type { Note } from "../core/project.ts";

// Low Water: acoustic folk in D major, 84 BPM, 4/4. Built for a voice to sit on top.
// Intro 4 bars, verse 8, guitar break 8, verse 8, outro 4, then the last chord rings for 2.
// Verse: D A | Bm | D | G | Em | A | G | D. Every verse line takes two bars and starts on a downbeat.

type Shape = { name: string; bass: [number, number]; treble: [number, number, number]; full: number[] };
const SHAPES: Record<string, Shape> = {
  D: { name: "D", bass: [50, 45], treble: [57, 62, 66], full: [50, 57, 62, 66] },
  A: { name: "A", bass: [45, 52], treble: [57, 61, 64], full: [45, 52, 57, 61, 64] },
  Asus: { name: "Asus4", bass: [45, 52], treble: [57, 62, 64], full: [45, 52, 57, 62, 64] },
  Bm: { name: "Bm", bass: [47, 54], treble: [59, 62, 66], full: [47, 54, 59, 62, 66] },
  G: { name: "G", bass: [43, 50], treble: [55, 59, 67], full: [43, 47, 50, 55, 62, 67] },
  Em: { name: "Em", bass: [40, 47], treble: [55, 59, 64], full: [40, 47, 52, 55, 59, 64] },
};
const ROOT: Record<string, number> = { D: 38, A: 33, Asus: 33, Bm: 35, G: 31, Em: 28 };

// One entry per bar; "D A" changes chord halfway through the bar.
const INTRO = ["D", "G", "D", "A"];
const VERSE = ["D A", "Bm", "D", "G", "Em", "A", "G", "D"];
const BREAK = ["G", "D", "A", "Bm", "G", "D", "Em A", "Asus A"];
const OUTRO = ["G", "D", "G A", "D"];

// Small, repeatable timing and touch differences so the parts do not sound quantized.
function humanize(notes: Note[], seed: number, time = 0.012, vel = 0.06): Note[] {
  let a = seed;
  const r = () => { a = (a * 1103515245 + 12345) % 2147483648; return a / 2147483648 - 0.5; };
  return notes.map((n) => ({ ...n, t: Math.max(0, n.t + r() * 2 * time), v: Math.min(1, Math.max(0.05, n.v + r() * 2 * vel)) }));
}

// Split each bar into [start beat, length, shape] pieces.
function pieces(bars: string[]) {
  return bars.flatMap((b, i) => {
    const names = b.split(" ");
    const len = 4 / names.length;
    return names.map((n, k) => ({ t: i * 4 + k * len, len, s: SHAPES[n], name: n }));
  });
}

// Travis picking: the thumb alternates bass notes on the beat, fingers fill the off beats.
function pick(bars: string[], v = 0.42): Note[] {
  const out: Note[] = [];
  for (const { t, len, s } of pieces(bars)) {
    const [b1, b2] = s.bass, [t1, t2, t3] = s.treble;
    const half = [[0, b1, 0.95], [0, t3, 0.75], [0.5, t1, 0.7], [1, b2, 0.85], [1.5, t2, 0.75]] as const;
    for (let o = 0; o < len; o += 2) {
      for (const [at, p, w] of half) {
        const start = t + o + at;
        // Let notes ring until the chord changes.
        out.push({ t: start, d: Math.min(p < 52 ? 1.9 : 1.45, t + len - start + 0.08), p, v: v * w });
      }
      if (o + 2 <= len) out.push({ t: t + o + 1.75, d: 0.3, p: t3, v: v * 0.45 }); // a light grace on the "a"
    }
  }
  return out;
}

// Strum pattern: down, down-up, up, down-up (beats 1, 2, 2&, 3&, 4, 4&).
function strumBars(bars: string[], v = 0.72): Note[] {
  const out: Note[] = [];
  const hits: [number, "down" | "up", number][] = [[0, "down", 1], [1, "down", 0.82], [1.5, "up", 0.62], [2.5, "up", 0.66], [3, "down", 0.85], [3.5, "up", 0.6]];
  const ps = pieces(bars);
  for (let i = 0; i < bars.length; i++) {
    for (const [at, dir, w] of hits) {
      const beat = i * 4 + at;
      const piece = ps.find((p) => beat >= p.t - 1e-9 && beat < p.t + p.len - 1e-9)!;
      const next = hits.find(([b]) => b > at)?.[0] ?? 4;
      const strings = dir === "down" ? piece.s.full : piece.s.full.slice(-3);
      out.push(...strum(beat, next - at + 0.05, strings, dir, v * w, dir === "down" ? 0.028 : 0.02));
    }
  }
  return out;
}

// Upright-style bass: root on 1, fifth on 3, a walk into the next chord.
function bassLine(bars: string[]): Note[] {
  const out: Note[] = [];
  const ps = pieces(bars);
  ps.forEach((p, i) => {
    const r = ROOT[p.name];
    out.push({ t: p.t, d: Math.min(1.8, p.len - 0.1), p: r, v: 0.8 });
    if (p.len >= 4) out.push({ t: p.t + 2, d: 1.2, p: r + 7, v: 0.66 });
    const next = ps[i + 1];
    if (next && ROOT[next.name] !== r && p.len >= 4) {
      const to = ROOT[next.name];
      out.push({ t: p.t + 3.5, d: 0.45, p: to + (to > r ? -1 : 2), v: 0.58 });
    }
  });
  return out;
}

const pad = (bars: string[]) => pieces(bars).flatMap((p) => p.s.treble.map((n) => ({ t: p.t, d: p.len, p: n, v: 0.5 })));

const lead = [
  "74 - - - - - 71 - 69 - - - 67 - - -",
  "66 - - - - - - - 69 - 66 - 62 - - -",
  "64 - - - 66 - 69 - - - - - 66 - 64 -",
  "66 - - - - - - - - - - - . . 62 64",
  "67 - - - 71 - - - 69 - 67 - 66 - - -",
  "66 - - - 69 - - - 74 - - - 73 - 71 -",
  "71 - - - 67 - - - 69 - - - 67 - 64 -",
  "64 - - - - - - - - - - - . . . .",
].join(" ");

export const lowWater: Song = {
  id: "low-water", name: "Low Water",
  about: "Acoustic folk in D major at 84 BPM. Fingerpicked verses, a strummed guitar break and room for a singer.",
  start: () => emptySong("Low Water", 84, ["Intro", "Verse", "Break", "Verse 2", "Outro"], { root: 2, scale: "major" }),
  steps: [
    {
      title: "Pick the chords", say: "One steel-string guitar. The thumb walks the bass while the fingers pick the strings above.",
      view: "session", track: "Guitar", clip: "Verse picking",
      apply(p) {
        p.arrangeLen = 34;
        const g = samplerTrack(p, "Guitar", 32, "steel-guitar", { r: 0.18, gain: 0.9 }, -9);
        clip(g, 0, "Intro picking", 16, humanize(pick(INTRO, 0.4), 11));
        clip(g, 1, "Verse picking", 32, humanize(pick(VERSE, 0.4), 12));
        clip(g, 4, "Outro picking", 24, humanize([...pick(OUTRO, 0.38), ...strum(16, 8, SHAPES.D.full, "down", 0.5, 0.06)], 13));
        g.pan = -0.12;
        fx(g, "eq", { lowCut: 75, low: -1, mid: -1.5, midFreq: 350, high: 1.5, highCut: 16000 });
        fx(g, "comp", { threshold: -20, ratio: 2.5, attack: 0.012, release: 0.2, makeup: 2 });
        g.sendA = 0.14;
      },
    },
    {
      title: "Strum it", say: "A second guitar strums the same chords. Downstrokes land on the beat, lighter upstrokes fill between.",
      view: "session", track: "Strum", clip: "Break strum",
      apply(p) {
        const s = samplerTrack(p, "Strum", 40, "steel-guitar", { r: 0.12, gain: 0.85 }, -9);
        clip(s, 2, "Break strum", 32, humanize(strumBars(BREAK, 0.74), 21, 0.008, 0.05));
        clip(s, 3, "Verse strum", 32, humanize(strumBars(VERSE, 0.62), 22, 0.008, 0.05));
        s.pan = 0.3;
        fx(s, "eq", { lowCut: 110, low: -2, mid: -2, midFreq: 300, high: 2, highCut: 15000 });
        fx(s, "comp", { threshold: -22, ratio: 3, attack: 0.006, release: 0.15, makeup: 2 });
        s.sendA = 0.12;
      },
    },
    {
      title: "Sing it on the guitar", say: "Between verses a lead guitar plays a tune made from the vocal's own notes.",
      view: "session", track: "Lead", clip: "Break lead",
      apply(p) {
        const l = samplerTrack(p, "Lead", 24, "steel-guitar", { r: 0.25, gain: 0.85 }, -10);
        clip(l, 2, "Break lead", 32, humanize(line(lead, 0.82, 1), 31, 0.01, 0.04));
        l.pan = -0.35;
        fx(l, "delay", { time: 0.75, feedback: 0.22, mix: 0.14, pingpong: 1 });
        l.sendA = 0.2;
      },
    },
    {
      title: "Add a bass", say: "An upright bass: root on the first beat, the fifth on the third, and a step into each new chord.",
      view: "session", track: "Bass", clip: "Break bass",
      apply(p) {
        const b = samplerTrack(p, "Bass", 210, "upright-bass", { r: 0.12, gain: 0.9 }, -8);
        clip(b, 2, "Break bass", 32, humanize(bassLine(BREAK), 41, 0.008, 0.04));
        clip(b, 3, "Verse bass", 32, humanize(bassLine(VERSE), 42, 0.008, 0.04));
        fx(b, "comp", { threshold: -18, ratio: 4, attack: 0.01, release: 0.18, makeup: 2 });
      },
    },
    {
      title: "Stomp and shake", say: "A foot stomp on one and three, tambourine on two and four, a quiet shaker in between.",
      view: "session", track: "Stomp", clip: "Break stomp",
      apply(p) {
        const d = drumTrack(p, "Stomp", 18, {
          bd: { sample: "stomp", level: 0.9 }, tb: { sample: "tambourine", level: 0.5 },
          sh: { sample: "shaker", level: 0.4 }, cp: { sample: "hand-claps", level: 0.55 },
        }, -10);
        const bar1 = [...steps("bd", "x.......x.......", 0.9), ...steps("tb", "....x.......x...", 0.55), ...steps("sh", "..x...x...x...x.", 0.25)];
        const groove = humanize(Array.from({ length: 8 }, (_, i) => bar1.map((n) => ({ ...n, t: n.t + i * 4 }))).flat(), 51, 0.01, 0.05);
        clip(d, 2, "Break stomp", 32, groove);
        // In the second verse, hands clap with the tambourine for the last four bars.
        clip(d, 3, "Verse stomp", 32, [...groove, ...humanize(steps("cp", "....x.......x... ....x.......x... ....x.......x... ....x.......x...", 0.5, 16), 52, 0.012, 0.06)]);
        d.sendA = 0.16;
      },
    },
    {
      title: "Hold a soft pad", say: "Under the second verse, quiet strings hold the top of each chord.",
      view: "session", track: "Strings", clip: "Verse strings",
      apply(p) {
        const s = samplerTrack(p, "Strings", 280, "string-pad", { a: 0.4, r: 0.9, gain: 0.7 }, -24);
        clip(s, 3, "Verse strings", 32, pad(VERSE));
        s.sendA = 0.3;
        fx(s, "eq", { lowCut: 200, low: 0, mid: 0, midFreq: 1000, high: -3, highCut: 9000 });
      },
    },
    {
      title: "Lay out the song", say: "Intro, verse, the guitar break, the full second verse, then let it ring out.",
      view: "arrange",
      apply(p) {
        const g = T(p, "Guitar"), s = T(p, "Strum"), l = T(p, "Lead"), b = T(p, "Bass"), d = T(p, "Stomp"), st = T(p, "Strings");
        place(g, "Intro picking", 1, 5); place(g, "Verse picking", 5, 13); place(g, "Verse picking", 21, 29); place(g, "Outro picking", 29, 35);
        place(s, "Break strum", 13, 21); place(s, "Verse strum", 21, 29);
        place(l, "Break lead", 13, 21);
        place(b, "Break bass", 13, 21); place(b, "Verse bass", 21, 29);
        place(d, "Break stomp", 13, 21); place(d, "Verse stomp", 21, 29);
        place(st, "Verse strings", 21, 29);
        // Volume automation is relative to the fader. The picked guitar steps back while the strummer carries the second verse.
        automate(g, "vol", [[1, 0], [20.9, 0], [21, -3], [28.9, -3], [29, 0]]);
        automate(st, "vol", [[21, -10], [23, 0]]);
        // Strummer and stomp drop back under the voice in the second verse.
        automate(s, "vol", [[13, 0], [20.9, 0], [21, -4]]);
        automate(d, "vol", [[13, 0], [20.9, 0], [21, -3]]);
        p.master = { vol: 0, glue: 0.12, ceiling: -1, eqLow: 0, eqHigh: 0.5 };
      },
    },
  ],
};

