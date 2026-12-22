// OpenProd Factory, acoustic set: a studio drum kit, brushes, hand percussion and a family of
// plucked and bowed instruments. All modelled from code, so they are CC0 like the rest.
import type { FactoryHit, FactoryInst, Rendered } from "./factory.ts";
import { STEEL, TAU, addInto, additive, biquad, buf, expEnv, bronze, mono, noise, normalize, plucked, rng, sawStack, shape, stereoize, type Bronze, type StringOpts } from "./dsp.ts";

// ---------- drums ----------

// A struck membrane: the modes of a circular drum head, each with its own decay, and a pitch
// that settles as the head relaxes after the hit.
function membrane(sr: number, o: { f: number; sec: number; tau: number; bend?: number; bendTau?: number; modes?: [number, number, number][]; seed: number }) {
  const x = buf(sr, o.sec);
  const modes = o.modes ?? [[1, 1, 1], [1.59, 0.45, 0.55], [2.14, 0.28, 0.4], [2.3, 0.18, 0.35], [2.65, 0.12, 0.3]];
  const r = rng(o.seed);
  for (const [ratio, amp, life] of modes) {
    let ph = r();
    for (let i = 0; i < x.length; i++) {
      const t = i / sr;
      const fr = o.f * ratio * (1 + (o.bend ?? 0.12) * expEnv(t, o.bendTau ?? 0.03));
      ph += fr / sr;
      x[i] += Math.sin(TAU * ph) * amp * expEnv(t, o.tau * life);
    }
  }
  return x;
}

// Short filtered noise: beater, stick or hand contact.
function contact(sr: number, sec: number, hz: number, q: number, tau: number, seed: number) {
  const x = noise(Math.floor(sr * sec), seed);
  biquad(x, sr, "bp", hz, q);
  for (let i = 0; i < x.length; i++) x[i] *= expEnv(i / sr, tau);
  return x;
}

// Bright noise envelope for snare wires, cymbal wash and brushes.
function wash(sr: number, sec: number, lo: number, hi: number, tau: number, attack: number, seed: number) {
  const x = noise(Math.floor(sr * sec), seed);
  biquad(x, sr, "hp", lo, 0.7);
  biquad(x, sr, "lp", hi, 0.7);
  for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] *= Math.min(1, t / attack) * expEnv(t, tau); }
  return x;
}

function acousticKick(sr: number, f: number, tau: number, seed: number, beater = 0.5) {
  const x = membrane(sr, { f, sec: 1.4, tau, bend: 0.5, bendTau: 0.012, modes: [[1, 1, 1], [1.5, 0.25, 0.4], [2.2, 0.1, 0.25]], seed });
  addInto(x, contact(sr, 0.03, 3200, 0.8, 0.004, seed + 1), beater);
  addInto(x, contact(sr, 0.12, 600, 1.2, 0.03, seed + 2), 0.25); // shell and port
  return biquad(x, sr, "peak", 380, 1.4, -5);
}

function acousticSnare(sr: number, f: number, wires: number, seed: number, rim = 0) {
  const x = membrane(sr, { f, sec: 1.1, tau: 0.16, bend: 0.06, seed });
  addInto(x, wash(sr, 1.1, 1800, 9000, 0.17, 0.001, seed + 1), wires);
  addInto(x, contact(sr, 0.02, 5000, 0.7, 0.002, seed + 2), 0.6);
  if (rim) addInto(x, contact(sr, 0.15, 900, 6, 0.03, seed + 3), rim);
  return x;
}

function acousticTom(sr: number, f: number, seed: number) {
  const x = membrane(sr, { f, sec: 1.6, tau: 0.45, bend: 0.1, bendTau: 0.05, seed });
  addInto(x, contact(sr, 0.02, 2500, 0.8, 0.003, seed + 1), 0.25);
  return x;
}

