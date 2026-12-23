// Run after npm run build with Playwright Core and Chrome.
import { chromium } from "playwright-core";
import { preview } from "vite";
import test from "node:test";
import assert from "node:assert/strict";

test("turntables reflect playback without gating transport or restarting on redraw", async t => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch(process.env.OPENPROD_CHROME
    ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  t.after(() => browser.close());
  for (const [width, mode] of [[1280, "normal"], [390, "normal"], [390, "system"], [1280, "setting"]]) {
    const page = await browser.newPage({ viewport: { width, height: 844 },
      reducedMotion: mode === "system" ? "reduce" : "no-preference" });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    if (mode === "setting") await page.addInitScript(() => localStorage.setItem("openprod-a11y", '{"motion":"reduce"}'));
    await page.goto(server.resolvedUrls.local[0]);
    await page.getByRole("button", { name: "Start the studio" }).waitFor();
    assert.equal(await page.getByRole("img", { name: "OpenProd" }).count(), 2);
    const arm = page.locator(".ia-arm");
    assert.match(await arm.evaluate(el => el.style.transform), /-19deg/);
    const begin = page.getByRole("button", { name: "Start the studio" });
    await begin.focus();
    await begin.press("Enter");
    if (mode === "normal") {
      await page.waitForTimeout(570);
      const radius = await arm.evaluate(g => {
        const point = new DOMPoint(87, 76).matrixTransform(g.getCTM());
        const origin = new DOMPoint(50, 50).matrixTransform(g.ownerSVGElement.getCTM());
        return Math.hypot(point.x - origin.x, point.y - origin.y) / g.ownerSVGElement.getCTM().a;
      });
      assert.ok(Math.abs(radius - 45.22) < 0.1, String(radius));
    }
    await page.waitForFunction(() => window.openprodApi);
    assert.equal(await page.evaluate(() => openprod.engine.playing), false);
    assert.equal(await page.getByRole("img", { name: "OpenProd" }).count(), 1);
    const play = page.getByRole("button", { name: "Play (Space)", exact: true });
    const stop = page.locator('[data-control="[Transport].stop"]');
    const disc = play.locator(".needle-disc");
    const angle = () => disc.evaluate(el => parseFloat(el.style.transform.slice(7)));
    const box = await play.boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= width);
    await page.evaluate(() => {
      const e = openprod.engine;
      openprodApi.view("session");
      e.launchScene(0);
      const play = e.play.bind(e);
      e.play = (...args) => {
        const before = e.ctx.currentTime;
        play(...args);
        window.delay = e.startTime - before;
      };
    });
    await play.focus();
    await play.press("Enter");
    const delay = await page.evaluate(() => window.delay);
    assert.ok(delay >= 0.059 && delay < 0.08, String(delay));
    assert.equal(await play.getAttribute("aria-pressed"), "true");
    assert.ok(await play.evaluate(el => el === document.activeElement));
    await page.waitForTimeout(840);
    const a = await angle();
    await page.evaluate(() => openprod.render());
    await page.waitForTimeout(125);
    const b = await angle();
    if (mode === "normal") assert.ok(a > 0 && b > a);
    else assert.deepEqual([a, b], [0, 0]);
    assert.ok(await page.locator(".slot .needle.is-playing").count());
    if (width === 1280 && mode === "normal") {
      await page.locator(".slot .needle.is-playing").first().click();
      await page.waitForFunction(() => openprod.engine.slot(openprod.project.tracks[0].id).playing === null);
      await page.waitForFunction(() => !document.querySelector(".slot .needle").classList.contains("is-playing"));
    }
    // A phone has one button for play and stop.
    await (width < 480 ? play : stop).click();
    assert.equal(await play.getAttribute("aria-pressed"), "false");
    await page.waitForTimeout(mode === "normal" ? 610 : 10);
    assert.match(await play.locator(".needle-arm").evaluate(el => el.style.transform), /-19deg/);
    const end = await angle();
    await page.waitForTimeout(90);
    assert.equal(await angle(), end);
    await page.keyboard.press("Space");
    await page.keyboard.press("Space");
    assert.equal(await page.evaluate(() => openprod.engine.playing), false);
    if (width === 1280) {
      await page.evaluate(async () => {
        const a = openprodApi, d = a.dj;
        a.view("dj");
        await d.ready();
        const data = a.encode(await a.render({ beats: 8 }));
        const [id] = await d.importFiles([new File([data], "fixture.wav", { type: "audio/wav" })]);
        await d.load(0, id);
      });
      const deck = page.locator(".big-btn.play").first();
      // The decks redraw on the next frame.
      const pressed = v => page.waitForFunction(x => document.querySelector(".big-btn.play").getAttribute("aria-pressed") === x, v, { timeout: 100 });
      await deck.click();
      assert.equal(await page.evaluate(() => openprodApi.dj.state()[0].playing), true);
      await pressed("true");
      await page.waitForTimeout(830);
      const rotation = await deck.locator(".needle-disc").evaluate(el => parseFloat(el.style.transform.slice(7)));
      assert.equal(rotation > 0, mode === "normal");
      await deck.click();
      assert.equal(await page.evaluate(() => openprodApi.dj.state()[0].playing), false);
      await pressed("false");
    }
    assert.deepEqual(errors, []);
    t.diagnostic(JSON.stringify({ width, mode, delay, a, b, end }));
    await page.close();
  }
});
