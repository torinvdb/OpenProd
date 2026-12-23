import { allSaved, keepLast, lastSong, openBook, saved, saveError, writeSong } from "../io/songs.ts";
import { renders, scoreInfo } from "../io/render-info.ts";
import { Engine } from "../core/engine.ts";
import { Drums, Sampler } from "../core/instruments.ts";
import { clipsOf, demoProject, findClip, type Clip, type Project, type Track } from "../core/project.ts";
import { compile } from "../pattern/live.ts";
import { Midi } from "../io/midi.ts";
import { Outputs } from "../io/output.ts";
import { library } from "../dj/library.ts";
import { loadSample } from "../sounds/library.ts";
import { ClipCache } from "../core/clip-cache.ts";
import { barStart, timeMap } from "../core/time.ts";
import { PluginHost } from "../core/plugins.ts";
import { attachPlugins, keepPlugins, prunePlugins, trusted } from "./plugins.ts";
import { apply, type Op } from "../core/together.ts";
import { keepVersion } from "../io/history.ts";

export type View = "session" | "arrange" | "code" | "dj" | "master" | "mix" | "sound";


// Note edits can be undone in place without stopping a running loop.
type Change = { at: number } & ({ song: string } | { id: string; notes: Clip["notes"] });
const UNREAD = "openprod-unread-code";

