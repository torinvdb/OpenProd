import { Controls } from "../core/controls.ts";

type Child = Node | string | number | null | undefined | false | Child[];
type Props = Record<string, unknown> & { class?: string; style?: string };

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props | null = null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (props) for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith("on") && typeof v === "function") el.addEventListener(k.slice(2).toLowerCase(), v as EventListener);
    else if (k === "class") el.className = String(v);
    else if (k in el && k !== "style" && k !== "list") (el as unknown as Record<string, unknown>)[k] = v;
    else el.setAttribute(k, v === true ? "" : String(v));
  }
  append(el, children);
  return el;
}

function append(el: Node, children: Child[]) {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    if (Array.isArray(c)) append(el, c);
    else el.appendChild(typeof c === "object" ? c : document.createTextNode(String(c)));
  }
}

// ---------- live drawing ----------
// Anything that moves is drawn once per frame while it is on the page. The page also calls paint()
// right after it is rebuilt, so new canvases never show up empty.
type Live = { draw: (time: number) => void; every: number; last: number };
const drawing = new Map<Element, Live>();
let liveFrame = 0;
export function live(el: Element, draw: (time: number) => void, every = 0) {
  drawing.set(el, { draw, every, last: -Infinity });
  liveFrame ||= requestAnimationFrame(tick);
}
export function paint(now = performance.now()) {
  for (const [el, d] of drawing) {
    if (!el.isConnected) drawing.delete(el);
    else if (now - d.last >= d.every) {
      d.last = now;
      if (d.every === Infinity) drawing.delete(el); // drawn once
      d.draw(now);
    }
  }
}
function tick(now: number) {
  liveFrame = 0;
  paint(now);
  if (drawing.size) liveFrame ||= requestAnimationFrame(tick);
}

// A cleared canvas at the size it has on screen, in CSS pixels.
export function fit(c: HTMLCanvasElement) {
  const dpr = devicePixelRatio || 1, w = c.clientWidth, hh = c.clientHeight, pw = Math.round(w * dpr), ph = Math.round(hh * dpr);
  if (c.width !== pw || c.height !== ph) { c.width = pw; c.height = ph; }
  const g = c.getContext("2d")!;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, w, hh);
  return { g, w, hh, dpr };
}

export const $ = <T extends Element = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T | null;

