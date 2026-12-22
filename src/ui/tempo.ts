import type { SigChange, TempoPoint } from "../core/time.ts";
import { barAt, barLen, bars, SIGS, timeMap, validSig } from "../core/time.ts";
import { app } from "./app.ts";
import { button, h, toast } from "./dom.ts";
import { ask, popMenu, type Item } from "./menu.ts";

type Sig = [number, number];
const text = (s: Sig) => `${s[0]}/${s[1]}`;
const round = (v: number) => Math.round(Math.min(300, Math.max(20, v)) * 100) / 100;

// ---------- time signatures ----------

// Sets the signature from a bar on. Changes that say nothing new are dropped.
export function setSig(bar: number, sig: Sig | null) {
  const p = app.project;
  app.checkpoint();
  app.engine.retime(() => {
    let list: SigChange[] = (p.sigs ?? []).filter((c) => c.bar !== bar);
    if (sig) { if (bar <= 0) p.sig = sig; else list.push({ bar, sig }); }
    list.sort((a, b) => a.bar - b.bar);
    let last = p.sig;
    list = list.filter((c) => { const same = c.sig[0] === last[0] && c.sig[1] === last[1]; last = c.sig; return !same && c.bar > 0; });
    if (list.length) p.sigs = list; else delete p.sigs;
  });
  app.changed();
}

export function sigItems(bar: number, now: Sig): Item[] {
  return [...SIGS.map((s): Item => ({ label: text(s), hint: text(s) === text(now) ? "now" : "", run: () => setSig(bar, s) })), "line",
    { label: "Another...", run: () => ask("Time signature, like 11/8", text(now), (v) => {
      const s = v.split("/").map((x) => Number(x.trim()));
      if (validSig(s)) setSig(bar, s); else toast("Write it as beats/note, like 7/8. The second number is 1, 2, 4, 8 or 16.", "error");
    }) }];
}

// The signature in the transport: the one at the playhead on the timeline, the first one for the clip grid.
export function sigNow() {
  const p = app.project, eng = app.engine;
  if (eng.mode !== "arrange") return { sig: p.sig, bar: 0 };
  const here = barAt(p, Math.max(0, eng.beat)).bar, from = (p.sigs ?? []).filter((c) => c.bar <= here).pop();
  return from ? { sig: from.sig, bar: from.bar } : { sig: p.sig, bar: 0 };
}

export function rulerMenu(e: MouseEvent, beat: number, addMarker: (beat: number) => void) {
  const p = app.project, b = barAt(p, beat), change = p.sigs?.find((c) => c.bar === b.bar), tempo = p.tempo?.find((t) => t.beat > 0 && Math.abs(t.beat - b.start) < 1e-6);
  const x = e.clientX, y = e.clientY, n = `bar ${b.bar + 1}`;
  popMenu(x, y, [
    { label: "Add a marker", run: () => addMarker(b.start) },
    { label: `Time signature from ${n}`, hint: text(b.sig), run: () => popMenu(x, y, sigItems(b.bar, b.sig)) },
    { label: `Tempo from ${n}`, hint: String(round(timeMap(p).bpm(b.start))), run: () => ask(`Tempo from ${n}, in BPM`, String(round(timeMap(p).bpm(b.start))), (v) => { if (Number(v) >= 20) setTempoAt(b.start, Number(v)); }) },
    (change || tempo) ? "line" : null,
    !!change && { label: "Remove this time signature", bad: true, run: () => setSig(b.bar, null) },
    !!tempo && { label: "Remove this tempo change", bad: true, run: () => dropTempo(tempo) },
  ]);
}

// ---------- tempo ----------

