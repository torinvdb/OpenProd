import { safeHue } from "./theme.ts";
import { whoIsOn } from "./together.ts";
import { app } from "./app.ts";
import { button, h, icon, select } from "./dom.ts";
import { addTrack, trackKind } from "./session.ts";
import { clipOf, newClip, uid, unroll, type AutoLane, type AutoTarget, type Clip, type Placement, type Track } from "../core/project.ts";
import { autoSpec, targetsFor, tidy } from "../core/automation.ts";
import { fadeAt, pieces } from "../core/clip-audio.ts";
import { barAt, barLen, ceilBar, flatTime, floorBar, roundBar, timeMap } from "../core/time.ts";
import { barGrid, barNumbers, barStep, plainBars, rulerMenu, tempoHead, tempoLane } from "./tempo.ts";
import { dbToGain } from "../core/util.ts";
import { carve, makeUnique, split, sweep } from "./lanes.ts";
import { drawWave } from "./wave.ts";
import { ask, popMenu } from "./menu.ts";
import { editArea, keyOf, showKey } from "./actions.ts";
import { layout } from "./layout.ts";
import { importAudio, rec } from "./recording.ts";

let fitted = -1; // the opened song that was last zoomed to fit
export const view = { zoom: 24, snap: Number(localStorage.getItem("openprod-snap") ?? 1), follow: true }; // px per beat, beats
const SNAPS: [string, string][] = [["4", "Bar"], ["1", "Beat"], ["0.5", "1/8"], ["0.25", "1/16"], ["0", "Off"]];
const showAuto = new Set<string>();
const autoTarget = new Map<string, AutoTarget>();
export const picked = new Set<Placement>();
let board: { track: number; from: string; start: number; pl: Placement; clip: Clip }[] = [];

const snapTo = (b: number, free = false, f = Math.round) => free || !view.snap ? Math.round(b * 96) / 96
  : view.snap === 4 ? (f === Math.floor ? floorBar : f === Math.ceil ? ceilBar : roundBar)(app.project, b) : f(b / view.snap) * view.snap;
let tempoOpen: boolean | null = null; // null: shown when the song has tempo changes
export function toggleTempo() { tempoOpen = !(tempoOpen ?? !!app.project.tempo?.length); app.render(); }
const ownerOf = (pl: Placement) => app.project.tracks.find((t) => t.lane.includes(pl));
const kindOf = (t: Track) => (t.instrument.type === "audio" ? "audio" : t.instrument.type === "drums" ? "drums" : "notes");

export function toggleAutomation(t = app.track) { if (!t) return; showAuto.has(t.id) ? showAuto.delete(t.id) : showAuto.add(t.id); app.render(); }

