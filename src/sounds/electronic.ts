// OpenProd Factory, electronic set: 808 and 909 style drum machines, trap and boom bap hits,
// 808 basses, and synth instruments for chords, leads, keys and pads. All generated, CC0.
import type { FactoryHit, FactoryInst } from "./factory.ts";
import { TAU, addInto, additive, biquad, buf, crush, expEnv, fmVoice, metal, mono, noise, normalize, rng, sawStack, shape, stereoize, sweep } from "./dsp.ts";

// ---------- drum machines ----------

// Six square oscillators at the classic analog hat ratios through a band-pass.
function analogMetal(sr: number, sec: number, tau: number, lo: number, hi: number, seed: number, base = 400) {
  const x = metal(sr, sec, base, seed);
  biquad(x, sr, "hp", lo, 1.2);
  biquad(x, sr, "lp", hi, 0.7);
  for (let i = 0; i < x.length; i++) x[i] *= expEnv(i / sr, tau);
  return x;
}

function snare808(sr: number, snappy: number, seed: number) {
  const x = addInto(sweep(sr, 0.5, 260, 180, 0.01, 0.07), sweep(sr, 0.5, 400, 330, 0.01, 0.05), 0.6);
  const n = noise(x.length, seed);
  biquad(n, sr, "hp", 2000, 0.7);
  for (let i = 0; i < n.length; i++) n[i] *= expEnv(i / sr, 0.09);
  return addInto(x, n, snappy);
}

function clap808(sr: number, seed: number) {
  const x = buf(sr, 0.6), n = noise(x.length, seed);
  biquad(n, sr, "bp", 1100, 1.3);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    // Three quick bursts, then a longer tail.
    const env = t < 0.03 ? expEnv(t % 0.01, 0.003) : 0.8 * expEnv(t - 0.03, 0.11);
    x[i] = n[i] * env;
  }
  return x;
}

function cowbell808(sr: number) {
  const x = buf(sr, 0.8);
  let a = 0, b = 0;
  for (let i = 0; i < x.length; i++) {
    a += 540 / sr; b += 800 / sr;
    x[i] = ((a % 1 < 0.5 ? 1 : -1) + (b % 1 < 0.5 ? 1 : -1)) * 0.5 * (0.6 * expEnv(i / sr, 0.02) + 0.4 * expEnv(i / sr, 0.25));
  }
  return biquad(x, sr, "bp", 2600, 1.2);
}

function kick808(sr: number, tau: number, f1: number, drive: number) {
  return sweep(sr, Math.min(4, tau * 5), f1 * 3.2, f1, 0.035, tau, drive);
}

function tom808(sr: number, f: number) { return sweep(sr, 1, f * 1.5, f, 0.08, 0.25); }

function boomKick(sr: number, seed: number) {
  // Dusty sampled-break style kick: thump plus a short mid knock, bit-reduced.
  const x = sweep(sr, 0.6, 140, 52, 0.03, 0.14, 1.6);
  const k = noise(Math.floor(sr * 0.04), seed);
  biquad(k, sr, "bp", 1500, 1);
  for (let i = 0; i < k.length; i++) k[i] *= expEnv(i / sr, 0.006);
  addInto(x, k, 0.4);
  return crush(biquad(x, sr, "lp", 7000), 10, 2);
}

function boomSnare(sr: number, seed: number) {
  const x = sweep(sr, 0.5, 240, 200, 0.02, 0.06);
  const n = noise(x.length, seed);
  biquad(n, sr, "bp", 2500, 0.6);
  for (let i = 0; i < n.length; i++) n[i] *= expEnv(i / sr, 0.13);
  addInto(x, n, 0.9);
  return crush(biquad(x, sr, "lp", 8000), 10, 2);
}

