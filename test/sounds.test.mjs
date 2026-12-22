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
    // Each velocity layer covers the whole keyboard on its own.
    for (const vlo of new Set(inst.zones.map((z) => z.vlo))) {
      const zs = inst.zones.filter((z) => z.vlo === vlo).sort((a, b) => a.lo - b.lo);
      assert.equal(zs[0].lo, 0);
      assert.equal(zs[zs.length - 1].hi, 127);
      for (let k = 1; k < zs.length; k++) assert.equal(zs[k].lo, zs[k - 1].hi + 1, inst.id);
    }
  }
});

test("steel guitar velocity layers meet without a gap and stay in tune", () => {
  const g = factoryInsts.find((i) => i.id === "factory/steel-guitar");
  assert.equal(g.layers, 2);
  for (const v of [0, 0.3, 0.5, 0.5000001, 0.7, 1]) assert.ok(g.zones.some((z) => z.lo <= 52 && z.hi >= 52 && v >= z.vlo && v <= z.vhi), `velocity ${v}`);
  const sr = 44100, x = renderFactory("inst/steel-guitar/45/1", sr).ch[0].subarray(sr * 0.3, sr * 0.6);
  let best = 0, lag = 0;
  for (let l = Math.floor(sr / 130); l < sr / 90; l++) {
    let s = 0;
    for (let i = 0; i + l < x.length; i++) s += x[i] * x[i + l];
    if (s > best) { best = s; lag = l; }
  }
  assert.ok(Math.abs(sr / lag - 110) < 1.5, `A2 measured ${sr / lag} Hz`);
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

test("plucked and keyed factory instruments play in tune", () => {
  const sr = 44100;
  for (const id of ["nylon-guitar", "twelve-string", "banjo", "mandolin", "ukulele", "upright-bass", "acoustic-bass", "fiddle", "cello", "felt-piano", "808-bass", "super-saw"]) {
    const inst = INSTS.find((i) => i.id === id);
    const r = inst.roots[Math.floor(inst.roots.length / 2)], f = 440 * 2 ** ((r - 69) / 12);
    const x = renderFactory(`inst/${id}/${r}`, sr).ch[0].subarray(sr * 0.35, sr * 0.75);
    const ac = (l) => { let a = 0; for (let k = 0; k + l < x.length; k++) a += x[k] * x[k + l]; return a; };
    let best = -Infinity, lag = 0;
    for (let l = Math.floor((sr / f) * 0.92); l <= Math.ceil((sr / f) * 1.08); l++) { const a = ac(l); if (a > best) { best = a; lag = l; } }
    const a0 = ac(lag - 1), a2 = ac(lag + 1), d = (a0 - a2) / (2 * (a0 - 2 * best + a2));
    const cents = 1200 * Math.log2(sr / (lag + d) / f);
    assert.ok(Math.abs(cents) < 8, `${id} is ${cents.toFixed(1)} cents off`);
  }
});

test("the master chain hits its loudness target under the true-peak ceiling", async () => {
  const { master } = await import("../src/master/match.ts");
  const sr = 44100, n = sr * 8, l = new Float32Array(n), r = new Float32Array(n);
  // A kick on every beat and a chord, quiet enough to need gain.
  for (let i = 0; i < n; i++) {
    const t = i / sr, b = t % 0.5;
    const kick = Math.sin(2 * Math.PI * (50 + 100 * Math.exp(-b / 0.02)) * b) * Math.exp(-b / 0.15);
    const pad = 0.1 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 277 * t) + Math.sin(2 * Math.PI * 330 * t + 1));
    l[i] = 0.2 * kick + pad; r[i] = 0.2 * kick + pad * 0.9;
  }
  for (const target of [-14, -9]) {
    const { report } = master([l.slice(), r.slice()], sr, { targetLufs: target, ceiling: -1 });
    assert.ok(Math.abs(report.after.lufs - target) < 0.5, `${target}: got ${report.after.lufs}`);
    assert.ok(report.after.truePeak <= -0.95, `true peak ${report.after.truePeak}`);
  }
});

test("crash cymbals have body and lose their top first, so they never sound like hiss", () => {
  // Share of energy above and below 5 kHz, from a one-pole split.
  const split = (x, sr, a, b) => {
    const k = 1 - Math.exp((-2 * Math.PI * 5000) / sr);
    let low = 0, lo = 0, hi = 0;
    for (let i = Math.floor(a * sr); i < b * sr; i++) { low += k * (x[i] - low); lo += low * low; hi += (x[i] - low) ** 2; }
    return hi / lo;
  };
  for (const id of ["ac-crash", "ac-crash-dark", "crash"]) {
    const { ch: [x], sr } = renderFactory(id, 44100);
    const early = split(x, sr, 0.05, 0.3), late = split(x, sr, 1.6, 2);
    assert.ok(early < 2, `${id} starts with ${early.toFixed(2)} times more top than body`);
    assert.ok(late < early * 0.6, `${id} keeps its top: ${early.toFixed(2)} then ${late.toFixed(2)}`);
  }
});
