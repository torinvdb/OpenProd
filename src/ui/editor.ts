import { app } from "./app.ts";
import { button, download, h, icon, select, toast } from "./dom.ts";
import { padName, clipOf, type Clip, type Note, type Track } from "../core/project.ts";
import { noteName } from "../core/util.ts";
import { CHORDS, SCALES, SCALE_LABEL, chordOn, inScale, stepInKey } from "../core/scales.ts";
import { writeSmf } from "../io/smf.ts";
import { audioEditor } from "./audioEditor.ts";
import { editArea, focusArea } from "./actions.ts";
import { popMenu } from "./menu.ts";
import { barAt, barLen } from "../core/time.ts";
import { safeHue } from "./theme.ts";

const KEYS = 52, VEL_H = 60, TOP = 18;
// How the note editor is set up. Kept between clips and visits.
const ed = Object.assign({ grid: 0.25, row: 15, px: 0, tool: "draw" as "draw" | "select", snapKey: false, chord: "", strength: 1 }, (() => { try { return JSON.parse(localStorage.getItem("openprod-roll") ?? "{}"); } catch { return {}; } })());
const keep = () => localStorage.setItem("openprod-roll", JSON.stringify(ed));
export const ROOTS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

const chosen = new Set<Note>();
let board: Note[] = [];
let lastLen = 0.25;
let scroll = { clip: "", x: 0, y: -1 };

export function clipEditor(): HTMLElement {
  const t = app.track;
  const clip = t && app.selClip ? clipOf(t, app.selClip) : null;
  if (!t || !clip) return h("div", { class: "empty col" }, icon("piano"), h("strong", null, "No clip selected"),
    h("span", null, app.view === "arrange" ? "Click a block on the timeline to edit it, or double-click an empty spot to make one." : "Click a clip to edit it, or an empty slot to make one."));
  return clip.audio ? audioEditor(t, clip) : roll(t, clip);
}

