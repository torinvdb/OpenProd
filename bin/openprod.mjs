#!/usr/bin/env node
// OpenProd command line: serve the studio locally, check the setup, or run the OSC bridge.
import { createServer } from "node:http";
import { createHash } from "node:crypto";
import { createSocket } from "node:dgram";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { networkInterfaces } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DIST = join(ROOT, "dist");
const VERSION = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")).version;
const args = process.argv.slice(2);
const cmd = args[0] && !args[0].startsWith("-") ? args[0] : "start";
const flag = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return v === undefined || (v.startsWith("-") && Number.isNaN(Number(v))) ? true : v;
};

const HELP = `OpenProd ${VERSION}: a free, open source music studio in the browser

Usage
  npx openprod                 serve the studio on http://localhost:5170 and open it
  npx openprod start [opts]    same as above
      --port <n>               port (default 5170)
      --host                   also listen on your local network
      --no-open                do not open a browser
  npx openprod bridge [opts]   relay OSC (UDP) to and from the studio
      --ws <n>                 WebSocket port the studio connects to (default 7400)
      --osc-in <n>             UDP port to receive OSC on (default 9000)
      --osc-out <host:port>    where to send OSC from the studio (default 127.0.0.1:9001)
  npx openprod render <what>   render a song or project to audio (needs Chrome and playwright-core)
      <what>                   an example song id (night-drive, second-sun, low-water) or a .openprod file
      -o <file>                output file (default: <name>.wav)
      --format <f>             wav16, wav24, aiff16, aiff24, flac16, flac24 (default wav24)
      --master <lufs>          also master it to this loudness, for example -14 or -9
  npx openprod mix <a> <b>     DJ mix the end of track a into track b with auto mix, recorded (real time)
      -o <file>                output file (default: mix.wav)
      --bars <n>               length of the blend in bars (default 16)
      --lead <n>               bars of track a before the blend (default 8)
      --tail <n>               bars of track b to keep after the blend (default 16)
  npx openprod doctor          check that everything needed is in place
  npx openprod --version
`;

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".svg": "image/svg+xml", ".png": "image/png", ".json": "application/json", ".webmanifest": "application/manifest+json",
  ".wasm": "application/wasm", ".wav": "audio/wav", ".ico": "image/x-icon", ".txt": "text/plain",
};

function lanAddresses() {
  return Object.values(networkInterfaces()).flat().filter((n) => n && n.family === "IPv4" && !n.internal).map((n) => n.address);
}

function openBrowser(url) {
  const c = process.platform === "darwin" ? ["open", [url]] : process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : ["xdg-open", [url]];
  try { spawn(c[0], c[1], { stdio: "ignore", detached: true }).unref(); } catch { /* no browser available */ }
}

// `inputs` maps extra URL paths to local files, so a headless page can fetch them.
function serve(port, host, onListen, inputs = {}) {
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? "/", "http://x");
    if (inputs[url.pathname]) {
      res.writeHead(200, { "Content-Type": "application/octet-stream" });
      res.end(readFileSync(inputs[url.pathname]));
      return;
    }
    let file = normalize(join(DIST, decodeURIComponent(url.pathname)));
    if (!file.startsWith(DIST)) { res.writeHead(403).end(); return; }
    if (existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!existsSync(file)) file = join(DIST, "index.html");
    res.writeHead(200, {
      "Content-Type": MIME[extname(file)] ?? "application/octet-stream",
      "Cache-Control": file.includes(`${join(DIST, "assets")}`) ? "public, max-age=31536000, immutable" : "no-cache",
    });
    res.end(readFileSync(file));
  });
  server.on("error", (e) => {
    console.error(e.code === "EADDRINUSE" ? `Port ${port} is busy. Try: npx openprod --port ${port + 1}` : e.message);
    process.exit(1);
  });
  server.listen(port, host, () => onListen(server.address().port));
  return server;
}

function needBuild() {
  if (!existsSync(join(DIST, "index.html"))) {
    console.error("The studio has not been built yet. Run `npm run build` in the OpenProd folder, then try again.");
    process.exit(1);
  }
}

