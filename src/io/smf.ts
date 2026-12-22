// Standard MIDI File (type 1) reading and writing.
import type { Note } from "../core/project.ts";
import { barAt, barStart, TimeMap, validSig, type SigChange, type TempoPoint } from "../core/time.ts";

export type SmfTrack = { name: string; notes: Note[] };
export type Smf = { ppq: number; bpm: number; tracks: SmfTrack[]; sig?: [number, number]; tempo?: TempoPoint[]; sigs?: SigChange[] };

const vlq = (n: number) => {
  const bytes = [n & 0x7f];
  while ((n >>= 7)) bytes.unshift((n & 0x7f) | 0x80);
  return bytes;
};

export function writeSmf(song: Smf): Uint8Array {
  const ppq = song.ppq;
  const chunks: number[][] = [];
  // The first track carries the tempo and the time signatures. A gliding tempo becomes small steps.
  const time = new TimeMap(song), bars = { sig: song.sig ?? [4, 4] as [number, number], sigs: song.sigs }, meta: { tick: number; data: number[] }[] = [];
  for (const b of [0, ...time.bends(0, 1e5)]) { const us = Math.round(60000000 / time.bpm(b)); meta.push({ tick: Math.round(b * ppq), data: [0xff, 0x51, 3, (us >> 16) & 255, (us >> 8) & 255, us & 255] }); }
  for (const c of [{ bar: 0, sig: bars.sig }, ...(song.sigs ?? [])]) meta.push({ tick: Math.round(barStart(bars, c.bar) * ppq), data: [0xff, 0x58, 4, c.sig[0], Math.log2(c.sig[1]), 24, 8] });
  const head: number[] = [];
  let at = 0;
  for (const m of meta.sort((a, b) => a.tick - b.tick)) { head.push(...vlq(m.tick - at), ...m.data); at = m.tick; }
  chunks.push([...head, 0, 0xff, 0x2f, 0]);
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
  const tempos: { beat: number; bpm: number }[] = [], meters: { beat: number; sig: [number, number] }[] = [];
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
        if (mt === 0x51 && ml === 3) tempos.push({ beat: tick / ppq, bpm: Math.round((60000000 / ((buf[i] << 16) | (buf[i + 1] << 8) | buf[i + 2])) * 100) / 100 });
        if (mt === 0x58 && ml >= 2) { const sig = [buf[i], 2 ** buf[i + 1]]; if (validSig(sig)) meters.push({ beat: tick / ppq, sig }); }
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
  const bpm = tempos.find((t) => t.beat === 0)?.bpm ?? 120, sig = meters.find((m) => m.beat === 0)?.sig ?? [4, 4] as [number, number];
  // Later events win when two share a place, and repeats say nothing new.
  const tempo = tempos.sort((a, b) => a.beat - b.beat).filter((t, i, l) => t.beat > 0 && l[i + 1]?.beat !== t.beat && t.bpm !== (l[i - 1]?.bpm ?? 120));
  const sigs: SigChange[] = [];
  for (const m of meters.sort((a, b) => a.beat - b.beat)) if (m.beat > 0) {
    const b = barAt({ sig, sigs }, m.beat);
    if (m.beat - b.start < 1e-3 && (b.sig[0] !== m.sig[0] || b.sig[1] !== m.sig[1])) sigs.push({ bar: b.bar, sig: m.sig });
  }
  return { ppq, bpm, sig, tracks, ...(tempo.length ? { tempo } : {}), ...(sigs.length ? { sigs } : {}) };
}
