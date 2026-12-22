import type { Project } from "./project.ts";

// Editing one song from several computers. The host keeps the order of all edits. Everyone sends small
// changes, not whole songs, so two people can work on different parts at the same moment.
// This file knows nothing about networks or screens.

type Json = null | boolean | number | string | Json[] | { [k: string]: Json };
type Obj = Record<string, Json>;
// A step is a key, a position in a list, or "#id" for the list item with that id.
export type Path = (string | number)[];
export type Op =
  | ["set", Path, Json]
  | ["del", Path]
  | ["add", Path, Json, string | null] // into a list of things with ids, after the one named
  | ["order", Path, string[]]
  | ["cut", Path, number] // a shorter list
  | ["bag", Path, { del?: Json[]; add?: Json[]; move?: [Json, Json][] }]; // notes and blocks, which have no ids

const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const idOf = (v: unknown) => (isObj(v) && typeof v.id === "string" ? v.id : null);
const keyed = (l: Json[]) => l.every((v) => idOf(v)) && new Set(l.map(idOf)).size === l.length;
const BAGS = new Set(["notes", "lane"]);

// The same value always gives the same text, whatever order its keys were written in.
export const canon = (v: unknown): string => (Array.isArray(v) ? `[${v.map(canon).join()}]` : isObj(v) ? `{${Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join()}}` : JSON.stringify(v ?? null));

export function diff(a: unknown, b: unknown): Op[] {
  const out: Op[] = [];
  walk(a as Json, b as Json, [], out);
  return out;
}

function walk(a: Json, b: Json, path: Path, out: Op[]) {
  if (a === b) return;
  if (Array.isArray(a) && Array.isArray(b)) return lists(a, b, path, out);
  if (isObj(a) && isObj(b)) {
    for (const k of Object.keys(a)) if (a[k] !== undefined && b[k] === undefined) out.push(["del", [...path, k]]);
    for (const k of Object.keys(b)) {
      if (b[k] === undefined) continue;
      if (a[k] === undefined) out.push(["set", [...path, k], structuredClone(b[k])]); else walk(a[k], b[k], [...path, k], out);
    }
    return;
  }
  if (a !== b) out.push(["set", path, structuredClone(b)]);
}

function lists(a: Json[], b: Json[], path: Path, out: Op[]) {
  const name = path[path.length - 1];
  if (BAGS.has(name as string)) {
    // Compare as they stand first: most lists have not changed.
    if (a.length === b.length && a.every((v, i) => v === b[i] || canon(v) === canon(b[i]))) return;
    const count = new Map<string, number>();
    for (const v of a) { const k = canon(v); count.set(k, (count.get(k) ?? 0) + 1); }
    const add: Json[] = [], del: Json[] = [];
    for (const v of b) { const k = canon(v), n = count.get(k) ?? 0; if (n) count.set(k, n - 1); else add.push(structuredClone(v)); }
    for (const v of a) { const k = canon(v), n = count.get(k) ?? 0; if (n) { count.set(k, n - 1); del.push(structuredClone(v)); } }
    if (!add.length && !del.length) return;
    // As many gone as new: they were moved. If somebody else moved the same note first, theirs stays and it is not doubled.
    out.push(["bag", path, add.length === del.length ? { move: del.map((d, i) => [d, add[i]] as [Json, Json]) } : { ...(del.length ? { del } : {}), ...(add.length ? { add } : {}) }]);
    return;
  }
  if (name === "slots") {
    for (let i = 0; i < b.length; i++) {
      const x = a[i] ?? null, y = b[i];
      if (x && y && idOf(x) && idOf(x) === idOf(y)) walk(x, y, [...path, `#${idOf(y)}`], out);
      else if (canon(x) !== canon(y) || i >= a.length) out.push(["set", [...path, i], structuredClone(y)]);
    }
    if (b.length < a.length) out.push(["cut", path, b.length]);
    return;
  }
  if ((a.length || b.length) && keyed(a) && keyed(b)) {
    const was = new Map(a.map((v) => [idOf(v)!, v])), now = b.map((v) => idOf(v)!), has = new Set(now);
    const kept = a.map((v) => idOf(v)!).filter((id) => has.has(id));
    for (const id of was.keys()) if (!has.has(id)) out.push(["del", [...path, `#${id}`]]);
    b.forEach((v, i) => {
      const id = now[i], old = was.get(id);
      if (old) walk(old, v, [...path, `#${id}`], out);
      else { out.push(["add", path, structuredClone(v), now[i - 1] ?? null]); kept.splice(i ? kept.indexOf(now[i - 1]) + 1 : 0, 0, id); }
    });
    if (kept.join("\n") !== now.join("\n")) out.push(["order", path, now]);
    return;
  }
  if (canon(a) !== canon(b)) out.push(["set", path, structuredClone(b)]);
}