function start() {
  needBuild();
  const port = Number(flag("port", process.env.PORT ?? 5170));
  const host = flag("host", false) ? "0.0.0.0" : process.env.HOST ?? "127.0.0.1";
  serve(port, host, () => {
    const url = `http://localhost:${port}/`;
    console.log(`OpenProd is running at ${url}`);
    console.log(`  docs: ${url}docs/`);
    if (host === "0.0.0.0") {
      for (const ip of lanAddresses()) console.log(`  on your network: http://${ip}:${port}/`);
      console.log("  Note: browsers only allow audio worklets and MIDI on https or localhost. For phones and tablets, use the hosted site or put this behind https.");
    }
    console.log("Press Ctrl+C to stop.");
    if (flag("no-open", false) !== true && !process.env.CI && !process.env.OPENPROD_NO_OPEN) openBrowser(url);
  });
}

// ---------- headless: run the studio in Chrome for render and mix ----------
async function headless(work, inputs) {
  needBuild();
  let pw;
  try { pw = await import("playwright-core"); } catch {
    console.error("This command drives a headless Chrome. Install the driver once with:\n  npm install --no-save playwright-core\nand make sure Google Chrome or Chromium is installed (or set OPENPROD_CHROME to its path).");
    process.exit(1);
  }
  const server = serve(0, "127.0.0.1", async (port) => {
    const exe = process.env.OPENPROD_CHROME;
    const opts = { args: ["--autoplay-policy=no-user-gesture-required"] };
    const browser = await pw.chromium.launch(exe ? { ...opts, executablePath: exe } : { ...opts, channel: "chrome" }).catch(() => pw.chromium.launch(opts));
    let code = 0;
    try {
      const page = await browser.newPage();
      page.on("pageerror", (e) => console.error("page error:", e.message));
      await page.goto(`http://127.0.0.1:${port}/`);
      await page.evaluate(() => localStorage.setItem("openprod-browser", "0"));
      await page.click("text=Start the studio");
      await page.waitForFunction(() => window.openprodApi);
      await work(page);
    } catch (e) {
      console.error(e instanceof Error ? e.message : e);
      code = 1;
    } finally {
      await browser.close();
      server.close();
      process.exitCode = code;
    }
  }, inputs);
}

const outName = (fallback) => { const oi = args.indexOf("-o"); return String((oi > 0 && args[oi + 1]) || flag("out", "") || fallback); };

function render() {
  const what = args[1];
  if (!what) { console.error("Usage: npx openprod render <song id | project.openprod> [-o out.wav] [--format wav24] [--master -9]"); process.exit(1); }
  const format = String(flag("format", "wav24"));
  const out = outName(`${what.replace(/\.[^.]+$/, "").replace(/.*[\\/]/, "")}.${format.replace(/\d+$/, "")}`);
  const m = flag("master", undefined);
  const masterLufs = m === undefined ? undefined : m === true ? -9 : Number(m);
  if (Number.isNaN(masterLufs)) { console.error(`--master takes a loudness target in LUFS, like --master -9`); process.exit(1); }
  const project = existsSync(what) ? readFileSync(what, "utf8") : null;
  return headless(async (page) => {
    console.log(`Rendering ${project ? what : `song "${what}"`}...`);
    const r = await page.evaluate(async ([proj, id, master, format]) => {
      const A = window.openprodApi;
      if (proj) await A.importProject(proj); else A.song(id);
      const b = await A.render({ master: master === undefined ? undefined : Number(master) });
      return { m: A.measure(b), data: A.base64(A.encode(b, format)) };
    }, [project, what, masterLufs, format]);
    writeFileSync(out, Buffer.from(r.data, "base64"));
    console.log(`Wrote ${out}: ${r.m.seconds.toFixed(1)} s, ${r.m.lufs.toFixed(1)} LUFS, true peak ${r.m.truePeakDb.toFixed(1)} dBTP`);
  });
}

