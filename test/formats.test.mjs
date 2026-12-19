import { test } from "node:test";
import assert from "node:assert/strict";
import { encodeAiff, decodeAiff, encodeFlac, encodeAudio, extOf } from "../src/io/audio.ts";
import { toSeratoCrate, fromSeratoCrate, fromM3u, toM3u } from "../src/dj/library.ts";

const tone = (n, sr = 44100) => [0, 1].map((c) => Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * (440 + c * 110) * i) / sr)));

test("AIFF round trip keeps samples within one LSB", () => {
  for (const bits of [16, 24]) {
    const chs = tone(5000);
    const back = decodeAiff(encodeAiff(chs, 44100, bits));
    assert.equal(back.sr, 44100);
    assert.equal(back.chs.length, 2);
    const lsb = 1 / 2 ** (bits - 1);
    for (let c = 0; c < 2; c++) for (let i = 0; i < 5000; i += 97) assert.ok(Math.abs(back.chs[c][i] - chs[c][i]) <= lsb * 1.01);
  }
});

test("FLAC stream has a valid header and STREAMINFO", () => {
  const b = encodeFlac(tone(10000), 48000, 16);
  assert.equal(String.fromCharCode(...b.subarray(0, 4)), "fLaC");
  assert.equal(b[4] & 0x7f, 0); // STREAMINFO block
  const sr = (b[18] << 12) | (b[19] << 4) | (b[20] >> 4);
  assert.equal(sr, 48000);
  // Compresses a pure tone well below raw PCM size.
  assert.ok(b.length < 10000 * 2 * 2 * 0.8);
});

test("encodeAudio picks the right container", () => {
  const chs = tone(100);
  assert.equal(String.fromCharCode(...encodeAudio(chs, 44100, "wav16").subarray(0, 4)), "RIFF");
  assert.equal(String.fromCharCode(...encodeAudio(chs, 44100, "aiff24").subarray(0, 4)), "FORM");
  assert.equal(String.fromCharCode(...encodeAudio(chs, 44100, "flac24").subarray(0, 4)), "fLaC");
  assert.equal(extOf("flac16"), "flac");
});

test("Serato crate round trip", () => {
  const paths = ["Music/Artist - One.wav", "Music/Ünïcode - Two.flac"];
  assert.deepEqual(fromSeratoCrate(toSeratoCrate(paths)), paths);
});

test("M3U parse reads names and skips comments", () => {
  const r = fromM3u("#EXTM3U\n#PLAYLIST:Warm up\n#EXTINF:200,A - B\n../Music/A - B.wav\r\nC.mp3\n");
  assert.deepEqual(r.files, ["A - B.wav", "C.mp3"]);
  const out = toM3u([{ id: "1", title: "B", artist: "A", file: "A - B.wav", duration: 200, bpm: 128, firstBeat: 0, key: "4A", keyName: "F minor", cues: [], added: 0 }], "/Music");
  assert.match(out, /#EXTM3U/);
  assert.match(out, /A - B\.wav/);
});
