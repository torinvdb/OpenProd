// OpenProd Factory: drums, one-shots and multisampled instruments made from code.
// Everything here is generated, so the sounds are ours to give away under CC0.
// Pure functions of (id, sample rate): the same input always gives the same audio,
// in the browser and in `npm run sounds`.

import { ACOUSTIC_HITS, ACOUSTIC_INSTS, crashCymbal, rideCymbal } from "./acoustic.ts";
import { ELECTRONIC_HITS, ELECTRONIC_INSTS } from "./electronic.ts";
import { TAU, addInto, additive, biquad, buf, crush, expEnv, fmVoice, metal, mono, noise, normalize, pluck, sawStack, shape, steelString, stereoize, sweep } from "./dsp.ts";

export type Rendered = { ch: Float32Array[]; sr: number };
export type FactoryHit = { id: string; name: string; cat: string; make: (sr: number) => Rendered };
// `layers` velocity layers, softest first; voice gets the layer index (0 when there is one layer).
export type FactoryInst = { id: string; name: string; cat: string; roots: number[]; len: number; layers?: number; voice: (sr: number, f: number, n: number, layer: number) => Float32Array };

// ---------- drums and one-shots ----------

function kick(sr: number, o: { f0: number; f1: number; pTau: number; aTau: number; sec: number; drive?: number; click?: number }) {
  const x = sweep(sr, o.sec, o.f0, o.f1, o.pTau, o.aTau, o.drive ?? 1);
  if (o.click) {
    const n = noise(Math.floor(sr * 0.006), 7);
    biquad(n, sr, "hp", 2500);
    for (let i = 0; i < n.length; i++) x[i] += n[i] * o.click * (1 - i / n.length);
  }
  return x;
}

function snare(sr: number, o: { tone: number; toneTau: number; noiseTau: number; bright: number; sec: number; mix: number; seed: number }) {
  const x = sweep(sr, o.sec, o.tone * 1.6, o.tone, 0.01, o.toneTau);
  const n = noise(x.length, o.seed);
  biquad(n, sr, "bp", o.bright, 0.8);
  biquad(n, sr, "hp", 900);
  for (let i = 0; i < x.length; i++) x[i] = x[i] * (1 - o.mix) + n[i] * 2.2 * o.mix * expEnv(i / sr, o.noiseTau);
  return x;
}

function clap(sr: number, spread: number, tau: number, seed: number) {
  const x = buf(sr, 0.6), n = noise(x.length, seed);
  biquad(n, sr, "bp", 1200, 1.2);
  const hits = [0, 0.011, 0.023, 0.036].map((t) => t * spread);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    let e = 0;
    for (let k = 0; k < hits.length; k++) {
      const dt = t - hits[k];
      if (dt >= 0) e = Math.max(e, k === hits.length - 1 ? expEnv(dt, tau) : expEnv(dt, 0.006));
    }
    x[i] = n[i] * e;
  }
  return x;
}

function hat(sr: number, tau: number, sec: number, base: number, seed: number, hp = 7000) {
  const x = metal(sr, sec, base, seed);
  const n = noise(x.length, seed + 1);
  for (let i = 0; i < x.length; i++) x[i] = (x[i] * 0.7 + n[i] * 0.3) * expEnv(i / sr, tau);
  biquad(x, sr, "bp", 10000, 0.7);
  return biquad(x, sr, "hp", hp);
}

function tom(sr: number, f: number) { return kick(sr, { f0: f * 1.7, f1: f, pTau: 0.05, aTau: 0.18, sec: 0.8, click: 0.2 }); }

function cowbell(sr: number) {
  const x = buf(sr, 0.5);
  let a = 0, b = 0;
  for (let i = 0; i < x.length; i++) {
    a += 540 / sr; b += 800 / sr;
    x[i] = ((a % 1 < 0.5 ? 1 : -1) + (b % 1 < 0.5 ? 1 : -1)) * (expEnv(i / sr, 0.09) * 0.8 + expEnv(i / sr, 0.01) * 0.4);
  }
  return biquad(x, sr, "bp", 2600, 1.5);
}

