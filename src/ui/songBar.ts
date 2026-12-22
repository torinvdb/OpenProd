import { generator } from "./generator.ts";
import { demoProject, type Project } from "../core/project.ts";
import { deleteSong, openBook, readBook, saveError, writeSong } from "../io/songs.ts";
import { forget } from "../io/history.ts";
import { app } from "./app.ts";
import { button, h, icon } from "./dom.ts";
import { exportProject, openFile } from "./files.ts";
import { isBeat } from "./beat.ts";

export function songBar() {
  const title = app.project.name;
  return h("div", { class: "song-bar", role: "group", "aria-label": "Current song" },
    button("Songs", () => songs(), { title: "Song library" }),
    h("button", { class: "song-title", title: "Rename " + title, onclick: () => songs(true) }, title),
    h("span", { class: `save-state ${app.status === "Save failed" ? "bad" : ""}`, role: "status", title: app.status === "Save failed" ? saveError : app.status }, app.status),
    button("Save", () => app.save(true), { title: "Save on this device (Ctrl+S)" }));
}

function songs(rename = false) {
  const name = h("input", { value: app.project.name, maxLength: 160, "aria-label": "Song name" });
  const message = h("p", { role: "alert" });
  const list = h("div", { class: "song-list" }), room = h("p", { class: "muted xs" });
  const dialog = h("dialog", { class: "song-dialog", "aria-label": "Song library" });
  const action = (label: string, fn: () => void | Promise<void>) => button(label, async () => {
    try { await fn(); } catch (e) { message.textContent = e instanceof Error ? e.message : saveError; }
  });
  const title = () => {
    if (!name.value.trim()) throw new Error("Give your song a name.");
    return name.value.trim();
  };
  const keep = () => {
    if (!app.save(true)) throw new Error(saveError);
  };
  const open = (project: Project, id?: string) => {
    keep();
    app.setProject(project, true, id);
    app.engine.loop = null;
    app.selClip = null;
    app.view = "session";
    app.engine.mode = "session";
    if (isBeat(project)) app.engine.launchScene(0);
    else if (id) app.recallView();
    app.save();
    app.render();
    dialog.close();
  };
  const refresh = () => {
    const { songs } = readBook();
    list.replaceChildren(...songs.map(s => {
      const b = action(s.name, () => {
        if (app.songId === s.id) { dialog.close(); return; }
        open(s.project, s.id);
      });
      b.dataset.song = s.id;
      b.title = "Open " + s.name;
      if (s.id === app.songId) b.setAttribute("aria-current", "true");
      const drop = action("", async () => {
        if (!confirm(`Delete "${s.name}" and its earlier versions from this device? This cannot be undone.`)) return;
        await deleteSong(s.id);
        await forget(s.id);
        refresh();
      });
      drop.className = "btn xs ghost";
      drop.title = "Delete " + s.name;
      drop.append(icon("trash"));
      return h("div", { class: "song-item" }, b, s.id === app.songId ? null : drop);
    }));
  };
  const apply = action("Rename", () => {
    const next = title();
    app.project.name = next;
    app.render();
    keep();
    dialog.close();
  });
  name.onkeydown = e => { if (e.key === "Enter") apply.click(); };
  dialog.append(h("div", { class: "song-line" }, h("h2", null, "Songs on this device"), button(icon("x"), () => dialog.close(), { title: "Close library" })),
    h("div", { class: "song-line" }, name, apply),
    h("div", { class: "song-line" },
      action("New", () => open({ ...demoProject(), name: "Untitled", tracks: [] })),
      action("Generate music", () => generator((project, form) => {
        keep();
        const id = writeSong(project, undefined, true, false);
        open(project, id);
        if (form === "Song") {
          app.view = "arrange";
          app.engine.mode = "arrange";
        } else app.engine.launchScene(0);
        app.rememberView();
        app.render();
      })),
      action("Save as", () => {
        const next = title();
        keep();
        if (!app.save(true, next)) throw new Error(saveError);
        app.render();
        dialog.close();
      }),
      action("Duplicate", () => {
        keep();
        writeSong({ ...app.project, name: app.project.name + " copy" }, undefined, true, false);
        refresh();
      })),
    message, h("h3", null, "Open a song"), list, room,
    h("div", { class: "song-line" },
      action("Import project", async () => { dialog.close(); await openFile(); }),
      action("Export project", exportProject)));
  void navigator.storage?.estimate?.().then(({ usage = 0, quota = 0 }) => {
    const size = (n: number) => (n > 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
    if (quota) room.textContent = `Songs, recordings and samples use ${size(usage)} on this device. The browser allows up to ${size(quota)}.`;
  });
  // Another tab may have saved something since.
  void openBook().then(refresh, () => { message.textContent = "Song storage unavailable. Export to keep a copy."; });
  try { refresh(); } catch { message.textContent = "Song storage unavailable. Export to keep a copy."; }
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  if (rename) name.select();
}