// Mixes the end of one track into the start of another with auto mix, in real time, and records it.
function mix() {
  const [a, b] = [args[1], args[2]];
  if (!a || !b || !existsSync(a) || !existsSync(b)) { console.error("Usage: npx openprod mix <from.wav> <to.wav> [-o mix.wav] [--bars 16] [--lead 8] [--tail 16] [--format wav24]"); process.exit(1); }
  const bars = Number(flag("bars", 16)), lead = Number(flag("lead", 8)), tail = Number(flag("tail", 16));
  const format = String(flag("format", "wav24"));
  const out = outName(`mix.${format.replace(/\d+$/, "")}`);
  return headless(async (page) => {
    const load = (f, i) => ({ name: f.replace(/.*[\\/]/, ""), url: `/__input/${i}` });
    console.log(`Analysing ${a} and ${b}...`);
    const r = await page.evaluate(async ([fa, fb, bars, lead, tail, format]) => {
      const A = window.openprodApi, D = A.dj;
      await D.ready();
      const file = async (x) => new File([await (await fetch(x.url)).arrayBuffer()], x.name);
      const [ia] = await D.importFiles([await file(fa)]);
      const [ib] = await D.importFiles([await file(fb)]);
      await D.load(0, ia); await D.load(1, ib);
      const ta = D.tracks().find((t) => t.id === ia);
      const phrase = bars >= 32 ? 32 : 16;
      const beats = (ta.duration - ta.firstBeat) * ta.bpm / 60;
      const cue = Math.max(0, Math.floor((beats - bars * 4 + 1e-6) / phrase) * phrase);
      D.seekBeat(0, Math.max(0, cue - lead * 4));
      D.xfader(0);
      await D.record(true);
      D.play(0);
      await new Promise((res) => setTimeout(res, 300));
      D.automix(bars, cue);
      while (D.mixing) await new Promise((res) => setTimeout(res, 250));
      const tb = D.tracks().find((t) => t.id === ib);
      await new Promise((res) => setTimeout(res, (tail * 4 * 60000) / D.state()[1].bpm));
      const m = await D.record(false);
      return { m: A.measure(m), data: A.base64(A.encode(m, format)), a: { bpm: ta.bpm, key: ta.key }, b: { bpm: tb.bpm, key: tb.key } };
    }, [load(a, 0), load(b, 1), bars, lead, tail, format]);
    writeFileSync(out, Buffer.from(r.data, "base64"));
    console.log(`A: ${r.a.bpm.toFixed(1)} BPM ${r.a.key}, B: ${r.b.bpm.toFixed(1)} BPM ${r.b.key}`);
    console.log(`Wrote ${out}: ${r.m.seconds.toFixed(1)} s, ${r.m.lufs.toFixed(1)} LUFS`);
  }, { "/__input/0": a, "/__input/1": b });
}

// ---------- OSC ----------
function oscString(s) {
  const b = Buffer.from(`${s}\0`);
  return Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)]);
}
function encodeOsc(address, values) {
  const types = values.map((v) => (typeof v === "string" ? "s" : Number.isInteger(v) ? "i" : "f")).join("");
  const parts = [oscString(address), oscString(`,${types}`)];
  for (const v of values) {
    const b = Buffer.alloc(4);
    if (typeof v === "string") parts.push(oscString(v));
    else if (Number.isInteger(v)) { b.writeInt32BE(v); parts.push(b); }
    else { b.writeFloatBE(v); parts.push(b); }
  }
  return Buffer.concat(parts);
}
function decodeOsc(buf) {
  let o = 0;
  const str = () => { const end = buf.indexOf(0, o); const s = buf.toString("utf8", o, end); o = (end + 4) & ~3; return s; };
  const address = str();
  if (address === "#bundle") {
    o = 16;
    const out = [];
    while (o < buf.length) { const n = buf.readInt32BE(o); out.push(...decodeOsc(buf.subarray(o + 4, o + 4 + n))); o += 4 + n; }
    return out;
  }
  const types = str().slice(1);
  const vals = [];
  for (const t of types) {
    if (t === "i") { vals.push(buf.readInt32BE(o)); o += 4; }
    else if (t === "f") { vals.push(buf.readFloatBE(o)); o += 4; }
    else if (t === "s") vals.push(str());
    else if (t === "T") vals.push(1);
    else if (t === "F") vals.push(0);
  }
  return [{ address, args: vals }];
}

// ---------- minimal WebSocket server (text frames only) ----------
function wsAccept(key) { return createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64"); }
function wsFrame(text) {
  const p = Buffer.from(text);
  const head = p.length < 126 ? Buffer.from([0x81, p.length]) : p.length < 65536 ? Buffer.from([0x81, 126, p.length >> 8, p.length & 255]) : null;
  if (!head) { const h = Buffer.alloc(10); h[0] = 0x81; h[1] = 127; h.writeBigUInt64BE(BigInt(p.length), 2); return Buffer.concat([h, p]); }
  return Buffer.concat([head, p]);
}
function wsParse(buf, onText) {
  let o = 0;
  while (buf.length - o >= 2) {
    const op = buf[o] & 15, masked = buf[o + 1] & 128;
    let len = buf[o + 1] & 127, h = 2;
    if (len === 126) { len = buf.readUInt16BE(o + 2); h = 4; } else if (len === 127) { len = Number(buf.readBigUInt64BE(o + 2)); h = 10; }
    const mask = masked ? buf.subarray(o + h, o + h + 4) : null;
    const start = o + h + (masked ? 4 : 0);
    if (buf.length < start + len) break;
    const data = Buffer.from(buf.subarray(start, start + len));
    if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3];
    if (op === 1) onText(data.toString("utf8"));
    if (op === 8) return { rest: Buffer.alloc(0), closed: true };
    o = start + len;
  }
  return { rest: buf.subarray(o), closed: false };
}