// Cymbal shapes, set against recorded cymbals: the body sits near 4 kHz, and the top dies first.
type Shape = Omit<Bronze, "sec" | "seed">;
const CRASH: Shape = { modes: 900, lo: 220, hi: 16500, bloom: 0.02, stick: 0.16,
  level: [[220, -20], [500, -11], [1000, -13], [2000, -8], [4000, -3], [8000, -5], [16000, -12]],
  tau: [[220, 1.6], [1000, 1.3], [4000, 0.95], [8000, 0.6], [16000, 0.3]] };
const HAT: Shape = { modes: 1000, lo: 330, hi: 18000, stick: 0.25,
  level: [[330, -24], [700, -14], [2000, -12], [4000, -7], [8000, -3], [16000, -3]],
  tau: [[330, 1], [18000, 1]] };
const RIDE: Shape = { modes: 520, lo: 260, hi: 15000, stick: 0.35,
  level: [[260, -20], [600, -13], [1500, -11], [3500, -4], [8000, -7], [15000, -13]],
  tau: [[260, 1.8], [1000, 1.4], [4000, 0.9], [8000, 0.4], [15000, 0.15]] };
// `size` moves the pitch, `ring` scales how long it lasts.
function cymbal(sr: number, shape: Shape, sec: number, seed: number, size = 1, ring = 1, stick = shape.stick) {
  const at = (c: [number, number][], k: number) => c.map(([f, v]): [number, number] => [f / size, v * k]);
  return bronze(sr, { ...shape, sec, seed, stick, lo: shape.lo / size, level: at(shape.level, 1), tau: at(shape.tau, ring) });
}
// Both sides share one gain, so the picture stays centred.
function wide([l, r]: [Float32Array, Float32Array], sr: number): Rendered {
  let top = 1e-9;
  for (let i = 0; i < l.length; i++) top = Math.max(top, Math.abs(l[i]), Math.abs(r[i]));
  for (let i = 0; i < l.length; i++) { l[i] *= 0.95 / top; r[i] *= 0.95 / top; }
  return { ch: [l, r], sr };
}
const bell = (sr: number, hz: number) => additive(sr, hz, 3, [[1, 1, 1.1], [1.52, 0.5, 0.8], [2.41, 0.6, 0.7], [3.87, 0.35, 0.4], [5.3, 0.2, 0.25]], 0.0005);
export const crashCymbal = (sr: number, seed: number, size = 1, sec = 4, ring = 1) => wide(cymbal(sr, CRASH, sec, seed, size, ring), sr);
export const rideCymbal = (sr: number, seed: number, sec = 4) => mono(cymbal(sr, RIDE, sec, seed)[0], sr);

function brushSlap(sr: number, seed: number) {
  const x = wash(sr, 0.5, 1200, 7000, 0.09, 0.006, seed);
  addInto(x, membrane(sr, { f: 190, sec: 0.5, tau: 0.08, bend: 0.03, seed: seed + 1 }), 0.25);
  return x;
}

function brushSweep(sr: number, seed: number) {
  // One circle of a brush across the head: a slow swell and fall with a little grain.
  const sec = 1.2, x = noise(Math.floor(sr * sec), seed);
  biquad(x, sr, "bp", (i) => 2200 + 900 * Math.sin((TAU * i) / (sr * sec)), 0.6);
  for (let i = 0; i < x.length; i++) { const t = i / sec / sr; x[i] *= Math.sin(Math.PI * t) ** 1.5 * (0.8 + 0.2 * Math.sin(TAU * 7 * t)); }
  return x;
}

function stomp(sr: number, seed: number) {
  const x = membrane(sr, { f: 68, sec: 0.6, tau: 0.09, bend: 0.4, bendTau: 0.015, modes: [[1, 1, 1], [2.4, 0.4, 0.5], [3.9, 0.25, 0.3]], seed });
  addInto(x, contact(sr, 0.08, 320, 1.5, 0.02, seed + 1), 0.7); // floorboard
  addInto(x, contact(sr, 0.03, 2400, 0.7, 0.004, seed + 2), 0.2); // heel
  return x;
}

function handClap(sr: number, seed: number) {
  const x = contact(sr, 0.25, 1300, 1.1, 0.035, seed);
  addInto(x, contact(sr, 0.05, 2600, 1, 0.006, seed + 1), 0.6);
  return x;
}

