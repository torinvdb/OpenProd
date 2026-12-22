import { Recorder } from "../core/recorder.ts";

// The microphone or audio interface, with the browser's voice processing turned off.
export class AudioIn {
  stream: MediaStream | null = null;
  device = "";
  meter: AnalyserNode | null = null;
  private node: MediaStreamAudioSourceNode | null = null;
  private out: GainNode | null = null;
  private ctx: AudioContext;
  constructor(ctx: AudioContext) { this.ctx = ctx; }

  get open() { return !!this.stream?.active; }

  async start(device = "", mono = true) {
    if (this.open && this.device === device) { this.shape(mono); return; }
    this.close();
    if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser cannot record audio here. Recording needs https or localhost.");
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ audio: { deviceId: device ? { exact: device } : undefined, echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: { ideal: 2 } } });
    } catch (e) {
      const n = (e as Error).name;
      throw new Error(n === "NotAllowedError" ? "Microphone access is off for this site. Allow it in the browser's address bar, then try again."
        : n === "NotFoundError" || n === "OverconstrainedError" ? "No microphone or audio input was found." : `The input could not be opened: ${(e as Error).message}`);
    }
    this.device = device;
    this.node = this.ctx.createMediaStreamSource(this.stream);
    this.out = this.ctx.createGain();
    this.meter = this.ctx.createAnalyser();
    this.meter.fftSize = 2048;
    this.shape(mono);
    this.node.connect(this.out).connect(this.meter);
  }

  // Mono folds an interface's left and right into one centered signal.
  private shape(mono: boolean) {
    if (!this.out) return;
    this.out.channelCount = mono ? 1 : 2;
    this.out.channelCountMode = "explicit";
  }

  get source() { return this.out; }
  recorder() { return new Recorder(this.ctx, this.out!); }

  close() {
    this.node?.disconnect(); this.out?.disconnect();
    for (const t of this.stream?.getTracks() ?? []) t.stop();
    this.stream = null; this.node = null; this.out = null; this.meter = null;
  }

  // Seconds between a sound played and the same sound arriving, as the browser reports it.
  get delay() {
    const s = this.stream?.getAudioTracks()[0]?.getSettings() as (MediaTrackSettings & { latency?: number }) | undefined;
    return (this.ctx.outputLatency || this.ctx.baseLatency || 0) + (s?.latency ?? 0.01);
  }

  static async devices() {
    const all = await navigator.mediaDevices?.enumerateDevices().catch(() => []) ?? [];
    return all.filter((d) => d.kind === "audioinput" && d.deviceId !== "default" && d.deviceId !== "communications").map((d, i) => ({ id: d.deviceId, name: d.label || `Input ${i + 1}` }));
  }
}

// How far `heard` lags `played`, in samples: the shift where the two line up best.
export function lagOf(played: Float32Array, heard: Float32Array, max: number): { lag: number; sure: number } {
  let best = 0, lag = 0, sum = 0;
  for (let l = 0; l < max; l++) {
    let s = 0;
    for (let i = 0; i < played.length; i++) if (played[i]) s += played[i] * (heard[i + l] ?? 0);
    s = Math.abs(s); sum += s;
    if (s > best) { best = s; lag = l; }
  }
  return { lag, sure: sum > 0 ? best / (sum / max) : 0 };
}
