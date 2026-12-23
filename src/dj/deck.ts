import type { DjTrack } from "./library.ts";
import { dbToGain } from "../core/util.ts";

export type DeckEq = { low: number; mid: number; high: number }; // dB, -26 = kill
export type DeckFx = "echo" | "reverb" | "flanger" | "phaser" | "gate" | "crush";
export const DECK_FX: [DeckFx, string][] = [["echo", "Echo"], ["reverb", "Reverb"], ["flanger", "Flanger"], ["phaser", "Phaser"], ["gate", "Gate"], ["crush", "Crush"]];

export const DECKS = ["A", "B", "C", "D"];

// One DJ deck: worklet player, trim, 3-band EQ, filter, channel fader and cue send.
export class Deck {
  node: AudioWorkletNode;
  trim: GainNode;
  low: BiquadFilterNode; mid: BiquadFilterNode; high: BiquadFilterNode;
  hp: BiquadFilterNode; lp: BiquadFilterNode;
  fader: GainNode;
  xf: GainNode;
  cueSend: GainNode;
  meter: AnalyserNode;
  fxIn: GainNode; fxWet: GainNode; fxDry: GainNode; fxOut: GainNode;
  fx: DeckFx = "echo";
  fxAmount = 0;
  fxBeats = 0.5;
  fxOn = false;
  private fxNodes: AudioNode[] = [];
  private fxSources: AudioScheduledSourceNode[] = [];
  private fxTimes: ((sec: number) => void)[] = []; // sets the parts of the effect that follow the tempo
  private mixed = false;
  syncLock = false;
  private posAt = 0; // audio clock time of the last position report
  private posRate = 0;
  private launchToken = 0;
  launchReport?: { token: number; scheduled: number; actual: number };

  track: DjTrack | null = null;
  buffer: AudioBuffer | null = null;
  pos = 0; // seconds, from the audio thread
  playing = false;
  rate = 1; // playback ratio
  pitchRange = 0.08;
  keylock = true;
  quantize = true;
  level = 1; // channel fader, 0..1
  cue = false; // sent to the headphones
  side: "left" | "center" | "right"; // of the crossfader; the center is not affected by it
  loop: [number, number] | null = null;
  cuePoint = 0;
  private cueHeld = false;
  onUpdate: (() => void) | null = null;
  onCuesChanged: ((t: DjTrack) => void) | null = null;

  constructor(public ctx: AudioContext, private out: AudioNode, cueBus: AudioNode, public index: number) {
    this.side = index % 2 ? "right" : "left";
    this.node = new AudioWorkletNode(ctx, "deck-processor", { numberOfInputs: 0, outputChannelCount: [2] });
    this.trim = ctx.createGain();
    this.low = ctx.createBiquadFilter(); this.low.type = "lowshelf"; this.low.frequency.value = 220;
    this.mid = ctx.createBiquadFilter(); this.mid.type = "peaking"; this.mid.frequency.value = 1100; this.mid.Q.value = 0.7;
    this.high = ctx.createBiquadFilter(); this.high.type = "highshelf"; this.high.frequency.value = 4500;
    this.hp = ctx.createBiquadFilter(); this.hp.type = "highpass"; this.hp.frequency.value = 10; this.hp.Q.value = 1.2;
    this.lp = ctx.createBiquadFilter(); this.lp.type = "lowpass"; this.lp.frequency.value = 22000; this.lp.Q.value = 1.2;
    this.fader = ctx.createGain();
    this.xf = ctx.createGain();
    this.cueSend = ctx.createGain(); this.cueSend.gain.value = 0;
    this.meter = ctx.createAnalyser(); this.meter.fftSize = 512;
    this.fxIn = ctx.createGain(); this.fxWet = ctx.createGain(); this.fxDry = ctx.createGain(); this.fxOut = ctx.createGain();
    this.fxWet.gain.value = 0;
    this.node.connect(this.trim).connect(this.low).connect(this.mid).connect(this.high).connect(this.hp).connect(this.lp);
    // Effect unit after the filter: dry always passes, the effect is mixed in by fxWet.
    this.lp.connect(this.fxDry).connect(this.fxOut);
    this.lp.connect(this.fxIn);
    this.fxWet.connect(this.fxOut);
    this.fxOut.connect(this.fader).connect(this.xf);
    this.toMix(true);
    this.fxOut.connect(this.meter);
    this.fxOut.connect(this.cueSend).connect(cueBus);
    this.buildFx();
    this.node.port.onmessage = (e) => {
      if (e.data.launchReport?.token === this.launchToken) this.launchReport = e.data.launchReport;
      this.pos = e.data.pos;
      this.posAt = e.data.t ?? ctx.currentTime;
      this.posRate = e.data.r ?? 0;
      // Only the end of the track stops a deck from the audio side; a late report from before a play() must not.
      if (this.playing && e.data.ended && !this.cueHeld) { this.playing = false; this.onUpdate?.(); }
    };
    this.send({ type: "keylock", on: this.keylock });
  }

