import { filterFreqs, laneOf, valueAt } from "./automation.ts";
import { compDelay, FX_DEFAULTS, createFx, type FxNode } from "./fx.ts";
import { Drums, HELD, Sampler, Synth, type Instrument as Inst, type Trigger } from "./instruments.ts";
import { clipOf, groupIds, type ClipAudio, type GroupId, type Clip, type Project, type Track } from "./project.ts";
import { fadeAt, readAt } from "./clip-audio.ts";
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
  // Hands over the buffer for an audio clip. Set by the app, which owns the samples.
  clipBuffer: ((a: ClipAudio, p: Project) => { buffer: AudioBuffer; ready: boolean } | null) | null = null;
  countIn = -Infinity; // the click sounds on its own before this beat
  private trackDelay = 0;
  private voices = new Set<Voice>();
  private fresh = true; // the next span may start in the middle of an audio clip
  private links: [AudioNode, AudioNode][] = [];
  private timer: Worker | null = null;
  private clockScheduled = 0;
  private anchored = new Set<string>();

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

  get bpm() { return this.project.bpm; }
  get automating() { return this.playing && this.mode === "arrange"; }
  get spb() { return 60 / this.project.bpm; }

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
    const late = (ch: Channel) => ch.fx.reduce((sum, f) => sum + (f.late ?? 0), 0);
    this.trackDelay = Math.max(0, ...[...this.channels.values()].map(late));
    for (const ch of this.channels.values()) ch.wait.delayTime.value = this.trackDelay - late(ch);
  }

  // Seconds from the time a note is scheduled to the time it leaves the master.
  get delay() { return this.trackDelay + 2 * compDelay(this.ctx); } // the glue compressor and the limiter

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
    const fx = track.fx.filter((f) => f.on).map((f) => createFx(ctx, f, this.project.bpm));
    const wait = ctx.createDelay(0.2);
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
    live.forEach((f, i) => ch.fx[i].set(f.p, this.project.bpm));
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
    this.returnA.fx.set({ ...RETURN_A, ...p.returns?.a }, p.bpm);
    this.returnB.fx.set({ ...RETURN_B, ...p.returns?.b }, p.bpm);
  }

  // ---------- transport ----------

  get beat(): number {
    if (!this.playing) return this.startBeat;
    const b = this.startBeat + (this.ctx.currentTime - this.startTime) / this.spb;
    if (this.loop && this.mode === "arrange") {
      const [s, e] = this.loop;
      if (b >= e) return s + ((b - s) % (e - s));
    }
    return b;
  }

  timeOf(beat: number) { return this.startTime + (beat - this.startBeat) * this.spb; }

  play(fromBeat = this.startBeat, at?: number) {
    if (this.playing) return;
    const ctx = this.ctx as AudioContext;
    if (ctx.state === "suspended") ctx.resume?.();
    this.playing = true;
    this.startBeat = fromBeat;
    this.startTime = at ?? this.ctx.currentTime + 0.06;
    this.scheduledTo = fromBeat;
    this.clockScheduled = fromBeat;
    this.anchored.clear();
    this.fresh = true;
    for (const s of this.slots.values()) {
      if (s.queued !== null) {
        s.playing = s.queued === -1 ? null : s.queued;
        s.queued = null;
        s.enterAt = undefined;
      }
      if (this.mode === "session") s.startBeat = Math.floor(fromBeat / 4) * 4;
    }
    this.startTimer();
  }

  stop() {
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

  setTempo(bpm: number) {
    if (this.playing) {
      const b = this.beat;
      this.project.bpm = bpm;
      this.startBeat = b;
      this.startTime = this.ctx.currentTime;
      this.scheduledTo = Math.max(this.scheduledTo, b);
      this.resync();
    } else this.project.bpm = bpm;
    this.applyMix();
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
  private stopTimer() { this.timer?.postMessage(0); }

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
    if (!this.playing) return;
    const until = this.ctx.currentTime + LOOKAHEAD;
    const toBeat = this.startBeat + (until - this.startTime) / this.spb;
    if (toBeat <= this.scheduledTo) return;
    this.scheduleSpan(this.scheduledTo, toBeat);
    this.scheduledTo = toBeat;
  }

  // Schedules every note that starts in [from, to) beats. Used live and for offline renders.
  scheduleSpan(from: number, to: number, only?: Set<string>) {
    const p = this.project;
    // Quantized clip launches happen on bar lines.
    const nextBar = Math.ceil(from / 4 - 1e-9) * 4;
    if (nextBar < to) {
      for (const [id, s] of this.slots) {
        if (s.queued !== null) {
          if (s.enterAt !== undefined) {
            if (nextBar < s.enterAt) continue;
            const gain = this.channels.get(id)?.input.gain;
            gain?.setValueAtTime(0.1, this.timeOf(nextBar));
            gain?.linearRampToValueAtTime(1, this.timeOf(nextBar + 4));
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
        this.scheduledTo = ls;
        this.anchored.clear();
        this.fresh = true;
        this.scheduleSpan(ls, ls + (to - le), only);
        this.scheduledTo = ls + (to - le);
        return;
      }
    }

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
      for (let b = Math.ceil(from); b < (this.metronome ? to : Math.min(to, this.countIn)); b++) this.click(this.timeOf(b), b % 4 === 0);
    }
    if (this.clockOut) {
      // MIDI clock is 24 pulses per quarter note.
      for (let k = Math.ceil(this.clockScheduled * 24 - 1e-9); k / 24 < to; k++) this.clockOut(this.timeOf(k / 24));
      this.clockScheduled = to;
    }
  }

  private clipNotes(ch: Channel, clip: Clip, origin: number, playFrom: number, playTo: number, from: number, to: number) {
    const a = Math.max(from, playFrom), b = Math.min(to, playTo);
    if (b <= a || clip.len <= 0) return;
    const firstLoop = Math.floor((a - origin) / clip.len);
    const swing = this.project.swing;
    for (let k = firstLoop; origin + k * clip.len < b; k++) {
      const base = origin + k * clip.len;
      for (const n of clip.notes) {
        let at = base + n.t;
        if (swing && Math.abs(((n.t * 4) % 2) - 1) < 0.01) at += swing * 0.125;
        if (at >= a && at < b && at < playTo) this.trigger(ch, { time: this.timeOf(at), pitch: n.p, vel: n.v, dur: n.d * this.spb, params: this.noteParams(ch, at) });
      }
    }
  }

  // Starts recorded audio where a clip begins in this span, or partway in after a jump.
  private clipAudio(ch: Channel, clip: Clip, origin: number, playFrom: number, playTo: number, from: number, to: number) {
    const a = clip.audio!, spb = this.spb;
    if (this.mode === "arrange" && this.loop && from < this.loop[1]) playTo = Math.min(playTo, this.loop[1]);
    for (let k = Math.max(0, Math.floor((from - origin) / clip.len)); origin + k * clip.len < Math.min(to, playTo); k++) {
      const base = origin + k * clip.len;
      const start = Math.max(base, playFrom), end = Math.min(base + clip.len, playTo);
      const at = start < from && this.fresh ? from : start;
      if (at < from || at >= to || end - at < 1e-6) continue;
      const got = this.clipBuffer?.(a, this.project);
      if (!got) continue;
      const into = (at - start) * spb, len = (end - start) * spb, r = readAt(a, this.bpm, (at - base) * spb, got.ready);
      const late = Math.max(0, -r.at / r.rate); // the recording starts after the clip does
      const time = this.timeOf(at) + late, stop = this.timeOf(end), offset = Math.max(0, r.at);
      if (offset >= got.buffer.duration || time >= stop) continue;
      const src = this.ctx.createBufferSource(), gain = this.ctx.createGain(), level = dbToGain(a.gain), g = gain.gain;
      src.buffer = got.buffer;
      src.playbackRate.value = r.rate;
      src.connect(gain).connect(ch.input);
      const now = into + late, val = (s: number) => level * fadeAt(a, s, len);
      g.setValueAtTime(0, time);
      g.linearRampToValueAtTime(val(now + EDGE), time + EDGE);
      if (now + EDGE < a.fadeIn) g.linearRampToValueAtTime(val(a.fadeIn), time + a.fadeIn - now);
      const out = Math.max(EDGE, Math.min(a.fadeOut, len));
      const outAt = Math.max(time + EDGE, stop - out);
      g.setValueAtTime(val(now + (outAt - time)), outAt);
      g.linearRampToValueAtTime(0, stop);
      src.start(time, offset);
      src.stop(stop + 0.01);
      const voice: Voice = { src, gain, track: ch.track.id, end: stop };
      this.voices.add(voice);
      src.onended = () => { gain.disconnect(); this.voices.delete(voice); };
    }
  }

  private patternNotes(ch: Channel, pat: Pattern<Value>, from: number, to: number) {
    from = Math.max(0, from);
    if (to <= from) return;
    let evs;
    try { evs = pat.onsets(from / 4, to / 4); } catch { return; }
    for (const ev of evs) {
      const v = ev.v;
      const time = this.timeOf(ev.b * 4);
      const dur = (ev.e - ev.b) * 4 * this.spb * Number(v.legato ?? 1);
      const vel = Number(v.velocity ?? 0.8);
      const inst = ch.track.instrument;
      let pitch: number;
      if (inst.type === "drums" && v.s !== undefined) {
        const [name, idx] = String(v.s).split(":");
        const pad = Drums.padFor(name);
        if (pad < 0) continue;
        pitch = 36 + pad + (idx ? 0 : 0);
      } else if (v.note !== undefined) pitch = parseNote(v.note as string);
      else if (v.n !== undefined) pitch = 60 + Number(v.n);
      else if (v.s !== undefined && inst.type === "drums") continue;
      else if (v.s !== undefined) { pitch = parseNote(String(v.s)); if (isNaN(pitch)) continue; }
      else continue;
      const auto = this.noteParams(ch, ev.b * 4);
      this.trigger(ch, { time, pitch, vel, dur, params: auto ? { ...v, ...auto } : v });
    }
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
    const ch = this.channels.get(trackId);
    if (!ch) return;
    const ctx = this.ctx as AudioContext;
    if (ctx.state === "suspended") ctx.resume?.();
    this.trigger(ch, { time: this.ctx.currentTime + 0.005, pitch, vel, dur });
  }

  // Held notes from keyboards: start now, end on noteOff with the instrument's release.
  noteOn(trackId: string, pitch: number, vel = 0.8) {
    const ch = this.channels.get(trackId);
    if (!ch) return;
    const ctx = this.ctx as AudioContext;
    if (ctx.state === "suspended") ctx.resume?.();
    const ins = ch.track.instrument;
    const holds = ins.type === "synth" || ins.type === "sampler";
    this.trigger(ch, { time: this.ctx.currentTime + 0.003, pitch, vel, dur: holds ? HELD : ins.type === "midi" ? 0.3 : 0.5 });
  }

  noteOff(trackId: string, pitch: number) {
    this.channels.get(trackId)?.inst?.release?.(pitch, this.ctx.currentTime + 0.003);
  }

  private click(time: number, accent: boolean) {
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = accent ? 1760 : 1320;
    g.gain.setValueAtTime(0.25, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.04);
    o.connect(g).connect(this.ctx.destination);
    o.start(time); o.stop(time + 0.05);
  }
}