function roll(t: Track, clip: Clip): HTMLElement {
  const drums = t.instrument.type === "drums", hue = safeHue(clip.color);
  const lo = drums ? 36 : 12, hi = drums ? 51 : 108, rows = hi - lo + 1, ROW = drums ? Math.max(ed.row, 17) : ed.row;
  const key = app.project.key ?? { root: 0, scale: "chromatic" }, keyed = !drums && key.scale !== "chromatic";
  for (const n of chosen) if (!clip.notes.includes(n)) chosen.delete(n);

  const cv = h("canvas", { class: "roll" }), vel = h("canvas", { class: "vel" }), space = h("div", { class: "roll-space" }), wrap = h("div", { class: "roll-wrap", tabIndex: 0, "aria-label": `Notes in ${clip.name}` }, cv, space);
  // Bars in the clip count from its start, in the signature of the place it plays.
  const sig = app.engine.mode === "arrange" ? barAt(app.project, t.lane.find((pl) => pl.clip === clip.id)?.start ?? 0).sig : app.project.sig, BAR = barLen(sig), UNIT = 4 / sig[1];
  const ppb = () => Math.max(ed.px, (wrap.clientWidth - KEYS - 2) / clip.len);
  const X = (b: number) => KEYS + b * ppb() - wrap.scrollLeft, Y = (p: number) => TOP + (drums ? p - lo : hi - p) * ROW - wrap.scrollTop;
  const beatAt = (x: number) => (x - KEYS + wrap.scrollLeft) / ppb(), pitchAt = (y: number) => { const r = Math.floor((y - TOP + wrap.scrollTop) / ROW); return Math.min(hi, Math.max(lo, drums ? lo + r : hi - r)); };
  const css = getComputedStyle(document.documentElement), color = (n: string) => css.getPropertyValue(n).trim();
  let boxed: [number, number, number, number] | null = null, hover = -1;

  const size = () => { space.style.width = `${KEYS + clip.len * ppb()}px`; space.style.height = `${TOP + rows * ROW}px`; };
  const fit = (c: HTMLCanvasElement, w: number, hh: number) => {
    const dpr = devicePixelRatio || 1;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(hh * dpr)) { c.width = Math.round(w * dpr); c.height = Math.round(hh * dpr); }
    c.style.width = `${w}px`; c.style.height = `${hh}px`;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    return g;
  };
  const lines = (g: CanvasRenderingContext2D, y0: number, y1: number) => {
    const z = ppb(), step = ed.grid * z < 7 ? (z < 7 ? BAR : UNIT) : ed.grid;
    for (let i = 0, b = 0; b <= clip.len + 1e-6; b = ++i * step) {
      const x = X(b);
      if (x < KEYS - 1) continue;
      if (x > wrap.clientWidth) break;
      const bar = Math.abs(b / BAR - Math.round(b / BAR)) < 1e-6, beat = Math.abs(b / UNIT - Math.round(b / UNIT)) < 1e-6;
      g.fillStyle = color("--text"); g.globalAlpha = bar ? 0.22 : beat ? 0.1 : 0.045;
      g.fillRect(Math.round(x), y0, 1, y1 - y0);
    }
    g.globalAlpha = 1;
  };
  const draw = () => {
    const w = wrap.clientWidth, hh = wrap.clientHeight;
    if (!w || !hh) return;
    const g = fit(cv, w, hh);
    g.clearRect(0, 0, w, hh); g.fillStyle = color("--bg0"); g.fillRect(0, 0, w, hh);
    for (let p = lo; p <= hi; p++) {
      const y = Y(p);
      if (y > hh || y < TOP - ROW) continue;
      const black = [1, 3, 6, 8, 10].includes(p % 12), out = keyed && !inScale(p, key.root, key.scale), root = keyed && p % 12 === key.root;
      g.fillStyle = root ? color("--accent") : color("--text");
      g.globalAlpha = root ? 0.1 : keyed ? (out ? 0 : 0.05) : drums ? (p % 2 ? 0.02 : 0.05) : black ? 0.015 : 0.05;
      g.fillRect(KEYS, y, w, ROW - 1);
      g.globalAlpha = 1;
    }
    lines(g, TOP, hh);
    // Notes
    for (const n of clip.notes) {
      const x = X(n.t), y = Y(n.p), nw = Math.max(4, n.d * ppb() - 1.5);
      if (x + nw < KEYS || x > w || y > hh || y < TOP - ROW) continue;
      const on = chosen.has(n);
      g.fillStyle = `hsl(${hue} ${on ? 95 : 72}% ${on ? 82 : 46 + n.v * 24}%)`;
      g.beginPath(); g.roundRect(x + 0.5, y + 0.5, nw, ROW - 2, Math.min(4, ROW / 4)); g.fill();
      if (on) { g.strokeStyle = color("--text"); g.lineWidth = 1.5; g.stroke(); }
      if (!drums && nw > 30 && ROW > 12) { g.fillStyle = "#0a0d10"; g.font = `600 ${Math.min(10.5, ROW - 4)}px ${color("--font")}`; g.fillText(noteName(n.p), x + 5, y + ROW - 4.5); }
    }
    if (boxed) { const [a, b, c, d] = boxed; g.fillStyle = color("--accent"); g.globalAlpha = 0.14; g.fillRect(a, b, c - a, d - b); g.globalAlpha = 1; g.strokeStyle = color("--accent"); g.lineWidth = 1; g.strokeRect(a + 0.5, b + 0.5, c - a, d - b); }
    // Keys
    for (let p = lo; p <= hi; p++) {
      const y = Y(p);
      if (y > hh || y < TOP - ROW) continue;
      const black = [1, 3, 6, 8, 10].includes(p % 12);
      g.fillStyle = drums ? color("--bg2") : black ? "#15181d" : "#dfe3e6";
      g.fillRect(0, y, KEYS - 3, ROW - 1);
      if (p === hover) { g.fillStyle = `hsl(${hue} 80% 60% / .55)`; g.fillRect(0, y, KEYS - 3, ROW - 1); }
      const label = t.instrument.type === "drums" ? padName(t.instrument.params.pads[p - 36]?.name ?? "") : p % 12 === 0 || p === hover ? noteName(p) : "";
      if (label) { g.fillStyle = drums ? color("--muted") : black ? "#e8ecef" : "#333a42"; g.font = `${Math.min(10.5, ROW - 3)}px ${color("--font")}`; g.fillText(label.slice(0, 8), 5, y + ROW - 4); }
    }
    // Bar numbers
    g.clearRect(0, 0, w, TOP); g.fillStyle = color("--bg2"); g.fillRect(0, 0, w, TOP);
    g.fillStyle = color("--muted"); g.font = `10.5px ${color("--mono")}`;
    const every = ppb() * BAR < 36 ? 4 : 1, step = ppb() * UNIT > 60 ? UNIT : BAR * every;
    for (let i = 0; i * step < clip.len; i++) { const b = i * step, x = X(b), n = Math.floor(b / BAR + 1e-6), k = Math.round((b - n * BAR) / UNIT); if (x >= KEYS - 2 && x < w) g.fillText(k ? `${n + 1}.${k + 1}` : String(n + 1), x + 4, 13); }
    drawVel();
  };
  const drawVel = () => {
    const w = wrap.clientWidth, g = fit(vel, w, VEL_H);
    g.clearRect(0, 0, w, VEL_H);
    lines(g, 0, VEL_H);
    g.fillStyle = color("--muted"); g.font = `10.5px ${color("--font")}`; g.fillText("Velocity", 5, 14);
    for (const n of clip.notes) {
      const x = X(n.t), y = VEL_H - 5 - n.v * (VEL_H - 12);
      if (x < KEYS - 3 || x > w) continue;
      g.fillStyle = `hsl(${hue} ${chosen.has(n) ? 95 : 72}% ${chosen.has(n) ? 82 : 62}%)`;
      g.fillRect(x, y, 2, VEL_H - y); g.beginPath(); g.arc(x + 1, y, 4, 0, 7); g.fill();
    }
  };

  const snap = (b: number, free: boolean, f = Math.round) => (free ? b : f(b / ed.grid + 1e-6) * ed.grid);
  const fitKey = (p: number) => { if (!ed.snapKey || !keyed) return p; for (let d = 0; d < 7; d++) { if (inScale(p - d, key.root, key.scale)) return p - d; if (inScale(p + d, key.root, key.scale)) return p + d; } return p; };
  const at = (e: PointerEvent | MouseEvent) => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  const hit = (x: number, y: number) => {
    const p = pitchAt(y), b = beatAt(x), n = [...clip.notes].reverse().find((n) => n.p === p && b >= n.t && b < n.t + Math.max(n.d, 5 / ppb()));
    return { p, b, n, edge: !!n && !drums && x > X(n.t + n.d) - Math.min(8, n.d * ppb() * 0.3) };
  };
  const hear = (p: number, v = 0.8, d = 0.2) => app.engine.audition(t.id, p, v, d);
  const begin = () => app.checkpoint(clip);
  const end = () => { clip.notes.sort((a, b) => a.t - b.t || a.p - b.p); draw(); app.changed({ render: false }); };
  const drop = (list: Iterable<Note>) => { const gone = new Set(list); clip.notes = clip.notes.filter((n) => !gone.has(n)); for (const n of gone) chosen.delete(n); };

  cv.addEventListener("contextmenu", (e) => e.preventDefault());
  cv.addEventListener("dblclick", (e) => { const { n } = hit(...at(e)); if (n && !drums) { begin(); drop([n]); end(); } });
  cv.addEventListener("pointerdown", (e) => {
    focusArea("roll");
    wrap.focus({ preventScroll: true });
    const [x, y] = at(e);
    if (y < TOP) return;
    const { p, b, n, edge } = hit(x, y);
    if (x < KEYS) { hear(p, 0.8, 0.3); return; }
    if (n && (e.button === 2 || e.altKey || (drums && ed.tool === "draw"))) { begin(); drop([n]); end(); return; }
    if (e.button) return;
    cv.setPointerCapture(e.pointerId);
    const done = (f: (ev: PointerEvent) => void, up: () => void) => { cv.onpointermove = f; cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = idle; cv.onpointerup = null; up(); }; };
    // Select by dragging a box.
    if (!n && (ed.tool === "select" || e.shiftKey)) {
      const was = e.shiftKey ? new Set(chosen) : new Set<Note>();
      chosen.clear(); for (const k of was) chosen.add(k);
      done((ev) => {
        const [x2, y2] = at(ev);
        boxed = [Math.max(KEYS, Math.min(x, x2)), Math.min(y, y2), Math.max(x, x2), Math.max(y, y2)];
        chosen.clear(); for (const k of was) chosen.add(k);
        for (const k of clip.notes) if (X(k.t) < boxed[2] && X(k.t + k.d) > boxed[0] && Y(k.p) < boxed[3] && Y(k.p) + ROW > boxed[1]) chosen.add(k);
        draw();
      }, () => { boxed = null; draw(); });
      draw();
      return;
    }
    begin();
    // Draw a note, or a chord. Keep dragging to make it longer.
    if (!n) {
      const base = fitKey(p), start = Math.max(0, snap(b, false, Math.floor));
      if (start >= clip.len) return;
      const made = (ed.chord && !drums ? chordOn(base, ed.chord, app.project.key ?? { root: 0, scale: "major" }) : [base]).filter((q) => q <= hi).map((q) => ({ t: start, d: drums ? ed.grid : Math.min(lastLen, clip.len - start), p: q, v: 0.8 }));
      clip.notes.push(...made);
      chosen.clear(); for (const m of made) { chosen.add(m); hear(m.p); }
      done((ev) => { const [x2] = at(ev); if (drums || Math.abs(x2 - x) < 5) return; const d = Math.min(clip.len - start, Math.max(ev.shiftKey ? 0.05 : ed.grid, snap(beatAt(x2) - start, ev.shiftKey, Math.ceil))); for (const m of made) m.d = d; lastLen = d; draw(); }, end);
      draw();
      return;
    }
    if (e.shiftKey) chosen.has(n) ? chosen.delete(n) : chosen.add(n);
    else if (!chosen.has(n)) { chosen.clear(); chosen.add(n); }
    hear(n.p, n.v);
    const set = [...chosen].map((k) => ({ n: k, ...k }));
    const minT = Math.min(...set.map((s) => s.t)), maxP = Math.max(...set.map((s) => s.p)), minP = Math.min(...set.map((s) => s.p));
    let said = n.p;
    done((ev) => {
      const [x2, y2] = at(ev), free = ev.shiftKey, db = (x2 - x) / ppb();
      if (Math.abs(x2 - x) < 3 && Math.abs(y2 - y) < 3) return;
      if (edge) { for (const s of set) s.n.d = Math.min(clip.len - s.t, Math.max(free ? 0.03 : ed.grid / 2, snap(s.t + s.d + db, free) - s.t)); lastLen = n.d; }
      else {
        const shift = Math.max(-minT, snap(n === set[0].n ? set[0].t + db : (set.find((s) => s.n === n)?.t ?? 0) + db, free) - (set.find((s) => s.n === n)?.t ?? 0));
        const dp = Math.min(hi - maxP, Math.max(lo - minP, pitchAt(y2) - p));
        for (const s of set) { s.n.t = Math.min(clip.len - 0.03, s.t + shift); s.n.p = fitKey(s.p + dp); }
        if (n.p !== said) { said = n.p; hear(said, 0.7, 0.15); }
      }
      draw();
    }, end);
    draw();
  });
  const idle = (e: PointerEvent) => {
    const [x, y] = at(e), q = hit(x, y);
    cv.style.cursor = x < KEYS ? "pointer" : q.n ? (q.edge ? "ew-resize" : "grab") : ed.tool === "draw" ? "crosshair" : "default";
    if (q.p !== hover) { hover = q.p; draw(); }
  };
  cv.onpointermove = idle;
  cv.addEventListener("pointerleave", () => { hover = -1; draw(); });

  vel.addEventListener("pointerdown", (e) => {
    focusArea("roll");
    vel.setPointerCapture(e.pointerId);
    begin();
    const put = (ev: PointerEvent) => {
      const r = vel.getBoundingClientRect(), x = ev.clientX - r.left, v = Math.min(1, Math.max(0.05, 1 - (ev.clientY - r.top - 7) / (VEL_H - 12)));
      const near = clip.notes.filter((n) => Math.abs(X(n.t) - x) < 7), some = near.filter((n) => chosen.has(n));
      for (const n of some.length ? some : near) n.v = Math.round(v * 100) / 100;
      draw();
    };
    put(e);
    vel.onpointermove = put;
    vel.onpointerup = () => { vel.onpointermove = null; end(); };
  });

  // ---------- commands ----------
  const some = () => (chosen.size ? [...chosen] : clip.notes);
  const change = (f: (n: Note) => void) => { begin(); some().forEach(f); end(); };
  const move = (dp: number, db: number) => { if (!chosen.size) return; change((n) => { n.p = Math.min(hi, Math.max(lo, dp && Math.abs(dp) === 1 && ed.snapKey && keyed ? stepInKey(n.p, key.root, key.scale, dp as 1) : n.p + dp)); n.t = Math.min(clip.len - 0.03, Math.max(0, n.t + db)); }); const f = [...chosen][0]; if (dp && f) hear(f.p, 0.7, 0.15); };
  const copy = () => { if (!chosen.size) return; const a = Math.min(...[...chosen].map((n) => n.t)); board = [...chosen].map((n) => ({ ...n, t: n.t - a })); };
  const place = (list: Note[], t0: number) => { begin(); chosen.clear(); for (const n of list) if (t0 + n.t < clip.len) { const c = { ...n, t: t0 + n.t }; clip.notes.push(c); chosen.add(c); } end(); };
  const headBeat = () => { const p = pos(); return p === null ? 0 : p; };
  const pos = (): number | null => {
    const eng = app.engine;
    if (eng.mode === "arrange") { const b = eng.beat, pl = t.lane.find((x) => x.clip === clip.id && b >= x.start && b < x.start + x.len); return pl ? (b - pl.start + (pl.off ?? 0)) % clip.len : null; }
    const st = eng.slots.get(t.id);
    return eng.playing && st && st.playing === t.slots.indexOf(clip) && st.playing >= 0 ? (((eng.beat - st.startBeat) % clip.len) + clip.len) % clip.len : null;
  };
  const el = h("div", { class: "editor" });
  editArea("roll", {
    copy, cut: () => { copy(); if (chosen.size) { begin(); drop([...chosen]); end(); } }, delete: () => { if (chosen.size) { begin(); drop([...chosen]); end(); } },
    paste: () => { if (board.length) place(board, snap(headBeat(), false, Math.floor)); else toast("Copy some notes first"); },
    all: () => { for (const n of clip.notes) chosen.add(n); draw(); }, none: () => { chosen.clear(); draw(); },
    duplicate: () => { if (!chosen.size) return; const l = [...chosen], a = Math.min(...l.map((n) => n.t)), b = Math.max(...l.map((n) => n.t + n.d)), span = Math.ceil((b - a) / ed.grid - 1e-6) * ed.grid; place(l.map((n) => ({ ...n, t: n.t - a })), a + span); },
  }, el);
  wrap.addEventListener("keydown", (e) => {
    const m = { ArrowUp: [e.shiftKey ? 12 : 1, 0], ArrowDown: [e.shiftKey ? -12 : -1, 0], ArrowLeft: [0, -ed.grid], ArrowRight: [0, ed.grid] }[e.key];
    if (m && chosen.size && !e.ctrlKey && !e.metaKey) { e.preventDefault(); e.stopPropagation(); move(m[0], m[1]); }
  });
  wrap.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const x = e.clientX - wrap.getBoundingClientRect().left, b = beatAt(x);
    if (e.shiftKey) ed.row = Math.min(28, Math.max(9, ed.row - Math.sign(e.deltaY || e.deltaX)));
    else ed.px = Math.min(400, ppb() * (e.deltaY < 0 ? 1.2 : 0.83));
    keep(); size(); wrap.scrollLeft = b * ppb() - (x - KEYS); draw();
  }, { passive: false });
  wrap.addEventListener("scroll", () => { scroll = { clip: clip.id, x: wrap.scrollLeft, y: wrap.scrollTop }; draw(); });

  const edit = (f: (c: Clip) => void) => { app.checkpoint(); f(clip); app.changed(); };
  const setLen = (len: number) => edit((c) => {
    for (const pl of t.lane) if (pl.clip === c.id && pl.len === c.len) pl.len = len;
    c.len = len;
  });
  const quantize = () => change((n) => { n.t = Math.min(clip.len - 0.03, n.t + (Math.round(n.t / ed.grid) * ed.grid - n.t) * ed.strength); });
  const lens = [...new Set([1, 2, BAR, 2 * BAR, 4 * BAR, 8 * BAR, 16 * BAR])].sort((a, b) => a - b).map(String);
  if (!lens.includes(String(clip.len))) lens.push(String(clip.len));
  const toolBtn = (tool: "draw" | "select", ic: "pencil" | "pointer", title: string) => button(icon(ic), () => { ed.tool = tool; keep(); app.render(); }, { class: `sm ${ed.tool === tool ? "on" : ""}`, title });
  const setKey = (k: Partial<typeof key>) => { app.checkpoint(); app.project.key = { root: key.root, scale: key.scale === "chromatic" && k.root !== undefined ? "minor" : key.scale, ...k }; app.changed({ audio: true }); };
  const toolbar = h("div", { class: "toolbar" },
    h("div", { class: "seg" }, toolBtn("draw", "pencil", drums ? "Draw: click to add or remove hits" : "Draw: click to add, drag to set the length"), toolBtn("select", "pointer", "Select: drag a box around notes")),
    h("input", { class: "name-in", value: clip.name, "aria-label": "Clip name", onchange: (e: Event) => edit((c) => { c.name = (e.target as HTMLInputElement).value; }) }),
    h("label", null, "Length ", select(String(clip.len), lens.map((v) => [v, Math.abs(Number(v) / BAR - Math.round(Number(v) / BAR)) < 1e-6 ? `${Math.round(Number(v) / BAR)} bar${Number(v) > BAR ? "s" : ""}` : `${Number(v)} beat${v === "1" ? "" : "s"}`] as [string, string]), (v) => setLen(Number(v)))),
    h("label", null, "Grid ", select(String(ed.grid), [["1", "1/4"], ["0.5", "1/8"], ["0.25", "1/16"], ["0.125", "1/32"], ["0.3333333333", "1/8T"], ["0.1666666667", "1/16T"]], (v) => { ed.grid = Number(v); keep(); draw(); })),
    drums ? null : h("div", { class: "key-tools" },
      h("label", { title: "The key of the song. Its notes are shaded" }, "Key ", select(String(key.root), ROOTS.map((r, i) => [String(i), r] as [string, string]), (v) => setKey({ root: Number(v) }), "xs"),
        select(key.scale, Object.keys(SCALES).map((k) => [k, SCALE_LABEL[k]] as [string, string]), (v) => setKey({ scale: v }), "xs")),
      button("Stay in key", () => { ed.snapKey = !ed.snapKey; if (ed.snapKey && !keyed) setKey({ scale: "minor" }); else app.render(); keep(); }, { class: `sm ${ed.snapKey && keyed ? "on" : ""}`, title: "Notes you draw or move land on the key" }),
      h("label", { title: "Draw a whole chord with one click" }, "Chord ", select(ed.chord, [["", "Off"], ...CHORDS.map(([id, l]) => [id, l] as [string, string])], (v) => { ed.chord = v; ed.tool = "draw"; keep(); app.render(); }, "xs"))),
    button("Quantize", quantize, { class: "sm", title: "Move notes to the grid. Works on the selection, or on all notes" }),
    button(h("span", null, "More", icon("down")), (e) => {
      const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
      popMenu(r.left, r.bottom + 4, [
        { label: "Quantize halfway", run: () => { ed.strength = 0.5; quantize(); ed.strength = 1; } },
        { label: "Humanize", hint: "timing and velocity", run: () => change((n) => { n.t = Math.max(0, n.t + (Math.random() - 0.5) * 0.05); n.v = Math.min(1, Math.max(0.1, n.v + (Math.random() - 0.5) * 0.16)); }) },
        !drums && { label: "Legato", hint: "fill the gaps", run: () => { const at = [...new Set(clip.notes.map((n) => n.t))].sort((a, b) => a - b); change((n) => { n.d = (at.find((x) => x > n.t + 1e-6) ?? clip.len) - n.t; }); } },
        !drums && { label: "Octave up", hint: "Shift+\u2191", run: () => change((n) => { n.p = Math.min(hi, n.p + 12); }) },
        !drums && { label: "Octave down", hint: "Shift+\u2193", run: () => change((n) => { n.p = Math.max(lo, n.p - 12); }) },
        !drums && keyed && { label: "Move onto the key", run: () => change((n) => { let d = 0; while (!inScale(n.p + d, key.root, key.scale)) d = d > 0 ? -d : 1 - d; n.p += d; }) },
        { label: "Reverse", run: () => change((n) => { n.t = Math.max(0, clip.len - n.t - n.d); }) },
        { label: "Double the clip", hint: "repeat its notes", run: () => { const l = clip.len; app.checkpoint(); clip.notes.push(...clip.notes.map((n) => ({ ...n, t: n.t + l }))); clip.len *= 2; app.changed(); } },
        "line",
        { label: "Export as MIDI", run: () => download(`${clip.name}.mid`, writeSmf({ ppq: 480, bpm: app.project.bpm, sig: app.project.sig, tracks: [{ name: clip.name, notes: clip.notes }] }), "audio/midi") },
        { label: "Clear all notes", bad: true, run: () => { begin(); drop(clip.notes); end(); } },
      ]);
    }, { class: "sm ghost", title: "More ways to change the notes" }),
    h("span", { class: "grow" }),
    h("div", { class: "zoomer" }, button("-", () => { ed.px = Math.max(0, ppb() * 0.75); keep(); size(); draw(); }, { class: "xs ghost", title: "Zoom out" }), button("Fit", () => { ed.px = 0; keep(); size(); draw(); }, { class: "xs ghost", title: "Show the whole clip" }), button("+", () => { ed.px = Math.min(400, ppb() * 1.33); keep(); size(); draw(); }, { class: "xs ghost", title: "Zoom in (Ctrl + scroll)" })));

  const head = h("div", { class: "playhead" });
  el.append(toolbar, h("div", { class: "roll-box" }, wrap, head), h("div", { class: "vel-wrap" }, vel));
  let ready = false;
  const obs = new ResizeObserver(() => {
    size();
    if (!ready && wrap.clientHeight) {
      ready = true;
      if (scroll.clip === clip.id && scroll.y >= 0) { wrap.scrollLeft = scroll.x; wrap.scrollTop = scroll.y; }
      else if (!drums) {
        // Center on the notes, or on middle C.
        const ps = clip.notes.map((n) => n.p), mid = ps.length ? (Math.min(...ps) + Math.max(...ps)) / 2 : 60;
        wrap.scrollTop = Math.max(0, (hi - mid) * ROW - wrap.clientHeight / 2 + ROW);
      }
    }
    draw();
  });
  requestAnimationFrame(() => obs.observe(wrap));
  const tick = () => {
    if (!el.isConnected) { obs.disconnect(); return; }
    const b = pos(), x = b === null ? -1 : X(b);
    head.style.display = x >= KEYS ? "block" : "none";
    head.style.transform = `translateX(${x}px)`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  return el;
}