export function arrangeView(): HTMLElement {
  const p = app.project, eng = app.engine;
  for (const pl of picked) if (!ownerOf(pl)) picked.delete(pl);
  const zoom = view.zoom, beats = Math.max(p.arrangeLen * 4, app.arrangementBeats() + 32, Math.ceil(innerWidth / zoom / 4) * 4), width = beats * zoom;
  const heads = h("div", { class: "lane-heads" }, h("div", { class: `ruler-pad ${p.markers?.length ? "marked" : ""}` },
    button(h("span", null, icon("plus"), "Track"), (e) => trackMenu(e), { class: "xs", title: "Add a track" })));
  const canvas = h("div", { class: "lanes", style: `width:${width}px;--z:${zoom}px;--every:${barStep(zoom)}` });
  if (!plainBars()) { canvas.classList.add("odd"); canvas.append(barGrid(beats, zoom, barStep(zoom))); }
  const showTempo = tempoOpen ?? !!p.tempo?.length;
  if (showTempo) { heads.append(tempoHead(toggleTempo)); canvas.append(tempoLane(width, zoom, (b, free) => snapTo(b, free))); }
  const ruler = rulerEl(beats);
  if (eng.loop) canvas.append(h("div", { class: "loop-tint", style: `left:${eng.loop[0] * zoom}px;width:${(eng.loop[1] - eng.loop[0]) * zoom}px` }));

  const lanes: { t: Track; el: HTMLElement }[] = [];
  for (const t of p.tracks) {
    heads.append(headEl(t));
    const lane = h("div", { class: `lane ${t.id === app.selTrack ? "sel" : ""} ${t.mute ? "muted-lane" : ""}`, style: `--hue:${safeHue(t.hue)}` });
    lanes.push({ t, el: lane });
    for (const pl of t.lane) lane.append(block(t, pl, lanes));
    if (rec.on && rec.track === t.id && !rec.notes) lane.append(liveBlock(t));
    laneEvents(lane, t);
    canvas.append(lane);
    if (showAuto.has(t.id)) {
      const all = targetsFor(t);
      let target = autoTarget.get(t.id) ?? t.auto?.find((l) => l.points.length)?.target ?? "vol";
      if (!all.includes(target)) target = "vol";
      heads.append(h("div", { class: "lane-head auto-head", style: `--hue:${safeHue(t.hue)}` },
        select(target, all.map((k) => [k, autoSpec(k, t).label + (t.auto?.some((l) => l.target === k && l.points.length) ? " *" : "")] as [AutoTarget, string]), (v) => { autoTarget.set(t.id, v); app.render(); }, "xs"),
        button("Clear", () => { const l = t.auto?.find((x) => x.target === target); if (l) { app.checkpoint(); l.points = []; app.changed({ mix: true }); } }, { class: "xs ghost" })));
      canvas.append(autoLane(t, target, width));
    }
  }
  // Below the last track: drop audio here for a new track.
  const more = h("div", { class: "lane-more" }, p.tracks.length ? null : emptyTimeline());
  dropFiles(more, () => undefined);
  canvas.append(more);
  for (const m of p.markers ?? []) canvas.append(h("div", { class: "mark-line", style: `left:${m.beat * zoom}px` }));
  const head = h("div", { class: "playhead" });
  canvas.append(head);

  const scroller = h("div", { class: "arr-scroll" }, ruler, canvas);
  const body = h("div", { class: "arr-body" }, scroller);
  scroller.addEventListener("scroll", () => { heads.scrollTop = scroller.scrollTop; });
  heads.addEventListener("wheel", (e) => { scroller.scrollTop += e.deltaY; }, { passive: true });
  scroller.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const x = e.clientX - scroller.getBoundingClientRect().left;
    zoomBy(e.deltaY < 0 ? 1.15 : 0.87, x);
  }, { passive: false });
  const tick = () => {
    if (!head.isConnected) return;
    const on = eng.mode === "arrange", x = eng.beat * zoom;
    head.style.display = on ? "block" : "none";
    head.style.transform = `translateX(${x}px)`;
    // Turn the page when the playhead reaches the edge.
    if (on && eng.playing && view.follow) { const s = scroller.scrollLeft, w = scroller.clientWidth; if (x > s + w * 0.92 || x < s) scroller.scrollLeft = Math.max(0, x - w * 0.12); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  requestAnimationFrame(() => { heads.scrollTop = scroller.scrollTop; });
  if (fitted !== app.opened && app.arrangementBeats()) requestAnimationFrame(() => {
    if (!scroller.isConnected || fitted === app.opened) return;
    fitted = app.opened;
    fit(1, 24);
    app.render();
  });

  const tools = h("div", { class: "toolbar arr-tools" },
    eng.mode === "session" ? h("div", { class: "note-chip" }, "The clip grid is playing.", button("Play the timeline", () => { app.stop(); eng.mode = "arrange"; app.play(eng.loop?.[0] ?? 0); }, { class: "xs primary" })) : null,
    h("label", { class: "tool-lab", title: "Blocks and points line up to this. Hold Shift to move freely" }, icon("magnet"), "Snap ", select(String(view.snap), SNAPS, (v) => { view.snap = Number(v); localStorage.setItem("openprod-snap", v); app.render(); }, "xs")),
    button(h("span", null, icon("cut"), "Split"), splitPicked, { class: "sm ghost", title: `Split at the playhead (${showKey(keyOf("split"))})` }),
    button(h("span", null, icon("copy"), "Duplicate"), duplicatePicked, { class: "sm ghost", title: `Repeat the selected blocks after themselves (${showKey(keyOf("duplicate"))})` }),
    button(h("span", null, icon("flag"), "Marker"), () => addMarker(floorBar(p, Math.max(0, eng.beat))), { class: "sm ghost", title: "Name this point in the song" }),
    button(h("span", null, icon("metro"), "Tempo"), toggleTempo, { class: `sm ghost ${showTempo ? "on" : ""}`, title: "Show the tempo row, for tempo changes along the song" }),
    button(h("span", null, icon("sliders"), "Automation"), () => toggleAutomation(), { class: `sm ghost ${showAuto.has(app.selTrack) ? "on" : ""}`, title: "Show curves for the selected track" }),
    h("span", { class: "grow" }),
    button("Capture scenes", () => captureScenes(), { class: "sm ghost", title: "Lay out every scene from the clip grid in order, 8 bars each" }),
    button(h("span", null, "Follow"), () => { view.follow = !view.follow; app.render(); }, { class: `sm ghost ${view.follow ? "on" : ""}`, title: "Scroll along while the song plays" }),
    h("div", { class: "zoomer" }, button("-", () => zoomBy(0.75), { class: "xs ghost", title: "Zoom out" }), button("Fit", () => { fit(1, 160); app.render(); }, { class: "xs ghost", title: "Show the whole song" }), button("+", () => zoomBy(1.33), { class: "xs ghost", title: "Zoom in (Ctrl + scroll)" })));
  const root = h("div", { class: `view-arrange lanes-${layout.lanes}` }, tools, h("div", { class: "arr" }, heads, body));
  editArea("arrange", { copy: copyPicked, cut: () => { copyPicked(); deletePicked(); }, paste, all: () => { for (const t of p.tracks) for (const pl of t.lane) picked.add(pl); app.render(); }, delete: deletePicked, duplicate: duplicatePicked, split: splitPicked, none: () => { picked.clear(); app.render(); } }, root);
  return root;
}

// A song that was just opened shows whole, so its shape is clear at once.
const fit = (lo: number, hi: number) => {
  const wide = document.querySelector(".arr-scroll")?.clientWidth;
  if (wide) view.zoom = Math.min(hi, Math.max(lo, (wide - 20) / (app.arrangementBeats() + 4)));
};

function zoomBy(k: number, at?: number) {
  const s = document.querySelector<HTMLElement>(".arr-scroll"), x = at ?? (s?.clientWidth ?? 0) / 2, beat = ((s?.scrollLeft ?? 0) + x) / view.zoom;
  view.zoom = Math.min(160, Math.max(1, view.zoom * k));
  app.render();
  const n = document.querySelector<HTMLElement>(".arr-scroll");
  if (n) n.scrollLeft = beat * view.zoom - x;
}

function emptyTimeline() {
  const card = (ic: Parameters<typeof icon>[0], title: string, text: string, run: () => void) => h("button", { class: "start-card", onclick: run }, icon(ic), h("strong", null, title), h("span", null, text));
  return h("div", { class: "start-cards" }, h("h2", null, "Start with a track"),
    h("div", null, card("mic", "Record a voice or instrument", "Plug in or use the built-in mic.", () => addTrack("audio")),
      card("drums", "Lay down drums", "16 pads, 15 kits.", () => addTrack("drums")),
      card("piano", "Play keys or a synth", "Use a MIDI keyboard or your computer's.", () => addTrack("synth"))),
    h("p", { class: "muted" }, "Or drop audio files anywhere here."));
}

function trackMenu(e: MouseEvent) {
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
  popMenu(r.left, r.bottom + 4, ([["audio", "Audio", "Record or import"], ["synth", "Synth", ""], ["drums", "Drums", ""], ["sampler", "Sampler", ""], ["code", "Code", "Patterns"], ["midi", "MIDI out", "Hardware"]] as const).map(([k, label, hint]) => ({ label, hint, run: () => addTrack(k) })));
}

function rulerEl(beats: number) {
  const zoom = view.zoom, eng = app.engine, p = app.project;
  const ruler = h("div", { class: `ruler ${p.markers?.length ? "marked" : ""}`, style: `width:${beats * zoom}px`, title: "Click to move the playhead, drag to loop, double-click to add a marker, right-click for time signature and tempo" });
  ruler.append(...barNumbers(beats, zoom));
  if (eng.loop) ruler.append(h("div", { class: "loopbar", style: `left:${eng.loop[0] * zoom}px;width:${(eng.loop[1] - eng.loop[0]) * zoom}px` }));
  for (const m of p.markers ?? []) {
    const el = h("button", { class: "marker", style: `left:${m.beat * zoom}px`, title: `${m.name}. Click to jump, right-click for more` }, m.name);
    el.addEventListener("pointerdown", (e) => e.stopPropagation());
    el.addEventListener("click", () => seek(m.beat));
    el.addEventListener("dblclick", (e) => e.stopPropagation());
    el.addEventListener("contextmenu", (e) => { e.preventDefault(); e.stopPropagation(); popMenu(e.clientX, e.clientY, [
      { label: "Rename", run: () => ask("Marker name", m.name, (v) => { app.checkpoint(); m.name = v; app.changed(); }) },
      { label: "Loop this section", run: () => { const next = (p.markers ?? []).map((x) => x.beat).filter((b) => b > m.beat).sort((a, b) => a - b)[0] ?? app.arrangementBeats(); if (next > m.beat) { eng.loop = [m.beat, next]; app.render(); } } },
      { label: "Delete", bad: true, run: () => { app.checkpoint(); p.markers = p.markers!.filter((x) => x !== m); app.changed(); } }]); });
    ruler.append(el);
  }
  const under = (e: MouseEvent) => Math.max(0, (e.clientX - ruler.getBoundingClientRect().left) / zoom);
  ruler.addEventListener("dblclick", (e) => addMarker(floorBar(p, under(e))));
  ruler.addEventListener("contextmenu", (e) => { e.preventDefault(); rulerMenu(e, under(e), addMarker); });
  ruler.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    const r = ruler.getBoundingClientRect(), at = (x: number, f = floorBar) => Math.max(0, f(p, (x - r.left) / zoom));
    const a = at(e.clientX), next = ceilBar(p, a + 0.01), x0 = e.clientX;
    let live: HTMLElement | null = null, end = a;
    ruler.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientX - x0) < 5 && !live) return;
      if (!live) { ruler.querySelector(".loopbar")?.remove(); ruler.append((live = h("div", { class: "loopbar" }))); }
      end = ev.clientX >= x0 ? at(ev.clientX, ceilBar) : at(ev.clientX);
      const lo = Math.min(a, end), hi = Math.max(end, next);
      live.style.left = `${lo * zoom}px`; live.style.width = `${(hi - lo) * zoom}px`;
    };
    ruler.addEventListener("pointermove", move);
    ruler.addEventListener("pointerup", () => {
      ruler.removeEventListener("pointermove", move);
      if (live) { eng.loop = [Math.min(a, end), Math.max(end, next)]; app.render(); }
      else seek(snapTo((x0 - r.left) / zoom, false, Math.floor));
    }, { once: true });
  });
  return ruler;
}

