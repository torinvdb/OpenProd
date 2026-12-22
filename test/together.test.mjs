import test from "node:test";
import assert from "node:assert/strict";
import { apply, canon, diff, Guest, hash, Host } from "../src/core/together.ts";
import { demoProject, newTrack } from "../src/core/project.ts";
import { parseProject } from "../src/io/songs.ts";

const copy = (v) => JSON.parse(JSON.stringify(v));
const same = (a, b) => assert.equal(hash(a), hash(b));
const seeded = (s) => () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };

// Random edits of the kind the studio makes.
function poke(p, r, tag) {
  const pick = (l) => l[Math.floor(r() * l.length)], t = pick(p.tracks), k = Math.floor(r() * 14);
  if (!t && k !== 5) return;
  const clips = t ? [...t.slots.filter(Boolean), ...(t.pool ?? [])] : [], c = pick(clips), num = () => Math.round(r() * 1000) / 100;
  if (k === 0) t.vol = num();
  else if (k === 1 && c?.notes.length) Object.assign(pick(c.notes), { t: num(), p: 40 + Math.floor(r() * 30) });
  else if (k === 2 && c) c.notes.push({ t: num(), d: 1, p: 60, v: 0.5 });
  else if (k === 3 && c?.notes.length) c.notes.splice(Math.floor(r() * c.notes.length), 1);
  else if (k === 4) t.fx.splice(Math.floor(r() * 2), 0, { id: `f${tag}${num()}`, type: "delay", on: true, p: { mix: r() } });
  else if (k === 5) { const n = newTrack("New", { type: "synth", params: copy(demoProject().tracks[1].instrument.params) }, 1, p.scenes.length); n.id = `t${tag}${num()}`; p.tracks.splice(Math.floor(r() * 3), 0, n); }
  else if (k === 6 && p.tracks.length > 3) p.tracks.splice(p.tracks.indexOf(t), 1);
  else if (k === 7) p.tracks.sort(() => r() - 0.5);
  else if (k === 8) p.tempo = r() < 0.3 ? undefined : [{ beat: 4, bpm: 60 + num() }];
  else if (k === 9) { if (r() < 0.5) p.scenes.push("S"); else if (p.scenes.length > 2) p.scenes.pop(); for (const x of p.tracks) x.slots = p.scenes.map((_, i) => x.slots[i] ?? null); }
  else if (k === 10 && t.fx.length) pick(t.fx).p.mix = r();
  else if (k === 11) t.lane.push({ clip: c?.id ?? "x", start: num(), len: 4 });
  else if (k === 12) { t.auto = [{ target: "vol", points: [[0, r()], [4, r()]] }]; }
  else if (k === 13) t.slots[0] = c ? { ...copy(c), id: `c${tag}${num()}` } : null;
}

test("a difference turns one song into the other", () => {
  const r = seeded(5);
  for (let i = 0; i < 300; i++) {
    const a = demoProject(), b = copy(a);
    for (let k = 0; k < 1 + r() * 8; k++) poke(b, r, "x");
    const want = copy(b), ops = diff(a, want);
    apply(a, copy(ops));
    same(a, want);
    assert.deepEqual(a.tracks.map((t) => t.id), want.tracks.map((t) => t.id));
    assert.deepEqual(a.tracks.map((t) => t.fx.map((f) => f.id)), want.tracks.map((t) => t.fx.map((f) => f.id)));
    assert.deepEqual(diff(a, copy(a)), []);
  }
});

test("moving one note sends that note, and edits keep hold of the same objects", () => {
  const a = demoProject(), b = copy(a), clip = a.tracks[0].slots[1], notes = clip.notes;
  b.tracks[0].slots[1].notes[2].t = 3.25;
  const ops = diff(a, b);
  assert.ok(JSON.stringify(ops).length < 200, JSON.stringify(ops));
  apply(a, ops);
  assert.ok(a.tracks[0].slots[1] === clip && clip.notes === notes && notes[2].t === 3.25);
  apply(a, [["set", ["tracks", "#gone", "vol"], 3]]); // a track somebody deleted
  assert.equal(canon({ b: 1, a: [2, { d: 1, c: undefined }] }), '{"a":[2,{"d":1}],"b":1}');
});

test("edits cannot reach outside the song", () => {
  for (const path of [["__proto__", "x"], ["constructor", "prototype", "x"], ["tracks", -1], [{}], "tracks"]) assert.throws(() => apply(demoProject(), [["set", path, 1]]), /Bad edit/);
  apply(demoProject(), [["set", ["toString", "x"], 1]]);
  assert.equal({}.x, undefined);
});

// Everyone edits at random while messages wait in line, then the lines empty.
function room(count, seed) {
  const r = seeded(seed), wires = [], people = Array.from({ length: count + 1 }, () => ({ song: demoProject() }));
  people.forEach((p) => { p.song = copy(people[0].song); });
  const desk = (p) => ({ get: () => p.song, put: (ops) => apply(p.song, ops), open: (s) => { p.song = s; }, check: (s) => { parseProject(JSON.stringify(s)); } });
  const host = new Host(desk(people[0]), (m, only) => people.slice(1).forEach((p, i) => { if (!only || only === `g${i}`) p.in.push(copy(m)); }));
  people.slice(1).forEach((p, i) => { p.in = []; p.out = []; p.guest = new Guest(`g${i}`, desk(p), (m) => p.out.push(copy(m))); host.welcome(`g${i}`); });
  const guests = people.slice(1), pump = (all) => {
    let busy = false;
    guests.forEach((p, i) => { while (p.in.length && (all || r() < 0.4)) { p.guest.receive(p.in.shift()); busy = true; } while (p.out.length && (all || r() < 0.4)) { host.receive(`g${i}`, p.out.shift()); busy = true; } });
    return busy;
  };
  return { r, people, guests, host, pump, wires };
}

test("three people end with the same song, whatever order edits arrive in", () => {
  for (let seed = 1; seed <= 25; seed++) {
    const { r, people, guests, host, pump } = room(2, seed);
    pump(true);
    for (let step = 0; step < 60; step++) {
      const i = Math.floor(r() * 3);
      if (i === 0 || people[i].song) poke(people[i].song, r, `s${i}`);
      if (r() < 0.5) host.flush();
      for (const g of guests) if (r() < 0.5) g.guest.flush();
      pump(false);
    }
    host.flush(); guests.forEach((g) => g.guest.flush());
    while (pump(true));
    host.tell();
    while (pump(true));
    for (const g of guests) same(g.song, people[0].song);
  }
});

test("a guest who lost an edit gets the song again, and a bad edit goes nowhere", () => {
  const { people, guests: [g], host, pump } = room(1, 3);
  pump(true);
  people[0].song.name = "One"; host.flush(); g.in.shift(); // lost on the way
  people[0].song.bpm = 99; host.flush();
  while (pump(true));
  assert.deepEqual([g.song.name, g.song.bpm], ["One", 99]);
  host.receive("g0", { t: "edit", n: 9, ops: [["set", ["bpm"], -5]] });
  host.receive("g0", { t: "edit", n: 10, ops: [["set", ["__proto__", "y"], 1]] });
  while (pump(true));
  assert.equal(people[0].song.bpm, 99);
  same(g.song, people[0].song);
});
