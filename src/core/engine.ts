import { filterFreqs, laneOf, valueAt } from "./automation.ts";
import { compDelay, FX_DEFAULTS, createFx, type FxNode } from "./fx.ts";
import { Drums, HELD, Sampler, Synth, type Instrument as Inst, type Trigger } from "./instruments.ts";
import { clipOf, groupIds, type Fx, type GroupId, type Clip, type Project, type Track } from "./project.ts";
import { fadeAt, partsOf, type Part } from "./clip-audio.ts";
import type { Playable } from "./clip-cache.ts";
import { active, arpStep, mapPitch, runNoteFx, type FxNote } from "./midi-fx.ts";
import type { PluginHost } from "./plugins.ts";
import { barLen, clicks, flatTime, timeMap, type TimeMap } from "./time.ts";
import { dbToGain, parseNote } from "./util.ts";
import type { Pattern, Value } from "../pattern/pattern.ts";

export type Channel = {
  track: Track;
  inst: Inst | null;
  input: GainNode;
  wait: DelayNode; // holds this track back so it lines up with the ones whose effects add delay
  fx: FxNode[];
  lp: BiquadFilterNode;
  hp: BiquadFilterNode;
  pan: StereoPannerNode;
  auto: GainNode;
  fader: GainNode;
  meter: AnalyserNode;
  sendA: GainNode;
  sendB: GainNode;
};

export type MidiNoteOut = (port: string, channel: number, pitch: number, vel: number, time: number, dur: number) => void;

type SlotState = { playing: number | null; queued: number | null; enterAt?: number; startBeat: number };

type Voice = { src: AudioBufferSourceNode; gain: GainNode; track: string; end: number };

const LOOKAHEAD = 0.12; // seconds scheduled ahead
const TICK_MS = 25;
const EDGE = 0.004; // seconds of fade at every cut in recorded audio, so it never clicks
const SEAM = 0.006; // seconds each take reaches past the point where another one takes over

// Keys held down on a track with an arpeggiator. `next` is the audio time of the next step.
type LiveArp = { held: FxNote[]; down: Set<number>; next: number; idx: number };

// The shared reverb and delay that sends A and B feed.
export const RETURN_A: Record<string, number> = { size: 3, mix: 1, damp: 7000 };
export const RETURN_B: Record<string, number> = { time: 0.75, feedback: 0.4, mix: 1, pingpong: 1 };

// The audio side of the studio: mixer graph, instruments, and the note scheduler.
export class Engine {
  ctx: BaseAudioContext;
  project!: Project;
  groups = new Map<GroupId, { input: GainNode; fader: GainNode; meter: AnalyserNode; sends: GainNode[]; fx?: FxNode }>();
  private buildGroups() {
    for (const g of this.groups.values()) {
      g.input.disconnect();
      g.fx?.dispose();
      g.fader.disconnect();
      for (const send of g.sends) send.disconnect();
    }
    this.groups.clear();
    const ctx = this.ctx;
    for (const id of groupIds) {
      const settings = this.project.groups?.[id];
      if (!settings || !this.project.tracks.some(t => t.group === id)) continue;
      const input = ctx.createGain(), fader = ctx.createGain(), meter = ctx.createAnalyser();
      meter.fftSize = 512;
      const preset = settings.insert;
      const fx = preset === "Off" ? undefined : createFx(ctx, preset === "Warm"
        ? { id, type: "drive", on: true, p: { ...FX_DEFAULTS.drive, amount: 0.09, mix: 0.26 } }
        : { id, type: "eq", on: true, p: { ...FX_DEFAULTS.eq, midFreq: 1500, mid: preset === "Bright" ? 4 : -4, high: preset === "Bright" ? 3 : -5 } }, this.bpm);
      if (fx) input.connect(fx.input);
      (fx?.output ?? input).connect(fader).connect(meter);
      fader.connect(this.master.input);
      // Track sends retain their individual automation, with a shared group trim.
      const sends = [this.returnA, this.returnB].map(ret => {
        const gain = ctx.createGain();
        gain.connect(ret.input);
        return gain;
      });
      this.groups.set(id, { input, fader, meter, sends, fx });
    }
  }

  channels = new Map<string, Channel>();
  master: { input: GainNode; low: BiquadFilterNode; high: BiquadFilterNode; glue: DynamicsCompressorNode; limiter: DynamicsCompressorNode; out: GainNode; meter: AnalyserNode; meterL: AnalyserNode; meterR: AnalyserNode };
  returnA: { input: GainNode; fx: FxNode };
  returnB: { input: GainNode; fx: FxNode };
  djBus: GainNode;

