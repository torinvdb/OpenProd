import type { Fx, FxType } from "./project.ts";
import { dbToGain } from "./util.ts";

// Each effect exposes an input, an output and a way to apply parameters live.
export type FxNode = { input: AudioNode; output: AudioNode; set(p: Record<string, number>, bpm: number): void; dispose(): void };

export const FX_DEFAULTS: Record<FxType, Record<string, number>> = {
  eq: { low: 0, mid: 0, high: 0, midFreq: 1000, lowCut: 20, highCut: 20000 },
  filter: { freq: 1200, q: 1, mode: 0, lfo: 0, rate: 0.5 },
  comp: { threshold: -18, ratio: 4, attack: 0.01, release: 0.15, makeup: 0 },
  drive: { amount: 0.4, tone: 6000, mix: 1 },
  delay: { time: 0.75, feedback: 0.35, mix: 0.3, pingpong: 1 },
  reverb: { size: 2.5, damp: 6000, mix: 0.25 },
  chorus: { rate: 0.6, depth: 0.004, mix: 0.4 },
  crusher: { bits: 8, mix: 1 },
};

export const FX_LABEL: Record<FxType, string> = {
  eq: "EQ", filter: "Filter", comp: "Compressor", drive: "Drive", delay: "Delay", reverb: "Reverb", chorus: "Chorus", crusher: "Bitcrush",
};

// Parameter ranges for knobs: [min, max, curve] where curve "log" maps exponentially.
export const FX_RANGES: Record<string, [number, number, ("lin" | "log")?]> = {
  low: [-24, 24], mid: [-24, 24], high: [-24, 24], midFreq: [100, 8000, "log"], lowCut: [20, 1000, "log"], highCut: [1000, 20000, "log"],
  freq: [30, 18000, "log"], q: [0.1, 20, "log"], mode: [0, 2], lfo: [0, 1], rate: [0.05, 10, "log"],
  threshold: [-60, 0], ratio: [1, 20], attack: [0.001, 0.2, "log"], release: [0.02, 1, "log"], makeup: [0, 24],
  amount: [0, 1], tone: [500, 18000, "log"], mix: [0, 1], time: [0.125, 2], feedback: [0, 0.95], pingpong: [0, 1],
  size: [0.3, 8, "log"], damp: [800, 18000, "log"], depth: [0.0005, 0.01], bits: [1, 16],
};

function makeIR(ctx: BaseAudioContext, seconds: number) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * seconds));
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2);
  }
  return b;
}

function driveCurve(amount: number) {
  const n = 2048, c = new Float32Array(n), k = amount * 60 + 1;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.tanh(k * x) / Math.tanh(k);
  }
  return c;
}

function crushCurve(bits: number) {
  const n = 4096, c = new Float32Array(n), steps = Math.pow(2, Math.round(bits)) / 2;
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    c[i] = Math.round(x * steps) / steps;
  }
  return c;
}

function wetDry(ctx: BaseAudioContext) {
  const input = ctx.createGain(), output = ctx.createGain(), dry = ctx.createGain(), wet = ctx.createGain();
  input.connect(dry).connect(output);
  wet.connect(output);
  return { input, output, dry, wet, mix(m: number) { dry.gain.value = 1 - m; wet.gain.value = m; } };
}