const BAD = new Set(["__proto__", "constructor", "prototype"]);
function step(at: Json | undefined, s: string | number): Json | undefined {
  if (Array.isArray(at)) return typeof s === "number" ? at[s] : s[0] === "#" ? at.find((v) => idOf(v) === s.slice(1)) : undefined;
  return isObj(at) && typeof s === "string" && Object.hasOwn(at, s) ? at[s] : undefined;
}

// Changes `root` in place, so whatever holds on to a track or a clip keeps the right one.
// An edit to something that is already gone does nothing.
export function apply(root: unknown, ops: Op[]) {
  for (const op of ops) {
    const [kind, path] = op;
    if (!Array.isArray(path) || path.some((s) => BAD.has(String(s)) || (typeof s !== "string" && !(Number.isInteger(s) && s >= 0 && s < 1e5)))) throw new Error("Bad edit");
    const own = kind === "set" || kind === "del";
    let at: Json | undefined = root as Json;
    for (const s of own ? path.slice(0, -1) : path) at = step(at, s);
    if (at === undefined || at === null) continue;
    const last = path[path.length - 1];
    if (kind === "set") {
      const v = structuredClone(op[2]);
      if (Array.isArray(at)) {
        if (typeof last === "number") { while (at.length < last) at.push(null); at[last] = v; }
        else { const i = at.findIndex((x) => idOf(x) === last?.slice(1)); if (i >= 0) at[i] = v; }
      } else if (isObj(at) && typeof last === "string") at[last] = v;
    } else if (kind === "del") {
      if (Array.isArray(at)) { const i = at.findIndex((x) => idOf(x) === String(last).slice(1)); if (i >= 0) at.splice(i, 1); }
      else if (isObj(at) && typeof last === "string") delete at[last];
    } else if (Array.isArray(at)) {
      if (kind === "add") {
        const id = idOf(op[2]), i = at.findIndex((x) => idOf(x) === op[3]);
        if (!id || at.some((x) => idOf(x) === id)) continue;
        at.splice(op[3] === null ? 0 : i < 0 ? at.length : i + 1, 0, structuredClone(op[2]));
      } else if (kind === "order") {
        const want = new Map(op[2].map((id, i) => [id, i])), was = new Map(at.map((x, i) => [x, i]));
        // Something added meanwhile stays behind the item it was next to.
        const rank = (x: Json) => { for (let i = was.get(x)!; i >= 0; i--) { const r = want.get(idOf((at as Json[])[i]) ?? ""); if (r !== undefined) return r; } return -1; };
        const ranks = new Map(at.map((x) => [x, rank(x)]));
        at.sort((x, y) => ranks.get(x)! - ranks.get(y)! || was.get(x)! - was.get(y)!);
      } else if (kind === "cut") at.length = Math.min(at.length, Math.max(0, op[2]));
      else if (kind === "bag") {
        const { del = [], add = [], move = [] } = op[2], where = new Map<string, number[]>(), gone = new Set<number>();
        at.forEach((v, i) => { const k = canon(v), l = where.get(k); if (l) l.push(i); else where.set(k, [i]); });
        const take = (v: Json) => where.get(canon(v))?.pop();
        for (const v of del) { const i = take(v); if (i !== undefined) gone.add(i); }
        for (const [from, to] of move) { const i = take(from); if (i !== undefined) at[i] = structuredClone(to); }
        if (gone.size) { const keep = at.filter((_, i) => !gone.has(i)); at.length = 0; for (const v of keep) at.push(v); }
        for (const v of add) at.push(structuredClone(v));
      }
    }
  }
}

