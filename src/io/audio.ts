import { renders, tagRender } from "../io/render-info.ts";
// Audio file formats the browser does not cover on its own: AIFF in and out, FLAC out.
// Everything else (MP3, AAC/M4A, OGG, Opus, FLAC, WAV) is decoded by the browser.

import { encodeWav } from "./wav.ts";

export type ExportFormat = "wav16" | "wav24" | "aiff16" | "aiff24" | "flac16" | "flac24";
export const EXPORT_FORMATS: [ExportFormat, string][] = [
  ["wav24", "WAV 24-bit"], ["wav16", "WAV 16-bit"], ["aiff24", "AIFF 24-bit"], ["aiff16", "AIFF 16-bit"], ["flac24", "FLAC 24-bit"], ["flac16", "FLAC 16-bit"],
];
export const extOf = (f: ExportFormat) => (f.startsWith("wav") ? "wav" : f.startsWith("aiff") ? "aiff" : "flac");
export const MIME: Record<string, string> = { wav: "audio/wav", aiff: "audio/aiff", flac: "audio/flac" };

export function encodeAudio(chs: Float32Array[], sr: number, f: ExportFormat, source?: AudioBuffer): Uint8Array {
  return tagRender(encode(chs, sr, f), source && renders.get(source));
}

function encode(chs: Float32Array[], sr: number, f: ExportFormat): Uint8Array {
  const bits = f.endsWith("16") ? 16 : 24;
  if (f.startsWith("wav")) return encodeWav(chs, sr, bits);
  if (f.startsWith("aiff")) return encodeAiff(chs, sr, bits);
  return encodeFlac(chs, sr, bits);
}

const toInt = (x: number, bits: number) => {
  const m = bits === 16 ? 32767 : 8388607;
  return Math.round(Math.max(-1, Math.min(1, x)) * m);
};

// ---------- AIFF ----------

function ext80(v: number, out: DataView, o: number) {
  // IEEE 754 80-bit extended, as AIFF stores the sample rate.
  let exp = Math.floor(Math.log2(v));
  const mant = v / 2 ** exp;
  exp += 16383;
  out.setUint16(o, exp);
  const hi = Math.floor(mant * 2 ** 31), lo = Math.round((mant * 2 ** 31 - hi) * 2 ** 32);
  out.setUint32(o + 2, hi >>> 0);
  out.setUint32(o + 6, lo >>> 0);
}

export function encodeAiff(chs: Float32Array[], sr: number, bits: 16 | 24 = 24): Uint8Array {
  const n = chs[0]?.length ?? 0, ch = chs.length, bps = bits / 8, data = n * ch * bps;
  const buf = new Uint8Array(54 + data), v = new DataView(buf.buffer);
  const str = (o: number, s: string) => { for (let i = 0; i < 4; i++) buf[o + i] = s.charCodeAt(i); };
  str(0, "FORM"); v.setUint32(4, 46 + data); str(8, "AIFF");
  str(12, "COMM"); v.setUint32(16, 18); v.setUint16(20, ch); v.setUint32(22, n); v.setUint16(26, bits); ext80(sr, v, 28);
  str(38, "SSND"); v.setUint32(42, 8 + data); v.setUint32(46, 0); v.setUint32(50, 0);
  let o = 54;
  for (let i = 0; i < n; i++) for (let c = 0; c < ch; c++) {
    const x = toInt(chs[c][i], bits);
    if (bits === 16) { v.setInt16(o, x); o += 2; } else { buf[o] = (x >> 16) & 255; buf[o + 1] = (x >> 8) & 255; buf[o + 2] = x & 255; o += 3; }
  }
  return buf;
}

