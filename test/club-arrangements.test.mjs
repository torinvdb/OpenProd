import { test } from "node:test";
import assert from "node:assert/strict";
import { SONGS, run } from "../src/songs/index.ts";
import { renderFactory } from "../src/sounds/factory.ts";

for (const song of SONGS.filter(s => ["night-drive", "second-sun"].includes(s.id))) {
  const p = run(song);
  test(`${song.name} leaves both 32-bar transitions to percussion`, () => {
    assert.equal(p.arrangeLen, 128);
    for (const t of p.tracks) {
      if (t.instrument.type === "drums") continue;
      for (const pl of t.lane) {
        assert.ok(pl.start >= 128 && pl.start + pl.len <= 384, t.name);
      }
    }
    const kit = p.tracks[0];
    const beats = [];
    for (const pl of kit.lane) {
      const clip = kit.slots.find(c => c?.id === pl.clip);
      for (let b = pl.start; b < pl.start + pl.len; b += clip.len) {
        for (const n of clip.notes) if (n.p === 36 && b + n.t < pl.start + pl.len) beats.push(b + n.t);
      }
    }
    const expected = Array.from({ length: 512 }, (_, i) => i).filter(b => b < 224 || b >= 256);
    assert.deepEqual(beats, expected);
  });

  test(`${song.name} kick ends before the first offbeat and bass gates leave each downbeat free`, () => {
    const pad = p.tracks[0].instrument.params.pads[0];
    for (const sr of [44100, 48000]) {
      const pcm = renderFactory(pad.sample.replace("factory:", ""), sr).ch[0];
      assert.ok(pcm.length / sr / 2 ** (pad.tune / 12) < 30 / p.bpm);
      assert.equal(Math.abs(pcm[0]), 0);
      assert.equal(Math.abs(pcm.at(-1)), 0);
    }
    const bass = p.tracks.find(t => t.name === "Bass");
    for (const clip of bass.slots.filter(Boolean)) {
      for (const n of clip.notes) {
        const offset = n.t % 1 + (n.t * 4 % 2 === 1 ? p.swing * 0.125 : 0);
        assert.ok(offset > 0 && offset + n.d < 1, `${clip.name} at ${n.t}`);
      }
    }
  });
}

for (const id of ["night-drive", "second-sun"]) {
  test(`${id} drop leaves space for the first bass pickup and starts with melody`, () => {
    const p = run(SONGS.find(s => s.id === id));
    const drop = 64 * 4;
    const bass = p.tracks.find(t => t.name === "Bass");
    const pad = p.tracks[0].instrument.params.pads[0];
    const earliest = Math.min(...bass.slots.filter(Boolean).flatMap(c => c.notes.map(n =>
      n.t % 1 + (n.t * 4 % 2 === 1 ? p.swing * 0.125 : 0))));
    for (const sr of [44100, 48000]) {
      const kick = renderFactory(pad.sample.slice("factory:".length), sr).ch[0];
      assert.ok(kick.length / sr / 2 ** (pad.tune / 12) < earliest * 60 / p.bpm);
    }
    const melody = p.tracks.find(t => t.name === (id === "night-drive" ? "Acid" : "Lead"));
    const atDrop = t => t.lane.filter(l => l.start === drop).map(l => t.slots.find(c => c?.id === l.clip));
    assert.ok(atDrop(melody).some(c => c.notes.some(n => n.t === 0)));
    assert.ok(atDrop(bass).some(c => c.notes.some(n => n.t === 0.5)));
    for (const t of p.tracks.filter(t => t.instrument.type === "drums")) {
      for (const c of atDrop(t)) {
        assert.ok(c.notes.every(n => !["cr", "rd", "tb"].includes(t.instrument.params.pads[n.p - 36].name)));
      }
    }
  });
}

test("the two demos keep hand percussion unpitched and kick weight after the attack", () => {
  for (const [id, root] of [["night-drive", "f"], ["second-sun", "g"]]) {
    const p = run(SONGS.find(s => s.id === id));
    const pads = p.tracks.filter(t => t.instrument.type === "drums").flatMap(t => t.instrument.params.pads);
    assert.ok(pads.some(p => p.sample === "factory:palm"));
    assert.ok(!pads.some(p => /^factory:(conga-|woodblock)/.test(p.sample)));
    assert.equal(pads[0].sample, "factory:kick-floor-" + root);
    for (const sr of [44100, 48000]) {
      const legacy = renderFactory("kick-short-" + root, sr).ch[0];
      const floor = renderFactory("kick-floor-" + root, sr).ch[0];
      const body = pcm => pcm.slice(sr * 0.045, sr * 0.085).reduce((n, x) => n + x * x, 0);
      assert.ok(body(floor) > 2 * body(legacy));
      assert.equal(floor.length, legacy.length);
    }
  }
});