// Puts the list back in order. The first tempo lives in `bpm`; it is a point of its own only when it glides.
function settle(list: TempoPoint[]) {
  const p = app.project;
  list.sort((a, b) => a.beat - b.beat);
  const first = list.find((t) => t.beat === 0);
  if (first) p.bpm = first.bpm;
  const rest = list.filter((t) => t.beat > 0 || t.glide);
  if (rest.length && !(rest.length === 1 && rest[0].beat === 0)) p.tempo = rest; else delete p.tempo;
}
const points = (): TempoPoint[] => { const p = app.project, l = p.tempo ?? []; return l.some((t) => t.beat === 0) ? [...l] : [{ beat: 0, bpm: p.bpm }, ...l]; };
export function setTempoAt(beat: number, bpm: number) {
  app.checkpoint();
  app.engine.retime(() => settle([...points().filter((t) => t.beat !== beat), { beat, bpm: round(bpm) }]));
  app.changed({ audio: true });
}
function dropTempo(t: TempoPoint) {
  app.checkpoint();
  app.engine.retime(() => settle(points().filter((x) => x.beat !== t.beat)));
  app.changed({ audio: true });
}

// The tempo row: click to add a change, drag to move it, right-click for more.
export function tempoLane(width: number, zoom: number, snap: (b: number, free: boolean) => number): HTMLElement {
  const el = h("div", { class: "lane auto-lane tempo-lane", style: "--hue:45", title: "Click to change the tempo here. Drag a point to move it, right-click it for more" });
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg"), tip = h("div", { class: "auto-tip" });
  svg.setAttribute("class", "auto-svg"); svg.setAttribute("width", String(width));
  el.append(svg, tip);
  let list = points();
  const all = list.map((t) => t.bpm), lo = Math.max(20, Math.min(...all) - 25), hi = Math.min(300, Math.max(...all) + 25);
  const toY = (v: number, H: number) => H - 6 - ((Math.min(hi, Math.max(lo, v)) - lo) / (hi - lo)) * (H - 12);
  const fromY = (y: number, H: number) => Math.round(lo + Math.min(1, Math.max(0, (H - 6 - y) / (H - 12))) * (hi - lo));
  const draw = () => {
    const H = el.clientHeight || 40, pts: string[] = [];
    svg.setAttribute("height", String(H));
    list.forEach((t, i) => {
      const next = list[i + 1], x = next ? next.beat * zoom : width;
      pts.push(`${t.beat * zoom},${toY(t.bpm, H)}`, `${x},${toY(next && t.glide ? next.bpm : t.bpm, H)}`);
    });
    svg.innerHTML = `<polygon points="0,${H} ${pts.join(" ")} ${width},${H}"/><polyline points="${pts.join(" ")}"/>` + list.map((t, i) => `<circle data-i="${i}" cx="${t.beat * zoom}" cy="${toY(t.bpm, H)}" r="5"/><text x="${t.beat * zoom + 9}" y="${Math.max(11, toY(t.bpm, H) - 5)}">${t.bpm}</text>`).join("");
  };
  requestAnimationFrame(draw);
  const more = (e: MouseEvent, i: number) => {
    const t = list[i];
    popMenu(e.clientX, e.clientY, [
      { label: "Type a tempo", hint: `${t.bpm} BPM`, run: () => ask("Tempo in BPM", String(t.bpm), (v) => { if (Number(v) >= 20) setTempoAt(t.beat, Number(v)); }) },
      !!list[i + 1] && { label: t.glide ? "Jump at the next point" : "Glide to the next point", run: () => { app.checkpoint(); app.engine.retime(() => settle(list.map((x) => (x === t ? { beat: t.beat, bpm: t.bpm, ...(t.glide ? {} : { glide: true }) } : x)))); app.changed({ audio: true }); } },
      t.beat > 0 && { label: "Delete", bad: true, run: () => dropTempo(t) }]);
  };
  el.addEventListener("contextmenu", (e) => { e.preventDefault(); const c = (e.target as Element).closest("circle"); if (c) more(e, Number(c.getAttribute("data-i"))); });
  el.addEventListener("pointerdown", (e) => {
    e.stopPropagation();
    if (e.button) return;
    const r = el.getBoundingClientRect(), H = r.height, c = (e.target as Element).closest("circle");
    app.checkpoint();
    let t: TempoPoint;
    if (c) {
      t = { ...list[Number(c.getAttribute("data-i"))] };
      list = list.map((x, i) => (i === Number(c.getAttribute("data-i")) ? t : x));
      if (e.altKey && t.beat > 0) { app.engine.retime(() => settle(list.filter((x) => x !== t))); app.changed({ audio: true }); return; }
    } else {
      const beat = Math.max(0, snap((e.clientX - r.left) / zoom, e.shiftKey));
      t = { beat, bpm: fromY(e.clientY - r.top, H) };
      list = [...list.filter((x) => x.beat !== beat), t].sort((a, b) => a.beat - b.beat);
    }
    const fixed = t.beat === 0;
    el.setPointerCapture(e.pointerId);
    const say = () => { tip.textContent = `${t.bpm} BPM`; tip.style.display = "block"; tip.style.left = `${t.beat * zoom + 10}px`; tip.style.top = `${Math.max(0, toY(t.bpm, H) - 26)}px`; };
    draw(); say();
    const move = (ev: PointerEvent) => {
      t.bpm = fromY(ev.clientY - r.top, H);
      if (!fixed) { const b = snap((ev.clientX - r.left) / zoom, ev.shiftKey); if (b > 0 && !list.some((x) => x !== t && x.beat === b)) t.beat = b; }
      list.sort((a, b) => a.beat - b.beat);
      draw(); say();
    };
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", () => { el.removeEventListener("pointermove", move); app.engine.retime(() => settle(list)); app.changed({ audio: true }); }, { once: true });
  });
  return el;
}