class App {
  ctx!: AudioContext;
  engine!: Engine;
  out!: Outputs;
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
  private saves = 0;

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
    this.out = new Outputs(this.ctx, this.engine.master.out);
    await this.out.refresh();
    this.engine.clipBuffer = (part, base, time, key) => this.clips.get(part, base, time, key);
    // A stretched or tuned clip that finishes while the song plays drops in at the next moment.
    this.clips.onReady = () => { if (!this.clips.working) { this.engine.resync(); this.render(); } };
    try {
      await openBook();
      const last = lastSong();
      if (last) {
        this.project = last.project;
        this.songId = last.id;
        this.mark(last.manual ? "Saved" : "Autosaved");
      }
    } catch { this.mark("Save failed"); }
    window.addEventListener("pagehide", () => {
      if (this.status === "Edited") this.save();
      if (!allSaved()) keepLast(this.project, this.songId);
    });
    attachPlugins();
    this.engine.load(this.project);
    this.selTrack = this.project.tracks[0]?.id ?? "";
    this.compileAll();
    await this.restoreSamples();
    this.engine.midiOut = (port, ch, pitch, vel, time, dur) => this.midi.noteOut(this.ctx, port, ch, pitch, vel, time, dur);
    this.engine.clockOut = (time) => this.midi.clockOut(this.ctx, time);
    this.midi.onNote = (pitch, vel, on) => this.onMidiNote?.(pitch, vel, on);
    this.midi.onCC = (cc, v) => this.onMidiCC?.(cc, v);
    this.midi.onClock = (bpm) => { if (Math.abs(bpm - this.engine.bpm) > 0.2) { this.engine.setTempo(bpm); this.render(); } };
    this.midi.onTransport = (m) => { if (m === "start") this.play(0); else if (m === "continue") this.play(); else this.stop(); };
  }

  on(f: () => void) { this.renderers.add(f); return () => this.renderers.delete(f); }
  render() { for (const r of this.renderers) r(); }

  get track(): Track | undefined { return this.project.tracks.find((t) => t.id === this.selTrack); }

  // Call before a change that should be undoable.
  get canUndo() { return this.undoStack.length > 0; }

  checkpoint(clip?: Clip) {
    this.undoStack.push(clip && !this.shared ? { at: this.others.length, id: clip.id, notes: structuredClone(clip.notes) } : { at: this.others.length, song: JSON.stringify(this.project) });
    if (this.undoStack.length > 100) this.undoStack.shift();
    this.redoStack = [];
  }

  // ---------- others in the same song ----------
  shared = false;
  private others: Op[][] = []; // their edits since the song was shared
  share(on: boolean) { this.shared = on; this.others = []; this.undoStack = []; this.redoStack = []; }
  // Edits that arrived from someone else. Only what they touch is set up again, so the music keeps playing.
  absorb(ops: Op[]) {
    const p = this.project, names = new Set(ops.map((o) => o[1][0])), before = new Map(p.tracks.map((t) => [t.id, t.code]));
    const run = () => apply(p, ops);
    if (names.has("bpm") || names.has("tempo")) this.engine.retime(run); else run();
    this.others.push(ops);
    let all = names.has("groups") || names.has("sigs"), audio = names.has("key");
    const redo = new Set<string>(), tweak = new Set<string>();
    for (const [kind, path, value] of ops) {
      if (path[0] !== "tracks") continue;
      const id = String(path[1] ?? "").slice(1), part = path[2];
      if (path.length < 3) all = true;
      else if (part === "fx") { if (kind === "set" && path[4] === "p") tweak.add(id); else redo.add(id); }
      else if (part === "instrument") { if (kind !== "set" || path.length !== 5 || typeof value === "object" || path[4] === "sample") redo.add(id); }
      else if (part === "group") all = true;
      else if (part === "lane" || path.includes("audio") || (part !== "auto" && JSON.stringify(value ?? "").includes('"audio"'))) audio = true;
    }
    for (const t of p.tracks) if (t.code !== undefined && t.code !== before.get(t.id)) { this.holdCode(t.code); this.compile(t); }
    for (const id of before.keys()) if (!p.tracks.some((t) => t.id === id)) { this.engine.patterns.delete(id); all = true; }
    if (!p.tracks.some((t) => t.id === this.selTrack)) this.selTrack = p.tracks[0]?.id ?? "";
    if (this.selClip && !findClip(p, this.selClip)) this.selClip = null;
    prunePlugins();
    for (const t of p.tracks) if (!all) { if (redo.has(t.id)) this.engine.rebuildTrack(t); else if (tweak.has(t.id)) this.engine.applyFx(t); }
    if (redo.size) this.attachSamples();
    this.changed({ rebuild: all || undefined, mix: true, audio, render: false });
  }

  // Code from someone else is a program. It waits until you have read it and pressed Run.
  private unread = new Set<string>((() => { try { return JSON.parse(localStorage.getItem(UNREAD) ?? "[]"); } catch { return []; } })());
  isHeld(code: string) { return this.unread.has(code); }
  holdCode(code: string, hold = true) {
    if (hold) this.unread.add(code); else this.unread.delete(code);
    try { localStorage.setItem(UNREAD, JSON.stringify([...this.unread].slice(-200))); } catch { /* storage is full; it still waits until the page closes */ }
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
    if (!("song" in s)) {
      const clip = findClip(this.project, s.id)?.clip;
      if (!clip) return;
      to.push({ at: this.others.length, id: s.id, notes: structuredClone(clip.notes) });
      clip.notes = s.notes;
      this.changed();
      this.save();
      return;
    }
    to.push({ at: this.others.length, song: JSON.stringify(this.project) });
    // Undo takes back your own edits. What others did since then stays.
    const p: Project = JSON.parse(s.song);
    for (const ops of this.others.slice(s.at)) apply(p, ops);
    this.setProject(p, false);
  }

  setProject(p: Project, resetUndo = true, id?: string) {
    if (resetUndo) {
      this.opened++;
      // Storage was full or shut the last time. Try once more in the background, and do not leave the song until it is safe.
      if (this.status === "Save failed") { this.save(); throw new Error(saveError); }
      if (this.status === "Edited" && !this.save()) throw new Error(saveError);
      this.songId = id;
      this.selClip = null;
      this.engine.loop = null;
    }
    if (resetUndo) { this.undoStack = []; this.redoStack = []; }
    this.stop();
    this.project = p;
    prunePlugins();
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
      const failed = this.status === "Save failed", n = ++this.saves;
      if (!failed) this.mark(manual ? "Saved" : "Autosaved");
      saved().then(() => { if (failed && n === this.saves && this.status === "Save failed") this.mark(manual ? "Saved" : "Autosaved"); }, () => this.mark("Save failed"));
      return true;
    } catch {
      this.mark("Save failed");
      return false;
    }
  }

  // ---------- transport ----------
  play(from?: number) {
    const now = performance.now(); // the audio clock stands still while this runs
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
    this.onTransport?.(true, now);
    if (this.midi.clockOutputs.size) this.midi.transportOut("start");
    this.render();
  }
  onTransport: ((playing: boolean, at: number) => void) | null = null; // people who play together hear about it
  onStop: (() => void) | null = null; // a recording in progress ends with the transport
  stop() {
    if (!this.engine) return;
    this.onStop?.();
    if (this.engine.playing) this.onTransport?.(false, performance.now());
    this.engine.stop();
    if (this.midi.clockOutputs.size) this.midi.transportOut("stop");
    this.render();
  }
  toggle() { this.engine.playing ? this.stop() : this.play(); }

  // ---------- live code ----------
  compile(track: Track) {
    if (track.code === undefined) return;
    if (this.isHeld(track.code)) { this.engine.patterns.delete(track.id); this.codeErrors.set(track.id, "Someone else wrote this code. Read it, then run it if you trust it."); return; }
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
    return Math.ceil(end - 1e-6) || barStart(this.project, this.project.arrangeLen);
  }

  async render_offline(opts: { only?: Set<string>; beats?: number; tail?: number } = {}): Promise<AudioBuffer> {
    const beats = opts.beats ?? this.arrangementBeats();
    const sec = timeMap(this.project).sec(beats) + (opts.tail ?? 2);
    const sr = this.ctx.sampleRate;
    const pre = 0.1; // room to schedule bar 1 and for the delay of the effects, cut off at the end
    const off = new OfflineAudioContext(2, Math.ceil((sec + pre) * sr) + 1, sr);
    await off.audioWorklet.addModule("./fx-processor.js");
    const eng = new Engine(off);
    await keepPlugins();
    const plugins = eng.plugins = new PluginHost(off, trusted);
    const snapshot: Project = JSON.parse(JSON.stringify(this.project));
    await this.clips.prepare(snapshot);
    eng.clipBuffer = (part, base, time, key) => this.clips.get(part, base, time, key);
    if (opts.only) {
      // A stem that ducks to another track still needs that track running, just not heard.
      const only = new Set(opts.only);
      for (const t of snapshot.tracks) if (only.has(t.id)) for (const f of t.fx) if (f.key && !only.has(f.key)) {
        const k = snapshot.tracks.find((x) => x.id === f.key);
        if (k) { k.mute = true; opts.only.has(k.id) || only.add(k.id); }
      }
      opts = { ...opts, only };
    }
    eng.mode = "arrange";
    eng.load(snapshot);
    await plugins.settled();
    eng.pluginReady();
    this.attachSamples(eng);
    for (const [id, p] of this.engine.patterns) eng.patterns.set(id, p);
    eng.startTime = pre - eng.delay;
    eng.startBeat = 0;
    eng.playing = true; // so automation is written like during playback
    // Schedule in chunks while rendering: long automation timelines are slow to build up front.
    const CHUNK = 16, q = 128 / sr, canStop = typeof off.suspend === "function"; // Firefox cannot stop halfway
    const stops = new Map<number, (() => void) | null>();
    const stopAt = (sec: number, work?: () => void) => {
      const k = Math.floor(Math.max(0, sec) / q), old = stops.get(k);
      if (!canStop || (k * q <= off.currentTime && k)) { work?.(); return; }
      if (old !== undefined) { if (work) stops.set(k, () => { old?.(); work(); }); return; }
      stops.set(k, work ?? null);
      off.suspend(k * q).then(async () => { stops.get(k)?.(); if (plugins.slots.size) await new Promise((r) => setTimeout(r, 3)); off.resume(); });
    };
    // Some plugins act on notes from the page, not from the audio thread. The render waits for them after every note.
    plugins.onNote = (time) => { if (canStop && time + 2 * q < sec + pre) stopAt(time + 2 * q); };
    const span = (a: number) => eng.scheduleSpan(a, Math.min(a + CHUNK, beats), opts.only);
    span(0);
    for (let b = CHUNK; b < beats; b += CHUNK) stopAt(eng.timeOf(b) - 0.25, () => span(b));
    const all = await off.startRendering();
    this.clips.done();
    // Bar 1 is the first sample of every export, so stems line up in any other program.
    const out = new AudioBuffer({ numberOfChannels: 2, length: Math.ceil(sec * sr), sampleRate: sr });
    for (let c = 0; c < 2; c++) out.copyToChannel(all.getChannelData(c).subarray(Math.round(pre * sr)), c);
    if (!opts.only) renders.set(out, scoreInfo(snapshot, 0));
    eng.playing = false;
    return out;
  }
}

export const app = new App();
