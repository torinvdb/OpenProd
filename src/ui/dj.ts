import { localSession } from "../dj/adapter.ts";
import { mediaInfo } from "../dj/metadata.ts";
import { keyName } from "../dj/analysis.ts";
import type { DeckEq } from "../dj/deck.ts";
import { bassTrade, nextPhrase } from "../dj/transition.ts";
import { readRender, importedKey } from "../io/render-info.ts";
import { app } from "./app.ts";
import { button, download, fader, h, icon, knob, peakDb, pickFile, select, toast } from "./dom.ts";
import { ask } from "./menu.ts";
import { meter } from "./mixer.ts";
import { DECK_FX, Deck, crossfade, type DeckFx } from "../dj/deck.ts";
import { pathKey, matchCollection, fromRekordboxXml, library, toM3u, toRekordboxXml, toTraktorNml, type DjTrack, type Playlist } from "../dj/library.ts";
import { relPath, AUDIO_EXT, canPickFolder, pickFolder, readFolder, scanFiles, usbFiles, writeTo, zipOf } from "../dj/usb.ts";
import { decodeFile } from "../io/audio.ts";
import { Recorder } from "../core/recorder.ts";
import { needle } from "../record.ts";
import { MIME, encodeAudio, extOf } from "../io/audio.ts";
import { exportPref } from "./master.ts";
import { uid } from "../core/project.ts";
import { a11y, cueColor, tc } from "./theme.ts";
import { loadSample } from "../sounds/library.ts";
import { Controls } from "../core/controls.ts";

type Wave = { low: Uint8Array; mid: Uint8Array; high: Uint8Array };

// DJ state lives outside the view so decks keep playing while you switch views.
const dj = {
  decks: [] as Deck[],
  waves: new Map<string, Wave>(),
  tracks: [] as DjTrack[],
  xfader: 0.5,
  curve: "smooth" as "smooth" | "cut",
  cueBus: null as GainNode | null,
  cueMode: "off" as "off" | "device" | "split",
  cueDevice: "",
  cueEl: null as HTMLAudioElement | null,
  folder: localStorage.getItem("openprod-music-folder") ?? "/Users/me/Music",
  ready: false,
  eq: [{ low: 0, mid: 0, high: 0 }, { low: 0, mid: 0, high: 0 }],
  filter: [0, 0],
  trim: [0, 0],
  worker: null as Worker | null,
  libFilter: "all" as string, // "all" | "key" | "recent" | playlist id
  playlists: [] as Playlist[],
  busy: "",
  libQuery: "",
  sort: { key: "added" as "title" | "artist" | "bpm" | "key" | "duration" | "added" | "lufs" | "format", dir: -1 },
  pads: ["kick-808", "clap", "hat-open", "snare-classic", "impact", "riser", "zap", "downlifter"],
  padQ: true,
  master: null as number | null, // deck the others follow; null = whichever is playing
  autoSync: localStorage.getItem("openprod-autosync") !== "0",
  delMode: [false, false],
  filterQ: [1.2, 1.2],
  automix: null as null | { from: number; to: number; bars: number; phase: "wait" | "mix"; startAt: number; eqFrom: number; eqTo: DeckEq; filterFrom: number; x0: number; armed: boolean },
  automixBars: 16,
  rec: null as Recorder | null,
  lastMix: null as AudioBuffer | null,
  pending: new Map<string, (r: { fit:number; varying:boolean; fullScale:boolean; tempo: { bpm: number; firstBeat: number; confidence:number }; key: { name: string; camelot: string }; wf: Wave; loud: { lufs: number; peak: number } }) => void>(),
};

async function setup() {
  if (dj.ready) return;
  dj.ready = true;
  const ctx = app.ctx;
  dj.cueBus = ctx.createGain();
  dj.decks = [0, 1].map((i) => {
    const d = new Deck(ctx, app.engine.djBus, dj.cueBus!, i);
    d.onUpdate = () => app.render();
    d.onCuesChanged = (t) => { library.put(t); };
    return d;
  });
  setInterval(syncTick, 40);
  // For scripting from the console, like window.openprod.
  (window as unknown as { openprodDj: typeof dj }).openprodDj = dj;
  applyXfader();
  registerControllerTargets();
  dj.tracks = (await library.all()).sort((a, b) => b.added - a.added);
  dj.playlists = await library.playlists();
  dj.worker = new Worker(new URL("../dj/analyze.worker.ts", import.meta.url), { type: "module" });
  dj.worker.onmessage = (e) => { dj.pending.get(e.data.id)?.(e.data); dj.pending.delete(e.data.id); };
  app.render();
}