export const ELECTRONIC_HITS: FactoryHit[] = [
  { id: "808-kick-short", name: "808 Kick Short", cat: "808", make: (sr) => mono(kick808(sr, 0.18, 50, 1.2), sr) },
  { id: "808-kick-long", name: "808 Kick Long", cat: "808", make: (sr) => mono(kick808(sr, 0.7, 45, 1.1), sr) },
  { id: "808-kick-boom", name: "808 Kick Boom", cat: "808", make: (sr) => mono(kick808(sr, 1.4, 41, 1.6), sr) },
  { id: "808-snare", name: "808 Snare", cat: "808", make: (sr) => mono(snare808(sr, 0.7, 2001), sr) },
  { id: "808-snare-snappy", name: "808 Snare Snappy", cat: "808", make: (sr) => mono(snare808(sr, 1.4, 2002), sr) },
  { id: "808-clap", name: "808 Clap", cat: "808", make: (sr) => mono(clap808(sr, 2003), sr) },
  { id: "808-rim", name: "808 Rim", cat: "808", make: (sr) => mono(addInto(sweep(sr, 0.1, 1700, 1650, 1, 0.012), sweep(sr, 0.1, 500, 480, 1, 0.01), 0.6), sr) },
  { id: "808-hat-closed", name: "808 Hat Closed", cat: "808", make: (sr) => mono(analogMetal(sr, 0.2, 0.025, 7000, 12000, 2004), sr) },
  { id: "808-hat-open", name: "808 Hat Open", cat: "808", make: (sr) => mono(analogMetal(sr, 1, 0.3, 6500, 12000, 2005), sr) },
  { id: "808-cymbal", name: "808 Cymbal", cat: "808", make: (sr) => stereoize(analogMetal(sr, 3, 0.9, 4000, 13000, 2006, 330), sr, 9) },
  { id: "808-cowbell", name: "808 Cowbell", cat: "808", make: (sr) => mono(cowbell808(sr), sr) },
  { id: "808-tom-low", name: "808 Tom Low", cat: "808", make: (sr) => mono(tom808(sr, 80), sr) },
  { id: "808-tom-mid", name: "808 Tom Mid", cat: "808", make: (sr) => mono(tom808(sr, 120), sr) },
  { id: "808-tom-high", name: "808 Tom High", cat: "808", make: (sr) => mono(tom808(sr, 170), sr) },
  { id: "808-conga", name: "808 Conga", cat: "808", make: (sr) => mono(sweep(sr, 0.5, 420, 340, 0.01, 0.09), sr) },
  { id: "808-maracas", name: "808 Maracas", cat: "808", make: (sr) => { const x = noise(Math.floor(sr * 0.1), 2007); biquad(x, sr, "hp", 7000); for (let i = 0; i < x.length; i++) x[i] *= expEnv(i / sr, 0.012); return mono(x, sr); } },
  { id: "trap-hat", name: "Trap Hat", cat: "Trap", make: (sr) => mono(analogMetal(sr, 0.12, 0.012, 8000, 15000, 2010), sr) },
  { id: "trap-hat-open", name: "Trap Hat Open", cat: "Trap", make: (sr) => mono(analogMetal(sr, 0.6, 0.15, 7000, 15000, 2011), sr) },
  { id: "trap-snare", name: "Trap Snare", cat: "Trap", make: (sr) => mono(addInto(snare808(sr, 1.1, 2012), clap808(sr, 2013), 0.6), sr) },
  { id: "trap-clap", name: "Trap Clap Layered", cat: "Trap", make: (sr) => stereoize(addInto(clap808(sr, 2014), clap808(sr, 2015), 0.7, Math.floor(sr * 0.006)), sr, 12) },
  { id: "trap-rim", name: "Trap Rim", cat: "Trap", make: (sr) => mono(addInto(sweep(sr, 0.08, 2200, 2100, 1, 0.008), noise(Math.floor(sr * 0.01), 2016), 0.2), sr) },
  { id: "boom-kick", name: "Boom Bap Kick", cat: "Boom Bap", make: (sr) => mono(boomKick(sr, 2020), sr) },
  { id: "boom-snare", name: "Boom Bap Snare", cat: "Boom Bap", make: (sr) => mono(boomSnare(sr, 2021), sr) },
  { id: "boom-hat", name: "Boom Bap Hat", cat: "Boom Bap", make: (sr) => mono(crush(analogMetal(sr, 0.15, 0.03, 6000, 10000, 2022), 10, 2), sr) },
  { id: "vinyl-crackle", name: "Vinyl Crackle 4s", cat: "Boom Bap", make: (sr) => {
    const x = buf(sr, 4), r = rng(2023);
    for (let i = 0; i < x.length; i++) if (r() < 0.0009) { const a = (r() - 0.5) * 1.6; for (let k = 0; k < 40 && i + k < x.length; k++) x[i + k] += a * expEnv(k / sr, 0.0003); }
    addInto(x, biquad(noise(x.length, 2024), sr, "lp", 900), 0.02);
    return stereoize(x, sr, 7);
  } },
];