export function createFx(ctx: BaseAudioContext, fx: Fx, bpm: number): FxNode {
  let node: FxNode;
  switch (fx.type) {
    case "eq": {
      const lc = ctx.createBiquadFilter(); lc.type = "highpass";
      const lo = ctx.createBiquadFilter(); lo.type = "lowshelf"; lo.frequency.value = 200;
      const mi = ctx.createBiquadFilter(); mi.type = "peaking"; mi.Q.value = 0.8;
      const hi = ctx.createBiquadFilter(); hi.type = "highshelf"; hi.frequency.value = 5000;
      const hc = ctx.createBiquadFilter(); hc.type = "lowpass";
      lc.connect(lo).connect(mi).connect(hi).connect(hc);
      node = { input: lc, output: hc, dispose() {}, set(p) {
        lc.frequency.value = p.lowCut; hc.frequency.value = p.highCut;
        lo.gain.value = p.low; mi.gain.value = p.mid; mi.frequency.value = p.midFreq; hi.gain.value = p.high;
      } };
      break;
    }
    case "filter": {
      const f = ctx.createBiquadFilter();
      const lfo = ctx.createOscillator(), lg = ctx.createGain();
      lfo.connect(lg).connect(f.detune);
      lfo.start();
      node = { input: f, output: f, dispose() { lfo.stop(); }, set(p) {
        f.type = (["lowpass", "highpass", "bandpass"] as const)[Math.round(p.mode)] ?? "lowpass";
        f.frequency.value = p.freq; f.Q.value = p.q; lfo.frequency.value = p.rate; lg.gain.value = p.lfo * 3600;
      } };
      break;
    }
    case "comp": {
      const c = ctx.createDynamicsCompressor(), g = ctx.createGain();
      c.connect(g);
      node = { input: c, output: g, dispose() {}, set(p) {
        c.threshold.value = p.threshold; c.ratio.value = p.ratio; c.attack.value = p.attack; c.release.value = p.release; c.knee.value = 6;
        g.gain.value = dbToGain(p.makeup);
      } };
      break;
    }
    case "drive": {
      const w = wetDry(ctx);
      const sh = ctx.createWaveShaper(); sh.oversample = "4x";
      const tone = ctx.createBiquadFilter(); tone.type = "lowpass";
      const comp = ctx.createGain();
      w.input.connect(sh).connect(tone).connect(comp).connect(w.wet);
      node = { input: w.input, output: w.output, dispose() {}, set(p) {
        sh.curve = driveCurve(p.amount); tone.frequency.value = p.tone; comp.gain.value = 1 / (1 + p.amount * 1.5); w.mix(p.mix);
      } };
      break;
    }
    case "delay": {
      const w = wetDry(ctx);
      const split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
      const dl = ctx.createDelay(4), dr = ctx.createDelay(4), fb = ctx.createGain(), cross = ctx.createGain();
      const tone = ctx.createBiquadFilter(); tone.type = "lowpass"; tone.frequency.value = 5000;
      w.input.connect(tone).connect(split);
      split.connect(dl, 0); split.connect(dr, 1);
      dl.connect(merge, 0, 0); dr.connect(merge, 0, 1);
      // Repeats bounce between sides. With ping-pong off the sides drift slightly for width.
      dl.connect(cross).connect(dr); dr.connect(fb).connect(dl);
      merge.connect(w.wet);
      node = { input: w.input, output: w.output, dispose() {}, set(p, tempo) {
        const sec = (60 / tempo) * p.time;
        dl.delayTime.value = sec; dr.delayTime.value = p.pingpong > 0.5 ? sec : sec * 1.01;
        cross.gain.value = p.feedback; fb.gain.value = p.feedback; w.mix(p.mix);
      } };
      break;
    }
    case "reverb": {
      const w = wetDry(ctx);
      const conv = ctx.createConvolver(), damp = ctx.createBiquadFilter(); damp.type = "lowpass";
      w.input.connect(conv).connect(damp).connect(w.wet);
      let size = -1;
      node = { input: w.input, output: w.output, dispose() {}, set(p) {
        if (Math.abs(p.size - size) > 0.05) { conv.buffer = makeIR(ctx, p.size); size = p.size; }
        damp.frequency.value = p.damp; w.mix(p.mix);
      } };
      break;
    }
    case "chorus": {
      const w = wetDry(ctx);
      const d = ctx.createDelay(0.1), lfo = ctx.createOscillator(), lg = ctx.createGain();
      d.delayTime.value = 0.012; lfo.connect(lg).connect(d.delayTime); lfo.start();
      w.input.connect(d).connect(w.wet);
      node = { input: w.input, output: w.output, dispose() { lfo.stop(); }, set(p) {
        lfo.frequency.value = p.rate; lg.gain.value = p.depth; w.mix(p.mix);
      } };
      break;
    }
    case "crusher": {
      const w = wetDry(ctx);
      const sh = ctx.createWaveShaper();
      w.input.connect(sh).connect(w.wet);
      node = { input: w.input, output: w.output, dispose() {}, set(p) { sh.curve = crushCurve(p.bits); w.mix(p.mix); } };
      break;
    }
  }
  node.set({ ...FX_DEFAULTS[fx.type], ...fx.p }, bpm);
  return node;
}