// Deck functions stay reachable for MIDI and OSC even while another view is on screen.
let pending = 0;
Controls.onChange((id) => {
  if (app.view !== "dj" || !/^\[(Channel|Equalizer|QuickEffect|Master)/.test(id) || pending) return;
  pending = requestAnimationFrame(() => { pending = 0; app.render(); });
});

function registerControllerTargets() {
  const R = Controls.registerBase;
  dj.pads.forEach((id, n) => R(`[Sampler${n + 1}].start_play`, { kind: "button", set: (v) => { if (v > 0) firePad(dj.pads[n] ?? id); } }));
  R("[Master].crossfader", { kind: "knob", set: (v) => { dj.xfader = v; applyXfader(); } });
  dj.decks.forEach((d, i) => {
    const g = `[Channel${i + 1}]`;
    const btn = (key: string, f: () => void) => R(`${g}.${key}`, { kind: "button", set: (v) => { if (v > 0) f(); } });
    btn("play", () => playDeck(d));
    R(`${g}.cue_default`, { kind: "button", set: (v) => (v > 0 ? d.cueDown() : d.cueUp()) });
    btn("beatsync", () => syncDeck(d));
    btn("sync_enabled", () => toggleSync(d));
    btn("sync_leader", () => setMaster(i));
    btn("keylock", () => d.setKeylock(!d.keylock));
    btn("pfl", () => { d.setCue(!d.cueSend.gain.value); app.render(); });
    for (let n = 1; n <= 8; n++) btn(`hotcue_${n}_activate`, () => d.hotcue(n - 1));
    for (const b of [1, 2, 4, 8, 16]) btn(`beatloop_${b}_toggle`, () => (d.loop ? d.beatloop(null) : d.beatloop(b)));
    btn("beatjump_4_forward", () => d.beatjump(4));
    btn("beatjump_4_backward", () => d.beatjump(-4));
    for (let n = 1; n <= 8; n++) btn(`hotcue_${n}_clear`, () => d.hotcue(n - 1, true));
    R(`[EffectRack1_EffectUnit${i + 1}].mix`, { kind: "knob", set: (v) => { d.setFx({ amount: v, on: v > 0.01 }); } });
    btn(`fx_toggle`, () => { d.setFx({ on: !d.fxOn }); app.render(); });
    R(`${g}.volume`, { kind: "knob", set: (v) => d.setFader(v) });
    R(`${g}.rate`, { kind: "knob", set: (v) => d.setPitchFader(v * 2 - 1) });
    R(`${g}.pregain`, { kind: "knob", set: (v) => { dj.trim[i] = v * 24 - 12; d.setTrim(dj.trim[i]); } });
    (["low", "mid", "high"] as const).forEach((band, k) => R(`[EqualizerRack1_${g}_Effect1].parameter${k + 1}`, { kind: "knob", set: (v) => { dj.eq[i][band] = v < 0.5 ? -26 + v * 52 : (v - 0.5) * 12; d.setEq(dj.eq[i]); } }));
    R(`[QuickEffectRack1_${g}].super1`, { kind: "knob", set: (v) => { dj.filter[i] = v * 2 - 1; d.setFilter(dj.filter[i]); } });
  });
}

function applyXfader() {
  const [a, b] = crossfade(dj.xfader, dj.curve);
  dj.decks[0]?.xf.gain.setTargetAtTime(a, app.ctx.currentTime, 0.005);
  dj.decks[1]?.xf.gain.setTargetAtTime(b, app.ctx.currentTime, 0.005);
}

function analyze(buf: AudioBuffer, id: string) {
  const ch = [buf.getChannelData(0).slice(), (buf.numberOfChannels > 1 ? buf.getChannelData(1) : buf.getChannelData(0)).slice()];
  return new Promise<Parameters<typeof dj.pending extends Map<string, infer F> ? F : never>[0]>((res) => {
    dj.pending.set(id, res);
    dj.worker!.postMessage({ id, ch, sr: buf.sampleRate }, ch.map((c) => c.buffer));
  });
}

// Imports audio files into the library: decodes, analyses (tempo, grid, key, loudness) and stores them.
// Returns the new or existing track for each file, by file name, so playlists can refer to them.
function cacheWave(id:string, wave:Wave) {
  dj.waves.set(id,wave);
  for(const key of dj.waves.keys()) {
    if(dj.waves.size<=8) break;
    if(key!==id && !dj.decks.some(d=>d.track?.id===key)) dj.waves.delete(key);
  }
}
async function rememberWave(id:string,wave:Wave) {
  cacheWave(id,wave);
  await library.putAudio("wave:"+id,new Blob([wave.low.slice(),wave.mid.slice(),wave.high.slice()]));
}
function camelot(value:string) {
  const s=value.trim().toUpperCase().replace(/\s*(MINOR|MIN)$/,"M").replace(/\s*(MAJOR|MAJ)$/,"");
  for(let i=1;i<=12;i++) for(const mode of ["A","B"]) {
    const code=i+mode;
    if(s===code || s===keyName(code).toUpperCase()) return code;
  }
  return "";
}
function facts(r:Awaited<ReturnType<typeof analyze>>) {
  return {...r.tempo,key:r.key.camelot,fit:r.fit,varying:r.varying,fullScale:r.fullScale};
}
function applyImport(t:DjTrack,r:Partial<DjTrack>){
  const validGrid=r.grid?.every(a=>a.sec<t.duration)??true;
  t.curated={key:r.keyName,grid:r.grid,average:r.average};
  if(validGrid && t.gridSource!=="manual" && r.bpm && r.bpm>=20 && r.bpm<=400 && (r.firstBeat??0)<t.duration){
    t.bpm=r.bpm;t.firstBeat=r.firstBeat??t.firstBeat;t.gridSource="imported";t.grid=r.grid;t.average=r.average;
  }
  const code=camelot(r.keyName??"");
  if(code && t.keySource!=="manual") { t.key=code;t.keyName=keyName(code);t.keySource="imported"; }
  for(const cue of r.cues??[]) {
    if(cue.sec>=t.duration || (cue.end??0)>t.duration) continue;
    if(t.cues.some(c=>c.n===cue.n && (c.n>=0 || c.sec===cue.sec))) continue;
    t.cues.push(cue);
  }
}
// Serialize batches. A decode already running may finish, but no new bulk
// decoding or worker analysis starts during a performance.
let bulkTail = Promise.resolve();
function importFiles(files: File[], quiet = false) {
  const batch = bulkTail.then(() => importBatch(files, quiet));
  bulkTail = batch.then(() => {}, () => {});
  return batch;
}
async function waitForPause() {
  while (anyDeckPlaying() || app.engine.playing || dj.rec?.recording) {
    if (dj.busy !== "Import queued until playback stops") {
      dj.busy = "Import queued until playback stops";
      app.render();
    }
    await new Promise(resolve => setTimeout(resolve, 150));
  }
}
async function importBatch(files: File[], quiet: boolean): Promise<Map<string, DjTrack>> {
  if (!dj.ready) await setup();
  const byName = new Map<string, DjTrack>();
  const audio = files.filter((f) => /^audio\//.test(f.type) || AUDIO_EXT.test(f.name));
  let n = 0, failed = 0;
  for (const f of audio) {
    if(!f.size || f.size>128*1024*1024) { failed++; toast("Choose a nonempty audio file up to 128 MiB.", "error"); continue; }
    await waitForPause();
    dj.busy = `Analysing ${++n} of ${audio.length}: ${f.name}`;
    app.render();
    try {
      const path=pathKey(relPath(f));
      const relative=path.includes("/")?path:undefined;
      const data = await f.arrayBuffer(), info = readRender(new Uint8Array(data));
      await waitForPause();
      const bytes=new Uint8Array(data);
      const media=mediaInfo(bytes);
      let same=false;
      for(const prev of dj.tracks.filter(t=>t.file===f.name && t.relative===relative && t.size===f.size)){
        const blob=await library.audio(prev.id);
        if(!blob) continue;
        const old=new Uint8Array(await blob.arrayBuffer());
        if(old.length===bytes.length && old.every((v,i)=>v===bytes[i])) { byName.set(path,prev);same=true;break; }
      }
      if(same) continue;
      await waitForPause();
      const buf = await decodeFile(app.ctx, data, f.name);
      if(buf.duration>1200 || buf.numberOfChannels>8 || buf.length>60e6) throw Error("Audio exceeds analysis limits");
      const id = uid("d");
      await waitForPause();
      const r = await analyze(buf, id);
      const base = f.name.replace(/\.[^.]+$/, "");
      const [artist, title] = base.includes(" - ") ? base.split(" - ", 2) : ["", base];
      const t: DjTrack = { id, relative, title: title.trim(), artist: artist.trim(), file: f.name, duration: buf.duration, bpm: info?.bpm ?? r.tempo.bpm, firstBeat: info?.firstBeat ?? r.tempo.firstBeat,
        ...importedKey(info, r.key), cues: [], added: Date.now(), lufs: r.loud.lufs, peak: r.loud.peak, format: (f.name.match(/\.([a-z0-9]+)$/i)?.[1] ?? "").toLowerCase(), size: f.size };
      t.media=media;t.decoded={rate:buf.sampleRate,channels:buf.numberOfChannels};
      t.title=media.tags.title||t.title;t.artist=media.tags.artist||t.artist;
      t.analysis=facts(r);t.score=info;t.gridSource=info?"score-tag":"audio";
      const bpm=Number(media.tags.bpm), code=camelot(media.tags.key??"");
      if(!info && bpm>=20 && bpm<=400){t.bpm=bpm;t.gridSource="embedded";}
      if(!info?.key && code){t.key=code;t.keyName=keyName(code);t.keySource="embedded";}
      await rememberWave(id,r.wf);
      await library.putAudio(id, f);
      await library.put(t);
      dj.tracks.unshift(t);
      byName.set(path, t);
    } catch (e) {
      failed++;
      toast(`Could not read ${f.name}: ${e instanceof Error ? e.message : e}`, "error");
    }
  }
  dj.busy = "";
  app.render();
  if (!quiet) toast(failed ? `Library updated. ${failed} file${failed > 1 ? "s" : ""} could not be read.` : "Library updated");
  return byName;
}

// Adds rendered audio (a mixdown or a master) to the library as a WAV.
export async function addBufferToLibrary(b: AudioBuffer, title: string, artist = "") {
  const chs = Array.from({ length: b.numberOfChannels }, (_, i) => b.getChannelData(i));
  const name = `${artist ? `${artist} - ` : ""}${title}.wav`.replace(/[\\/:*?"<>|]/g, "_");
  const file = new File([encodeAudio(chs, b.sampleRate, "wav24", b) as BlobPart], name, { type: "audio/wav" });
  const r = await importFiles([file], true);
  return r.get(name);
}

// A folder or a USB stick: audio files, plus any playlists (M3U, Serato crates) and Rekordbox XML found on it.
async function importFolder(files?: File[]) {
  try {
    if (!files) {
      if (canPickFolder()) files = await readFolder(await pickFolder("read"));
      else files = await pickFile("", true, true);
    }
  } catch { return; }
  if (!files?.length) return;
  let scan;
  try { scan = await scanFiles(files); }
  catch { toast("Cannot read this collection. Check file size and format.", "error"); return; }
  const byName = await importFiles(scan.audio, true);
  let lists = 0;
  for (const p of scan.playlists) {
    const ids = p.files.flatMap(f=>{
      const matches=dj.tracks.filter(t=>t.file===f);
      return matches.length===1?[matches[0].id]:[];
    });
    if (!ids.length) continue;
    const pl: Playlist = dj.playlists.find((x) => x.name === p.name) ?? { id: uid("p"), name: p.name, tracks: [] };
    for (const id of ids) if (!pl.tracks.includes(id)) pl.tracks.push(id);
    if (!dj.playlists.includes(pl)) dj.playlists.push(pl);
    await library.putPlaylist(pl);
    lists++;
  }
  let cues = 0;
  const candidates=scan.audio.length?[...byName.values()]:dj.tracks;
  for (const [t,r] of matchCollection(candidates,scan.rekordbox)) {
    applyImport(t,r);
    await library.put(t);
    cues++;
  }
  toast(`Imported ${byName.size} tracks${lists ? `, ${lists} playlists` : ""}${cues ? `, Rekordbox data for ${cues}` : ""}`);
  app.render();
}

async function exportUsb() {
  const all = dj.tracks;
  if (!all.length) return toast("The library is empty", "error");
  try {
    if (canPickFolder()) {
      const dir = await pickFolder("readwrite");
      dj.busy = "Preparing files..."; app.render();
      const { files, missing } = await usbFiles(all, dj.playlists, library.audio, dir.name);
      await writeTo(dir, files, (d, n) => { dj.busy = `Writing ${d} of ${n} files to ${dir.name}`; app.render(); });
      toast(`Wrote ${all.length - missing} tracks and ${dj.playlists.length + 1} playlists to ${dir.name}`);
    } else {
      dj.busy = "Packing a zip..."; app.render();
      const { files } = await usbFiles(all, dj.playlists, library.audio, "USB");
      download("openprod-usb.zip", await zipOf(files), "application/zip");
      toast("Unzip this onto the root of your USB drive");
    }
  } catch (e) {
    if (!(e instanceof DOMException && e.name === "AbortError")) toast(`Export failed: ${e instanceof Error ? e.message : e}`, "error");
  }
  dj.busy = ""; app.render();
}

function newPlaylist(ids: string[] = []) {
  ask("Playlist name", `Playlist ${dj.playlists.length + 1}`, async (name) => {
    const p: Playlist = { id: uid("p"), name, tracks: ids };
    dj.playlists.push(p);
    await library.putPlaylist(p);
    dj.libFilter = p.id;
    app.render();
  });
}

async function addToPlaylist(p: Playlist, ids: string[]) {
  for (const id of ids) if (!p.tracks.includes(id)) p.tracks.push(id);
  await library.putPlaylist(p);
  toast(`Added to ${p.name}`);
  app.render();
}

async function loadToDeck(t: DjTrack, i: number) {
  const blob = await library.audio(t.id);
  if (!blob) return toast("The audio for this track is missing. Import it again.", "error");
  const buf = await decodeFile(app.ctx, await blob.arrayBuffer(), t.file);
  if (!dj.waves.has(t.id)) {
    const cached=await library.audio("wave:"+t.id);
    if(cached && cached.size<=360000 && cached.size%3===0){
      const a=new Uint8Array(await cached.arrayBuffer()),n=a.length/3;
      cacheWave(t.id,{low:a.subarray(0,n),mid:a.subarray(n,2*n),high:a.subarray(2*n)});
    }
  }
  const d = dj.decks[i];
  d.load(t, buf);
  d.syncLock = false;
  const other = leaderFor(d);
  if (dj.autoSync && other) d.sync(other.bpm);
}

// Camelot neighbours mix in key.
function compatible(a: string, b: string) {
  if (!a || !b) return false;
  const na = parseInt(a), nb = parseInt(b), la = a.slice(-1), lb = b.slice(-1);
  return (la === lb && (na === nb || (na % 12) + 1 === nb || (nb % 12) + 1 === na)) || (na === nb && la !== lb);
}

const fmtTime = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
const fmtTimeLong = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
const deckColor = (i: number) => tc(i === 0 ? "deckA" : "deckB");

export const anyDeckPlaying = () => dj.decks.some((d) => d.playing);

function leaderFor(d: Deck) { return dj.decks.find((x) => x !== d && x.playing && x.track); }

// What a synced deck follows: the master deck, else the other playing deck, else the studio clock.
function syncSource(d: Deck): { bpm: number; phase?: number; deck?: Deck } {
  const m = dj.master !== null ? dj.decks[dj.master] : undefined;
  const l = m && m !== d && m.playing && m.track ? m : dj.decks.find((x) => x !== d && x.playing && x.track && !(x.syncLock && dj.master === d.index));
  if (l?.track) return { bpm: l.bpm, phase: l.phase(), deck: l };
  const eng = app.engine;
  return { bpm: app.project.bpm, phase: eng.playing ? eng.beat - Math.floor(eng.beat) : undefined };
}

function syncDeck(d: Deck) {
  const s = syncSource(d);
  d.sync(s.bpm, d.playing ? s.phase : undefined);
  d.retimeFx();
}

// Sync lock on or off. On: match tempo and beat now, then keep following.
function toggleSync(d: Deck) {
  d.syncLock = !d.syncLock;
  if (d.syncLock) syncDeck(d);
  else d.bend(0);
  app.render();
}

function setMaster(i: number) {
  dj.master = dj.master === i ? null : i;
  if (dj.master !== null) dj.decks[dj.master].syncLock = false;
  app.render();
}

// Play with auto sync: a deck that starts while another plays locks to it on the beat.
function playDeck(d: Deck) {
  if (d.playing) { d.pause(); return; }
  const other = leaderFor(d);
  if (dj.autoSync && other && d.track) { d.syncLock = true; d.sync(other.bpm); d.play(); d.sync(other.bpm, other.phase()); }
  else d.play();
  if (dj.master === null || !dj.decks[dj.master].playing) if (!other) dj.master = d.index;
}

// Runs every 40 ms: locked decks follow the tempo exactly and are nudged back into phase.
const bending = [false, false];
function syncTick() {
  for (const d of dj.decks) {
    if (!d.syncLock || !d.track) { if (bending[d.index]) { d.bend(0); bending[d.index] = false; } continue; }
    const s = syncSource(d);
    if (s.deck === undefined && s.phase === undefined && !app.engine.playing && dj.decks.every((x) => !x.playing || x === d)) continue;
    const want = s.bpm / d.track.bpm;
    if (Math.abs(want - d.rate) > 1e-5) { d.setRate(want, true); if (Math.abs(want - d.rate) > 0.01) d.retimeFx(); }
    // A scheduled cue may intentionally differ from the detected beat phase.
    if (!d.playing || s.phase === undefined || dj.automix?.to === d.index) continue;
    let err = s.phase - d.phase();
    if (err > 0.5) err -= 1;
    if (err < -0.5) err += 1;
    if (Math.abs(err) > 0.25) { d.sync(s.bpm, s.phase); continue; }
    if (Math.abs(err) > 0.006) { d.bend(Math.max(-0.05, Math.min(0.05, err * 0.8))); bending[d.index] = true; }
    else if (bending[d.index]) { d.bend(0); bending[d.index] = false; }
  }
  automixTick();
}

// ---------- auto mix ----------
// Starts the other deck on the next phrase of the playing one, then blends over the chosen bars with a bass swap.
function startAutomix(targetBeat?: number) {
  if (dj.automix) return;
  const from = dj.decks.find((d) => d.playing && d.track);
  const to = from && dj.decks.find((d) => d !== from && d.track);
  if (!from || !to) return toast("Auto mix needs one deck playing and a track on the other deck", "error");
  if (to.playing) to.pause();
  to.seek(to.cuePoint);
  to.syncLock = true;
  to.sync(from.bpm);
  dj.master = from.index;
  const beat = (from.posNow() - from.track!.firstBeat) / from.beatLen;
  const startBeat = targetBeat ?? nextPhrase(beat, dj.automixBars);
  dj.automix = { from: from.index, to: to.index, bars: dj.automixBars, phase: "wait", startAt: startBeat, eqFrom: dj.eq[from.index].low,
    eqTo: { ...dj.eq[to.index] }, filterFrom: dj.filter[from.index], x0: dj.xfader, armed: false };
  app.render();
}

async function toggleRecord() {
  if (dj.rec?.recording) {
    const b = await dj.rec.stop();
    dj.rec = null;
    if (b) { dj.lastMix = b; toast(`Recorded ${fmtTime(b.duration)}. Save it or add it to the library.`); }
    app.render();
    return;
  }
  dj.rec = new Recorder(app.ctx, app.engine.master.out);
  await dj.rec.start();
  app.render();
  const tick = () => { const el = document.querySelector(".rec-time"); if (!dj.rec?.recording) return; if (el) el.textContent = fmtTime(dj.rec.seconds); requestAnimationFrame(tick); };
  requestAnimationFrame(tick);
}

function saveMix() {
  const b = dj.lastMix;
  if (!b) return;
  const e = extOf(exportPref.format), stamp = new Date().toISOString().slice(0, 16).replace(/[T:]/g, "-");
  download(`openprod-mix-${stamp}.${e}`, encodeAudio([b.getChannelData(0), b.getChannelData(1)], b.sampleRate, exportPref.format), MIME[e]);
}

function stopAutomix() {
  const am = dj.automix;
  if (!am) return;
  dj.automix = null;
  const to = dj.decks[am.to];
  if (am.phase === "wait" && am.armed) {
    to.pause();
    dj.eq[am.to] = am.eqTo;
    to.setEq(am.eqTo);
  }
  to.syncLock = false;
  app.render();
}

let amRender = 0;
// Piecewise linear value through [k, v] points, holding the ends.
function ramp(k: number, pts: [number, number][]) {
  if (k <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (k <= pts[i][0]) { const [k0, v0] = pts[i - 1], [k1, v1] = pts[i]; return v0 + ((v1 - v0) * (k - k0)) / (k1 - k0); }
  return pts[pts.length - 1][1];
}
function automixTick() {
  const am = dj.automix;
  if (!am) return;
  const from = dj.decks[am.from], to = dj.decks[am.to];
  if (!from.track || !to.track || (!from.playing && am.phase === "wait")) return stopAutomix();
  const beat = (from.posNow() - from.track.firstBeat) / from.beatLen;
  if (am.phase === "wait") {
    const remaining = am.startAt - beat;
    if (!am.armed && remaining <= 0.5) {
      dj.eq[am.to].low = -26;
      dj.eq[am.to].high = -12;
      to.setEq(dj.eq[am.to]);
      to.launchAt(app.ctx.currentTime + remaining * 60 / from.bpm);
      am.armed = true;
    }
    if (remaining > 0) {
      // Close the silent channel gradually before cueing, even from centre.
      const progress = Math.max(0, 1 - remaining / 4);
      dj.xfader = am.x0 + (am.from - am.x0) * progress;
      applyXfader();
      return;
    }
    to.playing = true;
    am.phase = "mix";
    am.x0 = am.from;
    app.render();
  }
  const elapsed = beat - am.startAt;
  const k = from.playing ? Math.min(1, elapsed / (am.bars * 4)) : 1;
  const end = am.to === 1 ? 1 : 0;
  // A DJ-style blend: bring the new track in without its bass and with soft highs,
  // swap the bass halfway, then filter the old track out and finish the crossfade.
  dj.xfader = ramp(k, [[0, am.x0], [0.25, 0.5], [0.6, 0.5], [0.92, end]]);
  const [outDb, inDb] = bassTrade(k * am.bars * 4, am.bars);
  dj.eq[am.to].low = Math.max(-26, am.eqTo.low + inDb);
  dj.eq[am.to].high = ramp(k, [[0, -12], [0.3, am.eqTo.high]]);
  dj.eq[am.from].low = Math.max(-26, am.eqFrom + outDb);
  dj.filter[am.from] = ramp(k, [[0.6, am.filterFrom], [0.95, 0.45]]);
  from.setEq(dj.eq[am.from]); to.setEq(dj.eq[am.to]); from.setFilter(dj.filter[am.from]);
  applyXfader();
  if (k >= 1) {
    from.pause();
    dj.eq[am.from].low = am.eqFrom; from.setEq(dj.eq[am.from]);
    dj.filter[am.from] = am.filterFrom; from.setFilter(am.filterFrom);
    dj.master = am.to; to.syncLock = false;
    dj.automix = null;
    app.render();
    return;
  }
  if (++amRender % 6 === 0) app.render();
}

// Turntable-style platter: the marker turns at 33 1/3 rpm with the audio, the ring shows progress.
function jog(d: Deck): HTMLCanvasElement {
  const c = h("canvas", { class: "jog", title: "Drag to scratch or nudge. Scroll to bend the tempo." }) as HTMLCanvasElement;
  const t = d.track;
  const SEC_PER_REV = 60 / 33.333;
  const draw = () => {
    if (!c.isConnected) return;
    const dpr = devicePixelRatio || 1, w = c.clientWidth, hh = c.clientHeight;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr); }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    const cx = w / 2, cy = hh / 2, r = Math.min(w, hh) / 2 - 4;
    const col = deckColor(d.index);
    // Outer ring and progress
    g.lineWidth = Math.max(4, r * 0.07);
    g.strokeStyle = tc("bg3");
    g.beginPath(); g.arc(cx, cy, r - g.lineWidth / 2, 0, Math.PI * 2); g.stroke();
    if (t) {
      g.strokeStyle = col;
      g.beginPath(); g.arc(cx, cy, r - g.lineWidth / 2, -Math.PI / 2, -Math.PI / 2 + (d.pos / t.duration) * Math.PI * 2); g.stroke();
    }
    // Platter
    const pr = r * 0.84;
    const grad = g.createRadialGradient(cx, cy, pr * 0.2, cx, cy, pr);
    grad.addColorStop(0, tc("bg3")); grad.addColorStop(1, tc("bg1"));
    g.fillStyle = grad;
    g.beginPath(); g.arc(cx, cy, pr, 0, Math.PI * 2); g.fill();
    g.strokeStyle = tc("line2"); g.lineWidth = 1;
    for (let k = 1; k < 6; k++) { g.beginPath(); g.arc(cx, cy, pr * (0.45 + k * 0.1), 0, Math.PI * 2); g.globalAlpha = 0.25; g.stroke(); }
    g.globalAlpha = 1;
    // Marker
    const a = -Math.PI / 2 + ((t ? d.pos : 0) / SEC_PER_REV) * Math.PI * 2;
    g.strokeStyle = col; g.lineWidth = Math.max(3, r * 0.05); g.lineCap = "round";
    g.beginPath(); g.moveTo(cx + Math.cos(a) * pr * 0.35, cy + Math.sin(a) * pr * 0.35); g.lineTo(cx + Math.cos(a) * pr * 0.95, cy + Math.sin(a) * pr * 0.95); g.stroke();
    // Center label
    g.fillStyle = d.playing ? col : tc("bg4");
    g.beginPath(); g.arc(cx, cy, pr * 0.3, 0, Math.PI * 2); g.fill();
    g.fillStyle = d.playing ? tc("accentText") : tc("muted");
    g.font = `600 ${Math.round(pr * 0.17)}px ${getComputedStyle(c).fontFamily}`;
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText("AB"[d.index], cx, cy);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  let last = 0, lt = 0, active = false;
  const angle = (e: PointerEvent) => { const b = c.getBoundingClientRect(); return Math.atan2(e.clientY - b.top - b.height / 2, e.clientX - b.left - b.width / 2); };
  c.addEventListener("pointerdown", (e) => {
    if (!d.track) return;
    c.setPointerCapture(e.pointerId);
    active = true; last = angle(e); lt = performance.now();
    d.scratch(0);
  });
  c.addEventListener("pointermove", (e) => {
    if (!active) return;
    const a = angle(e), now = performance.now();
    let da = a - last;
    if (da > Math.PI) da -= Math.PI * 2;
    if (da < -Math.PI) da += Math.PI * 2;
    d.scratch(((da / (Math.PI * 2)) * SEC_PER_REV) / Math.max(0.001, (now - lt) / 1000));
    last = a; lt = now;
  });
  const end = () => { if (!active) return; active = false; d.scratch(null); };
  c.addEventListener("pointerup", end);
  c.addEventListener("pointercancel", end);
  let bendTimer = 0;
  c.addEventListener("wheel", (e) => {
    e.preventDefault();
    if (!d.track) return;
    if (!d.playing) { d.seek(Math.max(0, d.pos + Math.sign(e.deltaY) * 0.02)); return; }
    d.nudge(-Math.sign(e.deltaY) * 0.03);
    clearTimeout(bendTimer);
    bendTimer = window.setTimeout(() => d.endNudge(), 140);
  }, { passive: false });
  return c;
}

function deckView(d: Deck): HTMLElement {
  const i = d.index, g = `[Channel${i + 1}]`, t = d.track;
  const over = h("canvas", { class: "wave-over" }) as HTMLCanvasElement;
  const elapsed = h("span", { class: "lcd-big" }), remain = h("span", { class: "lcd-big remain" });
  over.addEventListener("pointerdown", (e) => { if (!t) return; const r = over.getBoundingClientRect(); d.seek(((e.clientX - r.left) / r.width) * t.duration); });
  const draw = () => {
    if (!over.isConnected) return;
    const wf = t ? dj.waves.get(t.id) : undefined;
    paintOverview(over, wf, t ? d.pos / t.duration : 0, d, t);
    elapsed.textContent = t ? fmtTimeLong(d.pos) : "0:00.0";
    remain.textContent = t ? `-${fmtTimeLong(Math.max(0, t.duration - d.pos))}` : "-0:00.0";
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);

  const lead = leaderFor(d);
  const loopOn = (b: number) => !!d.loop && Math.abs(d.loop[1] - d.loop[0] - b * d.beatLen) < 0.01;
  const pitch = (d.rate - 1) / d.pitchRange;
  const pitchCol = h("div", { class: "pitch" },
    h("span", { class: "dim xs" }, "Tempo"),
    fader({ value: -pitch, min: -1, max: 1, def: 0, id: `${g}.rate`, learnOnly: true, label: "Tempo", onInput: (v) => { if (d.syncLock) { d.syncLock = false; d.bend(0); } d.setPitchFader(-v); d.retimeFx(); } }),
    h("span", { class: "lcd sm" }, `${d.rate >= 1 ? "+" : ""}${((d.rate - 1) * 100).toFixed(2)}%`),
    select(String(d.pitchRange), [["0.06", "6%"], ["0.08", "8%"], ["0.16", "16%"], ["0.5", "50%"]], (v) => { d.pitchRange = Number(v); app.render(); }, "xs"));

  const side = h("div", { class: "deck-side" },
    h("div", { class: "dsec" }, h("div", { class: "glabel row" }, "Hot cues", h("span", { class: "grow" }),
        button("Delete", () => { dj.delMode[i] = !dj.delMode[i]; app.render(); }, { class: `xs ghost cue-del ${dj.delMode[i] ? "on warn" : ""}`, title: "Tap a hot cue to delete it. Shift-click also deletes" })),
      h("div", { class: `hotcues ${dj.delMode[i] ? "deleting" : ""}` }, ...Array.from({ length: 8 }, (_, n) => {
        const cue = d.cues().find((c) => c.n === n);
        return button(h("span", null, h("b", null, String(n + 1)), cue ? h("small", null, (cue.end ? "Loop " : "") + fmtTime(cue.sec)) : null), (e) => {
          d.hotcue(n, e.shiftKey || dj.delMode[i]);
          if (dj.delMode[i] && !d.cues().some((c) => c.n >= 0)) dj.delMode[i] = false;
        }, { class: `cuepad ${cue ? "set" : ""}`, id: `${g}.hotcue_${n + 1}_activate`, learnOnly: true,
          title: cue ? (dj.delMode[i] ? "Delete this cue" : `Jump to ${fmtTime(cue.sec)}. Shift-click deletes`) : d.loop ? "Save this loop" : "Set a hot cue here" });
      }).map((b, n) => { if (d.cues().some((c) => c.n === n)) b.style.setProperty("--cue", cueColor(n)); return b; }))),
    h("div", { class: "dsec" }, h("div", { class: "glabel" }, "Loop"),
      h("div", { class: "loops" }, ...[1, 2, 4, 8, 16].map((b) => button(String(b), () => (loopOn(b) ? d.beatloop(null) : d.beatloop(b)), { class: `xs ${loopOn(b) ? "on" : ""}`, id: `${g}.beatloop_${b}_toggle`, learnOnly: true, title: `${b} beat loop` }))),
      h("div", { class: "loops" },
        button(h("span", null, icon("undo")), () => d.beatjump(-4), { class: "xs", id: `${g}.beatjump_4_backward`, learnOnly: true, title: "Jump back 4 beats" }),
        button(h("span", null, icon("redo")), () => d.beatjump(4), { class: "xs", id: `${g}.beatjump_4_forward`, learnOnly: true, title: "Jump forward 4 beats" }),
        button("-", () => {}, { class: "xs", title: "Nudge slower", hold: (dn) => (dn ? d.nudge(-0.04) : d.endNudge()) }),
        button("+", () => {}, { class: "xs", title: "Nudge faster", hold: (dn) => (dn ? d.nudge(0.04) : d.endNudge()) }))),
    h("div", { class: "dsec row" },
      button("KEY", () => d.setKeylock(!d.keylock), { class: `xs ${d.keylock ? "on" : ""}`, id: `${g}.keylock`, learnOnly: true, title: "Key lock: keep the musical key when the tempo changes" }),
      button("Q", () => { d.quantize = !d.quantize; app.render(); }, { class: `xs ${d.quantize ? "on" : ""}`, id: `${g}.quantize`, learnOnly: true, title: "Snap cues and loops to the beat grid" }),
      button("Studio", () => {
        if (!t) return;
        app.engine.setTempo(Math.round(d.bpm * 100) / 100);
        const toNext = (1 - d.phase()) * (60 / d.bpm);
        if (!app.engine.playing) app.engine.play(0, app.ctx.currentTime + toNext);
        app.render();
      }, { class: "xs ghost", title: "Set the studio tempo from this deck and start the studio on its next beat" })));

  const center = h("div", { class: "deck-center" },
    jog(d),
    h("div", { class: "deck-buttons" },
      button("CUE", () => {}, { class: "big-btn cue", id: `${g}.cue_default`, learnOnly: true, hold: (down) => (down ? d.cueDown() : d.cueUp()) }),
      button(needle(d.playing), () => playDeck(d), { class: `big-btn play ${d.playing ? "on" : ""}`, id: `${g}.play`, learnOnly: true, title: "Play / pause" }),
      button("SYNC", () => toggleSync(d), { class: `big-btn sync ${d.syncLock ? "on" : ""}`, id: `${g}.sync_enabled`, learnOnly: true, title: "Sync lock: follow the master deck's tempo and stay on its beat. Off: tap again" })),
    h("div", { class: "deck-buttons sm" },
      button("MASTER", () => setMaster(i), { class: `xs ${dj.master === i ? "on" : ""}`, id: `${g}.sync_leader`, learnOnly: true, title: "Make this the deck that synced decks follow" }),
      button("Beat sync", () => syncDeck(d), { class: "xs", id: `${g}.beatsync`, learnOnly: true, title: "Match tempo and beat once, without locking" })));

  return h("div", { class: `deck deck-${"ab"[i]} ${d.playing ? "playing" : ""}`, style: `--deck:${deckColor(i)}` },
    h("div", { class: "deck-head" },
      h("div", { class: "deck-letter" }, "AB"[i]),
      h("div", { class: "deck-title" }, h("strong", null, t ? t.title : "Empty deck"), h("span", { class: "muted" }, t ? t.artist || "Unknown artist" : "Load a track from the library below")),
      h("div", { class: "deck-bpm" }, h("span", { class: "lcd-bpm" }, t ? d.bpm.toFixed(2) : "--.--"), h("span", { class: "dim xs" }, "BPM"),
        h("span", { class: `key ${lead?.track && t && compatible(lead.track.key, t.key) ? "match" : ""}` }, t ? `${t.key} ${t.keyName}` : ""))),
    h("div", { class: "deck-time" }, elapsed, remain),
    over,
    h("div", { class: "deck-body" }, i === 0 ? [side, center, pitchCol] : [pitchCol, center, side]),
    fxUnit(d));
}

// Beat-synced effect unit plus filter resonance, one per deck.
function fxUnit(d: Deck): HTMLElement {
  const i = d.index;
  return h("div", { class: "fxunit" },
    h("span", { class: "glabel" }, "FX"),
    h("div", { class: "fx-types" }, ...DECK_FX.map(([v, label]) => button(label, () => { d.setFx({ type: v as DeckFx, on: true, amount: d.fxAmount || 0.5 }); app.render(); }, { class: `xs ${d.fx === v && d.fxOn ? "on" : d.fx === v ? "sel" : ""}` }))),
    h("div", { class: "fx-beats" }, ...[[0.25, "1/4"], [0.5, "1/2"], [1, "1"], [2, "2"], [4, "4"]].map(([b, l]) => button(String(l), () => { d.setFx({ beats: Number(b) }); app.render(); }, { class: `xs ${d.fxBeats === b ? "on" : ""}`, title: `${l} beat` }))),
    knob({ label: "Amount", size: "s", value: d.fxAmount, min: 0, max: 1, def: 0, id: `[EffectRack1_EffectUnit${i + 1}].mix`, learnOnly: true, fmt: (v) => `${Math.round(v * 100)}`, onInput: (v) => d.setFx({ amount: v, on: v > 0.01 }) }),
    button(d.fxOn ? "ON" : "OFF", () => { d.setFx({ on: !d.fxOn, amount: d.fxAmount || 0.5 }); app.render(); }, { class: `xs ${d.fxOn ? "on" : ""}`, id: `[Channel${i + 1}].fx_toggle`, learnOnly: true, title: "Effect on or off" }),
    knob({ label: "Filter Q", size: "s", value: dj.filterQ[i], min: 0.5, max: 12, def: 1.2, fmt: (v) => v.toFixed(1), onInput: (v) => { dj.filterQ[i] = v; d.setFilterQ(v); } }));
}

function channel(d: Deck): HTMLElement {
  const i = d.index, g = `[Channel${i + 1}]`, eq = dj.eq[i];
  const eqk = (band: "high" | "mid" | "low", label: string, n: number) => knob({ label, size: "s", value: eq[band], min: -26, max: 6, def: 0, bipolar: true,
    id: `[EqualizerRack1_${g}_Effect1].parameter${n}`, learnOnly: true, fmt: (v) => (v <= -25.5 ? "kill" : `${v.toFixed(1)}`), onInput: (v) => { eq[band] = v; d.setEq(eq); } });
  return h("div", { class: "djch", style: `--deck:${deckColor(i)}` },
    h("div", { class: "deck-letter sm" }, "AB"[i]),
    knob({ label: "Gain", size: "s", value: dj.trim[i], min: -12, max: 12, bipolar: true, def: 0, id: `${g}.pregain`, learnOnly: true, fmt: (v) => `${v.toFixed(1)}`, onInput: (v) => { dj.trim[i] = v; d.setTrim(v); } }),
    eqk("high", "High", 3), eqk("mid", "Mid", 2), eqk("low", "Low", 1),
    knob({ label: "Filter", size: "s", value: dj.filter[i], min: -1, max: 1, bipolar: true, def: 0, id: `[QuickEffectRack1_${g}].super1`, learnOnly: true, fmt: (v) => (Math.abs(v) < 0.02 ? "off" : v < 0 ? "LP" : "HP"), onInput: (v) => { dj.filter[i] = v; d.setFilter(v); } }),
    button(icon("headphones"), () => { d.setCue(!d.cueSend.gain.value); app.render(); }, { class: `xs ${d.cueSend.gain.value ? "on" : ""}`, id: `${g}.pfl`, learnOnly: true, title: "Send to headphones" }),
    h("div", { class: "fader-row" }, fader({ value: Math.sqrt(d.fader.gain.value), min: 0, max: 1, def: 1, id: `${g}.volume`, learnOnly: true, label: "Channel fader", onInput: (v) => d.setFader(v) }), meter(() => [peakDb(d.meter)])),
  );
}

async function setCueMode(mode: typeof dj.cueMode) {
  const ctx = app.ctx, eng = app.engine;
  dj.cueMode = mode;
  // Reset the main output routing first.
  eng.master.out.disconnect(ctx.destination);
  dj.cueBus!.disconnect();
  if (dj.cueEl) { dj.cueEl.pause(); dj.cueEl = null; }
  if (mode === "split") {
    // Master in the left ear, cue in the right: works with a single stereo output and a splitter cable.
    const merger = ctx.createChannelMerger(2);
    const mDown = ctx.createGain(), cDown = ctx.createGain();
    mDown.channelCount = 1; mDown.channelCountMode = "explicit"; mDown.channelInterpretation = "speakers";
    cDown.channelCount = 1; cDown.channelCountMode = "explicit"; cDown.channelInterpretation = "speakers";
    eng.master.out.connect(mDown).connect(merger, 0, 0);
    dj.cueBus!.connect(cDown).connect(merger, 0, 1);
    merger.connect(ctx.destination);
  } else {
    eng.master.out.connect(ctx.destination);
    if (mode === "device") {
      const dest = ctx.createMediaStreamDestination();
      dj.cueBus!.connect(dest);
      const el = new Audio();
      el.srcObject = dest.stream;
      const sink = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
      if (dj.cueDevice && sink.setSinkId) await sink.setSinkId(dj.cueDevice).catch(() => toast("Could not open that output device", "error"));
      await el.play().catch(() => {});
      dj.cueEl = el;
    }
  }
  app.render();
}

export function djView(): HTMLElement {
  if (!dj.ready) { setup(); return h("div", { class: "empty" }, "Starting decks..."); }
  const [a, b] = dj.decks;
  const xf = fader({ value: dj.xfader, min: 0, max: 1, def: 0.5, vertical: false, id: "[Master].crossfader", learnOnly: true, label: "Crossfader", onInput: (v) => { dj.xfader = v; applyXfader(); } });
  const eng = app.engine;
  const mixer = h("div", { class: "djmixer" },
    h("div", { class: "djchs" }, channel(a),
      h("div", { class: "djmaster" }, h("span", { class: "dim xs" }, "Main"), meter(() => [peakDb(eng.master.meterL), peakDb(eng.master.meterR)])),
      channel(b)),
    h("div", { class: "xf" }, h("span", { style: `color:${deckColor(0)}` }, "A"), xf, h("span", { style: `color:${deckColor(1)}` }, "B")),
    h("div", { class: "row center" },
      select(dj.curve, [["smooth", "Blend curve"], ["cut", "Scratch curve"]], (v) => { dj.curve = v; applyXfader(); }, "xs"),
      select(dj.cueMode, [["off", "Headphones off"], ["split", "Split cue (L main, R cue)"], ["device", "Cue on another output"]], (v) => setCueMode(v), "xs")),
    dj.cueMode === "device" ? outputPicker() : null,
    h("div", { class: "row center automix" },
      button("Auto sync", () => { dj.autoSync = !dj.autoSync; localStorage.setItem("openprod-autosync", dj.autoSync ? "1" : "0"); app.render(); }, { class: `xs ${dj.autoSync ? "on" : ""}`, title: "A deck that starts while another plays locks to it on the beat" }),
      dj.automix
        ? button(dj.automix.phase === "wait" ? "Waiting for the phrase..." : "Stop auto mix", stopAutomix, { class: "xs on warn", title: "Cancel the transition" })
        : button("Auto mix", () => startAutomix(), { class: "xs", title: "Start the other deck on the next phrase and blend into it with a bass swap" }),
      select(String(dj.automixBars), [["8", "8 bars"], ["16", "16 bars"], ["32", "32 bars"]], (v) => { dj.automixBars = Number(v); }, "xs")),
    h("div", { class: "row center recrow" },
      button(h("span", null, icon("rec"), dj.rec?.recording ? h("span", { class: "rec-time" }, "0:00") : "Record mix"), toggleRecord, { class: `xs rec ${dj.rec?.recording ? "on" : ""}`, title: "Record everything you hear to a file" }),
      dj.lastMix && !dj.rec?.recording ? button("Save", saveMix, { class: "xs", title: "Download the recording in the export format (set in Master or the file menu)" }) : null,
      dj.lastMix && !dj.rec?.recording ? button("To library", async () => { const t = await addBufferToLibrary(dj.lastMix!, `Mix ${new Date().toLocaleString()}`); if (t) toast("Mix added to the library"); }, { class: "xs ghost" }) : null),
  );
  return h("div", { class: "view-dj" },
    h("div", { class: "dj-waves" }, zoomWave(a), zoomWave(b)),
    h("div", { class: "decks" }, deckView(a), mixer, deckView(b)),
    h("div", { class: "dj-bottom" }, libraryView(), samplerPads()));
}

// Scrolling waveform with the beat grid, one per deck, stacked like most DJ software.
function zoomWave(d: Deck): HTMLElement {
  const c = h("canvas", { class: "wave-zoom" }) as HTMLCanvasElement;
  const t = d.track;
  c.addEventListener("pointerdown", (e) => {
    if (!t) return;
    c.setPointerCapture(e.pointerId);
    let lx = e.clientX, lt = performance.now();
    d.scratch(0);
    const move = (ev: PointerEvent) => {
      const now = performance.now(), dt = Math.max(1, now - lt);
      d.scratch((-(ev.clientX - lx) / 150) / (dt / 1000));
      lx = ev.clientX; lt = now;
    };
    c.addEventListener("pointermove", move);
    c.addEventListener("pointerup", () => { c.removeEventListener("pointermove", move); d.scratch(null); }, { once: true });
  });
  const draw = () => {
    if (!c.isConnected) return;
    paintZoom(c, t ? dj.waves.get(t.id) : undefined, d, t);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return h("div", { class: "zoomrow", style: `--deck:${deckColor(d.index)}` }, h("span", { class: "zl" }, "AB"[d.index]), c);
}

async function firePad(id: string) {
  const buf = await loadSample(app.ctx, `factory:${id}`);
  if (!buf) return;
  const lead = dj.decks.find((x) => x.playing && x.track);
  const wait = dj.padQ && lead ? ((1 - lead.phase()) % 1) * (60 / lead.bpm) : 0;
  const s = app.ctx.createBufferSource(), g = app.ctx.createGain();
  s.buffer = buf; g.gain.value = 0.7;
  s.connect(g).connect(app.engine.djBus);
  s.start(app.ctx.currentTime + 0.005 + (wait > 0.02 ? wait : 0));
}

function samplerPads(): HTMLElement {
  const hits = dj.pads;
  const fire = firePad;
  return h("div", { class: "dj-pads" },
    h("div", { class: "toolbar" }, h("strong", null, "Sampler"),
      button("Q", () => { dj.padQ = !dj.padQ; app.render(); }, { class: `xs ${dj.padQ ? "on" : ""}`, title: "Start pads on the next beat of the playing deck" })),
    h("div", { class: "padgrid" }, ...hits.map((id, n) => button(h("span", null, h("b", null, String(n + 1)), id.replace(/-/g, " ")), () => fire(id), { class: `djpad p${n % 4}`, id: `[Sampler${n + 1}].start_play`, learnOnly: true, title: "Play" }))));
}

function outputPicker() {
  const s = select(dj.cueDevice, [["", "Default output"]], (v) => { dj.cueDevice = v; setCueMode("device"); }, "xs");
  navigator.mediaDevices?.enumerateDevices().then((ds) => {
    for (const d of ds.filter((x) => x.kind === "audiooutput" && x.deviceId !== "default")) s.append(h("option", { value: d.deviceId, selected: d.deviceId === dj.cueDevice }, d.label || "Output device"));
  });
  return s;
}

function libraryView(): HTMLElement {
  const lead = dj.decks.find((d) => d.playing && d.track)?.track;
  const q = dj.libQuery.trim().toLowerCase();
  const pl = dj.playlists.find((p) => p.id === dj.libFilter);
  let list = dj.tracks;
  if (pl) list = pl.tracks.map((id) => dj.tracks.find((t) => t.id === id)).filter((t): t is DjTrack => !!t);
  const fits=(t:DjTrack)=>!!lead && compatible(lead.key,t.key) && Math.abs(t.bpm-lead.bpm)/lead.bpm<0.08;
  if (dj.libFilter === "key" && lead) list = list.filter(fits);
  if (dj.libFilter === "recent") list = [...list].sort((a, b) => b.added - a.added).slice(0, 25);
  if (q) list = list.filter((t) => `${t.title} ${t.artist} ${t.relative??""} ${t.key} ${t.keyName} ${Object.values(t.media?.tags??{}).join(" ")} ${t.format ?? ""}`.toLowerCase().includes(q));
  const { key, dir } = dj.sort;
  // Playlists keep their own order until a column is clicked.
  if (!pl || dj.sort.key !== "added") list = [...list].sort((a, b) => { const x = a[key] ?? "", y = b[key] ?? ""; return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * dir; });
  const th = (label: string, k?: typeof key) => h("th", { class: k ? "sortable" : "", onclick: k ? () => { dj.sort = { key: k, dir: dj.sort.key === k ? -dj.sort.dir : 1 }; app.render(); } : undefined }, label, k && dj.sort.key === k ? (dj.sort.dir > 0 ? " ^" : " v") : "");
  const addMenu = (t: DjTrack) => select("", [["", "+ List"], ...dj.playlists.map((p) => [p.id, p.name] as [string, string]), ["__new", "New playlist..."]], async (v) => {
    if (v === "__new") newPlaylist([t.id]);
    else { const p = dj.playlists.find((x) => x.id === v); if (p) await addToPlaylist(p, [t.id]); }
  }, "xs addlist");
  const rows = list.map((t) => {
    const tr = h("tr", { class: fits(t) ? "inkey" : "", draggable: "true", ondblclick: () => loadToDeck(t, dj.decks[0].playing && !dj.decks[1].playing ? 1 : 0) },
      h("td", { class: "ab" }, button("A", () => loadToDeck(t, 0), { class: "xs deck-a-btn" }), button("B", () => loadToDeck(t, 1), { class: "xs deck-b-btn" })),
      h("td", null, button(t.title, () => trackDetails(t), { class:"ghost xs", title:"Track details" })), h("td", { class: "muted" }, t.artist), h("td", { class: "num" }, t.bpm.toFixed(2)),
      h("td", { class: "num key-cell" }, `${t.key} ${t.keyName}`), h("td", { class: "num muted" }, fmtTime(t.duration)),
      h("td", { class: "num muted", title: t.peak !== undefined ? `True peak ${t.peak} dBTP` : "" }, t.lufs !== undefined && isFinite(t.lufs) ? t.lufs.toFixed(1) : ""),
      h("td", { class: "muted xs" }, (t.format ?? t.file.split(".").pop() ?? "").toUpperCase()),
      h("td", { class: "num muted" }, String(t.cues.length)),
      h("td", { class: "row-acts" }, addMenu(t),
        pl ? button(icon("x"), async () => { pl.tracks = pl.tracks.filter((id) => id !== t.id); await library.putPlaylist(pl); app.render(); }, { class: "xs ghost", title: `Remove from ${pl.name}` })
          : button(icon("x"), async () => {
            if (!confirm(`Remove ${t.title} from the library?`)) return;
            await library.remove(t.id); dj.tracks = dj.tracks.filter((x) => x !== t);
            for (const p of dj.playlists) if (p.tracks.includes(t.id)) { p.tracks = p.tracks.filter((id) => id !== t.id); await library.putPlaylist(p); }
            app.render();
          }, { class: "xs ghost", title: "Remove from library" })));
    tr.addEventListener("dragstart", (e) => e.dataTransfer?.setData("text/openprod-track", t.id));
    return tr;
  });
  const folder = (id: string, label: string, n: number) => h("button", { class: `br-cat ${dj.libFilter === id ? "on" : ""}`, onclick: () => { if (dj.libFilter !== id) { dj.libFilter = id; app.render(); } } }, label, h("span", { class: "dim" }, ` ${n}`));
  const plItem = (p: Playlist) => {
    const b = folder(p.id, p.name, p.tracks.length);
    b.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("text/openprod-track")) { e.preventDefault(); b.classList.add("drop"); } });
    b.addEventListener("dragleave", () => b.classList.remove("drop"));
    b.addEventListener("drop", (e) => { e.preventDefault(); e.stopPropagation(); b.classList.remove("drop"); const id = e.dataTransfer?.getData("text/openprod-track"); if (id) addToPlaylist(p, [id]); });
    b.addEventListener("dblclick", () => ask("Rename playlist", p.name, async (n) => { p.name = n; await library.putPlaylist(p); app.render(); }));
    return b;
  };
  const search = h("input", { class: "br-search", type: "search", placeholder: "Search tracks", value: dj.libQuery, oninput: (e: Event) => {
    dj.libQuery = (e.target as HTMLInputElement).value;
    requestAnimationFrame(() => { app.render(); const s = document.querySelector<HTMLInputElement>(".lib .br-search"); if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); } });
  } });
  const listName = pl ? pl.name : "library";
  const zone = h("div", { class: "lib" },
    h("nav", { class: "lib-side" },
      h("div", { class: "glabel" }, "Collection"),
      folder("all", "All tracks", dj.tracks.length),
      folder("key", "Fits the playing deck", lead ? dj.tracks.filter(fits).length : 0),
      folder("recent", "Recently added", Math.min(25, dj.tracks.length)),
      h("div", { class: "glabel row" }, "Playlists", h("span", { class: "grow" }), button(icon("plus"), () => newPlaylist(), { class: "xs ghost", title: "New playlist. Drag tracks onto a playlist to add them" })),
      ...dj.playlists.map(plItem),
      pl ? button("Delete this playlist", async () => { if (!confirm(`Delete the playlist ${pl.name}? The tracks stay in the library.`)) return; await library.removePlaylist(pl.id); dj.playlists = dj.playlists.filter((x) => x !== pl); dj.libFilter = "all"; app.render(); }, { class: "xs ghost" }) : null,
      h("div", { class: "glabel" }, "USB and folders"),
      button("Export to USB...", exportUsb, { class: "xs", title: "Copies the music, playlists, Rekordbox XML, Traktor NML and Serato crates to a drive or folder" }),
      button("Import USB or folder...", () => importFolder(), { class: "xs ghost", title: "Audio files plus any M3U playlists, Serato crates and Rekordbox XML on it" }),
      h("div", { class: "glabel" }, `Export ${listName}`),
      button("Rekordbox XML", () => download("openprod-rekordbox.xml", toRekordboxXml(list, dj.folder, pl?.name ?? "OpenProd"), "application/xml"), { class: "xs ghost", title: "BPM, grid, key, hot cues and loops" }),
      button("Traktor NML", () => download("openprod-collection.nml", toTraktorNml(list, dj.folder), "application/xml"), { class: "xs ghost" }),
      button("M3U playlist", () => download(`${pl?.name ?? "openprod"}.m3u8`, toM3u(list, dj.folder), "audio/x-mpegurl"), { class: "xs ghost", title: "Serato, Engine DJ, VirtualDJ, Mixxx and others" }),
      button("Import Rekordbox XML", async () => {
        const [f] = await pickFile(".xml");
        if (!f) return;
        let rows;
        try {
          if(f.size>4194304) throw Error();
          rows = fromRekordboxXml(await f.text());
        } catch { toast("Choose a valid rekordbox collection up to 4 MiB.", "error");return; }
        let n = 0;
        for (const [t,r] of matchCollection(dj.tracks,rows)) {
          applyImport(t,r);
          await library.put(t);
          n++;
        }
        toast(`Updated ${n} of ${rows.length} tracks (unique matches)`);
        app.render();
      }, { class: "xs ghost" }),
      h("label", { class: "xs muted", title: "Where these files live on your computer, for the XML and NML exports. USB exports fill this in themselves." }, "Music folder",
        h("input", { class: "path-in", value: dj.folder, onchange: (e: Event) => { dj.folder = (e.target as HTMLInputElement).value; localStorage.setItem("openprod-music-folder", dj.folder); } }))),
    h("div", { class: "lib-main" },
      h("div", { class: "toolbar" }, search,
        button(h("span", null, icon("plus"), "Import audio"), async () => importFiles(await pickFile("audio/*,.aif,.aiff,.flac,.m4a,.opus", true)), { class: "xs" }),
        h("span", { class: "muted xs" }, dj.busy || `${list.length} of ${dj.tracks.length} tracks. MP3, WAV, AIFF, FLAC, AAC, OGG, Opus. Drop files or folders here.`)),
      h("div", { class: "lib-list" }, dj.tracks.length ? h("table", { class: "libtable" }, h("thead", null, h("tr", null, th(""), th("Title", "title"), th("Artist", "artist"), th("BPM", "bpm"), th("Key", "key"), th("Time", "duration"), th("LUFS", "lufs"), th("Type", "format"), th("Cues"), th(""))), h("tbody", null, ...rows))
        : h("div", { class: "empty" }, "No tracks yet. Import audio files, a folder or a USB drive, or drop them here. Files stay in this browser."))));
  zone.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); zone.classList.add("drop"); } });
  zone.addEventListener("dragleave", () => zone.classList.remove("drop"));
  zone.addEventListener("drop", async (e) => {
    if (!e.dataTransfer?.types.includes("Files")) return;
    e.preventDefault(); zone.classList.remove("drop");
    // Folders dropped from the desktop come through as entries; walk them like a USB import.
    const items = [...(e.dataTransfer?.items ?? [])].map((i) => i.webkitGetAsEntry?.()).filter((x): x is FileSystemEntry => !!x);
    if (items.some((x) => x.isDirectory)) importFolder(await entriesToFiles(items));
    else importFiles([...(e.dataTransfer?.files ?? [])]);
  });
  return zone;
}