export function seek(beat: number) {
  const eng = app.engine, was = eng.playing;
  if (rec.on) return;
  if (was) app.stop();
  eng.mode = "arrange";
  eng.startBeat = Math.max(0, beat);
  if (was) app.play(eng.startBeat); else app.render();
}

function addMarker(beat: number) {
  const names = ["Intro", "Verse", "Chorus", "Verse 2", "Bridge", "Outro"];
  ask("Name this section", names[app.project.markers?.length ?? 0] ?? "Section", (v) => {
    app.checkpoint();
    app.project.markers = [...(app.project.markers ?? []).filter((m) => m.beat !== beat), { beat, name: v }].sort((a, b) => a.beat - b.beat);
    app.changed();
  });
}

function headEl(t: Track) {
  const el = h("div", { class: `lane-head ${t.id === app.selTrack ? "sel" : ""}`, style: `--hue:${safeHue(t.hue)}`, "data-track": t.id, onclick: () => { app.selTrack = t.id; app.render(); } },
    h("div", { class: "lh-text" }, h("div", { class: "tname", title: "Double-click to rename", ondblclick: () => ask("Track name", t.name, (v) => { app.checkpoint(); t.name = v; app.changed(); }) }, t.name), h("div", { class: "tkind" }, trackKind(t), ...whoIsOn(t.id))),
    h("div", { class: "row" },
      t.instrument.type === "audio" ? h("span", { class: `arm ${t.id === app.selTrack ? "on" : ""}`, title: "Selected audio tracks record when you press Record" }, icon("mic")) : null,
      button("M", (e) => { e.stopPropagation(); t.mute = !t.mute; app.changed({ mix: true }); }, { class: `xs ${t.mute ? "on warn" : ""}`, title: "Mute" }),
      button("S", (e) => { e.stopPropagation(); t.solo = !t.solo; app.changed({ mix: true }); }, { class: `xs ${t.solo ? "on" : ""}`, title: "Solo" }),
      button("A", (e) => { e.stopPropagation(); toggleAutomation(t); }, { class: `xs ${showAuto.has(t.id) ? "on" : ""} ${t.auto?.some((l) => l.points.length) ? "has-auto" : ""}`, title: "Show automation" })));
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); app.selTrack = t.id; popMenu(e.clientX, e.clientY, trackItems(t)); });
  // Drag a track up or down to reorder.
  el.addEventListener("pointerdown", (e) => {
    if (e.button || (e.target as HTMLElement).closest("button")) return;
    const y0 = e.clientY, all = [...el.parentElement!.querySelectorAll<HTMLElement>(".lane-head[data-track]")];
    let to = -1;
    const move = (ev: PointerEvent) => {
      if (Math.abs(ev.clientY - y0) < 6 && to < 0) return;
      el.classList.add("moving");
      to = all.findIndex((x) => { const r = x.getBoundingClientRect(); return ev.clientY < r.top + r.height / 2; });
      if (to < 0) to = all.length;
      all.forEach((x, i) => x.classList.toggle("drop-above", i === to));
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", () => {
      removeEventListener("pointermove", move);
      if (to < 0) return;
      const list = app.project.tracks, i = list.indexOf(t);
      app.checkpoint();
      list.splice(i, 1);
      list.splice(to > i ? to - 1 : to, 0, t);
      app.changed();
    }, { once: true });
  });
  return el;
}