  mode: "session" | "arrange" = "session";
  playing = false;
  startTime = 0; // ctx time at beat 0 of the current run
  startBeat = 0;
  scheduledTo = 0; // beat
  loop: [number, number] | null = null;
  slots = new Map<string, SlotState>();
  patterns = new Map<string, Pattern<Value>>();
  midiOut: MidiNoteOut | null = null;
  clockOut: ((time: number) => void) | null = null;
  onNote: ((trackId: string, pitch: number, time: number, vel: number, dur: number) => void) | null = null;
  metronome = false;
  // Hands over the buffer for part of an audio clip. Set by the app, which owns the samples.
  clipBuffer: ((part: Part, base: number, time: TimeMap, key: Project["key"]) => Playable | null) | null = null;
  plugins: PluginHost | null = null;
  countIn = -Infinity; // the click sounds on its own before this beat
  private trackDelay = 0;
  private voices = new Set<Voice>();
  private fresh = true; // the next span may start in the middle of an audio clip
  private links: [AudioNode, AudioNode][] = [];
  private timer: Worker | null = null;
  private clockScheduled = 0;
  private anchored = new Set<string>();
  private wrapFrom = 0; // the loop end the transport is about to jump back from
  private fxBpm = 0;
  private arps = new Map<string, LiveArp>();
  private keys = new Map<string, number[]>(); // pressed key -> the notes it became

  constructor(ctx: BaseAudioContext) {
    this.ctx = ctx;
    const input = ctx.createGain();
    const low = ctx.createBiquadFilter(); low.type = "lowshelf"; low.frequency.value = 120;
    const high = ctx.createBiquadFilter(); high.type = "highshelf"; high.frequency.value = 8000;
    const glue = ctx.createDynamicsCompressor(); glue.ratio.value = 2; glue.attack.value = 0.02; glue.release.value = 0.2; glue.knee.value = 8;
    const limiter = ctx.createDynamicsCompressor(); limiter.ratio.value = 20; limiter.attack.value = 0.001; limiter.release.value = 0.08; limiter.knee.value = 0;
    const out = ctx.createGain();
    const meter = ctx.createAnalyser(); meter.fftSize = 2048; meter.smoothingTimeConstant = 0.75;
    const split = ctx.createChannelSplitter(2);
    const meterL = ctx.createAnalyser(), meterR = ctx.createAnalyser();
    meterL.fftSize = meterR.fftSize = 1024;
    input.connect(low).connect(high).connect(glue).connect(limiter).connect(out).connect(meter);
    out.connect(ctx.destination);
    out.connect(split);
    split.connect(meterL, 0); split.connect(meterR, 1);
    this.master = { input, low, high, glue, limiter, out, meter, meterL, meterR };

    const mkReturn = (type: "reverb" | "delay") => {
      const inp = ctx.createGain();
      const fx = createFx(ctx, { id: type, type, on: true, p: type === "reverb" ? RETURN_A : RETURN_B }, 120);
      inp.connect(fx.input);
      fx.output.connect(input);
      return { input: inp, fx };
    };
    this.returnA = mkReturn("reverb");
    this.returnB = mkReturn("delay");
    this.djBus = ctx.createGain();
    this.djBus.connect(input);
  }

  // Seconds against beats. Only the timeline has tempo changes, the clip grid keeps one tempo.
  get time(): TimeMap { return this.mode === "arrange" ? timeMap(this.project) : flatTime(this.project.bpm); }
  // The tempo where the playhead is.
  get bpm() { return this.mode === "arrange" ? this.time.bpm(Math.max(0, this.beat)) : this.project.bpm; }
  get automating() { return this.playing && this.mode === "arrange"; }
  get spb() { return 60 / this.bpm; }
  // Beats in a bar where clips launch.
  private get bar() { return barLen(this.project.sig); }

  // Rebuild the graph for a project. Cheap enough to call when tracks or effects change.
  load(project: Project) {
    if (this.project !== project) {
      this.slots.clear();
      this.startBeat = 0;
    }
    this.project = project;
    for (const ch of this.channels.values()) this.disposeChannel(ch);
    this.channels.clear();
    this.buildGroups();
    for (const t of project.tracks) this.channels.set(t.id, this.buildChannel(t));
    this.linkKeys();
    this.lineUp();
    this.applyMix(true);
    this.resync();
  }

  // Compressors and limiters make their track late. Every other track waits for the latest one.
  private lineUp() {
    const late = (ch: Channel) => ch.fx.reduce((sum, f) => sum + (f.late ?? 0), ch.inst?.late ?? 0);
    this.trackDelay = Math.min(1, Math.max(0, ...[...this.channels.values()].map(late)));
    for (const ch of this.channels.values()) ch.wait.delayTime.value = Math.max(0, this.trackDelay - late(ch));
  }

  // Seconds from the time a note is scheduled to the time it leaves the master.
  get delay() { return this.trackDelay + this.masterDelay; }
  get masterDelay() { return 2 * compDelay(this.ctx); } // the glue compressor and the limiter

  // Feeds each ducker from the track it listens to, before that track's fader, so a muted kick still ducks.
  private linkKeys() {
    for (const [a, b] of this.links) try { a.disconnect(b); } catch { /* already gone */ }
    this.links = [];
    const feeds = new Map<string, string[]>(); // listener -> sources
    const reaches = (from: string, to: string): boolean => from === to || (feeds.get(from) ?? []).some((s) => reaches(s, to));
    for (const ch of this.channels.values()) for (const f of ch.track.fx) {
      const src = f.key && this.channels.get(f.key), node = ch.fx.find((n) => n.id === f.id);
      // Two tracks that duck each other would be a feedback loop, which Web Audio silences.
      if (!src || !node?.key || reaches(f.key!, ch.track.id)) continue;
      src.auto.connect(node.key);
      this.links.push([src.auto, node.key]);
      feeds.set(ch.track.id, [...(feeds.get(ch.track.id) ?? []), f.key!]);
    }
  }

