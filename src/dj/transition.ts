// In 4/4 a long blend spans four eight-bar phrases. Allow time to arm the worklet.
export function nextPhrase(beat: number, bars: number) {
  const phrase = bars >= 32 ? 32 : 16;
  return Math.ceil((beat + 0.5) / phrase) * phrase;
}

// Four beats centred on the midpoint. Interpolate amplitude, not dB, so the
// two shelves never sum above one open shelf plus the -26 dB residual.
export function bassTrade(elapsed: number, bars: number) {
  const x = Math.min(1, Math.max(0, (elapsed - bars * 2 + 2) / 4));
  const w = x * x * (3 - 2 * x);
  const floor = 10 ** (-26 / 20);
  const gain = (v: number) => 20 * Math.log10(floor + (1 - floor) * v);
  return [gain(1 - w), gain(w)];
}
