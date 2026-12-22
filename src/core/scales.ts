// Scales as semitones above the root. Shared by live code, the piano roll and pitch correction.
export const SCALES: Record<string, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10], dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10], lydian: [0, 2, 4, 6, 7, 9, 11], mixolydian: [0, 2, 4, 5, 7, 9, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10], harmonic: [0, 2, 3, 5, 7, 8, 11], pentatonic: [0, 2, 4, 7, 9],
  minpent: [0, 3, 5, 7, 10], blues: [0, 3, 5, 6, 7, 10], chromatic: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
  whole: [0, 2, 4, 6, 8, 10],
};
export const SCALE_LABEL: Record<string, string> = {
  major: "Major", minor: "Minor", dorian: "Dorian", phrygian: "Phrygian", lydian: "Lydian", mixolydian: "Mixolydian", locrian: "Locrian",
  harmonic: "Harmonic minor", pentatonic: "Major pentatonic", minpent: "Minor pentatonic", blues: "Blues", chromatic: "All notes", whole: "Whole tone",
};

// Chord shapes as semitones above the played note.
export const CHORDS: [string, string, number[]][] = [
  ["scale3", "Triad in key", []], ["scale7", "Seventh in key", []],
  ["maj", "Major", [0, 4, 7]], ["min", "Minor", [0, 3, 7]], ["sus2", "Sus 2", [0, 2, 7]], ["sus4", "Sus 4", [0, 5, 7]], ["power", "Power", [0, 7, 12]],
  ["maj7", "Major 7", [0, 4, 7, 11]], ["min7", "Minor 7", [0, 3, 7, 10]], ["dom7", "Dominant 7", [0, 4, 7, 10]], ["min9", "Minor 9", [0, 3, 7, 10, 14]], ["add9", "Add 9", [0, 4, 7, 14]],
];

export const inScale = (pitch: number, root: number, scale: string) => (SCALES[scale] ?? SCALES.chromatic).includes((((pitch - root) % 12) + 12) % 12);

// The next note of the key, `dir` up or down.
export function stepInKey(pitch: number, root: number, scale: string, dir: 1 | -1): number {
  let p = pitch + dir;
  while (!inScale(p, root, scale)) p += dir;
  return p;
}

// Notes of a chord on `pitch`. "In key" chords stack every other note of the scale.
export function chordOn(pitch: number, id: string, key: { root: number; scale: string }): number[] {
  const shape = CHORDS.find((c) => c[0] === id);
  if (!shape) return [pitch];
  if (shape[2].length) return shape[2].map((s) => pitch + s);
  const out = [pitch];
  for (let n = 1; n < (id === "scale7" ? 4 : 3); n++) { let p = out[n - 1]; p = stepInKey(stepInKey(p, key.root, key.scale, 1), key.root, key.scale, 1); out.push(p); }
  return out;
}
