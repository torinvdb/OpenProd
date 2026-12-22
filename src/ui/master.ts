import { inheritRender, readRender, renders } from "../io/render-info.ts";
import { app } from "./app.ts";
import { button, download, h, icon, knob, pickFile, select, toast } from "./dom.ts";
import { EXPORT_FORMATS, MIME, decodeFile, encodeAudio, extOf, type ExportFormat } from "../io/audio.ts";
import { addBufferToLibrary } from "./dj.ts";
import { needle } from "../record.ts";
import { drawWave } from "./wave.ts";
import type { MasterReport } from "../master/match.ts";

const st = {
  mix: null as AudioBuffer | null, mixName: "",
  ref: null as AudioBuffer | null, refName: "",
  out: null as AudioBuffer | null, report: null as MasterReport | null,
  target: -14, amount: 1, ceiling: -1, width: 1, tone: 0.5, glue: 0.4, monoBass: 0,
  busy: false, playing: null as AudioBufferSourceNode | null, which: "out" as "mix" | "out",
};

const PRESETS: [string, string][] = [["-14", "Streaming (-14 LUFS)"], ["-16", "Apple Music, podcasts (-16)"], ["-11", "Loud streaming (-11)"], ["-9", "Club (-9)"], ["-7", "Club, very loud (-7)"]];

async function decode(f: File) {
  const bytes = await f.arrayBuffer(), info = readRender(new Uint8Array(bytes));
  const b = await decodeFile(app.ctx, bytes, f.name);
  if (info) renders.set(b, info);
  return b;
}
export const exportPref = { format: (localStorage.getItem("openprod-export-format") ?? "wav24") as ExportFormat };
export function setExportFormat(f: ExportFormat) { exportPref.format = f; localStorage.setItem("openprod-export-format", f); }
const chans = (b: AudioBuffer) => [b.getChannelData(0).slice(), (b.numberOfChannels > 1 ? b.getChannelData(1) : b.getChannelData(0)).slice()];

function resample(b: AudioBuffer, sr: number): Promise<AudioBuffer> {
  if (b.sampleRate === sr) return Promise.resolve(b);
  const off = new OfflineAudioContext(2, Math.ceil(b.duration * sr), sr);
  const s = off.createBufferSource(); s.buffer = b; s.connect(off.destination); s.start();
  return off.startRendering();
}

async function run() {
  if (!st.mix) return;
  st.busy = true; app.render();
  const source = st.mix, sr = source.sampleRate;
  const ref = st.ref ? await resample(st.ref, sr) : null;
  const w = new Worker(new URL("../master/master.worker.ts", import.meta.url), { type: "module" });
  const ch = chans(source), rch = ref ? chans(ref) : undefined;
  w.postMessage({ ch, sr, opt: { reference: rch, targetLufs: st.target, amount: st.amount, ceiling: st.ceiling, width: st.width, tone: st.tone, glue: st.glue, monoBass: st.monoBass } }, [...ch, ...(rch ?? [])].map((c) => c.buffer));
  w.onmessage = (e) => {
    w.terminate();
    st.busy = false;
    if (e.data.error) { toast(e.data.error, "error"); app.render(); return; }
    const out: Float32Array[] = e.data.out;
    const b = app.ctx.createBuffer(2, out[0].length, sr);
    b.copyToChannel(out[0] as Float32Array<ArrayBuffer>, 0); b.copyToChannel(out[1] as Float32Array<ArrayBuffer>, 1);
    st.out = inheritRender(b, source); st.report = e.data.report;
    app.render();
  };
}

function audition(which: "mix" | "out") {
  st.playing?.stop();
  const b = which === "mix" ? st.mix : st.out;
  if (!b) return;
  const offset = st.playing ? (app.ctx.currentTime - (st.playing as AudioBufferSourceNode & { t0: number }).t0) % b.duration : 0;
  const s = app.ctx.createBufferSource() as AudioBufferSourceNode & { t0: number };
  s.buffer = b;
  s.connect(app.ctx.destination);
  s.start(0, offset);
  s.t0 = app.ctx.currentTime - offset;
  st.playing = s; st.which = which;
  app.render();
}

const lufs = (v: number) => (isFinite(v) ? v.toFixed(1) : "-inf");

