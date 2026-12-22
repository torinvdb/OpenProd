import test from "node:test";
import assert from "node:assert/strict";
import { resample, stretch, transpose } from "../src/core/stretch.ts";
import { sing } from "../scripts/voice.mjs";
import { detect, nearest, tuneVoice } from "../src/core/pitch.ts";
import { fadeAt, jobOf, readAt, work } from "../src/core/clip-audio.ts";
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
  assert.deepEqual(readAt(a, 120, 2, false), { at: 1 + 2 * 1.2, rate: 1.2 });
  assert.equal(readAt(a, 120, 2, true).rate, 1);
  assert.ok(Math.abs(readAt(a, 120, 2, true).at - (1 / 1.2 + 2)) < 1e-9);
  assert.equal(jobOf({ ...a, bpm: 120 }, 120), null);
  assert.equal(jobOf({ ...a, warp: "off" }, 90), null);
  assert.ok(jobOf({ ...a, warp: "off", semis: 2 }, 90));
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
