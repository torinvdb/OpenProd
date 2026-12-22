import type { AutoLane, AutoTarget, Track } from "./project.ts";
import { FX_AUTO, FX_DEFAULTS, FX_LABEL, FX_PARAM, FX_RANGES } from "./fx-spec.ts";

export type AutoSpec = { label: string; min: number; max: number; rest: number; unit: string; log?: boolean };
type BaseTarget = Exclude<AutoTarget, `fx:${string}`>;

// What each automation target means, its range and its resting value.
export const AUTO_SPEC: Record<BaseTarget, AutoSpec> = {
  vol: { label: "Volume", min: -60, max: 6, rest: 0, unit: "dB" },
  filter: { label: "Filter (low cut / high cut)", min: -1, max: 1, rest: 0, unit: "" },
  cutoff: { label: "Synth cutoff", min: 40, max: 18000, rest: 2400, unit: "Hz", log: true },
  res: { label: "Synth resonance", min: 0.1, max: 24, rest: 4, unit: "" },
  pan: { label: "Pan", min: -1, max: 1, rest: 0, unit: "" },
  sendA: { label: "Reverb send", min: 0, max: 1, rest: 0, unit: "" },
  sendB: { label: "Delay send", min: 0, max: 1, rest: 0, unit: "" },
};

export const AUTO_TARGETS = Object.keys(AUTO_SPEC) as BaseTarget[];

// Every target a track offers: the channel, the synth where there is one, and its effects.
export function targetsFor(t: Track): AutoTarget[] {
  const base = AUTO_TARGETS.filter((k) => (k !== "cutoff" && k !== "res") || t.instrument.type === "synth");
  return [...base, ...t.fx.flatMap((f) => FX_AUTO[f.type].map((k) => `fx:${f.id}:${k}` as AutoTarget))];
}

export function autoSpec(target: AutoTarget, t?: Track): AutoSpec {
  if (!target.startsWith("fx:")) return AUTO_SPEC[target as BaseTarget];
  const [, id, param] = target.split(":");
  const f = t?.fx.find((x) => x.id === id);
  const [min, max, curve] = FX_RANGES[param] ?? [0, 1];
  const [label, unit] = FX_PARAM[param] ?? [param, ""];
  return { label: `${f ? FX_LABEL[f.type] : "Effect"}: ${label}`, min, max, rest: f?.p[param] ?? (f ? FX_DEFAULTS[f.type][param] : min), unit, log: curve === "log" };
}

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
export function tidy(lane: AutoLane, s: AutoSpec = autoSpec(lane.target)) {
  lane.points = lane.points
    .map(([b, v]) => [Math.max(0, b), Math.min(s.max, Math.max(s.min, v))] as [number, number])
    .sort((a, b) => a[0] - b[0]);
}

// The channel filter knob: below 0 sweeps a low-pass down, above 0 sweeps a high-pass up.
export function filterFreqs(v: number): { lp: number; hp: number } {
  if (v < 0) return { lp: 20000 * Math.pow(2, v * 9.5), hp: 10 };
  return { lp: 22000, hp: 10 * Math.pow(2, v * 10.8) };
}
