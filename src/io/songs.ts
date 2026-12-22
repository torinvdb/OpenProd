import { validRecipe } from "../songs/generate.ts";
import { FX_DEFAULTS } from "../core/fx-spec.ts";
import { maxRoutes, validRoute } from "../core/routing.ts";
import { groupIds, uid, type Project } from "../core/project.ts";

export interface SongFile { id: string; project: Project; updated: number; manual: boolean }
interface Book { version: 1; active: string; songs: SongFile[] }
const key = "openprod-songs-v1";
export const saveError = "Save failed. Export your project before leaving.";

// Keep identity outside v1 project data. One atomic write updates both the song and
// the reopen pointer. Sample blobs stay in the existing IndexedDB audio store.
export function readBook(): Book {
  const raw = localStorage.getItem(key);
  if (raw) {
    const book: Book = JSON.parse(raw);
    if (book.version !== 1 || !Array.isArray(book.songs) || !book.songs.some(s => s.id === book.active))
      throw new Error("Cannot read the song library");
    parseProject(JSON.stringify(book.songs.find(s => s.id === book.active)!.project));
    return book;
  }
  const old = localStorage.getItem("openprod-project");
  const songs = old ? [{ id: "legacy", project: parseProject(old), updated: 0, manual: false }] : [];
  return { version: 1, active: old ? "legacy" : "", songs };
}

export function lastSong() {
  const book = readBook();
  return book.songs.find(s => s.id === book.active);
}

export function writeSong(project: Project, id = uid("song"), manual = true, activate = true) {
  const book = readBook();
  const song = { id, project, manual, updated: Date.now() };
  book.songs = [song, ...book.songs.filter(s => s.id !== id)];
  if (activate || !book.active) book.active = id;
  localStorage.setItem(key, JSON.stringify(book));
  return id;
}