function block(sr: number, f: number, tau: number) {
  const x = buf(sr, 0.3);
  for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] = (Math.sin(TAU * f * t) + 0.4 * Math.sin(TAU * f * 2.71 * t)) * expEnv(t, tau); }
  return x;
}

function shaker(sr: number, seed: number) {
  const x = noise(Math.floor(sr * 0.25), seed);
  for (let i = 0; i < x.length; i++) { const t = i / sr; x[i] *= Math.min(1, t / 0.03) * expEnv(t, 0.05); }
  return biquad(x, sr, "hp", 5000);
}

function conga(sr: number, f: number) {
  const x = sweep(sr, 0.6, f * 1.25, f, 0.015, 0.12);
  const n = noise(Math.floor(sr * 0.01), 11);
  biquad(n, sr, "bp", 3000, 1);
  return addInto(x, n, 0.4);
}

function riser(sr: number, sec: number, seed: number, up = true) {
  const x = noise(Math.floor(sr * sec), seed), n = x.length;
  biquad(x, sr, "bp", (i) => { const k = up ? i / n : 1 - i / n; return 300 * Math.pow(40, k); }, 3);
  for (let i = 0; i < n; i++) { const k = up ? i / n : 1 - i / n; x[i] *= Math.pow(k, 1.5); }
  return x;
}

function impact(sr: number) {
  const x = kick(sr, { f0: 120, f1: 32, pTau: 0.15, aTau: 0.9, sec: 3, drive: 2 });
  const n = noise(x.length, 21);
  biquad(n, sr, "lp", (i) => 8000 * expEnv(i / sr, 0.2) + 200);
  for (let i = 0; i < x.length; i++) x[i] += n[i] * 0.6 * expEnv(i / sr, 0.6);
  return x;
}

function zap(sr: number) {
  const x = sweep(sr, 0.35, 3000, 80, 0.03, 0.1, 3);
  return x;
}


// Two short club kicks. The pitched knock fades before the body settles.
// Leave the second eighth of the beat free for the bass.
function clubKick(sr: number, soft: boolean) {
  const x = sweep(sr, 0.226, soft ? 158 : 204, soft ? 61.74 : 49, soft ? 0.022 : 0.014, 0.102, soft ? 1.32 : 1.8);
  const knock = sweep(sr, 0.035, soft ? 750 : 1320, 142, 0.003, 0.006, 1.1);
  addInto(x, knock, soft ? 0.17 : 0.26);
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    x[i] *= Math.min(1, t / 0.0008) * Math.min(1, (0.226 - t) / 0.055);
  }
  return mono(x, sr);
}

// Settle quickly on a pitched body, then clear the first swung sixteenth.
// Separate IDs keep existing projects using the longer club kicks unchanged.
function shortKick(sr: number, root: number) {
  const x = sweep(sr, 0.122, 176, root, 0.009, 0.075, 1.35);
  addInto(x, sweep(sr, 0.03, 810, 190, 0.003, 0.007, 1), 0.31);
  for (let i = 0; i < x.length; i++) {
    x[i] *= Math.min(1, i / (sr * 0.001), (x.length - 1 - i) / (sr * 0.036));
  }
  return mono(x, sr);
}

// One phase trajectory for the strike and the body. A little even harmonic
// gives the pitch definition on smaller speakers without a second pitched hit.
function floorKick(sr: number, root: number) {
  const x = buf(sr, 0.122);
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    phase += TAU * (root + 105 * expEnv(t, 0.012) + 100 * expEnv(t, 0.002)) / sr;
    const body = Math.sin(phase) + 0.21 * Math.sin(2 * phase);
    const edge = Math.min(1, t / 0.0016, (x.length - 1 - i) / (0.042 * sr));
    x[i] = Math.tanh(1.62 * body) * expEnv(t, 0.179) * (0.5 - 0.5 * Math.cos(Math.PI * edge));
  }
  return mono(x, sr);
}

