// Captures its stereo input and posts it to the main thread in 8192-frame chunks.
// The first message says which frame of the audio clock the recording starts on.
class RecorderProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.on = true;
    this.buf = [new Float32Array(8192), new Float32Array(8192)];
    this.n = 0;
    this.told = false;
    this.port.onmessage = (e) => { if (e.data === "stop") { this.flush(); this.on = false; this.port.postMessage("done"); } };
  }
  flush() {
    if (!this.n) return;
    this.port.postMessage([this.buf[0].slice(0, this.n), this.buf[1].slice(0, this.n)]);
    this.n = 0;
  }
  process(inputs) {
    if (!this.on) return false;
    const i = inputs[0];
    const L = i[0], R = i[1] || i[0];
    if (L) {
      if (!this.told) { this.told = true; this.port.postMessage({ frame: currentFrame }); }
      for (let k = 0; k < L.length; k++) { this.buf[0][this.n] = L[k]; this.buf[1][this.n] = R[k]; this.n++; if (this.n === 8192) this.flush(); }
    }
    return true;
  }
}
registerProcessor("recorder-processor", RecorderProcessor);