// ---------- 808 basses ----------

// Sine with a short downward pitch drop into the note and a long tail, optionally driven.
function bass808(sr: number, f: number, sec: number, tau: number, drive: number, drop = 0.35) {
  const x = buf(sr, sec);
  let ph = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    ph += (f * (1 + drop * expEnv(t, 0.02))) / sr;
    const s = Math.sin(TAU * ph) + 0.08 * Math.sin(2 * TAU * ph);
    x[i] = Math.tanh(s * drive) / Math.tanh(drive) * expEnv(t, tau) * Math.min(1, t / 0.002);
  }
  return x;
}

// ---------- synths ----------

function superSaw(sr: number, f: number, sec: number, seed: number, cut: number) {
  const x = sawStack(sr, f, sec, 7, 28, seed);
  addInto(x, sawStack(sr, f / 2, sec, 1, 0, seed + 1), 0.25);
  biquad(x, sr, "lp", Math.min(cut, f * 30), 0.8);
  biquad(x, sr, "hp", 90, 0.7);
  return x;
}

function filtered(sr: number, f: number, sec: number, seed: number, o: { voices: number; detune: number; from: number; to: number; tau: number; q: number; a: number; r: number }) {
  const x = sawStack(sr, f, sec, o.voices, o.detune, seed);
  biquad(x, sr, "lp", (i) => Math.min(sr * 0.45, f * 1.5 + o.to + (o.from - o.to) * expEnv(i / sr, o.tau)), o.q);
  return shape(x, sr, o.a, o.r);
}

function pulseStack(sr: number, f: number, sec: number, width: number, seed: number) {
  const x = buf(sr, sec), r = rng(seed);
  for (const c of [-6, 6]) {
    let ph = r();
    const fc = f * Math.pow(2, c / 1200);
    for (let i = 0; i < x.length; i++) { ph += fc / sr; x[i] += (ph % 1 < width ? 0.5 : -0.5); }
  }
  return x;
}

// House organ stab: a few drawbars, a fast decay and a percussive click.
function organStab(sr: number, f: number, sec: number) {
  const x = additive(sr, f, sec, [[1, 1, 0.5], [2, 0.7, 0.4], [3, 0.5, 0.3], [4, 0.45, 0.25], [6, 0.25, 0.15], [8, 0.2, 0.1]], 0.002);
  return shape(x, sr, 0.002, 0.06);
}

// Felt piano: hammered strings with slight inharmonicity, three detuned strings, soft felt.
function feltPiano(sr: number, f: number, sec: number, seed: number) {
  const B = 0.0004 * Math.pow(f / 261.6, 0.5);
  const parts: [number, number, number][] = [];
  for (let k = 1; k <= 14; k++) parts.push([k * Math.sqrt(1 + B * k * k), Math.pow(k, -1.6) * (k === 1 ? 1 : 0.8), Math.max(0.3, 3.5 - 0.25 * k) * Math.pow(261.6 / f, 0.3)]);
  const x = buf(sr, sec);
  [-1.5, 0, 1.3].forEach((c, k) => addInto(x, additive(sr, f * Math.pow(2, c / 1200), sec, parts, 0.004), 0.33 + (k === 1 ? 0.1 : 0)));
  const thump = noise(Math.floor(sr * 0.03), seed);
  biquad(thump, sr, "lp", 700);
  for (let i = 0; i < thump.length; i++) thump[i] *= expEnv(i / sr, 0.006);
  addInto(x, thump, 0.12);
  return biquad(x, sr, "lp", Math.min(9000, f * 12), 0.7);
}

