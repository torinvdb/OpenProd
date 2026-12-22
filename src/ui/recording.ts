import { app } from "./app.ts";
import { toast } from "./dom.ts";
import { AudioIn, lagOf } from "../io/input.ts";
import type { Recorder } from "../core/recorder.ts";
import { newClip, uid, type Clip, type Take, type Track } from "../core/project.ts";
import { encodeWav } from "../io/wav.ts";
import { keys } from "./keyboard.ts";
import { addTrack } from "./session.ts";
import { carve } from "./lanes.ts";
import { loadTake, stash } from "../core/clip-audio.ts";
import { barAt, floorBar, timeMap } from "../core/time.ts";

const KEY = "openprod-recording";
export const recPrefs: { count: number; offset: number; measured: number | null } = Object.assign({ count: 1, offset: 0, measured: null }, (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } })());
export const saveRecPrefs = () => localStorage.setItem(KEY, JSON.stringify(recPrefs));

let input: AudioIn | null = null;
export const audioIn = () => (input ??= new AudioIn(app.ctx));

export const rec: { on: boolean; busy: boolean; track: string; start: number; loop: number; peaks: number[]; notes: boolean } = { on: false, busy: false, track: "", start: 0, loop: 0, peaks: [], notes: false };
let take: { recorder: Recorder; zero: number; delay: number } | null = null;

export function toggleRecord() { if (rec.on) app.stop(); else void startRecord(); }

// Audio tracks record sound. Every other track records the notes you play.
export async function startRecord() {
  if (rec.on || rec.busy) return;
  let t = app.track;
  if (!t) { addTrack("audio"); t = app.track!; }
  const eng = app.engine;
  if (t.instrument.type !== "audio") {
    if (t.code !== undefined) { toast("This track plays code. Pick another track to record on.", "error"); return; }
    rec.on = rec.notes = keys.rec = true; rec.track = t.id; keys.checkpointed = false;
    if (app.view === "arrange" && !eng.playing) eng.mode = "arrange";
    if (!eng.playing) app.play(); else app.render();
    toast("Recording notes. Play the keys, pads or a MIDI keyboard.");
    return;
  }
  rec.busy = true;
  app.render();
  try {
    const p = t.instrument.params, mic = audioIn();
    await mic.start(p.input, p.mono);
    monitor(t);
    if (eng.playing) app.stop();
    eng.mode = "arrange";
    const recorder = mic.recorder();
    rec.peaks = [];
    recorder.onChunk = (c) => { for (let i = 0; i < c[0].length; i += 1024) { let m = 0; for (let k = i; k < Math.min(c[0].length, i + 1024); k++) m = Math.max(m, Math.abs(c[0][k])); rec.peaks.push(m); } };
    await recorder.start();
    const start = eng.loop ? eng.loop[0] : floorBar(app.project, Math.max(0, eng.startBeat)), lead = recPrefs.count * barAt(app.project, start).len;
    eng.countIn = start;
    app.play(start - lead);
    take = { recorder, zero: eng.timeOf(start), delay: eng.delay + (recPrefs.measured ?? mic.delay + recPrefs.offset / 1000) };
    Object.assign(rec, { on: true, notes: false, track: t.id, start, loop: eng.loop ? eng.loop[1] - eng.loop[0] : 0 });
  } catch (e) { toast(e instanceof Error ? e.message : String(e), "error"); }
  rec.busy = false;
  app.render();
}

// Hear the input through the track's effects. Off by default: with speakers it feeds back.
export function monitor(t: Track) {
  const src = audioIn().source, ch = app.engine.channels.get(t.id);
  if (!src || t.instrument.type !== "audio") return;
  src.disconnect();
  src.connect(audioIn().meter!);
  if (t.instrument.params.monitor && ch) src.connect(ch.input);
}