export type IconName = "plugin" | "arp" | "chord" | "scale" | "people" | "play" | "stop" | "rec" | "loop" | "metro" | "plus" | "x" | "gear" | "up" | "down" | "right" | "power" | "save" | "folder" | "sync" | "headphones" | "side" | "palette" | "sliders" | "undo" | "redo" | "midi" | "piano" | "wave" | "sequence" | "soundwave" | "synth" | "harp" | "drums" | "sample" | "eq" | "comp" | "drive" | "filter" | "delay" | "reverb" | "chorus" | "crusher" | "mic" | "search" | "grid" | "arrange" | "mixer" | "code" | "disc" | "master" | "cut" | "copy" | "magnet" | "pointer" | "pencil" | "more" | "start" | "layout" | "export" | "duck" | "gate" | "limiter" | "phaser" | "tremolo" | "width" | "note" | "flag" | "clock" | "tuner" | "keyboard" | "trash" | "link";
export function iconPath(name: IconName) {
  const paths: Record<IconName, string> = {
    plugin: "M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3",
    arp: "M3 18h4v-4h4v-4h4V6h6M19 3l3 3-3 3",
    chord: "M4 7h16M4 12h16M4 17h16M8 4v16",
    scale: "M3 20h5v-4h4v-4h4V8h5V4",
    people: "M8.5 5a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM3 20c0-4 2.5-6 5.5-6s5.5 2 5.5 6M16 6a2.5 2.5 0 0 1 0 5M17 14c2.5.5 4 2.5 4 6",
    mic: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3M8 21h8",
    search: "M10.5 4a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13zM15.5 15.5 21 21",
    grid: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z",
    arrange: "M3 6h9M15 6h6M3 12h4M10 12h11M3 18h12M18 18h3",
    mixer: "M5 4v7M5 15v5M12 4v3M12 11v9M19 4v9M19 17v3M3 13h4M10 9h4M17 15h4",
    code: "M8 6l-6 6 6 6M16 6l6 6-6 6M13.5 4l-3 16",
    disc: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM12 9.5a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM12 5.5a6.5 6.5 0 0 1 6.5 6.5",
    master: "M4 18a8.5 8.5 0 1 1 16 0M12 15l4-6M4 18h2M18 18h2M12 15h.01",
    cut: "M6 4a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM6 15a2.5 2.5 0 1 0 0 5a2.5 2.5 0 1 0 0-5zM8 8l12 10M8 16 20 6",
    copy: "M9 9h11v11H9zM5 15H4V4h11v1",
    magnet: "M5 4h4v8a3 3 0 0 0 6 0V4h4v8a7 7 0 0 1-14 0zM5 8h4M15 8h4",
    pointer: "M5 3l14 8-6 2-3 6z",
    pencil: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3",
    more: "M5 12h.01M12 12h.01M19 12h.01",
    start: "M6 5v14M19 5 9 12l10 7z",
    layout: "M3 5h18v14H3zM3 10h18M9 10v9",
    export: "M12 15V3M8 7l4-4 4 4M5 13v7h14v-7",
    duck: "M3 7h4c3 0 3 10 6 10s3-6 8-6",
    gate: "M3 18h5V7h8v11h5",
    limiter: "M3 5h18M4 18l4-9h8l4 9",
    phaser: "M2 12c3-9 5-9 7 0s4 9 6 0 4-9 7 0M2 18h20",
    tremolo: "M3 12v0M6 8v8M9 4v16M12 9v6M15 5v14M18 9v6M21 11v2",
    width: "M8 7l-5 5 5 5M16 7l5 5-5 5M3 12h18",
    note: "M9 18V5l11-2v13M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM20 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z",
    flag: "M5 21V4h12l-2 4 2 4H5",
    clock: "M12 4a8 8 0 1 0 0 16a8 8 0 1 0 0-16zM12 8v4l3 2",
    tuner: "M12 3v18M4 8v8M8 6v12M16 6v12M20 8v8",
    keyboard: "M2 6h20v12H2zM6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10",
    trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
    link: "M9 15l6-6M8 11l-2 2a4 4 0 0 0 6 6l2-2M16 13l2-2a4 4 0 0 0-6-6l-2 2",
    play: "M7 5v14l12-7z", stop: "M6 6h12v12H6z", rec: "M12 6a6 6 0 1 0 0 12a6 6 0 1 0 0-12z",
    loop: "M7 7h10l-2-2m2 2-2 2M17 17H7l2 2m-2-2 2-2", metro: "M9 4h6l3 16H6zM12 14l5-8",
    plus: "M12 5v14M5 12h14", x: "M6 6l12 12M18 6 6 18", gear: "M12 9a3 3 0 1 0 0 6a3 3 0 1 0 0-6zM12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2",
    up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", right: "M9 6l6 6-6 6",
    side: "M4 5h16v14H4zM9 5v14", palette: "M12 3a9 9 0 1 0 0 18c1 0 1.5-.8 1.5-1.6 0-1-.8-1.4-.8-2.3 0-.9.7-1.6 1.6-1.6H17a4 4 0 0 0 4-4c0-4.7-4-8.5-9-8.5zM7.5 11.5h.01M10 7.5h.01M15 7.5h.01",
    sliders: "M6 4v16M12 4v16M18 4v16M4 15h4M10 8h4M16 13h4", undo: "M9 14L4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3", redo: "M15 14l5-5-5-5M20 9H9a5 5 0 0 0 0 10h3",
    synth: "M2 18V6h6v12h7V6h7v12",
    harp: "M4 3c7 6 9-2 16 1L7 21H4zM8 6v12M12 6v7M16 5v3M3 21h8",
    drums: "M3 10q9-5 18 0v8q-9 5-18 0zM3 10q9 5 18 0M7 12v7m10-7v7M5 2l6 6m8-6-6 6",
    sample: "M4 3h11l5 5v13H4zM14 3v6h6M7 14h2l2-3 2 6 2-3h2",
    eq: "M4 3v5m0 5v8M12 3v10m0 5v3M20 3v3m0 5v10M2 8h4v5H2zM10 13h4v5h-4zM18 6h4v5h-4z",
    comp: "M3 3l6 5h6l6-5M3 21l6-5h6l6 5M4 12h16",
    drive: "M2 18h5c4 0 6-12 10-12h5M4 4v4M2 6h4M18 18h4",
    filter: "M2 6h8q4 0 6 6l3 7h3M3 19h1m4 0h1m4 0h1",
    delay: "M3 3v18M9 6v12M15 8v8M21 10v4",
    reverb: "M3 9v6m4-8q4 5 0 10m5-13q7 8 0 16m5-18q9 10 0 20",
    chorus: "M2 8q5-9 10 0t10 0M2 16q5-9 10 0t10 0",
    crusher: "M2 18h5v-4h5V9h5V4h5M15 20h5v-5h-5z",
    soundwave: "M2 11v2M5.3 8v8M8.6 3v18M12 7v10M15.4 5v14M18.7 9v6M22 11v2",
    sequence: "M3 4v16M7 5h7v2H7zM11 11h10v2H11zM6 17h4v2H6zM15 17h4v2h-4z",
    wave: "M2 12h2l2-6 3 12 3-15 3 18 3-12 2 3h2",
    piano: "M3 5h18v14H3zM8 5v14M13 5v14M18 5v14M6.5 5v8M10.5 5v8M15.5 5v8",
    midi: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18zM8 12h.01M10 9h.01M14 9h.01M16 12h.01M12 8h.01", power: "M12 3v8M6.3 7a8 8 0 1 0 11.4 0",
    save: "M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6", folder: "M3 6h6l2 2h10v11H3z",
    sync: "M4 12a8 8 0 0 1 14-5l2-2v6h-6l2-2a5 5 0 0 0-9 3zM20 12a8 8 0 0 1-14 5l-2 2v-6h6l-2 2a5 5 0 0 0 9-3z",
    headphones: "M4 15v-3a8 8 0 0 1 16 0v3M4 15h3v5H4zM17 15h3v5h-3z",
  };
  return paths[name];
}

