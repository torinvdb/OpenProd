// Run after building: node test/dj-mixer-browser.mjs
// A pretend DJ mixer on Web MIDI, against the real studio.
import { chromium } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch(process.env.OPENPROD_CHROME ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
const errors = [];
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    // A browser that hides its devices until the page may use the microphone.
    let allowed = false;
    navigator.mediaDevices.enumerateDevices = async () => (allowed ? [["default", "Default"], ["a", "Speakers"], ["b", "DJM"]] : [["", ""]]).map(([deviceId, label]) => ({ kind: "audiooutput", deviceId, label }));
    navigator.mediaDevices.getUserMedia = async () => { allowed = true; return new MediaStream(); };
    const input = { id: "in", name: "DJM", onmidimessage: null };
    window.sent = [];
    window.say = (...d) => input.onmidimessage({ data: new Uint8Array(d), timeStamp: performance.now() });
    navigator.requestMIDIAccess = async () => ({ inputs: new Map([["in", input]]), outputs: new Map([["out", { id: "out", name: "DJM", send: (m) => window.sent.push(m.join()) }]]) });
  });
  await page.goto(server.resolvedUrls.local[0]);
  await page.locator(".studio-entry").click();
  await page.waitForFunction(() => window.openprodApi);
  await page.evaluate(async () => {
    const d = openprodApi.dj, sr = openprod.ctx.sampleRate, buf = openprod.ctx.createBuffer(2, sr * 40, sr);
    await d.ready();
    for (let c = 0; c < 2; c++) { const x = buf.getChannelData(c); for (let i = 0; i < x.length; i++) x[i] = Math.sin(i * 0.03) * Math.exp(-((i / sr) % 0.5) * 12) * 0.8; }
    await d.addBuffer(buf, "Clicks");
    await d.load(0, "Clicks");
    openprodApi.view("dj");
    d.play(0);
    await openprod.midi.init();
  });
  const learn = async (id, ...messages) => {
    await page.evaluate(([id, messages]) => { openprod.midi.map.learn(id); for (const m of messages) say(...m); }, [id, messages]);
  };
  await learn("[Channel1].volume", [0xb0, 17, 90], [0xb0, 17, 91], [0xb0, 17, 92]);
  await learn("[Channel1].rate", [0xb0, 20, 63], [0xb0, 20, 64], [0xb0, 20, 65]);
  await learn("[EqualizerRack1_[Channel1]_Effect1].parameter1", [0xb0, 5, 63], [0xb0, 5, 62], [0xb0, 5, 61]);
  await learn("[Channel1].pfl", [0xb0, 70, 127], [0xb0, 70, 0]);
  await learn("[Channel1].quantize", [0x90, 9, 127], [0x80, 9, 0]);
  await learn("[Channel1].hotcue_1_activate", [0x90, 10, 127], [0x80, 10, 0]);
  await page.waitForTimeout(500);

  // What is on screen at the end of each frame while two faders and an EQ knob stream and buttons are pressed.
  const moving = await page.evaluate(async () => {
    const lib = document.querySelector(".lib"), q = (s) => document.querySelector(s);
    const painted = (c) => c.getContext("2d").getImageData(0, 0, c.width, c.height).data.some((v) => v);
    let n = 0, blank = 0, worst = 0, last = performance.now();
    const stream = setInterval(() => { n++; for (const cc of [17, 20, 5]) say(0xb0, cc, 40 + (n % 40)); if (n % 40 === 0) { say(0x90, 9, 127); say(0x80, 9, 0); } }, 2);
    const clocks = new Set();
    for (let f = 0; f < 90; f++) {
      await new Promise((r) => requestAnimationFrame(() => { const c = new MessageChannel(); c.port1.onmessage = r; c.port2.postMessage(0); }));
      const clock = q(".deck-a .lcd-big").textContent;
      clocks.add(clock);
      if (!clock || ![".deck-a .jog", ".deck-a .wave-over", ".wave-zoom", ".djmaster .meter"].every((s) => painted(q(s)))) blank++;
      const now = performance.now(); worst = Math.max(worst, now - last); last = now;
    }
    clearInterval(stream);
    return { blank, clocks: clocks.size, sameLibrary: lib === q(".lib"), messages: n * 3 };
  });
  assert.equal(moving.blank, 0, "nothing goes blank while the mixer moves");
  assert.ok(moving.clocks > 5, "the clock keeps counting");
  assert.ok(moving.sameLibrary, "the library is not rebuilt");

  // The knobs on screen follow the hardware.
  const shown = await page.evaluate(async () => {
    say(0xb0, 17, 127); say(0xb0, 5, 0); say(0xb0, 20, 127);
    await new Promise((r) => setTimeout(r, 100));
    const v = (id) => document.querySelector(`[data-control="${CSS.escape(id)}"]`);
    return { volume: v("[Channel1].volume").value, low: v("[EqualizerRack1_[Channel1]_Effect1].parameter1").querySelector(".k-val").textContent, tempo: v("[Channel1].rate").value, bpm: document.querySelector(".pitch .lcd").textContent };
  });
  assert.deepEqual(shown, { volume: "1", low: "kill", tempo: "-1", bpm: "+8.00%" });

  // The headphone button stays on after it is let go, lights up, and says that the headphones need a place to go.
  const cue = await page.evaluate(async () => {
    const wait = () => new Promise((r) => setTimeout(r, 80)), on = () => [openprodDj.decks[0].cue, document.querySelector(".deck-a, .djch [title='Send to headphones']") && document.querySelector(".djch [title='Send to headphones']").classList.contains("on")];
    sent.length = 0;
    say(0xb0, 70, 127); await wait(); say(0xb0, 70, 0); await wait();
    const first = on(), light = [...sent], hint = document.querySelector(".toast").textContent;
    await new Promise((r) => setTimeout(r, 400));
    say(0xb0, 70, 127); await wait(); say(0xb0, 70, 0); await wait();
    return { first, light, hint, second: on() };
  });
  assert.deepEqual(cue.first, [true, true]);
  assert.ok(cue.light.includes("176,70,127"));
  assert.match(cue.hint, /not set up/);
  assert.deepEqual(cue.second, [false, false]);

  // A button press on the mixer must not end a drag, and a release outside the platter must not leave the deck held.
  const jog = await page.locator(".deck-a .jog").boundingBox();
  await page.mouse.move(jog.x + 30, jog.y + 60);
  await page.mouse.down();
  await page.evaluate(() => { say(0x90, 10, 127); say(0x80, 10, 0); });
  await page.mouse.move(jog.x + 60, jog.y + 20, { steps: 4 });
  await page.mouse.move(5, 400);
  await page.mouse.up();
  await page.waitForTimeout(150);
  assert.equal(await page.locator(".deck-a .cuepad.set").count(), 1, "the hot cue shows once the drag ends");
  const went = await page.evaluate(async () => { const a = openprodDj.decks[0].pos; await new Promise((r) => setTimeout(r, 300)); return openprodDj.decks[0].pos - a; });
  assert.ok(went > 0.2, "the deck plays on after a scratch");

  // Unmapped pads do not play the studio, and a mixer's own start button does not start it.
  assert.equal(await page.evaluate(() => { say(0x90, 60, 100); say(0xfa); return openprod.engine.playing; }), false);

  // On-screen setup, on an ordinary stereo output.
  await page.locator(".phones-setup").click();
  await page.getByRole("button", { name: "Show my audio devices" }).click();
  assert.deepEqual(await page.getByLabel("Main output", { exact: true }).locator("option").allTextContents(), ["System default", "Speakers", "DJM"]);
  assert.ok((await page.getByLabel("Headphones", { exact: true }).locator("option").allTextContents()).includes("DJM"));
  await page.getByLabel("Headphones", { exact: true }).selectOption("split");
  await page.getByRole("button", { name: "Close" }).click();
  assert.match(await page.locator(".phones-setup").textContent(), /Headphones on/);
  assert.equal(await page.locator(".phones .knob").count(), 2);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  assert.deepEqual(errors, []);
  console.log("ok: DJ mixer", moving);
} finally { await browser.close(); await server.close(); }