  // A guide step appends channels. Existing voices and return effects keep ringing.
  addLayer(tracks: Track[], preferred?: string) {
    const phrase = 8 * 4; // Both guided songs use 4/4.
    let at = Math.max(1, Math.ceil(this.scheduledTo / phrase)) * phrase;
    for (const slot of this.slots.values()) {
      if (slot.enterAt !== undefined) at = Math.max(at, slot.enterAt + phrase);
    }
    for (const track of tracks) {
      this.channels.set(track.id, this.buildChannel(track));
      let scene = track.slots.findIndex(c => c && c.name === preferred);
      if (scene < 0) scene = track.slots.findIndex(Boolean);
      if (scene < 0) continue;
      this.launch(track.id, scene);
      if (this.playing) this.slot(track.id).enterAt = at;
    }
    this.lineUp();
    this.applyMix();
  }

  private makeFx(f: Fx): FxNode {
    return (f.plugin && this.plugins?.effect(f.id, f.plugin)) || createFx(this.ctx, f, this.bpm);
  }

  // A plugin finished loading, and may need the other tracks to wait for it.
  pluginReady() { this.lineUp(); }

  private buildChannel(track: Track): Channel {
    const { ctx } = this;
    const input = ctx.createGain();
    const pan = ctx.createStereoPanner();
    const auto = ctx.createGain();
    const fader = ctx.createGain();
    const meter = ctx.createAnalyser();
    meter.fftSize = 512;
    const sendA = ctx.createGain(), sendB = ctx.createGain();
    const lp = ctx.createBiquadFilter(), hp = ctx.createBiquadFilter();
    lp.type = "lowpass"; hp.type = "highpass";
    lp.Q.value = hp.Q.value = 1.2;
    lp.frequency.value = 22000; hp.frequency.value = 10;
    const fx = track.fx.filter((f) => f.on).map((f) => this.makeFx(f));
    const wait = ctx.createDelay(1);
    input.connect(wait);
    let node: AudioNode = wait;
    for (const f of fx) { node.connect(f.input); node = f.output; }
    node.connect(lp).connect(hp).connect(pan).connect(auto).connect(fader).connect(meter);
    const group = track.group && this.groups.get(track.group);
    fader.connect(group?.input ?? this.master.input);
    fader.connect(sendA).connect(group?.sends[0] ?? this.returnA.input);
    fader.connect(sendB).connect(group?.sends[1] ?? this.returnB.input);
    const ins = track.instrument;
    const inst = ins.type === "synth" ? new Synth(ctx, input, ins.params)
      : ins.type === "drums" ? new Drums(ctx, input, ins.params)
      : ins.type === "sampler" ? new Sampler(ctx, input, ins.params)
      : ins.type === "plugin" ? this.plugins?.instrument(track.id, ins.params, input) ?? null
      : null;
    return { track, inst, input, wait, fx, lp, hp, pan, auto, fader, meter, sendA, sendB };
  }

  // Rebuild one track's effect chain without touching its instrument.
  rebuildTrack(track: Track) {
    const old = this.channels.get(track.id);
    const ch = this.buildChannel(track);
    if (old) {
      // Keep loaded samples on the instrument.
      if (old.inst instanceof Drums && ch.inst instanceof Drums) ch.inst.samples = old.inst.samples;
      if (old.inst instanceof Sampler && ch.inst instanceof Sampler) { ch.inst.buffer = old.inst.buffer; ch.inst.zones = old.inst.zones; }
      this.disposeChannel(old);
    }
    this.channels.set(track.id, ch);
    this.anchored.delete(track.id);
    this.linkKeys();
    this.lineUp();
    this.applyMix();
    this.resync();
  }

  private disposeChannel(ch: Channel) {
    ch.inst?.stopAll(this.ctx.currentTime);
    ch.inst?.dispose?.();
    this.cut(this.ctx.currentTime, ch.track.id);
    for (const f of ch.fx) f.dispose();
    ch.auto.disconnect();
    ch.fader.disconnect();
    ch.input.disconnect();
  }

  applyFx(track: Track) {
    const ch = this.channels.get(track.id);
    if (!ch) return;
    const live = track.fx.filter((f) => f.on);
    if (live.length !== ch.fx.length) return this.rebuildTrack(track);
    live.forEach((f, i) => ch.fx[i].set(f.p, this.bpm));
  }

