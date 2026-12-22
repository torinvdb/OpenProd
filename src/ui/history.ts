import { app } from "./app.ts";
import { button, h, icon, toast } from "./dom.ts";
import { versions } from "../io/history.ts";
import { parseProject } from "../io/songs.ts";

export async function openHistory() {
  const all = app.songId ? await versions(app.songId).catch(() => []) : [];
  const ago = (t: number) => { const m = Math.round((Date.now() - t) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : new Date(t).toLocaleDateString(); };
  const d = h("dialog", { class: "song-dialog", "aria-label": "Earlier versions" }, h("div", { class: "song-line" }, h("h2", null, "Earlier versions"), button(icon("x"), () => d.close(), { class: "ghost", title: "Close" })),
    h("p", { class: "muted" }, all.length ? "Kept on this device. Going back can be undone." : "Nothing yet. A version is kept every few minutes while you work, and each time you save."),
    h("div", { class: "song-list" }, ...all.map((v) => button(h("span", null, `${ago(v.at)}${v.manual ? ", saved by you" : ""}`, h("em", { class: "muted" }, ` ${JSON.parse(v.json).tracks.length} tracks`)), () => {
      app.checkpoint();
      app.project = parseProject(v.json);
      app.stop();
      app.changed({ rebuild: true });
      app.compileAll();
      void app.ensureSamples().then(() => app.render());
      d.close();
      toast("Went back. Undo returns to where you were.");
    }))));
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}
