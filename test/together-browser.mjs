// Build first. Three browsers join one song through invite and reply codes, on this computer only.
import { chromium } from "playwright-core";
import { preview } from "vite";
import test from "node:test";
import assert from "node:assert/strict";
import { encodeWav } from "../src/io/wav.ts";
import { hash } from "../src/core/together.ts";

test("people edit, undo, record and play one song together", async (t) => {
  const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  t.after(() => server.close());
  const browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"], ...(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" }) });
  t.after(() => browser.close());
  const errors = [], all = [];
  const enter = async (name, url) => {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    page.on("pageerror", (e) => errors.push(`${name}: ${e.message}`));
    page.setDefaultTimeout(9000);
    // No address server: everyone is on this computer.
    await page.addInitScript((n) => { localStorage.setItem("openprod-join-far", "0"); localStorage.setItem("openprod-my-name", n); }, name);
    await page.goto(url);
    await page.locator(".studio-entry").click();
    await page.waitForFunction(() => window.openprodApi);
    all.push(page);
    return page;
  };
  const host = await enter("Ana", server.resolvedUrls.local[0]);
  const panel = (page) => page.getByTitle("Work together").click(), close = (page) => page.locator(".together").getByTitle("Close").click();
  const add = async (name) => {
    await panel(host);
    await host.getByRole("button", { name: /^Invite someone/ }).click();
    const page = await enter(name, await host.getByLabel("Invite link").inputValue());
    await page.getByRole("button", { name: "Make my reply" }).click();
    await host.getByLabel("The reply").fill(await page.getByLabel("Your reply").inputValue());
    await page.waitForFunction(() => openprod.shared);
    await close(host);
    return page;
  };
  const settle = async () => {
    let songs;
    for (let i = 0; i < 30; i++) {
      await host.waitForTimeout(200);
      songs = await Promise.all(all.map((p) => p.evaluate(() => JSON.parse(JSON.stringify(openprod.project)))));
      if (new Set(songs.map(hash)).size === 1) return songs[0];
    }
    assert.fail("The songs differ");
  };
  const ben = await add("Ben");
  await settle();
  await ben.evaluate(() => { openprod.checkpoint(); openprod.project.tracks[1].vol = -20; openprod.changed({ mix: true }); });
  await host.evaluate(() => { openprod.checkpoint(); openprod.project.tracks[2].pan = 0.5; openprod.project.bpm = 100; openprod.changed({ mix: true }); });
  assert.equal((await settle()).tracks[1].vol, -20);
  // Undo takes back Ben's edit and keeps Ana's.
  await ben.evaluate(() => openprod.undo());
  const song = await settle();
  assert.deepEqual([song.tracks[1].vol, song.tracks[2].pan, song.bpm], [-6, 0.5, 100]);
  // A recording made by one guest reaches the other through the host.
  const wav = Buffer.from(encodeWav([Float32Array.from({ length: 44100 * 4 }, (_, i) => 0.4 * Math.sin(i * 0.03))], 44100)).toString("base64");
  await ben.evaluate((b) => openprodApi.addAudio(new Blob([Uint8Array.from(atob(b), (c) => c.charCodeAt(0))], { type: "audio/wav" }), { track: "Voice", name: "voice.wav" }), wav);
  const cleo = await add("Cleo");
  for (const p of all) await p.waitForFunction(() => { const id = openprod.project.tracks.find((x) => x.name === "Voice")?.pool?.[0]?.audio.s; return openprod.samples.get(id)?.duration === 4; });
  // Code somebody else wrote does not run by itself, not even after a reload.
  await cleo.evaluate(() => { const x = openprod.project.tracks.find((k) => k.code !== undefined); x.code = 'globalThis.ran = 1; return s("bd")'; openprod.compile(x); openprod.changed(); });
  await settle();
  assert.deepEqual(await Promise.all(all.map((p) => p.evaluate(() => globalThis.ran))), [undefined, undefined, 1].map((x) => x ?? undefined));
  assert.match(await host.evaluate(() => [...openprod.codeErrors.values()].join()), /Someone else wrote this code/);
  // Play together.
  for (const p of all) { await panel(p); await p.getByLabel("Play together").check(); await close(p); }
  await ben.evaluate(() => { openprod.engine.mode = "arrange"; openprodApi.play(4); });
  await host.waitForFunction(() => openprod.engine.playing);
  await host.waitForTimeout(1000);
  const at = await Promise.all(all.map((p) => p.evaluate(() => (openprod.engine.beat * 60) / 100 - (performance.timeOrigin + performance.now()) / 1000)));
  assert.ok(Math.max(...at) - Math.min(...at) < 0.12, at.join(" "));
  await cleo.evaluate(() => openprodApi.stop());
  await host.waitForFunction(() => !openprod.engine.playing);
  // The host leaves. The others keep the song.
  await panel(host);
  await host.getByRole("button", { name: "Leave", exact: true }).click();
  await ben.waitForFunction(() => !openprod.shared);
  assert.equal(await ben.evaluate(() => openprod.project.tracks.length), 5);
  assert.deepEqual(errors, []);
});
