import test from "node:test";
import assert from "node:assert/strict";
import { barAt, barStart, bars, ceilBar, clicks, floorBar, position, roundBar, TimeMap, timeMap } from "../src/core/time.ts";
import { played, runNoteFx, mapPitch, validNoteFx, NOTE_FX_DEFAULTS } from "../src/core/midi-fx.ts";
import { readSmf, writeSmf } from "../src/io/smf.ts";
import { demoProject } from "../src/core/project.ts";
import { parseProject } from "../src/io/songs.ts";

const near = (a, b, e = 1e-6) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);

test("tempo changes: beats to seconds and back", () => {
  const t = new TimeMap({ bpm: 120, tempo: [{ beat: 8, bpm: 60, glide: true }, { beat: 12, bpm: 120 }] });
  near(t.sec(8), 4);
  near(t.sec(12) - t.sec(8), 4 * Math.log(2)); // four beats from 60 to 120, evenly
  near(t.sec(14) - t.sec(12), 1);
  near(t.bpm(10), 90);
  near(t.sec(-2), -1);
  for (const b of [-3, 0, 5.5, 8, 9.1, 11.99, 12, 40]) near(t.beat(t.sec(b)), b);
  assert.equal(t.steady(0, 8), 120); assert.equal(t.steady(4, 9), null); assert.equal(t.steady(12, 99), 120);
  assert.deepEqual(t.bends(7, 13), [8, 8.5, 9, 9.5, 10, 10.5, 11, 11.5, 12]);
  const p = { bpm: 100 };
  assert.equal(timeMap(p), timeMap(p)); p.bpm = 50; near(timeMap(p).sec(1), 1.2);
});

test("time signatures: bars, clicks and the position display", () => {
  const p = { sig: [4, 4], sigs: [{ bar: 2, sig: [3, 4] }, { bar: 4, sig: [7, 8] }] };
  assert.deepEqual(bars(p, 0, 21).map((b) => b.start), [0, 4, 8, 11, 14, 17.5]);
  assert.equal(barStart(p, 6), 21);
  assert.deepEqual([floorBar(p, 12.9), ceilBar(p, 11), ceilBar(p, 11.1), roundBar(p, 16)], [11, 11, 14, 17.5]);
  assert.deepEqual(barAt(p, 15).sig, [7, 8]);
  assert.deepEqual(position(p, 15.25), [5, 3, 2]);
  assert.deepEqual(clicks({ sig: [6, 8] }, 0, 3).map((c) => c.level), [2, 0, 0, 1, 0, 0]);
  assert.deepEqual(clicks({ sig: [4, 4] }, -4, 1).map((c) => c.level), [2, 0, 0, 0, 2]);
});

test("MIDI files keep tempo changes and time signatures", () => {
  const song = { ppq: 480, bpm: 90, sig: [3, 4], sigs: [{ bar: 2, sig: [4, 4] }], tempo: [{ beat: 6, bpm: 140 }], tracks: [{ name: "A", notes: [{ t: 0, d: 1, p: 60, v: 0.5 }] }] };
  const back = readSmf(writeSmf(song));
  assert.deepEqual([back.bpm, back.sig, back.sigs, back.tempo], [90, [3, 4], [{ bar: 2, sig: [4, 4] }], [{ beat: 6, bpm: 140 }]]);
  // A glide is written as small steps.
  const steps = readSmf(writeSmf({ ...song, tempo: [{ beat: 4, bpm: 90, glide: true }, { beat: 8, bpm: 120 }] })).tempo;
  assert.ok(steps.length >= 7 && steps.at(-1).beat === 8 && steps.at(-1).bpm === 120);
});

const fx = (type, p = {}) => ({ id: type, type, on: true, p: { ...NOTE_FX_DEFAULTS[type], ...p } });
const C = { root: 0, scale: "major" }, held = [60, 64, 67].map((p) => ({ t: 0, d: 2, p, v: 0.8 }));

