// Build first. Exercise the production entry point with a fresh storage partition per path.
import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { preview } from "vite";

test("First run and Simple mode", async t => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch(process.env.OPENPROD_CHROME
    ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  t.after(() => browser.close());
  const errors = [];
  const fresh = async width => {
    const page = await browser.newPage({ viewport: { width, height: 844 }, isMobile: width < 500, hasTouch: width < 500 });
    page.setDefaultTimeout(6000);
    page.on("pageerror", e => errors.push(e.message));
    await page.goto(server.resolvedUrls.local[0]);
    return page;
  };
  for (const width of [1280, 390, 320]) {
    const page = await fresh(width);
    const touch = width < 500;
    const button = name => page.getByRole("button", { name, exact: true });
    const act = name => touch ? button(name).tap() : button(name).press("Enter");
    const fits = async selector => assert.ok(await page.locator(selector).evaluate(el =>
      el.scrollWidth <= innerWidth && [...el.querySelectorAll("button")].every(b =>
        b.offsetWidth >= 44 && b.offsetHeight >= 44 && b.getBoundingClientRect().right <= innerWidth)),
      selector + " controls at " + width);
    await fits(".welcome");
    assert.equal(await page.locator(".welcome h1").textContent(), "Produce it. Mix it. Master it. Play it. Your way.");
    assert.equal(await page.locator(".record-spin textPath").textContent(), "Produce it. Mix it. Master it. Play it.");
    assert.equal(await page.locator(".welcome .studio-entry + *").count(), 0);
    assert.deepEqual(await page.locator(".entry-grid button").evaluateAll(cards => cards.map(c => [c.getAttribute("aria-label"), c.querySelector("span").textContent])), [
      ["Record a song", "Voice and instruments"], ["Make a beat", "Drums and rhythm"], ["Produce a track", "Melody and arrangement"],
      ["Engineer sounds", "Synths and textures"], ["DJ", "Mixing between tracks"],
    ]);
    const cards = page.locator(".entry-grid button");
    await cards.first().focus();
    for(let i=0;i<5;i++){
      if(i) await page.keyboard.press("Tab");
      assert.ok(await cards.nth(i).evaluate(b=>document.activeElement===b));
    }
    const rects=await cards.evaluateAll(bs=>bs.map(b=>b.getBoundingClientRect().toJSON()));
    for(let j=1;j<5;j++) assert.ok(rects[j].y>rects[j-1].y || rects[j].x>rects[j-1].x);
    if(process.env.OPENPROD_PROOFS) await page.screenshot({path:process.env.OPENPROD_PROOFS+"/Chooser-"+width+".png",fullPage:true});
    await act("Make a beat");
    await fits(".beat-page");
    assert.equal(await page.locator(".step").count(), touch ? 16 : 64);
    assert.ok(await page.evaluate(() => {
      const { project, engine, ctx } = openprod;
      const id = project.tracks[3].id;
      const channel = engine.channels.get(id);
      const old = engine.onNote;
      const times = [];
      engine.onNote = (...args) => {
        if (args[0] === id && args[1] === 41) times.push(args[2]);
        old?.(...args);
      };
      const samples = new Float32Array(channel.meter.fftSize);
      window.probe = {
        times,
        signal() {
          channel.meter.getFloatTimeDomainData(samples);
          return samples.some(s => Math.abs(s) > 0.001);
        },
        start: engine.startTime, channel, project, engine, ctx, id,
      };
      return ctx.state === "running" && engine.playing && project.tracks.length === 4;
    }));
    const tom = "Tom, step 3";
    if (touch) {
      await act("Beat 4");
      await act("Tom, step 16");
      await act("Undo");
      await act("Beat 1");
      await act(tom);
    } else {
      await button("Hi-hat, step 2").focus();
      await page.keyboard.press("ArrowDown");
      await page.keyboard.press("ArrowRight");
      await page.keyboard.press("Space");
      assert.ok(await button(tom).evaluate(el => el === document.activeElement));
    }
    assert.equal(await button(tom).getAttribute("aria-pressed"), "true");
    // Require both the immediate pad audition and a later sequenced hit with signal.
    await page.waitForFunction(() => probe.times.length >= 2 &&
      probe.ctx.currentTime >= probe.times.at(-1) && probe.signal());
    await act(tom);
    assert.equal(await button(tom).getAttribute("aria-pressed"), "false");
    await act("Undo");
    assert.equal(await button(tom).getAttribute("aria-pressed"), "true");
    await page.keyboard.press("Control+Shift+z");
    assert.equal(await button(tom).getAttribute("aria-pressed"), "false");
    await page.keyboard.press("Control+z");
    await act("Studio");
    assert.ok(await page.locator('[title="Open, save and export"]').isVisible());
    assert.ok(await page.evaluate(() => {
      const { engine, project } = openprod;
      return engine.playing && engine === probe.engine && project === probe.project &&
        engine.startTime === probe.start && engine.channels.get(probe.id) === probe.channel &&
        project.tracks[3].slots[0].notes.some(n => n.t === 0.5 && n.p === 41);
    }));
    await act("Simple");
    await act("Stop");
    assert.ok(await page.evaluate(() => !openprod.engine.playing));
    await act("Hear Tom");
    await page.waitForFunction(() => probe.signal());
    await act("Play");
    await page.evaluate(() => { probe.times.length = 0; });
    await page.waitForFunction(() => probe.times.length && probe.signal());
    await page.reload();
    await act("Continue in Simple");
    assert.equal(await button(tom).getAttribute("aria-pressed"), "true");
    assert.ok(await page.evaluate(() => !openprod.engine.playing));
    await act("Studio");
    await page.reload();
    assert.equal(await page.locator(".entry-grid").count(), 0);
    await act("Start the studio");
    await button("Simple").waitFor();
    assert.equal(await page.evaluate(() => openprod.project.tracks[3].slots[0].notes[0].t), 0.5);
    await page.close();
  }
  for (const [title, selector, count] of [
    ["Produce a track", ".guide", 1], ["DJ", ".deck", 2], ["Engineer sounds", ".kb-dock", 1],
  ]) {
    const page = await fresh(390);
    await page.getByRole("button", { name: title, exact: true }).tap();
    await page.locator(selector).first().waitFor();
    assert.equal(await page.locator(selector).count(), count);
    if (title === "Engineer sounds") assert.equal(await page.evaluate(() => openprod.track.instrument.type), "synth");
    await page.close();
  }
  assert.deepEqual(errors, []);
});
