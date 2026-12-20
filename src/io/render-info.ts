import type { Project } from "../core/project.ts";
import { keyFromChroma, keyName } from "../dj/analysis.ts";

type RenderInfo = { bpm: number; firstBeat: number; key: string };
// Keep provenance on the rendered buffer, independent of later project edits.
export const renders = new WeakMap<AudioBuffer, RenderInfo>();
export function inheritRender(out: AudioBuffer, source: AudioBuffer) {
  const info = renders.get(source);
  if (info) renders.set(out, info);
  return out;
}

export function scoreInfo(p: Project, firstBeat: number): RenderInfo {
  const chroma = new Float64Array(12);
  const solo = p.tracks.some(t => t.solo);
  for (const t of p.tracks) {
    if (t.mute || (solo && !t.solo) || t.instrument.type !== "synth") continue;
    for (const placement of t.lane) {
      const c = t.slots.find(s => s?.id === placement.clip);
      if (!c || c.len <= 0) continue;
      for (const n of c.notes) chroma[n.p % 12] += n.v * n.d * placement.len / c.len;
    }
  }
  const key = chroma.filter(v => v > 0).length >= 3 ? keyFromChroma(chroma).camelot : "";
  return { bpm: p.bpm, firstBeat, key };
}

// Private v1 application block. Only wrap fresh encoder output. Leave PCM and FLAC frames intact.
export function tagRender(bytes: Uint8Array, info?: RenderInfo) {
  if (!info) return bytes;
  const flac = bytes[0] === 102, wav = bytes[0] === 82;
  const start = flac ? 42 : bytes.length + (bytes.length & 1);
  const header = flac ? 4 : 8;
  const out = new Uint8Array(bytes.length + header + 16 + (flac ? 0 : bytes.length & 1));
  out.set(bytes.subarray(0, start));
  const v = new DataView(out.buffer);
  if (flac) {
    out[4] = 0; // STREAMINFO is no longer the final block.
    v.setUint32(start, 0x82000010);
    out.set(bytes.subarray(start), start + header + 16);
  } else {
    v.setUint32(4, out.length - 8, wav);
    v.setUint32(start, wav ? 0x6f707264 : 0x4150504c); // oprd / APPL
    v.setUint32(start + 4, 16, wav);
  }
  const at = start + header;
  v.setUint32(at, 0x4f507264); // OPrd
  out[at + 4] = 1;
  if (info.key) out[at + 5] = parseInt(info.key) + (info.key.endsWith("B") ? 12 : 0);
  v.setFloat32(at + 8, info.bpm);
  v.setFloat32(at + 12, info.firstBeat);
  return out;
}

export function readRender(bytes: Uint8Array): RenderInfo | undefined {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  if (bytes.length < 12) return;
  const id = v.getUint32(0);
  const flac = id === 0x664c6143, wav = id === 0x52494646;
  if (!flac && !(wav && v.getUint32(8) === 0x57415645) &&
      !(id === 0x464f524d && v.getUint32(8) === 0x41494646)) return;
  const end = flac ? bytes.length : Math.min(bytes.length, v.getUint32(4, wav) + 8);
  const header = flac ? 4 : 8;
  for (let i = flac ? 4 : 12; i + header <= end;) {
    const type = v.getUint32(i);
    const size = flac ? type & 0xffffff : v.getUint32(i + 4, wav);
    const at = i + header;
    if (at + size > end) return;
    const app = flac ? (bytes[i] & 127) === 2 : type === (wav ? 0x6f707264 : 0x4150504c);
    if (app && size === 16 && v.getUint32(at) === 0x4f507264 && bytes[at + 4] === 1) {
      const n = bytes[at + 5], bpm = v.getFloat32(at + 8), firstBeat = v.getFloat32(at + 12);
      if (n > 24 || !(bpm >= 20 && bpm <= 400 && firstBeat >= 0 && firstBeat < 1)) return;
      const key = n ? n <= 12 ? n + "A" : (n - 12) + "B" : "";
      return { bpm, firstBeat, key };
    }
    if (flac && bytes[i] & 128) return;
    i = at + size + (flac ? 0 : size & 1);
  }
}

export function importedKey(info: RenderInfo | undefined, detected: { camelot: string; name: string }) {
  return info?.key
    ? { key: info.key, keyName: keyName(info.key), keySource: "score-tag" as const }
    : { key: detected.camelot, keyName: detected.name, keySource: "audio" as const };
}
