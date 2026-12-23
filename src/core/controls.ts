// A flat registry of everything a controller can move. Names follow Mixxx's
// [Group].key convention so existing Mixxx MIDI mappings can drive OpenProd.

export type Control = {
  kind: "knob" | "button";
  set(v: number): void;
  get?(): number; // where a knob is, 0..1. Endless encoders need it
  hold?: boolean; // the button does something on release too
  label?: string;
};

const controls = new Map<string, Control>(); // registered by on-screen widgets, rebuilt each render
const base = new Map<string, Control>(); // always available, for controllers while another view is open

export const Controls = {
  register(id: string, c: Control) { controls.set(id, c); },
  registerBase(id: string, c: Control) { base.set(id, c); },
  unregister(prefix: string) { for (const k of [...controls.keys()]) if (k.startsWith(prefix)) controls.delete(k); },
  get: (id: string) => controls.get(id) ?? base.get(id),
  ids: () => [...new Set([...controls.keys(), ...base.keys()])],
  // Value is 0..1 for knobs, 1 or 0 for button press and release.
  set(id: string, v: number) {
    const c = Controls.get(id);
    c?.set(v);
    return !!c;
  },
  // Move a knob from where it is.
  nudge(id: string, by: number) {
    const c = Controls.get(id);
    if (c?.get) c.set(Math.min(1, Math.max(0, c.get() + by)));
  },
};
