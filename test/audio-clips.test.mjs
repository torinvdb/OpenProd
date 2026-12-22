import test from "node:test";
import assert from "node:assert/strict";
import { resample, stretch, transpose } from "../src/core/stretch.ts";
import { sing } from "../scripts/voice.mjs";
import { detect, nearest, notesOf, tuneVoice } from "../src/core/pitch.ts";
import { beatOf, dropTake, fadeAt, paintComp, partsOf, planOf, sourceAt, useTake, work } from "../src/core/clip-audio.ts";
import { flatTime, TimeMap } from "../src/core/time.ts";
import { onsets } from "../src/core/onsets.ts";
import { findHold } from "../src/core/sustain.ts";
import { chordOn, stepInKey } from "../src/core/scales.ts";
import { clipOf, newClip, newTrack, unroll } from "../src/core/project.ts";
import { autoSpec, targetsFor } from "../src/core/automation.ts";
import { FX_ABOUT, FX_AUTO, FX_DEFAULTS, FX_PARAM, FX_RANGES } from "../src/core/fx-spec.ts";

const SR = 44100;
const tone = (hz, sec, amp = 0.5) => Float32Array.from({ length: SR * sec }, (_, i) => amp * (Math.sin((2 * Math.PI * hz * i) / SR) + 0.4 * Math.sin((4 * Math.PI * hz * i) / SR)));
const median = (t) => { const v = [...t.f0].filter(Boolean).sort((a, b) => a - b); return v[v.length >> 1]; };
const cents = (a, b) => 1200 * Math.log2(a / b);
const rms = (x) => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);

test("stretch changes the length and keeps pitch and level", () => {
  const x = tone(220, 2);
  for (const r of [0.75, 1.3, 2]) {
    const [y] = stretch([x], r, SR);
    assert.ok(Math.abs(y.length - x.length * r) <= 1);
    assert.ok(Math.abs(cents(median(detect(y, SR)), 220)) < 6, `ratio ${r}`);
    assert.ok(Math.abs(rms(y) / rms(x) - 1) < 0.08, `level at ${r}`);
  }
});

test("a stretched click train keeps its spacing", () => {
  const x = new Float32Array(SR * 2);
  for (let k = 0; k < 4; k++) for (let i = 0; i < 400; i++) x[k * SR / 2 + i + 200] = Math.exp(-i / 60) * Math.sin(i * 0.3);
  const [y] = stretch([x], 1.25, SR);
  for (let k = 0; k < 4; k++) {
    const want = (k * SR / 2 + 200) * 1.25;
    let best = 0, at = 0;
    for (let i = Math.max(0, want - 6000 | 0); i < want + 6000; i++) if (Math.abs(y[i]) > best) { best = Math.abs(y[i]); at = i; }
    assert.ok(Math.abs(at - want) < SR * 0.025, `click ${k} off by ${((at - want) / SR * 1000).toFixed(1)} ms`);
  }
});

test("transpose moves the pitch and keeps the length", () => {
  const x = tone(220, 1.5), [y] = transpose([x], 5, SR);
  assert.equal(y.length, x.length);
  assert.ok(Math.abs(cents(median(detect(y, SR)), 220 * 2 ** (5 / 12))) < 8);
  assert.equal(resample(x, 2).length, x.length / 2);
});

test("a sung vowel with a strong second harmonic keeps its octave", () => {
  const x = sing([{ t: 0, d: 1.5, p: 66, v: "a" }, { t: 1.5, d: 1.5, p: 71, v: "i" }], SR), t = detect(x, SR);
  const at = (s) => 69 + 12 * Math.log2(t.f0[Math.round(s / t.hop)] / 440);
  assert.ok(Math.abs(at(1) - 66) < 0.8 && Math.abs(at(2.5) - 71) < 0.8, `${at(1)} ${at(2.5)}`);
});

test("pitch detection finds a low and a high voice, and silence", () => {
  for (const hz of [98, 220, 660]) assert.ok(Math.abs(cents(median(detect(tone(hz, 0.6), SR)), hz)) < 8, String(hz));
  assert.ok(detect(new Float32Array(SR), SR).f0.every((f) => f === 0));
});

test("tuning pulls a flat note onto the key and leaves the timing", () => {
  const x = tone(440 * 2 ** (-40 / 1200), 1.5); // A4, 40 cents flat
  const [full] = tuneVoice([x], SR, { amount: 1, speed: 0, root: 2, scale: "major" });
  assert.equal(full.length, x.length);
  assert.ok(Math.abs(cents(median(detect(full, SR)), 440)) < 8);
  const [half] = tuneVoice([x], SR, { amount: 0.5, speed: 0, root: 2, scale: "major" });
  assert.ok(Math.abs(cents(median(detect(half, SR)), 440) + 20) < 8);
  assert.ok(Math.abs(rms(full) / rms(x) - 1) < 0.15);
  assert.equal(nearest(63.4, 0, "major"), 64); // E, not Eb
});