async function entriesToFiles(entries: FileSystemEntry[]): Promise<File[]> {
  const out: File[] = [];
  const walk = async (e: FileSystemEntry, path: string): Promise<void> => {
    if (e.isFile) {
      const f = await new Promise<File>((res, rej) => (e as FileSystemFileEntry).file(res, rej));
      Object.defineProperty(f, "relPath", { value: path + e.name });
      out.push(f);
    } else if (e.isDirectory) {
      const reader = (e as FileSystemDirectoryEntry).createReader();
      for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
        if (!batch.length) break;
        for (const c of batch) await walk(c, `${path}${e.name}/`);
      }
    }
  };
  for (const e of entries) await walk(e, "");
  return out;
}

// ---------- waveform painting ----------

function colorFor(l: number, m: number, hi: number) {
  if (a11y.vision !== "normal") {
    // Bass orange, highs blue: distinct for every kind of color vision.
    const s2 = l + m + hi + 1;
    return `rgb(${Math.min(255, 80 + (l / s2) * 260)},${Math.min(255, 90 + (m / s2) * 200)},${Math.min(255, 90 + (hi / s2) * 330)})`;
  }
  // Bass reads red-orange, mids green, highs blue-white, like most DJ software.
  const s = l + m + hi + 1;
  return `rgb(${Math.min(255, 60 + (l / s) * 300)},${Math.min(255, 60 + (m / s) * 330)},${Math.min(255, 90 + (hi / s) * 360)})`;
}

