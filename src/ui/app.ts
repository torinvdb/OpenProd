import { Engine } from "../core/engine.ts";
import { Drums, Sampler } from "../core/instruments.ts";
import { demoProject, type Project, type Track } from "../core/project.ts";
import { compile } from "../pattern/live.ts";
import { Midi } from "../io/midi.ts";
import { library } from "../dj/library.ts";
import { loadSample } from "../sounds/library.ts";

export type View = "session" | "arrange" | "code" | "dj" | "master" | "mix";

const SAVE_KEY = "openprod-project";

class App {
  ctx!: AudioContext;
  engine!: Engine;
  project: Project = demoProject();
  midi = new Midi();
  view: View = "session";
  detail: "clip" | "device" = "clip";
  selTrack = "";
  selClip: string | null = null;
  selPad = 0;
  samples = new Map<string, AudioBuffer>();
  octave = 4;
  onMidiNote: ((pitch: number, vel: number, on: boolean) => void) | null = null;
  onMidiCC: ((cc: number, v: number) => void) | null = null;
  codeErrors = new Map<string, string>();
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private renderers = new Set<() => void>();
  private saveTimer = 0;

  async boot() {
    this.ctx = new AudioContext({ latencyHint: "interactive" });
    await this.ctx.audioWorklet.addModule("./deck-processor.js");
    this.engine = new Engine(this.ctx);
    const saved = localStorage.getItem(SAVE_KEY);
    if (saved) try { this.project = JSON.parse(saved); } catch { /* fall back to the demo */ }
    this.engine.load(this.project);
    this.selTrack = this.project.tracks[0]?.id ?? "";
    this.compileAll();
    await this.restoreSamples();
    this.engine.midiOut = (port, ch, pitch, vel, time, dur) => this.midi.noteOut(this.ctx, port, ch, pitch, vel, time, dur);
    this.engine.clockOut = (time) => this.midi.clockOut(this.ctx, time);
    this.midi.onNote = (pitch, vel, on) => this.onMidiNote?.(pitch, vel, on);
    this.midi.onCC = (cc, v) => this.onMidiCC?.(cc, v);
    this.midi.onClock = (bpm) => { if (Math.abs(bpm - this.project.bpm) > 0.2) { this.engine.setTempo(bpm); this.render(); } };
    this.midi.onTransport = (m) => { if (m === "start") this.play(0); else if (m === "continue") this.play(); else this.stop(); };
  }

  on(f: () => void) { this.renderers.add(f); return () => this.renderers.delete(f); }
  render() { for (const r of this.renderers) r(); }

  get track(): Track | undefined { return this.project.tracks.find((t) => t.id === this.selTrack); }

