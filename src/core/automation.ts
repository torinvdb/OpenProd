import type { AutoLane, AutoTarget } from "./project.ts";

// What each automation target means, its range and its resting value.
export const AUTO_SPEC: Record<AutoTarget, { label: string; min: number; max: number; rest: number; unit: string; log?: boolean }> = {
  vol: { label: "Volume", min: -60, max: 6, rest: 0, unit: "dB" },
  filter: { label: "Filter (low cut / high cut)", min: -1, max: 1, rest: 0, unit: "" },
  cutoff: { label: "Synth cutoff", min: 40, max: 18000, rest: 2400, unit: "Hz", log: true },
  res: { label: "Synth resonance", min: 0.1, max: 24, rest: 4, unit: "" },
  pan: { label: "Pan", min: -1, max: 1, rest: 0, unit: "" },
  sendA: { label: "Reverb send", min: 0, max: 1, rest: 0, unit: "" },
  sendB: { label: "Delay send", min: 0, max: 1, rest: 0, unit: "" },
};

export const AUTO_TARGETS = Object.keys(AUTO_SPEC) as AutoTarget[];

// Value of a lane at a beat. Before the first point and after the last, the nearest point holds.
export function valueAt(points: [number, number][], beat: number): number {
  if (!points.length) return NaN;
  if (beat <= points[0][0]) return points[0][1];
  for (let i = 1; i < points.length; i++) {
    const [b1, v1] = points[i];
    if (beat <= b1) {
      const [b0, v0] = points[i - 1];
      const k = b1 > b0 ? (beat - b0) / (b1 - b0) : 1;
      return v0 + (v1 - v0) * k;
    }
  }
  return points[points.length - 1][1];
}

export function laneOf(lanes: AutoLane[] | undefined, target: AutoTarget): AutoLane | undefined {
  return lanes?.find((l) => l.target === target && l.points.length > 0);
}

// Keeps points sorted by beat and inside the target's range.
export function tidy(lane: AutoLane) {
  const s = AUTO_SPEC[lane.target];
  lane.points = lane.points
    .map(([b, v]) => [Math.max(0, b), Math.min(s.max, Math.max(s.min, v))] as [number, number])
    .sort((a, b) => a[0] - b[0]);
}

// The channel filter knob: below 0 sweeps a low-pass down, above 0 sweeps a high-pass up.
export function filterFreqs(v: number): { lp: number; hp: number } {
  if (v < 0) return { lp: 20000 * Math.pow(2, v * 9.5), hp: 10 };
  return { lp: 22000, hp: 10 * Math.pow(2, v * 10.8) };
}