export function decodeAiff(bytes: Uint8Array): { chs: Float32Array[]; sr: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const id = (o: number) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
  if (id(0) !== "FORM" || (id(8) !== "AIFF" && id(8) !== "AIFC")) throw new Error("not an AIFF file");
  let ch = 0, frames = 0, bits = 16, sr = 44100, little = false, ssnd = -1;
  for (let o = 12; o + 8 <= bytes.length;) {
    const name = id(o), len = v.getUint32(o + 4);
    if (name === "COMM") {
      ch = v.getUint16(o + 8); frames = v.getUint32(o + 10); bits = v.getUint16(o + 14);
      const exp = v.getUint16(o + 16) - 16383, hi = v.getUint32(o + 18);
      sr = Math.round(hi * 2 ** (exp - 31));
      if (id(8) === "AIFC" && len >= 22) { const comp = id(o + 26); if (comp === "sowt") little = true; else if (comp !== "NONE") throw new Error(`compressed AIFC (${comp}) is not supported`); }
    } else if (name === "SSND") ssnd = o + 16 + v.getUint32(o + 8);
    o += 8 + len + (len & 1);
  }
  if (ssnd < 0 || !ch) throw new Error("AIFF file has no audio");
  const bps = Math.ceil(bits / 8), chs = Array.from({ length: ch }, () => new Float32Array(frames));
  const scale = 2 ** (bps * 8 - 1);
  for (let i = 0, o = ssnd; i < frames; i++) for (let c = 0; c < ch; c++, o += bps) {
    let x = 0;
    for (let k = 0; k < bps; k++) x = x * 256 + bytes[o + (little ? bps - 1 - k : k)];
    if (x >= scale) x -= scale * 2;
    chs[c][i] = x / scale;
  }
  return { chs, sr };
}

// ---------- FLAC (fixed predictors, Rice coded residuals) ----------

class Bits {
  buf = new Uint8Array(1 << 16); len = 0; acc = 0; n = 0;
  private grow() { const b = new Uint8Array(this.buf.length * 2); b.set(this.buf); this.buf = b; }
  write(v: number, bits: number) {
    for (let i = bits - 1; i >= 0; i--) {
      this.acc = (this.acc << 1) | (Math.floor(v / 2 ** i) & 1);
      if (++this.n === 8) { if (this.len >= this.buf.length) this.grow(); this.buf[this.len++] = this.acc; this.acc = 0; this.n = 0; }
    }
  }
  signed(v: number, bits: number) { this.write(v < 0 ? v + 2 ** bits : v, bits); }
  unary(q: number) { for (let i = 0; i < q; i++) this.write(0, 1); this.write(1, 1); }
  align() { while (this.n) this.write(0, 1); }
  bytes() { return this.buf.subarray(0, this.len); }
}

const CRC8 = new Uint8Array(256), CRC16 = new Uint16Array(256);
for (let i = 0; i < 256; i++) {
  let c = i; for (let k = 0; k < 8; k++) c = c & 0x80 ? ((c << 1) ^ 0x07) & 255 : (c << 1) & 255; CRC8[i] = c;
  let d = i << 8; for (let k = 0; k < 8; k++) d = d & 0x8000 ? ((d << 1) ^ 0x8005) & 0xffff : (d << 1) & 0xffff; CRC16[i] = d;
}
const crc8 = (b: Uint8Array) => { let c = 0; for (const x of b) c = CRC8[c ^ x]; return c; };
const crc16 = (b: Uint8Array) => { let c = 0; for (const x of b) c = ((c << 8) ^ CRC16[(c >> 8) ^ x]) & 0xffff; return c; };

function residual(x: Int32Array, order: number): Int32Array {
  const r = new Int32Array(x.length - order);
  for (let i = order; i < x.length; i++) {
    const a = x[i], b = x[i - 1], c = x[i - 2], d = x[i - 3], e = x[i - 4];
    r[i - order] = order === 0 ? a : order === 1 ? a - b : order === 2 ? a - 2 * b + c : order === 3 ? a - 3 * b + 3 * c - d : a - 4 * b + 6 * c - 4 * d + e;
  }
  return r;
}

