import type { FxType } from "./project.ts";

// What each effect is called, its parameters, ranges and starting values. No audio code here,
// so the project model, automation and tests can read it on their own.
export const FX_DEFAULTS: Record<FxType, Record<string, number>> = {
  eq: { lowCut: 20, low: 0, lowFreq: 200, mid: 0, midFreq: 1000, midQ: 0.8, mid2: 0, mid2Freq: 3000, mid2Q: 0.8, high: 0, highFreq: 5000, highCut: 20000 },
  comp: { threshold: -18, ratio: 4, attack: 0.01, release: 0.15, makeup: 0 },
  duck: { dip: 0.7, sens: 0.5, hold: 0.12 },
  gate: { open: -45, hold: 0.12, floor: -60 },
  limiter: { ceiling: -1, drive: 0, release: 0.08 },
  drive: { amount: 0.4, tone: 6000, mix: 1 },
  filter: { freq: 1200, q: 1, mode: 0, lfo: 0, rate: 0.5 },
  delay: { time: 0.75, feedback: 0.35, mix: 0.3, pingpong: 1 },
  reverb: { size: 2.5, damp: 6000, mix: 0.25 },
  chorus: { rate: 0.6, depth: 0.004, mix: 0.4 },
  phaser: { rate: 0.4, freq: 900, sweep: 0.7, feedback: 0.4, mix: 0.5 },
  tremolo: { beats: 0.5, amt: 0.6, spin: 0 },
  width: { width: 1, monoBelow: 20 },
  crusher: { bits: 8, mix: 1 },
  plugin: {},
};

export const FX_LABEL: Record<FxType, string> = {
  eq: "EQ", comp: "Compressor", duck: "Ducker", gate: "Gate", limiter: "Limiter", drive: "Drive", filter: "Filter", delay: "Delay", reverb: "Reverb",
  chorus: "Chorus", phaser: "Phaser", tremolo: "Tremolo", width: "Width", crusher: "Bitcrush", plugin: "Plugin",
};

// One plain line each, for the browser and the add menu.
export const FX_ABOUT: Record<FxType, string> = {
  eq: "Shape the tone. Drag the points on the curve.",
  comp: "Even out loud and quiet.",
  duck: "Dip this track each time another one hits.",
  gate: "Silence the gaps between notes or words.",
  limiter: "Stop peaks at a ceiling.",
  drive: "Warmth to distortion.",
  filter: "Sweep out highs or lows, with an LFO.",
  delay: "Echoes in time with the song.",
  reverb: "Put it in a room.",
  chorus: "Thicken and widen.",
  phaser: "A slow, hollow sweep.",
  tremolo: "Pulse the level or swing side to side.",
  width: "Narrow or widen, and keep the bass centered.",
  crusher: "Lower the bit depth.",
  plugin: "An effect from another website, made for browsers.",
};

// Parameter ranges for knobs: [min, max, curve] where curve "log" maps exponentially.
export const FX_RANGES: Record<string, [number, number, ("lin" | "log")?]> = {
  low: [-24, 24], mid: [-24, 24], mid2: [-24, 24], high: [-24, 24],
  lowFreq: [30, 1000, "log"], midFreq: [100, 8000, "log"], mid2Freq: [300, 16000, "log"], highFreq: [1000, 16000, "log"],
  midQ: [0.2, 12, "log"], mid2Q: [0.2, 12, "log"], lowCut: [20, 1000, "log"], highCut: [1000, 20000, "log"],
  freq: [30, 18000, "log"], q: [0.1, 20, "log"], mode: [0, 2], lfo: [0, 1], rate: [0.05, 10, "log"],
  threshold: [-60, 0], ratio: [1, 20], attack: [0.001, 0.2, "log"], release: [0.02, 1, "log"], makeup: [0, 24],
  dip: [0, 1], sens: [0, 1], hold: [0.03, 0.6, "log"], open: [-80, 0], floor: [-60, 0], ceiling: [-12, 0], drive: [0, 24],
  amount: [0, 1], tone: [500, 18000, "log"], mix: [0, 1], time: [0.125, 2], feedback: [0, 0.95], pingpong: [0, 1],
  size: [0.3, 8, "log"], damp: [800, 18000, "log"], depth: [0.0005, 0.01], bits: [1, 16],
  sweep: [0, 1], beats: [0.125, 4, "log"], amt: [0, 1], spin: [0, 1], width: [0, 2], monoBelow: [20, 400, "log"],
};

// Label and unit per parameter.
export const FX_PARAM: Record<string, [string, string]> = {
  low: ["Low", "dB"], mid: ["Mid", "dB"], mid2: ["High mid", "dB"], high: ["High", "dB"], lowFreq: ["Low freq", "Hz"], midFreq: ["Mid freq", "Hz"],
  mid2Freq: ["Hi-mid freq", "Hz"], highFreq: ["High freq", "Hz"], midQ: ["Mid Q", ""], mid2Q: ["Hi-mid Q", ""], lowCut: ["Low cut", "Hz"], highCut: ["High cut", "Hz"],
  freq: ["Frequency", "Hz"], q: ["Resonance", ""], mode: ["Type", ""], lfo: ["LFO", ""], rate: ["Rate", "Hz"],
  threshold: ["Threshold", "dB"], ratio: ["Ratio", ":1"], attack: ["Attack", "s"], release: ["Release", "s"], makeup: ["Makeup", "dB"],
  dip: ["Depth", ""], sens: ["Sensitivity", ""], hold: ["Recover", "s"], open: ["Opens at", "dB"], floor: ["Closed level", "dB"], ceiling: ["Ceiling", "dB"], drive: ["Gain", "dB"],
  amount: ["Amount", ""], tone: ["Tone", "Hz"], mix: ["Mix", ""], time: ["Time", "beats"], feedback: ["Feedback", ""], pingpong: ["Ping-pong", ""],
  size: ["Size", "s"], damp: ["Damping", "Hz"], depth: ["Depth", "s"], bits: ["Bits", ""],
  sweep: ["Sweep", ""], beats: ["Speed", "beats"], amt: ["Amount", ""], spin: ["Side to side", ""], width: ["Width", ""], monoBelow: ["Mono below", "Hz"],
};

// Parameters that can follow an automation lane. The rest rebuild a curve or an impulse, so they stay fixed.
export const FX_AUTO: Record<FxType, string[]> = {
  eq: ["lowCut", "low", "lowFreq", "mid", "midFreq", "mid2", "mid2Freq", "high", "highFreq", "highCut"],
  comp: ["threshold", "ratio", "makeup"], duck: ["dip"], gate: [], limiter: ["ceiling", "drive"], drive: ["tone", "mix"], filter: ["freq", "q", "lfo", "rate"],
  delay: ["feedback", "mix"], reverb: ["damp", "mix"], chorus: ["rate", "depth", "mix"], phaser: ["rate", "freq", "sweep", "feedback", "mix"],
  tremolo: ["amt", "spin"], width: ["width"], crusher: ["mix"], plugin: [],
};

// The effects that come with OpenProd.
export const FX_OWN = (Object.keys(FX_DEFAULTS) as FxType[]).filter((k) => k !== "plugin");
