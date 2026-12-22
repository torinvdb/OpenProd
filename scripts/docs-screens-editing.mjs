// Build first. Screenshots of tempo changes, takes, note tuning and note effects. The voice is computed (voice.mjs).
import { chromium } from "playwright-core";
import { preview } from "vite";
import { encodeWav } from "../src/io/wav.ts";
import { sing } from "./voice.mjs";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, reducedMotion: "reduce" });
await page.addInitScript(() => localStorage.setItem("openprod-browser", "0"));
await page.goto(server.resolvedUrls.local[0]);
await page.locator(".studio-entry").click();
await page.waitForFunction(() => window.openprodApi);
const shot = async (name, clip) => { await page.mouse.move(1, 1); await page.waitForTimeout(500); await page.screenshot({ path: `docs/media/${name}.png`, animations: "disabled", clip }); console.log(name); };

await page.evaluate(() => {
  openprodApi.signatures([{ bar: 8, sig: [3, 4] }, { bar: 12, sig: [4, 4] }]);
  openprodApi.tempoMap([{ beat: 16, bpm: 122, glide: true }, { beat: 32, bpm: 96 }, { beat: 44, bpm: 128 }]);
  openprod.selTrack = openprod.project.tracks[2].id;
  openprodApi.noteEffects("Keys", [{ type: "chord" }, { type: "arp", p: { octaves: 2 } }]);
});
await page.getByTitle("Show the tempo row, for tempo changes along the song").click().catch(() => {});
if (!await page.locator(".tempo-lane").count()) await page.getByTitle("Show the tempo row, for tempo changes along the song").click();
await shot("tempo");
await page.locator(".detail-tabs").scrollIntoViewIfNeeded();
await shot("note-effects", { x: 86, y: 556, width: 1354, height: 320 });

// Three passes of one phrase, each with its own small faults.
const sr = 44100, pitch = [57, 60, 62, 64, 62, 60, 59, 57], pass = (seed) => pitch.map((p, i) => ({ t: 0.5 * i + 0.03 * ((i * seed) % 3), d: 0.44, p, v: "aeiou"[(i + seed) % 5], off: 0.35 * (((i + seed) % 3) - 1) }));
const voice = new Float32Array(sr * 12.5);
[1, 2, 4].forEach((s, k) => sing(pass(s), sr).forEach((v, i) => { const at = Math.round(k * 4 * sr) + i; if (at < voice.length) voice[at] += v; }));
await page.evaluate(async (b64) => {
  const api = openprodApi;
  api.load({ ...openprod.project, name: "Vocal", bpm: 120, tempo: undefined, sigs: undefined, tracks: openprod.project.tracks.slice(0, 3) });
  await api.addAudio(new Blob([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], { type: "audio/wav" }), { track: "Voice", name: "Verse.wav" });
  const t = openprod.project.tracks.at(-1), c = t.pool[0], a = c.audio;
  c.len = 8; t.lane = [{ clip: c.id, start: 0, len: 8 }];
  a.takes = [0, 4, 8].map((off, i) => ({ s: a.s, off, name: `Take ${i + 1}` }));
  a.take = 0;
  a.comp = [{ at: 0, take: 0 }, { at: 2, take: 2 }, { at: 5, take: 1 }];
  openprod.changed({ audio: true });
}, Buffer.from(encodeWav([voice], sr)).toString("base64"));
await shot("takes");
await page.getByRole("button", { name: "Notes", exact: true }).click();
await page.waitForFunction(() => [...document.querySelectorAll("button")].some((b) => b.textContent === "Move all onto the key"), null, { timeout: 20000 });
const box = await page.locator(".wave-main").boundingBox();
await page.evaluate(() => { const a = openprod.project.tracks.at(-1).pool[0].audio; a.comp = undefined; openprod.changed({ audio: true }); });
await page.getByRole("button", { name: "Move all onto the key" }).click();
await page.mouse.click(box.x + box.width * 0.42, box.y + 40);
await shot("notes");
await browser.close();
await server.close();
