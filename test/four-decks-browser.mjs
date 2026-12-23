// Run after building: node test/four-decks-browser.mjs
// Decks C and D: sync, crossfader sides, auto mix and controllers.
import { chromium } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));
  const start = async () => {
    await page.locator(".studio-entry").click();
    await page.waitForFunction(() => window.openprodApi);
    await page.evaluate(async () => { await openprodApi.dj.ready(); openprodApi.view("dj"); });
  };
  const wait = (ms) => page.waitForTimeout(ms);
  await page.goto(server.resolvedUrls.local[0]);
  await start();
  const xf = () => page.evaluate(() => openprodDj.decks.map((d) => +d.xf.gain.value.toFixed(2)));

  // Two decks: C and D do not exist, for the screen or for a controller.
  assert.equal(await page.locator(".deck").count(), 2);
  assert.equal(await page.evaluate(() => openprodApi.controls.ids().some((id) => id.startsWith("[Channel3]"))), false);

  // Loading deck C turns on four decks, and the library offers all of them.
  await page.evaluate(async () => {
    const d = openprodApi.dj, sr = openprod.ctx.sampleRate;
    for (const [n, bpm] of [120, 124, 128, 126].entries()) {
      const b = openprod.ctx.createBuffer(2, sr * 90, sr);
      for (let c = 0; c < 2; c++) { const x = b.getChannelData(c), beat = Math.round((sr * 60) / bpm); for (let i = 0; i < x.length; i++) x[i] = Math.sin(i * 0.02 * (n + 1)) * Math.exp(-((i % beat) / sr) * 14) * 0.7; }
      await d.addBuffer(b, `Track ${n}`);
      await d.load(n, `Track ${n}`);
    }
  });
  await wait(100);
  assert.equal(await page.locator(".deck").count(), 4);
  assert.equal(await page.locator(".lib tbody tr").first().locator(".deck-btn").count(), 4);

  // Four locked decks agree on tempo and beat, also after the master stops.
  const spread = () => page.evaluate(() => {
    const on = openprodDj.decks.filter((d) => d.playing), p = on.map((d) => d.phase()), off = p.map((x) => { const e = Math.abs(x - p[0]) % 1; return Math.min(e, 1 - e); });
    return { n: on.length, phase: Math.max(...off), bpm: [...new Set(on.map((d) => d.bpm.toFixed(3)))] };
  });
  await page.evaluate(() => { for (let i = 0; i < 4; i++) openprodApi.dj.play(i); });
  await wait(2500);
  let s = await spread();
  assert.equal(s.n, 4); assert.equal(s.bpm.length, 1); assert.ok(s.phase < 0.03, `beats apart ${s.phase}`);
  await page.evaluate(() => openprodApi.dj.pause(0));
  await wait(1500);
  const after = await spread();
  assert.equal(after.n, 3); assert.deepEqual(after.bpm, s.bpm, "the tempo holds when the master stops"); assert.ok(after.phase < 0.03, `beats apart ${after.phase}`);

  // Sides of the crossfader.
  await page.evaluate(() => openprodApi.dj.xfader(0));
  await wait(150);
  assert.deepEqual(await xf(), [1, 0, 1, 0]);
  await page.getByRole("group", { name: "Crossfader side of deck D" }).getByRole("button", { name: "THRU" }).click();
  await page.evaluate(() => openprodApi.controls.set("[Channel3].orientation_right", 1));
  await wait(150);
  assert.deepEqual(await xf(), [1, 0, 0, 1]);

  // Playing decks are not taken away. Stopped ones are, and their controls go quiet.
  await page.locator(".deck-count").selectOption("2");
  assert.equal(await page.locator(".deck").count(), 4);
  await page.evaluate(() => { for (let i = 1; i < 4; i++) openprodApi.dj.pause(i); });
  await page.locator(".deck-count").selectOption("2");
  assert.equal(await page.locator(".deck").count(), 2);
  await page.evaluate(() => { openprodApi.controls.set("[Channel3].play", 1); openprodApi.controls.set("[Channel3].volume", 0.2); });
  assert.deepEqual(await page.evaluate(() => [openprodDj.made[2].playing, openprodDj.made[2].level]), [false, 1]);
  assert.deepEqual(await page.evaluate(() => openprodDj.decks.map((d) => d.side)), ["left", "right"]);

  // Auto mix goes to a deck on the other side, and says why when there is none.
  await page.evaluate(() => { const d = openprodApi.dj; d.decks(4); d.side(2, "left"); d.side(3, "right"); d.xfader(1); d.seekBeat(3, 0); d.play(3); d.play(1); d.pause(0); });
  await wait(100);
  assert.deepEqual(await page.evaluate(() => { openprodApi.dj.master(3); openprodApi.dj.automix(8, 6); const a = openprodDj.automix; return [a.from, a.to, a.end]; }), [3, 0, 0]);
  await page.waitForFunction(() => openprodApi.dj.mixing?.phase === "mix", null, { timeout: 8000 });
  await page.evaluate(() => { const d = openprodDj.decks[3]; d.seek(d.track.firstBeat + (openprodDj.automix.startAt + 31) * d.beatLen); });
  await page.waitForFunction(() => !openprodApi.dj.mixing, null, { timeout: 8000 });
  await wait(150);
  assert.deepEqual(await page.evaluate(() => [openprodDj.master, openprodDj.decks[0].playing, openprodDj.decks[3].playing, openprodDj.xfader]), [0, true, false, 0]);
  await page.evaluate(() => { for (let i = 0; i < 4; i++) openprodApi.dj.side(i, "left"); openprodApi.dj.automix(8); });
  assert.equal(await page.evaluate(() => openprodApi.dj.mixing), null);

  // The choice is remembered.
  await page.reload();
  await start();
  assert.equal(await page.locator(".deck").count(), 4);

  // Everything fits across the page, on a laptop and on a phone.
  for (const width of [1440, 1100, 390]) {
    await page.setViewportSize({ width, height: 844 });
    const over = await page.evaluate(() => {
      const w = innerWidth, bad = [...document.querySelectorAll(".decks button, .decks select, .decks canvas")].filter((e) => { const r = e.getBoundingClientRect(); return r.width && (r.left < 0 || r.right > w + 1); });
      return bad.length;
    });
    assert.equal(over, 0, `controls outside the page at ${width}`);
  }
  assert.deepEqual(errors, []);
  console.log("ok: four decks");
} finally {
  await browser.close();
  await server.close();
}
process.exit(0);