  // Into the mix on screen, or not when a hardware mixer does the mixing.
  toMix(on: boolean) {
    if (on === this.mixed) return;
    this.mixed = on;
    if (on) this.xf.connect(this.out); else this.xf.disconnect(this.out);
  }

  private send(m: Record<string, unknown>) {
    if (["load","pause","seek","play"].includes(String(m.type))) {
      this.launchToken++;
      this.launchReport = undefined;
    }
    this.node.port.postMessage(m);
  }

  load(track: DjTrack, buffer: AudioBuffer) {
    this.track = track;
    this.buffer = buffer;
    const ch = [buffer.getChannelData(0).slice(), (buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : buffer.getChannelData(0)).slice()];
    this.node.port.postMessage({ type: "load", ch, sampleRate: buffer.sampleRate }, ch.map((c) => c.buffer));
    this.pos = 0; this.playing = false; this.loop = null;
    this.cuePoint = track.cues.find((c) => c.n === -1)?.sec ?? track.firstBeat;
    this.seek(this.cuePoint);
    this.setRate(this.rate); // the effects follow the new tempo
    this.onUpdate?.();
  }

  get bpm() { return this.track ? this.track.bpm * this.rate : 0; }
  get beatLen() { return this.track ? 60 / this.track.bpm : 0.5; }

  snap(sec: number) {
    if (!this.track || !this.quantize) return sec;
    const b = this.beatLen;
    return this.track.firstBeat + Math.round((sec - this.track.firstBeat) / b) * b;
  }

  launchAt(time: number) {
    this.launchReport = undefined;
    this.send({ type: "launch", token: ++this.launchToken, frame: Math.round(time * this.ctx.sampleRate), sec: this.cuePoint });
  }

  play() { if (!this.track) return; this.playing = true; this.send({ type: "play" }); this.onUpdate?.(); }
  pause() { this.playing = false; this.send({ type: "pause" }); this.onUpdate?.(); }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(sec: number) { this.pos = sec; this.posAt = this.ctx.currentTime; this.send({ type: "seek", sec }); }

  setRate(r: number) {
    this.rate = r;
    this.send({ type: "rate", rate: r });
    for (const f of this.fxTimes) f(this.fxSec);
  }
  // Short tempo offset, for a nudge or phase correction. The deck returns to its rate on the next call with 0.
  bend(amount: number) { this.send({ type: "rate", rate: this.rate * (1 + amount) }); }
  // Tempo fader, -1..1 across the pitch range.
  get pitch() { return Math.min(1, Math.max(-1, (this.rate - 1) / this.pitchRange)); }
  set pitch(v: number) { this.setRate(1 + v * this.pitchRange); }
  setKeylock(on: boolean) { this.keylock = on; this.send({ type: "keylock", on }); this.onUpdate?.(); }
  scratch(rate: number | null) { this.send({ type: "scratch", rate }); }

  // CDJ style cue: paused press sets and previews, playing press returns and stops.
  cueDown() {
    if (!this.track) return;
    if (this.playing) { this.pause(); this.seek(this.cuePoint); return; }
    if (Math.abs(this.pos - this.cuePoint) > 0.01) { this.cuePoint = this.snap(this.pos); this.seek(this.cuePoint); }
    this.cueHeld = true;
    this.send({ type: "play" });
  }
  cueUp() {
    if (!this.cueHeld) return;
    this.cueHeld = false;
    if (!this.playing) { this.send({ type: "pause" }); this.seek(this.cuePoint); }
  }

  hotcue(n: number, clear = false) {
    if (!this.track) return;
    const cues = this.track.cues;
    const i = cues.findIndex((c) => c.n === n);
    if (clear) { if (i >= 0) { cues.splice(i, 1); this.onCuesChanged?.(this.track); } this.onUpdate?.(); return; }
    if (i < 0) {
      const loop = this.loop;
      if (loop && loop[0] >= 0 && loop[1] <= this.track.duration) cues.push({ n, sec: loop[0], end: loop[1] });
      else cues.push({ n, sec: Math.max(0,this.snap(this.posNow())) });
      this.onCuesChanged?.(this.track); this.onUpdate?.(); return;
    }
    const cue = cues[i];
    if (cue.end !== undefined && cue.end > cue.sec && cue.end <= this.track.duration) {
      this.loop = [cue.sec, cue.end];
      this.send({ type: "loop", loop: this.loop });
      this.seek(cue.sec);
      if (!this.playing) this.play();
      this.onUpdate?.();
      return;
    }
    if (this.loop) this.beatloop(null);
    // Playing and quantized: land on the beat so the mix stays in phase.
    if (this.playing && this.quantize) {
      let d = this.phase() - this.phase(cues[i].sec);
      if (d < 0) d += 1;
      this.seek(cues[i].sec + d * this.beatLen);
    } else this.seek(cues[i].sec);
    if (!this.playing) this.play();
  }

