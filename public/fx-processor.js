// Envelope follower. Mode 0 turns a key signal into a 0 to 1 ducking envelope.
// Mode 1 is a gate: it opens when the input passes a level and closes after a hold.
class Follower extends AudioWorkletProcessor {
  constructor(o) {
    super();
    this.mode = o.processorOptions.mode;
    this.env = 0;
    this.gain = this.mode ? 0 : 0;
    this.wait = 0;
    this.live = true;
    this.p = { sens: 0.5, hold: 0.12, open: -45, floor: -60 };
    this.port.onmessage = (e) => { if (e.data === "stop") this.live = false; else Object.assign(this.p, e.data); };
  }
  process(inputs, outputs) {
    const L = inputs[0][0], R = inputs[0][1] || L, out = outputs[0][0], { sens, hold, open, floor } = this.p;
    const up = 1 - Math.exp(-1 / (0.002 * sampleRate)), down = 1 - Math.exp(-1 / (hold * sampleRate));
    const boost = Math.pow(10, (sens * 36) / 20); // 0 to 36 dB of input gain into the detector
    const at = Math.pow(10, open / 20), shut = floor <= -59.5 ? 0 : Math.pow(10, floor / 20);
    for (let i = 0; i < out.length; i++) {
      const x = L ? Math.max(Math.abs(L[i]), Math.abs(R[i])) : 0;
      if (this.mode === 0) {
        const want = Math.min(1, x * boost);
        this.env += (want - this.env) * (want > this.env ? up : down);
        out[i] = this.env;
      } else {
        this.env = Math.max(x, this.env * 0.9995);
        if (this.env >= at) this.wait = hold * sampleRate; else if (this.wait > 0) this.wait--;
        const want = this.wait > 0 ? 1 : shut;
        this.gain += (want - this.gain) * (want > this.gain ? up : 1 - Math.exp(-1 / (0.05 * sampleRate)));
        out[i] = this.gain;
      }
    }
    return this.live;
  }
}
registerProcessor("openprod-follower", Follower);