  applyMix(initial = false) {
    const p = this.project;
    const anySolo = p.tracks.some(t => t.solo) || [...this.groups.keys()].some(id => p.groups?.[id]?.solo);
    for (const [id, g] of this.groups) {
      const bus = p.groups![id]!;
      const level = bus.mute ? 0 : dbToGain(bus.vol);
      for (const node of [g.fader, ...g.sends]) {
        if (initial) node.gain.value = level;
        node.gain.setTargetAtTime(level, this.ctx.currentTime, 0.01);
      }
    }
    const now = this.ctx.currentTime;
    for (const t of p.tracks) {
      const ch = this.channels.get(t.id);
      if (!ch) continue;
      const audible = !t.mute && (!anySolo || t.solo || !!(t.group && p.groups?.[t.group]?.solo));
      if (this.groups.size && initial) {
        ch.fader.gain.value = audible ? dbToGain(t.vol) : 0;
        ch.sendA.gain.value = t.sendA;
        ch.sendB.gain.value = t.sendB;
      }
      const driven = (k: "pan" | "sendA" | "sendB") => this.automating && !!laneOf(t.auto, k);
      ch.fader.gain.setTargetAtTime(audible ? dbToGain(t.vol) : 0, now, 0.01);
      if (!driven("pan")) ch.pan.pan.setTargetAtTime(t.pan, now, 0.01);
      if (!driven("sendA")) ch.sendA.gain.setTargetAtTime(t.sendA, now, 0.01);
      if (!driven("sendB")) ch.sendB.gain.setTargetAtTime(t.sendB, now, 0.01);
    }
    const m = p.master;
    this.master.out.gain.setTargetAtTime(dbToGain(m.vol), now, 0.01);
    this.master.low.gain.value = m.eqLow;
    this.master.high.gain.value = m.eqHigh;
    this.master.glue.threshold.value = -6 - m.glue * 24;
    this.master.limiter.threshold.value = m.ceiling - 0.3;
    this.returnA.fx.set({ ...RETURN_A, ...p.returns?.a }, this.bpm);
    this.returnB.fx.set({ ...RETURN_B, ...p.returns?.b }, this.bpm);
  }

  // ---------- transport ----------

  get beat(): number {
    if (!this.playing) return this.startBeat;
    const time = this.time, late = this.ctx.currentTime - this.startTime;
    // The next loop is scheduled before this one has finished sounding.
    if (late < 0 && this.wrapFrom) return time.beat(time.sec(this.wrapFrom) + late);
    const b = time.beat(time.sec(this.startBeat) + late);
    if (this.loop && this.mode === "arrange") {
      const [s, e] = this.loop;
      if (b >= e) return s + ((b - s) % (e - s));
    }
    return b;
  }

  // Audio clock time of a beat in the current run.
  timeOf(beat: number) { const t = this.time; return this.startTime + t.sec(beat) - t.sec(this.startBeat); }
  private beatAt(time: number) { const t = this.time; return t.beat(t.sec(this.startBeat) + time - this.startTime); }

  play(fromBeat = this.startBeat, at?: number) {
    if (this.playing) return;
    const ctx = this.ctx as AudioContext;
    if (ctx.state === "suspended") ctx.resume?.();
    this.playing = true;
    this.startBeat = fromBeat;
    this.startTime = at ?? this.ctx.currentTime + 0.06;
    this.scheduledTo = fromBeat;
    this.wrapFrom = 0;
    this.fxBpm = 0;
    this.clockScheduled = fromBeat;
    this.anchored.clear();
    this.fresh = true;
    for (const s of this.slots.values()) {
      if (s.queued !== null) {
        s.playing = s.queued === -1 ? null : s.queued;
        s.queued = null;
        s.enterAt = undefined;
      }
      if (this.mode === "session") s.startBeat = Math.floor(fromBeat / this.bar) * this.bar;
    }
    this.startTimer();
  }

  stop() {
    this.arps.clear();
    if (!this.playing) { this.startBeat = 0; return; }
    this.startBeat = this.mode === "arrange" ? this.beat : 0;
    this.playing = false;
    this.stopTimer();
    this.countIn = -Infinity;
    const now = this.ctx.currentTime;
    this.cut(now);
    for (const ch of this.channels.values()) {
      ch.inst?.stopAll(now);
      // Preserve the level of an in-progress layer fade while voices release.
      const gain = ch.input.gain;
      const level = gain.value;
      gain.cancelScheduledValues(now);
      gain.setValueAtTime(level, now);
      gain.setTargetAtTime(1, now, 0.015);
    }
    this.resetAutomation();
  }

  // Put automated parameters back to their mixer values.
  resetAutomation() {
    const now = this.ctx.currentTime;
    for (const ch of this.channels.values()) {
      for (const prm of [ch.auto.gain, ch.lp.frequency, ch.hp.frequency, ch.pan.pan, ch.sendA.gain, ch.sendB.gain]) prm.cancelScheduledValues(now);
      ch.auto.gain.setTargetAtTime(1, now, 0.02);
      ch.lp.frequency.setTargetAtTime(22000, now, 0.02);
      ch.hp.frequency.setTargetAtTime(10, now, 0.02);
      for (const lane of ch.track.auto ?? []) {
        const [kind, fid, key] = lane.target.split(":"), i = kind === "fx" ? ch.fx.findIndex((f) => f.id === fid) : -1;
        if (i < 0) continue;
        const f = ch.track.fx.find((x) => x.id === fid)!, node = ch.fx[i], p = { ...FX_DEFAULTS[f.type], ...f.p };
        for (const [prm, v] of node.at?.[key]?.(p[key]) ?? []) { prm.cancelScheduledValues(now); prm.setTargetAtTime(v, now, 0.02); }
      }
    }
    this.anchored.clear();
    this.applyMix();
  }

