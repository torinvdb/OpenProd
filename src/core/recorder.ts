// Records any node to memory, sample-accurate, for DJ mixes and live takes.
export class Recorder {
  private node: AudioWorkletNode | null = null;
  private chunks: Float32Array[][] = [];
  started = 0;
  at = 0; // audio clock time of the first recorded sample
  onChunk: ((c: Float32Array[]) => void) | null = null;
  constructor(private ctx: AudioContext, private source: AudioNode) {}

  get recording() { return !!this.node; }
  get seconds() { return this.node ? this.ctx.currentTime - this.started : 0; }

  async start() {
    await this.ctx.audioWorklet.addModule("./recorder-processor.js");
    this.chunks = [];
    this.node = new AudioWorkletNode(this.ctx, "recorder-processor", { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: "explicit" });
    this.node.port.onmessage = (e) => this.take(e.data);
    this.source.connect(this.node);
    this.started = this.ctx.currentTime;
  }

  private take(m: Float32Array[] | { frame: number }) {
    if (Array.isArray(m)) { this.chunks.push(m); this.onChunk?.(m); }
    else if (m.frame !== undefined) this.at = m.frame / this.ctx.sampleRate;
  }

  stop(): Promise<AudioBuffer | null> {
    const node = this.node;
    if (!node) return Promise.resolve(null);
    this.node = null;
    return new Promise((res) => {
      node.port.onmessage = (e) => {
        if (e.data !== "done") { this.take(e.data); return; }
        this.source.disconnect(node);
        const n = this.chunks.reduce((a, c) => a + c[0].length, 0);
        if (!n) return res(null);
        const b = this.ctx.createBuffer(2, n, this.ctx.sampleRate);
        for (let ch = 0; ch < 2; ch++) {
          const d = b.getChannelData(ch);
          let o = 0;
          for (const c of this.chunks) { d.set(c[ch], o); o += c[ch].length; }
        }
        this.chunks = [];
        res(b);
      };
      node.port.postMessage("stop");
    });
  }
}