// A muted hand slap with no tuned resonator.
function palm(sr: number) {
  const x = noise(Math.ceil(0.072 * sr), 77);
  biquad(x, sr, "bp", 830, 0.75);
  biquad(x, sr, "lp", 2900);
  for (let i = 0; i < x.length; i++) {
    x[i] *= expEnv(i / sr, 0.012) * Math.min(1, i / (0.002 * sr), (x.length - 1 - i) / (0.01 * sr));
  }
  return mono(x, sr);
}

// Short brushed noise without the metallic oscillator bank.
function brush(sr: number) {
  const x = noise(Math.ceil(sr * 0.096), 194);
  biquad(x, sr, "bp", 5800, 1.1);
  biquad(x, sr, "lp", 7900);
  for (let i = 0; i < x.length; i++) {
    x[i] *= Math.min(1, i / (sr * 0.006), (x.length - 1 - i) / (sr * 0.013)) * expEnv(i / sr, 0.022);
  }
  return mono(x, sr);
}

export const HITS: FactoryHit[] = [
  { id: "kick-floor-f", name: "Floor F", cat: "Kicks", make: sr => floorKick(sr, 43.65) },
  { id: "kick-floor-g", name: "Floor G", cat: "Kicks", make: sr => floorKick(sr, 49) },
  { id: "palm", name: "Muted Palm", cat: "Percussion", make: palm },
  { id: "kick-short-f", name: "Short F", cat: "Kicks", make: sr => shortKick(sr, 43.65) },
  { id: "kick-short-g", name: "Short G", cat: "Kicks", make: sr => shortKick(sr, 49) },
  { id: "brush", name: "Soft Brush", cat: "Percussion", make: brush },
  { id: "clap-dry", name: "Dry Clap", cat: "Claps", make: sr => mono(clap(sr, 0.64, 0.048, 87), sr) },
  { id: "kick-pocket", name: "Pocket Kick", cat: "Kicks", make: sr => clubKick(sr, false) },
  { id: "kick-spring", name: "Spring Kick", cat: "Kicks", make: sr => clubKick(sr, true) },
  { id: "kick-808", name: "Kick 808", cat: "Kicks", make: (sr) => mono(kick(sr, { f0: 160, f1: 48, pTau: 0.04, aTau: 0.55, sec: 1.6, drive: 1.2 }), sr) },
  { id: "kick-punch", name: "Kick Punch", cat: "Kicks", make: (sr) => mono(kick(sr, { f0: 260, f1: 55, pTau: 0.025, aTau: 0.16, sec: 0.6, drive: 2, click: 0.5 }), sr) },
  { id: "kick-909", name: "Kick 909 style", cat: "Kicks", make: (sr) => mono(kick(sr, { f0: 300, f1: 52, pTau: 0.018, aTau: 0.22, sec: 0.7, drive: 1.6, click: 0.8 }), sr) },
  { id: "kick-sub", name: "Kick Sub", cat: "Kicks", make: (sr) => mono(kick(sr, { f0: 90, f1: 40, pTau: 0.06, aTau: 0.9, sec: 2.2 }), sr) },
  { id: "kick-dist", name: "Kick Distorted", cat: "Kicks", make: (sr) => mono(kick(sr, { f0: 220, f1: 50, pTau: 0.03, aTau: 0.3, sec: 0.9, drive: 6, click: 0.3 }), sr) },
  { id: "kick-lofi", name: "Kick Lo-fi", cat: "Kicks", make: (sr) => mono(crush(kick(sr, { f0: 180, f1: 50, pTau: 0.03, aTau: 0.25, sec: 0.8, drive: 1.5 }), 8, 3), sr) },
  { id: "snare-classic", name: "Snare Classic", cat: "Snares", make: (sr) => mono(snare(sr, { tone: 190, toneTau: 0.06, noiseTau: 0.14, bright: 5000, sec: 0.6, mix: 0.6, seed: 2 }), sr) },
  { id: "snare-tight", name: "Snare Tight", cat: "Snares", make: (sr) => mono(snare(sr, { tone: 230, toneTau: 0.04, noiseTau: 0.07, bright: 7000, sec: 0.4, mix: 0.55, seed: 3 }), sr) },
  { id: "snare-fat", name: "Snare Fat", cat: "Snares", make: (sr) => mono(snare(sr, { tone: 160, toneTau: 0.1, noiseTau: 0.22, bright: 3500, sec: 0.8, mix: 0.5, seed: 4 }), sr) },
  { id: "snare-noise", name: "Snare Noise", cat: "Snares", make: (sr) => mono(snare(sr, { tone: 200, toneTau: 0.02, noiseTau: 0.18, bright: 6000, sec: 0.7, mix: 0.85, seed: 5 }), sr) },
  { id: "rim", name: "Rimshot", cat: "Snares", make: (sr) => mono(addInto(block(sr, 1700, 0.012), noise(Math.floor(sr * 0.004), 9), 0.4), sr) },
  { id: "clap", name: "Clap", cat: "Claps", make: (sr) => mono(clap(sr, 1, 0.12, 12), sr) },
  { id: "clap-wide", name: "Clap Wide", cat: "Claps", make: (sr) => stereoize(clap(sr, 1.5, 0.2, 13), sr, 13) },
  { id: "snap", name: "Snap", cat: "Claps", make: (sr) => mono(biquad(clap(sr, 0.4, 0.04, 14), sr, "hp", 2000), sr) },
  { id: "hat-closed", name: "Hat Closed", cat: "Hats", make: (sr) => mono(hat(sr, 0.03, 0.25, 320, 30), sr) },
  { id: "hat-tight", name: "Hat Tight", cat: "Hats", make: (sr) => mono(hat(sr, 0.015, 0.15, 360, 31, 9000), sr) },
  { id: "hat-open", name: "Hat Open", cat: "Hats", make: (sr) => mono(hat(sr, 0.25, 0.9, 320, 32), sr) },
  { id: "hat-pedal", name: "Hat Pedal", cat: "Hats", make: (sr) => mono(hat(sr, 0.05, 0.3, 300, 33, 6000), sr) },
  { id: "crash", name: "Crash", cat: "Cymbals", make: (sr) => crashCymbal(sr, 40, 0.9, 3, 0.8) },
  { id: "ride", name: "Ride", cat: "Cymbals", make: (sr) => rideCymbal(sr, 41, 2.5) },
  { id: "tom-low", name: "Tom Low", cat: "Toms", make: (sr) => mono(tom(sr, 90), sr) },
  { id: "tom-mid", name: "Tom Mid", cat: "Toms", make: (sr) => mono(tom(sr, 135), sr) },
  { id: "tom-high", name: "Tom High", cat: "Toms", make: (sr) => mono(tom(sr, 190), sr) },
  { id: "cowbell", name: "Cowbell", cat: "Percussion", make: (sr) => mono(cowbell(sr), sr) },
  { id: "clave", name: "Clave", cat: "Percussion", make: (sr) => mono(block(sr, 2500, 0.025), sr) },
  { id: "woodblock", name: "Wood Block", cat: "Percussion", make: (sr) => mono(block(sr, 1100, 0.04), sr) },
  { id: "shaker", name: "Shaker", cat: "Percussion", make: (sr) => mono(shaker(sr, 50), sr) },
  { id: "conga-high", name: "Conga High", cat: "Percussion", make: (sr) => mono(conga(sr, 330), sr) },
  { id: "conga-low", name: "Conga Low", cat: "Percussion", make: (sr) => mono(conga(sr, 220), sr) },
  { id: "tambourine", name: "Tambourine", cat: "Percussion", make: (sr) => mono(addInto(hat(sr, 0.12, 0.5, 520, 60, 5000), shaker(sr, 61), 0.5), sr) },
  { id: "riser", name: "Riser 4s", cat: "FX", make: (sr) => stereoize(riser(sr, 4, 70), sr, 17) },
  { id: "downlifter", name: "Downlifter 3s", cat: "FX", make: (sr) => stereoize(riser(sr, 3, 71, false), sr, 17) },
  { id: "impact", name: "Impact", cat: "FX", make: (sr) => mono(impact(sr), sr) },
  { id: "zap", name: "Zap", cat: "FX", make: (sr) => mono(zap(sr), sr) },
  ...ACOUSTIC_HITS,
  ...ELECTRONIC_HITS,
];

