import { test } from "node:test";
import assert from "node:assert/strict";
import { MidiMap, read } from "../src/io/midi-map.ts";

// A pretend studio with one of each control, and a controller that talks to it.
function rig(bindings = []) {
  const log = [], knob = { v: 0.5 };
  const kinds = {
    "[Channel1].pfl": { kind: "button", set: () => {} },
    "[Channel1].cue_default": { kind: "button", hold: true, set: () => {} },
    "[Channel1].volume": { kind: "knob", get: () => knob.v, set: (v) => { knob.v = v; } },
  };
  const map = new MidiMap(bindings, {
    get: (id) => kinds[id],
    set: (id, v) => { log.push([id, v]); kinds[id]?.set(v); return !!kinds[id]; },
    nudge: (id, by) => { log.push([id, "by", by]); },
  });
  let now = 0;
  const say = (bytes, after = 10) => { now += after; return map.handle(read("DJM", bytes, now)); };
  const presses = () => log.splice(0).filter(([, v]) => v === 1).length;
  return { map, say, log, presses, knob };
}
const CUE = [0xb0, 70]; // how Pioneer DJM mixers send the CUE button of channel 1

test("a mixer button that sends a control change presses once per press", () => {
  const { map, say, presses } = rig();
  map.learn("[Channel1].pfl");
  say([...CUE, 127]); say([...CUE, 0], 120);
  assert.equal(map.bindings[0].mode, "button");
  for (let i = 0; i < 3; i++) { say([...CUE, 127], 500); say([...CUE, 0], 90); }
  assert.equal(presses(), 3);
});

test("a latched button counts both of its messages as presses", () => {
  const { map, say, presses } = rig();
  map.learn("[Channel1].pfl");
  say([...CUE, 127]); // learned
  say([...CUE, 0], 4000); // the next press
  assert.equal(presses(), 1);
  assert.equal(map.bindings[0].mode, "switch");
  say([...CUE, 127], 3000); say([...CUE, 0], 3000);
  assert.equal(presses(), 2);
});

test("a latched button that was already on is learned from its 0", () => {
  const { map, say, presses } = rig();
  map.learn("[Channel1].pfl");
  say([...CUE, 0]);
  say([...CUE, 127], 2000); say([...CUE, 0], 2000);
  assert.equal(presses(), 2);
});

test("a button taken for a latch by mistake corrects itself", () => {
  const { map, say, presses } = rig([{ input: "DJM", status: 0xb0, data1: 70, control: "[Channel1].pfl", mode: "switch" }]);
  say([...CUE, 127]); say([...CUE, 0], 80);
  assert.equal(presses(), 1);
  assert.equal(map.bindings[0].mode, "button");
});

test("buttons that never send a release still work", () => {
  const { say, presses } = rig([{ input: "DJM", status: 0xb0, data1: 70, control: "[Channel1].pfl", mode: "button" }]);
  say([...CUE, 127]); say([...CUE, 127], 400); say([...CUE, 127], 400);
  assert.equal(presses(), 3);
});

test("cue is held until note off, in both ways a note can end", () => {
  const { say, log } = rig([{ input: "DJM", status: 0x90, data1: 12, control: "[Channel1].cue_default", mode: "button" }]);
  say([0x90, 12, 100]); say([0x80, 12, 64]); say([0x90, 12, 100]); say([0x90, 12, 0]);
  assert.deepEqual(log.map(([, v]) => v), [1, 0, 1, 0]);
});

test("learning a fader ignores touch notes and a jittery neighbour", () => {
  const { map, say } = rig();
  map.learn("[Channel1].volume");
  say([0x90, 104, 127]); // finger on the fader
  say([0xb0, 17, 64]); // another fader twitches
  for (const v of [10, 20, 30]) say([0xb0, 19, v]);
  assert.deepEqual([map.bindings[0].data1, map.bindings[0].mode], [19, "abs"]);
});

test("a fader twitch does not take a button's place", () => {
  const { map, say } = rig();
  map.learn("[Channel1].pfl");
  say([0xb0, 17, 64]); say([...CUE, 127]);
  assert.equal(map.bindings[0].data1, 70);
});

test("fine faders use both halves", () => {
  const { map, say, knob } = rig();
  map.learn("[Channel1].volume");
  for (const v of [10, 11, 12]) { say([0xb0, 19, v]); say([0xb0, 51, 5]); }
  assert.deepEqual([map.bindings[0].data1, map.bindings[0].lsb], [19, 51]);
  say([0xb0, 19, 64]); say([0xb0, 51, 1]);
  assert.equal(knob.v, ((64 << 7) | 1) / 16383);
});

test("endless encoders step from where the knob is, pitch bend covers the whole fader", () => {
  const a = rig();
  a.map.learn("[Channel1].volume");
  for (let i = 0; i < 3; i++) a.say([0xb0, 30, 127]);
  assert.equal(a.map.bindings[0].mode, "rel");
  a.say([0xb0, 30, 127]); a.say([0xb0, 30, 2]);
  assert.deepEqual(a.log.map((x) => x[2]), [-0.01, 0.02]);
  const b = rig();
  b.map.learn("[Channel1].volume");
  for (const v of [60, 61, 62]) b.say([0xe0, 0, v]);
  b.say([0xe0, 127, 127]);
  assert.equal(b.knob.v, 1);
});

test("one message has one job: a second import or a learned button replaces the first", () => {
  const file = [{ input: "*", status: 0xb0, data1: 70, control: "[Channel1].pfl", mode: "button" }];
  const { map, say, presses } = rig();
  map.add(file); map.add(structuredClone(file));
  assert.equal(map.bindings.length, 1);
  say([...CUE, 127]);
  assert.equal(presses(), 1);
  map.learn("[Channel1].cue_default");
  say([...CUE, 127], 500);
  assert.deepEqual(map.bindings.map((b) => [b.input, b.control]), [["DJM", "[Channel1].cue_default"]]);
});
