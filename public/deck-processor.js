// Deck player: variable speed playback, loops, scratching and key lock.
// Runs on the audio thread. Key lock uses a two-tap delay line pitch shifter.

const WINDOW = 2048; // pitch shifter grain length in samples

class DeckProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ch = null;
    this.srRatio = 1;
    this.pos = 0;
    this.rate = 1;
    this.playing = false;
    this.keylock = false;
    this.loop = null;
    this.scratch = null; // overrides rate while the jog wheel is held
    this.smoothRate = 0;
    this.ring = [new Float32Array(WINDOW * 4), new Float32Array(WINDOW * 4)];
    this.w = 0;
    this.phase = 0;
    this.report = 0;
    this.port.onmessage = (e) => this.message(e.data);
  }

  message(m) {
    if (["load", "seek", "play", "pause"].includes(m.type)) this.launch = null;
    switch (m.type) {
      case "launch": this.launch = m; break;
      case "load": this.ch = m.ch; this.srRatio = m.sampleRate / sampleRate; this.pos = 0; this.playing = false; this.loop = null; break;
      case "play": this.playing = true; this.ended = false; break;
      case "pause": this.playing = false; break;
      case "seek": this.pos = m.sec * sampleRate * this.srRatio; break;
      case "rate": this.rate = m.rate; break;
      case "keylock": this.keylock = m.on; break;
      case "loop": this.loop = m.loop ? [m.loop[0] * sampleRate * this.srRatio, m.loop[1] * sampleRate * this.srRatio] : null; break;
      case "scratch": this.scratch = m.rate; break;
    }
  }

  read(c, p) {
    const d = this.ch[c] || this.ch[0];
    const i = Math.floor(p);
    if (i < 0 || i + 1 >= d.length) return 0;
    const f = p - i;
    return d[i] + (d[i + 1] - d[i]) * f;
  }

  process(_in, outputs) {
    const out = outputs[0];
    const L = out[0], R = out[1] || out[0];
    if (!this.ch) return true;
    const len = this.ch[0].length;
    let target = this.scratch !== null ? this.scratch : this.playing ? this.rate : 0;
    const shift = this.keylock && this.scratch === null && Math.abs(this.rate - 1) > 0.002 ? 1 / this.rate : 1;
    const ring = this.ring, rlen = ring[0].length;
    let launchReport;
    for (let n = 0; n < L.length; n++) {
      // Auto mix cues are armed while the incoming fader is closed.
      if (this.launch && currentFrame + n >= this.launch.frame) {
        const { sec, frame, token } = this.launch;
        launchReport = { token, scheduled: frame, actual: currentFrame + n };
        this.pos = (sec * sampleRate + (currentFrame + n - frame) * this.rate) * this.srRatio;
        this.playing = true;
        this.ended = false;
        target = this.smoothRate = this.rate;
        this.launch = null;
      }
      // Smooth rate changes so starts, stops and scratches do not click.
      this.smoothRate += (target - this.smoothRate) * (this.scratch !== null ? 0.02 : 0.005);
      const r = this.smoothRate;
      let l = 0, rr = 0;
      if (Math.abs(r) > 1e-4) {
        l = this.read(0, this.pos);
        rr = this.read(1, this.pos);
        this.pos += r * this.srRatio;
        if (this.loop && r > 0 && this.pos >= this.loop[1]) this.pos = this.loop[0] + (this.pos - this.loop[1]);
        if (this.pos < 0) this.pos = 0;
        if (this.pos >= len - 1) { this.pos = len - 1; this.playing = false; this.ended = true; }
      }
      if (shift !== 1) {
        ring[0][this.w] = l; ring[1][this.w] = rr;
        // Two read taps move through the ring at the shifted speed, half a window apart, crossfaded.
        this.phase = (this.phase + (1 - shift) / WINDOW + 1) % 1;
        let ol = 0, or = 0;
        for (const ph of [this.phase, (this.phase + 0.5) % 1]) {
          const delay = 4 + ph * WINDOW;
          let rp = this.w - delay;
          if (rp < 0) rp += rlen;
          const i = Math.floor(rp), f = rp - i, j = (i + 1) % rlen;
          const g = Math.sin(Math.PI * ph);
          ol += (ring[0][i] + (ring[0][j] - ring[0][i]) * f) * g;
          or += (ring[1][i] + (ring[1][j] - ring[1][i]) * f) * g;
        }
        this.w = (this.w + 1) % rlen;
        l = ol * 0.85; rr = or * 0.85;
      }
      L[n] = l; R[n] = rr;
    }
    if (launchReport || ++this.report >= 8) {
      this.report = 0;
      this.port.postMessage({ launchReport, pos: this.pos / this.srRatio / sampleRate, playing: this.playing, ended: !!this.ended, t: currentTime + L.length / sampleRate, r: this.smoothRate });
    }
    return true;
  }
}

registerProcessor("deck-processor", DeckProcessor);
