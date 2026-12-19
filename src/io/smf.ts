// Standard MIDI File (type 1) reading and writing.
import type { Note } from "../core/project.ts";

export type SmfTrack = { name: string; notes: Note[] };
export type Smf = { ppq: number; bpm: number; tracks: SmfTrack[] };

const vlq = (n: number) => {
  const bytes = [n & 0x7f];
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
};

export function writeSmf(song: Smf): Uint8Array {
  const ppq = song.ppq;
  const chunks: number[][] = [];
  const tempo = Math.round(60000000 / song.bpm);
  const meta = [0, 0xff, 0x51, 3, (tempo >> 16) & 255, (tempo >> 8) & 255, tempo & 255, 0, 0xff, 0x58, 4, 4, 2, 24, 8, 0, 0xff, 0x2f, 0];
  chunks.push(meta);
  song.tracks.forEach((t, ti) => {
    const ch = ti % 16;
    const evs: { tick: number; data: number[] }[] = [];
    for (const n of t.notes) {
      const on = Math.round(n.t * ppq), off = Math.round((n.t + n.d) * ppq);
      evs.push({ tick: on, data: [0x90 | ch, n.p & 127, Math.max(1, Math.round(n.v * 127))] });
      evs.push({ tick: off, data: [0x80 | ch, n.p & 127, 0] });
    }
    evs.sort((a, b) => a.tick - b.tick || (a.data[0] & 0xf0) - (b.data[0] & 0xf0));
    const name = [...new TextEncoder().encode(t.name)];
    const out = [0, 0xff, 0x03, ...vlq(name.length), ...name];
    let last = 0;
    for (const e of evs) { out.push(...vlq(e.tick - last), ...e.data); last = e.tick; }
    out.push(0, 0xff, 0x2f, 0);
    chunks.push(out);
  });
  const bytes: number[] = [0x4d, 0x54, 0x68, 0x64, 0, 0, 0, 6, 0, 1, 0, chunks.length, (ppq >> 8) & 255, ppq & 255];
  for (const c of chunks) {
    bytes.push(0x4d, 0x54, 0x72, 0x6b, (c.length >>> 24) & 255, (c.length >> 16) & 255, (c.length >> 8) & 255, c.length & 255, ...c);
  }
  return new Uint8Array(bytes);
}

export function readSmf(buf: Uint8Array): Smf {
  const v = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const tag = (o: number) => String.fromCharCode(buf[o], buf[o + 1], buf[o + 2], buf[o + 3]);
  if (tag(0) !== "MThd") throw new Error("Not a MIDI file");
  const ntracks = v.getUint16(10), division = v.getUint16(12);
  if (division & 0x8000) throw new Error("SMPTE time division is not supported");
  const ppq = division;
  let pos = 8 + v.getUint32(4);
  let bpm = 120;
  const tracks: SmfTrack[] = [];
  for (let t = 0; t < ntracks && pos < buf.length; t++) {
    if (tag(pos) !== "MTrk") break;
    const len = v.getUint32(pos + 4);
    let i = pos + 8;
    const end = i + len;
    pos = end;
    let tick = 0, status = 0, name = `Track ${t + 1}`;
    const open = new Map<number, { tick: number; vel: number }>();
    const notes: Note[] = [];
    const readVlq = () => { let n = 0, b; do { b = buf[i++]; n = (n << 7) | (b & 0x7f); } while (b & 0x80); return n; };
    while (i < end) {
      tick += readVlq();
      let b = buf[i];
      if (b & 0x80) { status = b; i++; } else b = status;
      const type = status & 0xf0;
      if (status === 0xff) {
        const mt = buf[i++], ml = readVlq();
        if (mt === 0x51 && ml === 3) bpm = Math.round((60000000 / ((buf[i] << 16) | (buf[i + 1] << 8) | buf[i + 2])) * 100) / 100;
        if (mt === 0x03) name = new TextDecoder().decode(buf.subarray(i, i + ml)) || name;
        i += ml;
      } else if (status === 0xf0 || status === 0xf7) {
        i += readVlq();
      } else if (type === 0x90 || type === 0x80) {
        const key = buf[i++], vel = buf[i++];
        const k = ((status & 15) << 7) | key;
        if (type === 0x90 && vel > 0) open.set(k, { tick, vel });
        else {
          const o = open.get(k);
          if (o) { notes.push({ t: o.tick / ppq, d: Math.max(1, tick - o.tick) / ppq, p: key, v: o.vel / 127 }); open.delete(k); }
        }
      } else if (type === 0xc0 || type === 0xd0) i += 1;
      else i += 2;
    }
    if (notes.length) tracks.push({ name, notes: notes.sort((a, b) => a.t - b.t) });
  }
  return { ppq, bpm, tracks };
}
