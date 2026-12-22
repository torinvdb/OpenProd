import { Synth } from "../core/instruments.ts";
import { safeHue } from "./theme.ts";
import { app } from "./app.ts";
import { button, fmtNum, peakDb, type IconName, h, icon, knob, pickFile, select, toast } from "./dom.ts";
import { FX_ABOUT, FX_DEFAULTS, FX_LABEL, FX_PARAM, FX_RANGES } from "../core/fx-spec.ts";
import { ampShape, compCurve, eqCurve, filterCurve, filterShape } from "./curves.ts";
import { AudioIn } from "../io/input.ts";
import { audioIn, importAudio, monitor, toggleRecord, rec } from "./recording.ts";
import { meter } from "./mixer.ts";
import { padName, uid, type FxType, type AudioParams, type SamplerParams, type SynthParams, type Track, type Wave } from "../core/project.ts";
import { holds } from "../core/sustain.ts";
import { noteName } from "../core/util.ts";
import { SYNTH_PRESETS } from "../sounds/presets.ts";
import { KITS, resolveKit } from "../sounds/library.ts";
import { browser, toggleBrowser } from "./browser.ts";
import { noteFxMenu, noteFxPanels } from "./noteFx.ts";
import { pluginDialog, pluginPanel } from "./plugins.ts";


const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0));
const sec = (v: number) => (v >= 1 ? `${v.toFixed(2)}s` : `${Math.round(v * 1000)}ms`);
const pct = (v: number) => `${Math.round(v * 100)}%`;

// big: Sound Design shows the synth with large curves.
export function deviceView(big = false): HTMLElement {
  const t = app.track;
  if (!t) return h("div", { class: "empty" }, "No track selected");
  return h("div", { class: "devices" }, ...noteFxPanels(t), instrumentPanel(t, big), ...t.fx.map((f, i) => fxPanel(t, i)), addFx(t));
}

function panel(title: string, hue: number, body: Node[], tools: Node[] = [], glyph?: IconName) {
  const symbol = glyph ?? (title === "Synth" ? "synth" : title === "Drum machine" ? "drums" : title.startsWith("Sampler") ? "sample" : "midi");
  return h("section", { class: "device", style: `--hue:${safeHue(hue)}` }, h("header", null, h("span", null, icon(symbol), " ", title), h("span", { class: "tools" }, ...tools)), h("div", { class: "dbody" }, ...body));
}

function group(label: string, ...items: Node[]) {
  return h("div", { class: "kgroup" }, h("div", { class: "glabel" }, label), h("div", { class: "krow" }, ...items));
}

