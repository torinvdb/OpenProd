import { app } from "./app.ts";
import { barAt, barLen, floorBar } from "../core/time.ts";
import { button, h, icon, select } from "./dom.ts";
import { newClip, type Clip, type Note, type Placement, type Track } from "../core/project.ts";
import { carve } from "./lanes.ts";
import { drawRiver, endUserNote, isSounding, onVizNote, pushNote, viz } from "./viz.ts";

// One place for every way of playing notes: the on-screen keyboard, the computer keyboard and MIDI input.
// Notes are held until released, the sustain pedal holds them longer, and record writes them into a clip.

type Held = { track: string; rec?: { clip: Clip; note: Note; start: number } };
const held = new Map<number, Held>();
const sustained = new Set<number>();
const listeners = new Set<() => void>();

export const keys = {
  open: localStorage.getItem("openprod-keys") === "1",
  vel: 0.8,
  touchVel: true,
  sustain: false,
  rec: false,
  quant: 0.25, // beats; 0 = off
  checkpointed: false,
  octave: 3, // lowest octave shown on the keyboard
};

export function onKeysChange(f: () => void) { listeners.add(f); return () => listeners.delete(f); }
const notify = () => { for (const f of listeners) f(); };
export const isDown = (pitch: number) => held.has(pitch) || sustained.has(pitch) || isSounding(pitch);

export function toggleKeys() {
  keys.open = !keys.open;
  localStorage.setItem("openprod-keys", keys.open ? "1" : "0");
  app.render();
}

// Position inside the clip that the selected track is playing, or a new clip started on this bar.
function recordTarget(trackId: string): { clip: Clip; start: number } | null {
  const eng = app.engine;
  if (!keys.rec || !eng.playing) return null;
  const t = app.project.tracks.find((x) => x.id === trackId);
  if (!t || t.code !== undefined || t.instrument.type === "audio") return null;
  if (eng.mode === "arrange") return timelineTarget(t);
  const s = eng.slot(trackId);
  if (!keys.checkpointed) { app.checkpoint(); keys.checkpointed = true; }
  if (s.playing !== null && t.slots[s.playing]) return { clip: t.slots[s.playing]!, start: s.startBeat };
  let i = t.slots.findIndex((c) => !c);
  if (i < 0) { i = t.slots.length; for (const tr of app.project.tracks) tr.slots.push(null); app.project.scenes.push(`Scene ${i + 1}`); }
  const bar = barLen(app.project.sig), clip = newClip("Recorded", 4 * bar, t.hue);
  t.slots[i] = clip;
  s.playing = i; s.queued = null; s.startBeat = Math.floor(eng.beat / bar) * bar;
  app.selClip = clip.id;
  app.changed();
  return { clip, start: s.startBeat };
}

// On the timeline, notes go into a new clip that grows bar by bar while you play. With a loop on, it fills the loop.
let growing: { track: string; clip: Clip; pl: Placement } | null = null;
function timelineTarget(t: Track): { clip: Clip; start: number } | null {
  const eng = app.engine, beat = eng.beat;
  if (beat < -0.2) return null; // still counting in
  if (!keys.checkpointed) { app.checkpoint(); keys.checkpointed = true; growing = null; }
  if (growing?.track !== t.id || !t.lane.includes(growing.pl) || beat < growing.pl.start - 0.2) {
    const start = eng.loop ? eng.loop[0] : floorBar(app.project, Math.max(0, beat + 0.08)), len = eng.loop ? eng.loop[1] - eng.loop[0] : barAt(app.project, start).len;
    const clip = newClip("Recorded", len, t.hue), pl: Placement = { clip: clip.id, start, len };
    carve(t, start, start + len);
    (t.pool ??= []).push(clip);
    t.lane.push(pl);
    growing = { track: t.id, clip, pl };
    app.selClip = clip.id;
    app.changed();
  }
  const { clip, pl } = growing!;
  if (beat > pl.start + pl.len - 0.13 && !eng.loop) {
    const end = pl.start + pl.len, more = barAt(app.project, end).len;
    carve(t, end, end + more);
    clip.len = pl.len += more;
    app.changed();
  }
  return { clip, start: pl.start };
}