function cajon(sr: number, slap: boolean, seed: number) {
  if (!slap) {
    const x = membrane(sr, { f: 88, sec: 0.7, tau: 0.12, bend: 0.25, modes: [[1, 1, 1], [2.1, 0.35, 0.5]], seed });
    addInto(x, contact(sr, 0.03, 1800, 1, 0.006, seed + 1), 0.3);
    return x;
  }
  const x = wash(sr, 0.4, 1500, 8000, 0.06, 0.0005, seed); // the snare wires behind the face
  addInto(x, contact(sr, 0.1, 420, 2, 0.02, seed + 1), 1.2);
  return x;
}

function handDrum(sr: number, f: number, tau: number, seed: number) {
  const x = membrane(sr, { f, sec: 0.9, tau, bend: 0.05, modes: [[1, 1, 1], [1.5, 0.5, 0.6], [1.98, 0.3, 0.4], [2.44, 0.2, 0.3]], seed });
  addInto(x, contact(sr, 0.02, 3000, 0.8, 0.002, seed + 1), 0.3);
  return x;
}

export const ACOUSTIC_HITS: FactoryHit[] = [
  { id: "ac-kick", name: "Kick Studio", cat: "Acoustic Kit", make: (sr) => mono(acousticKick(sr, 58, 0.22, 1001), sr) },
  { id: "ac-kick-open", name: "Kick Open (resonant)", cat: "Acoustic Kit", make: (sr) => mono(acousticKick(sr, 62, 0.45, 1002, 0.35), sr) },
  { id: "ac-kick-jazz", name: "Kick Jazz 18in", cat: "Acoustic Kit", make: (sr) => mono(acousticKick(sr, 74, 0.5, 1003, 0.25), sr) },
  { id: "ac-snare", name: "Snare Studio", cat: "Acoustic Kit", make: (sr) => mono(acousticSnare(sr, 190, 0.7, 1010), sr) },
  { id: "ac-snare-deep", name: "Snare Deep", cat: "Acoustic Kit", make: (sr) => mono(acousticSnare(sr, 160, 0.6, 1011), sr) },
  { id: "ac-snare-rimshot", name: "Snare Rimshot", cat: "Acoustic Kit", make: (sr) => mono(acousticSnare(sr, 205, 0.8, 1012, 0.6), sr) },
  { id: "ac-snare-ghost", name: "Snare Ghost Note", cat: "Acoustic Kit", make: (sr) => { const x = acousticSnare(sr, 195, 0.45, 1013); biquad(x, sr, "lp", 5000); return { ch: [normalize(x, 0.4)], sr }; } },
  { id: "ac-cross-stick", name: "Cross Stick", cat: "Acoustic Kit", make: (sr) => { const x = contact(sr, 0.2, 1700, 4, 0.03, 1014); addInto(x, contact(sr, 0.2, 520, 5, 0.04, 1015), 0.8); return mono(x, sr); } },
  { id: "ac-tom-high", name: "Tom Rack High", cat: "Acoustic Kit", make: (sr) => mono(acousticTom(sr, 165, 1020), sr) },
  { id: "ac-tom-mid", name: "Tom Rack Low", cat: "Acoustic Kit", make: (sr) => mono(acousticTom(sr, 125, 1021), sr) },
  { id: "ac-tom-floor", name: "Tom Floor", cat: "Acoustic Kit", make: (sr) => mono(acousticTom(sr, 88, 1022), sr) },
  { id: "ac-hat-closed", name: "Hi-Hat Closed", cat: "Acoustic Kit", make: (sr) => mono(cymbal(sr, HAT, 0.4, 1030, 1, 0.045)[0], sr) },
  { id: "ac-hat-half", name: "Hi-Hat Half Open", cat: "Acoustic Kit", make: (sr) => mono(cymbal(sr, HAT, 1, 1031, 1, 0.16)[0], sr) },
  { id: "ac-hat-open", name: "Hi-Hat Open", cat: "Acoustic Kit", make: (sr) => mono(cymbal(sr, HAT, 2, 1032, 1, 0.42)[0], sr) },
  { id: "ac-hat-pedal", name: "Hi-Hat Pedal", cat: "Acoustic Kit", make: (sr) => mono(cymbal(sr, HAT, 0.25, 1033, 1.1, 0.028, 0.05)[0], sr) },
  { id: "ac-crash", name: "Crash 18in", cat: "Acoustic Kit", make: (sr) => crashCymbal(sr, 1040) },
  { id: "ac-crash-dark", name: "Crash Dark 20in", cat: "Acoustic Kit", make: (sr) => crashCymbal(sr, 1041, 1.45, 5, 1.25) },
  { id: "ac-splash", name: "Splash 10in", cat: "Acoustic Kit", make: (sr) => crashCymbal(sr, 1042, 0.62, 1.6, 0.36) },
  { id: "ac-ride", name: "Ride 21in", cat: "Acoustic Kit", make: (sr) => rideCymbal(sr, 1043) },
  { id: "ac-ride-bell", name: "Ride Bell", cat: "Acoustic Kit", make: (sr) => mono(addInto(cymbal(sr, RIDE, 3, 1044, 1, 0.6)[0], bell(sr, 760), 0.35), sr) },
  { id: "ac-china", name: "China 16in", cat: "Acoustic Kit", make: (sr) => { const [l, r] = cymbal(sr, CRASH, 2.5, 1045, 1.1, 0.55); for (const x of [l, r]) biquad(x, sr, "peak", 2800, 1.5, 7); return wide([l, r], sr); } },
  { id: "brush-slap", name: "Brush Slap", cat: "Brushes", make: (sr) => mono(brushSlap(sr, 1050), sr) },
  { id: "brush-sweep", name: "Brush Sweep", cat: "Brushes", make: (sr) => mono(brushSweep(sr, 1051), sr) },
  { id: "brush-tap", name: "Brush Tap", cat: "Brushes", make: (sr) => { const x = wash(sr, 0.2, 2500, 9000, 0.03, 0.002, 1052); return { ch: [normalize(x, 0.6)], sr }; } },
  { id: "stomp", name: "Foot Stomp", cat: "Folk & Hands", make: (sr) => mono(stomp(sr, 1060), sr) },
  { id: "stomp-heavy", name: "Foot Stomp Heavy", cat: "Folk & Hands", make: (sr) => mono(addInto(stomp(sr, 1061), stomp(sr, 1062), 0.7, Math.floor(sr * 0.008)), sr) },
  { id: "hand-clap", name: "Hand Clap", cat: "Folk & Hands", make: (sr) => mono(handClap(sr, 1063), sr) },
  { id: "hand-claps", name: "Hand Claps (group)", cat: "Folk & Hands", make: (sr) => { const x = handClap(sr, 1064); [0.011, 0.019, 0.027].forEach((d, k) => addInto(x, handClap(sr, 1065 + k), 0.7, Math.floor(sr * d))); return stereoize(x, sr, 13); } },
  { id: "knee-slap", name: "Knee Slap", cat: "Folk & Hands", make: (sr) => mono(addInto(contact(sr, 0.15, 700, 1.4, 0.025, 1068), membrane(sr, { f: 140, sec: 0.2, tau: 0.04, seed: 1069 }), 0.5), sr) },
  { id: "cajon-bass", name: "Cajon Bass", cat: "Folk & Hands", make: (sr) => mono(cajon(sr, false, 1070), sr) },
  { id: "cajon-slap", name: "Cajon Slap", cat: "Folk & Hands", make: (sr) => mono(cajon(sr, true, 1071), sr) },
  { id: "bongo-high", name: "Bongo High", cat: "Folk & Hands", make: (sr) => mono(handDrum(sr, 420, 0.12, 1072), sr) },
  { id: "bongo-low", name: "Bongo Low", cat: "Folk & Hands", make: (sr) => mono(handDrum(sr, 290, 0.16, 1073), sr) },
  { id: "djembe-bass", name: "Djembe Bass", cat: "Folk & Hands", make: (sr) => mono(handDrum(sr, 78, 0.18, 1074), sr) },
  { id: "djembe-slap", name: "Djembe Slap", cat: "Folk & Hands", make: (sr) => mono(addInto(handDrum(sr, 360, 0.06, 1075), contact(sr, 0.05, 2800, 1.2, 0.008, 1076), 1), sr) },
  { id: "frame-drum", name: "Frame Drum", cat: "Folk & Hands", make: (sr) => mono(handDrum(sr, 110, 0.35, 1077), sr) },
  { id: "jingle-stick", name: "Jingle Stick", cat: "Folk & Hands", make: (sr) => mono(cymbal(sr, HAT, 0.6, 1078, 0.5, 0.13)[0], sr) },
];

