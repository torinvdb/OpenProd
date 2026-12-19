export const dbToGain = (db: number) => (db <= -60 ? 0 : Math.pow(10, db / 20));
export const gainToDb = (g: number) => (g <= 0.000001 ? -120 : 20 * Math.log10(g));
export const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);
export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const noteName = (m: number) => `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;

// "c4", "eb3", "f#2", or a number
export function parseNote(v: string | number): number {
  if (typeof v === "number") return v;
  const m = /^([a-gA-G])([#sb]*)(-?\d+)?$/.exec(v.trim());
  if (!m) return Number(v);
  const base = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 }[m[1].toLowerCase() as "c"];
  let acc = 0;
  for (const ch of m[2]) acc += ch === "b" ? -1 : 1;
  const oct = m[3] === undefined ? 3 : Number(m[3]);
  return base + acc + (oct + 1) * 12;
}
