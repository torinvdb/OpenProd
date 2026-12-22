// Build first. Records with a stand-in microphone, edits the timeline and changes the workspace.
import { chromium } from "playwright-core";
import { preview } from "vite";
import test from "node:test";
import assert from "node:assert/strict";
import { encodeWav } from "../src/io/wav.ts";

const flags = ["--autoplay-policy=no-user-gesture-required", "--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream"];
async function studio(t, viewport = { width: 1440, height: 900 }) {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch({ args: flags, ...(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" }) });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport, permissions: ["microphone"] });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(9000);
  await page.goto(server.resolvedUrls.local[0]);
  return { page, errors };
}
const clips = (page) => page.evaluate(() => openprod.project.tracks.flatMap((t) => (t.pool ?? []).filter((c) => c.audio).map((c) => ({ name: c.name, len: c.len, takes: c.audio.takes?.length ?? 1, lane: t.lane.map((p) => [p.start, p.len]) }))));

test("records a take, loops for more takes, and plays them back", async (t) => {
  const { page, errors } = await studio(t);
  await page.getByRole("button", { name: "Record a song", exact: true }).click();
  await page.waitForFunction(() => window.openprodApi && openprod.view === "arrange");
  await page.evaluate(() => { localStorage.setItem("openprod-recording", "{}"); openprod.engine.setTempo(240); });
  await page.locator('[data-control="[Transport].record"]').click();
  await page.waitForFunction(() => openprod.engine.playing && openprod.engine.beat > 4);
  await page.locator('[data-control="[Transport].stop"]').click();
  await page.waitForFunction(() => openprod.project.tracks.some((x) => x.pool?.some((c) => c.audio)));
  const [one] = await clips(page);
  assert.ok(one.len >= 4 && one.len <= 7, `one take of ${one.len} beats`);
  assert.equal(one.lane[0][0], 0);
  // The stand-in microphone beeps, so the clip has to carry sound.
  const peak = await page.evaluate(async () => { const b = await openprod.render_offline(); return b.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0); });
  assert.ok(peak > 0.01, `render peak ${peak}`);
  await page.evaluate(() => { openprod.engine.loop = [8, 12]; openprod.render(); });
  await page.locator('[data-control="[Transport].record"]').click();
  await page.waitForFunction(() => window.openprod.engine.playing);
  await page.waitForTimeout(3700);
  await page.locator('[data-control="[Transport].stop"]').click();
  await page.waitForFunction(() => openprod.project.tracks.some((x) => (x.pool?.length ?? 0) > 1));
  const two = (await clips(page))[1];
  assert.ok(two.takes >= 2, `${two.takes} takes`);
  assert.deepEqual(two.lane.at(-1), [8, 4]);
  assert.ok((await page.locator(".comp-lane").count()) >= 2);
  assert.deepEqual(errors, []);
});

test("splits, moves and undoes blocks, and an audio clip follows the tempo", async (t) => {
  const { page, errors } = await studio(t);
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi);
  const sr = 44100, tone = Float32Array.from({ length: sr * 2 }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 220 * i) / sr));
  const wav = Buffer.from(encodeWav([tone], sr)).toString("base64");
  await page.evaluate(async (b64) => {
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    openprodApi.load({ ...openprod.project, name: "Empty", bpm: 120, tracks: [] });
    await openprodApi.addAudio(new Blob([bytes], { type: "audio/wav" }), { track: "Voice", name: "tone 120bpm.wav" });
  }, wav);
  assert.deepEqual((await clips(page))[0].lane, [[0, 4]]);
  await page.locator(".block").first().click();
  await page.evaluate(() => { openprod.engine.startBeat = 2; });
  await page.keyboard.press("Control+e");
  assert.deepEqual((await clips(page))[0].lane.length, 2);
  await page.keyboard.press("Control+z");
  assert.deepEqual((await clips(page))[0].lane, [[0, 4]]);
  // Half the tempo: the same four beats last four seconds and keep their pitch.
  const heard = await page.evaluate(async () => {
    openprod.engine.setTempo(60); openprod.changed({ audio: true });
    const b = await openprod.render_offline(), x = b.getChannelData(0), at = Math.round(b.sampleRate * 2.5);
    let cross = 0, peak = 0;
    for (let i = at; i < at + b.sampleRate; i++) { if (x[i] >= 0 !== x[i - 1] >= 0) cross++; peak = Math.max(peak, Math.abs(x[i])); }
    return { hz: cross / 2, peak };
  });
  assert.ok(heard.peak > 0.05 && Math.abs(heard.hz - 220) < 4, JSON.stringify(heard));
  assert.deepEqual(errors, []);
});

test("finds commands, changes keys and rearranges the workspace, and it lasts", async (t) => {
  const { page, errors } = await studio(t);
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi);
  await page.keyboard.press("Control+k");
  await page.keyboard.type("add audio");
  await page.keyboard.press("Enter");
  assert.equal(await page.evaluate(() => openprod.track.instrument.type), "audio");
  await page.getByTitle("Customize the workspace").click();
  await page.getByRole("button", { name: /^Songwriter/ }).click();
  assert.equal(await page.locator(".rail .tab").count(), 3);
  await page.locator(".customize").getByRole("tab", { name: "Shortcuts" }).click();
  await page.locator(".key-row", { hasText: "Metronome" }).locator(".key").click();
  await page.keyboard.press("Control+m");
  await page.locator(".customize header button").last().click();
  await page.keyboard.press("Control+m");
  assert.equal(await page.evaluate(() => openprod.engine.metronome), true);
  await page.evaluate(() => openprod.save(true));
  await page.reload();
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi);
  assert.equal(await page.locator(".rail .tab").count(), 3);
  assert.deepEqual(errors, []);
});

test("the note editor leaves nothing behind when it scrolls", async (t) => {
  const { page, errors } = await studio(t);
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi);
  await page.evaluate(() => { const x = openprod.project.tracks.find((k) => k.instrument.type !== "drums" && k.slots.some(Boolean)); openprod.selTrack = x.id; openprod.selClip = x.slots.find(Boolean).id; openprod.detail = "clip"; openprodApi.view("arrange"); });
  await page.waitForSelector(".roll");
  await page.waitForTimeout(500);
  // The theme's background is see-through, so an old picture would shine through the new one.
  const same = await page.evaluate(async () => {
    const wrap = document.querySelector(".roll-wrap"), c = document.querySelector(".roll"), frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const at = async (y) => { wrap.scrollTop = y; await frame(); return c.toDataURL(); };
    const y = wrap.scrollTop, first = await at(y + 1);
    await at(y + 25);
    return first === (await at(y + 1));
  });
  assert.ok(same, "the picture differs after scrolling away and back");
  assert.deepEqual(errors, []);
});

test("the studio fits a phone", async (t) => {
  const { page, errors } = await studio(t, { width: 390, height: 844 });
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi);
  for (const v of ["arrange", "session", "mix", "sound", "code", "master", "dj"]) {
    await page.evaluate((x) => { openprod.view = x; openprod.render(); }, v);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${v} is wider than the screen`);
    assert.ok(await page.locator('[data-control="[Transport].play"]').isVisible());
  }
  assert.deepEqual(errors, []);
});
