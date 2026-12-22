import { lastSong } from "../io/songs.ts";
import { songBar } from "./songBar.ts";
import { app } from "./app.ts";
import { h, icon } from "./dom.ts";
import { isBeat, rows } from "./beat.ts";
import { wordmark } from "../brand.ts";
import { needle } from "../record.ts";
import { reducedMotion } from "../motion.ts";

export type Route = "record" | "beat" | "guide" | "dj" | "sound" | "studio" | "resume";
export const simple = { active: false, page: 0 };
const modeKey = "openprod-mode";
export const narrowBeat = matchMedia("(max-width: 1019px)");

export function chooseMode(on: boolean) {
  simple.active = on;
  localStorage.setItem(modeKey, on ? "simple" : "studio");
  app.view = "session";
  app.rememberView();
  if (on) {
    app.engine.mode = "session";
    if (!app.engine.playing) app.engine.launchScene(0);
  }
  app.render();
}

const paths = {
  record: ["Record a song", "Voice and instruments", "mic"],
  beat: ["Make a beat", "Drums and rhythm", "piano"],
  guide: ["Produce a track", "Melody and arrangement", "sequence"],
  sound: ["Engineer sounds", "Synths and textures", "soundwave"],
  dj: ["DJ", "Mixing between tracks", "headphones"],
} as const;

export function choices(open: (route: Route, e: MouseEvent) => void) {
  if (location.hash.startsWith("#join=")) return h("p", { class: "resume" }, "Someone invited you to work on a song together. Start the studio to join.");
  let saved;
  try { saved = lastSong()?.project; } catch {
    return h("p", { role: "alert" }, "Song storage could not be read. Export your work before leaving.");
  }
  if (saved) {
    let resume = false;
    try { resume = localStorage.getItem(modeKey) === "simple" && isBeat(saved); } catch { /* boot handles unreadable saves */ }
    return h("p", { class: "resume" }, resume
      ? h("button", { class: "btn primary big", onclick: (e: MouseEvent) => open("resume", e) }, "Continue in Simple")
      : "Your last project opens in Studio.");
  }
  return h("section", { class: "choices", "aria-labelledby": "pick-title" },
    h("h2", { id: "pick-title" }, "What do you want to do?"),
    h("div", { class: "entry-grid" }, (Object.keys(paths) as (keyof typeof paths)[]).map(key => {
      const [title, hint, glyph] = paths[key];
      return h("button", { class: "entry-" + key, "aria-label": title, "aria-describedby": key + "-hint", onclick: (e: MouseEvent) => open(key, e) },
        icon(glyph), h("strong", null, title), h("span", { id: key + "-hint" }, hint));
    })));
}

export function modeButton() {
  return h("button", { class: "mode-btn", "data-control": "mode", onclick: () => chooseMode(!simple.active) },
    simple.active ? "Studio" : "Simple", icon("right"));
}

function edit(row: number, step: number) {
  const track = app.project.tracks[row], clip = track.slots[0]!;
  const { pitch, velocity } = rows[row];
  const t = step / 4;
  const index = clip.notes.findIndex(n => n.t === t && n.p === pitch);
  app.checkpoint(clip);
  if (index >= 0) clip.notes.splice(index, 1);
  else {
    clip.notes.push({ t, p: pitch, v: velocity, d: 0.2 });
    clip.notes.sort((a, b) => a.t - b.t);
    app.engine.audition(track.id, pitch, velocity, 0.2);
  }
  app.selTrack = track.id;
  app.selClip = clip.id;
  app.changed();
  app.save();
}

function arrows(e: KeyboardEvent, row: number, step: number) {
  const move: Record<string, number[]> = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1] };
  if (!move[e.key]) return;
  e.preventDefault();
  const [dy, dx] = move[e.key];
  row = Math.max(0, Math.min(3, row + dy));
  step = Math.max(0, Math.min(15, step + dx));
  if (narrowBeat.matches && simple.page !== Math.floor(step / 4)) {
    simple.page = Math.floor(step / 4);
    app.render();
  }
  document.querySelector<HTMLButtonElement>(`[data-control="step-${row}-${step}"]`)?.focus();
}

export function beatView(appearance: () => void) {
  const eng = app.engine, p = app.project;
  const narrow = narrowBeat.matches;
  const first = narrow ? simple.page * 4 : 0;
  const steps = Array.from({ length: narrow ? 4 : 16 }, (_, i) => i + first);
  const lit = (row: number, step: number) => p.tracks[row].slots[0]!.notes.some(n => n.t * 4 === step);
  const beats = [0, 1, 2, 3].map(i => h(narrow ? "button" : "div", {
    class: "beat-group", "data-control": "group-" + i,
    "aria-pressed": narrow ? String(simple.page === i) : undefined,
    onclick: narrow ? () => { simple.page = i; app.render(); } : undefined,
  }, "Beat " + (i + 1), narrow && h("span", { class: "beat-map", "aria-hidden": "true" },
    rows.map((_, r) => [0, 1, 2, 3].map(j => h("i", { class: lit(r, i * 4 + j) ? "lit" : "" }))))));
  const grid = h("div", { class: "steps" },
    h("div", { class: "step-numbers" }, h("span", null, "Sound"), steps.map(i => h("span", null, i + 1))),
    p.tracks.map((track, row) => {
      const { pitch, velocity } = rows[row];
      return h("div", { class: "beat-row", style: `--pad-color:var(--pad${row})` },
        h("button", { class: "sound-pad", "aria-label": "Hear " + track.name, "data-control": "pad-" + row,
          onclick: () => eng.audition(track.id, pitch, velocity, 0.2) }, icon("play"), track.name),
        steps.map(i => h("button", { class: "step", "data-control": `step-${row}-${i}`,
          "aria-label": `${track.name}, step ${i + 1}`, "aria-pressed": String(lit(row, i)),
          onkeydown: (e: KeyboardEvent) => arrows(e, row, i), onclick: () => edit(row, i) })));
    }));
  if (eng.playing && !reducedMotion()) {
    const markers = grid.querySelectorAll(".step-numbers span");
    let last = -1;
    const tick = () => {
      if (!grid.isConnected || !eng.playing) return;
      const i = Math.floor(eng.beat * 4) % 16;
      if (last !== i) {
        markers.forEach((el, j) => el.classList.toggle("now", j > 0 && i === first + j - 1));
        beats.forEach((el, j) => el.classList.toggle("now", j === Math.floor(i / 4)));
        last = i;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }
  return h("div", { class: "beat-page" },
    h("header", null, wordmark(eng.playing), h("span", null, "Simple"),
      h("button", { class: "simple-theme", title: "Appearance and themes", "aria-label": "Appearance and themes", onclick: appearance }, icon("palette")), modeButton()),
    songBar(),
    h("main", null,
      h("div", { class: "beat-title" }, h("h1", null, "Beat grid"),
        h("button", { class: "undo-beat", "data-control": "undo-beat", disabled: !app.canUndo, onclick: () => app.undo() }, icon("undo"), "Undo")),
      h("section", { class: "sequencer", "aria-label": "One bar drum loop" },
        h("div", { class: "beat-tools" },
          h("button", { class: "beat-play play", "data-control": "beat-play", onclick: () => app.toggle() },
            needle(eng.playing), eng.playing ? "Stop" : "Play"),
          h("span", null, p.bpm + " BPM"), h("span", null, "16 steps")),
        h("div", { class: "beat-groups" }, beats), grid),
      h("p", null, "Tap a step to add or remove a hit. Tap a sound to hear it.")));
}
