import { validRecipe } from "../songs/generate.ts";
import { FX_DEFAULTS } from "../core/fx-spec.ts";
import { maxRoutes, validRoute } from "../core/routing.ts";
import { validNoteFx } from "../core/midi-fx.ts";
import { validSig } from "../core/time.ts";
import { groupIds, uid, type Project } from "../core/project.ts";

// Songs live in IndexedDB, which has room for as many as the disk allows. A copy of every song stays in memory,
// so the rest of the program reads the library without waiting. Recorded audio is in its own store.
export interface SongFile { id: string; name: string; updated: number; manual: boolean; readonly project: Project }
interface Book { version: 1; active: string; songs: SongFile[] }
type Row = { id: string; name: string; updated: number; manual: boolean; json: string };
const OLD = "openprod-songs-v1", OLDEST = "openprod-project", LAST = "openprod-unsaved";
export const saveError = "Save failed. Export your project before leaving.";

let rows = new Map<string, Row>(), active = "", db: IDBDatabase | null = null;
let queue: Promise<unknown> = Promise.resolve();
const unsaved = new Set<string>(); // songs whose latest version is not on the disk yet

const wait = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const settled = (t: IDBTransaction) => new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onabort = t.onerror = () => rej(t.error ?? new Error(saveError)); });
const connect = () => new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open("openprod-songs", 1), stuck = setTimeout(() => rej(new Error("Song storage did not open")), 5000);
  r.onupgradeneeded = () => { r.result.createObjectStore("songs", { keyPath: "id" }); r.result.createObjectStore("meta"); };
  r.onsuccess = () => { clearTimeout(stuck); r.result.onclose = () => { db = null; }; res(r.result); };
  r.onerror = () => { clearTimeout(stuck); rej(r.error); };
});
const row = (id: string, project: Project, manual: boolean, updated: number): Row => ({ id, name: project.name, manual, updated, json: JSON.stringify(project) });

async function put(list: Row[]) {
  db ??= await connect();
  const t = db.transaction(["songs", "meta"], "readwrite");
  for (const r of list) t.objectStore("songs").put(r);
  t.objectStore("meta").put(active, "active");
  await settled(t);
}

// Reads the library. Call before showing songs, and again to see what another tab saved.
export async function openBook() {
  await queue.catch(() => {});
  db ??= await connect();
  const t = db.transaction(["songs", "meta"]), all = wait(t.objectStore("songs").getAll()), now = wait(t.objectStore("meta").get("active"));
  const next = new Map(((await all) as Row[]).map((r) => [r.id, r]));
  for (const id of unsaved) { const r = rows.get(id); if (r) next.set(id, r); }
  active = active && next.has(active) ? active : ((await now) as string | undefined) ?? "";
  rows = next;
  await takeOver();
  const raw = localStorage.getItem(LAST);
  if (raw) {
    // The page closed before its last change reached the disk.
    try { const r = JSON.parse(raw) as Row; parseProject(r.json); if (r.updated > (rows.get(r.id)?.updated ?? 0)) { rows.set(r.id, r); active = r.id; await put([r]); } } catch { /* not a song */ }
    localStorage.removeItem(LAST);
  }
}

// Moves songs from the older, small storage. The old copy goes only once the new one reads back the same.
async function takeOver() {
  const raw = localStorage.getItem(OLD), older = localStorage.getItem(OLDEST);
  if (!raw && !older) return;
  const list: Row[] = [];
  let was = "";
  if (raw) {
    const book = JSON.parse(raw) as { version: number; active: string; songs: { id: string; project: Project; updated: number; manual: boolean }[] };
    if (book.version !== 1 || !Array.isArray(book.songs)) throw new Error("Cannot read the song library");
    was = book.active;
    for (const s of book.songs) list.push(row(s.id, s.project, s.manual, s.updated));
  } else if (older) { list.push(row("legacy", parseProject(older), false, 0)); was = "legacy"; }
  const fresh = list.filter((r) => r.updated > (rows.get(r.id)?.updated ?? -1));
  for (const r of fresh) rows.set(r.id, r);
  if (!active) active = was;
  await put(fresh);
  const back = db!.transaction("songs").objectStore("songs");
  for (const r of fresh) if (((await wait(back.get(r.id))) as Row | undefined)?.json !== r.json) return;
  localStorage.removeItem(OLD); localStorage.removeItem(OLDEST);
}

const view = (r: Row): SongFile => ({ id: r.id, name: r.name, updated: r.updated, manual: r.manual, get project() { return parseProject(r.json); } });
export function readBook(): Book {
  return { version: 1, active, songs: [...rows.values()].sort((a, b) => b.updated - a.updated).map(view) };
}
export function lastSong() {
  const r = rows.get(active);
  return r && view(r);
}

