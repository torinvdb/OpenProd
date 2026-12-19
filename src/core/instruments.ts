import type { DrumParams, SamplerParams, SynthParams, Wave, Zone } from "./project.ts";
import { mtof } from "./util.ts";

export type Trigger = { time: number; pitch: number; vel: number; dur: number; params?: Record<string, number | string> };

export interface Instrument {
  play(t: Trigger): void;
  stopAll(time: number): void;
  // Ends a held note (one played with Trigger.dur = HELD) with its normal release.
  release?(pitch: number, time: number): void;
}

// Duration used for notes held from a keyboard until release() is called.
export const HELD = 600;

const waveCache = new WeakMap<BaseAudioContext, Map<string, PeriodicWave>>();
function customWave(ctx: BaseAudioContext, kind: Wave): PeriodicWave | null {
  if (kind !== "pulse" && kind !== "organ" && kind !== "vocal") return null;
  let m = waveCache.get(ctx);
  if (!m) waveCache.set(ctx, (m = new Map()));
  const hit = m.get(kind);
  if (hit) return hit;
  const n = 64;
  const re = new Float32Array(n), im = new Float32Array(n);
  for (let k = 1; k < n; k++) {
    if (kind === "pulse") im[k] = (2 / (k * Math.PI)) * Math.sin(k * Math.PI * 0.25) * 1.4; // 25% duty
    if (kind === "organ") im[k] = [0, 1, 0.8, 0.6, 0.5, 0, 0.3, 0, 0.25][k] ?? 0;
    if (kind === "vocal") {
      const f = k * 110;
      const formant = (c: number, w: number) => Math.exp(-((f - c) ** 2) / (2 * w * w));
      im[k] = (formant(700, 130) + 0.7 * formant(1220, 160) + 0.4 * formant(2600, 220)) / Math.sqrt(k);
    }
  }
  const w = ctx.createPeriodicWave(re, im);
  m.set(kind, w);
  return w;
}

function setWave(ctx: BaseAudioContext, o: OscillatorNode, kind: Wave) {
  const w = customWave(ctx, kind);
  if (w) o.setPeriodicWave(w);
  else o.type = kind as OscillatorType;
}

let noiseBuf: AudioBuffer | null = null;
export function noise(ctx: BaseAudioContext): AudioBuffer {
  if (noiseBuf && noiseBuf.sampleRate === ctx.sampleRate) return noiseBuf;
  const b = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return (noiseBuf = b);
}

function adsr(g: AudioParam, t: number, dur: number, peak: number, a: number, d: number, s: number, r: number) {
  g.cancelScheduledValues(t);
  g.setValueAtTime(0, t);
  g.linearRampToValueAtTime(peak, t + a);
  g.setTargetAtTime(peak * s, t + a, Math.max(0.001, d / 3));
  const off = t + Math.max(dur, a);
  g.cancelScheduledValues(off);
  // Hold the current value at the release point, then fall.
  g.setTargetAtTime(0, off, Math.max(0.001, r / 4));
  return off + r * 1.5;
}

// Subtractive synth with two oscillators, sub, noise, FM, unison and a modulated filter.
export class Synth implements Instrument {
  private voices = new Set<{ stop: (t: number) => void; release: (t: number) => void; end: number; pitch: number }>();
  private lastPitch = 60;
  constructor(private ctx: BaseAudioContext, private out: AudioNode, public p: SynthParams) {}

