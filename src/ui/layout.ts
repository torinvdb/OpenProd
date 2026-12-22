import type { View } from "./app.ts";

// The workspace: which views and buttons show, in what order, and where the panels sit.
export type Layout = {
  name: string;
  nav: "side" | "top";
  labels: boolean; // names under the icons in the side bar
  views: View[]; // shown, in order
  tools: string[]; // actions on the top bar, in order
  dock: "bottom" | "right"; // where the editor opens
  sounds: "left" | "right"; // side of the sound browser
  lanes: "small" | "medium" | "large";
  hints: boolean; // what the pointer is over, in the status bar
  editor: boolean; // the editor panel is open
};

export const ALL_VIEWS: View[] = ["arrange", "session", "sound", "code", "mix", "master", "dj"];
const base: Layout = { name: "Producer", nav: "side", labels: true, views: [...ALL_VIEWS], tools: ["undo", "redo", "sounds", "keys", "visualizer"], dock: "bottom", sounds: "left", lanes: "medium", hints: true, editor: true };

// Starting points. Any of them can be changed and saved under a new name.
export const WORKSPACES: (Layout & { about: string; start: View; browser: boolean; keys: boolean })[] = [
  { ...base, about: "Everything, in the order a song is made.", start: "arrange", browser: true, keys: false },
  { ...base, name: "Songwriter", about: "Timeline, big tracks and a record button. For voice and instruments.", views: ["arrange", "mix", "master"], tools: ["undo", "redo", "tuner", "sounds"], lanes: "large", start: "arrange", browser: false, keys: false },
  { ...base, name: "Beatmaker", about: "Clip grid, drum pads, sounds and keys.", views: ["session", "arrange", "sound", "mix"], tools: ["undo", "redo", "sounds", "keys"], start: "session", browser: true, keys: true },
  { ...base, name: "Sound designer", about: "Synths, modulation and effects up front.", views: ["sound", "session", "code", "mix"], tools: ["undo", "redo", "sounds", "keys", "visualizer"], dock: "right", start: "sound", browser: true, keys: true },
  { ...base, name: "Live and DJ", about: "Decks, clips and code.", views: ["dj", "session", "code"], tools: ["visualizer", "keys"], start: "dj", browser: false, keys: false },
  { ...base, name: "Focus", about: "One view at a time and nothing else.", views: ["arrange", "session", "mix"], tools: ["undo", "redo"], labels: false, hints: false, editor: false, start: "arrange", browser: false, keys: false },
];

const KEY = "openprod-layout", SAVED = "openprod-workspaces";
const VIEW_SET = new Set<string>(ALL_VIEWS);

// Keeps only known values, so an old or hand-edited file cannot break the screen.
export function cleanLayout(v: Partial<Layout> | null | undefined): Layout {
  const one = <T extends string>(x: unknown, all: readonly T[], d: T) => (all.includes(x as T) ? (x as T) : d);
  const flag = (x: unknown, d: boolean) => (typeof x === "boolean" ? x : d);
  const views = Array.isArray(v?.views) ? [...new Set(v.views)].filter((x) => VIEW_SET.has(x)) : [];
  return {
    name: typeof v?.name === "string" && v.name.trim() ? v.name.slice(0, 40) : base.name,
    nav: one(v?.nav, ["side", "top"], base.nav), labels: flag(v?.labels, base.labels), views: views.length ? views : [...base.views],
    tools: Array.isArray(v?.tools) ? [...new Set(v.tools)].filter((x) => typeof x === "string").slice(0, 16) : [...base.tools],
    dock: one(v?.dock, ["bottom", "right"], base.dock), sounds: one(v?.sounds, ["left", "right"], base.sounds), lanes: one(v?.lanes, ["small", "medium", "large"], base.lanes),
    hints: flag(v?.hints, base.hints), editor: flag(v?.editor, base.editor),
  };
}

const read = <T>(k: string, d: T): T => { try { return JSON.parse(localStorage.getItem(k) ?? "null") ?? d; } catch { return d; } };
export const layout: Layout = typeof localStorage === "undefined" ? { ...base } : cleanLayout(read(KEY, null));
export const saveLayout = () => localStorage.setItem(KEY, JSON.stringify(layout));
export function setLayout(l: Partial<Layout>) { Object.assign(layout, cleanLayout({ ...layout, ...l })); saveLayout(); }

export const savedWorkspaces = (): Layout[] => read<Partial<Layout>[]>(SAVED, []).map(cleanLayout);
export function keepWorkspace(name: string) {
  layout.name = name;
  saveLayout();
  localStorage.setItem(SAVED, JSON.stringify([structuredClone(layout), ...savedWorkspaces().filter((w) => w.name !== name)].slice(0, 20)));
}
export function dropWorkspace(name: string) { localStorage.setItem(SAVED, JSON.stringify(savedWorkspaces().filter((w) => w.name !== name))); }
