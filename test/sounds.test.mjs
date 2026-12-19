import { test } from "node:test";
import assert from "node:assert/strict";
import { HITS, INSTS, renderFactory } from "../src/sounds/factory.ts";
import { KITS, factoryInsts, lighten, parseSfz } from "../src/sounds/library.ts";
import { sanitize, PRESETS } from "../src/ui/theme.ts";

test("every factory sound renders finite audio below full scale", () => {
  for (const h of HITS) {
    const r = h.make(22050);
    for (const c of r.ch) for (const v of c) assert.ok(Number.isFinite(v) && Math.abs(v) <= 1, h.id);
  }
  for (const i of INSTS) {
    const r = renderFactory(`inst/${i.id}/${i.roots[0]}`, 22050);
    assert.ok(r && r.ch[0].length > 1000, i.id);
  }
});

test("factory rendering is deterministic", () => {
  const a = renderFactory("snare-classic", 22050).ch[0], b = renderFactory("snare-classic", 22050).ch[0];
  assert.deepEqual(a, b);
});

test("plucked string is in tune", () => {
  // Autocorrelation peak of A3 (220 Hz) over 0.2 s.
  const sr = 44100, x = renderFactory("inst/nylon-pluck/57", sr).ch[0].subarray(sr * 0.1, sr * 0.3);
  let best = 0, lag = 0;
  for (let l = Math.floor(sr / 500); l < sr / 100; l++) {
    let s = 0;
    for (let i = 0; i + l < x.length; i++) s += x[i] * x[i + l];
    if (s > best) { best = s; lag = l; }
  }
  const hz = sr / lag;
  assert.ok(Math.abs(1200 * Math.log2(hz / 220)) < 30, `measured ${hz.toFixed(1)} Hz`);
});

test("factory instrument zones cover the keyboard without gaps", () => {
  for (const inst of factoryInsts) {
    const zs = [...inst.zones].sort((a, b) => a.lo - b.lo);
    assert.equal(zs[0].lo, 0);
    assert.equal(zs[zs.length - 1].hi, 127);
    for (let k = 1; k < zs.length; k++) assert.equal(zs[k].lo, zs[k - 1].hi + 1, inst.id);
  }
});

test("kits only point at sounds that exist", () => {
  const ids = new Set(HITS.map((h) => `factory:${h.id}`));
  for (const k of KITS.filter((k) => k.pack === "factory")) for (const s of Object.values(k.pads)) assert.ok(ids.has(s), `${k.id}: ${s}`);
});

test("lighten keeps one velocity layer covering all velocities", () => {
  const zones = [0, 1].flatMap((layer) => [48, 60].map((root) => ({ s: `${root}-${layer}`, root, lo: root - 6, hi: root + 5, vlo: layer / 2, vhi: layer ? 1 : 0.4999 })));
  const l = lighten(zones);
  assert.equal(l.length, 2);
  assert.ok(l.every((z) => z.vlo === 0 && z.vhi === 1));
});

test("SFZ parser handles groups, note names, spaces in paths and comments", () => {
  const r = parseSfz(`// comment
<control> default_path=samples/
<group> lovel=0 hivel=63
<region> sample=Soft C4.wav lokey=c4 hikey=e4 pitch_keycenter=c4
<region> sample=Soft G4.wav key=67
<group> lovel=64 hivel=127
<region> sample=Hard\\C4.wav lokey=58 hikey=64 pitch_keycenter=60 /* block */`);
  assert.equal(r.length, 3);
  assert.deepEqual(r[0], { path: "samples/Soft C4.wav", root: 60, lo: 60, hi: 64, vlo: 0, vhi: 63 / 127 });
  assert.equal(r[1].root, 67); assert.equal(r[1].lo, 67); assert.equal(r[1].hi, 67);
  assert.equal(r[2].path, "samples/Hard/C4.wav");
  assert.equal(r[2].vlo, 64 / 127);
});

test("imported themes keep only valid values", () => {
  const t = sanitize({ name: "x", colors: { bg0: "#123456", text: "red; background:url(evil)" }, size: 99, font: "comic" });
  assert.equal(t.colors.bg0, "#123456");
  assert.equal(t.colors.text, PRESETS[0].colors.text);
  assert.equal(t.size, 18);
  assert.equal(t.font, "system");
});
