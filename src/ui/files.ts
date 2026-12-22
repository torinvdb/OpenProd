import { portable, unpack } from "../io/portable.ts";
import { inheritRender } from "../io/render-info.ts";
import { SONGS } from "../songs/index.ts";
import { finishSong, startGuide } from "./guide.ts";
import { app } from "./app.ts";
import { button, download, h, icon, pickFile, select, setLearnHook, toast } from "./dom.ts";
import { clipOf, demoProject, defaultSynth, newClip, newTrack } from "../core/project.ts";
import { encodeWav } from "../io/wav.ts";
import { EXPORT_FORMATS, MIME, encodeAudio, extOf } from "../io/audio.ts";
import { openHistory } from "./history.ts";
import { audioIn, measureDelay, recPrefs, saveRecPrefs } from "./recording.ts";
import { exportPref, setExportFormat } from "./master.ts";
import { addBufferToLibrary } from "./dj.ts";
import { zip } from "../io/zip.ts";
import { exportDawproject, importDawproject, type Stem } from "../io/dawproject.ts";
import { readSmf, writeSmf } from "../io/smf.ts";
import { importMixxxMapping } from "../io/midi.ts";
import { Controls } from "../core/controls.ts";
import { Bridge } from "../io/bridge.ts";
import { played } from "../core/midi-fx.ts";
import { ceilBar } from "../core/time.ts";
import { limit } from "../master/limiter.ts";

export const bridge = new Bridge();
const chans = (b: AudioBuffer) => [b.getChannelData(0), b.numberOfChannels > 1 ? b.getChannelData(1) : b.getChannelData(0)];
const safe = (s: string) => s.replace(/[^\w\- ]+/g, "").trim() || "openprod";

async function renderStems(): Promise<Stem[]> {
  const stems: Stem[] = [];
  for (const t of app.project.tracks) {
    if (t.instrument.type === "midi") continue;
    toast(`Rendering ${t.name}...`);
    const b = await app.render_offline({ only: new Set([t.id]) });
    stems.push({ trackId: t.id, wav: encodeWav(chans(b), b.sampleRate, 24), seconds: b.duration, sampleRate: b.sampleRate });
  }
  return stems;
}

export async function openFile() {
  const [f] = await pickFile(".json,.openprod,.dawproject,.mid,.midi");
  if (!f) return;
  const buf = new Uint8Array(await f.arrayBuffer());
  try {
    if (/\.dawproject$/i.test(f.name)) {
      const { project, skipped } = await importDawproject(buf, demoProject());
      project.name = f.name.replace(/\.dawproject$/i, "");
      app.setProject(project);
      toast(skipped.length ? `Imported. Not carried over: ${skipped.slice(0, 4).join(", ")}${skipped.length > 4 ? "..." : ""}` : "Imported");
    } else if (/\.midi?$/i.test(f.name)) {
      const smf = readSmf(buf);
      app.checkpoint();
      const p = app.project;
      // An empty song takes over the tempo and the time signatures of the file.
      if (!p.tracks.length) app.engine.retime(() => { p.bpm = smf.bpm; p.sig = smf.sig ?? [4, 4]; p.tempo = smf.tempo; p.sigs = smf.sigs; });
      for (const tr of smf.tracks) {
        const len = ceilBar(p, Math.max(...tr.notes.map((n) => n.t + n.d)));
        const t = newTrack(tr.name, { type: "synth", params: defaultSynth() }, (p.tracks.length * 67) % 360, p.scenes.length);
        t.slots[0] = newClip(tr.name, len, t.hue, tr.notes);
        t.lane.push({ clip: t.slots[0].id, start: 0, len });
        p.tracks.push(t);
      }
      app.changed({ rebuild: true });
      toast(`Added ${smf.tracks.length} track${smf.tracks.length === 1 ? "" : "s"} from ${f.name}`);
    } else {
      const p = await unpack(new TextDecoder().decode(buf), app.ctx);
      app.setProject(p);
    }
  } catch (e) {
    toast(e instanceof Error ? e.message : String(e), "error");
  }
}