// Reed-style electric piano: FM with a bark on harder notes.
function reedPiano(sr: number, f: number, sec: number, layer: number) {
  const x = fmVoice(sr, f, sec, 1, layer ? 2.6 : 1.4, layer ? 0.12 : 0.2, 1.3);
  addInto(x, fmVoice(sr, f, sec, 3, layer ? 1.2 : 0.4, 0.04, 0.6), 0.2);
  return shape(x, sr, 0.002, 0.12);
}

function wobbleKeys(sr: number, f: number, sec: number) {
  // Lo-fi keys: a soft electric piano with tape wow and gentle bit reduction.
  const x = fmVoice(sr, f, sec, 1, 1.1, 0.25, 1.1);
  const y = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    const j = i - 0.0018 * sr * (1 + Math.sin(TAU * 0.6 * (i / sr)));
    const a = Math.floor(j);
    y[i] = a >= 0 && a + 1 < x.length ? x[a] + (x[a + 1] - x[a]) * (j - a) : 0;
  }
  return crush(biquad(y, sr, "lp", 4500), 12, 1);
}

function pad(sr: number, f: number, sec: number, seed: number, o: { voices: number; detune: number; cut: number; a: number; move: number }) {
  const x = sawStack(sr, f, sec, o.voices, o.detune, seed);
  biquad(x, sr, "lp", (i) => o.cut * (1 + o.move * Math.sin((TAU * 0.15 * i) / sr)), 0.9);
  return shape(x, sr, o.a, 0.5);
}

const S = (fn: (sr: number, f: number, n: number, layer: number) => Float32Array) => (sr: number, f: number, n: number, layer: number) => normalize(fn(sr, f, n, layer));

