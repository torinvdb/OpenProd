import { safeHue } from "./theme.ts";
import { app } from "./app.ts";
import { button, h, icon, select } from "./dom.ts";
import { addTrackMenu, trackKind } from "./session.ts";
import type { AutoLane, AutoTarget, Placement, Track } from "../core/project.ts";
import { AUTO_SPEC, AUTO_TARGETS, tidy } from "../core/automation.ts";

let zoom = 18; // px per beat
const showAuto = new Set<string>();
const autoTarget = new Map<string, AutoTarget>();

export function arrangeView(): HTMLElement {
  const p = app.project, eng = app.engine;
  const beats = Math.max(p.arrangeLen * 4, app.arrangementBeats() + 16);
  const width = beats * zoom;
  const heads = h("div", { class: "lane-heads" }, h("div", { class: "ruler-pad", title: "Double-click a lane to place the selected clip" }, h("span", { class: "muted xs" }, "Bars")));
  const canvas = h("div", { class: "lanes", style: `width:${width}px` });
  const ruler = h("div", { class: "ruler", style: `width:${width}px` });
  for (let b = 0; b < beats; b += 4) ruler.append(h("span", { style: `left:${b * zoom}px` }, String(b / 4 + 1)));
  if (eng.loop) ruler.append(h("div", { class: "loopbar", style: `left:${eng.loop[0] * zoom}px;width:${(eng.loop[1] - eng.loop[0]) * zoom}px` }));
  // Drag on the ruler to set a loop, click to move the playhead.
  ruler.addEventListener("pointerdown", (e) => {
    const r = ruler.getBoundingClientRect();
    const start = Math.floor((e.clientX - r.left) / zoom / 4) * 4;
    ruler.setPointerCapture(e.pointerId);
    let end = start;
    const move = (ev: PointerEvent) => { end = Math.ceil((ev.clientX - r.left) / zoom / 4) * 4; };
    ruler.addEventListener("pointermove", move);
    ruler.addEventListener("pointerup", () => {
      ruler.removeEventListener("pointermove", move);
      if (end > start + 3) eng.loop = [start, end];
      else { eng.loop = null; if (!eng.playing) eng.startBeat = start; }
      app.render();
    }, { once: true });
  });

  for (const t of p.tracks) {
    heads.append(h("div", { class: `lane-head ${t.id === app.selTrack ? "sel" : ""}`, style: `--hue:${safeHue(t.hue)}`, onclick: () => { app.selTrack = t.id; app.render(); } },
      h("div", { class: "tname" }, t.name), h("div", { class: "tkind" }, trackKind(t)),
      h("div", { class: "row" },
        button("M", (e) => { e.stopPropagation(); t.mute = !t.mute; app.changed({ mix: true }); }, { class: `xs ${t.mute ? "on warn" : ""}` }),
        button("S", (e) => { e.stopPropagation(); t.solo = !t.solo; app.changed({ mix: true }); }, { class: `xs ${t.solo ? "on" : ""}` }),
        button("A", (e) => { e.stopPropagation(); showAuto.has(t.id) ? showAuto.delete(t.id) : showAuto.add(t.id); app.render(); }, { class: `xs ${showAuto.has(t.id) ? "on" : ""} ${t.auto?.some((l) => l.points.length) ? "has-auto" : ""}`, title: "Show automation" }))));
    const lane = h("div", { class: "lane", style: `--hue:${safeHue(t.hue)}` });
    lane.addEventListener("dblclick", (e) => {
      if ((e.target as HTMLElement).closest(".block")) return;
      const clip = t.slots.find((c) => c && c.id === app.selClip) ?? t.slots.find((c) => c);
      if (!clip) return;
      const r = lane.getBoundingClientRect();
      const start = Math.floor((e.clientX - r.left) / zoom / 4) * 4;
      app.checkpoint();
      t.lane.push({ clip: clip.id, start, len: Math.max(4, clip.len) });
      app.changed();
    });
    for (const pl of t.lane) lane.append(block(t, pl));
    canvas.append(lane);
    if (showAuto.has(t.id)) {
      const target = autoTarget.get(t.id) ?? t.auto?.find((l) => l.points.length)?.target ?? "vol";
      heads.append(h("div", { class: "lane-head auto-head", style: `--hue:${safeHue(t.hue)}` },
        select(target, AUTO_TARGETS.map((k) => [k, AUTO_SPEC[k].label + (t.auto?.some((l) => l.target === k && l.points.length) ? " *" : "")] as [AutoTarget, string]), (v) => { autoTarget.set(t.id, v); app.render(); }, "xs"),
        button("Clear", () => { const l = t.auto?.find((x) => x.target === target); if (l) { app.checkpoint(); l.points = []; app.changed({ mix: true }); } }, { class: "xs ghost" })));
      canvas.append(autoLane(t, target, width));
    }
  }
  if (!p.tracks.length) canvas.append(h("div", { class: "empty" }, "Add a track to start"));
  const head = h("div", { class: "playhead" });
  canvas.append(head);
  const body = h("div", { class: "arr-body" }, h("div", { class: "arr-scroll" }, ruler, canvas));
  const scroller = body.firstElementChild as HTMLElement;
  scroller.addEventListener("wheel", (e) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    zoom = Math.min(80, Math.max(4, zoom * (e.deltaY < 0 ? 1.15 : 0.87)));
    app.render();
  }, { passive: false });
  const tick = () => {
    if (!head.isConnected) return;
    const show = eng.mode === "arrange";
    head.style.display = show ? "block" : "none";
    head.style.transform = `translateX(${eng.beat * zoom}px)`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const tools = h("div", { class: "row gap" },
    h("span", { class: "muted sm" }, eng.mode === "arrange" ? "Playing the arrangement" : "The session grid is driving playback."),
    eng.mode !== "arrange" ? button("Play arrangement", () => { app.stop(); eng.mode = "arrange"; app.play(eng.loop?.[0] ?? 0); }, { class: "sm" }) : button("Back to session", () => { app.stop(); eng.mode = "session"; app.render(); }, { class: "sm" }),
    button("Capture scenes", () => captureScenes(), { class: "sm ghost", title: "Lay out every scene in order, 8 bars each" }),
    button(h("span", null, icon("x"), "Clear loop"), () => { eng.loop = null; app.render(); }, { class: "sm ghost" }),
    h("span", { class: "muted xs" }, "Ctrl + scroll to zoom. Drag blocks to move, drag the right edge to resize, Alt-click to delete. A shows automation: click to add a point, Shift for finer steps."));
  return h("div", { class: "view-arrange" }, tools, h("div", { class: "arr" }, heads, body), addTrackMenu());
}