export function saveFile() {
  app.save(true);
}

export async function exportProject() {
  const name = safe(app.project.name);
  download(`${name}.openprod`, await portable(app.project), "application/json");
}

export function fileMenu(): HTMLElement {
  const p = app.project;
  const item = (label: string, f: () => void | Promise<void>, hint = "") => h("button", { class: "mi", onclick: async () => { close(); try { await f(); } catch (e) { toast(e instanceof Error ? e.message : String(e), "error"); } } }, h("span", null, label), h("span", { class: "muted xs" }, hint));
  const menu = h("div", { class: "menu" },
    h("div", { class: "glabel" }, "Project"),
    item("New", () => { if (confirm("Start a new, empty project? Save first if you want to keep this one.")) app.setProject({ ...demoProject(), name: "Untitled", tracks: [] }); }),
    item("Demo project", () => app.setProject(demoProject())),
    item("Open...", openFile, ".openprod, .dawproject, .mid"),
    h("div", { class: "glabel" }, "Example songs"),
    ...SONGS.flatMap((song) => [
      item(`Build "${song.name}" step by step`, () => startGuide(song), "guided"),
      item(`Open "${song.name}"`, () => finishSong(song), "finished"),
    ]),
    item("Save", saveFile, "Ctrl+S"),
    item("Earlier versions", openHistory, "go back"),
    item("Export project", exportProject, ".openprod with samples"),
    h("div", { class: "glabel" }, "Export"),
    h("label", { class: "mi fmt" }, h("span", null, "Audio format"), select(exportPref.format, EXPORT_FORMATS, (v) => setExportFormat(v), "xs")),
    item("Mixdown", async () => {
      toast("Rendering...");
      const b = await app.render_offline();
      // The live limiter is a fast compressor; the export gets a true brickwall at the master ceiling.
      const e = extOf(exportPref.format);
      download(`${safe(p.name)}.${e}`, encodeAudio(limit(chans(b), b.sampleRate, p.master.ceiling), b.sampleRate, exportPref.format, b), MIME[e]);
    }, "the arrangement, in the format above"),
    item("Mixdown to DJ library", async () => {
      toast("Rendering...");
      const b = await app.render_offline();
      const out = limit(chans(b), b.sampleRate, p.master.ceiling);
      const buf = app.ctx.createBuffer(2, out[0].length, b.sampleRate);
      out.forEach((c, i) => buf.copyToChannel(c as Float32Array<ArrayBuffer>, i));
      const t = await addBufferToLibrary(inheritRender(buf, b), p.name);
      if (t) toast(`In the DJ library: ${t.bpm.toFixed(1)} BPM, ${t.key} ${t.keyName}`);
    }, "render, analyse, ready to mix"),
    item("Stems (zip of WAVs)", async () => {
      const stems = await renderStems();
      const files: Record<string, Uint8Array> = {};
      for (const s of stems) files[`${safe(p.tracks.find((t) => t.id === s.trackId)!.name)}.wav`] = s.wav;
      download(`${safe(p.name)}-stems.zip`, zip(files), "application/zip");
    }, "for Ableton, FL, Logic, Pro Tools"),
    item("DAWproject", () => download(`${safe(p.name)}.dawproject`, exportDawproject(p), "application/zip"), "Bitwig, Studio One, Cubase"),
    item("DAWproject with audio", async () => download(`${safe(p.name)}.dawproject`, exportDawproject(p, await renderStems()), "application/zip"), "notes plus rendered stems"),
    item("MIDI file", () => {
      const tracks = p.tracks.map((t) => {
        const notes = t.lane.flatMap((pl) => {
          const c = clipOf(t, pl.clip);
          if (!c) return [];
          return played(t.noteFx, p.key, c, pl).map((n) => ({ ...n, t: pl.start + n.t }));
        });
        return { name: t.name, notes };
      }).filter((t) => t.notes.length);
      download(`${safe(p.name)}.mid`, writeSmf({ ppq: 480, bpm: p.bpm, sig: p.sig, tempo: p.tempo, sigs: p.sigs, tracks }), "audio/midi");
    }, "arrangement, one track each"),
  );
  const close = () => { menu.remove(); document.removeEventListener("pointerdown", outside, true); };
  const outside = (e: Event) => { if (!menu.contains(e.target as Node)) close(); };
  setTimeout(() => document.addEventListener("pointerdown", outside, true));
  return menu;
}

