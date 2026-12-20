// Local diagnostic for the 0.3 examples. Run with node test/audio-candidates.mjs.
// These are sample indices from the 44.1 kHz pre-master scan, not release thresholds.
import { chromium } from "playwright-core";
import { createServer } from "vite";

const windows = [
  ["night-drive", "Acid", 0, 384, ["dry", "noRes"], [
    6422209, 6757586, 6918550, 6922959, 7026251, 7084139, 7191629,
    7249089, 7362541, 7414466, 7579842, 7745218, 7910595,
  ]],
  ["night-drive", "Roll", 184, 196, ["noDown"], [3974460]],
  ["night-drive", "mix", 184, 200, ["noRoll", "noPad", "noAcid"], [4013475]],
  ["night-drive", "mix", 224, 248, ["noHats", "noRoll", "noSweep"], [
    4705947, 4723453, 4726619, 4850650, 4871322, 4891994, 5057744, 5079351,
  ]],
  ["night-drive", "mix", 384, 408, ["noHats", "noDrums"], [
    8071845, 8196328, 8236262, 8237220, 8361703, 8402595,
  ]],
  ["second-sun", "mix", 56, 72, ["noHats", "noShaker"], [1331377, 1336489]],
  ["night-drive", "mix", 32, 48, ["noHats"], [
    736947, 754453, 757619, 774673, 902322, 919828, 922994, 940048,
  ]],
];

async function compare([id, track, start, end, controls, frames]) {
  const { Engine } = await import("/src/core/engine.ts");
  const sr = 44100;
  openprodApi.song(id);
  await openprodApi.samples();
  const spb = 60 / openprod.project.bpm;
  const rows = frames.map(frame => ({ id, track, frame, seconds: frame / sr }));
  for (const condition of ["base", ...controls, "repeat"]) {
    const project = structuredClone(openprod.project);
    const by = name => project.tracks.find(t => t.name === name);
    if (condition === "dry") {
      by("Acid").fx = [];
      by("Acid").auto = by("Acid").auto.filter(a => a.target !== "sendA");
    }
    if (condition === "noRes") {
      by("Acid").auto = by("Acid").auto.filter(a => a.target !== "res");
      by("Acid").instrument.params.res = 0;
    }
    if (condition === "noHats" || condition === "noShaker") {
      const names = condition === "noHats" ? ["hh", "oh"] : ["sh"];
      for (const pad of by("Drums").instrument.params.pads) if (names.includes(pad.name)) pad.level = 0;
    }
    if (condition === "noDown") by("Roll").instrument.params.pads.find(p => p.name === "tb").level = 0;
    const chosen = new Set(project.tracks.filter(t =>
      (track === "mix" || track === t.name) && condition !== "no" + t.name
    ).map(t => t.id));
    // Reuse the engine and the same automation chunk size as the CLI.
    const ctx = new OfflineAudioContext(2, Math.ceil((end - start) * spb * sr), sr);
    let seed = 137;
    const random = Math.random;
    let buf;
    try {
      Math.random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
      const eng = new Engine(ctx);
      eng.load(project);
      openprod.attachSamples(eng);
      eng.startTime = 0.02;
      eng.startBeat = start;
      eng.mode = "arrange";
      eng.playing = true;
      const chunk = 16, q = 128 / sr;
      eng.scheduleSpan(start, Math.min(start + chunk, end), chosen);
      for (let x = start + chunk; x < end; x += chunk) {
        ctx.suspend(Math.floor((eng.timeOf(x) - 0.25) / q) * q).then(() => {
          eng.scheduleSpan(x, Math.min(x + chunk, end), chosen);
          ctx.resume();
        });
      }
      buf = await ctx.startRendering();
    } finally {
      Math.random = random;
    }
    for (const row of rows) {
      const f = row.frame - Math.round(start * sr * spb);
      let max = 0, peak = f, channel = 0;
      for (let c = 0; c < 2; c++) {
        const a = buf.getChannelData(c);
        for (let i = f - 88; i <= f + 88; i++) {
          const d = Math.abs(a[i] - a[i - 1]);
          if (d > max) { max = d; peak = i; channel = c; }
        }
      }
      row[condition] = +max.toFixed(6);
      if (condition === "base") {
        const a = buf.getChannelData(channel);
        let count = 0;
        // Count steep slopes within 1 ms either side of the local maximum.
        for (let i = peak - 44; i <= peak + 44; i++) if (Math.abs(a[i] - a[i - 1]) > max * 0.5) count++;
        row.nearby = count;
        row.shift = peak - f;
      }
    }
  }
  return rows;
}

const server = await createServer({ server: { host: "127.0.0.1", port: 0, watch: null } });
await server.listen();
try {
  const browser = await chromium.launch(process.env.OPENPROD_CHROME
    ? { executablePath: process.env.OPENPROD_CHROME } : { channel: "chrome" });
  try {
    const page = await browser.newPage({ reducedMotion: "reduce" });
    await page.goto(server.resolvedUrls.local[0]);
    await page.evaluate(() => localStorage.setItem("openprod-browser", "0"));
    await page.getByText("Start the studio").click();
    await page.waitForFunction(() => window.openprodApi);
    for (const window of windows) {
      const rows = await page.evaluate(compare, window);
      for (const row of rows) console.log(JSON.stringify(row));
    }
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
