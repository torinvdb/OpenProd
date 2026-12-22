import { unpack } from "./io/portable.ts";
import { inheritRender } from "./io/render-info.ts";
// window.openprodApi: a small, stable surface for scripts, tests and AI agents.
// Everything here is also reachable from the UI; nothing needs a server.
import { app, type View } from "./ui/app.ts";
import { djApi } from "./ui/dj.ts";
import { addTrack } from "./ui/session.ts";
import { importAudio } from "./ui/recording.ts";
import { SONGS, run } from "./songs/index.ts";
import { finishSong, startGuide } from "./ui/guide.ts";
import { Controls } from "./core/controls.ts";
import { encodeAudio, type ExportFormat } from "./io/audio.ts";
import { limit } from "./master/limiter.ts";
import { integratedLufs, truePeak, toDb } from "./master/loudness.ts";
import { master as masterChain } from "./master/match.ts";
import { uid, type Project } from "./core/project.ts";
import type { SigChange, TempoPoint } from "./core/time.ts";
import { NOTE_FX_DEFAULTS, validNoteFx, type NoteFxType } from "./core/midi-fx.ts";
import { parseProject } from "./io/songs.ts";
import { AUTO_SPEC, autoSpec, targetsFor } from "./core/automation.ts";

const chans = (b: AudioBuffer) => [b.getChannelData(0), b.numberOfChannels > 1 ? b.getChannelData(1) : b.getChannelData(0)];
const toBuffer = (chs: Float32Array[], sr: number) => {
  const b = app.ctx.createBuffer(2, chs[0].length, sr);
  chs.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
  return b;
};

const check = (part: Partial<Project>) => parseProject(JSON.stringify({ ...app.project, ...part }));

export const api = {
  version: 1,
  // ----- project -----
  project: (): Project => app.project,
  async importProject(raw: string) { app.setProject(await unpack(raw, app.ctx)); await app.ensureSamples(); },
  load(p: Project | string) { app.setProject(typeof p === "string" ? JSON.parse(p) : p); },
  save: () => JSON.stringify(app.project),
  view(v: View) { app.view = v; app.render(); },
  play(fromBeat?: number) { app.play(fromBeat); },
  stop() { app.stop(); },
  tempo(bpm: number) { app.engine.setTempo(bpm); app.render(); },
  // Tempo changes along the timeline: [{ beat: 32, bpm: 90 }, { beat: 48, bpm: 120 }]. With `glide` on a point, the tempo moves evenly to the next one.
  tempoMap(points: TempoPoint[]) { app.checkpoint(); app.project.tempo = check({ tempo: [...points].sort((a, b) => a.beat - b.beat) }).tempo; app.changed({ rebuild: true }); },
  // Time signature changes: [{ bar: 8, sig: [3, 4] }]. Bars count from 0.
  signatures(changes: SigChange[]) { app.checkpoint(); app.project.sigs = check({ sigs: [...changes].sort((a, b) => a.bar - b.bar) }).sigs; app.changed(); },
  // Note effects of a track, in order: [{ type: "chord" }, { type: "arp", p: { rate: 0.25 } }].
  noteEffects(track: string, list: { type: NoteFxType; p?: Record<string, number> }[]) {
    const t = app.project.tracks.find((x) => x.id === track || x.name === track);
    if (!t) throw new Error(`No track "${track}"`);
    const fx = list.map(({ type, p }) => ({ id: uid("n"), type, on: true, p: { ...NOTE_FX_DEFAULTS[type], ...p } }));
    if (!validNoteFx(fx)) throw new Error("noteEffects takes arp, chord and scale, with numbers for their settings");
    app.checkpoint(); t.noteFx = fx; app.changed();
  },
  scene(n: number) { app.engine.launchScene(n); if (!app.engine.playing) app.play(); },
  arrangement(on = true) { app.stop(); app.engine.mode = on ? "arrange" : "session"; app.render(); },
  changed() { app.changed({ rebuild: true }); },
  // With a track name or id, the parameters of its effects are listed too.
  automationTargets(track?: string) {
    const t = track === undefined ? undefined : app.project.tracks.find((x) => x.id === track || x.name === track);
    return t ? targetsFor(t).flatMap((id) => { const s = autoSpec(id, t); return s ? [{ id, ...s }] : []; }) : Object.entries(AUTO_SPEC).map(([id, s]) => ({ id, ...s }));
  },
  // Puts an audio file on the timeline: a track name (made if it is missing), a beat, and the tempo it was played at.
  async addAudio(file: Blob, opts: { track?: string; beat?: number; name?: string } = {}) {
    let t = app.project.tracks.find((x) => x.name === opts.track && x.instrument.type === "audio");
    if (!t) { addTrack("audio"); t = app.track!; if (opts.track) t.name = opts.track; }
    await importAudio([new File([file], opts.name ?? "Audio.wav", { type: file.type })], { track: t, beat: opts.beat ?? 0 });
    return { track: t.id };
  },

  // ----- example songs -----
  songs: () => SONGS.map((s) => ({ id: s.id, name: s.name, about: s.about, steps: s.steps.map((x) => x.title) })),
  song(id: string, opts: { guided?: boolean } = {}) {
    const s = SONGS.find((x) => x.id === id || x.name === id);
    if (!s) throw new Error(`No song "${id}"`);
    if (opts.guided) startGuide(s); else finishSong(s);
  },
  buildProject(id: string): Project { const s = SONGS.find((x) => x.id === id || x.name === id); if (!s) throw new Error(`No song "${id}"`); return run(s); },

  // ----- rendering -----
  samples: () => app.ensureSamples(),
  // Render the arrangement. With master set, it is also mastered to that loudness.
  async render(opts: { beats?: number; master?: number; ceiling?: number } = {}) {
    await app.ensureSamples();
    const b = await app.render_offline({ beats: opts.beats });
    const ceiling = opts.ceiling ?? app.project.master.ceiling;
    let chs: Float32Array[] = chans(b).map((c) => c.slice());
    if (opts.master !== undefined && !Number.isFinite(opts.master)) throw new Error("master must be a loudness in LUFS, like -9");
    if (opts.master !== undefined) chs = masterChain(chs, b.sampleRate, { targetLufs: opts.master, amount: 1, ceiling, width: 1 }).out;
    else chs = limit(chs, b.sampleRate, ceiling);
    return inheritRender(toBuffer(chs, b.sampleRate), b);
  },
  encode(b: AudioBuffer, format: ExportFormat = "wav24") { return encodeAudio(chans(b), b.sampleRate, format, b); },
  measure(b: AudioBuffer) { const c = chans(b); return { lufs: integratedLufs(c, b.sampleRate), truePeakDb: toDb(truePeak(c)), seconds: b.duration }; },

  // ----- DJ, controllers -----
  dj: djApi,
  controls: { ids: () => Controls.ids(), set: (id: string, v: number) => Controls.set(id, v) },

  // Base64 helper, for getting bytes out of a headless browser.
  base64(bytes: Uint8Array) {
    let s = "";
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
    return btoa(s);
  },
};

export type OpenProdApi = typeof api;
