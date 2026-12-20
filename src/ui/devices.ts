import { Synth } from "../core/instruments.ts";
import { safeHue } from "./theme.ts";
import { app } from "./app.ts";
import { button, fmtNum, type IconName, h, icon, knob, pickFile, select, toast } from "./dom.ts";
import { FX_DEFAULTS, FX_LABEL, FX_RANGES } from "../core/fx.ts";
import { uid, type FxType, type SynthParams, type Track, type Wave } from "../core/project.ts";
import { noteName } from "../core/util.ts";
import { SYNTH_PRESETS } from "../sounds/presets.ts";
import { KITS, resolveKit } from "../sounds/library.ts";
import { browser, toggleBrowser } from "./browser.ts";

const hz = (v: number) => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : v.toFixed(0));
const sec = (v: number) => (v >= 1 ? `${v.toFixed(2)}s` : `${Math.round(v * 1000)}ms`);
const pct = (v: number) => `${Math.round(v * 100)}%`;

export function deviceView(): HTMLElement {
  const t = app.track;
  if (!t) return h("div", { class: "empty" }, "No track selected");
  return h("div", { class: "devices" }, instrumentPanel(t), ...t.fx.map((f, i) => fxPanel(t, i)), addFx(t));
}

function panel(title: string, hue: number, body: Node[], tools: Node[] = [], glyph?: IconName) {
  const symbol = glyph ?? (title === "Synth" ? "synth" : title === "Drum machine" ? "drums" : title.startsWith("Sampler") ? "sample" : "midi");
  return h("section", { class: "device", style: `--hue:${safeHue(hue)}` }, h("header", null, h("span", null, icon(symbol), " ", title), h("span", { class: "tools" }, ...tools)), h("div", { class: "dbody" }, ...body));
}

function group(label: string, ...items: Node[]) {
  return h("div", { class: "kgroup" }, h("div", { class: "glabel" }, label), h("div", { class: "krow" }, ...items));
}