function paintOverview(c: HTMLCanvasElement, wf: Wave | undefined, frac: number, d: Deck, t: DjTrack | null) {
  const dpr = devicePixelRatio || 1, w = c.clientWidth, hh = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr); }
  const g = c.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hh);
  if (!wf || !t) return;
  const n = wf.low.length, col = deckColor(d.index);
  for (let x = 0; x < w; x++) {
    const a = Math.floor((x / w) * n), b = Math.max(a + 1, Math.floor(((x + 1) / w) * n));
    let l = 0, m = 0, hi = 0;
    for (let k = a; k < b; k++) { l = Math.max(l, wf.low[k]); m = Math.max(m, wf.mid[k]); hi = Math.max(hi, wf.high[k]); }
    const amp = Math.max(l, m, hi) / 255;
    g.fillStyle = col;
    g.globalAlpha = x / w < frac ? 0.35 : 0.95;
    g.fillRect(x, hh / 2 - (amp * hh) / 2, 1, amp * hh);
  }
  g.globalAlpha = 1;
  for (const cue of t.cues) { g.fillStyle = cue.n >= 0 ? cueColor(cue.n) : tc("text"); g.fillRect((cue.sec / t.duration) * w, 0, 2, hh); }
  if (d.loop) { g.fillStyle = tc("accent"); g.globalAlpha = 0.3; g.fillRect((d.loop[0] / t.duration) * w, 0, Math.max(2, ((d.loop[1] - d.loop[0]) / t.duration) * w), hh); g.globalAlpha = 1; }
  g.fillStyle = tc("text"); g.fillRect(frac * w, 0, 2, hh);
}