export function noteOn(pitch: number, vel = keys.vel) {
  if (pitch < 0 || pitch > 127 || !app.engine) return;
  if (held.has(pitch)) noteOff(pitch, true);
  if (sustained.has(pitch)) { app.engine.noteOff(heldTrack.get(pitch) ?? app.selTrack, pitch); sustained.delete(pitch); }
  const track = app.selTrack;
  app.engine.noteOn(track, pitch, vel);
  heldTrack.set(pitch, track);
  pushNote({ track, pitch, vel, time: app.ctx.currentTime, dur: 1e6, hue: app.track?.hue ?? 160, user: true });
  const h: Held = { track };
  const target = recordTarget(track);
  if (target) {
    const { clip, start } = target;
    let pos = Math.max(0, app.engine.beat - start) % clip.len;
    if (keys.quant) pos = (Math.round(pos / keys.quant) * keys.quant) % clip.len;
    const note: Note = { t: pos, d: keys.quant || 0.25, p: pitch, v: Math.round(vel * 100) / 100 };
    clip.notes.push(note);
    h.rec = { clip, note, start: app.engine.beat };
  }
  held.set(pitch, h);
  notify();
}

const heldTrack = new Map<number, string>();

export function noteOff(pitch: number, silent = false) {
  const h = held.get(pitch);
  if (!h) return;
  held.delete(pitch);
  endUserNote(pitch);
  if (h.rec) {
    const len = app.engine.beat - h.rec.start;
    const d = keys.quant ? Math.max(keys.quant, Math.round(len / keys.quant) * keys.quant) : Math.max(1 / 16, len);
    h.rec.note.d = Math.min(d, h.rec.clip.len);
    app.changed({ render: false });
  }
  if (keys.sustain) sustained.add(pitch);
  else app.engine.noteOff(h.track, pitch);
  if (!silent) notify();
}

export function setSustain(on: boolean) {
  keys.sustain = on;
  if (!on) {
    for (const p of sustained) if (!held.has(p)) app.engine.noteOff(heldTrack.get(p) ?? app.selTrack, p);
    sustained.clear();
  }
  notify();
}

export function allNotesOff() {
  for (const p of [...held.keys()]) noteOff(p, true);
  setSustain(false);
}

// ---------- on-screen keyboard ----------