// ---------- multisampled instruments ----------
export const INSTS: FactoryInst[] = [
  { id: "glass-keys", name: "Glass Keys", cat: "Keys", roots: [36, 48, 60, 72, 84], len: 3,
    voice: (sr, f) => normalize(addInto(fmVoice(sr, f, 3, 1, 1.4, 0.4, 1.4), fmVoice(sr, f, 3, 14, 0.6, 0.03, 0.4), 0.15)) },
  { id: "tine-piano", name: "Tine Piano", cat: "Keys", roots: [36, 48, 60, 72, 84], len: 3.5,
    voice: (sr, f) => normalize(addInto(fmVoice(sr, f, 3.5, 1, 2.2, 0.25, 1.8), fmVoice(sr, f, 3.5, 7, 0.4, 0.02, 0.5), 0.2)) },
  { id: "drawbar-organ", name: "Drawbar Organ", cat: "Keys", roots: [36, 48, 60, 72, 84], len: 2,
    voice: (sr, f) => normalize(shape(additive(sr, f, 2, [[0.5, 0.6, 99], [1, 1, 99], [1.5, 0.5, 99], [2, 0.6, 99], [3, 0.3, 99], [4, 0.35, 99], [6, 0.15, 99], [8, 0.2, 99]], 0.006), sr, 0.006, 0.03)) },
  { id: "nylon-pluck", name: "Nylon Pluck", cat: "Plucked", roots: [40, 52, 64, 76], len: 3,
    voice: (sr, f, n) => normalize(biquad(pluck(sr, f, 3, 0.35, 3, 100 + n), sr, "peak", 220, 1, 4)) },
  { id: "steel-guitar", name: "Steel Acoustic Guitar", cat: "Plucked", roots: [40, 43, 46, 49, 52, 55, 58, 61, 64, 67, 70, 73, 76, 81, 86], len: 6, layers: 2,
    voice: (sr, f, n, layer) => normalize(steelString(sr, f, 6, layer, 900 + n * 3 + layer)) },
  { id: "bright-pluck", name: "Bright Pluck", cat: "Plucked", roots: [48, 60, 72, 84], len: 2,
    voice: (sr, f, n) => normalize(pluck(sr, f, 2, 0.9, 1.2, 200 + n)) },
  { id: "harp", name: "Harp", cat: "Plucked", roots: [36, 48, 60, 72, 84], len: 4,
    voice: (sr, f, n) => normalize(biquad(pluck(sr, f, 4, 0.55, 5, 300 + n), sr, "lp", 6000)) },
  { id: "mallet", name: "Mallet", cat: "Mallets", roots: [48, 60, 72, 84], len: 2,
    voice: (sr, f) => normalize(additive(sr, f, 2, [[1, 1, 0.6], [3.93, 0.35, 0.12], [9.54, 0.12, 0.04]], 0.001)) },
  { id: "bell", name: "Bell", cat: "Mallets", roots: [48, 60, 72, 84], len: 5,
    voice: (sr, f) => normalize(additive(sr, f, 5, [[0.5, 0.2, 2.5], [1, 1, 2], [1.19, 0.6, 1.6], [1.56, 0.4, 1.2], [2, 0.5, 1], [2.51, 0.3, 0.7], [3.01, 0.2, 0.5], [4.1, 0.1, 0.3]], 0.001)) },
  { id: "warm-bass", name: "Warm Bass", cat: "Bass", roots: [24, 36, 48], len: 2,
    voice: (sr, f, n) => normalize(shape(biquad(sawStack(sr, f, 2, 2, 8, 400 + n), sr, "lp", (i) => 180 + 1600 * expEnv(i / sr, 0.12) + f * 2, 1.4), sr, 0.003, 0.05)) },
  { id: "sine-sub", name: "Sine Sub", cat: "Bass", roots: [24, 36, 48], len: 2,
    voice: (sr, f) => normalize(shape(additive(sr, f, 2, [[1, 1, 99], [2, 0.08, 99]], 0.004), sr, 0.004, 0.05)) },
  { id: "analog-brass", name: "Analog Brass", cat: "Brass & Leads", roots: [36, 48, 60, 72], len: 2.5,
    voice: (sr, f, n) => normalize(shape(biquad(sawStack(sr, f, 2.5, 3, 10, 500 + n), sr, "lp", (i) => { const t = i / sr; return f * 2 + 3500 * Math.min(1, t / 0.08) * (0.55 + 0.45 * expEnv(t, 0.4)); }, 1.1), sr, 0.04, 0.1)) },
  { id: "soft-lead", name: "Soft Lead", cat: "Brass & Leads", roots: [48, 60, 72, 84], len: 2,
    voice: (sr, f) => normalize(shape(additive(sr, f, 2, [[1, 1, 99], [2, 0.3, 99], [3, 0.25, 99], [5, 0.08, 99]], 0.01), sr, 0.01, 0.05)) },
  { id: "string-pad", name: "String Pad", cat: "Pads", roots: [36, 48, 60, 72], len: 4,
    voice: (sr, f, n) => normalize(shape(biquad(sawStack(sr, f, 4, 7, 18, 600 + n), sr, "lp", 2800, 0.8), sr, 0.5, 0.4)) },
  { id: "air-pad", name: "Air Pad", cat: "Pads", roots: [36, 48, 60, 72], len: 4,
    voice: (sr, f, n) => {
      const x = shape(biquad(sawStack(sr, f, 4, 5, 12, 700 + n), sr, "lp", (i) => 900 + 600 * Math.sin((TAU * 0.25 * i) / sr), 2), sr, 0.8, 0.5);
      return normalize(addInto(x, shape(biquad(noise(x.length, 701 + n), sr, "bp", f * 4, 4), sr, 1, 0.5), 0.15));
    } },
  { id: "choir-ah", name: "Choir Ah", cat: "Pads", roots: [48, 60, 72], len: 3,
    voice: (sr, f, n) => {
      const x = sawStack(sr, f, 3, 3, 9, 800 + n), y = new Float32Array(x.length);
      for (const [fr, q, g] of [[800, 6, 1], [1150, 8, 0.6], [2900, 10, 0.3]] as const) addInto(y, biquad(x.slice(), sr, "bp", fr, q), g);
      return normalize(shape(y, sr, 0.25, 0.3));
    } },
  ...ACOUSTIC_INSTS,
  ...ELECTRONIC_INSTS,
];

export const factoryHit = (id: string) => HITS.find((h) => h.id === id);
export const factoryInst = (id: string) => INSTS.find((i) => i.id === id);

// One zone of an instrument: id "inst/<inst>/<midi>" or "inst/<inst>/<midi>/<layer>".
export function renderZone(inst: FactoryInst, midi: number, sr: number, layer = 0): Rendered {
  const f = 440 * Math.pow(2, (midi - 69) / 12);
  return { ch: [inst.voice(sr, f, midi, Math.min(layer, (inst.layers ?? 1) - 1))], sr };
}

export function renderFactory(id: string, sr: number): Rendered | null {
  const m = id.match(/^inst\/([^/]+)\/(\d+)(?:\/(\d+))?$/);
  if (m) { const inst = factoryInst(m[1]); return inst ? renderZone(inst, Number(m[2]), sr, Number(m[3] ?? 0)) : null; }
  return factoryHit(id)?.make(sr) ?? null;
}