export function masterView(): HTMLElement {
  const r = st.report;
  const drop = (label: string, name: string, onFile: (f: File) => void, extra?: Node) => {
    const z = h("div", { class: "dropzone" }, h("div", { class: "glabel" }, label), h("div", null, name || "Drop an audio file or "), button(name ? "Replace" : "Choose file", async () => { const [f] = await pickFile("audio/*"); if (f) onFile(f); }, { class: "sm" }), extra ?? null);
    z.addEventListener("dragover", (e) => { e.preventDefault(); z.classList.add("drop"); });
    z.addEventListener("dragleave", () => z.classList.remove("drop"));
    z.addEventListener("drop", (e) => { e.preventDefault(); z.classList.remove("drop"); const f = e.dataTransfer?.files[0]; if (f) onFile(f); });
    return z;
  };
  const setMix = async (f: File) => { try { st.mix = await decode(f); st.mixName = f.name; st.out = null; st.report = null; app.render(); } catch { toast("Could not decode that file", "error"); } };
  const setRef = async (f: File) => { try { st.ref = await decode(f); st.refName = f.name; app.render(); } catch { toast("Could not decode that file", "error"); } };

  return h("div", { class: "view-master" },
    h("div", { class: "master-in" },
      drop("Your mix", st.mixName, setMix, button("Use this project", async () => {
        toast("Rendering the arrangement...");
        st.mix = await app.render_offline(); st.mixName = `${app.project.name} (rendered)`; st.out = null; st.report = null; app.render();
      }, { class: "sm ghost" })),
      drop("Reference track (optional)", st.refName, setRef, st.ref ? button("Remove", () => { st.ref = null; st.refName = ""; app.render(); }, { class: "sm ghost" }) : h("span", { class: "muted sm" }, "A finished song you want yours to sound like.")),
      h("div", { class: "master-opts" },
        st.ref ? h("p", { class: "muted sm" }, "Matching tone, width and loudness to the reference.") : h("label", null, "Loudness ", select(String(st.target), PRESETS, (v) => { st.target = Number(v); })),
        h("div", { class: "krow" },
          st.ref ? knob({ label: "Match", value: st.amount, min: 0, max: 1, fmt: (v) => `${Math.round(v * 100)}%`, onInput: (v) => { st.amount = v; } }) : null,
          knob({ label: "Ceiling dBTP", value: st.ceiling, min: -3, max: -0.1, fmt: (v) => v.toFixed(1), onInput: (v) => { st.ceiling = v; } }),
          knob({ label: "Width", value: st.width, min: 0, max: 1.6, def: 1, fmt: (v) => `${Math.round(v * 100)}%`, onInput: (v) => { st.width = v; } }),
          st.ref ? null : knob({ label: "Tone", value: st.tone, min: 0, max: 1, def: 0.5, fmt: (v) => `${Math.round(v * 100)}%`, onInput: (v) => { st.tone = v; } }),
          knob({ label: "Glue", value: st.glue, min: 0, max: 1, def: 0.4, fmt: (v) => `${Math.round(v * 100)}%`, onInput: (v) => { st.glue = v; } }),
          knob({ label: "Mono bass", value: st.monoBass, min: 0, max: 200, def: 0, fmt: (v) => (v < 20 ? "Off" : `${Math.round(v)} Hz`), onInput: (v) => { st.monoBass = v < 20 ? 0 : v; } })),
        button(st.busy ? "Mastering..." : "Master it", run, { class: `primary ${!st.mix || st.busy ? "disabled" : ""}` }))),
    r ? h("div", { class: "master-out" },
      h("div", { class: "stats" },
        stat("Before", `${lufs(r.before.lufs)} LUFS`, `peak ${r.before.truePeak.toFixed(1)} dBTP`),
        stat("After", `${lufs(r.after.lufs)} LUFS`, `peak ${r.after.truePeak.toFixed(1)} dBTP`),
        r.limiter ? stat("Limiter", `${r.limiter.maxReductionDb.toFixed(1)} dB`, `glue ${(r.glueDb ?? 0).toFixed(1)} dB, limiter average ${r.limiter.avgReductionDb.toFixed(2)} dB`) : null,
        r.reference ? stat("Reference", `${lufs(r.reference.lufs)} LUFS`, "") : null),
      st.mix && st.out ? waves(st.mix, st.out) : null,
      r.curve.length ? curveChart(r.curve) : null,
      h("div", { class: "row gap" },
        button(h("span", null, needle(!!st.playing && st.which === "mix"), "Original"), () => audition("mix"), { class: `sm ${st.playing && st.which === "mix" ? "on" : ""}` }),
        button(h("span", null, needle(!!st.playing && st.which === "out"), "Master"), () => audition("out"), { class: `sm ${st.playing && st.which === "out" ? "on" : ""}` }),
        button("Stop", () => { st.playing?.stop(); st.playing = null; app.render(); }, { class: "sm ghost" }),
        h("span", { class: "grow" }),
        select(exportPref.format, EXPORT_FORMATS, (v) => setExportFormat(v), "sm"),
        button("Export", () => { if (!st.out) return; const e = extOf(exportPref.format); download(`${(st.mixName || "master").replace(/\.[^.]+$/, "")}-master.${e}`, encodeAudio(chans(st.out), st.out.sampleRate, exportPref.format, st.out), MIME[e]); }, { class: "sm" }),
        button("Send to DJ library", async () => { if (!st.out) return; const t = await addBufferToLibrary(st.out, `${(st.mixName || "Master").replace(/\.[^.]+$/, "").replace(/ \(rendered\)$/, "")} (master)`, ""); if (t) toast(`Added to the DJ library: ${t.bpm.toFixed(1)} BPM, ${t.key} ${t.keyName}`); }, { class: "sm ghost", title: "Analyse it and add it to the DJ library" })),
    ) : h("div", { class: "master-out empty col" }, icon("master"), h("strong", null, st.mix ? "Ready. Press Master it" : "Choose your mix to begin"),
      h("ol", { class: "steps-list" }, h("li", null, "Pick a mix: this project or an audio file."), h("li", null, "Set how loud it should be, or add a song to match."), h("li", null, "Press Master it, then compare before and after.")),
      h("span", { class: "muted" }, "It all runs in this browser. Nothing is uploaded.")));
}