export function icon(name: IconName) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", "ic");
  svg.setAttribute("aria-hidden", "true");
  svg.dataset.icon = name;
  const p = document.createElementNS("http://www.w3.org/2000/svg", "path");
  p.setAttribute("d", iconPath(name));
  if (name === "play" || name === "stop" || name === "rec") p.setAttribute("fill", "currentColor");
  svg.appendChild(p);
  return svg;
}

// ---------- knob ----------

export type KnobOpts = {
  label: string; value: number; min: number; max: number; curve?: "lin" | "log"; step?: number;
  def?: number; fmt?: (v: number) => string; onInput: (v: number) => void; id?: string; size?: "s" | "m";
  bipolar?: boolean;
  sync?: (set: (v: number) => void) => void; // receives a way to move the knob without calling onInput
  learnOnly?: boolean; // the id is a base control; the widget only takes part in MIDI learn
};

const toNorm = (v: number, o: KnobOpts) => o.curve === "log" ? Math.log(v / o.min) / Math.log(o.max / o.min) : (v - o.min) / (o.max - o.min);
const fromNorm = (n: number, o: KnobOpts) => {
  const v = o.curve === "log" ? o.min * Math.pow(o.max / o.min, n) : o.min + n * (o.max - o.min);
  return o.step ? Math.round(v / o.step) * o.step : v;
};

export const fmtNum = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : Math.abs(v) >= 10 ? v.toFixed(0) : Math.abs(v) >= 1 ? v.toFixed(1) : v.toFixed(2));

