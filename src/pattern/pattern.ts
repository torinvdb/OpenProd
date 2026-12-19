// A small pattern engine for live coding. Patterns are functions from a time span
// (in cycles) to events. One cycle is one bar by default.

export type Value = Record<string, number | string>;
export type Ev<T = unknown> = { b: number; e: number; v: T };

const EPS = 1e-9;

export class Pattern<T = unknown> {
  query: (a: number, b: number) => Ev<T>[];
  constructor(query: (a: number, b: number) => Ev<T>[]) {
    this.query = query;
  }

  // Events whose onset is inside [a, b). This is what the scheduler plays.
  onsets(a: number, b: number): Ev<T>[] {
    return this.query(a, b).filter((ev) => ev.b >= a - EPS && ev.b < b - EPS).sort((x, y) => x.b - y.b);
  }

  withValue<U>(f: (v: T) => U): Pattern<U> {
    return new Pattern((a, b) => this.query(a, b).map((ev) => ({ ...ev, v: f(ev.v) })));
  }

  withTime(inner: (t: number) => number, outer: (t: number) => number): Pattern<T> {
    return new Pattern((a, b) => this.query(inner(a), inner(b)).map((ev) => ({ ...ev, b: outer(ev.b), e: outer(ev.e) })));
  }

  fast(f: number | string): Pattern<T> {
    return patternify(f, (n) => (n <= 0 ? silence() : this.withTime((t) => t * n, (t) => t / n)), this);
  }
  slow(f: number | string): Pattern<T> {
    return patternify(f, (n) => this.fast(1 / n), this);
  }
  early(c: number): Pattern<T> { return this.withTime((t) => t + c, (t) => t - c); }
  late(c: number): Pattern<T> { return this.early(-c); }

  rev(): Pattern<T> {
    return splitCycles(this, (cyc, a, b) => {
      const ra = cyc + (cyc + 1 - b), rb = cyc + (cyc + 1 - a);
      return this.query(ra, rb).map((ev) => ({ ...ev, b: cyc + (cyc + 1 - ev.e), e: cyc + (cyc + 1 - ev.b) }));
    });
  }

  every(n: number, fn: (p: Pattern<T>) => Pattern<T>, offset = 0): Pattern<T> {
    const alt = fn(this);
    return splitCycles(this, (cyc, a, b) => ((cyc - offset) % n === 0 ? alt : this).query(a, b));
  }
  firstOf(n: number, fn: (p: Pattern<T>) => Pattern<T>) { return this.every(n, fn); }
  lastOf(n: number, fn: (p: Pattern<T>) => Pattern<T>) { return this.every(n, fn, n - 1); }

  sometimesBy(prob: number, fn: (p: Pattern<T>) => Pattern<T>): Pattern<T> {
    const alt = fn(this);
    return new Pattern((a, b) => [
      ...this.query(a, b).filter((ev) => rand(ev.b) >= prob),
      ...alt.query(a, b).filter((ev) => rand(ev.b) < prob),
    ]);
  }
  sometimes(fn: (p: Pattern<T>) => Pattern<T>) { return this.sometimesBy(0.5, fn); }
  often(fn: (p: Pattern<T>) => Pattern<T>) { return this.sometimesBy(0.75, fn); }
  rarely(fn: (p: Pattern<T>) => Pattern<T>) { return this.sometimesBy(0.25, fn); }

  degradeBy(prob: number): Pattern<T> {
    return new Pattern((a, b) => this.query(a, b).filter((ev) => rand(ev.b + 0.123) >= prob));
  }
  degrade() { return this.degradeBy(0.5); }

  ply(n: number): Pattern<T> {
    return new Pattern((a, b) => this.query(a, b).flatMap((ev) => {
      const d = (ev.e - ev.b) / n;
      return Array.from({ length: n }, (_, i) => ({ b: ev.b + i * d, e: ev.b + (i + 1) * d, v: ev.v }))
        .filter((x) => x.e > a + EPS && x.b < b - EPS);
    }));
  }