export function trackItems(t: Track) {
  return [
    { label: "Rename", run: () => ask("Track name", t.name, (v) => { app.checkpoint(); t.name = v; app.changed(); }) },
    { label: "Change color", run: () => { app.checkpoint(); t.hue = (t.hue + 40) % 360; for (const c of [...t.slots, ...(t.pool ?? [])]) if (c) c.color = t.hue; app.changed(); } },
    { label: "Duplicate track", run: () => duplicateTrack(t) },
    { label: "Delete track", bad: true, run: () => deleteTrack(t) },
  ];
}

export function duplicateTrack(t: Track) {
  app.checkpoint();
  const c: Track = { ...structuredClone(t), id: uid("t"), name: `${t.name} copy` };
  const ids = new Map<string, string>();
  for (const k of [...c.slots, ...(c.pool ?? [])]) if (k) { const id = uid("c"); ids.set(k.id, id); k.id = id; }
  for (const pl of c.lane) pl.clip = ids.get(pl.clip) ?? pl.clip;
  for (const f of c.fx) { const id = uid("f"); for (const l of c.auto ?? []) l.target = l.target.replace(`fx:${f.id}:`, `fx:${id}:`) as AutoTarget; f.id = id; }
  app.project.tracks.splice(app.project.tracks.indexOf(t) + 1, 0, c);
  app.selTrack = c.id;
  app.changed({ rebuild: true });
  app.compile(c);
}

export function deleteTrack(t: Track) {
  app.checkpoint();
  app.engine.patterns.delete(t.id);
  app.project.tracks = app.project.tracks.filter((x) => x !== t);
  if (app.selTrack === t.id) app.selTrack = app.project.tracks[0]?.id ?? "";
  app.changed({ rebuild: true });
}

function dropFiles(el: HTMLElement, track: () => Track | undefined) {
  el.addEventListener("dragover", (e) => { if (e.dataTransfer?.types.includes("Files")) { e.preventDefault(); el.classList.add("drop"); } });
  el.addEventListener("dragleave", () => el.classList.remove("drop"));
  el.addEventListener("drop", (e) => {
    const files = [...(e.dataTransfer?.files ?? [])].filter((f) => /^audio\/|\.(wav|mp3|flac|aiff?|ogg|m4a)$/i.test(f.type || f.name));
    if (!files.length) return;
    e.preventDefault();
    el.classList.remove("drop");
    void importAudio(files, { track: track(), beat: Math.max(0, snapTo((e.clientX - el.getBoundingClientRect().left) / view.zoom, false, Math.floor)) });
  });
}