function paintZoom(c: HTMLCanvasElement, wf: Wave | undefined, d: Deck, t: DjTrack | null) {
  const dpr = devicePixelRatio || 1, w = c.clientWidth, hh = c.clientHeight;
  if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr); }
  const g = c.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hh);
  if (!wf || !t) {
    g.fillStyle = tc("dim"); g.font = `11px ${getComputedStyle(c).fontFamily}`; g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(`Deck ${"AB"[d.index]} is empty`, w / 2, hh / 2);
    return;
  }
  const px = 1.5, cols = wf.low.length; // 100 columns per second
  const center = d.posNow() * 100;
  for (let x = 0; x < w; x += px) {
    const k = Math.floor(center + (x - w / 2) / px);
    if (k < 0 || k >= cols) continue;
    const l = wf.low[k], m = wf.mid[k], hi = wf.high[k];
    g.fillStyle = colorFor(l, m, hi);
    const lh = (l / 255) * hh * 0.48, mh = (m / 255) * hh * 0.4, th = (hi / 255) * hh * 0.3;
    const top = Math.max(lh, mh, th);
    g.fillRect(x, hh / 2 - top, px, top * 2);
  }
  // Beat grid, bars brighter.
  const bl = 60 / t.bpm;
  const first = Math.ceil((d.pos - (w / 2 / px) / 100 - t.firstBeat) / bl);
  g.fillStyle = tc("text");
  for (let k = first; ; k++) {
    const sec = t.firstBeat + k * bl;
    const x = w / 2 + (sec * 100 - center) * px;
    if (x > w) break;
    g.globalAlpha = k % 4 === 0 ? 0.6 : 0.18;
    g.fillRect(x, 0, 1, k % 4 === 0 ? hh : 8);
    g.fillRect(x, hh - (k % 4 === 0 ? 0 : 8), 1, 8);
  }
  g.globalAlpha = 1;
  if (d.loop) {
    g.fillStyle = tc("accent"); g.globalAlpha = 0.18;
    const x0 = w / 2 + (d.loop[0] * 100 - center) * px, x1 = w / 2 + (d.loop[1] * 100 - center) * px;
    g.fillRect(x0, 0, x1 - x0, hh); g.globalAlpha = 1;
  }
  g.font = `600 10px ${getComputedStyle(c).fontFamily}`;
  for (const cue of t.cues) {
    const x = w / 2 + (cue.sec * 100 - center) * px;
    g.fillStyle = cue.n >= 0 ? cueColor(cue.n) : tc("text");
    g.fillRect(x, 0, 2, hh);
    if (cue.n >= 0) { g.fillRect(x, 0, 14, 13); g.fillStyle = "#000"; g.fillText(String(cue.n + 1), x + 4, 10); }
  }
  g.fillStyle = deckColor(d.index); g.fillRect(w / 2 - 1, 0, 2, hh);
}