  // Changes the tempo where the playhead is.
  setTempo(bpm: number) {
    const p = this.project, here = this.beat + 1e-6;
    this.retime(() => {
      const pt = this.mode === "arrange" ? (p.tempo ?? []).filter((t) => t.beat <= here).sort((a, b) => b.beat - a.beat)[0] : undefined;
      if (pt) pt.bpm = bpm;
      const first = p.tempo?.find((t) => t.beat === 0);
      if (!pt || pt.beat === 0) { p.bpm = bpm; if (first) first.bpm = bpm; }
    });
  }

  // Runs an edit that moves beats in time, and keeps the playhead on its beat.
  retime(edit: () => void) {
    const now = this.ctx.currentTime;
    if (this.playing && now >= this.startTime) {
      const b = this.beat;
      edit();
      this.startBeat = b;
      this.startTime = now;
      this.scheduledTo = Math.max(this.scheduledTo, b);
      this.resync();
    } else edit();
    this.fxBpm = 0;
    this.applyMix();
    for (const t of this.project.tracks) this.channels.get(t.id)?.fx.forEach((f, i) => { if (f.tempo) f.set({ ...FX_DEFAULTS[t.fx.filter((x) => x.on)[i].type], ...t.fx.filter((x) => x.on)[i].p }, this.bpm); });
  }

  // Recorded audio is one long event, so an edit while it plays has to restart it. Call after such an edit.
  resync() {
    if (!this.playing) return;
    if (this.voices.size || this.project.tracks.some((t) => t.instrument.type === "audio")) {
      this.cut(Math.max(this.ctx.currentTime, this.timeOf(this.scheduledTo)));
      this.fresh = true;
    }
  }

  // Ends recorded audio at `time`, on one track or all of them.
  private cut(time: number, track?: string) {
    for (const v of this.voices) {
      if ((track && v.track !== track) || v.end <= time) continue;
      v.end = time;
      const g = v.gain.gain, now = this.ctx.currentTime;
      if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(Math.max(now, time)); else g.cancelScheduledValues(time);
      g.setTargetAtTime(0, time, EDGE / 3);
      try { v.src.stop(time + EDGE * 3); } catch { /* not started */ }
    }
  }

  private startTimer() {
    if (typeof Worker === "undefined") return;
    if (!this.timer) {
      const src = `let id; onmessage = (e) => { clearInterval(id); if (e.data > 0) id = setInterval(() => postMessage(0), e.data); };`;
      this.timer = new Worker(URL.createObjectURL(new Blob([src], { type: "text/javascript" })));
      this.timer.onmessage = () => this.tick();
    }
    this.timer.postMessage(TICK_MS);
    this.tick();
  }
  private stopTimer() { if (!this.arps.size) this.timer?.postMessage(0); }

  // ---------- session clips ----------

  slot(trackId: string): SlotState {
    let s = this.slots.get(trackId);
    if (!s) this.slots.set(trackId, (s = { playing: null, queued: null, startBeat: 0 }));
    return s;
  }

  launch(trackId: string, scene: number | null) {
    const s = this.slot(trackId);
    s.enterAt = undefined;
    if (!this.playing) { s.playing = scene; s.queued = null; s.startBeat = 0; return; }
    s.queued = scene === null ? -1 : scene;
  }

  launchScene(scene: number) {
    for (const t of this.project.tracks) if (t.slots[scene] || !t.code) this.launch(t.id, t.slots[scene] ? scene : null);
  }

  // ---------- scheduling ----------

  private tick() {
    this.playArps();
    if (!this.playing) return;
    const toBeat = this.beatAt(this.ctx.currentTime + LOOKAHEAD);
    if (toBeat <= this.scheduledTo) return;
    this.scheduleSpan(this.scheduledTo, toBeat);
    this.scheduledTo = toBeat;
  }

