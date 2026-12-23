import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { createSocket } from "node:dgram";

test("bridge relays OSC both ways", async (t) => {
  const p = spawn(process.execPath, ["bin/openprod.mjs", "bridge", "--ws", "17400", "--osc-in", "19000", "--osc-out", "127.0.0.1:19001"], { stdio: "pipe" });
  t.after(() => p.kill());
  await new Promise((r) => p.stdout.on("data", (d) => String(d).includes("Studio bridge") && r()));
  const listen = createSocket("udp4");
  await new Promise((r) => listen.bind(19001, r));
  t.after(() => listen.close());
  const ws = new WebSocket("ws://127.0.0.1:17400");
  await new Promise((r) => (ws.onopen = r));
  const gotUdp = new Promise((r) => listen.once("message", r));
  ws.send(JSON.stringify({ address: "/openprod/beat", args: [3, 0.5, "x"] }));
  const pkt = await gotUdp;
  assert.ok(pkt.toString("latin1").startsWith("/openprod/beat"));
  const gotWs = new Promise((r) => (ws.onmessage = (e) => r(JSON.parse(e.data))));
  const send = createSocket("udp4");
  const osc = Buffer.concat([Buffer.from("/openprod/control/x\0"), Buffer.from(",f\0\0"), Buffer.alloc(4)]);
  osc.writeFloatBE(0.25, osc.length - 4);
  send.send(osc, 19000, "127.0.0.1", () => send.close());
  const m = await gotWs;
  assert.equal(m.address, "/openprod/control/x");
  assert.equal(m.args[0], 0.25);
  ws.close();
});

test("bridge lets in the desktop app and refuses other sites", async (t) => {
  const p = spawn(process.execPath, ["bin/openprod.mjs", "bridge", "--ws", "17401", "--osc-in", "19002"], { stdio: "pipe" });
  t.after(() => p.kill());
  await new Promise((r) => p.stdout.on("data", (d) => String(d).includes("Studio bridge") && r()));
  const from = (origin) => new Promise((r) => { const ws = new WebSocket("ws://127.0.0.1:17401", { headers: { origin } }); ws.onopen = () => { ws.close(); r(true); }; ws.onerror = () => r(false); });
  assert.equal(await from("app://openprod"), true);
  assert.equal(await from("https://example.com"), false);
});
