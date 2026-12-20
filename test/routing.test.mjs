import test from "node:test";
import assert from "node:assert/strict";
import { depths, smoothSeam } from "../src/core/routing.ts";
import { parseProject } from "../src/io/songs.ts";
import { demoProject } from "../src/core/project.ts";

test("signed routes share headroom with existing modulation", () => {
  const r = (target, amount) => ({source:"sine", target, amount});
  assert.deepEqual(depths([r("cutoff", 1),r("cutoff",-1),r("pitch",0.2),r("pan",-1)],0.25,0.5,0.3), [900,-900,10,-0.7]);
});

test("old synth projects round trip and invalid matrices or frames fail before playback", () => {
  const p = demoProject();
  assert.equal(JSON.stringify(parseProject(JSON.stringify(p))),JSON.stringify(p));
  const params = p.tracks.find(t => t.instrument.type === "synth").instrument.params;
  const row = {source:"triangle",target:"pitch",amount:-0.28};
  for (const routes of [[{...row,amount:1.1}],[{...row,source:"unknown"}],[{...row,target:"master"}],Array(7).fill(row)]) {
    params.routes = routes;
    assert.throws(() => parseProject(JSON.stringify(p)));
  }
  params.routes = [row];
  params.frameB = [1,0,0];
  assert.throws(() => parseProject(JSON.stringify(p)));
});

test("smoothing respects trim boundaries and keeps loop duration", () => {
  const data = Float32Array.from({length:1200},(_,i)=>i/600-1);
  const before = data.slice();
  smoothSeam(data,100,1100,80);
  assert.equal(data[100],data[1099]);
  for (const [start,end] of [[0,100],[180,1020],[1100,1200]])
    assert.deepEqual(data.slice(start,end),before.slice(start,end));
});
