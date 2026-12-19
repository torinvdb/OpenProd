import { app } from "./app.ts";
import { button, h, icon } from "./dom.ts";
import { needle } from "../record.ts";
import { SONGS, type Song } from "../songs/index.ts";

// Guided build: rebuilds an example song one step at a time, with a short note for each step.
export const guide = { song: null as Song | null, at: -1, open: false };

function goto(i: number) {
  const song = guide.song!;
  const was = app.engine.playing, mode = app.engine.mode;
  const p = song.start();
  for (let k = 0; k <= i; k++) song.steps[k].apply(p);
  guide.at = i;
  app.setProject(p);
  const s = song.steps[i];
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
  // Session steps play the newest scene; arrangement steps play the timeline.
  if (s?.view === "arrange" || s?.view === "master") app.engine.mode = "arrange";
  else if (s) {
    app.engine.mode = "session";
    const scene = Math.max(0, ...p.tracks.flatMap((t) => t.slots.map((c, si) => (c ? si : 0))));
    const t = p.tracks.find((x) => x.id === app.selTrack);
    const si = t ? t.slots.findIndex((c) => c?.id === app.selClip) : -1;
    app.engine.launchScene(si >= 0 ? si : scene);
  }
  if (was && mode === app.engine.mode) app.play();
  app.render();
}

export function startGuide(song: Song) {
  guide.song = song; guide.open = true;
  goto(0);
}

export function finishSong(song: Song) {
  guide.song = song;
  goto(song.steps.length - 1);
  guide.open = false;
  app.engine.mode = "arrange";
  app.render();
}

export function guideCard(): HTMLElement | null {
  const song = guide.song;
  if (!guide.open || !song) return null;
  const s = song.steps[guide.at];
  const n = song.steps.length;
  return h("aside", { class: "guide", role: "dialog", "aria-label": `Guided build: ${song.name}` },
    h("div", { class: "guide-top" },
      h("span", { class: "muted xs" }, `${song.name} · step ${guide.at + 1} of ${n}`),
      button(icon("x"), () => { guide.open = false; app.render(); }, { class: "xs ghost", title: "Close the guide" })),
    h("div", { class: "guide-bar" }, h("i", { style: `width:${((guide.at + 1) / n) * 100}%` })),
    h("h3", null, s?.title ?? ""),
    h("p", null, s?.say ?? ""),
    h("div", { class: "row gap" },
      button("Back", () => goto(Math.max(0, guide.at - 1)), { class: "sm ghost", active: false }),
      button(h("span", null, needle(app.engine.playing, "mini"), app.engine.playing ? "Stop" : "Listen"), () => app.toggle(), { class: "sm" }),
      guide.at < n - 1
        ? button("Next step", () => goto(guide.at + 1), { class: "sm primary" })
        : button("Play the whole track", () => { app.stop(); app.engine.mode = "arrange"; app.view = "arrange"; guide.open = false; app.play(0); }, { class: "sm primary" })));
}

export function songMenu(): HTMLElement {
  return h("div", { class: "song-menu" },
    ...SONGS.map((s) => h("div", { class: "song-row" },
      h("div", null, h("b", null, s.name), h("div", { class: "muted xs" }, s.about)),
      button("Build it step by step", () => startGuide(s), { class: "xs" }),
      button("Open finished", () => finishSong(s), { class: "xs ghost" }))));
}