test("clip timing: warp, offset, fades and jobs", () => {
  const a = { s: "x", off: 1, gain: 0, fadeIn: 0.5, fadeOut: 1, bpm: 100, warp: "stretch" };
  const plan = (c, bpm) => planOf(c, 0, 16, 8, flatTime(bpm)), near = (x, y) => assert.ok(Math.abs(x - y) < 1e-4, `${x} is not ${y}`);
  // Four beats at 120 are 2 seconds of the song and 2.4 of a source played at 100.
  const p = plan(a, 120);
  assert.equal(p.rawRate, 1.2); near(p.raw(4), 1 + 2.4);
  assert.equal(p.rate, 1); near(p.read(4), 1 / 1.2 + 2); near(p.job.ratio, 1 / 1.2);
  assert.equal(plan({ ...a, bpm: 120 }, 120).job, null);
  assert.equal(plan({ ...a, warp: "off" }, 90).job, null);
  assert.ok(plan({ ...a, warp: "off", semis: 2 }, 90).job);
  assert.equal(fadeAt(a, 0.25, 8), 0.5);
  assert.equal(fadeAt(a, 7.5, 8), 0.5);
  assert.equal(fadeAt(a, 4, 8), 1);
  const [r] = work([Float32Array.of(1, 2, 3)], SR, { ratio: 1, semis: 0, reverse: true });
  assert.deepEqual([...r], [3, 2, 1]);
});

test("a block can start partway into its clip", () => {
  const c = newClip("c", 4, 0, [0, 1, 2, 3].map((t) => ({ t, d: 0.5, p: 60 + t, v: 1 })));
  assert.deepEqual(unroll(c, { clip: c.id, start: 8, len: 4, off: 2 }).map((n) => [n.t, n.p]), [[0, 62], [1, 63], [2, 60], [3, 61]]);
  const t = newTrack("t", { type: "audio", params: { input: "", mono: true, monitor: false } }, 0, 1);
  t.pool = [c];
  assert.equal(clipOf(t, c.id), c);
});

test("chords and steps stay in the key", () => {
  const key = { root: 0, scale: "major" };
  assert.deepEqual(chordOn(62, "scale3", key), [62, 65, 69]);
  assert.deepEqual(chordOn(60, "scale7", key), [60, 64, 67, 71]);
  assert.deepEqual(chordOn(60, "min7", key), [60, 63, 67, 70]);
  assert.equal(stepInKey(64, 0, "major", 1), 65);
});

test("every effect has a description, labels, ranges and valid automation", () => {
  for (const [type, p] of Object.entries(FX_DEFAULTS)) {
    if (type === "plugin") continue;
    assert.ok(FX_ABOUT[type], type);
    for (const [k, v] of Object.entries(p)) {
      const [lo, hi] = FX_RANGES[k] ?? [];
      assert.ok(FX_PARAM[k] && v >= lo && v <= hi, `${type}.${k}`);
    }
    for (const k of FX_AUTO[type]) assert.ok(k in p, `${type}.${k}`);
  }
  const t = newTrack("t", { type: "sampler", params: { root: 60, a: 0, r: 0, gain: 1, loop: false } }, 0, 1);
  t.fx.push({ id: "f1", type: "filter", on: true, p: { freq: 500 } });
  assert.ok(targetsFor(t).includes("fx:f1:freq") && !targetsFor(t).includes("cutoff"));
  const s = autoSpec("fx:f1:freq", t);
  assert.equal(s.label, "Filter: Frequency");
  assert.equal(s.rest, 500);
});

test("warp markers hold a moment of the source on its beat", () => {
  const a = { s: "x", off: 0, gain: 0, fadeIn: 0, fadeOut: 0, bpm: 120, warp: "stretch", marks: [{ b: 0, s: 0 }, { b: 2, s: 1.2 }, { b: 4, s: 2 }] };
  assert.equal(sourceAt(a, 2), 1.2);
  assert.ok(Math.abs(sourceAt(a, 3) - 1.6) < 1e-9 && Math.abs(beatOf(a, 1.6) - 3) < 1e-9 && Math.abs(sourceAt(a, 5) - 2.5) < 1e-9);
  // A click late at 1.2 s comes out on beat 2, one second in.
  const x = new Float32Array(SR * 2.2);
  for (let i = 0; i < 300; i++) x[Math.round(1.2 * SR) + i] = Math.exp(-i / 50) * Math.sin(i * 0.4);
  const p = planOf(a, 0, 4, 0, flatTime(120)), [y] = work([x], SR, p.job);
  let best = 0, at = 0;
  y.forEach((v, i) => { if (Math.abs(v) > best) { best = Math.abs(v); at = i; } });
  assert.ok(Math.abs(at / SR - p.read(2)) < 0.02, `${at / SR} against ${p.read(2)}`);
});

