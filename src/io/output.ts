// Where sound leaves. One main device, plus anything that needs its own way out: headphones,
// or each deck on its own channel of a hardware mixer.
//
// A target is a place to send stereo sound:
//   ch:0, ch:2, ...   a pair of channels on the main device, counted from 0
//   dev:<id>          another audio device
//   left, right       one ear each, for a splitter cable on a stereo output
//   off               nowhere
export type Target = string;
export type Device = { id: string; name: string };
type Bus = { input: AudioNode; close(): void };
type Sinkable = { setSinkId?: (id: string) => Promise<void> };

const STORE = "openprod-output";
const MOST = 32; // channels a browser can open at once

export class Outputs {
  main = localStorage.getItem(STORE) ?? ""; // the device asked for; "" is the system default
  devices: Device[] = [];
  onError: ((message: string) => void) | null = null;
  private ctx: AudioContext;
  private merger: ChannelMergerNode | null = null;
  private buses = new Map<Target, Bus>();
  private feeds = new Map<string, { from: AudioNode; to: Target }>();
  private wired: [AudioNode, AudioNode][] = [];
  private current = ""; // the device in use
  private tests = new Set<Target>();
  private listeners = new Set<() => void>();

  constructor(ctx: AudioContext, master: AudioNode) {
    this.ctx = ctx;
    master.disconnect(ctx.destination);
    this.feed("main", master, "ch:0");
    navigator.mediaDevices?.addEventListener?.("devicechange", () => void this.refresh());
  }