export function parseProject(raw: string): Project {
  const p: Project = JSON.parse(raw);
  const bad = () => { throw new Error("Invalid OpenProd project. Your current song is unchanged."); };
  if (p?.version !== 1 || typeof p.name !== "string" || !Array.isArray(p.tracks) || !Array.isArray(p.scenes) ||
      !Array.isArray(p.sig) || !(p.bpm > 0 && p.bpm <= 300) || !Number.isFinite(p.master?.vol) ||
      ![p.master?.ceiling, p.master?.eqLow, p.master?.eqHigh, p.master?.glue, p.swing, ...p.sig].every(Number.isFinite) || !Number.isFinite(p.arrangeLen)) bad();
  if (p.generator !== undefined) {
    const g=p.generator;
    if (!g || !validRecipe(g.recipe) || !["Loop","Beat","Song"].includes(g.form) || typeof g.name!=="string" ||
        g.name.length>40 || !Number.isInteger(g.seed) || g.seed<0 || g.seed>999999) bad();
  }
  if (p.groups !== undefined) {
    if (!p.groups || typeof p.groups !== "object" || Array.isArray(p.groups)) bad();
    for (const [key, g] of Object.entries(p.groups)) {
      if (!groupIds.some(id => id === key) || !g || !Number.isFinite(g.vol) || g.vol < -60 || g.vol > 6 ||
        typeof g.mute !== "boolean" || typeof g.solo !== "boolean" || !["Off","Warm","Dark","Bright"].includes(g.insert)) bad();
    }
  }
  const ids = new Set<string>();
  for (const t of p.tracks) {
    if (!t.id || ids.has(t.id) || typeof t.name !== "string" || !Array.isArray(t.slots) || !Array.isArray(t.lane) ||
        !Array.isArray(t.fx) || !t.instrument?.params || !["synth","drums","sampler","midi","audio"].includes(t.instrument.type) ||
        ![t.vol,t.pan,t.sendA,t.sendB].every(Number.isFinite)) bad();
    if (t.group !== undefined && (!groupIds.includes(t.group) || !p.groups?.[t.group])) bad();
    ids.add(t.id);
    const i = t.instrument;
    if (i.type === "drums" && (!Array.isArray(i.params.pads) || i.params.pads.some(d => !d || typeof d.name !== "string"))) bad();
    if (i.type === "synth" && ![i.params.a, i.params.r, i.params.gain, i.params.cutoff, i.params.unison].every(Number.isFinite)) bad();
    if (i.type === "synth") {
      const { routes, frameB, morph, harmonics } = i.params;
      if (routes !== undefined && (!Array.isArray(routes) || routes.length > maxRoutes || !routes.every(validRoute))) bad();
      if (frameB !== undefined && (!harmonics || !Array.isArray(frameB) || frameB.length !== 8 ||
          !frameB.every(x => Number.isFinite(x) && x >= 0 && x <= 1))) bad();
      if (morph !== undefined && (!Number.isFinite(morph) || morph < 0 || morph > 1)) bad();
    }
    if (i.type === "sampler") {
      const { layered, zones } = i.params;
      if (layered !== undefined && typeof layered !== "boolean") bad();
      if (layered) {
        if (!Array.isArray(zones) || !zones.length) bad();
        for (const z of zones ?? []) {
          if (!z || typeof z.s !== "string" || !z.s || (z.name !== undefined && typeof z.name !== "string")) bad();
          const { lo, hi, root, vlo, vhi, gain = 1, start = 0, end = 1, seamMs = 0 } = z;
          if (![lo, hi, root].every(Number.isInteger) || lo < 0 || hi > 127 || lo > hi || root < 0 || root > 127 ||
            ![vlo,vhi,gain,start,end,seamMs].every(Number.isFinite) || vlo < 0 || vhi > 1 || vlo > vhi ||
            gain < 0 || gain > 2 || start < 0 || end > 1 || start >= end || seamMs < 0 || seamMs > 30 ||
            (z.loop !== undefined && typeof z.loop !== "boolean")) bad();
        }
      }
      const { start = 0, end = 1, seamMs = 0 } = i.params;
      if (![start, end, seamMs].every(Number.isFinite) || start < 0 || start >= end || end > 1 || seamMs < 0 || seamMs > 30) bad();
    }
    if (i.type === "synth" && i.params.harmonics && (!Array.isArray(i.params.harmonics) ||
        i.params.harmonics.length > 8 || !i.params.harmonics.every(x => Number.isFinite(x) && x >= 0 && x <= 1))) bad();
    if (i.type === "sampler" && i.params.zones && !Array.isArray(i.params.zones)) bad();
    for (const a of t.auto ?? []) if (!Array.isArray(a.points) || a.points.some(pair => !pair.every(Number.isFinite))) bad();
    if (t.pool !== undefined && !Array.isArray(t.pool)) bad();
    for (const clip of [...t.slots, ...(t.pool ?? [])]) {
      if (clip === null) continue;
      if (clip.audio) {
        const a = clip.audio;
        if (typeof a.s !== "string" || ![a.off, a.gain, a.fadeIn, a.fadeOut, a.bpm ?? 1, a.semis ?? 0].every(Number.isFinite) ||
            !["off", "stretch", "repitch"].includes(a.warp) || (a.takes !== undefined && !Array.isArray(a.takes))) bad();
      }
      if (!clip.id || !Number.isFinite(clip.len) || clip.len <= 0 || !Array.isArray(clip.notes) ||
          clip.notes.some(n => ![n.t,n.p,n.v,n.d].every(Number.isFinite))) bad();
    }
    for (const l of t.lane) if (![l.start,l.len,l.off ?? 0].every(Number.isFinite)) bad();
    for (const fx of t.fx) if (!fx.p || !Object.values(fx.p).every(Number.isFinite) || (fx.type === "reverb" && fx.p.size > 12) || !(fx.type in FX_DEFAULTS)) bad();
  }
  return p;
}
