import { test } from "node:test";
import assert from "node:assert/strict";
import { mini, cat, seq } from "../src/pattern/pattern.ts";
import { compile, scaleNote } from "../src/pattern/live.ts";

const on = (p, a = 0, b = 1) => p.onsets(a, b).map((e) => [+e.b.toFixed(4), e.v]);

test("sequence splits a cycle", () => {
  assert.deepEqual(on(mini("bd sd hh")), [[0, "bd"], [0.3333, "sd"], [0.6667, "hh"]]);
});
test("rests and groups", () => {
  assert.deepEqual(on(mini("bd ~ [sd sd]")), [[0, "bd"], [0.6667, "sd"], [0.8333, "sd"]]);
});
test("alternation advances per cycle", () => {
  const p = mini("<a b c>");
  assert.deepEqual([0, 1, 2, 3].map((c) => p.onsets(c, c + 1)[0].v), ["a", "b", "c", "a"]);
});
test("nested alternation inside a sequence", () => {
  const p = mini("x <a b>");
  assert.deepEqual(on(p, 0, 1).map((e) => e[1]), ["x", "a"]);
  assert.deepEqual(on(p, 1, 2).map((e) => e[1]), ["x", "b"]);
});
test("fast and slow", () => {
  assert.equal(mini("bd*4").onsets(0, 1).length, 4);
  assert.equal(mini("[bd sd]/2").onsets(0, 2).length, 2);
});
test("replicate, elongate and stack", () => {
  assert.deepEqual(on(mini("a!3 b")).map((e) => e[1]), ["a", "a", "a", "b"]);
  assert.deepEqual(on(mini("a@3 b")), [[0, "a"], [0.75, "b"]]);
  assert.equal(mini("[a, b c]").onsets(0, 1).length, 3);
});
test("euclid", () => {
  assert.deepEqual(on(mini("x(3,8)")).map((e) => e[0]), [0, 0.375, 0.75]);
});
test("cat and seq", () => {
  assert.equal(cat("a", "b").onsets(1, 2)[0].v, "b");
  assert.equal(seq("a", "b").onsets(0, 1).length, 2);
});
test("rev", () => {
  assert.deepEqual(on(mini("a b c").rev()).map((e) => e[1]), ["c", "b", "a"]);
});
test("compile user code with params", () => {
  const r = compile('s("bd sd").gain("0.5 1")\n  .fast(2)');
  assert.ok(r.pattern, r.error);
  const evs = r.pattern.onsets(0, 1);
  assert.equal(evs.length, 4);
  assert.deepEqual(evs[1].v, { s: "sd", gain: 1 });
});
test("scales", () => {
  assert.equal(scaleNote(0, "A:minor"), 57);
  assert.equal(scaleNote(2, "C:major"), 52);
  assert.equal(scaleNote(7, "C4:major"), 72);
  const r = compile('n("0 2 4").scale("C4:major")');
  assert.deepEqual(r.pattern.onsets(0, 1).map((e) => e.v.note), [60, 64, 67]);
});
test("errors come back as text", () => {
  assert.match(compile("s(\"bd [sd\")").error, /missing \]/);
  assert.match(compile("42").error, /should end with a pattern/);
});
test("multi-line expressions return their value", () => {
  const r = compile('// beat\nstack(\n  s("bd*2"),\n  s("hh*4").gain(0.5)\n).every(4, fast(2))');
  assert.ok(r.pattern, r.error);
  assert.equal(r.pattern.onsets(1, 2).length, 6);
  const r2 = compile('const a = s("bd")\nconst b = s("sd")\nstack(a, b)');
  assert.equal(r2.pattern.onsets(0, 1).length, 2);
  const r3 = compile('n("0 2")\n  .scale("C:major")\n  // comment\n  .gain(0.5)');
  assert.ok(r3.pattern, r3.error);
});