// Keeps a song. It is in the library at once; `saved` settles when it is on the disk.
export function writeSong(project: Project, id = uid("song"), manual = true, activate = true) {
  rows.set(id, row(id, project, manual, Math.max(Date.now(), (rows.get(id)?.updated ?? 0) + 1)));
  if (activate || !active) active = id;
  unsaved.add(id);
  queue = queue.catch(() => {}).then(async () => {
    const list = [...unsaved].map((x) => rows.get(x)).filter((r): r is Row => !!r);
    if (!list.length) return;
    await put(list);
    for (const r of list) if (rows.get(r.id) === r) unsaved.delete(r.id);
  });
  queue.catch(() => {});
  return id;
}
export const saved = () => queue;
export const allSaved = () => !unsaved.size;

// The last chance when the page closes: IndexedDB may not finish, localStorage does.
export function keepLast(project: Project, id = uid("song")) {
  try { localStorage.setItem(LAST, JSON.stringify(row(id, project, false, Date.now()))); } catch { /* too big for it. The normal save is still under way */ }
}

export async function deleteSong(id: string) {
  await queue.catch(() => {});
  db ??= await connect();
  const t = db.transaction(["songs", "meta"], "readwrite");
  t.objectStore("songs").delete(id);
  if (active === id) t.objectStore("meta").delete("active");
  await settled(t);
  rows.delete(id); unsaved.delete(id);
  if (active === id) active = "";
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
  const num = (...v: unknown[]) => v.every((x) => Number.isFinite(x));
  if (!validSig(p.sig) || (p.sigs !== undefined && (!Array.isArray(p.sigs) || p.sigs.some((c) => !c || !Number.isInteger(c.bar) || c.bar < 1 || !validSig(c.sig))))) bad();
  if (p.tempo !== undefined && (!Array.isArray(p.tempo) || p.tempo.some((t) => !t || !num(t.beat, t.bpm) || t.beat < 0 || t.bpm < 5 || t.bpm > 999))) bad();
  const badMarks = (m: unknown) => m !== undefined && (!Array.isArray(m) || m.some((k, i) => !k || !num(k.b, k.s) || (i > 0 && !(k.b > m[i - 1].b && k.s > m[i - 1].s))));
  const badFix = (m: unknown) => m !== undefined && (!Array.isArray(m) || m.some((k) => !k || !num(k.a, k.b, k.st, k.flat) || Math.abs(k.st) > 48));
  const badPlugin = (x: unknown) => { const r = x as { url?: unknown; name?: unknown } | undefined; return typeof r?.url !== "string" || typeof r.name !== "string" || !/^https?:\/\//.test(r.url); };
  const ids = new Set<string>();
  for (const t of p.tracks) {
    if (!t.id || ids.has(t.id) || typeof t.name !== "string" || !Array.isArray(t.slots) || !Array.isArray(t.lane) ||
        !Array.isArray(t.fx) || !t.instrument?.params || !["synth","drums","sampler","midi","audio","plugin"].includes(t.instrument.type) ||
        ![t.vol,t.pan,t.sendA,t.sendB].every(Number.isFinite)) bad();
    if (t.group !== undefined && (!groupIds.includes(t.group) || !p.groups?.[t.group])) bad();
    ids.add(t.id);
    const i = t.instrument;
    if (i.type === "plugin" && badPlugin(i.params)) bad();
    if (t.noteFx !== undefined && !validNoteFx(t.noteFx)) bad();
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
            !["off", "stretch", "repitch"].includes(a.warp) || (a.takes !== undefined && !Array.isArray(a.takes)) || badMarks(a.marks) || badFix(a.fix)) bad();
        for (const k of a.takes ?? []) if (!k || typeof k.s !== "string" || !num(k.off) || badMarks(k.marks) || badFix(k.fix)) bad();
        if (a.comp !== undefined && (!Array.isArray(a.comp) || a.comp.some((c, i) => !c || !num(c.at) || !a.takes?.[c.take] || (i ? c.at <= a.comp![i - 1].at : c.at !== 0)))) bad();
      }
      if (!clip.id || !Number.isFinite(clip.len) || clip.len <= 0 || !Array.isArray(clip.notes) ||
          clip.notes.some(n => ![n.t,n.p,n.v,n.d].every(Number.isFinite))) bad();
    }
    for (const l of t.lane) if (![l.start,l.len,l.off ?? 0].every(Number.isFinite)) bad();
    for (const fx of t.fx) if (!fx.p || !Object.values(fx.p).every(Number.isFinite) || (fx.type === "reverb" && fx.p.size > 12) || !Object.hasOwn(FX_DEFAULTS, fx.type) || (fx.type === "plugin" && badPlugin(fx.plugin))) bad();
  }
  return p;
}
