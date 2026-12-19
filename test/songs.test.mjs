import { test } from "node:test";
import assert from "node:assert/strict";
import { SONGS, run } from "../src/songs/index.ts";
import { AUTO_SPEC } from "../src/core/automation.ts";
import { DRUM_NAMES } from "../src/core/project.ts";
import { HITS } from "../src/sounds/factory.ts";

for (const song of SONGS) {
  test(`${song.name} builds into a valid project`, () => {
    const p = run(song);
    assert.ok(p.tracks.length >= 4);
    const hitIds = new Set(HITS.map((h) => h.id));
    for (const t of p.tracks) {
      assert.equal(t.slots.length, p.scenes.length, `${t.name} has one slot per scene`);
      for (const pl of t.lane) {
        assert.ok(t.slots.some((c) => c?.id === pl.clip), `${t.name}: placement points at a clip`);
        assert.ok(pl.len > 0 && pl.start >= 0 && pl.start + pl.len <= p.arrangeLen * 4 + 1e-9, `${t.name}: placement inside the song`);
      }
      for (const c of t.slots) if (c) for (const n of c.notes) {
        assert.ok(n.t >= 0 && n.t < c.len, `${t.name}/${c.name}: note inside the clip`);
        assert.ok(n.v > 0 && n.v <= 1, "velocity in range");
        if (t.instrument.type === "drums") assert.ok(n.p >= 36 && n.p < 36 + DRUM_NAMES.length, "drum note maps to a pad");
      }
      if (t.instrument.type === "drums") for (const pad of t.instrument.params.pads) if (pad.sample) assert.ok(hitIds.has(pad.sample.replace("factory:", "")), `sample ${pad.sample} exists`);
      for (const lane of t.auto ?? []) {
        const s = AUTO_SPEC[lane.target];
        assert.ok(s, `known target ${lane.target}`);
        for (const [b, v] of lane.points) { assert.ok(b >= 0); assert.ok(v >= s.min && v <= s.max, `${t.name} ${lane.target} ${v} in range`); }
        for (let i = 1; i < lane.points.length; i++) assert.ok(lane.points[i][0] >= lane.points[i - 1][0], "points sorted");
      }
    }
  });

  test(`${song.name}: every step applies on top of the previous ones`, () => {
    const p = song.start();
    for (const s of song.steps) { assert.ok(s.title && s.say); s.apply(p); }
  });
}

test("Night Drive has a silent beat before the drop", () => {
  const p = run(SONGS.find((s) => s.id === "night-drive"));
  const drop = 64 * 4;
  for (const t of p.tracks) for (const pl of t.lane) {
    if (pl.start >= drop || pl.start + pl.len <= drop - 1) continue;
    const c = t.slots.find((x) => x?.id === pl.clip);
    for (let o = pl.start; o < pl.start + pl.len; o += c.len) for (const n of c.notes) {
      const at = o + n.t;
      assert.ok(!(at >= drop - 1 && at < drop) || n.p === 51, `${t.name} plays at ${at} in the gap`);
    }
  }
});
