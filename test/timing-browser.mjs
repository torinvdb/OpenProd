import test from "node:test";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { createServer } from "vite";
import { encodeWav } from "../src/io/wav.ts";

// One loud sample in the middle of a quiet file, so its place in an export can be read exactly.
const click = Buffer.from(encodeWav([Float32Array.from({ length: 22050 }, (_, i) => +(i === 4410) * 0.5)], 44100)).toString("base64");

test("exports start at bar 1 and compressors do not make a track late", async (t) => {
  const server = await createServer({ server: { host: "127.0.0.1", port: 0, watch: null, open: false } });
  t.after(() => server.close());
  await server.listen();
  const browser = await chromium.launch(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  t.after(() => browser.close());
  const page = await browser.newPage();
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi);
  const got = await page.evaluate(async (b64) => {
    const api = openprodApi, app = openprod, bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    app.project.tracks = [];
    app.project.bpm = 120;
    for (const track of ["Plain", "Squeezed"]) await api.addAudio(new Blob([bytes], { type: "audio/wav" }), { track, name: track + ".wav", beat: 4 });
    const [plain, squeezed] = app.project.tracks;
    const fx = (type, p) => ({ id: type, type, on: true, p });
    squeezed.fx = [fx("comp", { threshold: 0, ratio: 1, attack: 0.01, release: 0.1, makeup: 0 }), fx("limiter", { ceiling: -0.1, drive: 0, release: 0.1 })];
    api.changed({ rebuild: true });
    const peak = (b) => { const x = b.getChannelData(0); let k = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > Math.abs(x[k])) k = i; return k; };
    const out = { sr: app.ctx.sampleRate };
    for (const [k, o] of Object.entries({ plain: { only: new Set([plain.id]) }, squeezed: { only: new Set([squeezed.id]) }, mix: {} })) out[k] = peak(await app.render_offline(o));
    squeezed.fx = [];
    api.changed({ rebuild: true });
    out.bare = peak(await app.render_offline({}));
    return out;
  }, click);
  t.diagnostic(JSON.stringify(got));
  const want = Math.round(2.1 * got.sr); // beat 4 at 120 BPM, plus 0.1 s into the file
  for (const k of ["plain", "squeezed", "mix", "bare"]) assert.ok(Math.abs(got[k] - want) <= 2, `${k} lands at ${got[k]}, expected ${want}`);
});
