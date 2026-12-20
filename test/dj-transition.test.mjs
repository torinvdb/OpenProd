import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { bassTrade, nextPhrase } from "../src/dj/transition.ts";
import { encodeAudio, EXPORT_FORMATS } from "../src/io/audio.ts";
import { readRender, importedKey, renders, scoreInfo, inheritRender } from "../src/io/render-info.ts";
import { SONGS, run } from "../src/songs/index.ts";
import { emptySong, synthTrack } from "../src/songs/build.ts";
import { newClip } from "../src/core/project.ts";

test("score estimate follows transposition and ignores drum-only material", () => {
  const p = emptySong("Untitled", 127, ["a"]);
  assert.equal(scoreInfo(p, 0).key, "");
  const t = synthTrack(p, "test", 0, {});
  const c = newClip("x", 4, 0, [62, 65, 69].map(p => ({ p, d: 1, t: 0, v: 1 })));
  t.slots[0] = c;
  t.lane.push({ start: 0, clip: c.id, len: 4 });
  assert.equal(scoreInfo(p, 0).key, "7A");
  c.notes.forEach(n => n.p += 5);
  assert.equal(scoreInfo(p, 0).key, "6A");
  t.mute = true;
  assert.equal(scoreInfo(p, 0).key, "");
  for (const [id, key] of [["night-drive", "4A"], ["second-sun", "5A"]]) {
    assert.equal(scoreInfo(run(SONGS.find(s => s.id === id)), 0).key, key);
  }
});

test("only tagged renders override the detector, across export formats and mastering", () => {
  const source = {}, info = { key: "12B", bpm: 126.5, firstBeat: 0.03125 };
  renders.set(source, info);
  const master = inheritRender({}, source);
  const fallback = { camelot: "7B", name: "F" };
  for (const [format] of EXPORT_FORMATS) {
    const ch = [new Float32Array(4097)];
    const raw = encodeAudio(ch, 44100, format);
    const tagged = encodeAudio(ch, 44100, format, master);
    assert.deepEqual(readRender(tagged), info);
    assert.deepEqual(importedKey(readRender(tagged), fallback), { key: "12B", keyName: "E", keySource: "score-tag" });
    assert.equal(readRender(raw), undefined);
    assert.equal(importedKey(readRender(raw), fallback).keySource, "audio");
    const at = format.startsWith("flac") ? 46 : tagged.length - 16;
    assert.equal(readRender(tagged.subarray(0, at + 15)), undefined);
    tagged[at + 5] = 255;
    assert.equal(readRender(tagged), undefined);
  }
});

test("long blends wait for eight bars and trade bass over four beats", () => {
  assert.equal(nextPhrase(352.64, 32), 384);
  assert.equal(nextPhrase(192.3, 32), 224);
  assert.equal(nextPhrase(352.64, 16), 368);
  assert.deepEqual(bassTrade(62, 32), [0, -26]);
  assert.deepEqual(bassTrade(66, 32), [-26, 0]);
  const mid = bassTrade(64, 32);
  assert.equal(mid[0], mid[1]);
  for (let i = 0; i <= 12800; i++) {
    const pair = bassTrade(i / 100, 32);
    assert.ok(pair.reduce((sum, db) => sum + 10 ** (db / 20), 0) < 1.051);
  }
});

test("worklet launches on the scheduled frame at locked rate, with pause cancellation", () => {
  let Player;
  const env = { sampleRate: 48000, currentFrame: 256, currentTime: 256 / 48000,
    AudioWorkletProcessor: class { port = { postMessage() {} }; },
    registerProcessor: (_, cls) => { Player = cls; } };
  runInNewContext(readFileSync("public/deck-processor.js", "utf8"), env);
  const deck = new Player();
  const src = Float32Array.from({ length: 2048 }, (_, i) => i / 2048);
  deck.message({ type: "load", sampleRate: 48000, ch: [src] });
  deck.message({ type: "rate", rate: 1.125 });
  const launch = { type: "launch", frame: 300, sec: 0.01 };
  const out = new Float32Array(128);
  deck.message(launch);
  deck.message({ type: "pause" });
  deck.process([], [[out]]);
  assert.ok(out.every(v => !v));
  deck.message(launch);
  deck.process([], [[out]]);
  assert.equal(out.findIndex(v => v), 44);
  assert.equal(out[44], src[480]);
  assert.equal(out[52], src[489]);
});
