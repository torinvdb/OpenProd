import type { IconName } from "./dom.ts";

// Everything the studio can do from a key, a toolbar button or the command search, in one list.
export type Action = {
  id: string; label: string; group: string; run: () => void;
  icon?: IconName; keys?: string; on?: () => boolean; hint?: string;
  bare?: boolean; // the key only works away from text fields and buttons, like Space
};

const actions = new Map<string, Action>();
export const addActions = (...list: Action[]) => { for (const a of list) actions.set(a.id, a); };
export const action = (id: string) => actions.get(id);
export const allActions = () => [...actions.values()];

// ---------- keys ----------
const KEY = "openprod-shortcuts";
const mac = typeof navigator !== "undefined" && /Mac|iP(hone|ad)/.test(navigator.platform);
let custom: Record<string, string> = (() => { try { return JSON.parse(localStorage.getItem(KEY) ?? "{}"); } catch { return {}; } })();

export const keyOf = (id: string) => custom[id] ?? actions.get(id)?.keys ?? "";
export const isCustom = (id: string) => id in custom;
export function setKey(id: string, keys: string | null) {
  if (keys === null) delete custom[id];
  else {
    for (const a of actions.values()) if (a.id !== id && keys && keyOf(a.id) === keys) custom[a.id] = ""; // one action per key
    custom[id] = keys;
  }
  localStorage.setItem(KEY, JSON.stringify(custom));
}
export function resetKeys() { custom = {}; localStorage.removeItem(KEY); }

// "mod+shift+z": mod is Cmd on a Mac and Ctrl elsewhere.
export function comboOf(e: Pick<KeyboardEvent, "key" | "ctrlKey" | "metaKey" | "altKey" | "shiftKey">): string {
  let k = e.key === " " ? "space" : e.key.toLowerCase();
  if (["control", "meta", "shift", "alt"].includes(k)) return "";
  if (k === "backspace") k = "delete";
  const symbol = k.length === 1 && !/[a-z0-9]/.test(k); // "?" already carries its Shift
  return [(e.ctrlKey || e.metaKey) && "mod", e.altKey && "alt", e.shiftKey && !symbol && "shift", k].filter(Boolean).join("+");
}
export const findKey = (combo: string) => (combo ? allActions().find((a) => keyOf(a.id) === combo) : undefined);

export function showKey(combo: string): string {
  if (!combo) return "";
  const names: Record<string, string> = { mod: mac ? "\u2318" : "Ctrl", shift: mac ? "\u21e7" : "Shift", alt: mac ? "\u2325" : "Alt", space: "Space", delete: "Del", escape: "Esc", arrowleft: "\u2190", arrowright: "\u2192", arrowup: "\u2191", arrowdown: "\u2193", enter: "Enter", home: "Home" };
  return combo.split("+").map((k) => names[k] ?? (k.length === 1 ? k.toUpperCase() : k)).join(mac ? "" : "+");
}

// ---------- editing ----------
// The timeline and the note editor answer the same commands. The one used last gets them.
export type Edit = "copy" | "cut" | "paste" | "all" | "delete" | "duplicate" | "split" | "none";
type Area = Partial<Record<Edit, () => void>>;
const areas = new Map<string, Area>();
let focus = "";
export function editArea(name: string, a: Area, el: HTMLElement) {
  areas.set(name, a);
  el.addEventListener("pointerdown", () => { focus = name; }, true);
  if (!areas.has(focus)) focus = name;
}
export const focusArea = (name: string) => { focus = name; };
export const clearAreas = () => areas.clear();
export function edit(e: Edit): boolean {
  const f = areas.get(focus)?.[e] ?? [...areas.values()].find((a) => a[e])?.[e];
  f?.();
  return !!f;
}

// Rank by how early and how tightly the words match.
export function match(q: string, text: string): number {
  const t = text.toLowerCase();
  let score = 0;
  for (const w of q.toLowerCase().split(/\s+/).filter(Boolean)) {
    const at = t.indexOf(w);
    if (at < 0) return -1;
    score += (at === 0 ? 3 : /\W/.test(t[at - 1]) ? 2 : 1) + w.length / t.length;
  }
  return score;
}