// Called when the transport stops. Turns what was captured into a clip.
export async function finishRecord() {
  if (!rec.on) return;
  rec.on = false;
  if (rec.notes) { keys.rec = false; rec.notes = false; app.render(); return; }
  const tk = take, t = app.project.tracks.find((x) => x.id === rec.track);
  take = null;
  if (!tk || !t) return;
  const now = app.ctx.currentTime, time = timeMap(app.project), zero = time.sec(rec.start), bpm = Math.round(time.bpm(rec.start) * 100) / 100;
  // The sound still on its way in belongs to the take.
  await new Promise((r) => setTimeout(r, tk.delay * 1000 + 60));
  const buf = await tk.recorder.stop();
  const pass = time.sec(rec.start + rec.loop) - zero, beats = rec.loop ? ((now - tk.zero) / pass) * rec.loop : time.beat(zero + now - tk.zero) - rec.start;
  if (!buf || beats < 0.25) { toast("Nothing was recorded"); app.render(); return; }
  const mono = t.instrument.type === "audio" && t.instrument.params.mono;
  const chans = [buf.getChannelData(0), buf.getChannelData(1)].slice(0, mono ? 1 : 2);
  const id = uid("rec"), off = tk.zero - tk.recorder.at + tk.delay;
  await app.addSample(new Blob([encodeWav(chans, buf.sampleRate, 24) as BlobPart], { type: "audio/wav" }), id);
  app.checkpoint();
  // Looped recording: every pass becomes a take of the same clip, the last full one plays.
  const passes = rec.loop ? Math.max(1, Math.floor(beats / rec.loop + (beats % rec.loop > rec.loop / 2 ? 1 : 0))) : 1;
  const len = rec.loop && beats > rec.loop / 2 ? rec.loop : Math.max(1, Math.ceil(beats));
  const takes: Take[] = Array.from({ length: passes }, (_, i) => ({ s: id, off: off + i * pass, name: `Take ${i + 1}` }));
  // Played over a tempo change: markers keep every bar where it was played, so the take still follows later changes.
  const bends = time.steady(rec.start, rec.start + len) === null ? [rec.start, ...time.bends(rec.start, rec.start + len), rec.start + len] : [];
  const marked: Take[] = takes.map((k) => (bends.length ? { ...k, marks: bends.map((b) => ({ b: b - rec.start, s: k.off + time.sec(b) - zero })) } : k));
  const before = t.lane.find((pl) => Math.abs(pl.start - rec.start) < 1e-6 && Math.abs(pl.len - len) < 1e-6);
  const old = before && t.pool?.find((c) => c.id === before.clip && c.audio);
  if (old?.audio) {
    // Recording again over the same spot adds to its takes.
    stash(old.audio);
    const all = old.audio.takes?.length ? old.audio.takes : [{ s: old.audio.s, off: old.audio.off, name: "Take 1", marks: old.audio.marks, fix: old.audio.fix }];
    marked.forEach((k, i) => { k.name = `Take ${all.length + i + 1}`; });
    old.audio.takes = [...all, ...marked];
    delete old.audio.comp;
    loadTake(old.audio, old.audio.takes.length - 1);
    app.selClip = old.id;
  } else {
    const clip = audioClip(`${t.name} ${(t.pool?.length ?? 0) + 1}`, len, t.hue, id, takes[takes.length - 1].off, bpm);
    if (bends.length) clip.audio!.marks = marked[passes - 1].marks;
    if (passes > 1) { clip.audio!.takes = marked; clip.audio!.take = passes - 1; }
    carve(t, rec.start, rec.start + len);
    (t.pool ??= []).push(clip);
    t.lane.push({ clip: clip.id, start: rec.start, len });
    app.selClip = clip.id;
  }
  app.detail = "clip";
  app.engine.startBeat = rec.start;
  app.changed({ audio: true });
  toast(passes > 1 ? `Recorded ${passes} takes. Pick the best one in the editor, or paint the best parts of each.` : "Recorded");
}

export function audioClip(name: string, len: number, hue: number, s: string, off = 0, bpm?: number): Clip {
  return { ...newClip(name, len, hue), audio: { s, off, gain: 0, fadeIn: 0.005, fadeOut: 0.01, bpm, warp: bpm ? "stretch" : "off" } };
}

// Brings audio files onto the timeline. A tempo in the file name ("loop 120bpm.wav") makes them follow the song.
export async function importAudio(files: Iterable<File>, at?: { track?: Track; beat?: number }) {
  let beat = at?.beat ?? floorBar(app.project, Math.max(0, app.engine.startBeat)), done = 0;
  for (const f of files) {
    const id = uid("aud");
    let buf: AudioBuffer;
    try { buf = await app.addSample(f, id); } catch { toast(`${f.name} could not be read as audio`, "error"); continue; }
    if (!done) app.checkpoint();
    let t = at?.track?.instrument.type === "audio" ? at.track : undefined;
    if (!t) { addTrack("audio", false); t = app.track!; t.name = f.name.replace(/\.[^.]+$/, "").slice(0, 24); }
    const said = /(\d{2,3}(?:\.\d+)?)\s*bpm/i.exec(f.name), bpm = said && Number(said[1]) >= 50 && Number(said[1]) <= 220 ? Number(said[1]) : undefined;
    const len = Math.max(0.25, Math.ceil((bpm ? buf.duration * bpm / 60 : timeMap(app.project).beat(timeMap(app.project).sec(beat) + buf.duration) - beat) * 4 - 0.05) / 4);
    const clip = audioClip(f.name.replace(/\.[^.]+$/, "").slice(0, 40), len, t.hue, id, 0, bpm);
    carve(t, beat, beat + len);
    (t.pool ??= []).push(clip);
    t.lane.push({ clip: clip.id, start: beat, len });
    app.selTrack = t.id; app.selClip = clip.id; app.detail = "clip";
    if (at?.track) beat += len;
    done++;
  }
  if (!done) return;
  app.engine.mode = "arrange";
  app.view = "arrange";
  app.changed({ rebuild: true });
}

// Plays clicks and listens for them, to learn the real round trip of this computer and interface.
export async function measureDelay(): Promise<number> {
  const mic = audioIn(), ctx = app.ctx, sr = ctx.sampleRate;
  await mic.start(mic.device);
  const r = mic.recorder();
  await r.start();
  const at = ctx.currentTime + 0.25, len = Math.round(0.012 * sr), sound = new Float32Array(len);
  for (let i = 0; i < len; i++) sound[i] = Math.sin((2 * Math.PI * (900 + 5000 * (i / len)) * i) / sr) * Math.sin((Math.PI * i) / len);
  const b = new AudioBuffer({ length: len, sampleRate: sr }); b.copyToChannel(sound, 0);
  const lags: number[] = [];
  for (let k = 0; k < 5; k++) { const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(at + k * 0.4); }
  await new Promise((res) => setTimeout(res, 2700));
  const got = await r.stop();
  if (got) {
    const x = got.getChannelData(0);
    for (let k = 0; k < 5; k++) {
      const from = Math.round((at + k * 0.4 - r.at) * sr), { lag, sure } = lagOf(sound, x.subarray(Math.max(0, from)), Math.round(0.38 * sr));
      if (sure > 8) lags.push(lag / sr);
    }
  }
  lags.sort((a, c) => a - c);
  const mid = lags[lags.length >> 1];
  if (lags.length < 3 || lags[lags.length - 1] - lags[0] > 0.02) throw new Error("The clicks were not heard clearly. Turn the speakers up, hold the microphone near them and try again.");
  recPrefs.measured = mid;
  saveRecPrefs();
  return mid;
}