  euclid(k: number, n: number, rot = 0): Pattern<T> {
    return struct(bjorklund(k, n, rot), this);
  }
  struct(mask: string): Pattern<T> { return struct(mini(mask).withValue((v) => v !== "~" && v !== "0" && v !== "f"), this); }
  mask(m: string): Pattern<T> {
    const mp = mini(m);
    return new Pattern((a, b) => this.query(a, b).filter((ev) => {
      const hit = mp.query(ev.b, ev.b + EPS * 10)[0];
      return hit && hit.v !== "0" && hit.v !== "~";
    }));
  }

  off(time: number, fn: (p: Pattern<T>) => Pattern<T>): Pattern<T> { return stack(this, fn(this.late(time))); }
  superimpose(fn: (p: Pattern<T>) => Pattern<T>): Pattern<T> { return stack(this, fn(this)); }
  palindrome(): Pattern<T> { return this.every(2, (p) => p.rev(), 1); }
  iter(n: number): Pattern<T> {
    return splitCycles(this, (cyc, a, b) => this.early(((cyc % n) + n) % n / n).query(a, b));
  }
  chunk(n: number, fn: (p: Pattern<T>) => Pattern<T>): Pattern<T> {
    const alt = fn(this);
    return splitCycles(this, (cyc, a, b) => {
      const k = ((cyc % n) + n) % n, s = cyc + k / n, e = cyc + (k + 1) / n;
      return [
        ...this.query(a, b).filter((ev) => ev.b < s - EPS || ev.b >= e - EPS),
        ...alt.query(a, b).filter((ev) => ev.b >= s - EPS && ev.b < e - EPS),
      ];
    });
  }

  // Combine parameters, keeping the structure of this pattern (like Tidal's #).
  set(other: Pattern<unknown> | unknown, key?: string): Pattern<T> {
    const op = toPattern(other);
    return new Pattern((a, b) => this.query(a, b).map((ev) => {
      const hit = op.query(ev.b, ev.b + EPS * 10).find((o) => o.b <= ev.b + EPS);
      if (!hit) return ev;
      const add = key ? { [key]: hit.v } : (hit.v as object);
      return { ...ev, v: { ...(ev.v as object), ...add } as T };
    }));
  }
}

function patternify<T>(arg: number | string, f: (n: number) => Pattern<T>, self: Pattern<T>): Pattern<T> {
  if (typeof arg === "number") return f(arg);
  const ap = mini(arg);
  return splitCycles(self, (cyc, a, b) => {
    const v = ap.query(cyc, cyc + 1)[0]?.v;
    return f(Number(v ?? 1)).query(a, b);
  });
}

function splitCycles<T>(_p: Pattern<T>, f: (cyc: number, a: number, b: number) => Ev<T>[]): Pattern<T> {
  return new Pattern((a, b) => {
    const out: Ev<T>[] = [];
    for (let c = Math.floor(a); c < b; c++) {
      const s = Math.max(a, c), e = Math.min(b, c + 1);
      if (e - s > EPS) out.push(...f(c, s, e));
    }
    return out;
  });
}