// ---------- scripting ----------
// The DJ side of window.openprodApi. Decks are 0 (A) and 1 (B).
export const djApi = {
  ready: () => setup(),
  tracks: () => dj.tracks.map(({ id, title, artist, bpm, key, keyName, keySource, firstBeat, duration, lufs, format }) => ({ id, title, artist, bpm, key, keyName, keySource, firstBeat, duration, lufs, format })),
  playlists: () => dj.playlists.map((p) => ({ id: p.id, name: p.name, tracks: [...p.tracks] })),
  async newPlaylist(name: string, ids: string[] = []) { const p: Playlist = { id: uid("p"), name, tracks: ids }; dj.playlists.push(p); await library.putPlaylist(p); app.render(); return p.id; },
  async importFiles(files: File[]) { const m = await importFiles(files, true); return [...m.values()].map((t) => t.id); },
  async addBuffer(b: AudioBuffer, title: string, artist = "") { return (await addBufferToLibrary(b, title, artist))?.id; },
  // By id, exact title, "Artist - Title", or the start of a title ("Night Drive" finds "Night Drive (master)").
  find(q: string) {
    const l = q.toLowerCase();
    return dj.tracks.find((t) => t.id === q || t.title.toLowerCase() === l || `${t.artist} - ${t.title}`.toLowerCase() === l)
      ?? dj.tracks.find((t) => t.title.toLowerCase().startsWith(l));
  },
  async load(deck: number, q: string) { await setup(); const t = djApi.find(q); if (!t) throw new Error(`No track "${q}" in the library`); await loadToDeck(t, deck); app.render(); return t.id; },
  play(deck: number) { const d = dj.decks[deck]; if (!d.playing) playDeck(d); app.render(); },
  pause(deck: number) { dj.decks[deck].pause(); app.render(); },
  seekBeat(deck: number, beat: number) { const d = dj.decks[deck]; if (d.track) d.seek(d.track.firstBeat + beat * d.beatLen); },
  sync(deck: number, on = true) { const d = dj.decks[deck]; if (d.syncLock !== on) toggleSync(d); },
  master(deck: number | null) { dj.master = deck; app.render(); },
  xfader(v: number) { dj.xfader = Math.min(1, Math.max(0, v)); applyXfader(); app.render(); },
  eq(deck: number, band: "low" | "mid" | "high", db: number) { dj.eq[deck][band] = db; dj.decks[deck].setEq(dj.eq[deck]); app.render(); },
  filter(deck: number, v: number) { dj.filter[deck] = v; dj.decks[deck].setFilter(v); app.render(); },
  fader(deck: number, v: number) { dj.decks[deck].setFader(v); app.render(); },
  hotcue(deck: number, n: number) { dj.decks[deck].hotcue(n); app.render(); },
  automix(bars = 16, targetBeat?: number) { dj.automixBars = bars; startAutomix(targetBeat); },
  get mixing() { return dj.automix ? { phase: dj.automix.phase, bars: dj.automix.bars } : null; },
  state: () => dj.decks.map((d) => ({ track: d.track?.title ?? null, playing: d.playing, bpm: d.bpm, sync: d.syncLock, launch: d.launchReport ? { ...d.launchReport } : null, beat: d.track ? (d.posNow() - d.track.firstBeat) / d.beatLen : 0 })),
  async record(on: boolean) { if (!!dj.rec?.recording !== on) await toggleRecord(); return dj.lastMix; },
  get lastMix() { return dj.lastMix; },
};

