import { app } from "./app.ts";
import { button, h, icon, knob, select, toast } from "./dom.ts";
import type { Clip, Mark, NoteFix, Track } from "../core/project.ts";
import { beatOf, dropTake, fadeAt, follows, paintComp, partsOf, pieces, planOf, sourceAt, stash, takeIndex, tidyMarks, useTake } from "../core/clip-audio.ts";
import { barLen, flatTime, timeMap } from "../core/time.ts";
import { dbToGain, noteName } from "../core/util.ts";
import { inScale, SCALE_LABEL, SCALES } from "../core/scales.ts";
import { detect, nearest, notesOf, plan, type Sung } from "../core/pitch.ts";
import { onsets } from "../core/onsets.ts";
import { drawWave } from "./wave.ts";
import { safeHue } from "./theme.ts";
import { ROOTS } from "./editor.ts";

const sec = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);
type Heard = { track: ReturnType<typeof detect>; notes: Sung[] };
let heard = new Map<string, Heard>(), hits = new Map<string, number[]>();
let mode: "move" | "warp" | "notes" = "move", grid = 0.5;
let chosen: { s: string; a: number } | null = null; // the note picked in the Notes view

// Recorded audio: the waveform, its takes, and what is done to it. The file itself never changes.
// Move slides it, Warp pins moments to beats, Notes moves single notes.
export function audioEditor(t: Track, clip: Clip): HTMLElement {
  const a = clip.audio!, p = app.project, buf = app.samples.get(a.s), hue = safeHue(clip.color);
  const cv = h("canvas", { class: `wave-main mode-${mode}` }), box = h("div", { class: "wave-box" }, cv);
  const apply = (render = true) => { stash(a); app.changed({ audio: true, render }); };
  const live = (label: string, value: number, min: number, max: number, set: (v: number) => void, o: Partial<Parameters<typeof knob>[0]> = {}) => {
    let started = false, timer = 0;
    return knob({ label, value, min, max, ...o, onInput: (v) => { if (!started) { app.checkpoint(); started = true; } set(v); draw(); clearTimeout(timer); timer = window.setTimeout(() => { started = false; apply(false); }, 220); } });
  };
  // The clip is shown the way its first block on the timeline plays it.
  const spot = t.lane.find((x) => x.clip === clip.id), base = spot ? spot.start - (spot.off ?? 0) : 0, time = spot ? timeMap(p) : flatTime(p.bpm), BAR = barLen(p.sig);
  const zero = time.sec(base), at = (b: number) => time.sec(base + b) - zero, len = () => at(clip.len);
  const key = p.key ?? { root: 0, scale: "chromatic" };
  // Warp and Notes work on one take. Move shows the finished mix of takes.
  const shown = () => (mode === "move" ? a : { ...a, comp: undefined });
  const flip = (s: number, b = buf) => (a.reverse && b ? b.duration - s : s);
  const dark = () => a.tune || mode === "notes";
  const X = (b: number) => (b / clip.len) * box.clientWidth, B = (x: number) => (x / box.clientWidth) * clip.len;
  const src = (b: number) => planOf({ ...a, comp: undefined }, 0, clip.len, base, time).raw(b);
  // The beat where a second of the source sounds, for the take being edited.
  const where = (s: number) => (follows(a) ? beatOf(a, s) : time.beat(zero + s - a.off) - base);

  const info = heard.get(a.s);
  const range = () => {
    const all = info!.notes.filter((n) => { const b = where(flip((n.a + n.b) / 2)); return b > 0 && b < clip.len; }).map((n) => n.mid + (fixOf(n)?.st ?? 0));
    const m = all.length ? all : [48, 72], mid = (Math.min(...m) + Math.max(...m)) / 2, half = Math.max(6, (Math.max(...m) - Math.min(...m)) / 2 + 3);
    return [mid - half, mid + half];
  };
  const fixOf = (n: Sung) => a.fix?.find((f) => Math.abs(f.a - n.a) < 0.02);
  const Y = (m: number, [lo, hi]: number[]) => box.clientHeight - 10 - ((m - lo) / (hi - lo)) * (box.clientHeight - 20);
  const R = info ? range() : [48, 72]; // stays put while a note is dragged
  const draw = () => {
    const w = box.clientWidth, hh = box.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !hh) return;
    cv.width = w * dpr; cv.height = hh * dpr;
    const g = cv.getContext("2d")!, css = getComputedStyle(document.documentElement), text = css.getPropertyValue("--text"), accent = css.getPropertyValue("--accent");
    g.scale(dpr, dpr);
    g.fillStyle = text;
    for (let b = 0; b <= clip.len; b++) { g.globalAlpha = Math.abs(b / BAR - Math.round(b / BAR)) > 1e-6 ? 0.06 : 0.16; g.fillRect(X(b), 0, 1, hh); }
    g.globalAlpha = 1;
    if (!buf) { g.fillStyle = css.getPropertyValue("--muted"); g.fillText("This audio is missing from this device.", 16, 24); return; }
    // Behind the pitch lines the waveform steps back.
    const total = len();
    for (const pc of pieces(shown(), clip.len, base, time)) {
      const b = app.samples.get(pc.part.audio.s), s0 = at(pc.from), s1 = at(pc.to);
      if (!b) continue;
      g.fillStyle = `hsl(${(hue + (mode === "move" && a.comp ? pc.part.take * 47 : 0)) % 360} 78% 66%)`;
      g.globalAlpha = dark() ? 0.34 : 1;
      drawWave(g, b, flip(pc.s0, b), flip(pc.s1, b), X(pc.from), 6, X(pc.to) - X(pc.from), hh - 12, dbToGain(a.gain), (k) => fadeAt(a, s0 + k * (s1 - s0), total));
      if (mode === "move" && a.comp && pc.from === pc.part.from) { g.globalAlpha = 0.9; g.fillStyle = text; g.font = `10px ${css.getPropertyValue("--font")}`; if (pc.from) g.fillRect(X(pc.from), 0, 1, hh); g.fillText(a.takes![pc.part.take].name, X(pc.from) + 5, 13); }
    }
    g.globalAlpha = 1;
    if (dark() && info) pitches(g, css, w);
    if (mode === "warp") {
      g.fillStyle = text; g.globalAlpha = 0.5;
      for (const s of hits.get(a.s) ?? []) { const x = X(where(flip(s))); if (x >= 0 && x <= w) { g.beginPath(); g.moveTo(x - 4, hh); g.lineTo(x + 4, hh); g.lineTo(x, hh - 7); g.fill(); } }
      g.globalAlpha = 1; g.fillStyle = accent;
      for (const m of a.marks ?? []) { const x = X(m.b); g.fillRect(x - 0.75, 0, 1.5, hh); g.beginPath(); g.roundRect(x - 5, 0, 10, 13, 3); g.fill(); }
    }
  };
  // The sung or played pitch, over the notes of the key. Thin line: as recorded. Thick line: as it will sound.
  const pitches = (g: CanvasRenderingContext2D, css: CSSStyleDeclaration, w: number) => {
    const tr = info!.track, r = R, midi = (hz: number) => 69 + 12 * Math.log2(hz / 440), text = css.getPropertyValue("--text"), hop = tr.hop;
    g.font = `10px ${css.getPropertyValue("--font")}`;
    let above = Infinity;
    for (let m = Math.ceil(r[0]); m <= r[1]; m++) if (inScale(m, key.root, key.scale)) { const y = Y(m, r); g.fillStyle = text; g.globalAlpha = 0.12; g.fillRect(0, y, w, 1); if (above - y < 11) continue; above = y; g.globalAlpha = 0.7; g.fillText(noteName(m), 4, y - 2); }
    const fix = plan(tr, a.tune ? { ...a.tune, ...key } : undefined, a.fix);
    if (mode === "notes") for (const n of info!.notes) {
      const e = [X(where(flip(n.a))), X(where(flip(n.b)))].sort((x, y) => x - y), f = fixOf(n), on = chosen?.s === a.s && Math.abs(chosen.a - n.a) < 0.02;
      if (e[1] < 0 || e[0] > w) continue;
      const mid = n.mid + (f ? f.st : fix[Math.round((n.a + n.b) / 2 / hop)] ?? 0), high = Math.max(8, Math.min(22, box.clientHeight / (r[1] - r[0])));
      g.fillStyle = f ? css.getPropertyValue("--accent") : `hsl(${hue} 70% 60%)`; g.globalAlpha = on ? 0.75 : 0.38;
      g.beginPath(); g.roundRect(e[0], Y(mid, r) - high / 2, Math.max(3, e[1] - e[0] - 1), high, 5); g.fill();
      if (on) { g.globalAlpha = 1; g.strokeStyle = text; g.lineWidth = 1.5; g.stroke(); }
    }
    const line = (after: boolean) => {
      g.beginPath();
      let last = 0;
      for (let x = 0; x < w; x++) {
        const i = Math.round(flip(src(B(x))) / hop), hz = tr.f0[i];
        if (!hz) { last = 0; continue; }
        const y = Y(midi(hz) + (after ? fix[i] : 0), r);
        last && Math.abs(Math.log2(hz / last)) < 0.2 ? g.lineTo(x, y) : g.moveTo(x, y);
        last = hz;
      }
      g.stroke();
    };
    g.lineJoin = g.lineCap = "round";
    g.strokeStyle = text; g.globalAlpha = 0.55; g.lineWidth = 1.25; line(false);
    if (a.tune || a.fix?.length) { g.strokeStyle = css.getPropertyValue("--accent"); g.globalAlpha = 1; g.lineWidth = 2.5; line(true); }
    g.globalAlpha = 1;
  };

  // ---------- warp ----------
  // Before the first marker, pin what is heard now, so nothing moves until you drag.
  const pin = () => {
    if (a.marks?.length) return;
    const raw = planOf({ ...a, comp: undefined }, 0, clip.len, base, time).raw, cuts = follows(a) ? [] : time.bends(base, base + clip.len).map((b) => b - base);
    const marks = [0, ...cuts, clip.len].map((b) => ({ b, s: raw(b) }));
    if (!follows(a)) { a.warp = "stretch"; a.bpm = Math.round(time.bpm(base) * 100) / 100; }
    a.marks = tidyMarks(marks);
  };
  const tighten = (amount: number) => {
    if (!buf) return;
    const list = learnHits().map((s) => flip(s)).map((s) => ({ s, b: where(s) })).filter((m) => m.b > -0.05 && m.b < clip.len - 0.02).sort((x, y) => x.b - y.b);
    if (list.length < 2) { toast("No clear notes or hits to line up in this audio"); return; }
    app.checkpoint();
    delete a.marks;
    pin();
    // Each hit goes to its nearest line. Where two want the same one, the closer hit gets it.
    const best = new Map<number, Mark & { d: number }>();
    for (const m of list) { const to = Math.max(0, Math.round(m.b / grid) * grid), d = Math.abs(to - m.b); if ((best.get(to)?.d ?? Infinity) > d) best.set(to, { b: m.b + (to - m.b) * amount, s: m.s, d }); }
    const made = [...best.values()].map(({ b, s }) => ({ b, s })), ends = a.marks!.filter((m) => made.every((k) => Math.abs(k.b - m.b) > 0.2 && (k.b - m.b) * (k.s - m.s) > 0));
    a.marks = tidyMarks([...made, ...ends]);
    apply();
    toast(`Lined up ${made.length} hits`);
  };
  const learnHits = () => { let l = hits.get(a.s); if (!l && buf) { l = onsets(buf.getChannelData(0), buf.sampleRate); hits = new Map([[a.s, l]]); } return l ?? []; };
  if (mode === "warp") learnHits();
  const learn = () => {
    if (!dark() || !buf || heard.has(a.s)) return;
    const x = buf.getChannelData(0);
    setTimeout(() => { if (heard.has(a.s)) return; const track = detect(x, buf.sampleRate); heard = new Map([...heard].slice(-3)).set(a.s, { track, notes: notesOf(track) }); app.render(); }, 30);
  };
  learn();

  cv.addEventListener("contextmenu", (e) => { if (mode !== "move") e.preventDefault(); });
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    const r0 = cv.getBoundingClientRect(), px = (ev: PointerEvent) => ev.clientX - r0.left, x0 = px(e), up = (f: () => void) => { cv.onpointerup = cv.onpointercancel = () => { cv.onpointermove = cv.onpointerup = cv.onpointercancel = null; f(); }; };
    if (mode === "warp") {
      let i = (a.marks ?? []).findIndex((m) => Math.abs(X(m.b) - x0) < 7);
      if (i >= 0 && (e.button === 2 || e.altKey)) { app.checkpoint(); a.marks!.splice(i, 1); if (!a.marks!.length) delete a.marks; apply(); return; }
      if (e.button) return;
      app.checkpoint();
      if (i < 0) {
        pin();
        // Land on a hit when one is close.
        const hit = learnHits().map((s) => where(flip(s))).find((b) => Math.abs(X(b) - x0) < 9), b = hit ?? Math.max(0, B(x0)), m = { b, s: sourceAt(a, b) };
        a.marks = tidyMarks([...a.marks!.filter((k) => Math.abs(k.b - b) > 0.02), m]);
        i = a.marks.indexOf(m);
        if (i < 0) { draw(); return; }
      }
      const list = a.marks!, m = list[i];
      draw();
      cv.onpointermove = (ev) => {
        const free = B(px(ev)), want = ev.shiftKey ? free : Math.round(free / 0.25) * 0.25;
        if (Math.abs(px(ev) - x0) < 3) return;
        m.b = Math.min(list[i + 1] ? list[i + 1].b - 0.03 : clip.len, Math.max(list[i - 1] ? list[i - 1].b + 0.03 : 0, want));
        draw();
      };
      up(() => apply());
      return;
    }
    if (mode === "notes") {
      if (!info) return;
      const r = R, y0 = e.clientY - r0.top, per = (r[1] - r[0]) / (box.clientHeight - 20), n = info.notes.find((k) => { const q = [X(where(flip(k.a))), X(where(flip(k.b)))].sort((x, y) => x - y); return x0 >= q[0] && x0 <= q[1]; });
      chosen = n ? { s: a.s, a: n.a } : null;
      if (!n) { app.render(); return; }
      if (e.button === 2 || e.altKey) { app.checkpoint(); dropFix(n); apply(); return; }
      const was = fixOf(n)?.st ?? 0, held = n.mid + was;
      let f: NoteFix | undefined, moved = false;
      cv.onpointermove = (ev) => {
        const up = (y0 - (ev.clientY - r0.top)) * per;
        if (!moved) { if (Math.abs(ev.clientY - r0.top - y0) < 4) return; moved = true; app.checkpoint(); f = setFix(n, {}); }
        const want = held + up;
        f!.st = (ev.shiftKey ? want : nearest(want, key.root, key.scale)) - n.mid;
        draw();
      };
      up(() => { if (moved) apply(); else app.render(); });
      draw();
      return;
    }
    // Drag the waveform to slip the audio inside the clip.
    const o0 = a.off, m0 = a.marks?.map((m) => m.s), k = (src(clip.len) - src(0)) / box.clientWidth;
    let moved = false;
    cv.onpointermove = (ev) => {
      if (!moved) { if (Math.abs(px(ev) - x0) < 3) return; moved = true; app.checkpoint(); }
      const d = Math.min(buf ? buf.duration - 0.05 - o0 : 1e9, -(px(ev) - x0) * k);
      a.off = o0 + d;
      a.marks?.forEach((m, i) => { m.s = m0![i] + d; });
      draw();
    };
    up(() => { if (moved) apply(false); });
  });

  // ---------- notes ----------
  const setFix = (n: Sung, v: Partial<NoteFix>) => {
    let f = fixOf(n);
    if (!f) { f = { a: n.a, b: n.b, st: 0, flat: 0 }; (a.fix ??= []).push(f); a.fix.sort((x, y) => x.a - y.a); }
    return Object.assign(f, v);
  };
  const dropFix = (n: Sung) => { const f = fixOf(n); if (f) a.fix = a.fix!.filter((x) => x !== f); if (!a.fix?.length) delete a.fix; };
  const inView = () => (info?.notes ?? []).filter((n) => { const b = where(flip((n.a + n.b) / 2)); return b > 0 && b < clip.len; });
  const picked = chosen?.s === a.s ? info?.notes.find((n) => Math.abs(n.a - chosen!.a) < 0.02) : undefined;
  const noteTools = () => h("section", null, h("div", { class: "glabel" }, "Notes"),
    !info ? h("p", { class: "muted sm" }, "Listening for notes...") : h("div", { class: "row gap" },
      button("Move all onto the key", () => { app.checkpoint(); for (const n of inView()) setFix(n, { st: nearest(n.mid, key.root, key.scale) - n.mid, flat: Math.max(0.3, fixOf(n)?.flat ?? 0) }); apply(); }, { class: "sm", title: "Center every note on the nearest note of the key" }),
      a.fix?.length ? button("Reset", () => { app.checkpoint(); delete a.fix; apply(); }, { class: "sm ghost", title: "Back to how it was recorded" }) : null),
    picked ? h("div", { class: "krow" }, h("strong", null, noteName(Math.round(picked.mid + (fixOf(picked)?.st ?? 0)))),
      live("Move", fixOf(picked)?.st ?? 0, -12, 12, (v) => { setFix(picked, { st: v }); }, { bipolar: true, def: 0, fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(2)}` }),
      live("Straighten", fixOf(picked)?.flat ?? 0, 0, 1, (v) => { setFix(picked, { flat: v }); }, { def: 0, fmt: (v) => `${Math.round(v * 100)}%` }),
      fixOf(picked) ? button("Reset note", () => { app.checkpoint(); dropFix(picked); apply(); }, { class: "sm ghost" }) : null)
      : h("p", { class: "muted sm" }, "Drag a note up or down. It lands on the key; hold Shift to place it freely. For one voice or instrument, not chords."));
  const warpTools = () => h("section", null, h("div", { class: "glabel" }, "Warp markers"),
    h("div", { class: "row gap" }, h("label", null, "To the nearest ", select(String(grid), [["1", "1/4"], ["0.5", "1/8"], ["0.25", "1/16"]], (v) => { grid = Number(v); }, "xs")),
      button("Tighten the timing", () => tighten(1), { class: "sm", title: "Find each note or hit and pull it onto the beat" }), button("Halfway", () => tighten(0.5), { class: "sm ghost", title: "Tighten, but keep some of the feel" }),
      a.marks?.length ? button("Clear", () => { app.checkpoint(); a.off = sourceAt(a, 0); delete a.marks; apply(); }, { class: "sm ghost", title: "Remove every marker" }) : null),
    h("p", { class: "muted sm" }, "Click the waveform to pin a moment, then drag the marker to a beat. Hold Shift to move freely, right-click to remove."));

  // ---------- takes ----------
  const takes = a.takes ?? [];
  const rows = () => {
    const w = box.clientWidth, me = takeIndex(a), parts = partsOf(a, clip.len);
    return takes.map((k, i) => {
      const c = h("canvas", { width: Math.max(1, w), height: 34 }), lane = h("div", { class: "comp-lane", title: "Drag across the part you want to hear from this take" }, c);
      for (const q of parts) if (q.take === i) lane.append(h("i", { style: `left:${(q.from / clip.len) * 100}%;width:${((q.to - q.from) / clip.len) * 100}%` }));
      const g = c.getContext("2d")!;
      requestAnimationFrame(() => { g.fillStyle = getComputedStyle(c).color; for (const pc of pieces({ ...a, comp: undefined, ...(i === me ? {} : { s: k.s, off: k.off, marks: k.marks }) }, clip.len, base, time)) { const b = app.samples.get(k.s); if (b) drawWave(g, b, flip(pc.s0, b), flip(pc.s1, b), X(pc.from), 2, X(pc.to) - X(pc.from), 30); } });
      lane.addEventListener("pointerdown", (e) => {
        lane.setPointerCapture(e.pointerId);
        const r = lane.getBoundingClientRect(), beat = (ev: PointerEvent, f: (v: number) => number) => { const b = Math.min(clip.len, Math.max(0, ((ev.clientX - r.left) / r.width) * clip.len)); return ev.shiftKey ? b : Math.min(clip.len, f(b * 4) / 4); };
        const from = beat(e, Math.round), mark = h("b"), x0 = e.clientX;
        let to = from, moved = false;
        lane.onpointermove = (ev) => {
          if (!moved && Math.abs(ev.clientX - x0) < 4) return;
          if (!moved) { moved = true; lane.append(mark); }
          to = beat(ev, Math.round);
          mark.style.left = `${(Math.min(from, to) / clip.len) * 100}%`; mark.style.width = `${(Math.abs(to - from) / clip.len) * 100}%`;
        };
        lane.onpointerup = () => {
          lane.onpointermove = lane.onpointerup = null;
          // A click gives this take the part under the pointer.
          const b = beat(e, (v) => v), q = parts.find((x) => b >= x.from && b < x.to), [f, u] = moved ? [Math.min(from, to), Math.max(from, to)] : [q?.from ?? 0, q?.to ?? clip.len];
          if (u - f < 0.01 || (!moved && q?.take === i)) { mark.remove(); return; }
          app.checkpoint();
          paintComp(a, clip.len, f, u, i);
          if (a.comp?.length === 1) { const only = a.comp[0].take; delete a.comp; useTake(a, only); }
          apply();
        };
      });
      return h("div", { class: `comp-row ${i === me ? "on" : ""}` },
        h("div", { class: "comp-name" }, h("button", { title: `Play all of ${k.name}, and edit it`, onclick: () => { app.checkpoint(); delete a.comp; useTake(a, i); apply(); }, "aria-pressed": String(i === me && !a.comp) }, k.name),
          a.comp && i !== me ? button(icon("pencil"), () => { app.checkpoint(); useTake(a, i); apply(); }, { class: "xs ghost", title: `Show ${k.name} in Warp and Notes` }) : null,
          button(icon("x"), () => { app.checkpoint(); dropTake(a, i); apply(); }, { class: "xs ghost", title: `Remove ${k.name}` })), lane);
    });
  };

  const side = h("div", { class: "audio-side" },
    mode === "warp" ? warpTools() : mode === "notes" ? noteTools() : null,
    h("section", null, h("div", { class: "glabel" }, "Level and fades"), h("div", { class: "krow" },
      live("Gain", a.gain, -24, 24, (v) => { a.gain = v; }, { bipolar: true, def: 0, fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}` }),
      live("Fade in", a.fadeIn, 0, Math.min(8, len()), (v) => { a.fadeIn = v; }, { fmt: sec, def: 0.005 }),
      live("Fade out", a.fadeOut, 0, Math.min(8, len()), (v) => { a.fadeOut = v; }, { fmt: sec, def: 0.01 }))),
    h("section", null, h("div", { class: "glabel" }, "Vocal tuning"),
      h("div", { class: "row gap" },
        button(h("span", null, icon("tuner"), a.tune ? "On" : "Off"), () => { app.checkpoint(); a.tune = a.tune ? undefined : { amount: 0.7, speed: 0.35 }; apply(); }, { class: `sm ${a.tune ? "on" : ""}`, title: "Pull a single voice or instrument toward the key. Not for chords or full mixes" }),
        a.tune ? h("span", { class: "row" }, select(String(key.root), ROOTS.map((r, i) => [String(i), r] as [string, string]), (v) => { app.checkpoint(); p.key = { ...key, root: Number(v) }; apply(); }, "xs"),
          select(key.scale, Object.keys(SCALES).map((k) => [k, SCALE_LABEL[k]] as [string, string]), (v) => { app.checkpoint(); p.key = { ...key, scale: v }; apply(); }, "xs")) : h("span", { class: "muted sm" }, "Gentle correction toward the key of the song.")),
      a.tune ? h("div", { class: "krow" },
        live("Amount", a.tune.amount, 0, 1, (v) => { a.tune!.amount = v; }, { fmt: (v) => `${Math.round(v * 100)}%`, def: 0.7 }),
        live("Speed", 1 - a.tune.speed, 0, 1, (v) => { a.tune!.speed = Math.round((1 - v) * 100) / 100; }, { fmt: (v) => (v > 0.95 ? "Hard" : v > 0.6 ? "Fast" : v > 0.3 ? "Natural" : "Slow"), def: 0.65 })) : null),
    h("section", null, h("div", { class: "glabel" }, "Time and pitch"),
      h("div", { class: "row gap" },
        select(a.warp, [["stretch", "Follow the tempo"], ["repitch", "Follow like tape"], ["off", "Keep its own speed"]], (v) => { app.checkpoint(); a.warp = v; if (v !== "off") a.bpm ??= Math.round(time.bpm(base) * 100) / 100; apply(); }),
        a.warp === "off" || a.marks?.length ? null : h("label", null, "Recorded at ", h("input", { type: "number", class: "num-in", min: 30, max: 300, step: 0.1, value: (a.bpm ?? p.bpm).toFixed(1), "aria-label": "Original tempo", onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); if (v >= 30 && v <= 300) { app.checkpoint(); a.bpm = v; apply(); } } }), " BPM"),
        buf ? button("Fit to the clip", () => { app.checkpoint(); delete a.marks; const s = buf.duration - Math.max(0, a.off); a.warp = "stretch"; a.bpm = Math.min(300, Math.max(30, (clip.len * 60) / s)); apply(); }, { class: "sm ghost", title: `Stretch the audio so it lasts exactly ${clip.len} beats` }) : null),
      h("div", { class: "krow" },
        live("Transpose", a.semis ?? 0, -12, 12, (v) => { a.semis = v || undefined; }, { step: 1, bipolar: true, def: 0, fmt: (v) => `${v > 0 ? "+" : ""}${v}` }),
        button(h("span", null, icon("undo"), "Reverse"), () => { app.checkpoint(); a.reverse = !a.reverse || undefined; apply(); }, { class: `sm ${a.reverse ? "on" : ""}` }))));
  const comp = h("div", { class: "comp", role: "group", "aria-label": "Takes" });
  const el = h("div", { class: "editor audio-ed" },
    h("div", { class: "toolbar" }, icon("wave"),
      h("input", { class: "name-in", value: clip.name, "aria-label": "Clip name", onchange: (e: Event) => { app.checkpoint(); clip.name = (e.target as HTMLInputElement).value; app.changed(); } }),
      h("span", { class: "muted sm" }, buf ? `${sec(buf.duration)}, ${buf.numberOfChannels > 1 ? "stereo" : "mono"}, ${(buf.sampleRate / 1000).toFixed(1)} kHz` : "Missing"),
      app.clips.working ? h("span", { class: "working" }, "Working on the audio...") : null,
      h("div", { class: "seg" }, ...([["move", "Move", "Slide the audio inside the clip"], ["warp", "Warp", "Pin moments of the recording to beats"], ["notes", "Notes", "Move single notes up and down"]] as const).map(([m, l, tip]) => button(l, () => { mode = m; app.render(); }, { class: `sm ${mode === m ? "on" : ""}`, title: tip }))),
      mode !== "move" && takes.length > 1 ? h("span", { class: "muted sm" }, `Editing ${takes[takeIndex(a)]?.name ?? ""}`) : null,
      h("span", { class: "grow" })),
    h("div", { class: "audio-body" }, h("div", { class: "wave-col" }, box, comp), side));
  const paint = () => { draw(); if (takes.length > 1 && box.clientWidth) comp.replaceChildren(...rows()); };
  const head = h("div", { class: "playhead" });
  box.append(head);
  const obs = new ResizeObserver(paint);
  requestAnimationFrame(() => obs.observe(box));
  const tick = () => {
    if (!el.isConnected) { obs.disconnect(); return; }
    requestAnimationFrame(tick);
    const b = app.engine.beat, pl = app.engine.mode === "arrange" ? t.lane.find((x) => x.clip === clip.id && b >= x.start && b < x.start + x.len) : null;
    head.style.display = pl ? "block" : "none";
    if (pl) head.style.transform = `translateX(${(((b - pl.start + (pl.off ?? 0)) % clip.len) / clip.len) * box.clientWidth}px)`;
  };
  requestAnimationFrame(tick);
  return el;
}
