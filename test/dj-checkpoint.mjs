// Run after building, with two CLI-rendered WAVs in Night Drive, Second Sun order.
// This reports the measured handoff. Use --strict to require the release targets.
import { chromium } from "playwright-core";
import { preview } from "vite";
import { resolve } from "node:path";
import assert from "node:assert/strict";

const files = process.argv.slice(2, 4);
assert.equal(files.length, 2, "Pass Night Drive and Second Sun WAV paths");
const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch(process.env.OPENPROD_CHROME
  ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
try {
  const page = await browser.newPage({ reducedMotion: "reduce" });
  const root = server.resolvedUrls.local[0];
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  for (const [i, path] of files.entries()) {
    await page.route(root + "input-" + i, route => route.fulfill({ path: resolve(path), contentType: "audio/wav" }));
  }
  await page.goto(root);
  await page.evaluate(() => localStorage.setItem("openprod-browser", "0"));
  await page.getByText("Start the studio").click();
  await page.waitForFunction(() => window.openprodApi);
  const tracks = await page.evaluate(async () => {
    const d = openprodApi.dj;
    await d.ready();
    for (let i = 0; i < 2; i++) {
      // Neutral names prevent accidental filename-based tagging.
      const file = new File([await (await fetch("input-" + i)).arrayBuffer()], "deck-" + i + ".wav", { type: "audio/wav" });
      const [id] = await d.importFiles([file]);
      await d.load(i, id);
    }
    return d.state().map(deck => d.tracks().find(t => t.title === deck.track));
  });
  console.log("Reimport", tracks.map(({ title, bpm, key, keyName, keySource, firstBeat }) => ({ title, bpm, key, keyName, keySource, firstBeat })));
  const result = await page.evaluate(async () => {
    const d = openprodApi.dj;
    const bars = 32, lead = 8;
    const a = d.tracks().find(t => t.title === d.state()[0].track);
    const end = Math.floor(a.duration * a.bpm / 60 / 16) * 16;
    d.seekBeat(0, end - (bars + lead) * 4);
    d.xfader(0);
    const trace = [];
    d.play(0);
    const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
    await wait(300);
    d.automix(bars);
    let start, last, launch, firstPoll, maxDrift = 0;
    const pending = [];
    const deadline = performance.now() + 100000;
    while (d.mixing && performance.now() < deadline) {
      if (d.mixing.phase === "mix") {
        const [from, to] = d.state();
        firstPoll ??= from.beat - to.beat;
        // Until the first worklet acknowledgment, the incoming report can
        // still describe the stationary pre-cue deck. Preserve these readings.
        if (!to.launch) {
          pending.push({ outgoing: from.beat, incoming: to.beat, clock: openprod.ctx.currentTime });
          await wait(20);
          continue;
        }
        launch ??= to.launch;
        start ??= from.beat - to.beat;
        last = to.beat;
        if (!trace.length || last >= trace.at(-1).incoming + 1 || (last >= 61 && last <= 67)) {
          trace.push({ outgoing: from.beat, incoming: last, bpm: [from.bpm, to.bpm],
            low: openprodDj.eq.map(e => e.low), crossfader: openprodDj.xfader });
        }
        maxDrift = Math.max(maxDrift, Math.abs(from.beat - to.beat - start));
      }
      await wait(20);
    }
    return { trace, firstPoll, pending, launch, start, last, maxDrift, end, finished: !d.mixing, playing: d.state().map(deck => deck.playing) };
  });
  const { trace, ...stats } = result;
  console.log("Measured beats", stats);
  if (process.env.DJ_TRACE) (await import("node:fs")).writeFileSync(process.env.DJ_TRACE, JSON.stringify({ tracks, ...result }, null, 2));
  assert.deepEqual(errors, []);
  assert.ok(result.finished);
  assert.deepEqual(result.playing, [false, true]);
  assert.ok(Math.abs(result.last - 128) < 0.5);
  const checks = {
    onTime: !!result.launch && result.launch.actual === result.launch.scheduled,
    tempo: tracks.every(t => t.bpm === 128) && trace.every(row => row.bpm.every(b => b === 128)),
    bass: trace.every(row => row.low.reduce((sum, db) => sum + 10 ** (db / 20), 0) <= 1.051)
      && trace.some(row => row.incoming < 62 && row.low[1] === -26)
      && trace.some(row => row.incoming > 66 && row.low[0] === -26),
    keys: tracks[0].key === "4A" && tracks[1].key === "5A",
    phrase: Math.abs(result.start - (result.end - 128)) < 0.1,
    grid: result.maxDrift < 0.1,
  };
  console.log("Release checks", checks);
  if (process.argv.includes("--strict")) assert.ok(Object.values(checks).every(Boolean), "DJ release checks failed");
} finally {
  await browser.close();
  await server.close();
}