  beatloop(beats: number | null) {
    if (beats === null || !this.track) { this.loop = null; this.send({ type: "loop", loop: null }); this.onUpdate?.(); return; }
    const a = this.snap(this.posNow());
    this.loop = [a, a + beats * this.beatLen];
    this.send({ type: "loop", loop: this.loop });
    this.onUpdate?.();
  }

  beatjump(beats: number) {
    this.seek(Math.max(0, this.posNow() + beats * this.beatLen));
    if (this.loop) {
      const d = beats * this.beatLen;
      this.loop = [this.loop[0] + d, this.loop[1] + d];
      this.send({ type: "loop", loop: this.loop });
    }
  }

  // Position now, extrapolated from the last report of the audio thread.
  posNow() {
    if (!this.track) return 0;
    return this.pos + Math.max(0, this.ctx.currentTime - this.posAt) * this.posRate;
  }

  // Beat phase in [0, 1) at the current position.
  phase(at = this.posNow()) {
    if (!this.track) return 0;
    const b = (at - this.track.firstBeat) / this.beatLen;
    return b - Math.floor(b);
  }

  // Match tempo to a target BPM and, if given, line up beats with a target phase.
  sync(targetBpm: number, targetPhase?: number) {
    if (!this.track) return;
    this.setRate(targetBpm / this.track.bpm);
    this.posRate = this.playing ? this.rate : 0;
    if (targetPhase !== undefined) {
      let d = targetPhase - this.phase();
      if (d > 0.5) d -= 1;
      if (d < -0.5) d += 1;
      this.seek(this.posNow() + d * this.beatLen);
    }
  }

  setEq(eq: DeckEq) {
    const t = this.ctx.currentTime;
    this.low.gain.setTargetAtTime(eq.low, t, 0.01);
    this.mid.gain.setTargetAtTime(eq.mid, t, 0.01);
    this.high.gain.setTargetAtTime(eq.high, t, 0.01);
  }

  // One knob filter: below 0 low-pass, above 0 high-pass, centre is off.
  setFilter(v: number) {
    const t = this.ctx.currentTime;
    this.lp.frequency.setTargetAtTime(v < -0.02 ? 22000 * Math.pow(2, v * 10) : 22000, t, 0.01);
    this.hp.frequency.setTargetAtTime(v > 0.02 ? 10 * Math.pow(2, v * 10.5) : 10, t, 0.01);
  }

  // ---------- effect unit ----------
  private get fxSec() { return Math.max(0.01, (this.beatLen / (this.rate || 1)) * this.fxBeats); }

