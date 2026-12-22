import { lastSong, saveError, writeSong } from "../io/songs.ts";
import { renders, scoreInfo } from "../io/render-info.ts";
import { Engine } from "../core/engine.ts";
import { Drums, Sampler } from "../core/instruments.ts";
import { clipsOf, demoProject, findClip, type Clip, type Project, type Track } from "../core/project.ts";
import { compile } from "../pattern/live.ts";
import { Midi } from "../io/midi.ts";
import { library } from "../dj/library.ts";
import { loadSample } from "../sounds/library.ts";
import { ClipCache } from "../core/clip-cache.ts";
import { keepVersion } from "../io/history.ts";

export type View = "session" | "arrange" | "code" | "dj" | "master" | "mix" | "sound";


// Note edits can be undone in place without stopping a running loop.
type Change = string | { id: string; notes: Clip["notes"] };

class App {
  ctx!: AudioContext;
  engine!: Engine;
  project: Project = demoProject();
  midi = new Midi();
  view: View = "session";
  detail: "clip" | "device" = "device";
  selTrack = "";
  selClip: string | null = null;
  selPad = 0;
  samples = new Map<string, AudioBuffer>();
  clips = new ClipCache((id) => this.samples.get(id));
  octave = 4;
  onMidiNote: ((pitch: number, vel: number, on: boolean) => void) | null = null;
  onMidiCC: ((cc: number, v: number) => void) | null = null;
  codeErrors = new Map<string, string>();
  private undoStack: Change[] = [];
  private redoStack: Change[] = [];
  private renderers = new Set<() => void>();
  private saveTimer = 0;

  songId?: string;
  opened = 0; // counts songs opened, so the timeline knows when to zoom to fit
  status = "Unsaved";
  private mark(status: string) {
    this.status = status;
    document.querySelectorAll<HTMLElement>(".save-state").forEach(el => {
      el.classList.toggle("bad", status === "Save failed");
      el.textContent = status;
      el.title = status === "Save failed" ? saveError : status;
    });
  }

  rememberView() {
    if (this.songId) try { localStorage.setItem("openprod-view-" + this.songId, this.view); } catch { /* optional preference */ }
  }
  recallView() {
    if (this.project.generator) {
      this.engine.mode = this.project.generator.form === "Song" ? "arrange" : "session";
      if (this.engine.mode === "session") this.engine.launchScene(0);
    }
    const view = localStorage.getItem("openprod-view-" + this.songId) as View;
    if (["session", "arrange", "code", "mix", "dj", "master", "sound"].includes(view)) this.view = view;
  }