// ---------- plucked strings ----------

const NYLON: StringOpts = {
  t60: (f) => Math.max(2.5, Math.min(8, 7 - 1.7 * Math.log2(f / 82.4))),
  loss: [0.42, 0.34], pick: 1 / 6,
  excite: [(f) => Math.min(2200, 500 + f * 3), (f) => Math.min(4500, 900 + f * 7)],
  courses: [[1.2, 0.2]],
  body: [[98, 3, 7], [195, 2.5, 4], [390, 2, 2], [2500, 1, -4]],
  bright: [-4, -1], click: [0.12, 0.2], clickHz: [1100, 2200],
};

const TWELVE: StringOpts = { ...STEEL, courses: [[1200.8, 0.42], [2.2, 0.3]], t60: (f) => STEEL.t60(f) * 0.9 };

const BANJO: StringOpts = {
  t60: (f) => Math.max(1.2, Math.min(3.5, 3.2 - 0.8 * Math.log2(f / 146.8))),
  loss: [0.16, 0.1], pick: 1 / 10,
  excite: [(f) => Math.min(6000, 1500 + f * 10), (f) => Math.min(12000, 3000 + f * 18)],
  courses: [[2.5, 0.15]],
  body: [[320, 2, 6], [1000, 1.5, 5], [2600, 2, 4], [150, 1, -6]],
  bright: [3, 6], click: [0.3, 0.5], clickHz: [3000, 5000], lowCut: 120,
};