  private buildFx() {
    const ctx = this.ctx;
    for (const s of this.fxSources) try { s.stop(); } catch { /* not started */ }
    for (const n of this.fxNodes) n.disconnect();
    this.fxIn.disconnect();
    this.fxNodes = []; this.fxSources = []; this.fxTimes = [];
    // Beat-synced parts are set now and again whenever the tempo moves.
    const timed = (p: AudioParam, at: (sec: number) => number) => {
      p.value = at(this.fxSec);
      this.fxTimes.push((sec) => p.setTargetAtTime(at(sec), ctx.currentTime, 0.02));
    };
    const keep = <T extends AudioNode>(n: T) => { this.fxNodes.push(n); return n; };
    const lfo = (hz: (sec: number) => number, depth: number, target: AudioParam, shape: OscillatorType = "sine") => {
      const o = ctx.createOscillator(); o.type = shape; timed(o.frequency, hz);
      const g = keep(ctx.createGain()); g.gain.value = depth;
      o.connect(g).connect(target); o.start(); this.fxSources.push(o); keep(o);
    };
    const sweep = (sec: number) => 1 / Math.max(0.05, sec * 4);
    const a = this.fxAmount;
    switch (this.fx) {
      case "echo": {
        const d = keep(ctx.createDelay(4)); timed(d.delayTime, (sec) => Math.min(4, sec));
        const fb = keep(ctx.createGain()); fb.gain.value = 0.35 + a * 0.4;
        const tone = keep(ctx.createBiquadFilter()); tone.type = "bandpass"; tone.frequency.value = 1800; tone.Q.value = 0.4;
        this.fxIn.connect(d); d.connect(tone).connect(fb).connect(d); tone.connect(this.fxWet);
        break;
      }
      case "reverb": {
        const c = keep(ctx.createConvolver()); c.buffer = impulse(ctx, 1.5 + a * 3);
        this.fxIn.connect(c).connect(this.fxWet);
        break;
      }
      case "flanger": {
        const d = keep(ctx.createDelay(0.05)); d.delayTime.value = 0.004;
        const fb = keep(ctx.createGain()); fb.gain.value = 0.6;
        this.fxIn.connect(d); d.connect(fb).connect(d); d.connect(this.fxWet);
        lfo(sweep, 0.0032, d.delayTime, "triangle");
        break;
      }
      case "phaser": {
        let last: AudioNode = this.fxIn;
        for (let k = 0; k < 4; k++) {
          const f = keep(ctx.createBiquadFilter()); f.type = "allpass"; f.frequency.value = 700; f.Q.value = 0.6;
          lfo(sweep, 600, f.frequency);
          last = last.connect(f);
        }
        last.connect(this.fxWet);
        break;
      }
      case "gate": {
        // Trance gate: the wet path replaces the dry one and is chopped on the beat.
        const g = keep(ctx.createGain()); g.gain.value = 0.5;
        lfo((sec) => 1 / sec, 0.5, g.gain, "square");
        this.fxIn.connect(g).connect(this.fxWet);
        break;
      }
      case "crush": {
        const w = keep(ctx.createWaveShaper());
        const bits = Math.round(8 - a * 5), steps = 2 ** bits, curve = new Float32Array(1024);
        for (let i = 0; i < curve.length; i++) { const x = (i / 1023) * 2 - 1; curve[i] = Math.round(x * steps) / steps; }
        w.curve = curve;
        const lp = keep(ctx.createBiquadFilter()); lp.type = "lowpass"; lp.frequency.value = 9000 - a * 6000;
        this.fxIn.connect(w).connect(lp).connect(this.fxWet);
        break;
      }
    }
    this.applyFxMix();
  }

  private applyFxMix() {
    const t = this.ctx.currentTime, a = this.fxOn ? this.fxAmount : 0;
    // Gate and crush replace the dry signal as they come in; the others add to it.
    const replace = this.fx === "gate" || this.fx === "crush";
    this.fxWet.gain.setTargetAtTime(replace ? a : a * 0.9, t, 0.02);
    this.fxDry.gain.setTargetAtTime(replace ? 1 - a : 1, t, 0.02);
  }

  setFx(opts: { type?: DeckFx; amount?: number; beats?: number; on?: boolean }) {
    const rebuild = (opts.type && opts.type !== this.fx) || (opts.beats && opts.beats !== this.fxBeats) || (opts.amount !== undefined && (this.fx === "reverb" || this.fx === "crush") && Math.abs(opts.amount - this.fxAmount) > 0.1);
    if (opts.type) this.fx = opts.type;
    if (opts.beats) this.fxBeats = opts.beats;
    if (opts.amount !== undefined) this.fxAmount = opts.amount;
    if (opts.on !== undefined) this.fxOn = opts.on;
    if (rebuild) this.buildFx(); else this.applyFxMix();
  }

  setFilterQ(q: number) { this.hp.Q.value = q; this.lp.Q.value = q; }

  setTrim(db: number) { this.trim.gain.setTargetAtTime(dbToGain(db), this.ctx.currentTime, 0.01); }
  setFader(v: number) { this.level = v; this.fader.gain.setTargetAtTime(v * v, this.ctx.currentTime, 0.01); }
  setCue(on: boolean) { this.cue = on; this.cueSend.gain.setTargetAtTime(on ? 1 : 0, this.ctx.currentTime, 0.005); }
}

function impulse(ctx: BaseAudioContext, sec: number) {
  const n = Math.floor(ctx.sampleRate * sec), b = ctx.createBuffer(2, n, ctx.sampleRate);
  let seed = 7;
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) { seed = (seed * 16807) % 2147483647; d[i] = ((seed / 2147483647) * 2 - 1) * Math.pow(1 - i / n, 3); }
  }
  return b;
}

// Crossfader curves: "smooth" for blends, "cut" for scratching.
export function crossfade(x: number, curve: "smooth" | "cut"): [number, number] {
  if (curve === "cut") return [x < 0.98 ? 1 : 0, x > 0.02 ? 1 : 0];
  return [Math.cos((x * Math.PI) / 2), Math.sin((x * Math.PI) / 2)];
}
