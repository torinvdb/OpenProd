// 16 or 24 bit PCM WAV encoder.
export function encodeWav(channels: Float32Array[], sampleRate: number, bits: 16 | 24 = 24): Uint8Array {
  const n = channels[0]?.length ?? 0, ch = channels.length, bps = bits / 8;
  const data = n * ch * bps;
  const buf = new Uint8Array(44 + data);
  const v = new DataView(buf.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) buf[o + i] = s.charCodeAt(i); };
  str(0, "RIFF"); v.setUint32(4, 36 + data, true); str(8, "WAVE");
  str(12, "fmt "); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, ch, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * ch * bps, true); v.setUint16(32, ch * bps, true); v.setUint16(34, bits, true);
  str(36, "data"); v.setUint32(40, data, true);
  let o = 44;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, channels[c][i]));
      if (bits === 16) { v.setInt16(o, Math.round(s * 32767), true); o += 2; }
      else {
        const x = Math.round(s * 8388607);
        buf[o] = x & 255; buf[o + 1] = (x >> 8) & 255; buf[o + 2] = (x >> 16) & 255; o += 3;
      }
    }
  }
  return buf;
}