const MANDOLIN: StringOpts = {
  t60: (f) => Math.max(1.4, Math.min(4, 4 - 1 * Math.log2(f / 196))),
  loss: [0.2, 0.14], pick: 1 / 8,
  excite: [(f) => Math.min(6000, 1200 + f * 8), (f) => Math.min(11000, 2400 + f * 14)],
  courses: [[3.2, 0.9]],
  body: [[220, 3, 5], [450, 2, 4], [1100, 1.5, 2]],
  bright: [1, 4], click: [0.25, 0.4], clickHz: [2800, 4500], lowCut: 150,
};

const UKULELE: StringOpts = {
  t60: (f) => Math.max(1.5, Math.min(3.5, 3.4 - 1 * Math.log2(f / 261.6))),
  loss: [0.4, 0.32], pick: 1 / 5,
  excite: [(f) => Math.min(2400, 600 + f * 3), (f) => Math.min(5000, 1200 + f * 6)],
  courses: [],
  body: [[260, 3, 6], [520, 2, 3], [2000, 1, -2]],
  bright: [-2, 1], click: [0.15, 0.25], clickHz: [1500, 2600], lowCut: 160,
};

const UPRIGHT: StringOpts = {
  t60: (f) => Math.max(1.6, Math.min(4, 3.5 - 0.6 * Math.log2(f / 41.2))),
  loss: [0.62, 0.52], pick: 1 / 4,
  excite: [(f) => Math.min(900, 250 + f * 3), (f) => Math.min(1800, 400 + f * 6)],
  courses: [],
  body: [[65, 2, 6], [130, 2, 4], [260, 2, 2], [1200, 1, -6]],
  click: [0.2, 0.3], clickHz: [700, 1200], lowCut: 30,
};