function laneEvents(lane: HTMLElement, t: Track) {
  dropFiles(lane, () => t);
  const beatAt = (x: number) => (x - lane.getBoundingClientRect().left) / view.zoom;
  lane.addEventListener("dblclick", (e) => {
    if ((e.target as HTMLElement).closest(".block") || t.code !== undefined) return;
    if (t.instrument.type === "audio") return;
    const start = floorBar(app.project, beatAt(e.clientX)), bar = ceilBar(app.project, start + 0.01) - start, room = Math.min(...t.lane.map((p) => p.start).filter((s) => s > start), start + bar) - start;
    app.checkpoint();
    const clip = newClip("New clip", Math.max(1, Math.min(bar, room)), t.hue), pl = { clip: clip.id, start, len: clip.len };
    (t.pool ??= []).push(clip);
    t.lane.push(pl);
    picked.clear(); picked.add(pl);
    app.selTrack = t.id; app.selClip = clip.id; app.detail = "clip"; layout.editor = true;
    app.changed();
  });
  // Drag across empty space to select.
  lane.addEventListener("pointerdown", (e) => {
    if (e.button || (e.target as HTMLElement).closest(".block")) return;
    const box = lane.parentElement!, r = box.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY;
    let el: HTMLElement | null = null;
    const keep = e.shiftKey ? new Set(picked) : new Set<Placement>();
    const move = (ev: PointerEvent) => {
      if (!el && Math.hypot(ev.clientX - x0, ev.clientY - y0) < 5) return;
      if (!el) box.append((el = h("div", { class: "marquee" })));
      const l = Math.min(x0, ev.clientX) - r.left, tp = Math.min(y0, ev.clientY) - r.top, w = Math.abs(ev.clientX - x0), hh = Math.abs(ev.clientY - y0);
      Object.assign(el.style, { left: `${l}px`, top: `${tp}px`, width: `${w}px`, height: `${hh}px` });
      const m = el.getBoundingClientRect();
      picked.clear(); for (const k of keep) picked.add(k);
      for (const b of box.querySelectorAll<HTMLElement & { pl?: Placement }>(".block")) {
        const q = b.getBoundingClientRect(), hit = q.left < m.right && q.right > m.left && q.top < m.bottom && q.bottom > m.top;
        if (hit && b.pl) picked.add(b.pl);
        b.classList.toggle("sel", !!b.pl && picked.has(b.pl));
      }
    };
    addEventListener("pointermove", move);
    addEventListener("pointerup", () => {
      removeEventListener("pointermove", move);
      if (!el) { picked.clear(); app.selTrack = t.id; if (!app.engine.playing) { app.engine.mode = "arrange"; app.engine.startBeat = Math.max(0, snapTo(beatAt(x0), false, Math.floor)); } }
      app.render();
    }, { once: true });
  });
}

function liveBlock(t: Track) {
  const c = h("canvas"), el = h("div", { class: "block live", style: `left:${rec.start * view.zoom}px;--hue:${safeHue(t.hue)}` }, h("span", null, "Recording"), c);
  const tick = () => {
    if (!el.isConnected || !rec.on) return;
    requestAnimationFrame(tick);
    const past = Math.max(0, app.engine.beat - rec.start), w = past * view.zoom, hh = el.clientHeight - 16;
    el.style.width = `${w}px`;
    if (w < 2 || hh < 4) return;
    c.width = Math.min(4000, w); c.height = hh;
    const g = c.getContext("2d")!, per = 1024 / app.ctx.sampleRate / app.engine.spb, n = past / per, from = rec.peaks.length - n;
    g.fillStyle = `hsl(${safeHue(t.hue)} 80% 75%)`;
    for (let x = 0; x < c.width; x += 2) { const v = rec.peaks[Math.floor(from + (x / c.width) * n)] ?? 0, k = Math.max(1, Math.min(1, v * 1.4) * hh); g.fillRect(x, (hh - k) / 2, 1.4, k); }
  };
  requestAnimationFrame(tick);
  return el;
}

export function paintClip(cv: HTMLCanvasElement, c: Clip, pl: { len: number; off?: number; start?: number }, w: number, hh: number, color: string) {
  const dpr = Math.min(2, devicePixelRatio || 1), cw = Math.min(8000, Math.max(1, w * dpr));
  cv.width = cw; cv.height = Math.max(1, hh * dpr);
  const g = cv.getContext("2d")!, k = cw / pl.len;
  g.fillStyle = color;
  if (c.audio) {
    const a = c.audio, off = pl.off ?? 0, gain = dbToGain(a.gain) * 1.15, time = pl.start === undefined ? flatTime(app.project.bpm) : timeMap(app.project);
    for (let o = Math.floor(off / c.len) * c.len - off; o < pl.len; o += c.len) {
      const s = Math.max(0, o), e = Math.min(pl.len, o + c.len), base = (pl.start ?? 0) + o, t0 = time.sec(base + s - o), len = time.sec(base + e - o) - t0;
      if (e <= s) continue;
      for (const pc of pieces(a, c.len, base, time)) {
        const x0 = Math.max(s, o + pc.from), x1 = Math.min(e, o + pc.to), buf = app.samples.get(pc.part.audio.s);
        if (x1 <= x0 || !buf) continue;
        const at = (x: number) => pc.s0 + ((x - o - pc.from) / (pc.to - pc.from)) * (pc.s1 - pc.s0), flip = (v: number) => (a.reverse ? buf.duration - v : v);
        const s0 = time.sec(base + x0 - o) - t0, s1 = time.sec(base + x1 - o) - t0;
        drawWave(g, buf, flip(at(x0)), flip(at(x1)), x0 * k, 0, (x1 - x0) * k, cv.height, gain, (x) => fadeAt(a, s0 + x * (s1 - s0), len));
        if (pc.part.from > 0 && pc.from === pc.part.from && x0 === o + pc.from) { g.globalAlpha = 0.5; g.fillRect(x0 * k, 0, dpr, cv.height); g.globalAlpha = 1; }
      }
      if (o > 0) { g.globalAlpha = 0.35; g.fillRect(s * k, 0, dpr, cv.height); g.globalAlpha = 1; }
    }
    return;
  }
  const notes = unroll(c, pl as Placement);
  if (!notes.length) return;
  const ps = c.notes.map((n) => n.p), lo = Math.min(...ps), hi = Math.max(...ps), range = Math.max(5, hi - lo), nh = Math.max(1.5 * dpr, Math.min(5 * dpr, cv.height / (range + 1)));
  const mid = (range - (hi - lo)) / 2;
  for (const n of notes) {
    g.globalAlpha = 0.45 + n.v * 0.55;
    g.fillRect(n.t * k, (cv.height - nh) * (1 - (n.p - lo + mid) / range), Math.max(1.5 * dpr, Math.min(n.d, pl.len - n.t) * k - dpr * 0.6), nh);
  }
  g.globalAlpha = 1;
}