  // Schedules every note that starts in [from, to) beats. Used live and for offline renders.
  scheduleSpan(from: number, to: number, only?: Set<string>) {
    const p = this.project;
    // Quantized clip launches happen on bar lines.
    const bar = this.bar, nextBar = Math.ceil(from / bar - 1e-9) * bar;
    if (nextBar < to) {
      for (const [id, s] of this.slots) {
        if (s.queued !== null) {
          if (s.enterAt !== undefined) {
            if (nextBar < s.enterAt) continue;
            const gain = this.channels.get(id)?.input.gain;
            gain?.setValueAtTime(0.1, this.timeOf(nextBar));
            gain?.linearRampToValueAtTime(1, this.timeOf(nextBar + bar));
            s.enterAt = undefined;
          }
          s.playing = s.queued === -1 ? null : s.queued;
          s.queued = null;
          s.startBeat = nextBar;
          this.cut(this.timeOf(nextBar), id);
        }
      }
    }

    if (this.mode === "arrange" && this.loop) {
      const [ls, le] = this.loop;
      if (from < le && to > le) {
        this.scheduleSpan(from, le, only);
        // Jump: rebase so the transport continues at the loop start.
        const t = this.timeOf(le);
        this.startBeat = ls;
        this.startTime = t;
        this.wrapFrom = le;
        this.scheduledTo = ls;
        this.anchored.clear();
        this.fresh = true;
        this.scheduleSpan(ls, ls + (to - le), only);
        this.scheduledTo = ls + (to - le);
        return;
      }
    }

    if (this.mode === "arrange" && p.tempo?.length) this.followTempo(from, to);

    for (const t of p.tracks) {
      if (only && !only.has(t.id)) continue;
      const ch = this.channels.get(t.id);
      if (!ch) continue;
      if (this.mode === "arrange") {
        if (t.auto?.length) this.automate(ch, from, to);
        for (const pl of t.lane) {
          const clip = clipOf(t, pl.clip), origin = pl.start - (pl.off ?? 0);
          if (clip?.audio) this.clipAudio(ch, clip, origin, pl.start, pl.start + pl.len, from, to);
          else if (clip) this.clipNotes(ch, clip, origin, pl.start, pl.start + pl.len, from, to);
        }
      } else {
        const s = this.slots.get(t.id);
        const clip = s && s.playing !== null ? t.slots[s.playing] : null;
        if (clip?.audio && s) this.clipAudio(ch, clip, s.startBeat, s.startBeat, Infinity, from, to);
        else if (clip && s) this.clipNotes(ch, clip, s.startBeat, Math.max(s.startBeat, from), Infinity, from, to);
      }
      const pat = this.patterns.get(t.id);
      if (pat && (this.mode === "session" || t.lane.length === 0)) this.patternNotes(ch, pat, from, to);
    }
    this.fresh = false;
    if (this.metronome || from < this.countIn) {
      const until = this.metronome ? to : Math.min(to, this.countIn);
      for (const c of clicks(this.mode === "arrange" ? p : { sig: p.sig }, from, until)) this.click(this.timeOf(c.beat), c.level);
    }
    if (this.clockOut) {
      // MIDI clock is 24 pulses per quarter note.
      for (let k = Math.ceil(this.clockScheduled * 24 - 1e-9); k / 24 < to; k++) this.clockOut(this.timeOf(k / 24));
      this.clockScheduled = to;
    }
  }

  // Echoes and pulses in time with the song move with its tempo.
  private followTempo(from: number, to: number) {
    const time = this.time;
    for (const b of [from, ...time.bends(from, to)]) {
      const bpm = time.bpm(b);
      if (Math.abs(bpm - this.fxBpm) < 0.01) continue;
      this.fxBpm = bpm;
      const at = Math.max(0, this.timeOf(b));
      for (const ch of this.channels.values()) for (const f of ch.fx) f.tempo?.(bpm, at);
      this.returnB.fx.tempo?.(bpm, at);
    }
  }

  private play1(ch: Channel, at: number, n: { d: number; p: number; v: number }, params: Record<string, number | string> | undefined = this.noteParams(ch, at)) {
    const time = this.timeOf(at);
    this.trigger(ch, { time, pitch: n.p, vel: n.v, dur: this.timeOf(at + n.d) - time, params });
  }

  private clipNotes(ch: Channel, clip: Clip, origin: number, playFrom: number, playTo: number, from: number, to: number) {
    const a = Math.max(from, playFrom), b = Math.min(to, playTo);
    if (b <= a || clip.len <= 0) return;
    const firstLoop = Math.floor((a - origin) / clip.len), late = this.project.swing * 0.125;
    const devices = active(ch.track.noteFx), raw = devices.length ? clip.notes.filter((n) => n.t < clip.len) : clip.notes;
    for (let k = firstLoop; origin + k * clip.len < b; k++) {
      const base = origin + k * clip.len;
      const notes = devices.length ? runNoteFx(devices, this.project.key, raw, Math.max(0, a - base - late), Math.min(clip.len, b - base)) : raw;
      for (const n of notes) {
        let at = base + n.t;
        if (late && Math.abs(((n.t * 4) % 2) - 1) < 0.01) at += late;
        if (at >= a && at < b && at < playTo) this.play1(ch, at, n);
      }
    }
  }

