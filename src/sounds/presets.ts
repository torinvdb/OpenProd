import type { SynthParams } from "../core/project.ts";

// Synth presets for the built-in two-oscillator synth. Values not listed keep the synth defaults.
export type Preset = { name: string; cat: string; p: Partial<SynthParams> };

export const SYNTH_PRESETS: Preset[] = [
  // Bass
  { name: "Acid", cat: "Bass", p: { wave1: "sawtooth", mix: 0, cutoff: 300, res: 18, fenv: 3000, fd: 0.18, fs: 0, d: 0.2, s: 0.6, mono: true, glide: 0.06, unison: 1 } },
  { name: "Sub Bass", cat: "Bass", p: { wave1: "sine", wave2: "triangle", mix: 0.2, sub: 0.4, cutoff: 400, res: 1, fenv: 200, mono: true, octave2: -1, unison: 1 } },
  { name: "Reese", cat: "Bass", p: { wave1: "sawtooth", wave2: "sawtooth", mix: 0.5, detune: 22, unison: 3, spread: 14, cutoff: 900, res: 3, fenv: 400, mono: true, sub: 0.3 } },
  { name: "Square Bass", cat: "Bass", p: { wave1: "square", wave2: "sawtooth", mix: 0.25, octave2: -1, cutoff: 700, res: 5, fenv: 1800, fd: 0.15, fs: 0.1, d: 0.2, s: 0.7, mono: true } },
  { name: "Pluck Bass", cat: "Bass", p: { wave1: "sawtooth", wave2: "square", mix: 0.4, cutoff: 250, res: 8, fenv: 2600, fd: 0.09, fs: 0, d: 0.3, s: 0.2, r: 0.12, mono: true } },
  { name: "FM Bass", cat: "Bass", p: { wave1: "sine", wave2: "sine", mix: 0.1, fm: 0.55, octave2: 0, cutoff: 3000, fenv: 0, d: 0.25, s: 0.4, mono: true } },
  { name: "Wobble", cat: "Bass", p: { wave1: "sawtooth", wave2: "square", mix: 0.5, cutoff: 500, res: 10, fenv: 0, lfoRate: 2, lfoCutoff: 0.8, mono: true, sub: 0.3 } },
  // Lead
  { name: "Supersaw", cat: "Lead", p: { wave1: "sawtooth", wave2: "sawtooth", mix: 0.5, unison: 7, spread: 30, cutoff: 6000, fenv: 0, a: 0.01, r: 0.4, s: 0.8, mono: false } },
  { name: "Square Lead", cat: "Lead", p: { wave1: "square", wave2: "pulse", mix: 0.4, detune: 6, cutoff: 4200, res: 2, fenv: 1500, glide: 0.05, mono: true, lfoRate: 5.5, lfoPitch: 0.08 } },
  { name: "Sync Lead", cat: "Lead", p: { wave1: "sawtooth", wave2: "sawtooth", octave2: 1, mix: 0.6, fm: 0.25, cutoff: 5000, res: 4, fenv: 2500, fd: 0.25, mono: true, glide: 0.03 } },
  { name: "Whistle", cat: "Lead", p: { wave1: "sine", wave2: "triangle", mix: 0.2, cutoff: 9000, fenv: 0, a: 0.04, s: 0.9, r: 0.2, lfoRate: 5, lfoPitch: 0.05, mono: true, glide: 0.08 } },
  { name: "Chip", cat: "Lead", p: { wave1: "pulse", wave2: "square", mix: 0.3, octave2: 1, cutoff: 12000, fenv: 0, a: 0.001, d: 0.1, s: 0.7, r: 0.05, mono: true } },
  // Keys
  { name: "Electric Piano", cat: "Keys", p: { wave1: "sine", wave2: "sine", octave2: 2, mix: 0.25, fm: 0.35, cutoff: 7000, fenv: 0, a: 0.002, d: 1.4, s: 0.15, r: 0.5 } },
  { name: "Organ", cat: "Keys", p: { wave1: "organ", wave2: "sine", octave2: 1, mix: 0.3, cutoff: 8000, fenv: 0, a: 0.004, d: 0.1, s: 1, r: 0.06, lfoRate: 6, lfoPitch: 0.03 } },
  { name: "Clav", cat: "Keys", p: { wave1: "pulse", wave2: "sawtooth", mix: 0.3, cutoff: 1400, res: 6, fenv: 4500, fd: 0.08, fs: 0.1, d: 0.25, s: 0.2, r: 0.1 } },
  { name: "Stab", cat: "Keys", p: { wave1: "sawtooth", wave2: "sawtooth", mix: 0.5, unison: 3, spread: 16, cutoff: 900, res: 4, fenv: 4000, fd: 0.12, fs: 0, d: 0.25, s: 0, r: 0.2 } },
  // Pluck
  { name: "Pluck", cat: "Pluck", p: { wave1: "square", wave2: "sawtooth", mix: 0.4, cutoff: 600, fenv: 5000, fd: 0.12, fs: 0, d: 0.3, s: 0, r: 0.3, unison: 1, mono: false } },
  { name: "Marimba", cat: "Pluck", p: { wave1: "sine", wave2: "triangle", octave2: 2, mix: 0.2, fm: 0.2, cutoff: 5000, fenv: 0, a: 0.001, d: 0.35, s: 0, r: 0.3 } },
  { name: "Kalimba", cat: "Pluck", p: { wave1: "sine", wave2: "sine", octave2: 2, mix: 0.15, fm: 0.45, cutoff: 9000, fenv: 0, a: 0.001, d: 0.6, s: 0, r: 0.6 } },
  { name: "Harp Pluck", cat: "Pluck", p: { wave1: "triangle", wave2: "sawtooth", mix: 0.25, cutoff: 1200, fenv: 3000, fd: 0.2, fs: 0, d: 1.2, s: 0, r: 1 } },
  // Pad
  { name: "Pad", cat: "Pad", p: { wave1: "sawtooth", wave2: "triangle", mix: 0.5, unison: 5, spread: 20, a: 0.8, d: 1, s: 0.8, r: 2, cutoff: 1800, lfoRate: 0.3, lfoCutoff: 0.2, mono: false } },
  { name: "Choir", cat: "Pad", p: { wave1: "vocal", wave2: "vocal", detune: 9, mix: 0.5, unison: 3, spread: 14, a: 0.3, s: 0.9, r: 1, cutoff: 4000, mono: false } },
  { name: "Warm Strings", cat: "Pad", p: { wave1: "sawtooth", wave2: "sawtooth", mix: 0.5, detune: 8, unison: 5, spread: 24, a: 0.4, d: 0.5, s: 0.9, r: 1.2, cutoff: 3200, res: 1, fenv: 0 } },
  { name: "Glass Pad", cat: "Pad", p: { wave1: "triangle", wave2: "sine", octave2: 1, mix: 0.4, fm: 0.2, unison: 3, spread: 10, a: 1.2, s: 0.8, r: 2.5, cutoff: 6000, lfoRate: 0.2, lfoCutoff: 0.15 } },
  { name: "Dark Drone", cat: "Pad", p: { wave1: "sawtooth", wave2: "square", octave2: -1, mix: 0.5, unison: 4, spread: 25, a: 2, s: 1, r: 3, cutoff: 500, res: 4, lfoRate: 0.1, lfoCutoff: 0.4, noise: 0.05 } },
  // FX and bells
  { name: "Bell", cat: "Bell & FX", p: { wave1: "sine", wave2: "sine", mix: 0.3, octave2: 2, fm: 0.6, cutoff: 12000, fenv: 0, a: 0.001, d: 1.2, s: 0, r: 1.5, unison: 1, mono: false } },
  { name: "Noise Sweep", cat: "Bell & FX", p: { wave1: "sine", mix: 0, noise: 1, cutoff: 300, res: 8, fenv: 9000, fa: 2, fd: 2, fs: 0, a: 0.5, s: 1, r: 1 } },
  { name: "Laser", cat: "Bell & FX", p: { wave1: "sawtooth", wave2: "square", mix: 0.5, fm: 0.8, cutoff: 8000, fenv: 0, d: 0.15, s: 0, r: 0.1, lfoRate: 18, lfoPitch: 0.6, mono: true } },
];
