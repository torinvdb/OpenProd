import { chromium } from "playwright-core";
import { preview } from "vite";
import test from "node:test";
import assert from "node:assert/strict";

test("two layouts, three themes, one song and a persistent appearance", async t => {
  const server = await preview({ preview: { host:"127.0.0.1", port:0 } });
  t.after(() => server.close());
  const browser = await chromium.launch(process.env.OPENPROD_CHROME ? { executablePath:process.env.OPENPROD_CHROME } : { channel:"chrome" });
  t.after(() => browser.close());
  for (const width of [1280,390]) {
    const p = await browser.newPage({ viewport:{width,height:844}, hasTouch:width===390, isMobile:width===390, reducedMotion:"reduce" });
    p.setDefaultTimeout(6500);
    const errors = [];
    p.on("pageerror",e => errors.push(e.message));
    const click = name => p.getByRole("button",{name,exact:true}).click();
    const shot = async title => {
      if (process.env.OPENPROD_PROOFS) await p.screenshot({path:process.env.OPENPROD_PROOFS + "/" + width + "-" + title + ".png"});
    };
    await p.goto(server.resolvedUrls.local[0]);
    await click("Make a beat");
    await click("Tom, step 3");
    await click("Songs");
    await p.getByLabel("Song name").fill("City Lights · Live in the observatory · " + "extended ".repeat(8));
    await click("Rename");
    const data = await p.evaluate(() => openprodApi.save());
    for (const name of ["Tempered Glass", "Studio Linen", "Signal Terminal"]) {
      await click("Appearance and themes");
      await p.getByTitle(name, {exact:true}).click();
      await p.locator(".modal").getByTitle("Close",{exact:true}).click();
      assert.equal(await p.evaluate(() => openprodApi.save()),data);
      assert.ok(await p.evaluate(() => document.querySelector(".beat-page").scrollWidth <= innerWidth));
      assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("openprod-theme")).name),name);
      await shot(name.split(" ")[0]+"-beat");
      await click("Studio");
      assert.ok(await p.evaluate(() => document.querySelector(".top").scrollWidth <= innerWidth));
      // Small screens leave the title out while the Simple button is there.
      await (await p.locator(".song-title").isVisible() ? p.locator(".song-title") : p.getByRole("button", { name: "Songs", exact: true })).focus();
      await p.keyboard.press("Tab");
      assert.equal(await p.evaluate(() => document.activeElement.textContent), "Save");
      assert.ok(await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle!=="none"));
      await shot(name.split(" ")[0]+"-studio");
      await click("Simple");
    }
    await p.reload();
    await click("Continue in Simple");
    await p.waitForFunction(() => window.openprodApi);
    assert.equal(await p.evaluate(() => openprodApi.save()),data);
    assert.equal(await p.evaluate(() => JSON.parse(localStorage.getItem("openprod-theme")).font),"mono");
    assert.equal(await p.evaluate(() => document.documentElement.style.getPropertyValue("--d")),"0.93");
    await click("Studio");
    if (width === 1280) {
      for (const k of ["piano","harp"]) assert.ok(await p.locator('.br-item [data-icon="'+k+'"]').count());
      await click("Audio effects");
      assert.equal(await p.locator(".br-item > .ic").count(),14);
      await shot("effects");
    }
    assert.deepEqual(errors,[]);
    await p.close();
  }
});
