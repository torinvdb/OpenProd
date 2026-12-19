// Look-ahead brickwall limiter for offline mastering.
export function limit(chs: Float32Array[], sr: number, ceilingDb = -1, releaseMs = 60, lookaheadMs = 5): Float32Array[] {
  const ceiling = Math.pow(10, ceilingDb / 20);
  const n = chs[0].length, la = Math.max(1, Math.round((sr * lookaheadMs) / 1000));
  // Required gain per sample, then a running minimum over the look-ahead window.
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let p = 0;
    for (const c of chs) p = Math.max(p, Math.abs(c[i]));
    need[i] = p > ceiling ? ceiling / p : 1;
  }
  const minAhead = new Float32Array(n);
  const dq: number[] = [];
  for (let i = n - 1; i >= 0; i--) {
    while (dq.length && need[dq[dq.length - 1]] >= need[i]) dq.pop();
    dq.push(i);
    while (dq[0] > i + la) dq.shift();
    minAhead[i] = need[dq[0]];
  }
  // Attack ramps down across the look-ahead; release recovers exponentially.
  const rel = Math.exp(-1 / ((sr * releaseMs) / 1000));
  const att = 1 / la;
  const out = chs.map(() => new Float32Array(n));
  let g = 1;
  for (let i = 0; i < n; i++) {
    const target = minAhead[i];
    if (target < g) g = Math.max(target, g - att);
    else g = target + (g - target) * rel;
    for (let c = 0; c < chs.length; c++) {
      const v = chs[c][i] * g;
      out[c][i] = v > ceiling ? ceiling : v < -ceiling ? -ceiling : v;
    }
  }
  return out;
}
