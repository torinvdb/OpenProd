import { app, type View } from "./app.ts";
import { button, download, h, icon, pickFile, toast } from "./dom.ts";
import { ALL_VIEWS, WORKSPACES, cleanLayout, dropWorkspace, keepWorkspace, layout, savedWorkspaces, setLayout, type Layout } from "./layout.ts";
import { action, allActions, comboOf, isCustom, keyOf, match, resetKeys, setKey, showKey } from "./actions.ts";
import { ask } from "./menu.ts";
import { toggleBrowser } from "./browser.ts";
import { keys } from "./keyboard.ts";
import { PRESETS, applyTheme, sanitize, theme } from "./theme.ts";
import { VIEW_INFO } from "./views.ts";

export type Tab = "workspace" | "bar" | "keys" | "look";
let tab: Tab = "workspace";
export const customizeTab = (t: Tab) => { tab = t; };

export function useWorkspace(name: string) {
  const w = WORKSPACES.find((x) => x.name === name);
  if (w) {
    setLayout(w);
    app.view = w.start;
    if (keys.open !== w.keys) { keys.open = w.keys; localStorage.setItem("openprod-keys", w.keys ? "1" : "0"); }
    toggleBrowser(w.browser && innerWidth > 900);
    return;
  }
  const own = savedWorkspaces().find((x) => x.name === name);
  if (!own) return;
  setLayout(own);
  if (!layout.views.includes(app.view)) app.view = layout.views[0];
  app.render();
}

// A little drawing of the screen a workspace makes.
function sketch(l: Layout & { browser?: boolean; keys?: boolean }) {
  return h("span", { class: `ws-map ${l.nav} ${l.dock} ${l.editor ? "" : "no-ed"}` }, h("i", { class: "m-top" }), l.nav === "side" ? h("i", { class: "m-nav" }) : null, l.browser ? h("i", { class: "m-snd" }) : null, h("i", { class: "m-main" }), l.editor ? h("i", { class: "m-ed" }) : null, l.keys ? h("i", { class: "m-keys" }) : null);
}

// A list that can be put in order by dragging or with the arrow buttons.
function sortable<T extends string>(items: T[], label: (t: T) => (Node | string)[], done: (t: T[]) => void, drop: (t: T) => void) {
  const row = (t: T, i: number) => {
    const move = (d: number) => { const n = [...items]; n.splice(i, 1); n.splice(i + d, 0, t); done(n); };
    const el = h("li", { draggable: true }, h("span", { class: "grab", "aria-hidden": "true" }, "\u22ee\u22ee"), ...label(t), h("span", { class: "grow" }),
      button(icon("up"), () => move(-1), { class: `xs ghost ${i ? "" : "disabled"}`, title: "Move up" }), button(icon("down"), () => move(1), { class: `xs ghost ${i < items.length - 1 ? "" : "disabled"}`, title: "Move down" }),
      button(icon("x"), () => drop(t), { class: "xs ghost", title: "Hide" }));
    el.addEventListener("dragstart", (e) => { e.dataTransfer!.setData("text/openprod-row", t); el.classList.add("moving"); });
    el.addEventListener("dragend", () => el.classList.remove("moving"));
    el.addEventListener("dragover", (e) => { if (e.dataTransfer!.types.includes("text/openprod-row")) { e.preventDefault(); el.classList.add("drop-above"); } });
    el.addEventListener("dragleave", () => el.classList.remove("drop-above"));
    el.addEventListener("drop", (e) => { e.preventDefault(); const k = e.dataTransfer!.getData("text/openprod-row") as T; if (k === t || !items.includes(k)) return; const n = items.filter((x) => x !== k); n.splice(n.indexOf(t), 0, k); done(n); });
    return el;
  };
  return h("ul", { class: "sorter" }, ...items.map(row));
}

const pick = <T extends string>(label: string, value: T, opts: [T, string][], set: (v: T) => void) => h("div", { class: "opt" }, h("span", null, label), h("div", { class: "seg" }, ...opts.map(([v, l]) => button(l, () => set(v), { class: `sm ${v === value ? "on" : ""}` }))));