// Stable pseudo random number per time point, so rerunning code sounds the same.
export function rand(t: number): number {
  let x = Math.floor(t * 1e6) ^ 0x9e3779b9;
  x = Math.imul(x ^ (x >>> 16), 0x85ebca6b);
  x = Math.imul(x ^ (x >>> 13), 0xc2b2ae35);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

export const silence = <T = never>() => new Pattern<T>(() => []);

export function pure<T>(v: T): Pattern<T> {
  return new Pattern((a, b) => {
    const out: Ev<T>[] = [];
    for (let c = Math.floor(a); c < b; c++) if (c + 1 > a + EPS) out.push({ b: c, e: c + 1, v });
    return out;
  });
}

export function toPattern(x: unknown): Pattern<unknown> {
  if (x instanceof Pattern) return x;
  if (typeof x === "string") return mini(x);
  return pure(x);
}

export function stack<T>(...ps: (Pattern<T> | T)[]): Pattern<T> {
  const pats = ps.map((p) => toPattern(p) as Pattern<T>);
  return new Pattern((a, b) => pats.flatMap((p) => p.query(a, b)));
}

// Children share a cycle by weight. Each child advances one of its own cycles per cycle.
export function timecat<T>(parts: [number, Pattern<T>][]): Pattern<T> {
  const total = parts.reduce((s, [w]) => s + w, 0);
  if (!total) return silence();
  let pos = 0;
  const spans = parts.map(([w, p]) => {
    const s = pos / total;
    pos += w;
    return { s, e: pos / total, p };
  });
  return splitCycles(silence<T>(), (cyc, a, b) => {
    const out: Ev<T>[] = [];
    for (const { s, e, p } of spans) {
      const ws = cyc + s, we = cyc + e;
      const qa = Math.max(a, ws), qb = Math.min(b, we);
      if (qb - qa <= EPS) continue;
      const scale = e - s;
      const toInner = (t: number) => cyc + (t - ws) / scale;
      const toOuter = (t: number) => ws + (t - cyc) * scale;
      for (const ev of p.query(toInner(qa), toInner(qb))) out.push({ b: toOuter(ev.b), e: toOuter(ev.e), v: ev.v });
    }
    return out;
  });
}

export const seq = <T>(...ps: (Pattern<T> | T)[]) => timecat(ps.map((p) => [1, toPattern(p) as Pattern<T>]));

// One child per cycle, in turn.
export function cat<T>(...ps: (Pattern<T> | T)[]): Pattern<T> {
  const pats = ps.map((p) => toPattern(p) as Pattern<T>);
  const n = pats.length;
  if (!n) return silence();
  return splitCycles(silence<T>(), (cyc, a, b) => {
    const i = ((cyc % n) + n) % n;
    const shift = cyc - Math.floor(cyc / n);
    return pats[i].query(a - shift, b - shift).map((ev) => ({ ...ev, b: ev.b + shift, e: ev.e + shift }));
  });
}

export function struct<T>(bools: Pattern<unknown>, p: Pattern<T>): Pattern<T> {
  return new Pattern((a, b) => bools.query(a, b).filter((ev) => ev.v === true).flatMap((ev) => {
    const hit = p.query(ev.b, ev.b + EPS * 10)[0];
    return hit ? [{ b: ev.b, e: ev.e, v: hit.v }] : [];
  }));
}

export function bjorklund(k: number, n: number, rot = 0): Pattern<boolean> {
  const bits: boolean[] = [];
  for (let i = 0; i < n; i++) bits.push((i * k) % n < k);
  const r = ((rot % n) + n) % n;
  const rotated = n ? [...bits.slice(r), ...bits.slice(0, r)] : [];
  return seq(...rotated.map((x) => pure(x)));
}

// ---------- mini-notation ----------

type Node =
  | { k: "word"; v: string }
  | { k: "rest" }
  | { k: "seq"; items: Item[] }
  | { k: "stack"; seqs: Node[] }
  | { k: "alt"; seqs: Node[] };
type Item = { node: Node; weight: number; ops: ((p: Pattern<unknown>) => Pattern<unknown>)[] };

const cache = new Map<string, Pattern<unknown>>();

export function mini(src: string): Pattern<unknown> {
  const hit = cache.get(src);
  if (hit) return hit;
  const p = new MiniParser(src).parse();
  if (cache.size > 500) cache.clear();
  cache.set(src, p);
  return p;
}

class MiniParser {
  i = 0;
  s: string;
  constructor(s: string) {
    this.s = s;
  }

  parse(): Pattern<unknown> {
    const n = this.stackOrSeq("");
    this.ws();
    if (this.i < this.s.length) this.fail(`unexpected "${this.s[this.i]}"`);
    return build(n);
  }

  fail(msg: string): never {
    throw new Error(`mini: ${msg} at ${this.i} in "${this.s}"`);
  }
  ws() { while (this.i < this.s.length && /\s/.test(this.s[this.i])) this.i++; }
  peek() { this.ws(); return this.s[this.i]; }

  stackOrSeq(close: string): Node {
    const seqs: Node[] = [this.sequence(close)];
    while (this.peek() === ",") { this.i++; seqs.push(this.sequence(close)); }
    return seqs.length === 1 ? seqs[0] : { k: "stack", seqs };
  }

  sequence(close: string): Node {
    const items: Item[] = [];
    for (;;) {
      const c = this.peek();
      if (c === undefined || c === "," || c === close) break;
      if (c === "." && this.s[this.i + 1] !== undefined && /\s/.test(this.s[this.i + 1])) { this.i++; continue; }
      if (c === "_") { this.i++; if (items.length) items[items.length - 1].weight++; continue; }
      if (c === "!" ) {
        this.i++;
        const prev = items[items.length - 1];
        if (!prev) this.fail("! with nothing to repeat");
        const n = this.number();
        for (let k = 0; k < (isNaN(n) ? 1 : n - 1); k++) items.push({ ...prev });
        continue;
      }
      items.push(this.item());
    }
    return { k: "seq", items };
  }

  number(): number {
    const m = /^-?\d+(\.\d+)?/.exec(this.s.slice(this.i));
    if (!m) return NaN;
    this.i += m[0].length;
    return Number(m[0]);
  }

  operand(): number | string {
    const c = this.s[this.i];
    if (c === "<" || c === "[") {
      const start = this.i;
      this.atom();
      return this.s.slice(start, this.i);
    }
    const n = this.number();
    if (isNaN(n)) this.fail("expected a number");
    return n;
  }

  item(): Item {
    const node = this.atom();
    const it: Item = { node, weight: 1, ops: [] };
    for (;;) {
      const c = this.s[this.i];
      if (c === "*") { this.i++; const n = this.operand(); it.ops.push((p) => p.fast(n)); }
      else if (c === "/") { this.i++; const n = this.operand(); it.ops.push((p) => p.slow(n)); }
      else if (c === "@") { this.i++; it.weight = this.number(); }
      else if (c === "?") {
        this.i++;
        const n = this.number();
        const prob = isNaN(n) ? 0.5 : n;
        it.ops.push((p) => p.degradeBy(prob));
      }
      else if (c === "(") {
        this.i++;
        const args: number[] = [];
        for (;;) {
          this.ws();
          args.push(this.number());
          this.ws();
          if (this.s[this.i] === ",") { this.i++; continue; }
          if (this.s[this.i] === ")") { this.i++; break; }
          this.fail("bad euclid");
        }
        it.ops.push((p) => p.euclid(args[0], args[1], args[2] ?? 0));
      }
      else break;
    }
    return it;
  }

  atom(): Node {
    const c = this.peek();
    if (c === "[") { this.i++; const n = this.stackOrSeq("]"); if (this.s[this.i] !== "]") this.fail("missing ]"); this.i++; return n; }
    if (c === "<") {
      this.i++;
      const seqs: Node[] = [this.sequence(">")];
      while (this.peek() === ",") { this.i++; seqs.push(this.sequence(">")); }
      if (this.s[this.i] !== ">") this.fail("missing >");
      this.i++;
      return { k: "alt", seqs };
    }
    if (c === "~" || c === "-") { this.i++; return { k: "rest" }; }
    const m = /^[A-Za-z0-9#.:'^-]+/.exec(this.s.slice(this.i));
    if (!m) this.fail(`unexpected "${c}"`);
    this.i += m[0].length;
    return { k: "word", v: m[0] };
  }
}

function build(n: Node): Pattern<unknown> {
  switch (n.k) {
    case "word": {
      const num = Number(n.v);
      return pure(n.v !== "" && !isNaN(num) ? num : n.v);
    }
    case "rest": return silence();
    case "stack": return stack(...n.seqs.map(build));
    case "seq": {
      const parts = n.items.map((it) => [it.weight, it.ops.reduce((p, op) => op(p), build(it.node))] as [number, Pattern<unknown>]);
      return parts.length === 1 && parts[0][0] === 1 ? parts[0][1] : timecat(parts);
    }
    case "alt": {
      // <a b c> plays one element per cycle; a stack of alternations runs in parallel.
      const alts = n.seqs.map((s) => {
        if (s.k !== "seq") return build(s);
        return cat(...s.items.map((it) => {
          const p = it.ops.reduce((acc, op) => op(acc), build(it.node));
          return it.weight > 1 ? cat(...Array(Math.round(it.weight)).fill(p)) : p;
        }));
      });
      return alts.length === 1 ? alts[0] : stack(...alts);
    }
  }
}