export const ELECTRONIC_INSTS: FactoryInst[] = [
  { id: "808-bass", name: "808 Bass", cat: "808", roots: [24, 28, 32, 36, 40, 44, 48], len: 3, voice: S((sr, f) => bass808(sr, f, 3, 0.9, 1.2)) },
  { id: "808-bass-long", name: "808 Bass Long", cat: "808", roots: [24, 28, 32, 36, 40, 44, 48], len: 5, voice: S((sr, f) => bass808(sr, f, 5, 2.2, 1.1)) },
  { id: "808-bass-dist", name: "808 Distorted", cat: "808", roots: [24, 28, 32, 36, 40, 44, 48], len: 3, voice: S((sr, f) => bass808(sr, f, 3, 1.1, 4)) },
  { id: "808-bass-punch", name: "808 Punch", cat: "808", roots: [24, 28, 32, 36, 40, 44, 48], len: 1.5, voice: S((sr, f) => bass808(sr, f, 1.5, 0.35, 2, 0.8)) },
  // Holds the note for a quarter second, then falls an octave per second.
  { id: "808-bass-slide", name: "808 Slide Down", cat: "808", roots: [24, 28, 32, 36, 40, 44, 48], len: 2, voice: S((sr, f) => {
    const x = buf(sr, 2); let ph = 0;
    for (let i = 0; i < x.length; i++) { const t = i / sr; ph += (f * Math.pow(2, -Math.max(0, t - 0.25))) / sr; x[i] = Math.tanh(1.6 * Math.sin(TAU * ph)) * expEnv(t, 0.9); }
    return x;
  }) },
  { id: "reese-bass", name: "Reese Bass", cat: "Synth Bass", roots: [24, 30, 36, 42, 48], len: 3, voice: S((sr, f, n) => { const x = sawStack(sr, f, 3, 2, 24, 2100 + n); biquad(x, sr, "lp", 700, 1.2); return shape(x, sr, 0.005, 0.1); }) },
  { id: "pluck-bass", name: "Pluck Bass", cat: "Synth Bass", roots: [24, 30, 36, 42, 48], len: 1.5, voice: S((sr, f, n) => filtered(sr, f, 1.5, 2200 + n, { voices: 1, detune: 0, from: 2500, to: 150, tau: 0.08, q: 2.5, a: 0.002, r: 0.1 })) },
  { id: "super-saw", name: "Super Saw", cat: "Synth Leads", roots: [36, 42, 48, 54, 60, 66, 72, 78, 84], len: 3, voice: S((sr, f, n) => shape(superSaw(sr, f, 3, 2300 + n, 9000), sr, 0.01, 0.3)) },
  { id: "saw-lead", name: "Saw Lead", cat: "Synth Leads", roots: [48, 54, 60, 66, 72, 78, 84], len: 2.5, voice: S((sr, f, n) => filtered(sr, f, 2.5, 2400 + n, { voices: 2, detune: 9, from: 6000, to: 2500, tau: 0.3, q: 1.5, a: 0.006, r: 0.12 })) },
  { id: "square-lead", name: "Square Lead", cat: "Synth Leads", roots: [48, 54, 60, 66, 72, 78, 84], len: 2.5, voice: S((sr, f, n) => { const x = pulseStack(sr, f, 2.5, 0.5, 2500 + n); biquad(x, sr, "lp", Math.min(9000, f * 16)); return shape(x, sr, 0.005, 0.1); }) },
  { id: "synth-pluck", name: "Synth Pluck", cat: "Synth Plucks", roots: [48, 54, 60, 66, 72, 78, 84], len: 1.5, voice: S((sr, f, n) => filtered(sr, f, 1.5, 2600 + n, { voices: 3, detune: 12, from: 7000, to: 300, tau: 0.09, q: 1.8, a: 0.002, r: 0.2 })) },
  { id: "bell-pluck", name: "Bell Pluck", cat: "Synth Plucks", roots: [60, 66, 72, 78, 84, 90], len: 2.5, voice: S((sr, f) => addInto(fmVoice(sr, f, 2.5, 3.5, 2.5, 0.15, 0.8), fmVoice(sr, f, 2.5, 1, 0.5, 0.3, 1), 0.6)) },
  { id: "chord-stab", name: "Chord Stab (organ)", cat: "Chords & Keys", roots: [48, 54, 60, 66, 72, 78], len: 1.2, voice: S((sr, f) => organStab(sr, f, 1.2)) },
  { id: "saw-stab", name: "Chord Stab (saw)", cat: "Chords & Keys", roots: [48, 54, 60, 66, 72, 78], len: 1.2, voice: S((sr, f, n) => filtered(sr, f, 1.2, 2700 + n, { voices: 5, detune: 18, from: 5000, to: 500, tau: 0.12, q: 1.6, a: 0.002, r: 0.15 })) },
  { id: "felt-piano", name: "Felt Piano", cat: "Chords & Keys", roots: [36, 42, 48, 54, 60, 66, 72, 78, 84], len: 4, voice: S((sr, f, n) => feltPiano(sr, f, 4, 2800 + n)) },
  { id: "reed-piano", name: "Reed Electric Piano", cat: "Chords & Keys", roots: [36, 42, 48, 54, 60, 66, 72, 78, 84], len: 3, layers: 2, voice: S((sr, f, _n, layer) => reedPiano(sr, f, 3, layer)) },
  { id: "lofi-keys", name: "Lo-fi Keys", cat: "Chords & Keys", roots: [36, 42, 48, 54, 60, 66, 72, 78], len: 3, voice: S((sr, f) => wobbleKeys(sr, f, 3)) },
  { id: "warm-pad", name: "Warm Pad", cat: "Pads", roots: [36, 43, 48, 55, 60, 67, 72, 79], len: 5, voice: S((sr, f, n) => pad(sr, f, 5, 2900 + n, { voices: 6, detune: 14, cut: 1600, a: 0.9, move: 0.25 })) },
  { id: "dark-pad", name: "Dark Pad", cat: "Pads", roots: [36, 43, 48, 55, 60, 67, 72], len: 5, voice: S((sr, f, n) => pad(sr, f, 5, 3000 + n, { voices: 5, detune: 20, cut: 600, a: 1.4, move: 0.4 })) },
  { id: "bright-pad", name: "Bright Pad", cat: "Pads", roots: [48, 55, 60, 67, 72, 79, 84], len: 5, voice: S((sr, f, n) => pad(sr, f, 5, 3100 + n, { voices: 7, detune: 22, cut: 6000, a: 0.5, move: 0.1 })) },
];