// A short number for the state of a song. Notes count in any order.
export function hash(p: unknown): number {
  const text = canon(JSON.parse(JSON.stringify(p), (k, v) => (BAGS.has(k) && Array.isArray(v) ? v.map(canon).sort() : v)));
  let a = 0x811c9dc5, b = 0x1000193;
  for (let i = 0; i < text.length; i++) { const c = text.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = Math.imul(b ^ c, 0x5bd1e995); }
  return (a >>> 0) * 0x100000 + ((b >>> 0) & 0xfffff);
}

export type Edit =
  | { t: "song"; seq: number; project: Project }
  | { t: "edits"; seq: number; by: string; n: number; ops: Op[] }
  | { t: "state"; seq: number; hash: number }
  | { t: "edit"; n: number; ops: Op[] }
  | { t: "again" };
export type Desk = {
  get(): Project;
  put(ops: Op[]): void; // apply edits of others to the open song
  open(p: Project): void; // replace the open song
  check(p: Project): void; // throws when a song is not valid
};

const copy = <T>(v: T): T => JSON.parse(JSON.stringify(v));

export class Host {
  seq = 0;
  private song: Project;
  private told = -1;
  private desk: Desk;
  private cast: (m: Edit, only?: string) => void;
  constructor(desk: Desk, cast: (m: Edit, only?: string) => void) { this.desk = desk; this.cast = cast; this.song = copy(desk.get()); }

  // Sends what the host changed since the last time.
  flush() {
    const ops = diff(this.song, copy(this.desk.get()));
    if (ops.length) { apply(this.song, ops); this.cast({ t: "edits", seq: ++this.seq, by: "", n: 0, ops }); }
  }
  // Lets guests find out that they went out of step. Call now and then.
  tell() { if (this.told !== this.seq) { this.told = this.seq; this.cast({ t: "state", seq: this.seq, hash: hash(this.song) }); } }
  welcome(id: string) { this.flush(); this.cast({ t: "song", seq: this.seq, project: this.song }, id); }
  receive(id: string, m: Edit) {
    if (m.t === "again") return this.welcome(id);
    if (m.t !== "edit") return;
    this.flush();
    const next = copy(this.song);
    try { apply(next, m.ops); this.desk.check(next); } catch { return this.welcome(id); }
    this.song = next;
    this.desk.put(m.ops);
    this.cast({ t: "edits", seq: ++this.seq, by: id, n: m.n, ops: m.ops });
  }
}

export class Guest {
  private song: Project | null = null; // as the host has it
  private view!: Project; // the same with own edits that the host has not confirmed
  private pending: { n: number; ops: Op[] }[] = [];
  private seq = 0;
  private n = 0;
  private me: string;
  private desk: Desk;
  private send: (m: Edit) => void;
  constructor(me: string, desk: Desk, send: (m: Edit) => void) { this.me = me; this.desk = desk; this.send = send; }

  flush() {
    if (!this.song) return;
    const ops = diff(this.view, copy(this.desk.get()));
    if (!ops.length) return;
    apply(this.view, ops);
    this.pending.push({ n: ++this.n, ops });
    this.send({ t: "edit", n: this.n, ops });
  }
  receive(m: Edit) {
    if (m.t === "song") {
      this.desk.check(m.project);
      const first = !this.song;
      this.song = m.project; this.seq = m.seq; this.pending = [];
      this.view = copy(m.project);
      if (first) this.desk.open(copy(m.project)); else this.desk.put(diff(copy(this.desk.get()), this.view));
    } else if (!this.song) return;
    else if (m.t === "state") { if (m.seq === this.seq && !this.pending.length && m.hash !== hash(this.song)) this.again(); }
    else if (m.t === "edits") {
      this.flush();
      if (m.seq !== this.seq + 1) return this.again();
      this.seq = m.seq;
      try { apply(this.song, m.ops); } catch { return this.again(); }
      if (m.by === this.me) this.pending = this.pending.filter((p) => p.n > m.n);
      const next = copy(this.song);
      for (const p of this.pending) apply(next, p.ops);
      const ops = diff(this.view, next);
      if (!ops.length) return;
      this.desk.check(next);
      this.view = next;
      this.desk.put(ops);
    }
  }
  private again() { this.send({ t: "again" }); }
}
