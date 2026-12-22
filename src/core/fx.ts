import type { Fx } from "./project.ts";
import { dbToGain } from "./util.ts";
import { FX_DEFAULTS, FX_LABEL, FX_RANGES } from "./fx-spec.ts";
export { FX_DEFAULTS, FX_LABEL, FX_RANGES };

// The browser's compressor reads 6 ms ahead, so its output comes out late by as much. Whole samples only.
export const compDelay = (ctx: BaseAudioContext) => Math.floor(0.006 * ctx.sampleRate) / ctx.sampleRate;

// Each effect exposes an input, an output and a way to apply parameters live.
// `at` maps a parameter to the audio params it drives, for automation lanes.
// `key` is the input a ducker listens to. `level` reports gain reduction in dB for the panel.
export type FxNode = {
  input: AudioNode; output: AudioNode; set(p: Record<string, number>, bpm: number): void; dispose(): void;
  at?: Record<string, (v: number) => [AudioParam, number][]>; key?: AudioNode; level?: () => number;
  id?: string; // the project effect it belongs to
  late?: number; // seconds of delay the effect adds to the whole signal
  tempo?(bpm: number, time: number): void; // follows a tempo change that happens at `time`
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
  const at = (m: number): [AudioParam, number][] => [[dry.gain, 1 - m], [wet.gain, m]];
  return { input, output, dry, wet, at, mix(m: number) { dry.gain.value = 1 - m; wet.gain.value = m; } };
}

// The envelope follower lives in a worklet (public/fx-processor.js). Pages load it before the engine starts.
function follower(ctx: BaseAudioContext, opts: Record<string, number>): AudioWorkletNode | null {
  try {
    return new AudioWorkletNode(ctx, "openprod-follower", { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1], processorOptions: opts });
  } catch { return null; }
}