function stat(label: string, big: string, small: string) {
  return h("div", { class: "stat" }, h("div", { class: "glabel" }, label), h("div", { class: "big" }, big), h("div", { class: "muted sm" }, small));
}

// The whole song before and after, on the same scale.
function waves(mix: AudioBuffer, out: AudioBuffer) {
  const row = (label: string, b: AudioBuffer, cls: string) => {
    const c = h("canvas", { class: `song-wave ${cls}`, role: "img", "aria-label": `${label} waveform` });
    requestAnimationFrame(() => {
      const w = c.clientWidth, hh = c.clientHeight, dpr = devicePixelRatio || 1, g = c.getContext("2d")!;
      if (!w) return;
      c.width = w * dpr; c.height = hh * dpr;
      g.fillStyle = getComputedStyle(c).color;
      drawWave(g, b, 0, b.duration, 0, 0, c.width, c.height);
    });
    return h("div", { class: "song-wave-row" }, h("span", { class: "glabel" }, label), c);
  };
  return h("div", { class: "song-waves" }, row("Before", mix, "was"), row("After", out, "now"));
}

function curveChart(curve: MasterReport["curve"]) {
  const w = 700, hh = 170, ns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(ns, "svg");
  svg.setAttribute("viewBox", `0 0 ${w} ${hh}`);
  svg.setAttribute("class", "curve");
  const x = (f: number) => 30 + (Math.log(f / 25) / Math.log(18000 / 25)) * (w - 40);
  const y = (db: number) => hh / 2 - (db / 12) * (hh / 2 - 12);
  for (const db of [-12, -6, 0, 6, 12]) {
    const l = document.createElementNS(ns, "line");
    l.setAttribute("x1", "30"); l.setAttribute("x2", String(w)); l.setAttribute("y1", String(y(db))); l.setAttribute("y2", String(y(db)));
    l.setAttribute("class", db === 0 ? "zero" : "gridl");
    svg.appendChild(l);
    const t = document.createElementNS(ns, "text"); t.setAttribute("x", "0"); t.setAttribute("y", String(y(db) + 4)); t.textContent = `${db > 0 ? "+" : ""}${db}`;
    svg.appendChild(t);
  }
  for (const [key, cls] of [["mid", "mid"], ["side", "side"]] as const) {
    const p = document.createElementNS(ns, "polyline");
    p.setAttribute("points", curve.map((c) => `${x(c.freq)},${y(c[key])}`).join(" "));
    p.setAttribute("class", cls);
    svg.appendChild(p);
  }
  for (const c of curve) {
    const t = document.createElementNS(ns, "text"); t.setAttribute("x", String(x(c.freq) - 10)); t.setAttribute("y", String(hh - 2));
    t.textContent = c.freq >= 1000 ? `${c.freq / 1000}k` : String(c.freq);
    svg.appendChild(t);
  }
  return h("div", { class: "curve-wrap" }, h("div", { class: "glabel" }, "EQ applied (mid in colour, side in grey)"), svg);
}