function block(t: Track, pl: Placement) {
  const clip = t.slots.find((c) => c?.id === pl.clip);
  const el = h("div", { class: "block", style: `left:${pl.start * zoom}px;width:${pl.len * zoom}px;--hue:${safeHue(clip?.color ?? t.hue)}` },
    h("span", null, clip?.name ?? "missing clip"), h("div", { class: "grip" }));
  if (clip) {
    // Draw the looped notes inside the block.
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("class", "bnotes");
    svg.setAttribute("viewBox", `0 0 ${pl.len} 1`);
    svg.setAttribute("preserveAspectRatio", "none");
    const ps = clip.notes.map((n) => n.p), lo = Math.min(...ps), hi = Math.max(...ps), range = Math.max(1, hi - lo);
    for (let o = 0; o < pl.len; o += clip.len) for (const n of clip.notes) {
      if (o + n.t >= pl.len) continue;
      const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      r.setAttribute("x", String(o + n.t)); r.setAttribute("width", String(Math.max(0.1, n.d)));
      r.setAttribute("y", String(0.9 - ((n.p - lo) / range) * 0.8)); r.setAttribute("height", "0.08");
      svg.appendChild(r);
    }
    el.appendChild(svg);
  }
  el.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (e.altKey || e.button === 2) { app.checkpoint(); t.lane.splice(t.lane.indexOf(pl), 1); app.changed(); return; }
    app.selTrack = t.id; app.selClip = pl.clip;
    const resize = (e.target as HTMLElement).classList.contains("grip");
    const x0 = e.clientX, s0 = pl.start, l0 = pl.len;
    app.checkpoint();
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => {
      const d = Math.round((ev.clientX - x0) / zoom / 4) * 4;
      if (resize) pl.len = Math.max(1, l0 + d); else pl.start = Math.max(0, s0 + d);
      el.style.left = `${pl.start * zoom}px`; el.style.width = `${pl.len * zoom}px`;
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", () => { el.removeEventListener("pointermove", move); app.changed(); }, { once: true });
  });
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  return el;
}