function instrumentPanel(t: Track): HTMLElement {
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
        k("fenv", "Env amt", 0, 8000, { fmt: hz }), k("keytrack", "Key trk", 0, 1, { fmt: pct })),
      group("Amp envelope", k("a", "Attack", 0.001, 4, { curve: "log", fmt: sec }), k("d", "Decay", 0.01, 4, { curve: "log", fmt: sec }), k("s", "Sustain", 0, 1, { fmt: pct }), k("r", "Release", 0.01, 6, { curve: "log", fmt: sec })),
      group("Filter envelope", k("fa", "Attack", 0.001, 4, { curve: "log", fmt: sec }), k("fd", "Decay", 0.01, 4, { curve: "log", fmt: sec }), k("fs", "Sustain", 0, 1, { fmt: pct }), k("fr", "Release", 0.01, 6, { curve: "log", fmt: sec })),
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
      group("Kit", kitSel, button("Browse", () => { browser.section = "drums"; toggleBrowser(true); }, { class: "xs ghost" }),
        h("span", { class: "muted xs" }, `Selected pad: ${pads[app.selPad]?.name ?? ""}. Samples from the browser go there.`)),
      h("div", { class: "pads" }, ...pads.map((pad, i) => h("div", { class: `pad ${pad.sample ? "has-sample" : ""} ${app.selPad === i ? "sel" : ""}`, onclick: () => { if (app.selPad !== i) { app.selPad = i; app.render(); } } },
        button(pad.name, () => app.engine.audition(t.id, 36 + i, 0.9), { class: "padhit", title: `Play ${pad.name} (note ${noteName(36 + i)})` }),
        h("div", { class: "krow" },
          knob({ label: "Tune", size: "s", value: pad.tune, min: -24, max: 24, bipolar: true, def: 0, fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(0)}`, onInput: (v) => { pad.tune = v; app.changed({ render: false }); } }),
          knob({ label: "Decay", size: "s", value: pad.decay, min: 0.1, max: 4, curve: "log", def: 1, fmt: (v) => `${v.toFixed(1)}x`, onInput: (v) => { pad.decay = v; app.changed({ render: false }); } }),
          knob({ label: "Level", size: "s", value: pad.level, min: 0, max: 1.5, fmt: pct, id: id(`pad${i + 1}_level`), onInput: (v) => { pad.level = v; app.changed({ render: false }); } })),
        h("div", { class: "row" },
          button(pad.sample ? "Sample" : "Load", async () => {
            const [f] = await pickFile("audio/*");
            if (!f) return;
            const sid = uid("s");
            try { await app.addSample(f, sid); } catch { toast("Could not decode that audio file", "error"); return; }
            app.checkpoint(); pad.sample = sid; pad.name = f.name.replace(/\.[^.]+$/, "").slice(0, 8).toLowerCase() || pad.name;
            app.changed({ rebuild: t });
          }, { class: "xs ghost", title: "Replace this pad with an audio sample" }),
          pad.sample ? button(icon("x"), () => { app.checkpoint(); delete pad.sample; app.changed({ rebuild: t }); }, { class: "xs ghost", title: "Back to the synthesized sound" }) : null),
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
          knob({ label: "Level", value: p.gain, min: 0, max: 1.5, fmt: pct, onInput: (v) => { p.gain = v; app.changed({ render: false }); } })),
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
        button(p.loop ? "Loop on" : "Loop off", () => { p.loop = !p.loop; app.changed(); }, { class: `sm ${p.loop ? "on" : ""}` })),
    ]);
  }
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

function fxPanel(t: Track, i: number): HTMLElement {
  const f = t.fx[i];
  const params = { ...FX_DEFAULTS[f.type], ...f.p };
  f.p = params;
  const fmt = (k: string) => (v: number) =>
    ["freq", "midFreq", "lowCut", "highCut", "tone", "damp"].includes(k) ? hz(v)
      : ["low", "mid", "high", "threshold", "makeup"].includes(k) ? `${v.toFixed(1)}dB`
      : ["attack", "release", "size", "depth"].includes(k) ? sec(v)
      : k === "time" ? `${v.toFixed(2)} beat`
      : k === "mode" ? ["LP", "HP", "BP"][Math.round(v)] ?? "LP"
      : ["mix", "feedback", "amount", "lfo", "pingpong"].includes(k) ? pct(v)
      : fmtNum(v);
  const knobs = Object.keys(FX_DEFAULTS[f.type]).map((k) => {
    const [min, max, curve] = FX_RANGES[k];
    return knob({ label: k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()), value: params[k], min, max, curve, def: FX_DEFAULTS[f.type][k],
      step: k === "mode" || k === "bits" ? 1 : undefined, bipolar: ["low", "mid", "high"].includes(k), fmt: fmt(k), id: `[${t.name}].${f.type}${i + 1}_${k}`,
      onInput: (v) => { f.p[k] = v; app.engine.applyFx(t); app.changed({ render: false }); } });
  });
  const move = (d: number) => { const j = i + d; if (j < 0 || j >= t.fx.length) return; app.checkpoint(); [t.fx[i], t.fx[j]] = [t.fx[j], t.fx[i]]; app.changed({ rebuild: t }); };
  return panel(FX_LABEL[f.type], (t.hue + 30) % 360, [h("div", { class: "krow" }, ...knobs)], [
    button(icon("power"), () => { app.checkpoint(); f.on = !f.on; app.changed({ rebuild: t }); }, { class: `xs ghost ${f.on ? "on" : ""}`, title: f.on ? "Bypass" : "Enable" }),
    button("<", () => move(-1), { class: "xs ghost", title: "Move left" }),
    button(">", () => move(1), { class: "xs ghost", title: "Move right" }),
    button(icon("x"), () => { app.checkpoint(); t.fx.splice(i, 1); app.changed({ rebuild: t }); }, { class: "xs ghost", title: "Remove" }),
  ], f.type);
}

function addFx(t: Track) {
  return h("div", { class: "addfx" }, h("div", { class: "glabel" }, "Add effect"),
    ...(Object.keys(FX_LABEL) as FxType[]).map((type) => button(h("span", null, icon(type), " ", FX_LABEL[type]), () => {
      app.checkpoint();
      t.fx.push({ id: uid("f"), type, on: true, p: { ...FX_DEFAULTS[type] } });
      app.changed({ rebuild: t });
    }, { class: "sm ghost" })));
}