  on(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private changed() { this.wire(); for (const f of this.listeners) f(); }

  // ---------- devices ----------
  get canPickMain() { return "setSinkId" in this.ctx; }
  get canPickOther() { return "setSinkId" in HTMLMediaElement.prototype; }
  // Browsers hide device names, and all but one device, until the page may use audio devices.
  get named() { return this.devices.length > 0; }
  get channels() { return Math.min(MOST, this.ctx.destination.maxChannelCount); }

  async refresh() {
    const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [];
    this.devices = all.filter((d) => d.kind === "audiooutput" && d.deviceId && d.label && d.deviceId !== "default" && d.deviceId !== "communications")
      .map((d) => ({ id: d.deviceId, name: d.label }));
    // Follow the chosen device as it is unplugged and plugged back in.
    const want = !this.named || this.devices.some((d) => d.id === this.main) ? this.main : "";
    if (want !== this.current) await this.open(want).catch(() => { /* still away; the default output stays */ });
    this.changed();
  }

  // Asks the browser to show the devices. Returns the one picked, in browsers that ask for one.
  async ask(): Promise<string> {
    const md = navigator.mediaDevices as MediaDevices & { selectAudioOutput?: () => Promise<MediaDeviceInfo> };
    if (!md) throw new Error("Choosing an output needs https or localhost.");
    let picked = "";
    try {
      if (md.selectAudioOutput) picked = (await md.selectAudioOutput()).deviceId;
      else for (const t of (await md.getUserMedia({ audio: true })).getTracks()) t.stop(); // only the permission is needed
    } catch (e) {
      const n = (e as Error).name;
      throw new Error(n === "NotAllowedError" ? "The browser keeps output devices hidden until this site may use the microphone. Allow it in the address bar. Nothing is recorded."
        : n === "NotFoundError" ? "The browser found no audio input to ask about, so it keeps the outputs hidden. Allow the microphone for this site in the browser's site settings, or use the desktop app." : `The devices could not be listed: ${(e as Error).message}`);
    }
    await this.refresh();
    return picked;
  }

  async setMain(id: string) {
    await this.open(id);
    this.main = id;
    try { localStorage.setItem(STORE, id); } catch { /* lasts until the page closes */ }
    this.changed();
  }

  private async open(id: string) {
    const ctx = this.ctx as AudioContext & Sinkable;
    if (!ctx.setSinkId) { if (id) throw new Error("This browser cannot switch outputs."); return; }
    // The next device may have fewer channels than this one.
    this.narrow();
    try { await ctx.setSinkId(id); this.current = id; } finally { this.wire(); }
  }

  // ---------- routing ----------
  // Every place sound can go right now.
  targets(): [Target, string][] {
    const pairs = Array.from({ length: Math.floor(this.channels / 2) }, (_, i): [Target, string] => [`ch:${i * 2}`, `Channels ${i * 2 + 1} and ${i * 2 + 2}`]);
    const others = this.canPickOther ? this.devices.filter((d) => d.id !== this.current).map((d): [Target, string] => [`dev:${d.id}`, d.name]) : [];
    return [...pairs, ...others];
  }

  available(to: Target) {
    if (to.startsWith("ch:")) return Number(to.slice(3)) + 2 <= Math.max(2, this.channels);
    if (to.startsWith("dev:")) return this.canPickOther && this.devices.some((d) => `dev:${d.id}` === to);
    return to !== "off";
  }

  feed(name: string, from: AudioNode, to: Target) {
    const f = this.feeds.get(name);
    if (f?.from === from && f.to === to) return;
    this.feeds.set(name, { from, to });
    this.wire();
  }

  // Three short beeps, to find out where a target comes out.
  test(to: Target) {
    if (!this.available(to)) return;
    this.tests.add(to);
    this.wire();
    const ctx = this.ctx, g = ctx.createGain(), at = ctx.currentTime + 0.05;
    g.gain.value = 0;
    g.connect(this.bus(to));
    const o = ctx.createOscillator();
    o.frequency.value = 660;
    for (let i = 0; i < 3; i++) {
      g.gain.setTargetAtTime(0.2, at + i * 0.3, 0.005);
      g.gain.setTargetAtTime(0, at + i * 0.3 + 0.15, 0.01);
    }
    o.connect(g); o.start(at); o.stop(at + 1);
    o.onended = () => { g.disconnect(); this.tests.delete(to); };
  }

  private narrow() {
    this.close([...this.buses.keys()].filter((t) => !t.startsWith("dev:")));
    this.merger?.disconnect();
    this.merger = null;
    this.ctx.destination.channelCount = Math.min(2, this.ctx.destination.maxChannelCount);
  }

  private wire() {
    for (const [a, b] of this.wired) try { a.disconnect(b); } catch { /* already gone */ }
    this.wired = [];
    const used = [...this.feeds.values()].filter((f) => this.available(f.to));
    const targets = new Set([...used.map((f) => f.to), ...this.tests]);
    // Open the extra channels only when something uses them.
    const width = [...targets].some((t) => t.startsWith("ch:") && t !== "ch:0") ? this.channels : 2;
    if (this.merger?.numberOfInputs !== width) {
      this.narrow();
      const out = this.ctx.destination;
      if (width > 2) out.channelCount = width;
      // Channel 3 is a jack on the mixer, not a rear speaker: never blend channels together.
      out.channelInterpretation = width > 2 ? "discrete" : "speakers";
      this.merger = this.ctx.createChannelMerger(width);
      this.merger.connect(out);
    }
    this.close([...this.buses.keys()].filter((t) => !targets.has(t)));
    for (const f of used) {
      const to = this.bus(f.to);
      f.from.connect(to);
      this.wired.push([f.from, to]);
    }
  }

  private close(targets: Target[]) {
    for (const t of targets) { this.buses.get(t)?.close(); this.buses.delete(t); }
  }

  private bus(to: Target): AudioNode {
    const had = this.buses.get(to);
    if (had) return had.input;
    const b = to.startsWith("dev:") ? this.deviceBus(to.slice(4)) : this.channelBus(to);
    this.buses.set(to, b);
    return b.input;
  }

  private channelBus(to: Target): Bus {
    const input = this.ctx.createGain(), ear = to === "left" ? 0 : to === "right" ? 1 : -1;
    input.channelCountMode = "explicit";
    if (ear >= 0) {
      input.channelCount = 1; // both sides of the music, in one ear
      input.connect(this.merger!, 0, ear);
      return { input, close: () => input.disconnect() };
    }
    const split = this.ctx.createChannelSplitter(2), first = Number(to.slice(3));
    input.channelCount = 2;
    input.connect(split);
    split.connect(this.merger!, 0, first);
    split.connect(this.merger!, 1, first + 1);
    return { input, close: () => { input.disconnect(); split.disconnect(); } };
  }

  private deviceBus(id: string): Bus {
    const input = this.ctx.createMediaStreamDestination(), el: HTMLAudioElement & Sinkable = new Audio();
    let open = true;
    el.srcObject = input.stream;
    const fail = () => { if (open) this.onError?.("Could not open that output device."); };
    // Play only once the device is set, so headphone sound never lands on the main speakers.
    el.setSinkId!(id).then(() => { if (open) return el.play(); }).catch(fail);
    return { input, close: () => { open = false; el.pause(); el.srcObject = null; } };
  }
}