function bridge() {
  const wsPort = Number(flag("ws", 7400)), oscIn = Number(flag("osc-in", 9000));
  const [outHost, outPort] = String(flag("osc-out", "127.0.0.1:9001")).split(":");
  const clients = new Set();
  const udp = createSocket("udp4");
  udp.on("message", (msg) => {
    let msgs;
    try { msgs = decodeOsc(msg); } catch { return; }
    for (const m of msgs) { const f = wsFrame(JSON.stringify(m)); for (const c of clients) c.write(f); }
  });
  udp.bind(oscIn, () => console.log(`Listening for OSC on udp://0.0.0.0:${oscIn}`));
  const server = createServer((_, res) => res.writeHead(426).end("WebSocket only"));
  server.on("upgrade", (req, sock) => {
    const origin = req.headers.origin ?? "";
    if (origin && origin !== "app://openprod" && !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin) && !flag("any-origin", false)) {
      sock.end("HTTP/1.1 403 Forbidden\r\n\r\n");
      console.log(`Refused a connection from ${origin}. Pass --any-origin to allow pages from other sites.`);
      return;
    }
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${wsAccept(req.headers["sec-websocket-key"])}\r\n\r\n`);
    clients.add(sock);
    console.log("Studio connected");
    let pending = Buffer.alloc(0);
    sock.on("data", (d) => {
      const r = wsParse(Buffer.concat([pending, d]), (text) => {
        try { const m = JSON.parse(text); udp.send(encodeOsc(m.address, m.args ?? []), Number(outPort), outHost); } catch { /* ignore bad messages */ }
      });
      pending = r.rest;
      if (r.closed) sock.end();
    });
    sock.on("close", () => { clients.delete(sock); console.log("Studio disconnected"); });
    sock.on("error", () => clients.delete(sock));
  });
  server.listen(wsPort, "127.0.0.1", () => console.log(`Studio bridge on ws://127.0.0.1:${wsPort}, sending OSC to ${outHost}:${outPort}`));
}

function doctor() {
  let ok = true;
  const line = (good, msg, fix) => { console.log(`${good ? "ok  " : "FIX "} ${msg}${!good && fix ? `\n     ${fix}` : ""}`); if (!good) ok = false; };
  const major = Number(process.versions.node.split(".")[0]);
  line(major >= 20, `Node.js ${process.versions.node}`, "Install Node.js 20 or newer from https://nodejs.org");
  line(existsSync(join(DIST, "index.html")), "Studio build in dist/", "Run `npm install && npm run build`");
  import("playwright-core").then(() => console.log("ok   playwright-core (for `openprod render`)"), () => console.log("--   playwright-core not installed (only needed for `openprod render`: npm install --no-save playwright-core)"));
  const s = createServer();
  s.once("error", () => { line(false, "Port 5170 is free", "Something else uses it. Start with --port 5171"); finish(); });
  s.listen(5170, "127.0.0.1", () => { s.close(); line(true, "Port 5170 is free"); finish(); });
  function finish() {
    console.log(`
Browsers
  Chrome, Edge, Opera, Brave, Arc, Firefox: everything, including MIDI
  Safari (macOS and iOS): everything except Web MIDI, which Safari does not offer
  Android Chrome: everything, including USB MIDI controllers
  Phones need https for audio worklets: use the hosted site or install it as an app from there
`);
    console.log(ok ? "All good. Run `npx openprod` to start." : "Fix the items above, then run this again.");
    process.exit(ok ? 0 : 1);
  }
}

if (args.includes("--version") || args.includes("-v")) console.log(VERSION);
else if (args.includes("--help") || args.includes("-h") || cmd === "help") console.log(HELP);
else if (cmd === "start") start();
else if (cmd === "bridge") bridge();
else if (cmd === "doctor") doctor();
else if (cmd === "render") render();
else if (cmd === "mix") mix();
else { console.error(`Unknown command: ${cmd}\n`); console.log(HELP); process.exit(1); }