test("arpeggiator: order, octaves and length", () => {
  const run = (p) => runNoteFx([fx("arp", { rate: 0.5, ...p })], C, held, 0, 2).map((n) => n.p);
  assert.deepEqual(run({}), [60, 64, 67, 60]);
  assert.deepEqual(run({ mode: 1 }), [67, 64, 60, 67]);
  assert.deepEqual(run({ mode: 2, rate: 0.25 }), [60, 64, 67, 64, 60, 64, 67, 64]);
  assert.deepEqual(run({ octaves: 2, rate: 0.25 }).slice(0, 6), [60, 64, 67, 72, 76, 79]);
  assert.deepEqual(run({ mode: 5 }).length, 12);
  assert.deepEqual(run({ mode: 4 }), run({ mode: 4 })); // random, but the same every time it plays
  const n = runNoteFx([fx("arp", { rate: 0.5, gate: 0.5 })], C, held, 0, 2)[1];
  assert.deepEqual([n.t, n.d], [0.5, 0.25]);
});

test("note effects give the same notes in small windows as in one", () => {
  const chain = [fx("scale", { shift: 2 }), fx("chord", { strum: 0.05 }), fx("arp", { rate: 0.25, mode: 2 })], raw = [{ t: 0, d: 1.5, p: 60, v: 1 }, { t: 1, d: 2, p: 65, v: 0.5 }];
  const all = runNoteFx(chain, C, raw, 0, 4), cut = [];
  for (let a = 0; a < 4; a += 0.13) cut.push(...runNoteFx(chain, C, raw, a, Math.min(4, a + 0.13)));
  assert.deepEqual(cut, all);
});

test("chord and scale effects follow the key", () => {
  assert.deepEqual(mapPitch([fx("chord")], C, 62), [[62, 0], [65, 0], [69, 0]]);
  assert.deepEqual(mapPitch([fx("chord", { inversion: 1, strum: 0.1 })], C, 60).map((x) => x[0]), [64, 67, 72]);
  assert.deepEqual(mapPitch([fx("scale")], C, 61), [[60, 0]]);
  assert.deepEqual(mapPitch([fx("scale", { own: 1, root: 1, scale: 0 })], C, 60), [[60, 0]]);
  assert.equal(played([fx("arp", { rate: 0.5 })], C, { len: 2, notes: held }, { len: 4, off: 1 }).length, 8);
  assert.ok(!validNoteFx([{ ...fx("arp"), p: { rate: 0 } }]) && !validNoteFx([{ id: "a", type: "constructor", on: true, p: {} }]) && validNoteFx([fx("arp")]));
});

test("project files with bad timing, markers or plugins are refused", () => {
  const with_ = (f) => { const p = demoProject(); f(p); return () => parseProject(JSON.stringify(p)); };
  with_((p) => { p.tempo = [{ beat: 4, bpm: 90 }]; p.sigs = [{ bar: 2, sig: [7, 8] }]; p.tracks[1].noteFx = [fx("chord")]; })();
  for (const f of [
    (p) => { p.tempo = [{ beat: 4, bpm: 0 }]; }, (p) => { p.sigs = [{ bar: 1, sig: [4, 3] }]; }, (p) => { p.sig = [0, 4]; },
    (p) => { p.tracks[1].noteFx = [{ type: "arp" }]; }, (p) => { p.tracks[0].fx.push({ id: "x", type: "plugin", on: true, p: {}, plugin: { url: "javascript:1", name: "x" } }); },
    (p) => { p.tracks[0].fx.push({ id: "x", type: "toString", on: true, p: {} }); },
    (p) => { p.tracks[0].slots[0].audio = { s: "a", off: 0, gain: 0, fadeIn: 0, fadeOut: 0, warp: "off", comp: [{ at: 0, take: 3 }] }; },
    (p) => { p.tracks[0].slots[0].audio = { s: "a", off: 0, gain: 0, fadeIn: 0, fadeOut: 0, warp: "off", marks: [{ b: 1, s: 1 }, { b: 1, s: 2 }] }; },
  ]) assert.throws(with_(f), /Invalid/);
});
