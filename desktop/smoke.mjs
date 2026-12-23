// Starts a packaged app, renders a song in it and checks the locks. Usage: node smoke.mjs [path to the app]
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const out = fileURLToPath(new URL("out/", import.meta.url));
const exe = process.argv[2] ?? [
  `unpacked/OpenProd-darwin-${process.arch}/OpenProd.app/Contents/MacOS/OpenProd`,
  "unpacked/OpenProd-win32-x64/OpenProd.exe",
  "deb/opt/openprod/openprod",
  "unpacked/OpenProd-linux-x64/openprod",
].map((p) => join(out, p)).find(existsSync);
assert.ok(exe, "No packaged app. Run `npm run pack` first.");

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, test, seconds = 60) => {
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await wait(200)) { const v = await test(); if (v) return v; }
  throw new Error(`Gave up waiting for ${what}`);
};

const profile = mkdtempSync(join(tmpdir(), "openprod-"));
const child = spawn(exe, ["--remote-debugging-port=0", `--user-data-dir=${profile}`], { stdio: "inherit" });
try {
  const portFile = join(profile, "DevToolsActivePort");
  const port = await until("the app to start", () => { assert.equal(child.exitCode, null, "The app quit"); return existsSync(portFile) && readFileSync(portFile, "utf8").split("\n")[0]; });
  const page = await until("the window", async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page" && t.url.startsWith("app://openprod")));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((ok, no) => { ws.onopen = ok; ws.onerror = no; });
  let id = 0;
  const evaluate = (expression) => new Promise((ok, no) => {
    const n = ++id;
    const hear = (e) => {
      const m = JSON.parse(e.data);
      if (m.id !== n) return;
      ws.removeEventListener("message", hear);
      m.result?.exceptionDetails ? no(new Error(m.result.exceptionDetails.exception?.description ?? "page error")) : ok(m.result?.result?.value);
    };
    ws.addEventListener("message", hear);
    ws.send(JSON.stringify({ id: n, method: "Runtime.evaluate", params: { expression, awaitPromise: true, returnByValue: true, userGesture: true } }));
  });

  await until("the first screen", () => evaluate(`!!document.querySelector(".studio-entry")`));
  await evaluate(`document.querySelector(".studio-entry").click()`);
  await until("the studio", () => evaluate(`!!window.openprodApi`));
  assert.equal(await evaluate(`typeof process + typeof require`), "undefinedundefined", "The page can reach Node");
  assert.equal(await evaluate(`isSecureContext`), true);
  assert.equal(await evaluate(`(() => { const s = document.createElement("script"); s.textContent = "window.inline = 1"; document.body.append(s); return window.inline ?? 0; })()`), 0, "Inline scripts run");
  assert.equal(await evaluate(`navigator.permissions.query({ name: "geolocation" }).then((p) => p.state)`), "denied");
  // A build machine may have no MIDI system at all, which is fine. Being refused is not.
  assert.match(await evaluate(`navigator.requestMIDIAccess().then(() => "ok", (e) => e.name)`), /^(ok|InvalidStateError|NotSupportedError)$/, "MIDI is blocked");
  const song = await evaluate(`(async () => { const A = openprodApi; A.song("second-sun"); return A.measure(await A.render({})); })()`);
  assert.ok(song.seconds > 60 && song.lufs > -40, `Bad render: ${JSON.stringify(song)}`);
  console.log(`ok: rendered ${song.seconds.toFixed(0)} s at ${song.lufs.toFixed(1)} LUFS`);
  ws.close();
} finally {
  const gone = child.exitCode === null && new Promise((r) => child.once("exit", r));
  child.kill();
  await gone;
  rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}
