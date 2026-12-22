import { safeHue } from "./theme.ts";
import { app } from "./app.ts";
import { button, fader, h, icon, knob, peakDb, pickFile, toast } from "./dom.ts";
import { paintClip } from "./arrange.ts";
import { meter } from "./mixer.ts";
import { barLen } from "../core/time.ts";
import { needle } from "../record.ts";
import { defaultDrums, defaultSynth, newClip, newTrack, uid, type Clip, type Instrument, type Track } from "../core/project.ts";

export function trackKind(t: Track) {
  if (t.code !== undefined) return "Code";
  return { synth: "Synth", drums: "Drums", sampler: "Sampler", midi: "MIDI out", audio: "Audio", plugin: "Plugin" }[t.instrument.type];
}

export type TrackType = "audio" | "synth" | "drums" | "sampler" | "code" | "midi";
export function addTrack(kind: TrackType, undo = true) {
  if (undo) app.checkpoint();
  const p = app.project;
  const hue = (p.tracks.length * 67 + 20) % 360;
  const inst: Instrument = kind === "drums" ? { type: "drums", params: defaultDrums() }
    : kind === "sampler" ? { type: "sampler", params: { root: 60, a: 0.002, r: 0.2, gain: 0.8, loop: false } }
    : kind === "audio" ? { type: "audio", params: { input: "", mono: true, monitor: false } }
    : kind === "midi" ? { type: "midi", params: { port: "", channel: 1 } }
    : { type: "synth", params: defaultSynth() };
  const name = { synth: "Synth", drums: "Drums", sampler: "Sampler", code: "Code", midi: "MIDI", audio: "Audio" }[kind];
  const t = newTrack(`${name} ${p.tracks.filter((x) => x.name.startsWith(name)).length + 1}`, inst, hue, p.scenes.length);
  if (kind === "code") t.code = `// Patterns run in time with the transport. Ctrl+Enter to update.\nnote("c3 [eb3 g3] bb2 <f3 g3>")\n  .cutoff(1800)`;
  p.tracks.push(t);
  app.selTrack = t.id;
  app.changed({ rebuild: t });
  if (kind === "code") app.compile(t);
}

export function addTrackMenu() {
  return h("div", { class: "addtrack" },
    h("span", { class: "dim xs" }, "Add"),
    ...(["audio", "synth", "drums", "sampler", "code", "midi"] as const).map((k) =>
      button(h("span", null, icon("plus"), { audio: "Audio", synth: "Synth", drums: "Drums", sampler: "Sampler", code: "Code", midi: "MIDI out" }[k]), () => addTrack(k), { class: "ghost xs" })));
}

