import { app } from "./app.ts";
import { button, h, icon } from "./dom.ts";
import { needle } from "../record.ts";
import { run, SONGS, type Song } from "../songs/index.ts";

// Revisiting an explanation keeps edits, the transport and pending layers intact.
export const guide = { song: null as Song | null, at: -1, built: -1, open: false };
let project: typeof app.project | null = null;

function goto(i: number) {
  const song = guide.song!;
  const p = app.project;
  if (p !== project) return;
  const s = song.steps[i];
  if (i > guide.built) {
    const count = p.tracks.length;
    s.apply(p);
    guide.built = i;
    app.engine.addLayer(p.tracks.slice(count), s.clip);
    app.attachSamples();
    void app.ensureSamples();
    app.changed({ render: false });
  }
  guide.at = i;
  if (s) {
    if (s.view) app.view = s.view;
    if (s.detail) app.detail = s.detail;
    const t = s.track ? p.tracks.find((x) => x.name === s.track) : p.tracks[p.tracks.length - 1];
    if (t) {
      app.selTrack = t.id;
      const c = s.clip ? t.slots.find((x) => x?.name === s.clip) : t.slots.find((x) => x);
      app.selClip = c?.id ?? null;
    }
  }
  app.render();
}

export function startGuide(song: Song) {
  guide.song = song;
  guide.built = -1;
  guide.open = false;
  project = song.start();
  app.setProject(project);
  app.engine.mode = "session";
  app.engine.loop = null;
  guide.open = true;
  goto(0);
}

export function finishSong(song: Song) {
  guide.open = false;
  guide.song = song;
  guide.at = song.steps.length - 1;
  project = null;
  app.setProject(run(song));
  app.engine.mode = "arrange";
  app.engine.loop = null;
  app.view = song.steps[guide.at].view ?? "arrange";
  app.render();
}

function listen() {
  // Night Drive begins with a tempo explanation and no playable clips.
  if (!app.project.tracks.length && guide.at === 0) goto(1);
  if (!app.engine.playing) app.play();
}

export function guideCard(): HTMLElement | null {
  const song = guide.song;
  if (!guide.open || !song || project !== app.project) return null;
  const s = song.steps[guide.at];
  const n = song.steps.length;
  const entry = app.engine.slots.get(app.selTrack)?.enterAt;
  return h("aside", { class: "guide", role: "dialog", "aria-label": `Guided build: ${song.name}` },
    h("div", { class: "guide-top" },
      h("span", { class: "muted xs" }, `${song.name} · step ${guide.at + 1} of ${n}`),
      button(icon("x"), () => { guide.open = false; app.render(); }, { class: "xs ghost", title: "Close the guide" })),
    h("div", { class: "guide-bar" }, h("i", { style: `width:${((guide.at + 1) / n) * 100}%` })),
    h("h3", null, s?.title ?? ""),
    h("p", null, s?.say ?? ""),
    entry !== undefined && app.engine.playing
      ? h("span", { class: "xs muted" }, `${app.track?.name} starts at bar ${entry / 4 + 1}`)
      : null,
    h("div", { class: "row gap" },
      button("Back", () => goto(Math.max(0, guide.at - 1)), { class: "sm ghost", active: false }),
      button(h("span", null, needle(app.engine.playing, "mini"), "Listen"), listen, { class: "sm" }),
      guide.at < n - 1
        ? button("Next step", () => goto(guide.at + 1), { class: "sm primary" })
        : button("Finish build", () => { guide.open = false; app.view = "arrange"; app.render(); }, { class: "sm primary" })));
}

export function songMenu(): HTMLElement {
  return h("div", { class: "song-menu" },
    ...SONGS.map((s) => h("div", { class: "song-row" },
      h("div", null, h("b", null, s.name), h("div", { class: "muted xs" }, s.about)),
      button("Build it step by step", () => startGuide(s), { class: "xs" }),
      button("Open finished", () => finishSong(s), { class: "xs ghost" }))));
}
