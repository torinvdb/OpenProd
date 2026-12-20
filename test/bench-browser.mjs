// Build first. Set OPENPROD_PROOFS to an existing private directory to save WAVs.
import { chromium } from "playwright-core";
import { preview } from "vite";
import { writeFile } from "node:fs/promises";
import test from "node:test";
import assert from "node:assert/strict";
import { encodeWav } from "../src/io/wav.ts";

const voices = [
  ["Palm pulse", 52, [52, 52, null, 55, 52, null, 48, 52], { fm: 0.31, d: 0.073, s: 0.01, a: 0.003, r: 0.05, cutoff: 720, fenv: 2300, fd: 0.04 }],
  ["Felt bass", 41, [null, 41, 41, 48, null, 41, 44, 39], { wave1: "triangle", wave2: "sawtooth", mix: 0.42, sub: 0.28, mono: true, cutoff: 390, fenv: 340, d: 0.15, r: 0.04, detune: 0 }],
  ["Glass strings", 65, [65, 72, 77, 75, 72, 68, 70, 63], { a: 0.006, d: 0.36, s: 0.09, r: 0.33, cutoff: 3500, fenv: 1100, lfoRate: 4, lfoPitch: 0.02 }],
];

test("Sound Design creates playable patches and restores the same sequenced sound", async t => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport: { width: 1280, height: 844 } });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  page.setDefaultTimeout(9000);
  const click = name => page.getByRole("button", { name, exact: true }).click();
  const proof = process.env.OPENPROD_PROOFS;
  await page.goto(server.resolvedUrls.local[0]);
  await click("Engineer sounds");
  await click("Songs");
  await click("New");
  await click("Sound Design");
  const ids = [];
  for (const [name, pitch, line, params] of voices) {
    await click("New synth");
    await page.getByLabel("MIDI note").fill(String(pitch));
    if (name === "Glass strings") {
      await click("Additive harmonics");
      await page.getByLabel("Partial 3", { exact: true }).press("ArrowRight");
    }
    // Apply the authored parameters and clip through the same scripting surface as the CLI.
    await page.evaluate(([name, line, params]) => {
      const a = openprodApi;
      const track = a.project().tracks.at(-1);
      Object.assign(track.instrument.params, params);
      track.name = name;
      const notes = line.flatMap((p, i) => p ? [{ p, t: i / 2, d: 0.38, v: i % 2 ? 0.7 : 0.85 }] : []);
      track.slots[0] = { id: track.id + "clip", name, color: track.hue, len: 4, notes };
      track.lane = [{ clip: track.slots[0].id, start: 0, len: 8 }];
      a.changed();
    }, [name, line, params]);
    if (name === "Glass strings") {
      await page.locator(".addfx").getByText("EQ", { exact: true }).click();
      await page.locator(".addfx").getByText("Delay", { exact: true }).click();
      await page.getByTitle("Move left", { exact: true }).last().click();
      await page.getByTitle("Bypass", { exact: true }).first().click();
      await page.getByTitle("Enable", { exact: true }).first().click();
      assert.deepEqual(await page.evaluate(() => openprod.track.fx.map(f => f.type)), ["delay","eq"]);
    }
    await page.getByLabel("Patch name").fill(name);
    await click("Save patch");
    ids.push(await page.getByLabel("My patches").inputValue());
    await click("Audition");
    await page.waitForFunction(() => document.querySelector(".bench-scope output").textContent.endsWith("dBFS"));
    if (proof && name === "Glass strings") await page.screenshot({ path: proof + "/OpenProd-bench.png" });
  }
  assert.equal(new Set(ids).size, 3);
  await click("Save");
  await page.reload();
  await click("Start the studio");
  await page.getByLabel("Design track").waitFor();
  for (const [i, [name, pitch]] of voices.entries()) {
    await page.getByLabel("Design track").selectOption({ label: name });
    const before = await page.evaluate(() => openprod.track.instrument);
    await page.evaluate(() => { openprod.track.instrument.params.gain = 0; openprodApi.changed(); });
    await page.getByLabel("My patches").selectOption(ids[i]);
    await click("Use on track");
    assert.deepEqual(await page.evaluate(() => openprod.track.instrument), before);
    await page.getByLabel("MIDI note").fill(String(pitch));
    await click("Audition");
    await page.waitForFunction(() => document.querySelector(".bench-scope output").textContent.endsWith("dBFS"));
    const result = await page.evaluate(async () => {
      const b = await openprod.render_offline({ only: new Set([openprod.selTrack]), beats: 8, tail: 1 });
      return { stats: openprodApi.measure(b), wav: openprodApi.base64(openprodApi.encode(b)) };
    });
    assert.ok(result.stats.truePeakDb < 0 && result.stats.truePeakDb > -45);
    t.diagnostic(JSON.stringify([name,result.stats]));
    if (proof) await writeFile(proof + "/" + name.replace(" ","-") + ".wav", Buffer.from(result.wav, "base64"));
  }
  const mix = await page.evaluate(async () => {
    const t = openprod.project.tracks[1];
    t.auto = [{ target: "cutoff", points: [[0, 180],[7, 950]] }];
    t.sendA = 0.05;
    openprodApi.changed();
    const b = await openprodApi.render({ beats: 8, master: -16 });
    return { stats: openprodApi.measure(b), wav: openprodApi.base64(openprodApi.encode(b)) };
  });
  t.diagnostic(JSON.stringify(mix.stats));
  assert.ok(mix.stats.truePeakDb < 0);
  if (proof) await writeFile(proof + "/OpenProd-patch-mix.wav", Buffer.from(mix.wav, "base64"));
  if (proof) {
    await writeFile(proof + "/OpenProd-patch-mix.openprod", await page.evaluate(() => openprodApi.save()));
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: proof + "/OpenProd-bench-mobile.png" });
    await page.setViewportSize({ width: 1280, height: 844 });
  }
  await click("New drums");
  await page.locator(".padhit").first().click();
  await click("New sampler");
  const file = page.waitForEvent("filechooser");
  await click("Load sample");
  const pcm = Float32Array.from({length:44100}, (_, i) => i < 11025 ? 0 : Math.sin(i * 0.04) * 0.5);
  await (await file).setFiles({ name:"key.wav", mimeType:"audio/wav", buffer: Buffer.from(encodeWav([pcm],44100)) });
  await page.getByLabel("Trim start").fill("25");
  await page.getByLabel("Trim end").fill("75");
  await click("Loop off");
  assert.deepEqual(await page.evaluate(() => {
    const p = openprod.track.instrument.params;
    return [p.start,p.end,p.loop];
  }), [0.25,0.75,true]);
  await click("Audition");
  await page.waitForFunction(() => document.querySelector(".bench-scope output").textContent.endsWith("dBFS"));
  assert.deepEqual(errors, []);
});
