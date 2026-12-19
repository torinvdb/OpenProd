import { app } from "./app.ts";
import { button, download, h, select } from "./dom.ts";
import type { Clip, Note, Track } from "../core/project.ts";
import { noteName } from "../core/util.ts";
import { writeSmf } from "../io/smf.ts";

const ROW = 14, KEYS = 44, VEL_H = 56;
let grid = 0.25;

export function clipEditor(): HTMLElement {
  const t = app.track;
  const clip = t?.slots.find((c) => c?.id === app.selClip) ?? null;
  if (!t || !clip) return h("div", { class: "empty" }, "Select a clip, or click an empty slot to make one. Double-click a clip to launch it.");
  const drums = t.instrument.type === "drums";
  const lo = drums ? 36 : 24, hi = drums ? 51 : 96;
  const rows = hi - lo + 1;

  const canvas = h("canvas", { class: "roll" }) as HTMLCanvasElement;
  const vel = h("canvas", { class: "vel" }) as HTMLCanvasElement;
  const wrap = h("div", { class: "roll-wrap" }, canvas);
  let sel: Note | null = null;

  const pxPerBeat = () => (canvas.clientWidth - KEYS) / clip.len;
  // Drum lanes read top-down from the kick; pitched lanes put high notes on top.
  const rowY = (p: number) => (drums ? p - lo : hi - p) * ROW;
  const pitchAt = (y: number) => (drums ? lo + Math.floor(y / ROW) : hi - Math.floor(y / ROW));

  const draw = () => {
    const dpr = devicePixelRatio || 1;
    const w = canvas.clientWidth, hgt = rows * ROW;
    canvas.width = w * dpr; canvas.height = hgt * dpr; canvas.style.height = `${hgt}px`;
    const g = canvas.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    const css = getComputedStyle(document.body);
    const c = (n: string) => css.getPropertyValue(n).trim();
    g.fillStyle = c("--bg2"); g.fillRect(0, 0, w, hgt);
    for (let p = lo; p <= hi; p++) {
      const y = rowY(p);
      const black = [1, 3, 6, 8, 10].includes(p % 12);
      if (!drums && black) { g.fillStyle = c("--bg1"); g.fillRect(KEYS, y, w, ROW); }
      g.fillStyle = drums ? c("--bg3") : black ? "#1b1d22" : "#d8dadf";
      g.fillRect(0, y, KEYS - 2, ROW - 1);
      g.fillStyle = drums || black ? c("--muted") : "#202228";
      g.font = "10px ui-monospace, monospace";
      const label = drums ? (t.instrument.type === "drums" ? t.instrument.params.pads[p - 36]?.name ?? "" : "") : p % 12 === 0 ? noteName(p) : "";
      g.fillText(label, 4, y + ROW - 4);
      g.fillStyle = c("--line"); g.fillRect(KEYS, y + ROW - 1, w, 1);
    }
    const ppb = pxPerBeat();
    for (let b = 0; b <= clip.len; b += grid) {
      const x = KEYS + b * ppb;
      g.fillStyle = b % 4 === 0 ? c("--line2") : b % 1 === 0 ? c("--line") : "rgba(255,255,255,0.03)";
      g.fillRect(x, 0, 1, hgt);
    }
    for (const n of clip.notes) {
      const x = KEYS + n.t * ppb, y = rowY(n.p);
      g.fillStyle = n === sel ? "#fff" : `hsl(${clip.color} 70% ${45 + n.v * 25}%)`;
      g.fillRect(x + 1, y + 1, Math.max(3, n.d * ppb - 2), ROW - 3);
    }
    drawVel();
  };

  const drawVel = () => {
    const dpr = devicePixelRatio || 1;
    const w = vel.clientWidth;
    vel.width = w * dpr; vel.height = VEL_H * dpr;
    const g = vel.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, VEL_H);
    const ppb = pxPerBeat();
    for (const n of clip.notes) {
      const x = KEYS + n.t * ppb;
      g.fillStyle = n === sel ? "#fff" : `hsl(${clip.color} 70% 60%)`;
      g.fillRect(x, VEL_H - n.v * (VEL_H - 4), 3, n.v * (VEL_H - 4));
    }
  };

  const hit = (x: number, y: number) => {
    const ppb = pxPerBeat();
    const p = pitchAt(y);
    const beat = (x - KEYS) / ppb;
    const n = clip.notes.find((n) => n.p === p && beat >= n.t && beat < n.t + n.d);
    const edge = n ? x > KEYS + (n.t + n.d) * ppb - 6 : false;
    return { p, beat, n, edge };
  };

  let drag: { mode: "move" | "size"; n: Note; dx: number; ox: number; op: number; od: number } | null = null;
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());
  canvas.addEventListener("pointerdown", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const { p, beat, n, edge } = hit(x, y);
    if (x < KEYS) { app.engine.audition(t.id, p, 0.8, 0.3); return; }
    if (n && (e.button === 2 || e.altKey || drums)) {
      app.checkpoint();
      clip.notes.splice(clip.notes.indexOf(n), 1);
      sel = null; draw(); app.changed({ render: false });
      return;
    }
    if (e.button === 2) return;
    app.checkpoint();
    let note = n;
    if (!note) {
      note = { t: Math.floor(beat / grid) * grid, d: drums ? grid : grid, p, v: 0.8 };
      clip.notes.push(note);
      app.engine.audition(t.id, p, 0.8, 0.2);
    }
    sel = note;
    canvas.setPointerCapture(e.pointerId);
    drag = { mode: edge ? "size" : "move", n: note, dx: x, ox: note.t, op: note.p, od: note.d };
    draw();
  });
  canvas.addEventListener("pointermove", (e) => {
    const r = canvas.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    if (!drag) { const hh = hit(x, y); canvas.style.cursor = hh.n && hh.edge ? "ew-resize" : hh.n ? "move" : "crosshair"; return; }
    const ppb = pxPerBeat();
    const db = Math.round((x - drag.dx) / ppb / grid) * grid;
    if (drag.mode === "size") drag.n.d = Math.max(grid, drag.od + db);
    else {
      drag.n.t = Math.min(clip.len - grid, Math.max(0, drag.ox + db));
      const np = Math.min(hi, Math.max(lo, pitchAt(y)));
      if (np !== drag.n.p && !drums) { drag.n.p = np; app.engine.audition(t.id, np, 0.7, 0.15); }
    }
    draw();
  });
  canvas.addEventListener("pointerup", () => { if (drag) { drag = null; clip.notes.sort((a, b) => a.t - b.t); app.changed({ render: false }); } });

  vel.addEventListener("pointerdown", (e) => {
    vel.setPointerCapture(e.pointerId);
    app.checkpoint();
    const setv = (ev: PointerEvent) => {
      const r = vel.getBoundingClientRect();
      const beat = (ev.clientX - r.left - KEYS) / pxPerBeat();
      const v = Math.min(1, Math.max(0.05, 1 - (ev.clientY - r.top) / VEL_H));
      for (const n of clip.notes) if (Math.abs(n.t - beat) < grid / 2) n.v = v;
      drawVel();
    };
    setv(e);
    const move = (ev: PointerEvent) => setv(ev);
    vel.addEventListener("pointermove", move);
    vel.addEventListener("pointerup", () => { vel.removeEventListener("pointermove", move); app.changed({ render: false }); draw(); }, { once: true });
  });

  const keys = (e: KeyboardEvent) => {
    if (!sel || (e.target as HTMLElement).closest("input, textarea, [contenteditable]")) return;
    if (e.key === "Delete" || e.key === "Backspace") { app.checkpoint(); clip.notes.splice(clip.notes.indexOf(sel), 1); sel = null; draw(); app.changed({ render: false }); e.preventDefault(); }
  };
  document.addEventListener("keydown", keys);
  let scrolled = false;
  const obs = new ResizeObserver(() => {
    draw();
    if (scrolled || drums) return;
    scrolled = true;
    // Scroll to the notes, or to middle C.
    const top = clip.notes.length ? Math.max(...clip.notes.map((n) => n.p)) + 4 : 72;
    wrap.scrollTop = Math.max(0, rowY(Math.min(hi, top)));
  });
  requestAnimationFrame(() => obs.observe(canvas));

  const edit = (f: (c: Clip) => void) => { app.checkpoint(); f(clip); draw(); app.changed(); };
  const toolbar = h("div", { class: "toolbar" },
    h("input", { class: "name-in", value: clip.name, onchange: (e: Event) => edit((c) => { c.name = (e.target as HTMLInputElement).value; }) }),
    h("label", null, "Length ", select(String(clip.len), ["1", "2", "4", "8", "16", "32", "64"].map((v) => [v, `${Number(v) / 4 >= 1 ? `${Number(v) / 4} bar${Number(v) > 4 ? "s" : ""}` : `${v} beat${v === "1" ? "" : "s"}`}`] as [string, string]), (v) => edit((c) => { c.len = Number(v); }))),
    h("label", null, "Grid ", select(String(grid), [["1", "1/4"], ["0.5", "1/8"], ["0.25", "1/16"], ["0.125", "1/32"], ["0.3333333333", "1/8T"], ["0.1666666667", "1/16T"]], (v) => { grid = Number(v); draw(); })),
    button("Quantize", () => edit((c) => { for (const n of c.notes) n.t = Math.round(n.t / grid) * grid; }), { class: "sm" }),
    !drums && button("-12", () => edit((c) => { for (const n of c.notes) n.p -= 12; }), { class: "sm", title: "Octave down" }),
    !drums && button("-1", () => edit((c) => { for (const n of c.notes) n.p -= 1; }), { class: "sm", title: "Semitone down" }),
    !drums && button("+1", () => edit((c) => { for (const n of c.notes) n.p += 1; }), { class: "sm", title: "Semitone up" }),
    !drums && button("+12", () => edit((c) => { for (const n of c.notes) n.p += 12; }), { class: "sm", title: "Octave up" }),
    button("x2", () => edit((c) => { c.notes.push(...c.notes.map((n) => ({ ...n, t: n.t + c.len }))); c.len *= 2; }), { class: "sm", title: "Duplicate the clip's content" }),
    button("Clear", () => edit((c) => { c.notes = []; }), { class: "sm" }),
    button("MIDI file", () => download(`${clip.name}.mid`, writeSmf({ ppq: 480, bpm: app.project.bpm, tracks: [{ name: clip.name, notes: clip.notes }] }), "audio/midi"), { class: "sm", title: "Export this clip as a .mid file" }),
    h("span", { class: "muted sm hint" }, drums ? "Click to add or remove hits" : "Click to draw, drag to move, drag the end to resize, right-click to delete"),
  );

  const el = h("div", { class: "editor" }, toolbar, wrap, h("div", { class: "vel-wrap" }, vel));
  // Playhead
  const head = h("div", { class: "playhead" });
  wrap.appendChild(head);
  const tick = () => {
    if (!el.isConnected) { obs.disconnect(); document.removeEventListener("keydown", keys); return; }
    const st = app.engine.slots.get(t.id);
    const si = t.slots.indexOf(clip);
    if (app.engine.playing && st && st.playing === si && app.engine.mode === "session") {
      const pos = ((app.engine.beat - st.startBeat) % clip.len + clip.len) % clip.len;
      head.style.display = "block";
      head.style.transform = `translateX(${KEYS + pos * pxPerBeat()}px)`;
    } else head.style.display = "none";
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return el;
}

export function trackIsEditable(t: Track | undefined) { return !!t && t.code === undefined; }
