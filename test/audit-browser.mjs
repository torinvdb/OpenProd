// Build first. Tempo changes, signatures, takes, note effects, held notes, plugins and song storage in a real browser.
import { chromium } from "playwright-core";
import { preview } from "vite";
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { encodeWav } from "../src/io/wav.ts";

let server, browser;
before(async () => {
  server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
  browser = await chromium.launch({ args: ["--autoplay-policy=no-user-gesture-required"], ...(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" }) });
});
after(async () => { await browser.close(); await server.close(); });
async function studio(t) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  t.after(() => ctx.close());
  const page = await ctx.newPage(), errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(9000);
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi);
  return { page, errors };
}
const wav = (chans, sr = 44100) => Buffer.from(encodeWav(chans, sr)).toString("base64");
const add = (page, b64) => page.evaluate(async (d) => {
  openprodApi.load({ ...openprod.project, name: "Test", bpm: 120, tracks: [] });
  await openprodApi.addAudio(new Blob([Uint8Array.from(atob(d), (c) => c.charCodeAt(0))], { type: "audio/wav" }), { track: "Voice", name: "test.wav" });
}, b64);

test("notes land on the beat through tempo changes, and audio follows them", async (t) => {
  const { page, errors } = await studio(t);
  // A tick every half second: one per beat at 120.
  const x = new Float32Array(44100 * 6);
  for (let k = 0; k < 12; k++) for (let i = 0; i < 200; i++) x[k * 22050 + i] = 0.8 * Math.exp(-i / 40) * Math.sin(i * 0.5 + 0.5);
  await add(page, wav([x]));
  const found = await page.evaluate(async () => {
    const p = openprod.project, c = p.tracks[0].pool[0];
    p.tempo = [{ beat: 4, bpm: 60 }, { beat: 6, bpm: 60, glide: true }, { beat: 10, bpm: 180 }];
    Object.assign(c.audio, { warp: "stretch", bpm: 120 });
    openprod.changed({ audio: true });
    const b = await openprod.render_offline(), d = b.getChannelData(0), at = [];
    let peak = 0;
    for (const v of d) peak = Math.max(peak, Math.abs(v));
    for (let i = 0, quiet = 1e9; i < d.length; i++) { if (Math.abs(d[i]) > peak * 0.3) { if (quiet > 4000) at.push(i / b.sampleRate); quiet = 0; } else quiet++; }
    return at;
  });
  const glide = (b) => 4 + 60 / 30 * Math.log((60 + 30 * (b - 6)) / 60), want = [0, 0.5, 1, 1.5, 2, 3, ...[6, 7, 8, 9, 10].map(glide), glide(10) + 1 / 3];
  assert.equal(found.length, want.length, found.join(" "));
  found.forEach((s, i) => assert.ok(Math.abs(s - want[i]) < 0.02, `beat ${i} at ${s}, not ${want[i]}`));
  assert.deepEqual(errors, []);
});

test("the playhead keeps time across a tempo change while playing", async (t) => {
  const { page } = await studio(t);
  const run = await page.evaluate(async () => {
    openprod.project.tempo = [{ beat: 2, bpm: 240 }]; openprod.changed({ rebuild: true });
    openprodApi.play(0);
    while (openprod.engine.beat < 0.2) await new Promise((r) => setTimeout(r, 5));
    const a = [openprod.ctx.currentTime, openprod.engine.beat];
    await new Promise((r) => setTimeout(r, 1800));
    const b = [openprod.ctx.currentTime, openprod.engine.beat];
    openprodApi.stop();
    return { a, b, bpm: openprod.project.bpm };
  });
  const sec = (b) => (b < 2 ? (b * 60) / run.bpm : 120 / run.bpm + (b - 2) / 4);
  assert.ok(Math.abs(sec(run.b[1]) - sec(run.a[1]) - (run.b[0] - run.a[0])) < 0.06, JSON.stringify(run));
});

test("parts of takes join without a gap or a click", async (t) => {
  const { page, errors } = await studio(t);
  await add(page, wav([Float32Array.from({ length: 44100 * 6 }, (_, i) => 0.4 * Math.sin((2 * Math.PI * 220 * i) / 44100))]));
  const jump = await page.evaluate(async () => {
    const c = openprod.project.tracks[0].pool[0], a = c.audio;
    a.takes = [0, 1, 2].map((off, i) => ({ s: a.s, off, name: `Take ${i + 1}` })); a.take = 0;
    a.comp = [{ at: 0, take: 0 }, { at: 1.5, take: 2 }, { at: 3, take: 1 }];
    openprod.changed({ audio: true });
    const b = await openprod.render_offline(), d = b.getChannelData(0), sr = b.sampleRate;
    let step = 0, low = 1;
    for (let i = sr * 0.2; i < sr * 2.5; i++) step = Math.max(step, Math.abs(d[i] - 2 * d[i - 1] + d[i - 2]));
    for (let i = sr * 0.2; i < sr * 2.5; i += 441) { let m = 0; for (let k = 0; k < 441; k++) m = Math.max(m, Math.abs(d[i + k])); low = Math.min(low, m); }
    let peak = 0; for (const v of d) peak = Math.max(peak, Math.abs(v));
    return { step: step / peak, low: low / peak };
  });
  assert.ok(jump.step < 0.01 && jump.low > 0.6, JSON.stringify(jump));
  // Painting over a lane picks that take for the part.
  const lane = await page.locator(".comp-lane").nth(2).boundingBox();
  await page.mouse.move(lane.x + 2, lane.y + 20);
  await page.mouse.down(); await page.mouse.move(lane.x + lane.width / 3, lane.y + 20, { steps: 4 }); await page.mouse.up();
  assert.equal(await page.evaluate(() => openprod.project.tracks[0].pool[0].audio.comp[0].take), 2);
  assert.deepEqual(errors, []);
});

test("a held pad keeps sounding, and note effects are in the render", async (t) => {
  const { page, errors } = await studio(t);
  const levels = await page.evaluate(async () => {
    const api = openprodApi, p = openprod.project, keys = p.tracks.find((x) => x.name === "Keys");
    p.bpm = 60; p.tracks = [keys];
    const clip = keys.slots.find(Boolean);
    Object.assign(clip, { len: 16, notes: [{ t: 0, d: 14, p: 60, v: 0.9 }] });
    keys.lane = [{ start: 0, len: 16, clip: clip.id }];
    api.changed();
    const level = async () => { const b = await openprod.render_offline(), d = b.getChannelData(0); return Array.from({ length: 14 }, (_, s) => { let e = 0; for (let i = 0; i < b.sampleRate * 0.5; i++) e += d[Math.floor((s + 0.25) * b.sampleRate) + i] ** 2; return Math.sqrt(e / b.sampleRate * 2); }); };
    const row = [...document.querySelectorAll("*")].find((x) => x.children.length === 0 && x.textContent === "String Pad");
    row.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
    for (let i = 0; i < 40 && !p.tracks.some((x) => x.instrument.type === "sampler"); i++) await new Promise((r) => setTimeout(r, 100));
    // It arrives on a track of its own. The clip moves over to it.
    const t = p.tracks.find((x) => x.instrument.type === "sampler");
    t.lane = keys.lane; t.slots = keys.slots; p.tracks = [t];
    api.changed();
    await api.samples();
    const type = t.instrument.type, pad = await level();
    t.noteFx = [{ id: "a", type: "arp", on: true, p: { mode: 0, rate: 1, octaves: 1, gate: 0.4, hold: 0 } }];
    api.changed();
    return { type, pad, arp: await level() };
  });
  assert.equal(levels.type, "sampler");
  assert.ok(Math.min(...levels.pad.slice(2, 13)) > Math.max(...levels.pad) * 0.3, levels.pad.map((v) => v.toFixed(3)).join(" "));
  assert.notDeepEqual(levels.arp, levels.pad);
  assert.deepEqual(errors, []);
});

test("a plugin loads only after a yes, plays, and keeps its settings", async (t) => {
  const { page, errors } = await studio(t);
  let asked = 0;
  // The smallest plugin that follows the Web Audio Modules shape: a volume control.
  const code = `export default class { static isWebAudioModuleConstructor = true; static async createInstance(group, ctx, state) {
    const node = ctx.createGain(); node.gain.value = state?.gain ?? 0.5; node.getState = async () => ({ gain: node.gain.value }); node.setState = async (s) => { node.gain.value = s.gain; }; node.destroy = () => {};
    return { audioNode: node, descriptor: { name: "Quiet" }, createGui: async () => Object.assign(document.createElement("div"), { textContent: "Quiet panel" }) }; } }`;
  await page.route("https://plugins.example/**", (r) => { asked++; return r.fulfill({ contentType: "text/javascript", headers: { "access-control-allow-origin": "*" }, body: code }); });
  await add(page, wav([Float32Array.from({ length: 44100 * 2 }, (_, i) => 0.4 * Math.sin(i * 0.03))]));
  const peak = () => page.evaluate(async () => { const b = await openprod.render_offline(); return b.getChannelData(0).reduce((m, v) => Math.max(m, Math.abs(v)), 0); });
  const dry = await peak();
  await page.evaluate(() => { openprod.project.tracks[0].fx.push({ id: "q", type: "plugin", on: true, p: {}, plugin: { url: "https://plugins.example/quiet/index.js", name: "Quiet" } }); openprod.detail = "device"; openprodApi.changed(); });
  await page.waitForTimeout(300);
  assert.equal(asked, 0);
  assert.ok(Math.abs(await peak() - dry) < 0.01);
  await page.locator(".plugin-ask button").first().click();
  await page.getByText("Quiet panel").waitFor();
  assert.ok(Math.abs(await peak() / dry - 0.5) < 0.05);
  await page.evaluate(async () => { const s = [...openprod.engine.plugins.slots.values()][0]; s.wam.audioNode.gain.value = 0.25; });
  assert.ok(Math.abs(await peak() / dry - 0.25) < 0.05);
  assert.deepEqual(errors, []);
});

test("a song far past 5 MB is still there after a reload", async (t) => {
  const { page, errors } = await studio(t);
  await page.evaluate(() => {
    const p = structuredClone(openprod.project);
    p.name = "Big one";
    const keys = p.tracks.find((x) => x.name === "Keys"), c = keys.slots.find(Boolean);
    c.notes = Array.from({ length: 10000 }, (_, i) => ({ t: (i % 640) / 41, d: 0.123456, p: 36 + (i % 60), v: 0.654321 })).filter((n) => n.t < c.len);
    keys.pool = Array.from({ length: 24 }, (_, i) => ({ ...structuredClone(c), id: `big${i}` }));
    openprodApi.load(p); openprodApi.stop();
  });
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.waitForTimeout(1500);
  const size = await page.evaluate(() => JSON.stringify(openprod.project).length);
  assert.ok(size > 6e6, String(size));
  await page.reload();
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi && openprod.project.name === "Big one");
  assert.equal(await page.evaluate(() => JSON.stringify(openprod.project).length), size);
  assert.deepEqual(errors, []);
});
