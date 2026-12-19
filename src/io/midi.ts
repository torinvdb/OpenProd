// Web MIDI: note input, controller mapping with MIDI learn, clock in and out, and note output.
import { Controls } from "../core/controls.ts";

export type Binding = { input: string; status: number; data1: number; control: string; mode?: "abs" | "rel" | "button" };

const STORE = "openprod-midi-map";

export class Midi {
  access: MIDIAccess | null = null;
  bindings: Binding[] = JSON.parse(localStorage.getItem(STORE) ?? "[]");
  learning: string | null = null;
  onNote: ((pitch: number, vel: number, on: boolean) => void) | null = null;
  onCC: ((cc: number, value: number) => void) | null = null;
  onBend: ((value: number) => void) | null = null; // -1..1
  onClock: ((bpm: number) => void) | null = null;
  onTransport: ((msg: "start" | "stop" | "continue") => void) | null = null;
  onChange: (() => void) | null = null;
  clockOutputs = new Set<string>();
  clockIn = false;
  private ticks: number[] = [];
  error = "";

  async init() {
    if (!navigator.requestMIDIAccess) { this.error = "This browser has no Web MIDI. Chrome, Edge, Opera, Firefox and Android work."; return false; }
    try {
      this.access = await navigator.requestMIDIAccess({ sysex: false });
    } catch (e) {
      this.error = `MIDI access was refused (${e instanceof Error ? e.message : e})`;
      return false;
    }
    const wire = () => {
      for (const input of this.access!.inputs.values()) input.onmidimessage = (e) => this.message(input, e);
      this.onChange?.();
    };
    this.access.onstatechange = wire;
    wire();
    return true;
  }

  get inputs() { return this.access ? [...this.access.inputs.values()] : []; }
  get outputs() { return this.access ? [...this.access.outputs.values()] : []; }

  learn(control: string | null) { this.learning = control; this.onChange?.(); }
  save() { localStorage.setItem(STORE, JSON.stringify(this.bindings)); this.onChange?.(); }
  unbind(control: string) { this.bindings = this.bindings.filter((b) => b.control !== control); this.save(); }

  private message(input: MIDIInput, e: MIDIMessageEvent) {
    const d = e.data;
    if (!d?.length) return;
    const st = d[0];
    if (st === 0xf8) return this.clockTick(e.timeStamp);
    if (st === 0xfa) return this.onTransport?.("start");
    if (st === 0xfb) return this.onTransport?.("continue");
    if (st === 0xfc) return this.onTransport?.("stop");
    if (st >= 0xf0) return;
    const type = st & 0xf0;
    const name = input.name ?? input.id;
    if (this.learning && (type === 0xb0 || type === 0x90)) {
      const c = Controls.get(this.learning);
      this.bindings = this.bindings.filter((b) => b.control !== this.learning && !(b.input === name && b.status === st && b.data1 === d[1]));
      this.bindings.push({ input: name, status: st, data1: d[1], control: this.learning, mode: c?.kind === "button" ? "button" : "abs" });
      this.learning = null;
      this.save();
      return;
    }
    const matches = this.bindings.filter((b) => (b.input === name || b.input === "*") && (b.status === st || (type === 0x80 && b.status === (0x90 | (st & 15)))) && b.data1 === d[1]);
    if (matches.length) {
      for (const b of matches) {
        const off = type === 0x80 || (type === 0x90 && d[2] === 0);
        if (b.mode === "button") Controls.set(b.control, off ? 0 : 1);
        else if (b.mode === "rel") Controls.set(b.control, d[2] > 64 ? d[2] - 128 : d[2]);
        else Controls.set(b.control, d[2] / 127);
      }
      return;
    }
    if (type === 0x90 || type === 0x80) this.onNote?.(d[1], d[2] / 127, type === 0x90 && d[2] > 0);
    else if (type === 0xb0) this.onCC?.(d[1], d[2] / 127);
    else if (type === 0xe0) this.onBend?.(((d[2] << 7) | d[1]) / 8192 - 1);
  }

  private clockTick(t: number) {
    if (!this.clockIn) return;
    this.ticks.push(t);
    if (this.ticks.length > 96) this.ticks.shift();
    if (this.ticks.length >= 48 && this.ticks.length % 24 === 0) {
      const span = this.ticks[this.ticks.length - 1] - this.ticks[0];
      const bpm = (60000 / (span / (this.ticks.length - 1))) / 24;
      this.onClock?.(Math.round(bpm * 10) / 10);
    }
  }

  // Convert an AudioContext time to a performance.now() timestamp for scheduled sends.
  private stamp(ctx: BaseAudioContext, time: number) {
    const ac = ctx as AudioContext;
    const ts = ac.getOutputTimestamp?.();
    const ctxNow = ts?.contextTime ?? ctx.currentTime, perfNow = ts?.performanceTime ?? performance.now();
    return perfNow + (time - ctxNow) * 1000;
  }

  noteOut(ctx: BaseAudioContext, port: string, ch: number, pitch: number, vel: number, time: number, dur: number) {
    const out = this.outputs.find((o) => o.name === port || o.id === port) ?? this.outputs[0];
    if (!out) return;
    const at = this.stamp(ctx, time);
    const c = (ch - 1) & 15;
    out.send([0x90 | c, pitch & 127, Math.max(1, Math.round(vel * 127))], at);
    out.send([0x80 | c, pitch & 127, 0], at + dur * 1000);
  }

  clockOut(ctx: BaseAudioContext, time: number) {
    if (!this.clockOutputs.size) return;
    const at = this.stamp(ctx, time);
    for (const o of this.outputs) if (this.clockOutputs.has(o.id)) o.send([0xf8], at);
  }

  transportOut(msg: "start" | "stop") {
    for (const o of this.outputs) if (this.clockOutputs.has(o.id)) o.send([msg === "start" ? 0xfa : 0xfc]);
  }
}

// Import the plain (non-script) controls of a Mixxx .midi.xml mapping.
export function importMixxxMapping(xml: string): { bindings: Binding[]; skipped: number; name: string } {
  const doc = new DOMParser().parseFromString(xml, "application/xml");
  const name = doc.querySelector("info > name")?.textContent?.trim() ?? "Mixxx mapping";
  const bindings: Binding[] = [];
  let skipped = 0;
  for (const c of Array.from(doc.querySelectorAll("controls > control"))) {
    const group = c.querySelector("group")?.textContent?.trim() ?? "";
    const key = c.querySelector("key")?.textContent?.trim() ?? "";
    const status = Number(c.querySelector("status")?.textContent?.trim());
    const data1 = Number(c.querySelector("midino")?.textContent?.trim());
    const opts = c.querySelector("options");
    if (!group || !key || isNaN(status) || isNaN(data1) || opts?.querySelector("script-binding") || key.includes(".")) { skipped++; continue; }
    const id = `${group}.${key}`;
    const type = status & 0xf0;
    const mode = opts?.querySelector("selectknob, diff") ? "rel" : type === 0x90 || type === 0x80 ? "button" : "abs";
    bindings.push({ input: "*", status: type === 0x80 ? 0x90 | (status & 15) : status, data1, control: id, mode });
  }
  return { bindings, skipped, name };
}