const BASS_GUITAR: StringOpts = {
  t60: (f) => Math.max(3, Math.min(7, 6.5 - 0.8 * Math.log2(f / 41.2))),
  loss: [0.38, 0.28], pick: 1 / 6,
  excite: [(f) => Math.min(1800, 400 + f * 5), (f) => Math.min(4000, 700 + f * 10)],
  courses: [],
  body: [[80, 2, 4], [160, 2, 2]],
  click: [0.12, 0.25], clickHz: [1200, 2400], lowCut: 30,
};

const HARP_GUT: StringOpts = {
  t60: (f) => Math.max(2.5, Math.min(9, 8 - 1.5 * Math.log2(f / 65))),
  loss: [0.38, 0.3], pick: 1 / 2.1,
  excite: [(f) => Math.min(2500, 600 + f * 3), (f) => Math.min(4500, 900 + f * 6)],
  courses: [],
  body: [[180, 2, 3], [600, 1.5, 2]],
  click: [0.05, 0.1], clickHz: [1000, 1800], lowCut: 50,
};

const DULCIMER: StringOpts = { ...MANDOLIN, loss: [0.18, 0.12], courses: [[0.8, 0.9], [-1.2, 0.6]], body: [[300, 2, 4], [800, 2, 3]], t60: (f) => Math.max(2.5, 6 - 1.2 * Math.log2(f / 196)) };

const string = (o: StringOpts, len: number) => (sr: number, f: number, n: number, layer: number) => normalize(plucked(sr, f, len, layer, 1200 + n * 3 + layer, o));

// ---------- bowed, blown and swelled ----------

// Bowed string: a sawtooth (the stick-slip motion), filtered by a body with strong formants,
// vibrato that fades in, and a little bow noise on the attack.
function bowed(sr: number, f: number, sec: number, body: [number, number, number][], attack: number, seed: number) {
  const x = buf(sr, sec), r = rng(seed);
  let ph = r();
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    const vib = 1 + 0.0035 * Math.min(1, Math.max(0, (t - 0.25) / 0.4)) * Math.sin(TAU * 5.4 * t);
    ph += (f * vib) / sr;
    x[i] = 2 * (ph % 1) - 1;
  }
  biquad(x, sr, "lp", Math.min(9000, f * 14), 0.7);
  for (const [hz, q, db] of body) biquad(x, sr, "peak", hz, q, db);
  const bow = noise(x.length, seed + 1);
  biquad(bow, sr, "bp", Math.min(6000, f * 6), 1.5);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    x[i] = x[i] * 0.9 + bow[i] * 0.12 * expEnv(t, 0.12);
  }
  return shape(x, sr, attack, 0.25);
}

// Free-reed instruments: two reeds a few cents apart (the "musette" shimmer), bellows swell.
function reed(sr: number, f: number, sec: number, detune: number, seed: number) {
  const x = sawStack(sr, f, sec, 2, detune, seed);
  const sq = sawStack(sr, f * 2, sec, 1, 0, seed + 1);
  addInto(x, sq, 0.25);
  biquad(x, sr, "peak", 1400, 1.2, 6);
  biquad(x, sr, "lp", 5500, 0.7);
  return shape(x, sr, 0.04, 0.12);
}

// Lap steel: a bright plucked tone that blooms, with long sustain and slow vibrato.
function steelSwell(sr: number, f: number, sec: number) {
  const x = additive(sr, f, sec, [[1, 1, 6], [2, 0.5, 4], [3, 0.35, 3], [4, 0.2, 2], [5, 0.12, 1.5], [6, 0.08, 1]], 0.12);
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr, d = 0.002 * Math.sin(TAU * 4.6 * t) * Math.min(1, t / 0.6);
    const j = i - d * sr * 3;
    const a = Math.floor(j);
    y[i] = a >= 0 && a + 1 < x.length ? x[a] + (x[a + 1] - x[a]) * (j - a) : 0;
  }
  return shape(y, sr, 0.15, 0.3);
}

const VIOLIN_BODY: [number, number, number][] = [[290, 3, 5], [550, 2, 3], [3000, 1.5, 5], [1200, 1, -3]];
const CELLO_BODY: [number, number, number][] = [[110, 3, 5], [220, 2.5, 4], [600, 1.5, 2], [2200, 1.5, 3]];