  play(tr: Trigger) {
    const { ctx, p } = this;
    const pr = tr.params ?? {};
    const t = tr.time;
    const cutoff = Number(pr.cutoff ?? p.cutoff);
    const res = Number(pr.resonance ?? p.res);
    const rel = Number(pr.release ?? p.r);
    const att = Number(pr.attack ?? p.a);
    if (p.mono) for (const v of this.voices) v.stop(t);

    const vca = ctx.createGain();
    const filt = ctx.createBiquadFilter();
    filt.type = p.filter;
    filt.Q.value = res;
    const pan = ctx.createStereoPanner();
    pan.pan.value = Number(pr.pan ?? 0) * 2 - (pr.pan === undefined ? 0 : 1);
    filt.connect(vca).connect(pan).connect(this.out);

    const freq = mtof(tr.pitch);
    const startFreq = p.glide > 0 ? mtof(this.lastPitch) : freq;
    this.lastPitch = tr.pitch;
    const nodes: AudioScheduledSourceNode[] = [];
    const pitchParams: AudioParam[] = [];

    const n = Math.max(1, Math.round(p.unison));
    for (let u = 0; u < n; u++) {
      const spread = n > 1 ? (u / (n - 1) - 0.5) * p.spread : 0;
      for (const [wave, level, oct, det] of [
        [p.wave1, 1 - p.mix, 0, 0],
        [p.wave2, p.mix, p.octave2, p.detune],
      ] as [Wave, number, number, number][]) {
        if (level <= 0.001) continue;
        const o = ctx.createOscillator();
        setWave(ctx, o, wave);
        o.detune.value = spread + det + oct * 1200;
        o.frequency.setValueAtTime(startFreq, t);
        if (p.glide > 0) o.frequency.exponentialRampToValueAtTime(freq, t + p.glide);
        const g = ctx.createGain();
        g.gain.value = (level / Math.sqrt(n)) * 0.5;
        o.connect(g).connect(filt);
        nodes.push(o);
        pitchParams.push(o.detune);
      }
    }
    if (p.fm > 0 && nodes.length) {
      const mod = ctx.createOscillator();
      mod.frequency.value = freq * 2;
      const mg = ctx.createGain();
      mg.gain.value = p.fm * freq * 4;
      mod.connect(mg);
      for (const o of nodes) mg.connect((o as OscillatorNode).frequency);
      nodes.push(mod);
    }
    if (p.sub > 0) {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = freq / 2;
      const g = ctx.createGain();
      g.gain.value = p.sub * 0.6;
      o.connect(g).connect(vca);
      nodes.push(o);
    }
    if (p.noise > 0) {
      const s = ctx.createBufferSource();
      s.buffer = noise(ctx);
      s.loop = true;
      const g = ctx.createGain();
      g.gain.value = p.noise * 0.4;
      s.connect(g).connect(filt);
      nodes.push(s);
    }
    if (p.lfoCutoff > 0 || p.lfoPitch > 0) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = p.lfoRate;
      if (p.lfoCutoff > 0) {
        const g = ctx.createGain();
        g.gain.value = p.lfoCutoff * 2400; // cents
        lfo.connect(g).connect(filt.detune);
      }
      if (p.lfoPitch > 0) {
        const g = ctx.createGain();
        g.gain.value = p.lfoPitch * 100;
        lfo.connect(g);
        for (const pp of pitchParams) g.connect(pp);
      }
      nodes.push(lfo);
    }

    const base = Math.min(20000, cutoff * Math.pow(2, ((tr.pitch - 60) / 12) * p.keytrack));
    const peak = Math.min(20000, base + p.fenv * tr.vel);
    filt.frequency.setValueAtTime(base, t);
    filt.frequency.linearRampToValueAtTime(peak, t + p.fa);
    filt.frequency.setTargetAtTime(base + (peak - base) * p.fs, t + p.fa, Math.max(0.001, p.fd / 3));
    filt.frequency.setTargetAtTime(base, t + tr.dur, Math.max(0.001, p.fr / 4));

    const gain = Number(pr.gain ?? 1) * p.gain * (0.3 + 0.7 * tr.vel);
    const end = adsr(vca.gain, t, tr.dur, gain, att, p.d, p.s, rel);
    for (const nd of nodes) {
      nd.start(t);
      nd.stop(end);
    }
    const voice = {
      pitch: tr.pitch,
      end,
      stop: (at: number) => {
        vca.gain.cancelScheduledValues(at);
        vca.gain.setTargetAtTime(0, at, 0.008);
        for (const nd of nodes) try { nd.stop(at + 0.05); } catch { /* already stopped */ }
        this.voices.delete(voice);
      },
      release: (at: number) => {
        at = Math.max(at, t + att);
        vca.gain.cancelScheduledValues(at);
        vca.gain.setTargetAtTime(0, at, Math.max(0.001, rel / 4));
        filt.frequency.cancelScheduledValues(at);
        filt.frequency.setTargetAtTime(base, at, Math.max(0.001, p.fr / 4));
        for (const nd of nodes) try { nd.stop(at + rel * 1.5 + 0.05); } catch { /* already stopped */ }
        voice.pitch = -1;
      },
    };
    this.voices.add(voice);
    nodes[0]?.addEventListener("ended", () => {
      this.voices.delete(voice);
      pan.disconnect();
    });
  }

  release(pitch: number, time: number) {
    for (const v of this.voices) if (v.pitch === pitch) v.release(time);
  }

  stopAll(time: number) {
    for (const v of [...this.voices]) v.stop(time);
  }
}

// Synthesized drum kit. Pads can be replaced by samples.
export class Drums implements Instrument {
  samples = new Map<number, AudioBuffer>();
  private live = new Set<AudioScheduledSourceNode>();
  constructor(private ctx: BaseAudioContext, private out: AudioNode, public p: DrumParams) {}