type Row = { t: Track; el: HTMLElement };
function block(t: Track, pl: Placement, rows: Row[]) {
  const clip = clipOf(t, pl.clip), hue = safeHue(clip?.color ?? t.hue), a = clip?.audio;
  const cv = h("canvas", { class: "bcanvas" });
  const el = h("div", { class: `block ${picked.has(pl) ? "sel" : ""} ${a ? "audio" : ""}`, style: `left:${pl.start * view.zoom}px;width:${pl.len * view.zoom}px;--hue:${hue}` },
    h("span", { class: "bname" }, clip?.name ?? "Missing clip", a?.takes && a.takes.length > 1 ? h("em", null, `${a.takes.length} takes`) : null, a?.tune ? h("em", null, "tuned") : null), cv,
    h("div", { class: "grip l", title: "Drag to trim the start" }), h("div", { class: "grip", title: "Drag to trim or repeat" })) as HTMLElement & { pl?: Placement };
  el.pl = pl;
  const paint = () => { if (clip && el.isConnected) paintClip(cv, clip, pl, pl.len * view.zoom, cv.clientHeight || 30, getComputedStyle(cv).color); };
  requestAnimationFrame(paint);
  if (a) {
    // Fades: drag the two dots along the top edge.
    const spb = 60 / timeMap(app.project).bpm(pl.start), len = Math.min(pl.len, clip!.len) * spb;
    for (const side of ["fadeIn", "fadeOut"] as const) {
      const dot = h("div", { class: `fade ${side}`, title: side === "fadeIn" ? "Drag to fade in" : "Drag to fade out" });
      const put = () => { const px = (a[side] / spb) * view.zoom; dot.style[side === "fadeIn" ? "left" : "right"] = `${Math.max(2, px - 4)}px`; };
      put();
      dot.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        app.checkpoint();
        const x0 = e.clientX, v0 = a[side], dir = side === "fadeIn" ? 1 : -1;
        dot.setPointerCapture(e.pointerId);
        dot.onpointermove = (ev) => { a[side] = Math.min(len * 0.95, Math.max(0, v0 + (dir * (ev.clientX - x0) / view.zoom) * spb)); put(); paint(); };
        dot.onpointerup = () => { dot.onpointermove = null; app.changed({ audio: true }); };
      });
      el.append(dot);
    }
  }
  el.addEventListener("dblclick", (e) => { e.stopPropagation(); app.detail = "clip"; layout.editor = true; app.render(); });
  el.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    if (!picked.has(pl)) { picked.clear(); picked.add(pl); app.selTrack = t.id; app.selClip = pl.clip; app.render(); }
    const beat = snapTo((e.clientX - el.getBoundingClientRect().left) / view.zoom + pl.start, e.shiftKey);
    const shared = t.lane.filter((x) => x.clip === pl.clip).length > 1 || t.slots.some((c) => c?.id === pl.clip);
    popMenu(e.clientX, e.clientY, [
      { label: "Split here", run: () => { app.checkpoint(); split(t, pl, beat); app.changed({ audio: true }); } },
      { label: "Duplicate", hint: showKey(keyOf("duplicate")), run: duplicatePicked },
      { label: "Copy", hint: showKey(keyOf("copy")), run: copyPicked },
      { label: "Loop this", run: () => { app.engine.loop = [pl.start, pl.start + pl.len]; app.render(); } },
      !!clip && { label: "Rename", run: () => ask("Clip name", clip.name, (v) => { app.checkpoint(); clip.name = v; app.changed(); }) },
      shared && { label: "Edit separately", hint: "own copy", run: () => { app.checkpoint(); app.selClip = makeUnique(t, pl)?.id ?? null; app.changed(); } },
      a ? { label: a.reverse ? "Play forward" : "Reverse", run: () => { app.checkpoint(); a.reverse = !a.reverse; app.changed({ audio: true }); } } : null,
      "line",
      { label: "Delete", hint: showKey(keyOf("delete")), bad: true, run: deletePicked },
    ]);
  });
  el.addEventListener("pointerdown", (e) => {
    if (e.button) return;
    e.stopPropagation();
    if (e.altKey) { app.checkpoint(); t.lane.splice(t.lane.indexOf(pl), 1); sweep(t); app.changed({ audio: true }); return; }
    const grip = (e.target as HTMLElement).closest(".grip"), left = !!grip?.classList.contains("l");
    if (e.shiftKey && picked.has(pl) && !grip) { picked.delete(pl); app.render(); return; }
    if (!picked.has(pl)) { if (!e.shiftKey) picked.clear(); picked.add(pl); }
    for (const b of document.querySelectorAll<HTMLElement & { pl?: Placement }>(".block")) b.classList.toggle("sel", !!b.pl && picked.has(b.pl));
    app.selTrack = t.id; app.selClip = pl.clip;
    const x0 = e.clientX, was = { ...pl };
    const group = grip ? [] : [...picked].map((x) => ({ pl: x, start: x.start, el: [...document.querySelectorAll<HTMLElement & { pl?: Placement }>(".block")].find((b) => b.pl === x)! }));
    const low = Math.min(...group.map((g) => g.start));
    let moved = false, over: Row | null = null;
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const dx = (ev.clientX - x0) / view.zoom;
      if (!moved && Math.abs(ev.clientX - x0) < 4 && !rows.some((r) => r.t !== t && inRow(r, ev.clientY))) return;
      if (!moved) { moved = true; app.checkpoint(); el.classList.add("dragging"); }
      if (left) {
        const s = Math.min(was.start + was.len - 0.125, Math.max(0, snapTo(was.start + dx, ev.shiftKey))), d = s - was.start;
        let off = (was.off ?? 0) + d;
        if (clip && !a) off = ((off % clip.len) + clip.len) % clip.len; // notes repeat, so there is always something earlier
        else if (off < 0) return;
        pl.start = s; pl.len = was.len - d; pl.off = off || undefined;
      } else if (grip) pl.len = Math.max(0.125, snapTo(was.start + was.len + dx, ev.shiftKey) - was.start);
      else {
        const d = Math.max(-low, snapTo(low + dx, ev.shiftKey) - low);
        for (const g of group) { g.pl.start = g.start + d; if (g.el) g.el.style.left = `${g.pl.start * view.zoom}px`; }
        over = rows.find((r) => inRow(r, ev.clientY)) ?? null;
        const ok = over && over.t !== t && group.length === 1 && kindOf(over.t) === kindOf(t) && over.t.code === undefined;
        for (const r of rows) r.el.classList.toggle("drop", !!ok && r === over);
        if (!ok) over = null;
        return;
      }
      el.style.left = `${pl.start * view.zoom}px`; el.style.width = `${pl.len * view.zoom}px`;
      paint();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", () => {
      el.removeEventListener("pointermove", move);
      if (!moved) { app.detail = "clip"; app.render(); return; }
      if (over && clip) moveTo(t, over.t, pl, clip);
      settle(grip ? [pl] : [...picked]);
      app.changed({ audio: true });
    }, { once: true });
  });
  return el;
}
const inRow = (r: Row, y: number) => { const q = r.el.getBoundingClientRect(); return y >= q.top && y < q.bottom; };