export function createFx(ctx: BaseAudioContext, fx: Fx, bpm: number): FxNode {
  let node: FxNode;
  switch (fx.type) {
    case "eq": {
      const mk = (type: BiquadFilterType) => { const f = ctx.createBiquadFilter(); f.type = type; return f; };
      const lc = mk("highpass"), lo = mk("lowshelf"), mi = mk("peaking"), m2 = mk("peaking"), hi = mk("highshelf"), hc = mk("lowpass");
      lc.connect(lo).connect(mi).connect(m2).connect(hi).connect(hc);
      node = { input: lc, output: hc, dispose() {}, set(p) {
        lc.frequency.value = p.lowCut; hc.frequency.value = p.highCut;
        lo.gain.value = p.low; lo.frequency.value = p.lowFreq;
        mi.gain.value = p.mid; mi.frequency.value = p.midFreq; mi.Q.value = p.midQ;
        m2.gain.value = p.mid2; m2.frequency.value = p.mid2Freq; m2.Q.value = p.mid2Q;
        hi.gain.value = p.high; hi.frequency.value = p.highFreq;
      }, at: {
        lowCut: (v) => [[lc.frequency, v]], highCut: (v) => [[hc.frequency, v]], low: (v) => [[lo.gain, v]], lowFreq: (v) => [[lo.frequency, v]],
        mid: (v) => [[mi.gain, v]], midFreq: (v) => [[mi.frequency, v]], mid2: (v) => [[m2.gain, v]], mid2Freq: (v) => [[m2.frequency, v]],
        high: (v) => [[hi.gain, v]], highFreq: (v) => [[hi.frequency, v]],
      } };
      break;
    }
    case "duck": {
      const out = ctx.createGain(), key = ctx.createGain(), env = follower(ctx, { mode: 0 });
      const amt = ctx.createGain();
      // out.gain = 1 - depth * envelope of the key track.
      if (env) key.connect(env).connect(amt);
      amt.connect(out.gain);
      node = { input: out, output: out, key, dispose() { key.disconnect(); env?.port.postMessage("stop"); }, set(p) {
        amt.gain.value = -p.dip;
        env?.port.postMessage({ sens: p.sens, hold: p.hold });
      }, at: { dip: (v) => [[amt.gain, -v]] } };
      break;
    }
    case "gate": {
      const inp = ctx.createGain(), out = ctx.createGain(), env = follower(ctx, { mode: 1 });
      if (env) { out.gain.value = 0; inp.connect(env).connect(out.gain); }
      inp.connect(out);
      node = { input: inp, output: out, dispose() { env?.port.postMessage("stop"); }, set(p) { env?.port.postMessage({ open: p.open, hold: p.hold, floor: p.floor }); } };
      break;
    }
    case "limiter": {
      const pre = ctx.createGain(), c = ctx.createDynamicsCompressor(), post = ctx.createGain();
      c.ratio.value = 20; c.knee.value = 0; c.attack.value = 0.001;
      pre.connect(c).connect(post);
      // The browser compressor adds its own makeup gain for a given threshold; take it back out.
      const makeup = (t: number) => Math.pow(1 / dbToGain(t + (0 - t) / 20), 0.6);
      node = { input: pre, output: post, late: compDelay(ctx), dispose() {}, level: () => c.reduction, set(p) {
        pre.gain.value = dbToGain(p.drive); c.threshold.value = p.ceiling; c.release.value = p.release; post.gain.value = 1 / makeup(p.ceiling);
      }, at: { ceiling: (v) => [[c.threshold, v], [post.gain, 1 / makeup(v)]], drive: (v) => [[pre.gain, dbToGain(v)]] } };
      break;
    }
    case "phaser": {
      const w = wetDry(ctx), stages = Array.from({ length: 6 }, () => { const f = ctx.createBiquadFilter(); f.type = "allpass"; f.Q.value = 0.6; return f; });
      const lfo = ctx.createOscillator(), lg = ctx.createGain(), fb = ctx.createGain();
      lfo.connect(lg);
      let n: AudioNode = w.input;
      for (const st of stages) { n.connect(st); lg.connect(st.detune); n = st; }
      n.connect(w.wet); n.connect(fb).connect(stages[0]);
      lfo.start();
      // An equal blend cuts the notches deepest, so full mix is half wet.
      const mix = (m: number) => w.at(m / 2);
      node = { input: w.input, output: w.output, dispose() { lfo.stop(); }, set(p) {
        lfo.frequency.value = p.rate; lg.gain.value = p.sweep * 2400; fb.gain.value = Math.min(0.85, p.feedback);
        for (const st of stages) st.frequency.value = p.freq;
        w.mix(p.mix / 2);
      }, at: { rate: (v) => [[lfo.frequency, v]], sweep: (v) => [[lg.gain, v * 2400]], feedback: (v) => [[fb.gain, Math.min(0.85, v)]], freq: (v) => stages.map((s) => [s.frequency, v]), mix } };
      break;
    }
    case "tremolo": {
      const amp = ctx.createGain(), pan = ctx.createStereoPanner(), lfo = ctx.createOscillator(), a = ctx.createGain(), b = ctx.createGain();
      amp.connect(pan); lfo.connect(a).connect(amp.gain); lfo.connect(b).connect(pan.pan);
      lfo.start();
      let spin = 0, amt = 0, beats = 0.5;
      const apply = (): [AudioParam, number][] => [[amp.gain, 1 - (amt * (1 - spin)) / 2], [a.gain, (amt * (1 - spin)) / 2], [b.gain, amt * spin]];
      node = { input: amp, output: pan, dispose() { lfo.stop(); }, set(p, tempo) {
        spin = p.spin; amt = p.amt; beats = p.beats; lfo.frequency.value = tempo / 60 / beats;
        for (const [prm, v] of apply()) prm.value = v;
      }, tempo(bpm, time) { lfo.frequency.setValueAtTime(bpm / 60 / beats, time); }, at: { amt: (v) => { amt = v; return apply(); }, spin: (v) => { spin = v; return apply(); } } };
      break;
    }
    case "width": {
      // Mid and side, with the lows of the side removed below `monoBelow`.
      const inp = ctx.createGain(), split = ctx.createChannelSplitter(2), merge = ctx.createChannelMerger(2);
      inp.channelCount = 2; inp.channelCountMode = "explicit";
      const g = (v: number) => { const n = ctx.createGain(); n.gain.value = v; return n; };
      const mid = g(1), side = g(1), lm = g(0.5), rm = g(0.5), ls = g(0.5), rs = g(-0.5), neg = g(-1);
      const hp = ctx.createBiquadFilter(); hp.type = "highpass"; hp.Q.value = 0.7;
      inp.connect(split);
      split.connect(lm, 0); split.connect(rm, 1); split.connect(ls, 0); split.connect(rs, 1);
      lm.connect(mid); rm.connect(mid); ls.connect(hp); rs.connect(hp); hp.connect(side);
      mid.connect(merge, 0, 0); mid.connect(merge, 0, 1); side.connect(merge, 0, 0); side.connect(neg).connect(merge, 0, 1);
      node = { input: inp, output: merge, dispose() {}, set(p) { side.gain.value = p.width; hp.frequency.value = p.monoBelow; }, at: { width: (v) => [[side.gain, v]] } };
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
      }, at: { freq: (v) => [[f.frequency, v]], q: (v) => [[f.Q, v]], rate: (v) => [[lfo.frequency, v]], lfo: (v) => [[lg.gain, v * 3600]] } };
      break;
    }
    case "comp": {
      const c = ctx.createDynamicsCompressor(), g = ctx.createGain();
      c.connect(g);
      node = { input: c, output: g, late: compDelay(ctx), dispose() {}, level: () => c.reduction, at: { threshold: (v) => [[c.threshold, v]], ratio: (v) => [[c.ratio, v]], makeup: (v) => [[g.gain, dbToGain(v)]] }, set(p) {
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
      }, at: { tone: (v) => [[tone.frequency, v]], mix: w.at } };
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
      let beats = 0.75, drift = 1;
      node = { input: w.input, output: w.output, dispose() {}, set(p, tempo) {
        beats = p.time; drift = p.pingpong > 0.5 ? 1 : 1.01;
        const sec = (60 / tempo) * p.time;
        dl.delayTime.value = sec; dr.delayTime.value = sec * drift;
        cross.gain.value = p.feedback; fb.gain.value = p.feedback; w.mix(p.mix);
      }, tempo(bpm, time) {
        const sec = (60 / bpm) * beats;
        dl.delayTime.setTargetAtTime(sec, time, 0.02); dr.delayTime.setTargetAtTime(sec * drift, time, 0.02);
      }, at: { feedback: (v) => [[cross.gain, v], [fb.gain, v]], mix: w.at } };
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
      }, at: { damp: (v) => [[damp.frequency, v]], mix: w.at } };
      break;
    }
    case "chorus": {
      const w = wetDry(ctx);
      const d = ctx.createDelay(0.1), lfo = ctx.createOscillator(), lg = ctx.createGain();
      d.delayTime.value = 0.012; lfo.connect(lg).connect(d.delayTime); lfo.start();
      w.input.connect(d).connect(w.wet);
      node = { input: w.input, output: w.output, dispose() { lfo.stop(); }, set(p) {
        lfo.frequency.value = p.rate; lg.gain.value = p.depth; w.mix(p.mix);
      }, at: { rate: (v) => [[lfo.frequency, v]], depth: (v) => [[lg.gain, v]], mix: w.at } };
      break;
    }
    case "crusher": {
      const w = wetDry(ctx);
      const sh = ctx.createWaveShaper();
      w.input.connect(sh).connect(w.wet);
      node = { input: w.input, output: w.output, dispose() {}, set(p) { sh.curve = crushCurve(p.bits); w.mix(p.mix); }, at: { mix: w.at } };
      break;
    }
    case "plugin": {
      // The plugin host swaps the real thing in once it has loaded. On its own this passes sound through.
      const g = ctx.createGain();
      node = { input: g, output: g, dispose() {}, set() {} };
      break;
    }
  }
  node.id = fx.id;
  node.set({ ...FX_DEFAULTS[fx.type], ...fx.p }, bpm);
  return node;
}
