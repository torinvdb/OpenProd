// Run after npm run build with the optional CLI browser driver.
import { test } from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

test("guided builds keep playing across steps and enter on the next phrase", async (t) => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch(process.env.OPENPROD_CHROME
    ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  t.after(() => browser.close());
  for (const [song, width, height] of [["Night Drive", 1440, 900], ["Second Sun", 390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600, hasTouch: width < 600, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(() => localStorage.setItem("openprod-browser", "0"));
    await page.getByText("Start the studio").click();
    await page.getByTitle("Open, save and export").click();
    await page.getByText(`Build "${song}" step by step`).click();
    const click = name => page.locator(".guide").getByText(name, { exact: true }).click();
    await click("Listen");
    await page.evaluate(async () => {
      await openprodApi.samples();
      const engine = openprod.engine;
      const first = openprod.project.tracks[0];
      const live = window.live = { engine, first, channel: engine.channels.get(first.id), start: engine.startTime, stops: 0, notes: [] };
      const stop = engine.stop.bind(engine);
      engine.stop = () => { live.stops++; stop(); };
      const note = engine.onNote;
      engine.onNote = (id, pitch, time, ...rest) => {
        live.notes.push({ id, pitch, beat: (time - live.start) / engine.spb });
        note?.(id, pitch, time, ...rest);
      };
    });
    await page.waitForFunction(() => live.engine.beat > 1);
    await click("Next step");
    await click("Back");
    await click("Next step");
    await click("Listen");
    await page.evaluate(() => { openprodApi.view("mix"); openprodApi.view("session"); });
    while (await page.locator(".guide").getByText("Next step").count()) await click("Next step");
    const queue = await page.evaluate(() => openprod.project.tracks.slice(1).map(track => live.engine.slot(track.id).enterAt));
    assert.deepEqual(queue, song === "Night Drive" ? [32, 64, 96, 128, 160, 160, 192, 192] : [32, 64, 96, 128]);
    await click("Finish build");
    await page.waitForFunction(() => live.engine.beat > 36, null, { timeout: 30000 });
    const state = await page.evaluate(() => {
      const { engine, first, channel, start, stops, notes } = live;
      const second = openprod.project.tracks[1];
      return {
        stops, same: engine.playing && engine.startTime === start && openprod.project.tracks[0] === first && engine.channels.get(first.id) === channel,
        kicks: notes.filter(n => n.id === first.id && n.pitch === 36 && n.beat > 0.5 && n.beat < 35.5).map(n => Math.round(n.beat)),
        enter: engine.slot(second.id).startBeat,
        firstNote: notes.find(n => n.id === second.id)?.beat,
      };
    });
    t.diagnostic(JSON.stringify({ song, ...state }));
    assert.equal(state.stops, 0);
    assert.ok(state.same);
    assert.deepEqual(state.kicks, Array.from({ length: 35 }, (_, i) => i + 1));
    assert.equal(state.enter, 32);
    assert.ok(Math.abs(state.firstNote - (song === "Night Drive" ? 32 : 32.5)) < 1e-6);
    // Play in the clip grid starts every layer again from its own first beat.
    await page.evaluate(() => { openprodApi.view("session"); openprod.stop(); });
    await page.locator(".transport .play").click();
    await page.waitForFunction(() => live.engine.beat > 1 && live.engine.playing);
    assert.ok(await page.evaluate(() => openprod.project.tracks.every(t => {
      const s = live.engine.slot(t.id);
      return s.playing !== null && s.startBeat === 0 && s.enterAt === undefined;
    })));
    assert.deepEqual(errors, []);
    await page.close();
  }
});