function subframe(w: Bits, x: Int32Array, bps: number) {
  let best = 0, bestSum = Infinity, bestR = x;
  for (let k = 0; k <= Math.min(4, x.length - 1); k++) {
    const r = residual(x, k);
    let s = 0; for (let i = 0; i < r.length; i++) s += Math.abs(r[i]);
    if (s < bestSum) { bestSum = s; best = k; bestR = r; }
  }
  const mean = bestR.length ? bestSum / bestR.length : 0;
  const rice = Math.min(14, Math.max(0, Math.ceil(Math.log2(mean + 1)) - 1));
  w.write(0, 1); w.write(0b001000 | best, 6); w.write(0, 1);
  for (let i = 0; i < best; i++) w.signed(x[i], bps);
  w.write(0, 2); w.write(0, 4); w.write(rice, 4);
  const lim = 2 ** rice;
  for (let i = 0; i < bestR.length; i++) {
    const r = bestR[i], u = r >= 0 ? r * 2 : -r * 2 - 1;
    w.unary(Math.floor(u / lim));
    if (rice) w.write(u % lim, rice);
  }
}

export function encodeFlac(chs: Float32Array[], sr: number, bits: 16 | 24 = 24): Uint8Array {
  const n = chs[0]?.length ?? 0, ch = chs.length, B = 4096;
  const ints = chs.map((c) => { const a = new Int32Array(c.length); for (let i = 0; i < c.length; i++) a[i] = toInt(c[i], bits); return a; });
  const head = new Bits();
  head.write(0x664c6143, 32); // "fLaC"
  head.write(1, 1); head.write(0, 7); head.write(34, 24); // last metadata block: STREAMINFO
  head.write(B, 16); head.write(B, 16); head.write(0, 24); head.write(0, 24);
  head.write(sr, 20); head.write(ch - 1, 3); head.write(bits - 1, 5); head.write(n, 36);
  for (let i = 0; i < 16; i++) head.write(0, 8); // MD5 unknown
  const out: Uint8Array[] = [head.bytes().slice()];
  const srCode = sr === 44100 ? 9 : sr === 48000 ? 10 : sr === 96000 ? 11 : 0;
  for (let f = 0, start = 0; start < n; f++, start += B) {
    const len = Math.min(B, n - start);
    const w = new Bits();
    w.write(0xfff8, 16);
    w.write(len === B ? 12 : 7, 4); w.write(srCode, 4);
    w.write(ch - 1, 4); w.write(bits === 16 ? 4 : 6, 3); w.write(0, 1);
    // Frame number, UTF-8 style.
    if (f < 0x80) w.write(f, 8);
    else if (f < 0x800) { w.write(0xc0 | (f >> 6), 8); w.write(0x80 | (f & 63), 8); }
    else if (f < 0x10000) { w.write(0xe0 | (f >> 12), 8); w.write(0x80 | ((f >> 6) & 63), 8); w.write(0x80 | (f & 63), 8); }
    else { w.write(0xf0 | (f >> 18), 8); w.write(0x80 | ((f >> 12) & 63), 8); w.write(0x80 | ((f >> 6) & 63), 8); w.write(0x80 | (f & 63), 8); }
    if (len !== B) w.write(len - 1, 16); // block size code 7: 16-bit (size - 1) after the frame number
    w.write(crc8(w.bytes()), 8);
    for (let c = 0; c < ch; c++) subframe(w, ints[c].subarray(start, start + len), bits);
    w.align();
    w.write(crc16(w.bytes()), 16);
    out.push(w.bytes().slice());
  }
  const total = out.reduce((a, b) => a + b.length, 0), res = new Uint8Array(total);
  let o = 0; for (const p of out) { res.set(p, o); o += p.length; }
  return res;
}

// Decodes with the browser, falling back to the AIFF reader for files the browser cannot open.
export async function decodeFile(ctx: BaseAudioContext, data: ArrayBuffer, name = ""): Promise<AudioBuffer> {
  try {
    return await ctx.decodeAudioData(data.slice(0));
  } catch (e) {
    if (!/\.aiff?$|\.aifc$/i.test(name)) throw e;
    const { chs, sr } = decodeAiff(new Uint8Array(data));
    const b = ctx.createBuffer(chs.length, chs[0].length, sr);
    chs.forEach((c, i) => b.copyToChannel(c as Float32Array<ArrayBuffer>, i));
    return b;
  }
}