export function settingsPanel(onClose: () => void): HTMLElement {
  const m = app.midi;
  const panel = h("div", { class: "modal" }, h("div", { class: "sheet" },
    h("header", null, h("h2", null, "Connections"), button(icon("x"), onClose, { class: "ghost" })),
    h("section", null, h("h3", null, "Audio"),
      h("p", { class: "muted sm" }, `Sample rate ${app.ctx.sampleRate} Hz, output latency ${Math.round(((app.ctx.outputLatency || 0) + app.ctx.baseLatency) * 1000)} ms.`),
      outputSelect()),
    recordingSection(),
    h("section", null, h("h3", null, "MIDI"),
      !m.access ? button("Connect MIDI devices", async () => { await m.init(); if (m.error) toast(m.error, "error"); app.render(); }) : h("div", null,
        h("div", { class: "glabel" }, "Inputs"),
        m.inputs.length ? h("ul", null, ...m.inputs.map((i) => h("li", null, i.name))) : h("p", { class: "muted sm" }, "No MIDI inputs found."),
        h("label", { class: "row" }, h("input", { type: "checkbox", checked: m.clockIn, onchange: (e: Event) => { m.clockIn = (e.target as HTMLInputElement).checked; } }), "Follow incoming MIDI clock (tempo, start, stop)"),
        h("div", { class: "glabel" }, "Send MIDI clock to"),
        m.outputs.length ? h("div", null, ...m.outputs.map((o) => h("label", { class: "row" }, h("input", { type: "checkbox", checked: m.clockOutputs.has(o.id), onchange: (e: Event) => { (e.target as HTMLInputElement).checked ? m.clockOutputs.add(o.id) : m.clockOutputs.delete(o.id); } }), o.name ?? o.id)))
          : h("p", { class: "muted sm" }, "No MIDI outputs found."),
        h("div", { class: "glabel" }, "Controller mapping"),
        h("div", { class: "row gap" },
          button(m.learning ? "Move a control on your device..." : "MIDI learn", () => {
            onClose();
            toast("Click any knob, fader or button, then move a control on your device. Press Esc to finish.");
            setLearnHook((id) => { m.learn(id); toast(`Now move a control for ${Controls.get(id)?.label ?? id}`); });
            const done = (e: KeyboardEvent) => { if (e.key === "Escape") { setLearnHook(null); m.learn(null); document.removeEventListener("keydown", done); toast("MIDI learn off"); } };
            document.addEventListener("keydown", done);
          }),
          button("Import Mixxx mapping", async () => {
            const [f] = await pickFile(".xml");
            if (!f) return;
            const r = importMixxxMapping(await f.text());
            m.bindings.push(...r.bindings);
            m.save();
            toast(`${r.name}: ${r.bindings.length} controls mapped${r.skipped ? `, ${r.skipped} scripted controls skipped` : ""}`);
            app.render();
          }),
          m.bindings.length ? button(`Clear ${m.bindings.length} bindings`, () => { m.bindings = []; m.save(); app.render(); }, { class: "ghost" }) : null),
        h("p", { class: "muted sm" }, "Mixxx mappings use the same control names as OpenProd's DJ decks, so the plain controls of most of its 300+ mappings work. Script-driven jog wheels and LEDs need MIDI learn for now."))),
    h("section", null, h("h3", null, "OSC bridge"),
      h("p", { class: "muted sm" }, "Run ", h("code", null, "npx openprod bridge"), " to talk to TouchOSC, Max, Pure Data, TouchDesigner, Resolume and other OSC apps. Send /openprod/control/<control> <0..1> to move anything."),
      h("div", { class: "row gap" },
        bridge.status === "on" ? button("Disconnect", () => bridge.disconnect()) : button("Connect to bridge", () => bridge.connect()),
        h("span", { class: "muted sm" }, bridge.status))),
    h("section", null, h("h3", null, "Other apps"),
      h("ul", { class: "sm" },
        h("li", null, "Ableton Live, FL Studio, Logic, Reaper: export stems or a MIDI file, or route MIDI out through a virtual port and sync with MIDI clock."),
        h("li", null, "Bitwig, Studio One, Cubase: File, Export, DAWproject keeps tracks, clips, notes and mixer levels."),
        h("li", null, "Rekordbox, Traktor, Serato, Engine DJ, VirtualDJ: export the DJ library from the DJ view."),
        h("li", null, "Hardware synths and drum machines: MIDI out tracks plus MIDI clock out."))),
  ));
  panel.addEventListener("pointerdown", (e) => { if (e.target === panel) onClose(); });
  return panel;
}

