import test from "node:test";
import assert from "node:assert/strict";
import { parseProject } from "../src/io/songs.ts";
import { demoProject } from "../src/core/project.ts";
import { run, SONGS } from "../src/songs/index.ts";

test("v1 demo and both arrangements migrate without edits", () => {
  for (const p of [demoProject(), ...SONGS.map(s => run(s))]) {
    const json = JSON.stringify(p);
    assert.equal(JSON.stringify(parseProject(json)), json);
  }
});

test("reject damaged projects before loading the audio engine", () => {
  for (const mutate of [
    p => delete p.master.glue, p => p.tracks[1].id = p.tracks[0].id,
    p => p.tracks[0].slots[0].notes[0].t = null, p => p.tracks[0].instrument.params.pads = [null],
  ]) {
    const project = demoProject();
    mutate(project);
    assert.throws(() => parseProject(JSON.stringify(project)));
  }
});