  // Starts recorded audio where a clip begins in this span, or partway in after a jump.
  private clipAudio(ch: Channel, clip: Clip, origin: number, playFrom: number, playTo: number, from: number, to: number) {
    const a = clip.audio!, time = this.time, level = dbToGain(a.gain);
    if (this.mode === "arrange" && this.loop && from < this.loop[1]) playTo = Math.min(playTo, this.loop[1]);
    for (let k = Math.max(0, Math.floor((from - origin) / clip.len)); origin + k * clip.len < Math.min(to, playTo); k++) {
      const base = origin + k * clip.len;
      const start = Math.max(base, playFrom), end = Math.min(base + clip.len, playTo);
      if (end <= from) continue;
      const begin = this.timeOf(start), len = this.timeOf(end) - begin;
      for (const part of partsOf(a, clip.len)) {
        const first = Math.max(start, base + part.from), last = Math.min(end, base + part.to);
        const at = first < from && this.fresh ? from : first;
        if (at < from || at >= to || last - at < 1e-6) continue;
        const got = this.clipBuffer?.(part, base, time, this.project.key);
        if (!got) continue;
        // Where two takes meet, both sound for a moment and cross over.
        const pre = at === first && first > start + 1e-6 ? SEAM : 0, post = last < end - 1e-6 ? SEAM : 0;
        const open = this.timeOf(at) - pre, stop = this.timeOf(last) + post, read = got.read(at - base) - pre * got.rate;
        const wait = Math.max(0, -read / got.rate); // the recording starts after the clip does
        const t0 = open + wait, offset = Math.max(0, read);
        if (offset >= got.buffer.duration || t0 >= stop) continue;
        const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(), g = gain.gain;
        src.buffer = got.buffer;
        src.playbackRate.value = got.rate;
        src.connect(gain).connect(ch.input);
        const val = (t: number) => level * fadeAt(a, t - begin, len);
        const up = Math.min(stop, t0 + (pre && !wait ? 2 * SEAM : EDGE)), down = Math.max(up, stop - (post ? 2 * SEAM : EDGE));
        g.setValueAtTime(0, t0);
        g.linearRampToValueAtTime(val(up), up);
        // The corners of the fades.
        for (const c of [begin + a.fadeIn, begin + len - a.fadeOut].sort((x, y) => x - y)) if (c > up && c < down) g.linearRampToValueAtTime(val(c), c);
        if (down > up) g.linearRampToValueAtTime(val(down), down);
        g.linearRampToValueAtTime(0, stop);
        src.start(t0, offset);
        src.stop(stop + 0.01);
        const voice: Voice = { src, gain, track: ch.track.id, end: stop };
        this.voices.add(voice);
        src.onended = () => { gain.disconnect(); this.voices.delete(voice); };
      }
    }
  }

  private patternNotes(ch: Channel, pat: Pattern<Value>, from: number, to: number) {
    from = Math.max(0, from);
    if (to <= from) return;
    // One cycle is one bar. Note effects also need the notes that are still held from before.
    const bar = this.bar, devices = active(ch.track.noteFx), notes: FxNote[] = [];
    let evs;
    try { evs = pat.onsets(devices.length ? Math.max(0, from / bar - 2) : from / bar, to / bar); } catch { return; }
    for (const ev of evs) {
      const v = ev.v;
      const inst = ch.track.instrument;
      let pitch: number;
      if (inst.type === "drums" && v.s !== undefined) {
        const [name] = String(v.s).split(":");
        const pad = Drums.padFor(name);
        if (pad < 0) continue;
        pitch = 36 + pad;
      } else if (v.note !== undefined) pitch = parseNote(v.note as string);
      else if (v.n !== undefined) pitch = 60 + Number(v.n);
      else if (v.s !== undefined && inst.type === "drums") continue;
      else if (v.s !== undefined) { pitch = parseNote(String(v.s)); if (isNaN(pitch)) continue; }
      else continue;
      notes.push({ t: ev.b * bar, d: (ev.e - ev.b) * bar * Number(v.legato ?? 1), p: pitch, v: Number(v.velocity ?? 0.8), params: v as FxNote["params"] });
    }
    for (const n of devices.length ? runNoteFx(devices, this.project.key, notes, from, to) : notes) this.play1(ch, n.t, n, { ...n.params, ...this.noteParams(ch, n.t) });
  }

  // Synth settings that automation sets per note (they are fixed for the length of a note).
  private noteParams(ch: Channel, beat: number): Record<string, number> | undefined {
    if (this.mode !== "arrange" || !ch.track.auto) return undefined;
    const c = laneOf(ch.track.auto, "cutoff"), r = laneOf(ch.track.auto, "res");
    if (!c && !r) return undefined;
    const out: Record<string, number> = {};
    if (c) out.cutoff = valueAt(c.points, beat);
    if (r) out.resonance = valueAt(r.points, beat);
    return out;
  }

  // Writes automation ramps for one channel across [from, to) beats, in 1/8 beat steps.
  private automate(ch: Channel, from: number, to: number) {
    const lanes = ch.track.auto!;
    const first = !this.anchored.has(ch.track.id);
    this.anchored.add(ch.track.id);
    const write = (param: AudioParam, f: (beat: number) => number) => {
      if (first) {
        param.cancelScheduledValues(this.timeOf(from));
        param.setValueAtTime(f(from), Math.max(0, this.timeOf(from)));
      }
      // Quarter-beat steps, skipping flat stretches.
      let last = NaN;
      for (let b = Math.floor(from * 4) / 4 + 0.25; b < to; b += 0.25) {
        const v = f(b);
        if (v !== last) param.linearRampToValueAtTime(v, this.timeOf(b));
        last = v;
      }
      param.linearRampToValueAtTime(f(to), this.timeOf(to));
    };
    for (const lane of lanes) {
      if (!lane.points.length) continue;
      const at = (b: number) => valueAt(lane.points, b);
      switch (lane.target) {
        case "vol": write(ch.auto.gain, (b) => dbToGain(at(b))); break;
        case "filter":
          write(ch.lp.frequency, (b) => filterFreqs(at(b)).lp);
          write(ch.hp.frequency, (b) => filterFreqs(at(b)).hp);
          break;
        case "pan": write(ch.pan.pan, at); break;
        case "sendA": write(ch.sendA.gain, at); break;
        case "sendB": write(ch.sendB.gain, at); break;
        case "cutoff": case "res": break; // applied per note
        default: {
          const [, id, key] = lane.target.split(":");
          const map = ch.fx.find((f) => f.id === id)?.at?.[key];
          map?.(at(from)).forEach(([param], i) => write(param, (b) => map(at(b))[i][1]));
        }
      }
    }
  }

