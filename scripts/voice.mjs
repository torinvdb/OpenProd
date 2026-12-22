// A small singing voice made of math: a glottal pulse through vocal tract resonances.
// It stands in for a singer in screenshots and the film, so no person's voice is needed.

const VOWELS = { // formant Hz, gain, bandwidth
  a: [[760, 1, 90], [1180, 0.5, 100], [2700, 0.22, 140], [3400, 0.2, 180], [4300, 0.08, 260]],
  o: [[480, 1, 80], [860, 0.42, 90], [2650, 0.13, 140], [3300, 0.14, 180], [4200, 0.05, 260]],
  e: [[520, 1, 80], [1850, 0.38, 110], [2600, 0.28, 150], [3450, 0.2, 190], [4400, 0.08, 260]],
  i: [[320, 1, 70], [2250, 0.3, 120], [2950, 0.3, 160], [3550, 0.2, 200], [4500, 0.08, 260]],
  u: [[350, 1, 70], [780, 0.3, 90], [2450, 0.08, 150], [3250, 0.09, 190], [4200, 0.04, 260]],
};

const noise = (seed) => () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 31) - 1;
const smooth = (x) => { const t = Math.min(1, Math.max(0, x)); return t * t * (3 - 2 * t); };

// notes: { t, d, p, v, off } in seconds and MIDI. v is a vowel, off how far the singer misses the note in semitones.
export function sing(notes, sr = 44100, tail = 0.4) {
  const end = Math.max(...notes.map((n) => n.t + n.d)) + tail, len = Math.ceil(end * sr);
  const out = new Float32Array(len), rnd = noise(7), z = Array.from({ length: 5 }, () => [0, 0]);
  let phase = 0, prev = 0, pitch = notes[0].p, k = 0, wander = 0, shimmer = 0;
  const form = VOWELS[notes[0].v].map((f) => [...f]);
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    while (k + 1 < notes.length && t >= notes[k + 1].t - 0.03) k++;
    const n = notes[k], u = t - n.t, joined = k > 0 && notes[k - 1].t + notes[k - 1].d > n.t - 0.05;
    // Slide into the note, then settle into vibrato, always a little off.
    const scoop = joined ? 0 : -1.1 * Math.exp(-Math.max(0, u) / 0.07);
    wander += (rnd() * 0.5 - wander) * 0.0006;
    const vib = 0.32 * smooth((u - 0.35) / 0.5) * Math.sin(2 * Math.PI * 5.4 * t);
    pitch += (n.p + (n.off ?? 0) + scoop + wander * 6 + vib - pitch) * (1 - Math.exp(-1 / (sr * 0.028)));
    const hz = 440 * 2 ** ((pitch - 69) / 12);
    phase += hz / sr;
    if (phase >= 1) { phase -= 1; shimmer = rnd() * 0.05; }
    // Rosenberg pulse: opens slowly, shuts fast. Its slope is what the ear hears.
    const g = phase < 0.42 ? 0.5 - 0.5 * Math.cos((Math.PI * phase) / 0.42) : phase < 0.6 ? Math.cos((Math.PI * (phase - 0.42)) / 0.36) : 0;
    const slope = (g - prev) * (sr / hz) * 0.05; prev = g;
    const next = notes[k + 1], tied = next && next.t - (n.t + n.d) < 0.05;
    const loud = (joined ? 0.72 + 0.28 * smooth(u / 0.06) : smooth(u / 0.07)) * (tied ? 0.72 + 0.28 * smooth((n.t + n.d - t) / 0.06) : smooth((n.t + n.d - t) / 0.16)) * (0.8 + 0.2 * Math.sin(Math.min(1, u / n.d) * Math.PI));
    const breath = rnd() * (0.035 + 0.09 * Math.exp(-Math.max(0, u) / 0.05));
    const src = (slope * (1 + shimmer) + breath) * loud;
    let y = 0;
    const target = VOWELS[n.v];
    for (let f = 0; f < 5; f++) {
      const c = form[f];
      if (!(i & 15)) for (let q = 0; q < 3; q++) c[q] += (target[f][q] - c[q]) * 0.006;
      const r = Math.exp((-Math.PI * c[2]) / sr), a = 2 * r * Math.cos((2 * Math.PI * c[0]) / sr);
      const v = src * (1 - r) * 2 + a * z[f][0] - r * r * z[f][1];
      z[f][1] = z[f][0]; z[f][0] = v;
      y += v * c[1] * (f & 1 ? -1 : 1) * (1 + f * 0.7);
    }
    out[i] = y;
  }
  const top = out.reduce((m, v) => Math.max(m, Math.abs(v)), 1e-9);
  for (let i = 0; i < len; i++) out[i] *= 0.7 / top;
  return out;
}

// Eight bars in D major, sung by someone who is close to the notes but not on them.
export const line = (beat) => [
  [0, 1.5, 62, "o", 0.35], [1.5, 0.5, 64, "a", -0.4], [2, 2.5, 66, "a", 0.3], [5, 1, 69, "e", -0.35], [6, 1, 66, "a", 0.4], [7, 1, 64, "o", 0.3], [8, 3.4, 62, "u", -0.3],
  [12.5, 0.5, 62, "a", 0.3], [13, 1, 64, "e", -0.4], [14, 2, 66, "a", 0.35], [16, 1.5, 71, "i", -0.35], [17.5, 0.5, 69, "a", 0.4], [18, 2.5, 66, "o", -0.3], [21, 1, 64, "a", 0.35], [22, 1, 61, "e", -0.3], [23, 1, 64, "a", 0.4], [24, 5, 62, "o", 0.3],
].map(([t, d, p, v, off]) => ({ t: t * beat, d: d * beat, p, v, off }));