  async boot() {
    this.ctx = new AudioContext({ latencyHint: "interactive" });
    await Promise.all(["./deck-processor.js", "./fx-processor.js", "./recorder-processor.js"].map((m) => this.ctx.audioWorklet.addModule(m)));
    this.engine = new Engine(this.ctx);
    this.engine.clipBuffer = (a, p) => this.clips.get(a, p);
    // A stretched or tuned clip that finishes while the song plays drops in at the next moment.
    this.clips.onReady = () => { if (!this.clips.working) { this.engine.resync(); this.render(); } };
    try {
      const saved = lastSong();
      if (saved) {
        this.project = saved.project;
        this.songId = saved.id;
        this.mark(saved.manual ? "Saved" : "Autosaved");
      }
    } catch { this.mark("Save failed"); }
    window.addEventListener("pagehide", () => { if (this.status === "Edited") this.save(); });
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
  get canUndo() { return this.undoStack.length > 0; }

  checkpoint(clip?: Clip) {
    this.undoStack.push(clip ? { id: clip.id, notes: structuredClone(clip.notes) } : JSON.stringify(this.project));
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  // Call after any change to the project.
  changed(opts: { rebuild?: Track | true; mix?: boolean; render?: boolean; audio?: boolean } = {}) {
    if (opts.rebuild === true) { this.engine.load(this.project); this.attachSamples(); }
    else if (opts.rebuild) { this.engine.rebuildTrack(opts.rebuild); this.attachSamples(); }
    if (opts.mix) this.engine.applyMix();
    if (opts.audio) this.engine.resync();
    this.mark("Edited");
    clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => this.save(), 400);
    if (opts.render !== false) this.render();
  }

  undo() { this.swap(this.undoStack, this.redoStack); }
  redo() { this.swap(this.redoStack, this.undoStack); }
  private swap(from: Change[], to: Change[]) {
    const s = from.pop();
    if (!s) return;
    if (typeof s !== "string") {
      const clip = findClip(this.project, s.id)?.clip;
      if (!clip) return;
      to.push({ id: s.id, notes: structuredClone(clip.notes) });
      clip.notes = s.notes;
      this.changed();
      this.save();
      return;
    }
    to.push(JSON.stringify(this.project));
    this.setProject(JSON.parse(s), false);
  }

  setProject(p: Project, resetUndo = true, id?: string) {
    if (resetUndo) {
      this.opened++;
      if ((this.status === "Edited" || this.status === "Save failed") && !this.save()) throw new Error(saveError);
      this.songId = id;
      this.selClip = null;
      this.engine.loop = null;
    }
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

  save(manual = false, copyName?: string) {
    clearTimeout(this.saveTimer);
    try {
      const project = copyName ? { ...this.project, name: copyName } : this.project;
      this.songId = writeSong(project, copyName ? undefined : this.songId, manual);
      if (copyName) this.project.name = copyName;
      this.rememberView();
      void keepVersion(this.songId, project, manual);
      this.mark(manual ? "Saved" : "Autosaved");
      return true;
    } catch {
      this.mark("Save failed");
      return false;
    }
  }

  // ---------- transport ----------
  play(from?: number) {
    // Play always plays something: the timeline from the timeline, otherwise launched clips or the first scene.
    const eng = this.engine;
    if (from === undefined && !eng.playing) {
      if (this.view === "arrange" && this.project.tracks.some((t) => t.lane.length)) eng.mode = "arrange";
      else if (eng.mode === "session" && !eng.patterns.size && ![...eng.slots.values()].some((s) => s.playing !== null || (s.queued ?? -1) >= 0)) {
        const first = this.project.scenes.findIndex((_, i) => this.project.tracks.some((t) => t.slots[i]));
        if (first >= 0) eng.launchScene(first);
        else if (this.project.tracks.some((t) => t.lane.length)) eng.mode = "arrange";
      }
    }
    this.engine.play(from);
    if (this.midi.clockOutputs.size) this.midi.transportOut("start");
    this.render();
  }
  onStop: (() => void) | null = null; // a recording in progress ends with the transport
  stop() {
    if (!this.engine) return;
    this.onStop?.();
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
    await library.putSamples(new Map([[id, file]]));
    this.samples.set(id, buf);
    this.attachSamples();
    return buf;
  }
  // Every sample id the project uses.
  sampleIds() {
    const ids = new Set<string>();
    for (const t of this.project.tracks) {
      const i = t.instrument;
      for (const c of clipsOf(t)) if (c.audio) { ids.add(c.audio.s); for (const k of c.audio.takes ?? []) ids.add(k.s); }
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
    return Math.ceil(end) || this.project.arrangeLen * 4;
  }

  async render_offline(opts: { only?: Set<string>; beats?: number; tail?: number } = {}): Promise<AudioBuffer> {
    const beats = opts.beats ?? this.arrangementBeats();
    const sec = (beats * 60) / this.project.bpm + (opts.tail ?? 2);
    const sr = this.ctx.sampleRate;
    const pre = 0.1; // room to schedule bar 1 and for the delay of the effects, cut off at the end
    const off = new OfflineAudioContext(2, Math.ceil((sec + pre) * sr) + 1, sr);
    await off.audioWorklet.addModule("./fx-processor.js");
    const eng = new Engine(off);
    const snapshot: Project = JSON.parse(JSON.stringify(this.project));
    await this.clips.prepare(snapshot);
    eng.clipBuffer = (a, p) => this.clips.get(a, p);
    if (opts.only) {
      // A stem that ducks to another track still needs that track running, just not heard.
      const only = new Set(opts.only);
      for (const t of snapshot.tracks) if (only.has(t.id)) for (const f of t.fx) if (f.key && !only.has(f.key)) {
        const k = snapshot.tracks.find((x) => x.id === f.key);
        if (k) { k.mute = true; opts.only.has(k.id) || only.add(k.id); }
      }
      opts = { ...opts, only };
    }
    eng.load(snapshot);
    this.attachSamples(eng);
    eng.mode = "arrange";
    for (const [id, p] of this.engine.patterns) eng.patterns.set(id, p);
    eng.startTime = pre - eng.delay;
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
    const all = await off.startRendering();
    // Bar 1 is the first sample of every export, so stems line up in any other program.
    const out = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(sec * sr), sampleRate: sr });
    for (let c = 0; c < 2; c++) out.copyToChannel(all.getChannelData(c).subarray(Math.round(pre * sr)), c);
    if (!opts.only) renders.set(out, scoreInfo(snapshot, 0));
    eng.playing = false;
    return out;
  }
}

export const app = new App();
