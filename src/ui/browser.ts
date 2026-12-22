import { app } from "./app.ts";
import { button, h, icon, pickFile, toast } from "./dom.ts";
import { addTrack } from "./session.ts";
import { Synth } from "../core/instruments.ts";
import { FX_DEFAULTS, FX_LABEL } from "../core/fx-spec.ts";
import { defaultSynth, uid, type FxType, type Track, type Zone } from "../core/project.ts";
import { SYNTH_PRESETS } from "../sounds/presets.ts";
import { KITS, PACKS, factoryHits, factoryInsts, lighten, loadSample, parseSfz, resolveKit, samplerFor, vcslHits, vcslInsts, type LibHit, type LibInst } from "../sounds/library.ts";
import { library as store } from "../dj/library.ts";

type Section = "sounds" | "drums" | "instruments" | "samples" | "effects" | "packs";
const SECTIONS: [Section, string][] = [
  ["sounds", "Synth presets"], ["drums", "Drum kits"], ["instruments", "Instruments"], ["samples", "Samples"], ["effects", "Audio effects"], ["packs", "Packs and import"],
];

type Row = { key: string; name: string; group: string; badge?: string; preview?: () => void; load: (newTrack: boolean) => void };

export const browser = {
  open: localStorage.getItem("openprod-browser") !== "0" && innerWidth > 900,
  section: "instruments" as Section,
  query: "",
  sel: "",
  lite: (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true || innerWidth < 700,
  vInsts: null as LibInst[] | null,
  vHits: null as LibHit[] | null,
  vError: "",
  collapsed: new Set<string>(),
};

export function toggleBrowser(v = !browser.open) {
  browser.open = v;
  localStorage.setItem("openprod-browser", v ? "1" : "0");
  app.render();
}

async function loadVcsl() {
  if (browser.vInsts || browser.vError) return;
  try {
    [browser.vInsts, browser.vHits] = await Promise.all([vcslInsts(), vcslHits()]);
  } catch (e) {
    browser.vError = `Could not load the VCSL catalog (${e instanceof Error ? e.message : e})`;
  }
  app.render();
}

// ---------- preview ----------

let previewSynth: Synth | null = null;
let previewSrc: AudioBufferSourceNode | null = null;
function previewOut() { return app.engine.master.input; }

async function previewBuffer(id: string, rate = 1) {
  previewSrc?.stop();
  const b = await loadSample(app.ctx, id);
  if (!b) return toast("Could not load that sound", "error");
  const s = app.ctx.createBufferSource(), g = app.ctx.createGain();
  s.buffer = b; s.playbackRate.value = rate; g.gain.value = 0.7;
  s.connect(g).connect(previewOut());
  s.start();
  s.stop(app.ctx.currentTime + Math.min(b.duration, 3));
  previewSrc = s;
}

function previewPreset(p: Partial<typeof SYNTH_PRESETS[number]["p"]>) {
  previewSynth?.stopAll(app.ctx.currentTime);
  previewSynth = new Synth(app.ctx, previewOut(), { ...defaultSynth(), ...p });
  const t = app.ctx.currentTime + 0.01;
  const bass = (p.mono ?? false) || (p.cutoff ?? 2400) < 700;
  const notes = bass ? [36, 43, 48] : [60, 64, 67];
  notes.forEach((n, i) => previewSynth!.play({ time: t + (bass ? i * 0.25 : 0), pitch: n, vel: 0.8, dur: bass ? 0.22 : 0.7 }));
}

function previewInst(inst: LibInst) {
  const mid = [...inst.zones].sort((a, b) => Math.abs(a.root - 60) - Math.abs(b.root - 60) || b.vhi - a.vhi)[0];
  if (mid) previewBuffer(mid.s, Math.pow(2, (60 - mid.root) / 12));
}

// ---------- loading onto tracks ----------

function target(kind: "synth" | "drums" | "sampler", newTrack: boolean): Track {
  const t = app.track;
  if (!newTrack && t && t.instrument.type === kind && t.code === undefined) { app.checkpoint(); return t; }
  addTrack(kind);
  return app.track!;
}

async function withSamples(t: Track, label: string) {
  const ids = app.sampleIds();
  const need = [...ids].filter((id) => !app.samples.has(id));
  if (need.some((id) => id.startsWith("vcsl:"))) toast(`Downloading ${label}...`);
  const r = await app.ensureSamples(need, (d, n) => { if (n > 4 && (d % 4 === 0 || d === n)) toast(`${label}: ${d} of ${n} samples`); });
  app.changed({ rebuild: t });
  if (r.failed) toast(`${r.failed} samples could not be loaded. Check your connection and try again.`, "error");
  else if (need.length) toast(`${label} ready`);
}

function loadPreset(name: string, p: Partial<ReturnType<typeof defaultSynth>>, newTrack: boolean) {
  const t = target("synth", newTrack);
  if (t.instrument.type !== "synth") return;
  t.instrument.params = { ...defaultSynth(), ...p };
  if (newTrack || /^Synth \d+$/.test(t.name)) t.name = name;
  app.detail = "device";
  app.changed({ rebuild: t });
}

async function loadKit(kitId: string, newTrack: boolean) {
  const kit = KITS.find((k) => k.id === kitId)!;
  const t = target("drums", newTrack);
  if (t.instrument.type !== "drums") return;
  t.instrument.params = { pads: await resolveKit(kit), kit: kit.name };
  if (newTrack || /^Drums \d+$/.test(t.name)) t.name = kit.name.replace(/ \(.*\)$/, "");
  app.detail = "device";
  await withSamples(t, kit.name);
}

async function loadInst(inst: LibInst, newTrack: boolean) {
  const t = target("sampler", newTrack);
  if (t.instrument.type !== "sampler") return;
  const p = samplerFor(inst);
  if (browser.lite) p.zones = lighten(p.zones!);
  t.instrument.params = p;
  t.name = inst.name.replace(/ \(.*\)$/, "");
  app.detail = "device";
  await withSamples(t, inst.name);
}

async function loadHit(hit: LibHit, newTrack: boolean) {
  const t = app.track;
  if (!newTrack && t?.instrument.type === "drums") {
    app.checkpoint();
    const pad = t.instrument.params.pads[app.selPad] ?? t.instrument.params.pads[0];
    pad.sample = hit.sample;
    pad.name = hit.name.replace(/^.*: /, "").slice(0, 10).toLowerCase();
    await withSamples(t, hit.name);
    toast(`${hit.name} is on pad ${app.selPad + 1}`);
    return;
  }
  const s = target("sampler", newTrack);
  if (s.instrument.type !== "sampler") return;
  s.instrument.params = { root: 60, a: 0.001, r: 0.3, gain: 0.85, loop: false, sample: hit.sample, name: hit.name };
  if (newTrack) s.name = hit.name.replace(/^.*: /, "");
  await withSamples(s, hit.name);
}

function addFx(type: FxType) {
  const t = app.track;
  if (!t) return toast("Select a track first");
  app.checkpoint();
  t.fx.push({ id: uid("f"), type, on: true, p: { ...FX_DEFAULTS[type] } });
  app.detail = "device";
  app.changed({ rebuild: t });
}

// ---------- imports ----------

async function importSfz() {
  const pick = h("input", { type: "file", multiple: true }) as HTMLInputElement;
  pick.setAttribute("webkitdirectory", "");
  const files: File[] = await new Promise((res) => { pick.addEventListener("change", () => res([...(pick.files ?? [])])); pick.click(); });
  const sfz = files.filter((f) => /\.sfz$/i.test(f.name));
  if (!sfz.length) return toast("No .sfz file in that folder", "error");
  const file = sfz.length === 1 ? sfz[0] : sfz.sort((a, b) => a.name.length - b.name.length)[0];
  const rel = (f: File) => (f as File & { webkitRelativePath: string }).webkitRelativePath || f.name;
  const dir = rel(file).split("/").slice(0, -1).join("/");
  const byPath = new Map(files.map((f) => [rel(f).toLowerCase(), f]));
  const regions = parseSfz(await file.text());
  const zones: Zone[] = [];
  let missing = 0;
  toast(`Importing ${regions.length} regions...`);
  for (const r of regions) {
    const path = normalizePath(`${dir}/${r.path}`).toLowerCase();
    const f = byPath.get(path);
    if (!f) { missing++; continue; }
    const id = `u:${uid("z")}`;
    try { await app.addSample(f, id); } catch { missing++; continue; }
    zones.push({ s: id, root: r.root, lo: r.lo, hi: r.hi, vlo: r.vlo, vhi: r.vhi });
  }
  if (!zones.length) return toast("None of the samples in that SFZ could be read", "error");
  const t = target("sampler", true);
  if (t.instrument.type !== "sampler") return;
  const name = file.name.replace(/\.sfz$/i, "");
  t.instrument.params = { root: 60, a: 0.002, r: 0.4, gain: 0.85, loop: false, zones, name };
  t.name = name;
  app.detail = "device";
  app.changed({ rebuild: t });
  toast(`${name}: ${zones.length} zones${missing ? `, ${missing} files missing or unreadable` : ""}`);
}

function normalizePath(p: string) {
  const out: string[] = [];
  for (const seg of p.split("/")) {
    if (seg === "..") out.pop();
    else if (seg && seg !== ".") out.push(seg);
  }
  return out.join("/");
}

async function importSamples() {
  const files = await pickFile("audio/*", true);
  let n = 0;
  for (const f of files) {
    const id = `u:${uid("s")}`;
    try { await app.addSample(f, id); } catch { continue; }
    userSamples.unshift({ pack: "user", id, name: f.name.replace(/\.[^.]+$/, ""), cat: "Your samples", sample: id });
    n++;
  }
  saveUserSamples();
  toast(`${n} samples added`);
  browser.section = "samples";
  app.render();
}

let generated: LibHit[] | undefined;
let generation = 0;
function readGenerated() {
  if (generated) return;
  generated = [];
  const version = ++generation;
  store.generated().then(entries => {
    if (version !== generation) return;
    generated = entries.reverse().map(({id,name}) => ({id,name,sample:id,pack:"user",cat:"Generated"}));
    if (browser.section === "samples") app.render();
  }).catch(() => {
    if (version === generation) generated = undefined;
    toast("Could not read generated samples", "error");
  });
}

export async function saveGenerated(name:string, audio:Blob) {
  const id = "u:" + Date.now() + "-" + uid("s");
  await store.saveGenerated(id,name,audio);
  generation++;
  generated = undefined;
  if (browser.section === "samples") app.render();
}

const USER_KEY = "openprod-user-samples";
const userSamples: LibHit[] = JSON.parse(localStorage.getItem(USER_KEY) ?? "[]");
const saveUserSamples = () => localStorage.setItem(USER_KEY, JSON.stringify(userSamples.slice(0, 500)));

// ---------- rows per section ----------

// Everything in the library that is ready to load, for the command search.
export function allSounds() {
  return (["instruments", "sounds", "drums"] as const).flatMap((s) => rows(s).filter((r) => !r.badge).map((r) => ({ ...r, section: s })));
}

function rows(section: Section = browser.section): Row[] {
  switch (section) {
    case "sounds":
      return SYNTH_PRESETS.map((pr) => ({ key: `p/${pr.name}`, name: pr.name, group: pr.cat, preview: () => previewPreset(pr.p), load: (n) => loadPreset(pr.name, pr.p, n) }));
    case "drums":
      return KITS.map((k) => ({ key: `k/${k.id}`, name: k.name, group: k.pack === "vcsl" ? "Recorded (VCSL)" : "Built in", badge: k.pack === "vcsl" ? "download" : undefined,
        preview: () => { const s = k.pads.bd; if (s && s.startsWith("factory:")) previewBuffer(s); }, load: (n) => loadKit(k.id, n) }));
    case "instruments": {
      loadVcsl();
      const v = browser.vInsts ?? [];
      return [...factoryInsts, ...v].map((i) => ({ key: i.id, name: i.name, group: i.pack === "vcsl" ? `VCSL: ${i.cat}` : i.cat, badge: i.approxMB ? `${browser.lite ? Math.max(1, Math.round(i.approxMB / Math.max(1, i.layers))) : i.approxMB} MB` : undefined,
        preview: () => previewInst(i), load: (n) => loadInst(i, n) }));
    }
    case "samples": {
      readGenerated();
      loadVcsl();
      const v = browser.vHits ?? [];
      return [...(generated ?? []), ...userSamples, ...factoryHits, ...v].map((s) => ({ key: s.id, name: s.pack === "vcsl" ? s.name.replace(/^[^:]*: /, "") : s.name, group: s.pack === "vcsl" ? `VCSL: ${s.name.split(":")[0]}` : s.pack === "user" ? s.cat : s.cat,
        preview: () => previewBuffer(s.sample), load: (n) => loadHit(s, n) }));
    }
    case "effects":
      return (Object.keys(FX_LABEL) as FxType[]).map((f) => ({ key: `fx/${f}`, name: FX_LABEL[f], group: "Built in", load: () => addFx(f) }));
    default:
      return [];
  }
}

function packsPanel() {
  return h("div", { class: "br-packs" },
    ...PACKS.map((p) => h("div", { class: "br-pack" },
      h("strong", null, p.name), h("span", { class: "lic" }, p.license),
      h("p", { class: "muted xs" }, p.about),
      h("a", { href: p.source, target: "_blank", rel: "noopener", class: "xs" }, "Source"))),
    h("div", { class: "glabel" }, "Bring your own"),
    button(h("span", null, icon("plus"), "Audio samples"), importSamples, { class: "sm" }),
    button(h("span", null, icon("plus"), "SFZ instrument folder"), importSfz, { class: "sm", title: "Pick the folder that holds the .sfz file and its samples" }),
    h("p", { class: "muted xs" }, "SFZ is the open format most free sample libraries use, including Freepats and many on sfzinstruments.github.io. Imported files stay in this browser."),
    h("label", { class: "xs" }, h("input", { type: "checkbox", checked: browser.lite, onchange: (e: Event) => { browser.lite = (e.target as HTMLInputElement).checked; app.render(); } }), "Light downloads (one velocity layer)"),
    button("Clear downloaded library samples", async () => {
      if (!confirm("Remove downloaded VCSL samples from this device? They download again when used.")) return;
      const n = await clearVcslCache();
      toast(`Removed ${n} cached samples`);
    }, { class: "xs ghost" }));
}

async function clearVcslCache() {
  const ids = [...app.samples.keys()].filter((k) => k.startsWith("vcsl:"));
  // The audio store is keyed by id; walk the known ids from the catalog.
  const c = [...(browser.vInsts ?? []).flatMap((i) => i.zones.map((z) => z.s)), ...(browser.vHits ?? []).map((h) => h.sample), ...ids];
  let n = 0;
  for (const id of new Set(c)) {
    if (await store.audio(`sample:${id}`).catch(() => undefined)) { await store.remove(`sample:${id}`).catch(() => {}); n++; }
  }
  return n;
}

export function browserView(): HTMLElement {
  const q = browser.query.trim().toLowerCase();
  const all = rows();
  const list = q ? all.filter((r) => `${r.name} ${r.group}`.toLowerCase().includes(q)) : all;
  const groups = new Map<string, Row[]>();
  for (const r of list) (groups.get(r.group) ?? groups.set(r.group, []).get(r.group)!).push(r);

  const items = h("div", { class: "br-items", tabIndex: 0 });
  if (browser.section === "packs") items.append(packsPanel());
  else if (browser.vError && (browser.section === "instruments" || browser.section === "samples")) items.append(h("p", { class: "muted xs br-note" }, browser.vError));
  for (const [g, rs] of groups) {
    const closed = browser.collapsed.has(g) && !q;
    items.append(h("div", { class: `br-group ${closed ? "closed" : ""}`, onclick: () => { closed ? browser.collapsed.delete(g) : browser.collapsed.add(g); app.render(); } }, icon(closed ? "right" : "down"), g, h("span", { class: "dim" }, String(rs.length))));
    if (closed) continue;
    for (const r of rs) {
      const glyph = browser.section === "effects" ? r.key.slice(3) as FxType
        : browser.section === "drums" ? "drums" : browser.section === "samples" ? "sample"
        : /harp/i.test(r.name) ? "harp" : /keys|piano|clav|organ/i.test(r.name + " " + g) ? "piano" : "synth";
      items.append(h("div", {
        class: `br-item ${browser.sel === r.key ? "sel" : ""}`, title: "Click to hear it. Double-click or press the arrow to load it onto the selected track.",
        onclick: () => { browser.sel = r.key; r.preview?.(); app.render(); },
        ondblclick: () => r.load(false),
      },
        icon(glyph), h("span", { class: "br-name" }, r.name),
        r.badge ? h("span", { class: "br-badge" }, r.badge) : null,
        h("span", { class: "br-acts" },
          button(icon("plus"), (e) => { e.stopPropagation(); r.load(true); }, { class: "xs ghost", title: "Load on a new track" }),
          button(icon("right"), (e) => { e.stopPropagation(); r.load(false); }, { class: "xs ghost", title: "Load onto the selected track" }))));
    }
  }
  if (!list.length && browser.section !== "packs") items.append(h("p", { class: "muted xs br-note" }, browser.section === "instruments" && !browser.vInsts && !browser.vError ? "Loading catalog..." : "Nothing matches."));

  const search = h("input", { class: "br-search", type: "search", placeholder: "Search sounds", value: browser.query,
    oninput: (e: Event) => { browser.query = (e.target as HTMLInputElement).value; renderSoon(); } }) as HTMLInputElement;

  return h("aside", { class: "browser" },
    h("div", { class: "br-top" }, search, button(icon("x"), () => toggleBrowser(false), { class: "xs ghost br-close", title: "Hide the browser (B)" })),
    h("div", { class: "br-body" },
      h("nav", { class: "br-cats" },
        h("div", { class: "glabel" }, "Library"),
        ...SECTIONS.map(([s, label]) => h("button", { class: `br-cat ${browser.section === s ? "on" : ""}`, onclick: () => { browser.section = s; app.render(); } }, label)),
        h("div", { class: "glabel" }, "Target"),
        h("div", { class: "br-target" }, app.track ? app.track.name : "No track")),
      items));
}

// Keep focus in the search box while typing.
let pendingRender = 0;
function renderSoon() {
  cancelAnimationFrame(pendingRender);
  pendingRender = requestAnimationFrame(() => {
    const had = document.activeElement?.classList.contains("br-search");
    app.render();
    if (had) {
      const s = document.querySelector<HTMLInputElement>(".br-search");
      if (s) { s.focus(); s.setSelectionRange(s.value.length, s.value.length); }
    }
  });
}
