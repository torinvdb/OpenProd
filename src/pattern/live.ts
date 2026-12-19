import { Pattern, cat, mini, pure, seq, silence, stack, timecat, type Value } from "./pattern.ts";
import { parseNote } from "../core/util.ts";

// Functions available inside the code editor.

const SCALES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], pentatonic: [0, 2, 4, 7, 9],
  minpent: [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10], chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  whole: [0, 2, 4, 6, 8, 10],
};
export const SCALE_NAMES = Object.keys(SCALES);

export function scaleNote(degree: number, scale: string): number {
  const [rootName, kind = "major"] = scale.split(":");
  const root = parseNote(/\d/.test(rootName) ? rootName : `${rootName}3`);
  const steps = SCALES[kind] ?? SCALES.major;
  const oct = Math.floor(degree / steps.length);
  const idx = ((degree % steps.length) + steps.length) % steps.length;
  return root + oct * 12 + steps[idx];
}

const control = (key: string) => (src: unknown) => {
  const p = src instanceof Pattern ? src : typeof src === "string" ? mini(src) : pure(src);
  return p.withValue((v) => ({ [key]: v } as Value));
};

declare module "./pattern.ts" {
  interface Pattern<T> {
    gain(x: unknown): Pattern<T>; pan(x: unknown): Pattern<T>; cutoff(x: unknown): Pattern<T>; lpf(x: unknown): Pattern<T>;
    resonance(x: unknown): Pattern<T>; attack(x: unknown): Pattern<T>; release(x: unknown): Pattern<T>;
    legato(x: unknown): Pattern<T>; speed(x: unknown): Pattern<T>; decay(x: unknown): Pattern<T>; velocity(x: unknown): Pattern<T>;
    s(x: unknown): Pattern<T>; n(x: unknown): Pattern<T>; note(x: unknown): Pattern<T>; begin(x: unknown): Pattern<T>; tune(x: unknown): Pattern<T>;
    scale(name: string): Pattern<T>; transpose(semis: number | string): Pattern<T>; add(x: number): Pattern<T>;
    jux(fn: (p: Pattern<T>) => Pattern<T>): Pattern<T>; arp(mode: string): Pattern<T>;
  }
}

for (const key of ["gain", "pan", "cutoff", "resonance", "attack", "release", "legato", "speed", "decay", "velocity", "s", "n", "note", "begin", "tune"]) {
  (Pattern.prototype as unknown as Record<string, unknown>)[key] = function (this: Pattern<unknown>, x: unknown) {
    return this.set(control(key)(x));
  };
}
Pattern.prototype.lpf = function (x) { return this.cutoff(x); };

Pattern.prototype.scale = function (name: string) {
  return this.withValue((v) => {
    const o = { ...(v as Value) };
    const deg = Number(o.n ?? o.note ?? 0);
    delete o.n;
    o.note = scaleNote(deg, name);
    return o as never;
  });
};
Pattern.prototype.transpose = function (semis) {
  return this.set(control("__t")(semis)).withValue((v) => {
    const o = { ...(v as Value) };
    const t = Number(o.__t ?? 0);
    delete o.__t;
    if (o.note !== undefined) o.note = parseNote(o.note as string) + t;
    return o as never;
  });
};
Pattern.prototype.add = function (x) {
  return this.withValue((v) => {
    const o = { ...(v as Value) };
    if (o.n !== undefined) o.n = Number(o.n) + x;
    else if (o.note !== undefined) o.note = parseNote(o.note as string) + x;
    return o as never;
  });
};
Pattern.prototype.jux = function (fn) {
  return stack(this.pan(0), fn(this).pan(1));
};
Pattern.prototype.arp = function (mode) {
  // Spreads stacked notes that start together across their duration.
  return new Pattern((a, b) => {
    const evs = this.query(a - 1, b + 1);
    const groups = new Map<number, typeof evs>();
    for (const ev of evs) {
      const k = Math.round(ev.b * 1e6);
      groups.set(k, [...(groups.get(k) ?? []), ev]);
    }
    const out: typeof evs = [];
    for (const g of groups.values()) {
      g.sort((x, y) => parseNote((x.v as Value).note as string) - parseNote((y.v as Value).note as string));
      const order = mode === "down" ? [...g].reverse() : mode === "updown" ? [...g, ...[...g].reverse().slice(1, -1)] : g;
      const d = (g[0].e - g[0].b) / order.length;
      order.forEach((ev, i) => out.push({ b: g[0].b + i * d, e: g[0].b + (i + 1) * d, v: ev.v }));
    }
    return out.filter((ev) => ev.e > a && ev.b < b);
  });
};

const rev = <T>(p: Pattern<T>) => p.rev();
const fast = (n: number) => <T>(p: Pattern<T>) => p.fast(n);
const slow = (n: number) => <T>(p: Pattern<T>) => p.slow(n);
const ply = (n: number) => <T>(p: Pattern<T>) => p.ply(n);
const degrade = <T>(p: Pattern<T>) => p.degrade();

export const scope = {
  s: control("s"), sound: control("s"), n: control("n"), note: control("note"),
  stack, cat, seq, timecat, silence, pure, mini,
  rev, fast, slow, ply, degrade,
  sine: new Pattern((a, b) => sampled(a, b, (t) => (Math.sin(t * Math.PI * 2) + 1) / 2)),
  saw: new Pattern((a, b) => sampled(a, b, (t) => t - Math.floor(t))),
  rand: new Pattern((a, b) => sampled(a, b, (t) => { const x = Math.sin(t * 9301 + 49297) * 233280; return x - Math.floor(x); })),
};

// Continuous signals sampled at the query start, used for values like .cutoff(sine.range(...))
function sampled(a: number, b: number, f: (t: number) => number) {
  return [{ b: a, e: b, v: f(a) }];
}
declare module "./pattern.ts" {
  interface Pattern<T> { range(lo: number, hi: number): Pattern<number>; }
}
Pattern.prototype.range = function (lo, hi) {
  return this.withValue((v) => lo + Number(v) * (hi - lo));
};

export type Compiled = { pattern: Pattern<Value>; error?: undefined } | { pattern?: undefined; error: string };

// Runs user code. The last expression (or a call to play()) becomes the track's pattern.
export function compile(code: string): Compiled {
  let played: Pattern<unknown> | null = null;
  const names = Object.keys(scope);
  const values = Object.values(scope);
  const play = (p: Pattern<unknown>) => (played = p);
  try {
    const body = lastExpressionReturn(code);
    const fn = new Function(...names, "play", `"use strict";\n${body}`);
    const result = fn(...values, play);
    const pat = played ?? result;
    if (!(pat instanceof Pattern)) return { error: "The code should end with a pattern, for example s(\"bd sd\")" };
    return { pattern: normalize(pat) };
  } catch (e) {
    return { error: e instanceof Error ? e.message : String(e) };
  }
}

function normalize(p: Pattern<unknown>): Pattern<Value> {
  return p.withValue((v) => (typeof v === "object" && v !== null ? (v as Value) : typeof v === "number" ? { n: v } : { s: String(v) }));
}

// Makes the last expression the return value. Tries each line from the end as the start
// of that expression and keeps the first split that parses.
function lastExpressionReturn(code: string): string {
  if (/(^|\n)\s*return\b/.test(code)) return code;
  const lines = code.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    if (/^\s*(\/\/.*)?$/.test(lines[i])) continue;
    const body = `${lines.slice(0, i).join("\n")}\nreturn (\n${lines.slice(i).join("\n")}\n);`;
    try {
      new Function(body);
      return body;
    } catch { /* try an earlier line */ }
  }
  return code;
}
