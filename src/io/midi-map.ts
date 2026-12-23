// Turns messages from a controller into control moves, and learns new ones.
//
// Controllers disagree about how a button looks on the wire. Some send notes, some send control
// changes. Most send a press and a release. DJ mixers often latch instead: 127 on one press, 0 on the next.
import type { Control } from "../core/controls.ts";

// button: press and release. switch: every message is a press. rel, rel64: endless encoders that send steps.
export type Mode = "abs" | "button" | "switch" | "rel" | "rel64";
export type Binding = { input: string; status: number; data1: number; control: string; mode?: Mode; lsb?: number; invert?: boolean };
export type Registry = { get(id: string): Control | undefined; set(id: string, v: number): boolean; nudge(id: string, by: number): void };
type Message = { input: string; type: number; status: number; data1: number; value: number; at: number };

const NOTE = 0x90, CC = 0xb0, BEND = 0xe0;
const LATCHED = 350; // ms. A release sooner than this after the press is a finger, not a latch
const MOVES = 3; // a knob has to move this often before it is learned, so a jittery fader is not picked up

// One shape for every message that can move a control. Note off becomes a note with value 0.
export function read(input: string, d: ArrayLike<number>, at: number): Message | null {
  const type = d[0] & 0xf0, ch = d[0] & 15;
  if (type === 0x80 || type === NOTE) return { input, type: NOTE, status: NOTE | ch, data1: d[1], value: type === NOTE ? d[2] : 0, at };
  if (type === CC) return { input, type, status: d[0], data1: d[1], value: d[2], at };
  if (type === BEND) return { input, type, status: d[0], data1: 0, value: (d[2] << 7) | d[1], at };
  return null;
}

const same = (b: Binding, m: { input: string; status: number; data1: number }) =>
  (b.input === m.input || b.input === "*" || m.input === "*") && b.status === m.status && (b.data1 === m.data1 || b.lsb === m.data1);

export class MidiMap {
  bindings: Binding[];
  learning: string | null = null;
  onLearned: ((b: Binding) => void) | null = null;
  onSave: (() => void) | null = null;
  private controls: Registry;
  private last = new Map<Binding, { value: number; at: number }>();
  private high = new Map<Binding, number>(); // the coarse half of a two-part fader message
  private seen = new Map<string, number[]>(); // values per knob or fader moved while learning
  private latch: { b: Binding; at: number } | null = null; // a button learned just now, until it shows how it lets go

  constructor(bindings: Binding[], controls: Registry) { this.bindings = bindings; this.controls = controls; }

  learn(control: string | null) { this.learning = control; this.seen.clear(); }

  // A message moves one thing, so a new binding takes the place of what the same message did before.
  add(list: Binding[]) {
    this.bindings = this.bindings.filter((b) => !list.some((n) => same(b, n))).concat(list);
    this.onSave?.();
  }

  clear() { this.bindings = []; this.last.clear(); this.high.clear(); this.onSave?.(); }

  // True when the message was used.
  handle(m: Message): boolean {
    if (this.learning) return this.tryLearn(m);
    const hits = this.bindings.filter((b) => same(b, m));
    for (const b of hits) this.move(b, m);
    return hits.length > 0;
  }

  private move(b: Binding, m: Message) {
    const was = this.last.get(b);
    this.last.set(b, { value: m.value, at: m.at });
    if (b.mode === "button" || b.mode === "switch") return this.press(b, m, was);
    const steps = (n: number) => (b.invert ? -n : n) / 100;
    if (b.mode === "rel") return this.controls.nudge(b.control, steps(m.value > 63 ? m.value - 128 : m.value));
    if (b.mode === "rel64") return this.controls.nudge(b.control, steps(m.value - 64));
    let v = m.type === BEND ? m.value / 16383 : m.value / 127;
    if (b.lsb !== undefined) {
      // Coarse first, then fine. The move is made once both are here.
      if (m.data1 === b.data1) { this.high.set(b, m.value); return; }
      v = (((this.high.get(b) ?? 0) << 7) | m.value) / 16383;
    }
    this.controls.set(b.control, b.invert ? 1 - v : v);
  }

  private press(b: Binding, m: Message, was?: { value: number; at: number }) {
    const quick = !!was && was.value > 0 && m.value === 0 && m.at - was.at < LATCHED;
    if (this.latch?.b === b) {
      // The first message after learning. A quick or a slow release both mean press and release, a second press does not.
      const held = m.at - this.latch.at;
      this.latch = null;
      if (m.value === 0 && held < 1500) return;
      if (m.value === 0) { b.mode = "switch"; this.onSave?.(); }
    }
    if (b.mode === "switch" && !this.controls.get(b.control)?.hold) {
      if (quick) { b.mode = "button"; this.onSave?.(); return; }
      this.controls.set(b.control, 1);
      return;
    }
    if (m.value === 0) { this.controls.set(b.control, 0); return; }
    // A knob on a button would press it on every step. The same value again is a button that never sends a release.
    if (!was || was.value === 0 || was.value === m.value) this.controls.set(b.control, 1);
  }

  private tryLearn(m: Message): boolean {
    const control = this.learning!;
    if (this.controls.get(control)?.kind === "button") {
      const edge = m.value === 0 || m.value === 1 || m.value === 127;
      // Letting go of a key is not a press. A control change of 0 is: that is a latched button switching off.
      if (m.type === BEND || (m.type === NOTE ? m.value === 0 : !edge)) return true;
      const b: Binding = { input: m.input, status: m.status, data1: m.data1, control, mode: m.value ? "button" : "switch" };
      this.last.set(b, { value: m.value, at: m.at });
      if (m.value) this.latch = { b, at: m.at };
      this.finish(b);
      return true;
    }
    // Touch-sensitive faders send a note when a finger lands on them. The move is what counts.
    if (m.type === NOTE) return true;
    const key = (data1: number) => `${m.input}/${m.status}/${data1}`;
    const values = this.seen.get(key(m.data1)) ?? [];
    values.push(m.value);
    this.seen.set(key(m.data1), values);
    if (values.length < MOVES) return true;
    const b: Binding = { input: m.input, status: m.status, data1: m.data1, control, mode: "abs" };
    if (m.type === CC) {
      // Fine faders send a pair: a coarse value on one number and the rest 32 above it.
      const pair = (n: number) => (this.seen.get(key(n))?.length ?? 0) >= MOVES - 1;
      if (m.data1 < 32 && pair(m.data1 + 32)) b.lsb = m.data1 + 32;
      else if (m.data1 >= 32 && m.data1 < 64 && pair(m.data1 - 32)) { b.lsb = m.data1; b.data1 = m.data1 - 32; }
      else if (values.every((v) => v === 1 || v === 127) && values[0] === values[1]) b.mode = "rel";
      else if (values.every((v) => v === 63 || v === 65)) b.mode = "rel64";
    }
    this.finish(b);
    return true;
  }

  private finish(b: Binding) {
    this.learn(null);
    this.bindings = this.bindings.filter((x) => x.control !== b.control);
    this.add([b]);
    this.onLearned?.(b);
  }
}
