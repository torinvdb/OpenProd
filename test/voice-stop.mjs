// Run with node --test test/voice-stop.mjs and the optional CLI browser driver.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";

test("stopAll fades the Night Drive kick and sampler without firing queued notes", async (t) => {
  const server = await createServer({ server: { host: "127.0.0.1", port: 0, watch: null, open: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch({ executablePath: process.env.OPENPROD_CHROME, channel: process.env.OPENPROD_CHROME ? undefined : "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  const results = await page.evaluate(async () => {
    const { Drums, Sampler, HELD } = await import("/src/core/instruments.ts");
    const { renderFactory } = await import("/src/sounds/factory.ts");
    const { defaultDrums } = await import("/src/core/project.ts");
    // Stop near a crest well after the onset. The kick itself moves less than 0.005 per sample here.
    const rate = 48000, stop = 0.102, frame = Math.round(stop * rate);
    const kick = renderFactory("kick-909", rate).ch[0];
    const results = [];
    for (const kind of ["restart", "pad", "sampler", "attack", "held", "queued"]) {
      const ctx = new OfflineAudioContext(1, 7200, rate);
      const buf = ctx.createBuffer(1, kick.length, rate);
      buf.copyToChannel(kick, 0);
      if (kind === "queued") buf.getChannelData(0).fill(1);
      const inst = kind === "pad" || kind === "queued"
        ? new Drums(ctx, ctx.destination, defaultDrums())
        : new Sampler(ctx, ctx.destination, { root: 36, gain: 1, a: kind === "attack" ? 0.2 : 0, r: 0.1 });
      if (inst instanceof Drums) inst.samples.set(0, buf);
      else inst.buffer = buf;
      inst.play({ time: kind === "queued" ? stop + 0.001 : 0, pitch: 36, vel: 1, dur: HELD });
      inst.stopAll(stop);
      if (kind === "held") inst.release?.(36, stop + 0.001);
      if (kind === "restart") inst.play({ time: stop + 0.002, pitch: 36, vel: 1, dur: HELD });
      const x = (await ctx.startRendering()).getChannelData(0);
      let jump = 0;
      for (let i = frame; i <= frame + rate * 0.01; i++) jump = Math.max(jump, Math.abs(x[i] - x[i - 1]));
      results.push({ kind, before: x[frame - 1], jump, tail: Math.max(...x.slice(frame + rate * 0.01).map(Math.abs)) });
    }
    return results;
  });
  t.diagnostic(JSON.stringify(results));
  for (const { kind, before, jump, tail } of results) {
    if (kind !== "queued") assert.ok(Math.abs(before) > 0.1, kind);
    if (kind === "restart") {
      // A new onset is intentional. Check that playback survives the old fade.
      assert.ok(tail > 0.1, kind);
      continue;
    }
    assert.ok(jump < (kind === "queued" ? 1e-6 : 0.005), kind);
    assert.ok(tail < 1e-6, kind);
  }
});