function captureScenes() {
  const p = app.project;
  app.checkpoint();
  for (const t of p.tracks) t.lane = [];
  p.scenes.forEach((_, si) => {
    for (const t of p.tracks) {
      const c = t.slots[si];
      if (c) t.lane.push({ clip: c.id, start: si * 32, len: 32 });
    }
  });
  app.changed();
}

// One automation lane: click to add a point, drag to move it, Alt-click or right-click to delete it.
function autoLane(t: Track, target: AutoTarget, width: number) {
  const spec = AUTO_SPEC[target];
  let lane: AutoLane | undefined = t.auto?.find((l) => l.target === target);
  const ensure = () => {
    if (!lane) { lane = { target, points: [] }; (t.auto ??= []).push(lane); }
    return lane;
  };
  const el = h("div", { class: "lane auto-lane", style: `--hue:${safeHue(t.hue)}` });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("class", "auto-svg");
  svg.setAttribute("width", String(width));
  el.append(svg);
  const toY = (v: number, H: number) => {
    const k = spec.log ? Math.log(v / spec.min) / Math.log(spec.max / spec.min) : (v - spec.min) / (spec.max - spec.min);
    return H - 3 - k * (H - 6);
  };
  const fromY = (y: number, H: number) => {
    const k = Math.min(1, Math.max(0, (H - 3 - y) / (H - 6)));
    return spec.log ? spec.min * Math.pow(spec.max / spec.min, k) : spec.min + k * (spec.max - spec.min);
  };
  const draw = () => {
    const H = el.clientHeight || 40;
    svg.setAttribute("height", String(H));
    const pts = lane?.points ?? [];
    const line = pts.length
      ? [[0, pts[0][1]] as [number, number], ...pts, [width / zoom, pts[pts.length - 1][1]] as [number, number]]
      : [[0, spec.rest], [width / zoom, spec.rest]] as [number, number][];
    svg.innerHTML = `<polyline class="${pts.length ? "" : "rest"}" points="${line.map(([b, v]) => `${b * zoom},${toY(v, H)}`).join(" ")}"/>` +
      pts.map(([b, v], i) => `<circle data-i="${i}" cx="${b * zoom}" cy="${toY(v, H)}" r="4"><title>${fmt(v)} at bar ${(b / 4 + 1).toFixed(2)}</title></circle>`).join("");
  };
  const fmt = (v: number) => `${Math.abs(v) >= 100 ? Math.round(v) : v.toFixed(2)}${spec.unit ? " " + spec.unit : ""}`;
  requestAnimationFrame(draw);
  el.addEventListener("contextmenu", (e) => e.preventDefault());
  el.addEventListener("pointerdown", (e) => {
    const r = el.getBoundingClientRect(), H = r.height;
    const snap = e.shiftKey ? 0.25 : 1;
    const beatAt = (x: number) => Math.max(0, Math.round((x - r.left) / zoom / snap) * snap);
    const hit = (e.target as Element).closest("circle");
    app.checkpoint();
    const l = ensure();
    let i: number;
    if (hit) {
      i = Number(hit.getAttribute("data-i"));
      if (e.altKey || e.button === 2) { l.points.splice(i, 1); draw(); app.changed({ mix: true }); return; }
    } else {
      const b = beatAt(e.clientX);
      l.points = l.points.filter((p) => p[0] !== b);
      l.points.push([b, fromY(e.clientY - r.top, H)]);
      tidy(l);
      i = l.points.findIndex((p) => p[0] === b);
      draw();
    }
    const pt = l.points[i];
    el.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => { pt[0] = beatAt(ev.clientX); pt[1] = fromY(ev.clientY - r.top, H); tidy(l); draw(); };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", () => { el.removeEventListener("pointermove", move); app.changed({ mix: true }); }, { once: true });
  });
  return el;
}