function trackDetails(t:DjTrack) {
  const m=t.media, tags=m?.tags??{}, a=t.analysis;
  const row=(label:string,value?:string|number)=>[h("dt",null,label),h("dd",null,value??"Unknown")];
  const format=m?.compressed && t.size && t.duration
    ? Math.round(t.size*8/t.duration/1000)+" kb/s file average · "+(m.vbr?"VBR":"rate mode unknown")
    : m?.bits ? m.bits+" bit" : "Depth unknown";
  const note=h("p",{role:"status"});
  const bpm=h("input",{type:"number",min:20,max:400,step:"any",value:t.bpm,"aria-label":"Grid BPM"});
  const start=h("input",{type:"number",min:0,max:t.duration,step:"any",value:t.firstBeat,"aria-label":"First beat"});
  const key=h("input",{value:t.key,maxLength:6,"aria-label":"Camelot key"});
  const busy=()=>anyDeckPlaying() || app.engine.playing || !!dj.rec?.recording;
  const save=button("Save corrections",async()=>{
    const code=camelot(key.value);
    if(busy()){note.textContent="Pause the decks before editing.";return;}
    if(!code || !bpm.value || !start.value || !bpm.checkValidity() || !start.checkValidity() || start.valueAsNumber>=t.duration){
      note.textContent="Check tempo, first beat and Camelot key.";return;
    }
    const next={...t};
    if(code!==t.key){ next.key=code;next.keyName=keyName(code);next.keySource="manual"; }
    if(bpm.valueAsNumber!==t.bpm || start.valueAsNumber!==t.firstBeat){
      next.bpm=bpm.valueAsNumber;next.firstBeat=start.valueAsNumber;next.gridSource="manual";delete next.grid;delete next.average;
    }
    try { await library.put(next); Object.assign(t,next); dialog.close();app.render(); }
    catch {note.textContent="Could not save corrections.";}
  },{class:"primary"});
  const redo=button("Reanalyze",async()=>{
    if(busy()){note.textContent="Pause the decks before analysis.";return;}
    redo.disabled=save.disabled=true;
    note.textContent="Analyzing local audio…";
    try {
      const blob=await library.audio(t.id);
      if(!blob || blob.size>128*1024*1024) throw Error();
      const data=await blob.arrayBuffer(),media=mediaInfo(new Uint8Array(data));
      const b=await decodeFile(app.ctx,data,t.file);
      if(b.duration>1200 || b.length>60e6 || b.numberOfChannels>8) throw Error();
      if (busy() || !dialog.open) {note.textContent="Pause playback before analysis.";return;}
      const r=await analyze(b,uid("analysis"));
      if(!dialog.open || busy()) {note.textContent="Paused. Retry with decks stopped.";return;}
      const next={...t,media,analysis:facts(r),decoded:{rate:b.sampleRate,channels:b.numberOfChannels},...r.loud};
      if(t.gridSource==="audio"){next.bpm=r.tempo.bpm;next.firstBeat=r.tempo.firstBeat;}
      if(t.keySource==="audio")Object.assign(next,importedKey(undefined,r.key));
      await rememberWave(t.id,r.wf);
      await library.put(next);Object.assign(t,next);
      dialog.close();app.render();trackDetails(t);
    } catch {note.textContent="Analysis failed. Check the local file.";}
    finally {redo.disabled=save.disabled=false;}
  });
  const art=m?.cover && ["image/png","image/jpeg"].includes(m.cover.type) ? URL.createObjectURL(m.cover) : "";
  const session=localSession(t);
  const preview=h("output",{"aria-live":"polite"});
  const options=(["metadata.read","cues.read"] as const).map(cap=>{
    const toggle=h("input",{type:"checkbox"});
    toggle.onchange=()=>{
      if(toggle.checked) session.grant(cap);
      else {session.revoke(cap);preview.textContent="";}
    };
    return h("label",null,toggle,cap==="metadata.read"?"Title, artist, BPM and key":"Cue and loop times");
  });
  const permissions=h("details",null,h("summary",null,"Local adapter preview"),
    h("p",null,"Read this track only. No network. Closing disconnects."),options,
    h("div",{class:"bench-line"},button("Preview allowed data",async()=>{
      preview.textContent="";
      try {
        const parts=[];
        if(options[0].querySelector("input")!.checked){
          const data=await session.read("metadata.read",t.id);
          parts.push([data.title,data.artist,data.bpm+" BPM",data.key].filter(Boolean).join(" · "));
        }
        if(options[1].querySelector("input")!.checked){
          const cues=await session.read("cues.read",t.id);
          parts.push(cues.map(c=>c.sec+" s"+(c.end?" to "+c.end+" s":"")).join(", ")||"No cues");
        }
        preview.textContent=parts.join(" / ")||"No access granted";
      } catch {preview.textContent="Read unavailable. Check permissions or session quota.";}
    }), button("Disconnect",()=>{session.disconnect();dialog.close();})),preview);
  const dialog=h("dialog",{class:"track-info","aria-label":"Track details"},
    h("div",{class:"bench-line"},art?h("img",{src:art,alt:"Embedded cover",width:72,height:72}):h("small",null,"No artwork"),
      h("h2",null,t.title),button("Close",()=>dialog.close())),
    h("dl",null,
      row("Artist",t.artist||undefined),row("Album artist",tags.albumArtist),row("Album",tags.album),
      row("Genre / year",[tags.genre,tags.year].filter(Boolean).join(" · ")||undefined),row("ISRC",tags.isrc),
      row("Title / artist source",[tags.title?"tag":"filename",tags.artist?"tag":t.artist?"filename":"missing"].join(" / ")),
      row("File",t.relative??t.file),row("Audio",[m?.container??"Unknown container",m?.codec??"Unknown codec",format].join(" · ")),
      row("Source",m?.rate?m.rate+" Hz · "+m.channels+" ch":undefined),
      row("Playback",t.decoded?t.decoded.rate+" Hz · "+t.decoded.channels+" ch · "+t.duration.toFixed(2)+" s":undefined),
      row("Levels",t.peak!==undefined?t.lufs+" LUFS · "+t.peak+" dBTP"+(a?.fullScale?" · full-scale sample":""):undefined),
      row("Tags",[t.score?.bpm??tags.bpm,t.score?.key||tags.key].filter(Boolean).join(" · ")||"No tempo or key tag"),
      row("Playing key",t.key+" "+t.keyName),
      t.curated && row("XML key",t.curated.key||"Unknown"),
      t.grid && t.grid.length>1 ? row("Tempo grid",t.grid.length+" anchors · "+t.grid.map(a=>a.bpm).slice(0,8).join(" → ")+" BPM. Deck uses the first tempo only. Editing the grid exports a single tempo.") : null,
      row("Grid / key source",(t.gridSource??"unknown")+" / "+(t.keySource??"unknown")),
      row("Audio estimate",a?(a.confidence?a.bpm+" BPM · confidence "+a.confidence.toFixed(2):"No pulse · 120 BPM fallback")+" · "+(a.fit?a.key+" · key fit "+a.fit.toFixed(2):"No tonal evidence"):undefined),
      row("Cues and loops",t.cues.map(c=>(c.n<0?"Memory":c.n+1)+" at "+c.sec.toFixed(2)+(c.end?" to "+c.end.toFixed(2):"")+" s").join(", ")||"None")),
    h("small",null,(a?.varying?"Tempo may vary. ":"")+"Single tempo grid. Verify the downbeat and half or double tempo by ear. Key fit measures correlation, not certainty."),
    h("div",{class:"zone-grid"},h("label",null,"BPM",bpm),h("label",null,"First beat (s)",start),h("label",null,"Camelot",key)),
    h("div",{class:"bench-line"},button("Half",()=>bpm.value=String(bpm.valueAsNumber/2)),button("Double",()=>bpm.value=String(bpm.valueAsNumber*2)),redo,save),note,permissions);
  dialog.onclose=()=>{session.disconnect();if(art)URL.revokeObjectURL(art);dialog.remove();};
  document.body.append(dialog);
  dialog.showModal();
}