// Sound takes time to go out and come back. A take is moved back by that much so it lines up with the song.
function recordingSection() {
  const mic = audioIn(), reported = Math.round(mic.delay * 1000);
  const line = recPrefs.measured !== null ? `Measured round trip: ${Math.round(recPrefs.measured * 1000)} ms. Takes are moved back by this much.`
    : reported ? `The browser reports ${reported} ms. Measuring is more exact.` : "Takes are lined up with the delay the browser reports. Measuring is more exact.";
  return h("section", null, h("h3", null, "Recording"), h("p", { class: "muted sm" }, line),
    h("div", { class: "row gap" },
      h("label", null, "Count-in ", select(String(recPrefs.count), [["0", "None"], ["1", "1 bar"], ["2", "2 bars"]], (v) => { recPrefs.count = Number(v); saveRecPrefs(); })),
      recPrefs.measured === null ? h("label", null, "Fine tune (ms) ", h("input", { type: "number", class: "num-in", min: -200, max: 200, value: String(recPrefs.offset), onchange: (e: Event) => { recPrefs.offset = Math.min(200, Math.max(-200, Number((e.target as HTMLInputElement).value) || 0)); saveRecPrefs(); } })) : null,
      button("Measure the delay", async () => {
        toast("Playing five short clicks. Hold the microphone near the speaker.");
        try { toast(`Measured ${Math.round((await measureDelay()) * 1000)} ms`); } catch (e) { toast(e instanceof Error ? e.message : String(e), "error"); }
        app.render();
      }, { class: "sm" }),
      recPrefs.measured !== null ? button("Use the reported delay", () => { recPrefs.measured = null; saveRecPrefs(); app.render(); }, { class: "sm ghost" }) : null));
}

function outputSelect() {
  const ctx = app.ctx as AudioContext & { setSinkId?: (id: string) => Promise<void>; sinkId?: string };
  if (!ctx.setSinkId) return h("p", { class: "muted sm" }, "This browser plays through the system default output.");
  const s = select("", [["", "System default output"]], async (v) => { await ctx.setSinkId!(v).catch(() => toast("Could not switch output", "error")); });
  navigator.mediaDevices?.enumerateDevices().then((ds) => {
    for (const d of ds.filter((x) => x.kind === "audiooutput" && x.deviceId !== "default")) s.append(h("option", { value: d.deviceId, selected: d.deviceId === ctx.sinkId }, d.label || "Output device"));
  });
  return h("label", null, "Output ", s);
}
