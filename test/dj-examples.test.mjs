import { test } from "node:test";
import assert from "node:assert/strict";
import { SONGS, run } from "../src/songs/index.ts";
import { detectKey } from "../src/dj/analysis.ts";
import { toRekordboxXml, toTraktorNml } from "../src/dj/library.ts";
import { mtof } from "../src/core/util.ts";

const examples = [
  ["night-drive", "Pad", "Fm", "4A"],
  ["second-sun", "Strings", "Cm", "5A"],
];

for (const [id, name, keyName, key] of examples) {
  test(`${id} opening chord and DJ export key agree`, () => {
    const song = run(SONGS.find(s => s.id === id));
    const track = song.tracks.find(t => t.name === name);
    const chord = track.slots.find(c => c?.name === "Chords").notes.filter(n => n.t === 0);
    // Use the score without a kick to obtain an independent key reference.
    const sr = 44100;
    const pcm = new Float32Array(sr * 2);
    for (const n of chord) {
      const step = 2 * Math.PI * mtof(n.p) / sr;
      for (let i = 0; i < pcm.length; i++) pcm[i] += Math.sin(step * i) / chord.length;
    }
    const result = detectKey(pcm, sr);
    assert.deepEqual(result, { name: keyName, camelot: key });
    const item = {
      id, title: song.name, artist: "", file: id + ".wav", bpm: song.bpm,
      duration: song.arrangeLen * 4 * 60 / song.bpm, firstBeat: 0.032,
      key: result.camelot, keyName: result.name, cues: [], added: 0,
    };
    assert.ok(toRekordboxXml([item], "/Music").includes(`Tonality="${keyName}"`));
    assert.ok(toTraktorNml([item], "/Music").includes(`KEY="${keyName}"`));
  });
}

test("the example grids share a 60 second, four-phrase transition window", () => {
  const [outgoing, incoming] = examples.map(([id]) => run(SONGS.find(s => s.id === id)));
  for (const song of [outgoing, incoming]) {
    assert.deepEqual(song.sig, [4, 4]);
    assert.equal(song.bpm, 128);
    assert.equal(song.arrangeLen % 8, 0);
    const start = song === outgoing ? (song.arrangeLen - 32) * 4 : 0;
    const drum = song.tracks.find(t => t.instrument.type === "drums");
    const kicks = [];
    for (const placement of drum.lane) {
      const clip = drum.slots.find(c => c?.id === placement.clip);
      for (let b = placement.start; b < placement.start + placement.len; b += clip.len) {
        for (const n of clip.notes) {
          const beat = b + n.t;
          if (n.p === 36 && beat < placement.start + placement.len && beat >= start && beat < start + 128) kicks.push(beat - start);
        }
      }
    }
    assert.deepEqual(kicks, Array.from({ length: 128 }, (_, i) => i));
    assert.deepEqual([0, 32, 64, 96, 128].map(b => b * 60 / song.bpm), [0, 15, 30, 45, 60]);
  }
});