  // Call before a change that should be undoable.
  checkpoint() {
    this.undoStack.push(JSON.stringify(this.project));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  // Call after any change to the project.
  changed(opts: { rebuild?: Track | true; mix?: boolean; render?: boolean } = {}) {
    if (opts.rebuild === true) { this.engine.load(this.project); this.attachSamples(); }
    else if (opts.rebuild) { this.engine.rebuildTrack(opts.rebuild); this.attachSamples(); }
    if (opts.mix) this.engine.applyMix();
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), 400);
    if (opts.render !== false) this.render();
  }

  undo() { this.swap(this.undoStack, this.redoStack); }
  redo() { this.swap(this.redoStack, this.undoStack); }
  private swap(from: string[], to: string[]) {
    const s = from.pop();
    if (!s) return;
    to.push(JSON.stringify(this.project));
    this.setProject(JSON.parse(s), false);
  }

  setProject(p: Project, resetUndo = true) {
    if (resetUndo) { this.undoStack = []; this.redoStack = []; }
    this.stop();
    this.project = p;
    this.engine.load(p);
    this.attachSamples();
    this.ensureSamples().then(() => this.render());
    if (!p.tracks.some((t) => t.id === this.selTrack)) this.selTrack = p.tracks[0]?.id ?? "";
    this.compileAll();
    this.changed();
  }

  save() { try { localStorage.setItem(SAVE_KEY, JSON.stringify(this.project)); } catch { /* storage full */ } }

  // ---------- transport ----------
  play(from?: number) {
    this.engine.play(from);
    if (this.midi.clockOutputs.size) this.midi.transportOut("start");
    this.render();
  }
  stop() {
    if (!this.engine) return;
    this.engine.stop();
    if (this.midi.clockOutputs.size) this.midi.transportOut("stop");
    this.render();
  }
  toggle() { this.engine.playing ? this.stop() : this.play(); }

  // ---------- live code ----------
  compile(track: Track) {
    if (track.code === undefined) return;
    const r = compile(track.code);
    if (r.error) this.codeErrors.set(track.id, r.error);
    else if (r.pattern) { this.codeErrors.delete(track.id); this.engine.patterns.set(track.id, r.pattern); }
  }
  compileAll() {
    this.engine.patterns.clear();
    for (const t of this.project.tracks) this.compile(t);
  }

  // ---------- samples ----------
  async addSample(file: Blob, id: string) {
    const buf = await this.ctx.decodeAudioData(await file.arrayBuffer());
    this.samples.set(id, buf);
    await library.putAudio(`sample:${id}`, file);
    this.attachSamples();
    return buf;
  }
  // Every sample id the project uses.
  sampleIds() {
    const ids = new Set<string>();
    for (const t of this.project.tracks) {
      const i = t.instrument;
      if (i.type === "drums") for (const p of i.params.pads) if (p.sample) ids.add(p.sample);
      if (i.type === "sampler") {
        if (i.params.sample) ids.add(i.params.sample);
        for (const z of i.params.zones ?? []) ids.add(z.s);
      }
    }
    return ids;
  }

  // Loads samples that are not in memory yet: generated, cached, or downloaded from a library.
  async ensureSamples(ids: Iterable<string> = this.sampleIds(), onProgress?: (done: number, total: number) => void) {
    const need = [...ids].filter((id) => !this.samples.has(id));
    let done = 0, failed = 0;
    const queue = [...need];
    const worker = async () => {
      for (let id = queue.shift(); id; id = queue.shift()) {
        const b = await loadSample(this.ctx, id);
        if (b) this.samples.set(id, b); else failed++;
        onProgress?.(++done, need.length);
      }
    };
    await Promise.all(Array.from({ length: Math.min(6, need.length) }, worker));
    this.attachSamples();
    return { loaded: need.length - failed, failed };
  }
  private async restoreSamples() { await this.ensureSamples(); }

  attachSamples(engine = this.engine) {
    for (const t of this.project.tracks) {
      const ch = engine.channels.get(t.id);
      if (!ch) continue;
      const i = t.instrument;
      if (i.type === "drums" && ch.inst instanceof Drums) {
        ch.inst.samples.clear();
        i.params.pads.forEach((p, n) => { const b = p.sample && this.samples.get(p.sample); if (b) (ch.inst as Drums).samples.set(n, b); });
      }
      if (i.type === "sampler" && ch.inst instanceof Sampler) {
        ch.inst.buffer = (i.params.sample && this.samples.get(i.params.sample)) || null;
        ch.inst.zones = (i.params.zones ?? []).flatMap((z) => { const buf = this.samples.get(z.s); return buf ? [{ z, buf }] : []; });
      }
    }
  }

  // ---------- offline render ----------
  arrangementBeats() {
    let end = 0;
    for (const t of this.project.tracks) for (const pl of t.lane) end = Math.max(end, pl.start + pl.len);
    return end || this.project.arrangeLen * 4;
  }

  async render_offline(opts: { only?: Set<string>; beats?: number; tail?: number } = {}): Promise<AudioBuffer> {
    const beats = opts.beats ?? this.arrangementBeats();
    const sec = (beats * 60) / this.project.bpm + (opts.tail ?? 2);
    const sr = this.ctx.sampleRate;
    const off = new OfflineAudioContext(2, Math.ceil(sec * sr), sr);
    const eng = new Engine(off);
    eng.load(JSON.parse(JSON.stringify(this.project)));
    this.attachSamples(eng);
    eng.mode = "arrange";
    for (const [id, p] of this.engine.patterns) eng.patterns.set(id, p);
    eng.startTime = 0.02;
    eng.startBeat = 0;
    eng.playing = true; // so automation is written like during playback
    // Schedule in chunks while rendering: long automation timelines are slow to build up front.
    const CHUNK = 16;
    eng.scheduleSpan(0, Math.min(CHUNK, beats), opts.only);
    const q = 128 / sr;
    for (let b = CHUNK; b < beats; b += CHUNK) {
      const at = Math.floor(Math.max(0, eng.timeOf(b) - 0.25) / q) * q;
      off.suspend(at).then(() => { eng.scheduleSpan(b, Math.min(b + CHUNK, beats), opts.only); off.resume(); });
    }
    const out = await off.startRendering();
    eng.playing = false;
    return out;
  }
}

export const app = new App();