export const ACOUSTIC_INSTS: FactoryInst[] = [
  { id: "nylon-guitar", name: "Nylon Guitar", cat: "Guitars", roots: [40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 81], len: 5, layers: 2, voice: string(NYLON, 5) },
  { id: "twelve-string", name: "12-String Guitar", cat: "Guitars", roots: [40, 44, 48, 52, 56, 60, 64, 68, 72, 76], len: 5, layers: 2, voice: string(TWELVE, 5) },
  { id: "banjo", name: "Banjo", cat: "Folk Strings", roots: [48, 52, 56, 60, 64, 68, 72, 76, 81], len: 3, layers: 2, voice: string(BANJO, 3) },
  { id: "mandolin", name: "Mandolin", cat: "Folk Strings", roots: [55, 59, 63, 67, 71, 75, 79, 84], len: 3.5, layers: 2, voice: string(MANDOLIN, 3.5) },
  { id: "ukulele", name: "Ukulele", cat: "Folk Strings", roots: [60, 64, 68, 72, 76, 81], len: 3, layers: 2, voice: string(UKULELE, 3) },
  { id: "dulcimer", name: "Hammered Dulcimer", cat: "Folk Strings", roots: [50, 55, 60, 65, 70, 75, 80, 86], len: 5, layers: 2, voice: string(DULCIMER, 5) },
  { id: "folk-harp", name: "Gut Harp", cat: "Folk Strings", roots: [36, 42, 48, 54, 60, 66, 72, 78, 84], len: 6, layers: 2, voice: string(HARP_GUT, 6) },
  { id: "upright-bass", name: "Upright Bass", cat: "Bass", roots: [28, 31, 34, 37, 40, 43, 46, 50, 55], len: 3.5, layers: 2, voice: string(UPRIGHT, 3.5) },
  { id: "acoustic-bass", name: "Acoustic Bass Guitar", cat: "Bass", roots: [28, 31, 34, 37, 40, 43, 46, 50, 55], len: 5, layers: 2, voice: string(BASS_GUITAR, 5) },
  { id: "fiddle", name: "Fiddle", cat: "Bowed Strings", roots: [55, 60, 65, 70, 75, 80, 86], len: 5, voice: (sr, f, n) => normalize(bowed(sr, f, 5, VIOLIN_BODY, 0.06, 1300 + n)) },
  { id: "cello", name: "Cello", cat: "Bowed Strings", roots: [36, 41, 46, 51, 56, 61, 66, 71], len: 5, voice: (sr, f, n) => normalize(bowed(sr, f, 5, CELLO_BODY, 0.09, 1400 + n)) },
  { id: "string-section", name: "String Section", cat: "Bowed Strings", roots: [36, 43, 48, 55, 60, 67, 72, 79, 84], len: 5, voice: (sr, f, n) => {
    const x = buf(sr, 5);
    [-7, 0, 6, 11].forEach((c, k) => addInto(x, bowed(sr, f * Math.pow(2, c / 1200), 5, f < 200 ? CELLO_BODY : VIOLIN_BODY, 0.25 + k * 0.03, 1500 + n * 5 + k), 0.3));
    return normalize(x);
  } },
  { id: "accordion", name: "Accordion", cat: "Reeds", roots: [48, 53, 58, 63, 68, 73, 78, 84], len: 4, voice: (sr, f, n) => normalize(reed(sr, f, 4, 14, 1600 + n)) },
  { id: "harmonium", name: "Harmonium", cat: "Reeds", roots: [36, 42, 48, 54, 60, 66, 72, 78], len: 4, voice: (sr, f, n) => { const x = reed(sr, f, 4, 4, 1700 + n); biquad(x, sr, "lp", 3000); return normalize(x); } },
  { id: "lap-steel", name: "Lap Steel", cat: "Guitars", roots: [48, 53, 58, 63, 68, 73, 78, 84], len: 6, voice: (sr, f) => normalize(steelSwell(sr, f, 6)) },
];