const BLACK = new Set([1, 3, 6, 8, 10]);
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export function keyboardDock(): HTMLElement {
  // As many octaves as fit with white keys at least 30 px wide.
  const octaves = Math.max(1, Math.min(5, Math.floor((innerWidth - 24) / (7 * 30))));
  // Drum tracks start at C1 (MIDI 36), where pad 1 sits.
  const lo = app.track?.instrument.type === "drums" ? 36 : (keys.octave + 1) * 12, hi = lo + octaves * 12;
  const kb = h("div", { class: "kb", style: `--whites:${octaves * 7 + 1}` });
  const els = new Map<number, HTMLElement>();
  let white = 0;
  for (let p = lo; p <= hi; p++) {
    const black = BLACK.has(p % 12);
    const el = h("div", { class: `kkey ${black ? "black" : "white"}`, "data-p": p, style: black ? `--x:${white}` : "" }, !black && p % 12 === 0 ? h("span", { class: "klabel" }, `${NAMES[0]}${Math.floor(p / 12) - 1}`) : null);
    if (!black) white++;
    els.set(p, el);
    kb.append(el);
  }
  const paint = () => { for (const [p, el] of els) el.classList.toggle("down", isDown(p)); };
  paint();
  const off = onKeysChange(() => { if (!kb.isConnected) { off(); return; } paint(); });
  // Notes from clips and live code light the keys too.
  const offViz = onVizNote(() => { if (!kb.isConnected) { offViz(); return; } paint(); });
  const river = h("canvas", { class: "kb-river" }) as HTMLCanvasElement;
  const drawR = () => {
    if (!river.isConnected) return;
    const dpr = devicePixelRatio || 1, w = river.clientWidth, hh = river.clientHeight;
    if (river.width !== Math.round(w * dpr) || river.height !== Math.round(hh * dpr)) { river.width = Math.round(w * dpr); river.height = Math.round(hh * dpr); }
    const g = river.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, hh);
    const kr = kb.getBoundingClientRect();
    drawRiver(g, w, hh, lo, hi, octaves * 7 + 1, (p) => { const r = els.get(p)!.getBoundingClientRect(); return [r.left - kr.left, r.width]; });
    requestAnimationFrame(drawR);
  };
  requestAnimationFrame(drawR);

  // Pointer play with glissando and multi-touch. Lower on the key plays louder.
  const byPointer = new Map<number, number>();
  const velAt = (el: HTMLElement, y: number) => {
    if (!keys.touchVel) return keys.vel;
    const r = el.getBoundingClientRect();
    return Math.min(1, Math.max(0.2, 0.25 + 0.75 * ((y - r.top) / r.height)));
  };
  const keyAt = (x: number, y: number) => (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>(".kkey") ?? null;
  const press = (id: number, el: HTMLElement | null, y: number) => {
    const p = el ? Number(el.dataset.p) : -1;
    const was = byPointer.get(id);
    if (p === was) return;
    if (was !== undefined) noteOff(was);
    if (p >= 0) { noteOn(p, velAt(el!, y)); byPointer.set(id, p); } else byPointer.delete(id);
  };
  kb.addEventListener("pointerdown", (e) => { e.preventDefault(); kb.setPointerCapture(e.pointerId); press(e.pointerId, keyAt(e.clientX, e.clientY), e.clientY); });
  kb.addEventListener("pointermove", (e) => { if (byPointer.has(e.pointerId)) press(e.pointerId, keyAt(e.clientX, e.clientY), e.clientY); });
  const up = (e: PointerEvent) => { const p = byPointer.get(e.pointerId); if (p !== undefined) noteOff(p); byPointer.delete(e.pointerId); };
  kb.addEventListener("pointerup", up);
  kb.addEventListener("pointercancel", up);

  const t = app.track;
  const range = `${NAMES[lo % 12]}${Math.floor(lo / 12) - 1} to ${NAMES[hi % 12]}${Math.floor(hi / 12) - 1}`;
  const head = h("div", { class: "kb-head" },
    h("span", { class: "kb-target" }, icon("piano"), t ? t.name : "No track"),
    button("-", () => { keys.octave = Math.max(0, keys.octave - 1); app.octave = keys.octave + 1; app.render(); }, { class: "xs", title: "Octave down (Z)" }),
    h("span", { class: "lcd sm" }, range),
    button("+", () => { keys.octave = Math.min(8 - octaves, keys.octave + 1); app.octave = keys.octave + 1; app.render(); }, { class: "xs", title: "Octave up (X)" }),
    button("Touch velocity", () => { keys.touchVel = !keys.touchVel; app.render(); }, { class: `xs ${keys.touchVel ? "on" : ""}`, title: "Lower on a key plays louder. Off: every note uses the velocity slider" }),
    h("label", { class: "kb-vel", title: "Velocity for the computer keyboard and when touch velocity is off" }, h("span", { class: "dim xs" }, "Vel"),
      h("input", { type: "range", min: 0.05, max: 1, step: 0.01, value: keys.vel, oninput: (e: Event) => { keys.vel = Number((e.target as HTMLInputElement).value); } })),
    button("Sustain", () => { setSustain(!keys.sustain); app.render(); }, { class: `xs ${keys.sustain ? "on" : ""}`, title: "Hold notes after release. A sustain pedal (CC 64) works too" }),
    h("span", { class: "grow" }),
    button(h("span", null, icon("rec"), keys.rec ? "Recording" : "Record"), () => { keys.rec = !keys.rec; keys.checkpointed = false; if (keys.rec && !app.engine.playing) app.play(); app.render(); },
      { class: `xs rec ${keys.rec ? "on" : ""}`, title: "Record what you play into the clip that is playing on this track, or into a new 4 bar clip" }),
    select(String(keys.quant), [["0", "Free"], ["0.25", "1/16"], ["0.5", "1/8"], ["1", "1/4"]], (v) => { keys.quant = Number(v); }, "xs"),
    button(icon("x"), () => toggleKeys(), { class: "xs ghost", title: "Hide the keyboard" }));
  return h("section", { class: "kb-dock" }, head, viz.keysRiver ? river : null, kb);
}