  static padFor(nameOrPitch: string | number): number {
    if (typeof nameOrPitch === "number") return nameOrPitch - 36;
    const alias: Record<string, string> = { kick: "bd", snare: "sd", clap: "cp", hat: "hh", openhat: "oh", crash: "cr", ride: "rd" };
    const names = ["bd", "sd", "cp", "hh", "oh", "lt", "mt", "ht", "rim", "cb", "cr", "rd", "sh", "tb", "perc", "fx"];
    return names.indexOf(alias[nameOrPitch] ?? nameOrPitch);
  }

  play(tr: Trigger) {
    const idx = tr.pitch - 36;
    const pad = this.p.pads[idx];
    if (!pad) return;
    const { ctx } = this;
    const t = tr.time;
    const pr = tr.params ?? {};
    const out = ctx.createGain();
    out.gain.value = pad.level * tr.vel * Number(pr.gain ?? 1);
    const pan = ctx.createStereoPanner();
    if (pr.pan !== undefined) pan.pan.value = Number(pr.pan) * 2 - 1;
    out.connect(pan).connect(this.out);
    const tune = Math.pow(2, (pad.tune + Number(pr.tune ?? 0)) / 12) * Number(pr.speed ?? 1);
    const dec = pad.decay * Number(pr.decay ?? 1);
    const srcs: AudioScheduledSourceNode[] = [];

    const sample = this.samples.get(idx);
    if (sample) {
      const s = ctx.createBufferSource();
      s.buffer = sample;
      s.playbackRate.value = tune;
      s.connect(out);
      srcs.push(s);
      s.start(t);
    } else {
      const env = (g: AudioParam, peak: number, d: number) => {
        g.setValueAtTime(peak, t);
        g.exponentialRampToValueAtTime(0.0001, t + d);
      };
      const osc = (type: OscillatorType, f: number, d: number, peak: number, sweep = 0) => {
        const o = ctx.createOscillator();
        o.type = type;
        o.frequency.setValueAtTime(f * tune * (sweep ? sweep : 1), t);
        if (sweep) o.frequency.exponentialRampToValueAtTime(f * tune, t + 0.05);
        const g = ctx.createGain();
        env(g.gain, peak, d);
        o.connect(g).connect(out);
        o.start(t);
        o.stop(t + d + 0.05);
        srcs.push(o);
      };
      const nz = (type: BiquadFilterType, f: number, q: number, d: number, peak: number) => {
        const s = ctx.createBufferSource();
        s.buffer = noise(ctx);
        const fl = ctx.createBiquadFilter();
        fl.type = type;
        fl.frequency.value = f * tune;
        fl.Q.value = q;
        const g = ctx.createGain();
        env(g.gain, peak, d);
        s.connect(fl).connect(g).connect(out);
        s.start(t, Math.random());
        s.stop(t + d + 0.05);
        srcs.push(s);
      };
      const metal = (d: number, peak: number, hp: number) => {
        const g = ctx.createGain();
        env(g.gain, peak, d);
        const fl = ctx.createBiquadFilter();
        fl.type = "highpass";
        fl.frequency.value = hp;
        fl.connect(g).connect(out);
        for (const r of [2, 3, 4.16, 5.43, 6.79, 8.21]) {
          const o = ctx.createOscillator();
          o.type = "square";
          o.frequency.value = 40 * r * tune;
          const og = ctx.createGain();
          og.gain.value = 0.15;
          o.connect(og).connect(fl);
          o.start(t);
          o.stop(t + d + 0.05);
          srcs.push(o);
        }
      };
      switch (pad.name) {
        case "bd": osc("sine", 48, 0.45 * dec, 1.2, 4); osc("triangle", 120, 0.02, 0.4); break;
        case "sd": osc("triangle", 185, 0.12 * dec, 0.6, 1.6); nz("highpass", 1200, 0.7, 0.18 * dec, 0.7); break;
        case "cp": for (const off of [0, 0.011, 0.022]) { const tt = t + off; const s = ctx.createBufferSource(); s.buffer = noise(ctx); const fl = ctx.createBiquadFilter(); fl.type = "bandpass"; fl.frequency.value = 1200 * tune; fl.Q.value = 1.5; const g = ctx.createGain(); g.gain.setValueAtTime(0.9, tt); g.gain.exponentialRampToValueAtTime(0.001, tt + (off === 0.022 ? 0.2 * dec : 0.01)); s.connect(fl).connect(g).connect(out); s.start(tt, Math.random()); s.stop(tt + 0.3); srcs.push(s); } break;
        case "hh": metal(0.05 * dec, 0.5, 7000); break;
        case "oh": metal(0.35 * dec, 0.45, 6500); break;
        case "lt": osc("sine", 90, 0.35 * dec, 0.9, 1.5); break;
        case "mt": osc("sine", 130, 0.3 * dec, 0.9, 1.5); break;
        case "ht": osc("sine", 180, 0.25 * dec, 0.9, 1.5); break;
        case "rim": osc("square", 1700, 0.02 * dec, 0.4); nz("bandpass", 3000, 4, 0.02, 0.5); break;
        case "cb": osc("square", 540, 0.25 * dec, 0.25); osc("square", 800, 0.25 * dec, 0.25); break;
        case "cr": metal(1.2 * dec, 0.35, 4000); nz("highpass", 5000, 0.5, 1.0 * dec, 0.25); break;
        case "rd": metal(0.9 * dec, 0.25, 6000); osc("sine", 3200, 0.6 * dec, 0.08); break;
        case "sh": nz("bandpass", 6500, 2, 0.08 * dec, 0.6); break;
        case "tb": nz("bandpass", 8000, 1.5, 0.15 * dec, 0.5); osc("triangle", 2600, 0.08, 0.15); break;
        case "perc": osc("sine", 420, 0.12 * dec, 0.8, 2.2); break;
        default: nz("lowpass", 900, 6, 0.8 * dec, 0.6); osc("sawtooth", 60, 0.8 * dec, 0.2, 8); break;
      }
    }
    for (const s of srcs) {
      this.live.add(s);
      s.addEventListener("ended", () => this.live.delete(s));
    }
  }

