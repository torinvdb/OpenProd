import test from "node:test";
import assert from "node:assert/strict";
import { demoProject } from "../src/core/project.ts";
import { beatProject, isBeat } from "../src/ui/beat.ts";

test("First beat is a regular one-bar project using the First Session drum notes", () => {
  const demo = demoProject();
  const p = JSON.parse(JSON.stringify(beatProject()));
  assert.ok(isBeat(p));
  assert.equal(p.bpm, demo.bpm);
  assert.equal(p.version, demo.version);
  assert.deepEqual(p.tracks.map(t => t.slots[0].notes.length), [4, 2, 4, 0]);
  for (const t of p.tracks) {
    const clip = t.slots[0];
    assert.deepEqual(t.lane, [{ clip: clip.id, start: 0, len: 4 }]);
    assert.deepEqual(clip.notes, demo.tracks[0].slots[1].notes.filter(n => n.p === clip.notes[0]?.p));
  }
});

test("Studio projects that do not fit the grid stay in Studio", () => {
  assert.equal(isBeat(demoProject()), false);
  for (const modify of [
    p => p.scenes.push("Outro"),
    p => p.tracks.pop(),
    p => p.tracks[0].slots[0] = null,
    p => p.tracks[0].slots[0].notes[0].t = 0.12,
    p => p.tracks[0].slots[0].notes[0].t = 1,
    p => p.tracks[0].slots[0].notes[0].p = 41,
  ]) {
    const p = beatProject();
    modify(p);
    assert.equal(isBeat(p), false);
  }
});
