// Run after npm run build. No example audio or network needed.
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";
import { newClip } from "../src/core/project.ts";
import { emptySong, synthTrack } from "../src/songs/build.ts";
import { EXPORT_FORMATS, extOf } from "../src/io/audio.ts";

test("real render, master, encode and DJ import keep the score source separate from audio detection", async t => {
  const p = emptySong("Neutral", 126, ["One"]);
  const track = synthTrack(p, "Test", 0, { wave1: "sine", mix: 0 });
  const clip = newClip("Triad", 1, 0, [62, 65, 69].map(p => ({ p, t: 0, d: 0.65, v: 0.6 })));
  track.slots[0] = clip;
  track.lane.push({ clip: clip.id, start: 0, len: 8 });
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch(process.env.OPENPROD_CHROME
    ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.evaluate(() => localStorage.setItem("openprod-browser", "0"));
  await page.getByText("Start the studio").click();
  await page.waitForFunction(() => window.openprodApi);
  const results = await page.evaluate(async ([project, formats]) => {
    const a = openprodApi, d = a.dj;
    a.load(JSON.stringify(project));
    const b = await a.render({ master: -14 });
    await d.ready();
    const tracks = [];
    async function add(bytes, name) {
      const [id] = await d.importFiles([new File([bytes], name)]);
      if (!id) throw Error("Import failed for " + name);
      tracks.push(d.tracks().find(t => t.id === id));
    }
    for (const [format, ext] of formats) await add(a.encode(b, format), format + "." + ext);
    const plain = openprod.ctx.createBuffer(2, b.length, b.sampleRate);
    for (let i = 0; i < 2; i++) plain.copyToChannel(b.getChannelData(i), i);
    await add(a.encode(plain), "untagged.wav");
    return tracks;
  }, [p, EXPORT_FORMATS.map(([f]) => [f, extOf(f)])]);
  assert.deepEqual(errors, []);
  assert.equal(results.pop().keySource, "audio");
  for (const row of results) {
    assert.equal(row.keySource, "score-tag");
    assert.equal(row.key, "7A");
    assert.equal(row.keyName, "Dm");
    assert.equal(row.bpm, 126);
    assert.ok(Math.abs(row.firstBeat - 0.032) < 1e-6);
  }
});