  stopAll(time: number) {
    for (const s of this.live) try { s.stop(time); } catch { /* not started */ }
    this.live.clear();
  }
}

// Chromatic sampler with a root note and a short envelope.
export class Sampler implements Instrument {
  buffer: AudioBuffer | null = null;
  zones: { z: Zone; buf: AudioBuffer }[] = [];
  private live = new Set<AudioBufferSourceNode>();
  private held = new Map<number, { s: AudioBufferSourceNode; g: GainNode }[]>();
  constructor(private ctx: BaseAudioContext, private out: AudioNode, public p: SamplerParams) {}

  release(pitch: number, time: number) {
    for (const { s, g } of this.held.get(pitch) ?? []) {
      g.gain.cancelScheduledValues(time);
      g.gain.setTargetAtTime(0, time, Math.max(0.002, this.p.r / 4));
      try { s.stop(time + this.p.r * 2 + 0.05); } catch { /* ended */ }
    }
    this.held.delete(pitch);
  }

  // Zone for a key and velocity: an exact match, or the nearest root if the key is outside every zone.
  pick(pitch: number, vel: number): { buf: AudioBuffer; root: number } | null {
    if (this.zones.length) {
      const hit = this.zones.find(({ z }) => pitch >= z.lo && pitch <= z.hi && vel >= z.vlo && vel <= z.vhi)
        ?? this.zones.filter(({ z }) => vel >= z.vlo && vel <= z.vhi).sort((a, b) => Math.abs(a.z.root - pitch) - Math.abs(b.z.root - pitch))[0]
        ?? this.zones[0];
      return { buf: hit.buf, root: hit.z.root };
    }
    return this.buffer ? { buf: this.buffer, root: this.p.root } : null;
  }

  play(tr: Trigger) {
    const z = this.pick(tr.pitch, tr.vel);
    if (!z) return;
    const { ctx, p } = this;
    const pr = tr.params ?? {};
    const s = ctx.createBufferSource();
    s.buffer = z.buf;
    s.loop = p.loop;
    s.playbackRate.value = Math.pow(2, (tr.pitch - z.root) / 12) * Number(pr.speed ?? 1);
    const g = ctx.createGain();
    const peak = p.gain * (0.35 + 0.65 * tr.vel) * Number(pr.gain ?? 1);
    g.gain.setValueAtTime(0, tr.time);
    g.gain.linearRampToValueAtTime(peak, tr.time + p.a + 0.002);
    g.gain.setValueAtTime(peak, tr.time + tr.dur);
    g.gain.setTargetAtTime(0, tr.time + tr.dur, Math.max(0.002, p.r / 4));
    let last: AudioNode = s;
    const cutoff = Number(pr.cutoff ?? p.cutoff ?? 0);
    if (cutoff > 0 && cutoff < 20000) {
      const f = ctx.createBiquadFilter();
      f.frequency.value = cutoff;
      f.Q.value = Number(pr.resonance ?? 0.7);
      last = last.connect(f);
    }
    last.connect(g).connect(this.out);
    const begin = Number(pr.begin ?? 0) * z.buf.duration;
    s.start(tr.time, begin);
    s.stop(tr.time + tr.dur + p.r * 2 + 0.05);
    this.live.add(s);
    if (tr.dur >= HELD) { const l = this.held.get(tr.pitch) ?? []; l.push({ s, g }); this.held.set(tr.pitch, l); }
    s.addEventListener("ended", () => this.live.delete(s));
  }

  stopAll(time: number) {
    for (const s of this.live) try { s.stop(time); } catch { /* not started */ }
    this.live.clear();
  }
}