test("audio follows a changing tempo and keeps its pitch", () => {
  const time = new TimeMap({ bpm: 120, tempo: [{ beat: 4, bpm: 80 }] }), a = { s: "x", off: 0, gain: 0, fadeIn: 0, fadeOut: 0, bpm: 120, warp: "stretch" };
  const p = planOf(a, 0, 8, 0, time), [y] = work([tone(220, 4.2)], SR, p.job);
  assert.ok(Math.abs(p.read(8) - p.read(0) - (2 + 3)) < 1e-3); // 4 beats at 120 and 4 at 80
  assert.ok(Math.abs(cents(median(detect(y, SR)), 220)) < 8);
  // Tape style: the second half plays at two thirds of the speed, a fifth lower.
  const tape = planOf({ ...a, warp: "repitch" }, 0, 8, 0, time), [z] = work([tone(220, 4.2)], SR, tape.job);
  assert.ok(Math.abs(cents(median(detect(z.subarray(SR * 3, SR * 4.8), SR)), 220 * 2 / 3)) < 8);
  // A take recorded over that change already fits it, so it plays untouched.
  const live = { ...a, marks: [0, 4, 8].map((b) => ({ b, s: 0.3 + time.sec(b) })) };
  assert.equal(planOf(live, 0, 8, 0, time).job, null);
});

test("parts of several takes make one clip", () => {
  const a = { s: "x", off: 5, gain: 0, fadeIn: 0, fadeOut: 0, warp: "stretch", bpm: 120, take: 2, takes: [0, 2.5, 5].map((off, i) => ({ s: "x", off, name: `Take ${i + 1}` })) };
  const show = () => partsOf(a, 8).map((p) => [p.from, p.to, p.take, p.audio.off]);
  assert.deepEqual(show(), [[0, 8, 2, 5]]);
  paintComp(a, 8, 2, 4, 0);
  assert.deepEqual(show(), [[0, 2, 2, 5], [2, 4, 0, 0], [4, 8, 2, 5]]);
  paintComp(a, 8, 3, 8, 1);
  assert.deepEqual(show(), [[0, 2, 2, 5], [2, 3, 0, 0], [3, 8, 1, 2.5]]);
  // Edits stay with the take they were made on.
  a.fix = [{ a: 5, b: 6, st: 1, flat: 0 }];
  useTake(a, 0);
  assert.equal(a.fix, undefined); assert.equal(a.off, 0);
  assert.equal(partsOf(a, 8)[0].audio.fix.length, 1);
  dropTake(a, 1);
  assert.deepEqual(show().map((x) => x[2]), [1, 0, 1]);
});

test("one note can move while the others stay", () => {
  const x = sing([{ t: 0, d: 0.8, p: 60, v: "a" }, { t: 0.8, d: 0.8, p: 64, v: "a" }, { t: 1.6, d: 0.8, p: 62, v: "a" }], SR), track = detect(x, SR), notes = notesOf(track);
  assert.deepEqual(notes.map((n) => Math.round(n.mid)), [60, 64, 62]);
  const [y] = tuneVoice([x], SR, undefined, [{ a: notes[1].a, b: notes[1].b, st: 1, flat: 1 }]);
  assert.equal(y.length, x.length);
  assert.deepEqual(notesOf(detect(y, SR)).map((n) => Math.round(n.mid)), [60, 65, 62]);
});

test("onsets are found where hits start", () => {
  const at = [0.2, 0.71, 1.18, 1.7], x = new Float32Array(SR * 2.2);
  for (const s of at) for (let i = 0; i < SR * 0.25; i++) x[Math.round(s * SR) + i] += Math.exp(-i / 3000) * Math.sin(i * 0.05) * 0.6;
  const got = onsets(x, SR);
  assert.equal(got.length, 4, got.join(" "));
  got.forEach((s, i) => assert.ok(Math.abs(s - at[i]) < 0.012, `${s} against ${at[i]}`));
});

test("held sounds loop without a jump, struck ones do not loop", () => {
  const held = Float32Array.from({ length: SR * 4 }, (_, i) => 0.4 * Math.min(1, i / 4000) * Math.sin(i * 0.031) * (1 + 0.1 * Math.sin(i / 9000)));
  const loop = findHold([held], SR);
  assert.ok(loop && loop.end - loop.start > SR);
  const c = loop.chans[0], jump = Math.abs(c[loop.end - 1] - c[loop.start]);
  assert.ok(jump < 0.02, String(jump));
  assert.equal(findHold([held.map((v, i) => v * Math.exp(-i / SR))], SR), null);
});