function moveTo(from: Track, to: Track, pl: Placement, clip: Clip) {
  from.lane.splice(from.lane.indexOf(pl), 1);
  const copy = { ...structuredClone(clip), id: uid("c"), color: to.hue };
  (to.pool ??= []).push(copy);
  pl.clip = copy.id;
  to.lane.push(pl);
  sweep(from);
  app.selTrack = to.id; app.selClip = copy.id;
}

// What was just moved wins over what was underneath.
function settle(list: Placement[]) {
  const keep = new Set(list);
  for (const pl of list) { const t = ownerOf(pl); if (t) { carve(t, pl.start, pl.start + pl.len, keep); sweep(t); } }
}

export function deletePicked() {
  if (!picked.size) return;
  app.checkpoint();
  for (const pl of picked) { const t = ownerOf(pl); if (t) { t.lane.splice(t.lane.indexOf(pl), 1); sweep(t); } }
  picked.clear();
  app.changed({ audio: true });
}

export function duplicatePicked() {
  if (!picked.size) return;
  app.checkpoint();
  const all = [...picked], a = Math.min(...all.map((p) => p.start)), b = Math.max(...all.map((p) => p.start + p.len));
  picked.clear();
  for (const pl of all) { const t = ownerOf(pl); if (!t) continue; const c = { ...pl, start: pl.start + b - a }; t.lane.push(c); picked.add(c); }
  settle([...picked]);
  app.changed({ audio: true });
}

export function splitPicked() {
  const beat = app.engine.beat, list = picked.size ? [...picked] : app.track?.lane ?? [];
  const hits = list.filter((pl) => beat > pl.start && beat < pl.start + pl.len);
  if (!hits.length) return;
  app.checkpoint();
  for (const pl of hits) { const t = ownerOf(pl); if (t) split(t, pl, snapTo(beat)); }
  app.changed({ audio: true });
}

function copyPicked() {
  board = [...picked].flatMap((pl) => { const t = ownerOf(pl), clip = t && clipOf(t, pl.clip); return t && clip ? [{ track: app.project.tracks.indexOf(t), from: t.id, start: pl.start, pl: { ...pl }, clip: structuredClone(clip) }] : []; });
}