export function customizePanel(close: () => void, look: () => void): HTMLElement {
  const put = (l: Partial<Layout>) => { setLayout(l); app.render(); };
  const own = savedWorkspaces();
  const body: Record<Tab, () => Node[]> = {
    workspace: () => [
      h("p", { class: "muted" }, "Pick a layout to start from, then change anything below. It stays on this device."),
      h("div", { class: "ws-cards" }, ...WORKSPACES.map((w) => h("button", { class: `ws-card ${layout.name === w.name ? "on" : ""}`, onclick: () => useWorkspace(w.name) }, sketch(w), h("strong", null, w.name), h("span", null, w.about))),
        ...own.map((w) => h("div", { class: `ws-card mine ${layout.name === w.name ? "on" : ""}` }, h("button", { onclick: () => useWorkspace(w.name) }, sketch(w), h("strong", null, w.name), h("span", null, "Yours")), button(icon("x"), () => { dropWorkspace(w.name); app.render(); }, { class: "xs ghost", title: `Delete ${w.name}` })))),
      h("div", { class: "cz-cols" },
        h("section", null, h("h3", null, "Views"),
          sortable(layout.views, (v) => [icon(VIEW_INFO[v].icon), h("span", null, VIEW_INFO[v].label)], (views) => put({ views }), (v) => { if (layout.views.length > 1) put({ views: layout.views.filter((x) => x !== v) }); else toast("Keep at least one view"); }),
          h("div", { class: "row" }, ...ALL_VIEWS.filter((v) => !layout.views.includes(v)).map((v: View) => button(h("span", null, icon("plus"), VIEW_INFO[v].label), () => put({ views: [...layout.views, v] }), { class: "sm" })))),
        h("section", null, h("h3", null, "Panels"),
          pick("Views are listed", layout.nav, [["side", "On the side"], ["top", "Along the top"]], (nav) => put({ nav })),
          pick("Names under icons", layout.labels ? "y" : "n", [["y", "Show"], ["n", "Hide"]], (v) => put({ labels: v === "y" })),
          pick("Editor opens", layout.dock, [["bottom", "Below"], ["right", "On the right"]], (dock) => put({ dock })),
          pick("Sound browser", layout.sounds, [["left", "Left"], ["right", "Right"]], (sounds) => put({ sounds })),
          pick("Timeline tracks", layout.lanes, [["small", "Small"], ["medium", "Medium"], ["large", "Large"]], (lanes) => put({ lanes })),
          pick("Help at the bottom", layout.hints ? "y" : "n", [["y", "Show"], ["n", "Hide"]], (v) => put({ hints: v === "y" })))),
      h("div", { class: "row gap" },
        button("Save as a workspace", () => ask("Name this workspace", WORKSPACES.some((w) => w.name === layout.name) ? "My workspace" : layout.name, (v) => { if (WORKSPACES.some((w) => w.name === v)) { toast("That name is taken by a built-in workspace", "error"); return; } keepWorkspace(v); app.render(); }), { class: "sm primary" }),
        button("Export", () => download(`${layout.name.toLowerCase().replace(/\W+/g, "-")}.openprod-workspace.json`, JSON.stringify({ layout, shortcuts: Object.fromEntries(allActions().filter((a) => isCustom(a.id)).map((a) => [a.id, keyOf(a.id)])), theme: theme() }, null, 2), "application/json"), { class: "sm", tip: "Layout, shortcuts and colors in one file, for another computer" }),
        button("Import", async () => {
          const [f] = await pickFile(".json,application/json");
          if (!f) return;
          try {
            const j = JSON.parse(await f.text());
            if (!j.layout) throw 0;
            Object.assign(layout, cleanLayout(j.layout)); keepWorkspace(layout.name);
            for (const [k, v] of Object.entries(j.shortcuts ?? {})) if (action(k) && typeof v === "string") setKey(k, v);
            if (j.theme) applyTheme(sanitize(j.theme));
            app.render();
          } catch { toast("That file is not a workspace", "error"); }
        }, { class: "sm" })),
    ],
    bar: () => {
      const rest = allActions().filter((a) => a.icon && !layout.tools.includes(a.id) && a.group !== "Go to");
      return [
        h("p", { class: "muted" }, "Choose the buttons at the top right. Play, stop, record and loop are always there."),
        h("div", { class: "cz-cols" },
          h("section", null, h("h3", null, "On the bar"), sortable(layout.tools.filter((t) => action(t)), (id) => { const a = action(id)!; return [icon(a.icon ?? "right"), h("span", null, a.label)]; }, (tools) => put({ tools }), (t) => put({ tools: layout.tools.filter((x) => x !== t) }))),
          h("section", null, h("h3", null, "Add a button"), h("div", { class: "tool-pick" }, ...rest.map((a) => button(h("span", null, icon(a.icon!), a.label), () => put({ tools: [...layout.tools, a.id] }), { class: "sm" }))))),
      ];
    },
    keys: () => {
      const list = h("div", { class: "key-list" });
      const fill = (q = "") => {
        const groups = new Map<string, Node[]>();
        for (const a of allActions()) {
          if (q && match(q, `${a.label} ${a.group} ${showKey(keyOf(a.id))}`) < 0) continue;
          const k = keyOf(a.id), b = button(k ? showKey(k) : "Set key", () => {
            b.textContent = "Press the keys...";
            b.classList.add("on");
            const grab = (e: KeyboardEvent) => {
              e.preventDefault(); e.stopPropagation();
              const c = comboOf(e);
              if (!c) return;
              document.removeEventListener("keydown", grab, true);
              if (c !== "escape") {
                const was = allActions().find((x) => x.id !== a.id && keyOf(x.id) === c);
                setKey(a.id, c === "delete" && k ? "" : c);
                if (was) toast(`${showKey(c)} was ${was.label}. It has no key now.`);
              }
              fill(search.value);
            };
            document.addEventListener("keydown", grab, true);
          }, { class: `xs key ${k ? "" : "ghost"}`, title: `Change the key for ${a.label}` });
          const row = h("div", { class: "key-row" }, h("span", null, a.label), isCustom(a.id) ? button("Reset", () => { setKey(a.id, null); fill(search.value); }, { class: "xs ghost" }) : null, b);
          (groups.get(a.group) ?? groups.set(a.group, []).get(a.group)!).push(row);
        }
        list.replaceChildren(...[...groups].map(([g, r]) => h("section", null, h("h3", null, g), ...r)));
      };
      const search = h("input", { type: "search", placeholder: "Find a command", "aria-label": "Find a command", oninput: () => fill(search.value) });
      fill();
      return [h("div", { class: "row gap" }, search, h("span", { class: "muted grow" }, "Click a key, then press the new one. Delete clears it. The letters A to ; play notes, so they are best left alone."), button("Reset all", () => { resetKeys(); fill(search.value); }, { class: "sm ghost" })), list];
    },
    look: () => [
      h("div", { class: "th-presets big" }, ...PRESETS.filter((p) => (p.group ?? "OpenProd") === "OpenProd").map((p) => h("button", { class: `th-preset ${p.name === theme().name ? "on" : ""}`, title: p.name, onclick: () => { applyTheme(structuredClone(p)); app.render(); } },
        h("span", { class: "th-sw", style: `background:${p.colors.bg1};border-color:${p.colors.line2}` }, h("i", { style: `background:${p.colors.bg3}` }), h("i", { style: `background:${p.colors.accent}` }), h("i", { style: `background:${p.colors.deckB}` })), h("span", null, p.name)))),
      h("div", { class: "row gap" }, button("All themes, colors, sizes and accessibility", look, { class: "primary" }), h("span", { class: "muted" }, `${PRESETS.length} themes. Every color, text size, corner and spacing can be changed.`))],
  };
  const tabs: [Tab, string][] = [["workspace", "Workspace"], ["bar", "Top bar"], ["keys", "Shortcuts"], ["look", "Look"]];
  return h("div", { class: "modal", onclick: (e: Event) => { if (e.target === e.currentTarget) close(); } },
    h("div", { class: "sheet wide customize", role: "dialog", "aria-label": "Customize" },
      h("header", null, h("h2", null, "Customize"), h("div", { class: "seg", role: "tablist" }, ...tabs.map(([t, l]) => h("button", { class: `btn sm ${t === tab ? "on" : ""}`, role: "tab", "aria-selected": String(t === tab), onclick: () => { tab = t; app.render(); } }, l))), button(icon("x"), close, { class: "ghost", title: "Close" })),
      h("div", { class: "cz-body" }, ...body[tab]())));
}
