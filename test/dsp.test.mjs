import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeWav } from "../src/io/wav.ts";
import { readSmf, writeSmf } from "../src/io/smf.ts";
import { zip, unzip } from "../src/io/zip.ts";
import { integratedLufs, truePeak, toDb } from "../src/master/loudness.ts";
import { limit } from "../src/master/limiter.ts";
import { master } from "../src/master/match.ts";
import { detectTempo, detectKey } from "../src/dj/analysis.ts";

const SR = 48000;
const sine = (f, sec, amp = 1) => Float32Array.from({ length: SR * sec }, (_, i) => amp * Math.sin((2 * Math.PI * f * i) / SR));

test("wav header", () => {
  const w = encodeWav([new Float32Array(10), new Float32Array(10)], 44100, 16);
  assert.equal(new TextDecoder().decode(w.subarray(0, 4)), "RIFF");
  assert.equal(w.length, 44 + 40);
});

test("midi file round trip", () => {
  const notes = [{ t: 0, d: 0.5, p: 60, v: 1 }, { t: 1.5, d: 0.25, p: 64, v: 0.5 }];
  const back = readSmf(writeSmf({ ppq: 480, bpm: 124, tracks: [{ name: "Keys", notes }] }));
  assert.equal(back.bpm, 124);
  assert.equal(back.tracks[0].name, "Keys");
  assert.deepEqual(back.tracks[0].notes.map((n) => [n.t, n.d, n.p]), [[0, 0.5, 60], [1.5, 0.25, 64]]);
});

test("zip round trip", async () => {
  const files = await unzip(zip({ "a.txt": "hello", "dir/b.bin": new Uint8Array([1, 2, 3]) }));
  assert.equal(new TextDecoder().decode(files.get("a.txt")), "hello");
  assert.deepEqual([...files.get("dir/b.bin")], [1, 2, 3]);
});

test("loudness of a full scale 1 kHz sine in one channel is -3 LUFS", () => {
  const s = sine(997, 3);
  const l = integratedLufs([s, new Float32Array(s.length)], SR);
  assert.ok(Math.abs(l - -3.01) < 0.1, String(l));
});

test("limiter holds the ceiling", () => {
  const s = sine(100, 1, 2);
  const out = limit([s, s], SR, -1);
  assert.ok(toDb(truePeak(out)) < -0.5);
});

test("tempo from a click track", () => {
  const bpm = 128, x = new Float32Array(SR * 30);
  for (let b = 0.25; b < 30; b += 60 / bpm) for (let i = 0; i < 2000; i++) x[Math.round(b * SR) + i] = Math.sin(i / 20) * Math.exp(-i / 400);
  const r = detectTempo(x, SR);
  assert.ok(Math.abs(r.bpm - 128) < 0.5, String(r.bpm));
  const phase = ((r.firstBeat - 0.25) / (60 / bpm)) % 1;
  assert.ok(Math.min(Math.abs(phase), 1 - Math.abs(phase)) < 0.1, `first beat ${r.firstBeat}`);
});

test("key of an A minor chord", () => {
  const a = sine(220, 4, 0.3), c = sine(261.63, 4, 0.3), e = sine(329.63, 4, 0.3), a2 = sine(110, 4, 0.3);
  const x = a.map((v, i) => v + c[i] + e[i] + a2[i]);
  assert.equal(detectKey(x, SR).name, "Am");
});

test("reference mastering matches loudness and respects the ceiling", () => {
  const noise = (amp) => Float32Array.from({ length: SR * 8 }, () => (Math.random() * 2 - 1) * amp);
  const quiet = [noise(0.05), noise(0.05)];
  const loud = [noise(0.3), noise(0.3)];
  const { out, report } = master(quiet, SR, { reference: loud, ceiling: -1 });
  assert.ok(Math.abs(report.after.lufs - report.reference.lufs) < 1.5, JSON.stringify(report));
  assert.ok(report.after.truePeak < -0.8, String(report.after.truePeak));
  assert.equal(out[0].length, quiet[0].length);
});