  trigger(ch: Channel, t: Trigger) {
    const ins = ch.track.instrument;
    if (ins.type === "midi") this.midiOut?.(ins.params.port, ins.params.channel, t.pitch, t.vel, t.time, t.dur);
    else ch.inst?.play(t);
    this.onNote?.(ch.track.id, t.pitch, t.time, t.vel, Math.min(t.dur, 30));
  }

  // Play a note now, for keyboards, pads and MIDI input.
  audition(trackId: string, pitch: number, vel = 0.8, dur = 0.4) {
    const ch = this.wake(trackId);
    if (!ch) return;
    const now = this.ctx.currentTime + 0.005;
    for (const [p, later] of mapPitch(active(ch.track.noteFx), this.project.key, pitch)) this.trigger(ch, { time: now + later * this.spb, pitch: p, vel, dur });
  }

  private wake(trackId: string) {
    const ch = this.channels.get(trackId), ctx = this.ctx as AudioContext;
    if (ch && ctx.state === "suspended") ctx.resume?.();
    return ch;
  }

  // Held notes from keyboards: start now, end on noteOff with the instrument's release.
  noteOn(trackId: string, pitch: number, vel = 0.8) {
    const ch = this.wake(trackId);
    if (!ch) return;
    const devices = active(ch.track.noteFx), arp = devices.findIndex((f) => f.type === "arp");
    if (arp >= 0) return this.holdArp(ch, pitch, vel);
    const ins = ch.track.instrument, holds = ins.type === "synth" || ins.type === "sampler" || ins.type === "plugin";
    const now = this.ctx.currentTime + 0.003, notes = mapPitch(devices, this.project.key, pitch);
    this.keys.set(trackId + pitch, notes.map(([p]) => p));
    for (const [p, later] of notes) this.trigger(ch, { time: now + later * this.spb, pitch: p, vel, dur: holds ? HELD : ins.type === "midi" ? 0.3 : 0.5 });
  }

  noteOff(trackId: string, pitch: number) {
    const arp = this.arps.get(trackId), ch = this.channels.get(trackId);
    if (arp?.down.delete(pitch)) {
      const latched = active(ch?.track.noteFx).find((f) => f.type === "arp")?.p.hold;
      if (!latched) arp.held = arp.held.filter((n) => arp.down.has(n.p));
      if (!arp.held.length) { this.arps.delete(trackId); if (!this.playing) this.stopTimer(); }
      return;
    }
    for (const p of this.keys.get(trackId + pitch) ?? [pitch]) ch?.inst?.release?.(p, this.ctx.currentTime + 0.003);
    this.keys.delete(trackId + pitch);
  }

  private holdArp(ch: Channel, pitch: number, vel: number) {
    const now = this.ctx.currentTime + 0.01;
    let a = this.arps.get(ch.track.id);
    if (!a) {
      this.arps.set(ch.track.id, (a = { held: [], down: new Set(), next: now, idx: 0 }));
      const rate = active(ch.track.noteFx).find((f) => f.type === "arp")!.p.rate;
      // While the song plays, the pattern sits on its grid.
      if (this.playing) a.next = this.timeOf(Math.ceil(this.beatAt(now) / rate - 1e-3) * rate);
    }
    // With hold on, the first key after letting go starts a new chord.
    if (!a.down.size) { a.held = []; a.idx = 0; }
    a.down.add(pitch);
    a.held = [...a.held.filter((n) => n.p !== pitch), { t: a.held.length ? Math.max(...a.held.map((n) => n.t)) + 1 : 0, d: HELD, p: pitch, v: vel }];
    this.startTimer();
  }

  private playArps() {
    const until = this.ctx.currentTime + 0.06, key = this.project.key;
    for (const [id, a] of this.arps) {
      const ch = this.channels.get(id), devices = active(ch?.track.noteFx), i = devices.findIndex((f) => f.type === "arp");
      if (!ch || i < 0) { this.arps.delete(id); continue; }
      const f = devices[i], held = a.held.flatMap((n) => mapPitch(devices.slice(0, i), key, n.p).map(([p]) => ({ ...n, p })));
      a.next = Math.max(a.next, this.ctx.currentTime);
      while (a.next < until) {
        const spb = this.spb;
        for (const n of arpStep(f.p, held, a.idx, a.idx + Math.floor(a.next * 97))) for (const [p, later] of mapPitch(devices.slice(i + 1), key, n.p))
          this.trigger(ch, { time: a.next + later * spb, pitch: p, vel: n.v, dur: f.p.rate * f.p.gate * spb });
        a.idx++;
        a.next += f.p.rate * spb;
        if (this.playing) a.next = this.timeOf(Math.round(this.beatAt(a.next) / f.p.rate) * f.p.rate);
      }
    }
  }

  private click(time: number, level: 0 | 1 | 2) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = [1320, 1480, 1760][level];
    g.gain.setValueAtTime(0.25, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
    o.connect(g).connect(this.ctx.destination);
    o.start(time); o.stop(time + 0.05);
  }
}