export function knob(o: KnobOpts): HTMLElement {
  let norm = Math.min(1, Math.max(0, toNorm(o.value, o)));
  const arc = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const track = document.createElementNS("http://www.w3.org/2000/svg", "path");
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 40 40");
  track.setAttribute("class", "k-track");
  arc.setAttribute("class", "k-arc");
  svg.append(track, arc);
  const val = h("span", { class: "k-val" });
  const el = h("div", { class: `knob ${o.size === "s" ? "s" : ""}`, title: `${o.label}. Drag, scroll, or double-click to reset`, tabIndex: 0 }, svg, val, h("span", { class: "k-lab" }, o.label));
  const A0 = -135, A1 = 135;
  const pt = (a: number) => {
    const r = ((a - 90) * Math.PI) / 180;
    return `${20 + 15 * Math.cos(r)} ${20 + 15 * Math.sin(r)}`;
  };
  const path = (a: number, b: number) => `M ${pt(a)} A 15 15 0 ${b - a > 180 ? 1 : 0} 1 ${pt(b)}`;
  track.setAttribute("d", path(A0, A1));
  const draw = () => {
    const a = A0 + norm * (A1 - A0);
    const start = o.bipolar ? 0 : A0;
    arc.setAttribute("d", a >= start ? path(start, Math.max(a, start + 0.01)) : path(a, start));
    const v = fromNorm(norm, o);
    val.textContent = o.fmt ? o.fmt(v) : fmtNum(v);
    val.classList.toggle("long", val.textContent.length > 4);
    val.classList.toggle("mid", val.textContent.length === 4);
  };
  const set = (n: number) => {
    norm = Math.min(1, Math.max(0, n));
    draw();
    o.onInput(fromNorm(norm, o));
  };
  draw();
  o.sync?.((v) => { norm = Math.min(1, Math.max(0, toNorm(v, o))); draw(); });
  let startY = 0, startN = 0;
  el.addEventListener("pointerdown", (e) => {
    if (learnHook(o.id)) return;
    el.setPointerCapture(e.pointerId);
    startY = e.clientY; startN = norm;
    el.classList.add("active");
  });
  el.addEventListener("pointermove", (e) => {
    if (!el.hasPointerCapture(e.pointerId)) return;
    set(startN + (startY - e.clientY) / (e.shiftKey ? 600 : 160));
  });
  el.addEventListener("pointerup", () => el.classList.remove("active"));
  el.addEventListener("wheel", (e) => { e.preventDefault(); set(norm - Math.sign(e.deltaY) * (e.shiftKey ? 0.005 : 0.03)); }, { passive: false });
  el.addEventListener("dblclick", () => set(toNorm(o.def ?? (o.bipolar ? (o.min + o.max) / 2 : o.value), o)));
  el.addEventListener("keydown", (e) => {
    if (e.key === "ArrowUp" || e.key === "ArrowRight") { set(norm + 0.02); e.preventDefault(); }
    if (e.key === "ArrowDown" || e.key === "ArrowLeft") { set(norm - 0.02); e.preventDefault(); }
  });
  if (o.id) {
    el.dataset.control = o.id;
    if (!o.learnOnly) Controls.register(o.id, { kind: "knob", label: o.label, get: () => norm, set });
  }
  return el;
}

// While MIDI learn is on, clicking a control selects it instead of moving it.
let learnTarget: ((id: string) => void) | null = null;
export function setLearnHook(f: ((id: string) => void) | null) {
  learnTarget = f;
  document.body.classList.toggle("learning", !!f);
}
function learnHook(id?: string) {
  if (!learnTarget || !id) return false;
  learnTarget(id);
  return true;
}

