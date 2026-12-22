import type { FxNode } from "./fx.ts";
import { HELD, type Instrument, type Trigger } from "./instruments.ts";
import type { PluginRef } from "./project.ts";

// Runs plugins made for browsers (Web Audio Modules 2). A plugin is code from another website, so nothing loads
// until `allowed` says yes to its address.
type WamNode = AudioNode & {
  getState?(): Promise<unknown>; setState?(s: unknown): Promise<void>; getCompensationDelay?(): Promise<number>;
  scheduleEvents?(...e: { type: string; time?: number; data: unknown }[]): void; clearEvents?(): unknown; destroy?(): void;
};
export type Wam = { audioNode: WamNode; descriptor?: { name?: string; vendor?: string; isInstrument?: boolean }; name?: string; createGui?(): Promise<HTMLElement | undefined>; destroyGui?(el: HTMLElement): void };
export type Slot = { id: string; ref: PluginRef; wam: Wam | null; error: string; late: number; ready: Promise<void>; wired: (() => void) | null };

const importWam = (url: string): Promise<{ default?: unknown }> => import(/* @vite-ignore */ url);
type Maker = { isWebAudioModuleConstructor?: boolean; createInstance(group: string, ctx: BaseAudioContext, state?: unknown): Promise<Wam> };

export class PluginHost {
  slots = new Map<string, Slot>();
  onReady: ((s: Slot) => void) | null = null;
  onNote: ((time: number) => void) | null = null;
  private env: Promise<void> | null = null;
  private ctx: BaseAudioContext;
  private allowed: (url: string) => boolean;
  constructor(ctx: BaseAudioContext, allowed: (url: string) => boolean) { this.ctx = ctx; this.allowed = allowed; }

  // The running plugin for an effect or a track. A rebuild of the mixer finds the same one again.
  slot(id: string, ref: PluginRef): Slot {
    const hit = this.slots.get(id);
    if (hit?.ref.url === ref.url && !(hit.error && this.allowed(ref.url))) {
      // Undo and earlier versions bring back older settings.
      if (hit.wam && ref !== hit.ref && ref.state !== undefined && JSON.stringify(ref.state) !== JSON.stringify(hit.ref.state)) void hit.wam.audioNode.setState?.(structuredClone(ref.state));
      hit.ref = ref;
      return hit;
    }
    if (hit) this.remove(id);
    const s: Slot = { id, ref, wam: null, error: "", late: 0, ready: Promise.resolve(), wired: null };
    this.slots.set(id, s);
    s.ready = this.load(s).catch((e) => { s.error = e instanceof Error ? e.message : String(e); }).then(() => {
      if (this.slots.get(id) !== s) { s.wam?.audioNode.destroy?.(); return; }
      s.wired?.();
      this.onReady?.(s);
    });
    return s;
  }

  private async load(s: Slot) {
    if (!this.allowed(s.ref.url)) throw new Error("blocked");
    await (this.env ??= this.ctx.audioWorklet.addModule("./wam-host.js"));
    const maker = (await importWam(s.ref.url)).default as Maker | undefined;
    if (typeof maker?.createInstance !== "function") throw new Error("This address is not a Web Audio Modules plugin");
    const wam = await maker.createInstance("openprod", this.ctx, s.ref.state);
    if (!wam?.audioNode) throw new Error("The plugin did not start");
    if (s.ref.state !== undefined) await wam.audioNode.setState?.(structuredClone(s.ref.state));
    s.late = Math.min(1, Math.max(0, Number(await wam.audioNode.getCompensationDelay?.()) || 0));
    s.wam = wam;
  }

  // Copies the settings of a plugin into the song. True when they changed.
  async keep(id: string): Promise<boolean> {
    const s = this.slots.get(id), state = await s?.wam?.audioNode.getState?.();
    if (!s || state === undefined) return false;
    let next;
    try { next = JSON.stringify(state); } catch { return false; } // settings a song file cannot hold
    if (!next || next === JSON.stringify(s.ref.state)) return false;
    s.ref.state = JSON.parse(next);
    return true;
  }

  remove(id: string) {
    const s = this.slots.get(id);
    this.slots.delete(id);
    s?.wam?.audioNode.disconnect();
    s?.wam?.audioNode.destroy?.();
  }
  prune(ids: Set<string>) { for (const id of [...this.slots.keys()]) if (!ids.has(id)) this.remove(id); }

  settled() { return Promise.all([...this.slots.values()].map((s) => s.ready)); }

  effect(id: string, ref: PluginRef): FxNode {
    const input = this.ctx.createGain(), output = this.ctx.createGain(), s = this.slot(id, ref);
    input.connect(output);
    const node: FxNode = { input, output, id, get late() { return s.late; }, set() {}, dispose() {
      if (s.wired === wire) s.wired = null;
      input.disconnect();
      try { s.wam?.audioNode.disconnect(output); } catch { /* never connected */ }
    } };
    const wire = () => {
      if (!s.wam) return;
      input.disconnect();
      input.connect(s.wam.audioNode);
      s.wam.audioNode.connect(output);
    };
    s.wired = wire;
    wire();
    return node;
  }

  instrument(id: string, ref: PluginRef, out: AudioNode): Instrument { return new PluginInstrument(this, this.ctx, this.slot(id, ref), out); }
}

class PluginInstrument implements Instrument {
  private s: Slot;
  private host: PluginHost;
  private ctx: BaseAudioContext;
  private wire: () => void;
  private out: AudioNode;
  constructor(host: PluginHost, ctx: BaseAudioContext, s: Slot, out: AudioNode) {
    this.host = host; this.s = s; this.ctx = ctx; this.out = out;
    this.wire = () => s.wam?.audioNode.connect(out);
    s.wired = this.wire;
    this.wire();
  }
  get late() { return this.s.late; }
  private send(time: number, ...bytes: number[]) { if (this.s.wam) this.host.onNote?.(time); this.s.wam?.audioNode.scheduleEvents?.({ type: "wam-midi", time, data: { bytes } }); }
  play(t: Trigger) {
    this.send(t.time, 0x90, t.pitch, Math.max(1, Math.min(127, Math.round(t.vel * 127))));
    if (t.dur < HELD) this.send(t.time + Math.max(0.01, t.dur - 0.002), 0x80, t.pitch, 0);
  }
  release(pitch: number, time: number) { this.send(time, 0x80, pitch, 0); }
  stopAll() {
    void this.s.wam?.audioNode.clearEvents?.();
    const now = this.ctx.currentTime;
    this.send(now, 0xb0, 123, 0);
    // Not every plugin listens to "all notes off".
    for (let p = 0; p < 128; p++) this.send(now, 0x80, p, 0);
  }
  dispose() {
    if (this.s.wired === this.wire) this.s.wired = null;
    try { this.s.wam?.audioNode.disconnect(this.out); } catch { /* never connected */ }
  }
}