function instrumentPanel(t: Track, big = false): HTMLElement {
  const ins = t.instrument;
  const id = (k: string) => `[${t.name}].${k}`;
  if (ins.type === "synth") {
    const p = ins.params;
    const k = (key: keyof SynthParams, label: string, min: number, max: number, extra: Partial<Parameters<typeof knob>[0]> = {}) =>
      knob({ label, value: p[key] as number, min, max, id: id(key), onInput: (v) => { (p[key] as number) = v;
        const inst = app.engine.channels.get(t.id)?.inst;
        if (inst instanceof Synth && ["gain", "cutoff", "res", "lfoRate"].includes(key)) inst.update();
        app.changed({ render: false }); }, ...extra });
    const waves: [Wave, string][] = [["sawtooth", "Saw"], ["square", "Square"], ["triangle", "Triangle"], ["sine", "Sine"], ["pulse", "Pulse 25%"], ["organ", "Organ"], ["vocal", "Vocal"]];
    const ws = (key: "wave1" | "wave2") => select(p[key], waves, (v) => { p[key] = v; if (key === "wave1") { delete p.harmonics; delete p.frameB; delete p.morph; } app.changed(); });
    return panel("Synth", t.hue, [
      group("Oscillators", h("div", { class: "stack" }, h("label", null, "Osc 1 ", ws("wave1")), h("label", null, "Osc 2 ", ws("wave2"))),
        k("mix", "Mix", 0, 1, { fmt: pct }), k("detune", "Detune", -50, 50, { bipolar: true, fmt: (v) => `${v.toFixed(0)}c` }),
        k("octave2", "Oct 2", -2, 2, { step: 1, bipolar: true, fmt: (v) => `${v > 0 ? "+" : ""}${v}` }), k("fm", "FM", 0, 1, { fmt: pct }),
        k("sub", "Sub", 0, 1, { fmt: pct }), k("noise", "Noise", 0, 1, { fmt: pct })),
      group("Voice", k("unison", "Unison", 1, 7, { step: 1, fmt: (v) => String(v) }), k("spread", "Spread", 0, 50, { fmt: (v) => `${v.toFixed(0)}c` }),
        k("glide", "Glide", 0, 0.5, { fmt: sec }), k("gain", "Level", 0, 1, { fmt: pct }),
        button(p.mono ? "Mono" : "Poly", () => { p.mono = !p.mono; app.changed(); }, { class: `sm ${p.mono ? "on" : ""}` })),
      group("Filter", select(p.filter, [["lowpass", "Low-pass"], ["highpass", "High-pass"], ["bandpass", "Band-pass"]], (v) => { p.filter = v; app.changed({ render: false }); }),
        k("cutoff", "Cutoff", 40, 18000, { curve: "log", fmt: hz }), k("res", "Res", 0.1, 25, { curve: "log", fmt: fmtNum }),
        filterShape(p, big), k("fenv", "Env amt", 0, 8000, { fmt: hz }), k("keytrack", "Key trk", 0, 1, { fmt: pct })),
      group("Amp envelope", ampShape(p, "a", "d", "s", "r", big), k("a", "Attack", 0.001, 4, { curve: "log", fmt: sec }), k("d", "Decay", 0.01, 4, { curve: "log", fmt: sec }), k("s", "Sustain", 0, 1, { fmt: pct }), k("r", "Release", 0.01, 6, { curve: "log", fmt: sec })),
      group("Filter envelope", ampShape(p, "fa", "fd", "fs", "fr", big), k("fa", "Attack", 0.001, 4, { curve: "log", fmt: sec }), k("fd", "Decay", 0.01, 4, { curve: "log", fmt: sec }), k("fs", "Sustain", 0, 1, { fmt: pct }), k("fr", "Release", 0.01, 6, { curve: "log", fmt: sec })),
      group("LFO", k("lfoRate", "Rate", 0.05, 20, { curve: "log", fmt: (v) => `${fmtNum(v)}Hz` }), k("lfoCutoff", "> Cutoff", 0, 1, { fmt: pct }), k("lfoPitch", "> Pitch", 0, 1, { fmt: pct })),
      group("Preset", presetSelect(t, p), button("Browse", () => { browser.section = "sounds"; toggleBrowser(true); }, { class: "xs ghost" })),
    ]);
  }
  if (ins.type === "drums") {
    const pads = ins.params.pads;
    const kitSel = select(KITS.find((k) => k.name === ins.params.kit)?.id ?? "", [["", ins.params.kit ?? "Custom"], ...KITS.map((k) => [k.id, k.name] as [string, string])], async (v) => {
      const kit = KITS.find((k) => k.id === v);
      if (!kit) return;
      app.checkpoint();
      ins.params.pads = await resolveKit(kit);
      ins.params.kit = kit.name;
      app.changed({ rebuild: t });
      const r = await app.ensureSamples(undefined, (d, n) => { if (n > 3 && d === n) toast(`${kit.name} ready`); });
      if (r.failed) toast(`${r.failed} samples could not be loaded`, "error");
      app.changed({ rebuild: t });
    }, "xs");
    return panel("Drum machine", t.hue, [
      h("div", { class: "kit-row" }, h("span", { class: "glabel" }, "Kit"), kitSel, button("Browse kits", () => { browser.section = "drums"; toggleBrowser(true); }, { class: "xs ghost" }),
        h("span", { class: "muted xs" }, `Sounds you pick in the browser go to the selected pad: ${padName(pads[app.selPad]?.name ?? "")}.`)),
      h("div", { class: "pads" }, ...pads.map((pad, i) => h("div", { class: `pad ${pad.sample ? "has-sample" : ""} ${app.selPad === i ? "sel" : ""}`, onclick: () => { if (app.selPad !== i) { app.selPad = i; app.render(); } } },
        h("div", { class: "pad-top" }, button(padName(pad.name), () => app.engine.audition(t.id, 36 + i, 0.9), { class: "padhit", title: `Play ${padName(pad.name)} (note ${noteName(36 + i)}, "${pad.name}" in code)` }), 
          button(icon("folder"), async () => {
            const [f] = await pickFile("audio/*");
            if (!f) return;
            const sid = uid("s");
            try { await app.addSample(f, sid); } catch { toast("Could not decode that audio file", "error"); return; }
            app.checkpoint(); pad.sample = sid; pad.name = f.name.replace(/\.[^.]+$/, "").slice(0, 8).toLowerCase() || pad.name;
            app.changed({ rebuild: t });
          }, { class: "xs ghost", title: "Replace this pad with an audio sample" }),
          pad.sample ? button(icon("x"), () => { app.checkpoint(); delete pad.sample; app.changed({ rebuild: t }); }, { class: "xs ghost", title: "Back to the synthesized sound" }) : null),
        h("div", { class: "krow" },
          knob({ label: "Tune", size: "s", value: pad.tune, min: -24, max: 24, bipolar: true, def: 0, fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(0)}`, onInput: (v) => { pad.tune = v; app.changed({ render: false }); } }),
          knob({ label: "Decay", size: "s", value: pad.decay, min: 0.1, max: 4, curve: "log", def: 1, fmt: (v) => `${v.toFixed(1)}x`, onInput: (v) => { pad.decay = v; app.changed({ render: false }); } }),
          knob({ label: "Level", size: "s", value: pad.level, min: 0, max: 1.5, fmt: pct, id: id(`pad${i + 1}_level`), onInput: (v) => { pad.level = v; app.changed({ render: false }); } })),
      ))),
    ]);
  }
  if (ins.type === "sampler") {
    const p = ins.params;
    const buf = p.sample ? app.samples.get(p.sample) : null;
    const zones = p.zones ?? [];
    if (zones.length) {
      const loaded = zones.filter((z) => app.samples.has(z.s)).length;
      return panel(p.name ? `Sampler: ${p.name}` : "Sampler", t.hue, [
        group("Instrument", h("div", { class: "stack" },
          h("strong", null, p.name ?? "Multisample"),
          h("span", { class: "muted xs" }, `${zones.length} zones, ${new Set(zones.map((z) => z.vlo)).size} velocity layers${loaded < zones.length ? `, ${loaded} loaded` : ""}`),
          button("Browse instruments", () => { browser.section = "instruments"; toggleBrowser(true); }, { class: "xs ghost" }))),
        group("Key map", keymap(zones.map((z) => [z.lo, z.hi, z.root]))),
        group("Play",
          knob({ label: "Attack", value: p.a, min: 0.001, max: 2, curve: "log", fmt: sec, onInput: (v) => { p.a = v; app.changed({ render: false }); } }),
          knob({ label: "Release", value: p.r, min: 0.01, max: 6, curve: "log", fmt: sec, onInput: (v) => { p.r = v; app.changed({ render: false }); } }),
          knob({ label: "Tone", value: p.cutoff ?? 20000, min: 200, max: 20000, curve: "log", fmt: (v) => (v >= 19900 ? "open" : hz(v)), onInput: (v) => { p.cutoff = v >= 19900 ? 0 : v; app.changed({ render: false }); } }),
          knob({ label: "Level", value: p.gain, min: 0, max: 1.5, fmt: pct, onInput: (v) => { p.gain = v; app.changed({ render: false }); } }),
          holdButton(p)),
      ]);
    }
    return panel("Sampler", t.hue, [
      group("Sample", button(buf ? `${buf.duration.toFixed(2)}s loaded` : "Load sample", async () => {
        const [f] = await pickFile("audio/*");
        if (!f) return;
        const sid = uid("s");
        try { await app.addSample(f, sid); } catch { toast("Could not decode that audio file", "error"); return; }
        app.checkpoint(); p.sample = sid; app.changed({ rebuild: t });
      }), h("span", { class: "muted sm" }, "Plays chromatically from the root note. Drop files here too.")),
      group("Play", knob({ label: "Root", value: p.root, min: 24, max: 96, step: 1, fmt: noteName, onInput: (v) => { p.root = v; app.changed({ render: false }); } }),
        knob({ label: "Attack", value: p.a, min: 0.001, max: 2, curve: "log", fmt: sec, onInput: (v) => { p.a = v; app.changed({ render: false }); } }),
        knob({ label: "Release", value: p.r, min: 0.01, max: 4, curve: "log", fmt: sec, onInput: (v) => { p.r = v; app.changed({ render: false }); } }),
        knob({ label: "Level", value: p.gain, min: 0, max: 1.5, fmt: pct, onInput: (v) => { p.gain = v; app.changed({ render: false }); } }),
        button(p.loop ? "Loop on" : "Loop off", () => { p.loop = !p.loop; app.changed(); }, { class: `sm ${p.loop ? "on" : ""}` }), p.loop ? h("span") : holdButton(p)),
    ]);
  }
  if (ins.type === "audio") return audioPanel(t, ins.params);
  if (ins.type === "plugin") return pluginPanel(t, t.id, ins.params, true);
  const p = ins.params;
  const outs = app.midi.outputs;
  return panel("MIDI out", t.hue, [
    group("Destination",
      outs.length ? select(p.port || outs[0].name || "", outs.map((o) => [o.name ?? o.id, o.name ?? o.id] as [string, string]), (v) => { p.port = v; app.changed({ render: false }); })
        : button("Connect MIDI", async () => { await app.midi.init(); app.render(); if (app.midi.error) toast(app.midi.error, "error"); }),
      knob({ label: "Channel", value: p.channel, min: 1, max: 16, step: 1, fmt: (v) => String(v), onInput: (v) => { p.channel = v; app.changed({ render: false }); } })),
    h("p", { class: "muted sm" }, "Clips and code on this track play another instrument: a hardware synth, or another DAW through a virtual MIDI port (IAC Driver on macOS, loopMIDI on Windows)."),
  ]);
}

const holdButton = (p: SamplerParams) => button("Hold long notes", () => { app.checkpoint(); p.hold = !holds(p); app.changed(); }, { class: `sm ${holds(p) ? "on" : ""}`, title: "Strings, winds and pads keep sounding for as long as the note lasts. Pianos and plucks still die away" });

function audioPanel(t: Track, p: AudioParams) {
  const list = select(p.input, [["", "Default input"]], (v) => { p.input = v; app.changed({ render: false }); void listen(); });
  list.setAttribute("aria-label", "Input");
  void AudioIn.devices().then((ds) => { for (const d of ds) list.append(h("option", { value: d.id, selected: d.id === p.input }, d.name)); });
  const mic = audioIn(), level = h("div", { class: "in-meter" });
  const listen = async () => {
    try { await mic.start(p.input, p.mono); monitor(t); app.render(); } catch (e) { toast(e instanceof Error ? e.message : String(e), "error"); }
  };
  if (mic.open) level.append(meter(() => [peakDb(mic.meter!)], "wide"));
  else level.append(button(h("span", null, icon("mic"), "Check the level"), listen, { class: "sm" }));
  return panel("Audio input", t.hue, [
    group("Input", h("div", { class: "stack" }, list, level)),
    group("Options", h("div", { class: "stack" },
      h("label", null, h("input", { type: "checkbox", checked: p.mono, onchange: (e: Event) => { p.mono = (e.target as HTMLInputElement).checked; app.changed({ render: false }); if (mic.open) void listen(); } }), "Mono (one mic or instrument)"),
      h("label", { title: "Wear headphones, or the speakers feed back into the mic" }, h("input", { type: "checkbox", checked: p.monitor, onchange: (e: Event) => { p.monitor = (e.target as HTMLInputElement).checked; app.changed({ render: false }); void listen(); } }), "Hear myself (use headphones)"))),
    group("Capture", h("div", { class: "stack" },
      button(h("span", null, icon("rec"), rec.on ? "Stop" : "Record"), () => toggleRecord(), { class: `rec-big ${rec.on ? "on" : ""}`, tip: "Records onto the timeline from the bar the playhead is in" }),
      button(h("span", null, icon("folder"), "Import audio"), async () => { const f = await pickFile("audio/*", true); if (f.length) await importAudio(f, { track: t }); }, { class: "sm ghost" }))),
  ], [], "mic");
}

function presetSelect(t: Track, p: SynthParams) {
  const s = h("select", { class: "sel xs" }, h("option", { value: "" }, "Choose..."),
    ...[...new Set(SYNTH_PRESETS.map((x) => x.cat))].map((cat) => h("optgroup", { label: cat },
      ...SYNTH_PRESETS.filter((x) => x.cat === cat).map((x) => h("option", { value: x.name }, x.name))))) as HTMLSelectElement;
  s.addEventListener("change", () => {
    const pr = SYNTH_PRESETS.find((x) => x.name === s.value);
    if (!pr) return;
    app.checkpoint();
    delete p.harmonics; delete p.frameB; delete p.morph; delete p.routes;
    Object.assign(p, pr.p);
    app.changed({ rebuild: t });
  });
  return s;
}

// Piano strip showing which keys each zone covers.
function keymap(zs: [number, number, number][]) {
  const c = h("canvas", { class: "keymap", width: 520, height: 46 }) as HTMLCanvasElement;
  requestAnimationFrame(() => {
    const g = c.getContext("2d")!;
    const lo = 21, hi = 108, w = c.width / (hi - lo + 1);
    const css = getComputedStyle(document.documentElement);
    g.fillStyle = css.getPropertyValue("--bg0"); g.fillRect(0, 0, c.width, c.height);
    for (let k = lo; k <= hi; k++) {
      const black = [1, 3, 6, 8, 10].includes(k % 12);
      g.fillStyle = black ? "#222" : "#ddd";
      g.fillRect((k - lo) * w, 30, w - 0.5, 16);
    }
    const acc = css.getPropertyValue("--accent");
    zs.forEach(([a, b, root], i) => {
      g.fillStyle = i % 2 ? acc : css.getPropertyValue("--muted");
      g.globalAlpha = 0.55;
      g.fillRect((Math.max(lo, a) - lo) * w, 4, (Math.min(hi, b) - Math.max(lo, a) + 1) * w - 1, 22);
      g.globalAlpha = 1;
      g.fillStyle = css.getPropertyValue("--text");
      g.fillRect((root - lo) * w + w / 2 - 1, 4, 2, 22);
    });
  });
  return c;
}

// The panel for one effect: its picture where a picture helps, then its knobs.
function fxPanel(t: Track, i: number): HTMLElement {
  const f = t.fx[i];
  const params = { ...FX_DEFAULTS[f.type], ...f.p };
  f.p = params;
  const fmt = (k: string) => (v: number) => {
    const u = FX_PARAM[k]?.[1];
    return k === "mode" ? ["Low", "High", "Band"][Math.round(v)] ?? "Low" : k === "pingpong" ? (v > 0.5 ? "On" : "Off")
      : k === "lowCut" && v < 21 ? "Off" : k === "highCut" && v > 19500 ? "Off" : k === "floor" && v < -59 ? "Silent"
      : u === "Hz" && k !== "rate" ? hz(v) : u === "dB" ? `${v > 0 && FX_RANGES[k][0] < 0 && FX_RANGES[k][1] > 0 ? "+" : ""}${v.toFixed(1)}` : u === "s" ? sec(v)
      : u === "beats" ? beatName(v) : FX_RANGES[k][1] === 1 && FX_RANGES[k][0] === 0 ? pct(v) : fmtNum(v);
  };
  let paint = () => {};
  const sync = new Map<string, (v: number) => void>();
  const set = (k: string, v: number) => { f.p[k] = v; app.engine.applyFx(t); app.changed({ render: false }); paint(); };
  const mk = (k: string) => {
    const [min, max, curve] = FX_RANGES[k], driven = t.auto?.some((l) => l.target === `fx:${f.id}:${k}` && l.points.length);
    const el = knob({ label: FX_PARAM[k][0], value: params[k], min, max, curve, def: FX_DEFAULTS[f.type][k],
      step: k === "mode" || k === "bits" || k === "pingpong" ? 1 : undefined, bipolar: min < 0 && max === -min, fmt: fmt(k), id: `[${t.name}].${f.type}${i + 1}_${k}`,
      onInput: (v) => set(k, v), sync: (fn) => sync.set(k, fn) });
    if (driven) el.classList.add("driven");
    return el;
  };
  const move = (d: number) => { const j = i + d; if (j < 0 || j >= t.fx.length) return; app.checkpoint(); [t.fx[i], t.fx[j]] = [t.fx[j], t.fx[i]]; app.changed({ rebuild: t }); };
  const names = Object.keys(FX_DEFAULTS[f.type]);
  const node = () => app.engine.channels.get(t.id)?.fx.find((n) => n.id === f.id);
  const poke = (k: string, v: number) => { sync.get(k)?.(v); set(k, v); };
  let body: Node[];
  if (f.type === "eq") {
    const c = eqCurve(t, f.p, poke);
    paint = c.draw;
    body = [c.el, h("div", { class: "krow eq-knobs" }, ...["lowCut", "low", "lowFreq", "mid", "midFreq", "midQ", "mid2", "mid2Freq", "mid2Q", "high", "highFreq", "highCut"].map(mk))];
  } else if (f.type === "comp" || f.type === "limiter") {
    const c = compCurve(f.type, f.p, () => node()?.level?.() ?? 0);
    paint = c.draw;
    body = [c.el, h("div", { class: "krow" }, ...names.map(mk))];
  } else if (f.type === "filter") {
    const c = filterCurve(f.p, poke);
    paint = c.draw;
    body = [c.el, h("div", { class: "krow" }, ...names.map(mk))];
  } else if (f.type === "duck") {
    const others = app.project.tracks.filter((x) => x !== t && x.instrument.type !== "midi");
    body = [h("label", { class: "stack" }, "Dips when this plays", select(f.key ?? "", [["", "Choose a track..."], ...others.map((x) => [x.id, x.name] as [string, string])], (v) => { app.checkpoint(); f.key = v || undefined; app.changed({ rebuild: t }); })), h("div", { class: "krow" }, ...names.map(mk))];
  } else if (f.type === "plugin" && f.plugin) body = [pluginPanel(t, f.id, f.plugin)];
  else body = [h("div", { class: "krow" }, ...names.map(mk))];
  const el = panel(f.plugin?.name ?? FX_LABEL[f.type], (t.hue + 30) % 360, body, [
    button(icon("power"), () => { app.checkpoint(); f.on = !f.on; app.changed({ rebuild: t }); }, { class: `xs ghost ${f.on ? "on" : ""}`, title: f.on ? "Bypass" : "Enable" }),
    button("<", () => move(-1), { class: "xs ghost", title: "Move left" }),
    button(">", () => move(1), { class: "xs ghost", title: "Move right" }),
    button(icon("x"), () => { app.checkpoint(); t.fx.splice(i, 1); t.auto = t.auto?.filter((l) => !l.target.startsWith(`fx:${f.id}:`)); app.changed({ rebuild: t }); }, { class: "xs ghost", title: "Remove" }),
  ], f.type);
  if (!f.on) el.classList.add("off");
  return el;
}

const beatName = (v: number) => ({ 0.125: "1/32", 0.25: "1/16", 0.5: "1/8", 0.75: "1/8 dot", 1: "1/4", 1.5: "1/4 dot", 2: "1/2", 4: "1 bar" })[Math.round(v * 1000) / 1000] ?? `${v.toFixed(2)} bt`;

export const FX_GROUPS: [string, FxType[]][] = [["Tone", ["eq", "filter", "drive", "crusher"]], ["Level", ["comp", "gate", "limiter", "duck"]], ["Space", ["reverb", "delay", "width"]], ["Movement", ["chorus", "phaser", "tremolo"]]];
export function addEffect(t: Track, type: FxType, at = t.fx.length) {
  app.checkpoint();
  const kick = type === "duck" ? app.project.tracks.find((x) => x !== t && /kick/i.test(x.name)) ?? app.project.tracks.find((x) => x !== t && x.instrument.type === "drums") : undefined;
  t.fx.splice(at, 0, { id: uid("f"), type, on: true, p: { ...FX_DEFAULTS[type] }, ...(kick ? { key: kick.id } : {}) });
  app.changed({ rebuild: t });
}

// Ready-made chains, each a starting point for one kind of sound.
type Step = [FxType, Record<string, number>];
export const CHAINS: { name: string; for: string; fx: Step[]; a?: number; b?: number }[] = [
  { name: "Lead vocal", for: "Clear, even and close", a: 0.16, b: 0.08, fx: [["gate", { open: -52, floor: -18, hold: 0.25 }], ["eq", { lowCut: 90, mid: -2.5, midFreq: 320, midQ: 1, mid2: 2, mid2Freq: 3800, high: 3, highFreq: 9500 }], ["comp", { threshold: -22, ratio: 3.5, attack: 0.006, release: 0.12, makeup: 5 }]] },
  { name: "Backing vocals", for: "Wide and behind the lead", a: 0.3, fx: [["eq", { lowCut: 180, mid: -3, midFreq: 500, high: 2 }], ["comp", { threshold: -26, ratio: 5, attack: 0.004, release: 0.14, makeup: 5 }], ["chorus", { rate: 0.35, depth: 0.003, mix: 0.3 }], ["width", { width: 1.5, monoBelow: 150 }]] },
  { name: "Acoustic guitar", for: "Open, no boom", a: 0.12, fx: [["eq", { lowCut: 85, low: -2, lowFreq: 180, mid: -1.5, midFreq: 400, high: 2.5, highFreq: 8000 }], ["comp", { threshold: -20, ratio: 2.5, attack: 0.018, release: 0.18, makeup: 2.5 }]] },
  { name: "Electric guitar", for: "Warm drive and room", a: 0.1, fx: [["drive", { amount: 0.22, tone: 5200, mix: 0.7 }], ["eq", { lowCut: 95, mid: 1.5, midFreq: 900, highCut: 11000 }]] },
  { name: "Bass", for: "Solid and centered", fx: [["comp", { threshold: -20, ratio: 4, attack: 0.02, release: 0.16, makeup: 4 }], ["drive", { amount: 0.08, tone: 4000, mix: 0.35 }], ["width", { width: 1, monoBelow: 160 }]] },
  { name: "Drum bus", for: "Glue and snap", fx: [["comp", { threshold: -16, ratio: 3, attack: 0.025, release: 0.1, makeup: 2.5 }], ["drive", { amount: 0.06, tone: 14000, mix: 0.4 }]] },
  { name: "Pads and keys", for: "Soft, wide and out of the way", a: 0.25, fx: [["eq", { lowCut: 140, mid: -2, midFreq: 350 }], ["chorus", { rate: 0.4, depth: 0.004, mix: 0.3 }], ["width", { width: 1.35, monoBelow: 180 }]] },
];
export function applyChain(t: Track, name: string) {
  const c = CHAINS.find((x) => x.name === name);
  if (!c) return;
  app.checkpoint();
  t.fx = c.fx.map(([type, p]) => ({ id: uid("f"), type, on: true, p: { ...FX_DEFAULTS[type], ...p } }));
  t.auto = t.auto?.filter((l) => !l.target.startsWith("fx:"));
  if (c.a !== undefined) t.sendA = c.a;
  if (c.b !== undefined) t.sendB = c.b;
  app.changed({ rebuild: t });
}

function addFx(t: Track) {
  return h("div", { class: "addfx" }, h("div", { class: "addfx-head" }, h("span", { class: "glabel" }, "Add effect"),
      h("label", { class: "xs" }, "or a chain ", (() => { const s = select("", [["", "Choose..."], ...CHAINS.map((c) => [c.name, `${c.name}: ${c.for.toLowerCase()}`] as [string, string])], (v) => { if (v && (!t.fx.length || confirm(`Replace the effects on ${t.name} with "${v}"?`))) applyChain(t, v); }, "xs"); s.setAttribute("aria-label", "Effect chain"); return s; })())),
    h("div", { class: "addfx-cols" }, noteFxMenu(t), ...FX_GROUPS.map(([g, types]) => h("div", null, h("div", { class: "dim xs" }, g),
      ...types.map((type) => button(h("span", null, icon(type), " ", FX_LABEL[type]), () => addEffect(t, type), { class: "sm ghost", tip: FX_ABOUT[type] })))),
      h("div", null, h("div", { class: "dim xs" }, "More"), button(h("span", null, icon("plugin"), " Plugin..."), pluginDialog, { class: "sm ghost", tip: "Add an effect or instrument made for browsers" }))));
}