export function tempoHead(close: () => void) {
  return h("div", { class: "lane-head auto-head tempo-head", style: "--hue:45" }, h("span", null, "Tempo"),
    app.project.tempo?.length ? button("Clear", () => { app.checkpoint(); app.engine.retime(() => { delete app.project.tempo; }); app.changed({ audio: true }); }, { class: "xs ghost", title: "Use one tempo for the whole song" }) : button("Hide", close, { class: "xs ghost" }));
}

// ---------- grid ----------

// Lines for bars and beats when the bars are not all four beats long.
export function barGrid(beats: number, zoom: number, every: number) {
  const p = app.project, svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  let strong = "", weak = "";
  for (const b of bars(p, 0, beats)) {
    if (b.bar % every) continue;
    strong += `M${b.start * zoom} 0V9999`;
    const step = 4 / b.sig[1];
    if (every === 1 && step * zoom >= 7) for (let x = step; x < b.len - 1e-6; x += step) weak += `M${(b.start + x) * zoom} 0V9999`;
  }
  svg.setAttribute("class", "bar-grid"); svg.setAttribute("width", String(beats * zoom));
  svg.innerHTML = `<path d="${weak}"/><path class="bar" d="${strong}"/>`;
  return svg;
}
export const plainBars = () => !app.project.sigs?.length && app.project.sig[0] === 4 && app.project.sig[1] === 4;
// Bars between two numbers on the ruler, so they never crowd.
export function barStep(zoom: number) {
  const p = app.project, len = Math.min(barLen(p.sig), ...(p.sigs ?? []).map((c) => barLen(c.sig)));
  let n = 1;
  while (n * len * zoom < 44) n *= 2;
  return n;
}
export function barNumbers(beats: number, zoom: number): HTMLElement[] {
  const p = app.project, every = barStep(zoom), out: HTMLElement[] = [], put = (beat: number, bar: number, sig?: Sig) => out.push(h("span", { class: "bar-no", style: `left:${beat * zoom}px` }, String(bar + 1), sig ? h("em", null, text(sig)) : null));
  const changes = new Map((p.sigs ?? []).map((c) => [c.bar, c.sig]));
  if (!plainBars()) changes.set(0, p.sig);
  for (const b of bars(p, 0, beats)) if (b.bar % every === 0 || changes.has(b.bar)) put(b.start, b.bar, changes.get(b.bar));
  return out;
}
