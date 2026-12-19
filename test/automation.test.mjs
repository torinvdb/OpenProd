import { test } from "node:test";
import assert from "node:assert/strict";
import { valueAt, tidy, filterFreqs, laneOf } from "../src/core/automation.ts";

test("valueAt holds ends and interpolates", () => {
  const p = [[4, 0], [8, 1]];
  assert.equal(valueAt(p, 0), 0);
  assert.equal(valueAt(p, 6), 0.5);
  assert.equal(valueAt(p, 20), 1);
  assert.ok(Number.isNaN(valueAt([], 3)));
});

test("tidy sorts and clamps", () => {
  const l = { target: "filter", points: [[8, 3], [2, -4]] };
  tidy(l);
  assert.deepEqual(l.points, [[2, -1], [8, 1]]);
});

test("filter knob is neutral at 0 and closes at the ends", () => {
  const n = filterFreqs(0);
  assert.ok(n.lp >= 20000 && n.hp <= 10);
  assert.ok(filterFreqs(-1).lp < 60);
  assert.ok(filterFreqs(1).hp > 15000);
});

test("laneOf skips empty lanes", () => {
  assert.equal(laneOf([{ target: "vol", points: [] }], "vol"), undefined);
  assert.ok(laneOf([{ target: "vol", points: [[0, 0]] }], "vol"));
});