const dbFmt = (v: number) => (v <= -59.5 ? "-inf" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`);

// Launching a clip hands playback to the grid.
function toClips() {
  if (app.engine.mode === "session") return;
  if (app.engine.playing) app.stop();
  app.engine.mode = "session";
}

export function sessionView(): HTMLElement {
  const p = app.project, eng = app.engine;
  const grid = h("div", { class: "session", style: `--cols:${p.tracks.length}` });
  const select = (t: Track) => { app.selTrack = t.id; app.render(); };

  // Header row: one colored title per track, scenes column on the right.
  for (const t of p.tracks) {
    const sel = t.id === app.selTrack;
    grid.append(h("div", { class: `cell thead ${sel ? "sel" : ""}`, "data-track": t.id, style: `--hue:${safeHue(t.hue)}`, onclick: () => select(t), title: `${t.name} (${trackKind(t)})` },
      h("span", { class: "tname" }, t.name), h("span", { class: "tkind" }, trackKind(t))));
  }
  grid.append(h("div", { class: "cell thead master-head" }, h("span", { class: "tname" }, "Scenes")));

  p.scenes.forEach((scene, si) => {
    for (const t of p.tracks) {
      const clip = t.slots[si];
      const st = eng.slot(t.id);
      const playing = eng.playing && st.playing === si;
      const queued = st.queued === si;
      if (t.code !== undefined && !clip) {
        grid.append(h("div", { class: "cell slot code-slot", style: `--hue:${safeHue(t.hue)}` }, si === 0 ? h("span", { class: "dim xs" }, "live code") : null));
        continue;
      }
      const cell = h("div", {
        class: `cell slot ${clip ? "full" : ""} ${playing ? "playing" : ""} ${queued ? "queued" : ""} ${clip && clip.id === app.selClip ? "sel" : ""}`,
        "data-track": playing ? t.id : undefined,
        style: `--hue:${safeHue(clip?.color ?? t.hue)}`,
        onclick: () => {
          app.selTrack = t.id;
          if (!clip) {
            if (t.code !== undefined) return;
            if (t.instrument.type === "audio") { void loadLoop(t, si); return; }
            app.checkpoint();
            const c = newClip(`Clip ${si + 1}`, barLen(app.project.sig), t.hue);
            t.slots[si] = c;
            app.selClip = c.id;
            app.detail = "clip";
            app.changed();
            return;
          }
          app.selClip = clip.id;
          app.detail = "clip";
          app.render();
        },
        ondblclick: () => { if (clip) { toClips(); eng.launch(t.id, si); if (!eng.playing) app.play(); app.render(); } },
      });
      if (clip) {
        cell.append(
          button(needle(playing, "mini", `clip-${t.id}-${si}`), (e) => { e.stopPropagation(); toClips(); eng.launch(t.id, playing ? null : si); if (!eng.playing && !playing) app.play(); app.render(); }, { class: "launch", title: playing ? "Stop clip" : "Launch clip" }),
          h("span", { class: "clip-name" }, clip.name),
          clip.audio ? miniWave(clip) : miniRoll(clip.notes, clip.len),
        );
      } else {
        cell.append(h("span", { class: "slot-btn" }));
      }
      grid.append(cell);
    }
    grid.append(h("div", { class: "cell scene" },
      button(needle(eng.playing && p.tracks.some(t => t.slots[si] && eng.slot(t.id).playing === si), "mini"), () => { toClips(); eng.launchScene(si); if (!eng.playing) app.play(); app.render(); }, { class: "launch", title: `Launch ${scene}`, id: `[Scene].launch_${si + 1}` }),
      h("span", { class: "scene-name", contentEditable: "true", onblur: (e: Event) => { app.checkpoint(); p.scenes[si] = (e.target as HTMLElement).textContent?.trim() || scene; app.changed({ render: false }); } }, scene),
      h("span", { class: "dim xs" }, String(si + 1))));
  });

  // Stop row
  for (const t of p.tracks) grid.append(h("div", { class: "cell stopcell" }, t.code === undefined ? button(icon("stop"), () => { eng.launch(t.id, null); app.render(); }, { class: "launch ghost", title: "Stop track" }) : null));
  grid.append(h("div", { class: "cell stopcell scene-stop" }, button(h("span", null, icon("stop"), "Stop clips"), () => { for (const t of p.tracks) eng.launch(t.id, null); app.render(); }, { class: "xs ghost", title: "Stop all clips" })));

  // Mixer row, lined up under the clips.
  p.tracks.forEach((t, n) => grid.append(mixCell(t, n)));
  grid.append(masterCell());

  const addScene = button(h("span", null, icon("plus"), "Scene"), () => {
    app.checkpoint();
    p.scenes.push(String(p.scenes.length + 1));
    for (const t of p.tracks) t.slots.push(null);
    app.changed();
  }, { class: "ghost xs" });

  return h("div", { class: "view-session" }, h("div", { class: "subbar" }, addTrackMenu(), addScene), h("div", { class: "scroll" }, grid));
}

function mixCell(t: Track, n: number) {
  const eng = app.engine, ch = eng.channels.get(t.id);
  const id = (k: string) => `[${t.name}].${k}`;
  const dbEl = h("span", { class: "db" }, dbFmt(t.vol));
  const pct = (v: number) => `${Math.round(v * 100)}`;
  return h("div", { class: `cell mixcell ${t.id === app.selTrack ? "sel" : ""}`, "data-track": t.id, style: `--hue:${safeHue(t.hue)}` },
    h("div", { class: "mc-knobs" },
      knob({ label: "A", size: "s", value: t.sendA, min: 0, max: 1, id: id("send_a"), fmt: pct, onInput: (v) => { t.sendA = v; app.changed({ mix: true, render: false }); } }),
      knob({ label: "B", size: "s", value: t.sendB, min: 0, max: 1, id: id("send_b"), fmt: pct, onInput: (v) => { t.sendB = v; app.changed({ mix: true, render: false }); } }),
      knob({ label: "Pan", size: "s", value: t.pan, min: -1, max: 1, bipolar: true, def: 0, id: id("pan"), fmt: (v) => (Math.abs(v) < 0.02 ? "C" : v < 0 ? `${Math.round(-v * 50)}L` : `${Math.round(v * 50)}R`), onInput: (v) => { t.pan = v; app.changed({ mix: true, render: false }); } })),
    h("div", { class: "mc-fader" },
      fader({ value: t.vol, min: -60, max: 6, def: 0, id: id("volume"), label: `${t.name} volume`, onInput: (v) => { t.vol = v; dbEl.textContent = dbFmt(v); app.changed({ mix: true, render: false }); } }),
      ch ? meter(() => [peakDb(ch.meter)]) : null,
      h("div", { class: "mc-btns" },
        button(String(n + 1), () => { t.mute = !t.mute; app.changed({ mix: true }); }, { class: `xs act ${t.mute ? "" : "on"}`, title: t.mute ? "Track off (click to turn on)" : "Track on (click to mute)" }),
        button("S", () => { t.solo = !t.solo; app.changed({ mix: true }); }, { class: `xs solo ${t.solo ? "on" : ""}`, title: "Solo" }),
        dbEl)));
}

function masterCell() {
  const eng = app.engine, m = app.project.master;
  const dbEl = h("span", { class: "db" }, dbFmt(m.vol));
  return h("div", { class: "cell mixcell master-cell" },
    h("div", { class: "mc-knobs" }, h("span", { class: "dim xs" }, "Main")),
    h("div", { class: "mc-fader" },
      fader({ value: m.vol, min: -60, max: 6, def: 0, id: "[Master].volume", label: "Main volume", onInput: (v) => { m.vol = v; dbEl.textContent = dbFmt(v); app.changed({ mix: true, render: false }); } }),
      meter(() => [peakDb(eng.master.meterL), peakDb(eng.master.meterR)]),
      h("div", { class: "mc-btns" }, dbEl)));
}

// An empty slot on an audio track asks for a file. Loops follow the tempo of the song.
async function loadLoop(t: Track, si: number) {
  const [f] = await pickFile("audio/*");
  if (!f) return;
  const id = uid("aud"), name = f.name.replace(/\.[^.]+$/, "");
  let buf: AudioBuffer;
  try { buf = await app.addSample(f, id); } catch { toast("That file could not be read as audio", "error"); return; }
  // Take the tempo from the name, or assume a whole number of bars near the song's tempo.
  const said = Number(/(\d{2,3}(?:\.\d+)?)\s*bpm/i.exec(name)?.[1]), beats = buf.duration * (said >= 50 && said <= 220 ? said : app.project.bpm) / 60;
  const len = [4, 8, 16, 32, 64].reduce((a, b) => (Math.abs(Math.log(b / beats)) < Math.abs(Math.log(a / beats)) ? b : a));
  app.checkpoint();
  const c: Clip = { ...newClip(name.slice(0, 40), len, t.hue), audio: { s: id, off: 0, gain: 0, fadeIn: 0.002, fadeOut: 0.004, bpm: said >= 50 && said <= 220 ? said : Math.min(300, Math.max(30, (len * 60) / buf.duration)), warp: "stretch" } };
  t.slots[si] = c;
  app.selTrack = t.id; app.selClip = c.id; app.detail = "clip";
  app.changed({ audio: true });
}

function miniWave(c: Clip) {
  const el = h("canvas", { class: "miniroll", width: 220, height: 24 });
  requestAnimationFrame(() => paintClip(el, c, { len: c.len }, 220, 24, getComputedStyle(el).color));
  return el;
}

function miniRoll(notes: { t: number; d: number; p: number }[], len: number) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 100 20");
  svg.setAttribute("preserveAspectRatio", "none");
  svg.setAttribute("class", "miniroll");
  if (!notes.length) return svg;
  const lo = Math.min(...notes.map((n) => n.p)), hi = Math.max(...notes.map((n) => n.p));
  const range = Math.max(1, hi - lo);
  for (const n of notes) {
    const r = document.createElementNS("http://www.w3.org/2000/svg", "rect");
    r.setAttribute("x", String((n.t / len) * 100));
    r.setAttribute("width", String(Math.max(0.8, (n.d / len) * 100)));
    r.setAttribute("y", String(17 - ((n.p - lo) / range) * 15));
    r.setAttribute("height", "2.2");
    svg.appendChild(r);
  }
  return svg;
}
export { miniRoll };