export function button(label: string | Node, onClick: (e: MouseEvent) => void, opts: { class?: string; title?: string; tip?: string; id?: string; active?: boolean; hold?: (down: boolean) => void; learnOnly?: boolean } = {}) {
  const b = h("button", { class: `btn ${opts.class ?? ""} ${opts.active ? "on" : ""}`, title: opts.title, "data-tip": opts.tip }, label);
  if (opts.title && typeof label !== "string") b.setAttribute("aria-label", opts.title);
  if (opts.hold) {
    b.addEventListener("pointerdown", (e) => { if (learnHook(opts.id)) return; b.setPointerCapture(e.pointerId); opts.hold!(true); });
    b.addEventListener("pointerup", () => opts.hold!(false));
    b.addEventListener("pointercancel", () => opts.hold!(false));
  } else {
    b.addEventListener("click", (e) => { if (learnHook(opts.id)) return; onClick(e); });
  }
  if (opts.id) {
    b.dataset.control = opts.id;
    if (!opts.learnOnly) Controls.register(opts.id, { kind: "button", hold: !!opts.hold, label: typeof label === "string" ? label : opts.title, set: (v) => opts.hold ? opts.hold(v > 0) : v > 0 && onClick(new MouseEvent("click")) });
  }
  return b;
}

export function fader(o: { value: number; min: number; max: number; onInput: (v: number) => void; id?: string; label?: string; vertical?: boolean; def?: number; learnOnly?: boolean; sync?: KnobOpts["sync"] }) {
  const input = h("input", { type: "range", min: o.min, max: o.max, step: (o.max - o.min) / 1000, value: o.value, class: `fader ${o.vertical === false ? "h" : "v"}`, "aria-label": o.label ?? "fader" }) as HTMLInputElement;
  o.sync?.((v) => { input.value = String(v); });
  input.addEventListener("input", () => o.onInput(Number(input.value)));
  input.addEventListener("dblclick", () => { if (o.def !== undefined) { input.value = String(o.def); o.onInput(o.def); } });
  input.addEventListener("pointerdown", (e) => { if (learnHook(o.id)) e.preventDefault(); });
  if (o.id) {
    input.dataset.control = o.id;
    if (!o.learnOnly) Controls.register(o.id, { kind: "knob", label: o.label, get: () => (Number(input.value) - o.min) / (o.max - o.min), set: (v) => { const x = o.min + v * (o.max - o.min); input.value = String(x); o.onInput(x); } });
  }
  return input;
}

export function select<T extends string>(value: T, options: [T, string][], onChange: (v: T) => void, cls = "") {
  const s = h("select", { class: `sel ${cls}` }, options.map(([v, l]) => h("option", { value: v, selected: v === value }, l))) as HTMLSelectElement;
  s.addEventListener("change", () => onChange(s.value as T));
  return s;
}

export function download(name: string, data: Uint8Array | string, type = "application/octet-stream") {
  const blob = new Blob([data as BlobPart], { type });
  const a = h("a", { href: URL.createObjectURL(blob), download: name });
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

export function pickFile(accept: string, multiple = false, folder = false): Promise<File[]> {
  return new Promise((res) => {
    const i = h("input", { type: "file", accept, multiple }) as HTMLInputElement;
    if (folder) i.webkitdirectory = true;
    i.addEventListener("change", () => res([...(i.files ?? [])]));
    i.click();
  });
}

let toastTimer = 0;
export function toast(msg: string, kind: "info" | "error" = "info") {
  let t = $(".toast");
  if (!t) document.body.appendChild((t = h("div", { class: "toast" })));
  t.textContent = msg;
  t.className = `toast show ${kind}`;
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t!.classList.remove("show"), kind === "error" ? 6000 : 3000);
}

// Peak level of an analyser in dBFS.
const meterBuf = new Float32Array(2048);
export function peakDb(a: AnalyserNode) {
  const buf = meterBuf.subarray(0, a.fftSize);
  a.getFloatTimeDomainData(buf);
  let m = 0;
  for (let i = 0; i < buf.length; i++) { const v = Math.abs(buf[i]); if (v > m) m = v; }
  return m > 0 ? 20 * Math.log10(m) : -120;
}