function paste() {
  if (!board.length) return;
  const at = snapTo(app.engine.beat, false, Math.floor), low = Math.min(...board.map((b) => b.start)), shift = board.every((b) => b.track === board[0].track) ? app.project.tracks.findIndex((t) => t.id === app.selTrack) - board[0].track : 0;
  app.checkpoint();
  picked.clear();
  for (const b of board) {
    const aim = app.project.tracks[b.track + shift], t = aim && (aim.id === b.from || (kindOf(aim) === "audio") === !!b.clip.audio) ? aim : app.project.tracks.find((x) => x.id === b.from);
    if (!t || t.code !== undefined) continue;
    let id = b.pl.clip;
    if (!clipOf(t, id)) { const c = { ...structuredClone(b.clip), id: uid("c"), color: t.hue }; (t.pool ??= []).push(c); id = c.id; }
    const pl = { ...b.pl, clip: id, start: at + b.start - low };
    t.lane.push(pl); picked.add(pl);
  }
  settle([...picked]);
  app.changed({ audio: true });
}

function captureScenes() {
  const p = app.project;
  if (p.tracks.some((t) => t.lane.length) && !confirm("This replaces what is on the timeline. Go on? You can undo it.")) return;
  app.checkpoint();
  for (const t of p.tracks) t.lane = [];
  const long = 8 * barLen(p.sig);
  p.scenes.forEach((_, si) => {
    for (const t of p.tracks) {
      const c = t.slots[si];
      if (c) t.lane.push({ clip: c.id, start: si * long, len: long });
    }
  });
  app.changed();
}

// One automation lane: click to add a point, drag to move it, Alt-click or right-click to delete it.
function autoLane(t: Track, target: AutoTarget, width: number) {
  const spec = autoSpec(target, t), zoom = view.zoom;
  let lane: AutoLane | undefined = t.auto?.find((l) => l.target === target);
  const ensure = () => {
    if (!lane) { lane = { target, points: [] }; (t.auto ??= []).push(lane); }
    return lane;
  };
  const el = h("div", { class: "lane auto-lane", style: `--hue:${safeHue(t.hue)}` });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "auto-svg");
  svg.setAttribute("width", String(width));
  const tip = h("div", { class: "auto-tip" });
  el.append(svg, tip);
  const toY = (v: number, H: number) => {
    const k = spec.log ? Math.log(v / spec.min) / Math.log(spec.max / spec.min) : (v - spec.min) / (spec.max - spec.min);
    return H - 5 - k * (H - 10);
  };
  const fromY = (y: number, H: number) => {
    const k = Math.min(1, Math.max(0, (H - 5 - y) / (H - 10)));
    return spec.log ? spec.min * Math.pow(spec.max / spec.min, k) : spec.min + k * (spec.max - spec.min);
  };
  const fmt = (v: number) => `${Math.abs(v) >= 100 ? Math.round(v) : v.toFixed(2)}${spec.unit ? " " + spec.unit : ""}`;
  const draw = () => {
    const H = el.clientHeight || 40;
    svg.setAttribute("height", String(H));
    const pts = lane?.points ?? [];
    const line = pts.length
      ? [[0, pts[0][1]] as [number, number], ...pts, [width / zoom, pts[pts.length - 1][1]] as [number, number]]
      : [[0, spec.rest], [width / zoom, spec.rest]] as [number, number][];
    const at = line.map(([b, v]) => `${b * zoom},${toY(v, H)}`).join(" ");
    svg.innerHTML = (pts.length ? `<polygon points="0,${H} ${at} ${width},${H}"/>` : "") + `<polyline class="${pts.length ? "" : "rest"}" points="${at}"/>` +
      pts.map(([b, v], i) => `<circle data-i="${i}" cx="${b * zoom}" cy="${toY(v, H)}" r="5"><title>${fmt(v)} at bar ${barAt(app.project, b).bar + 1}</title></circle>`).join("");
  };
  requestAnimationFrame(draw);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    const r = el.getBoundingClientRect(), H = r.height;
    const beatAt = (x: number, free: boolean) => Math.max(0, snapTo((x - r.left) / zoom, free));
    const hit = (e.target as Element).closest("circle");
    app.checkpoint();
    const l = ensure();
    let i: number;
    if (hit) {
      i = Number(hit.getAttribute("data-i"));
      if (e.altKey || e.button === 2) { l.points.splice(i, 1); draw(); app.changed({ mix: true }); return; }
    } else {
      const b = beatAt(e.clientX, e.shiftKey);
      l.points = l.points.filter((p) => p[0] !== b);
      l.points.push([b, fromY(e.clientY - r.top, H)]);
      tidy(l, spec);
      i = l.points.findIndex((p) => p[0] === b);
      draw();
    }
    let pt = l.points[i];
    el.setPointerCapture(e.pointerId);
    const say = () => { tip.textContent = fmt(pt[1]); tip.style.display = "block"; tip.style.left = `${pt[0] * zoom + 10}px`; tip.style.top = `${Math.max(0, toY(pt[1], H) - 22)}px`; };
    say();
    const move = (ev: PointerEvent) => {
      const next: [number, number] = [beatAt(ev.clientX, ev.shiftKey), Math.min(spec.max, Math.max(spec.min, fromY(ev.clientY - r.top, H)))];
      l.points[l.points.indexOf(pt)] = next;
      pt = next;
      l.points.sort((a, b) => a[0] - b[0]);
      draw(); say();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", () => { el.removeEventListener("pointermove", move); tidy(l, spec); app.changed({ mix: true }); }, { once: true });
  });
  return el;
}
