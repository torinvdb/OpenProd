// Client for the optional local bridge (`npx openprod bridge`), which relays OSC over UDP
// to and from this page. Messages are JSON: { address, args }.
import { Controls } from "../core/controls.ts";

export class Bridge {
  ws: WebSocket | null = null;
  status: "off" | "connecting" | "on" | "error" = "off";
  onStatus: (() => void) | null = null;
  onMessage: ((address: string, args: (number | string)[]) => void) | null = null;

  connect(url = "ws://127.0.0.1:7400") {
    this.ws?.close();
    this.status = "connecting";
    this.onStatus?.();
    const ws = new WebSocket(url);
    this.ws = ws;
    ws.onopen = () => { this.status = "on"; this.onStatus?.(); };
    ws.onclose = () => { if (this.ws === ws) { this.status = this.status === "on" ? "off" : "error"; this.onStatus?.(); } };
    ws.onmessage = (e) => {
      let m: { address: string; args: (number | string)[] };
      try { m = JSON.parse(e.data); } catch { return; }
      // /openprod/control/<id> <value> moves any control, for example /openprod/control/[Channel1].volume 0.8
      const pre = "/openprod/control/";
      if (m.address.startsWith(pre)) Controls.set(decodeURIComponent(m.address.slice(pre.length)), Number(m.args[0] ?? 1));
      this.onMessage?.(m.address, m.args);
    };
  }

  disconnect() { this.ws?.close(); this.ws = null; this.status = "off"; this.onStatus?.(); }

  send(address: string, ...args: (number | string)[]) {
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ address, args }));
  }
}
