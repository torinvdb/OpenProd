import { h } from "./dom.ts";

export type Item = { label: string; hint?: string; run: () => void; off?: boolean; bad?: boolean } | "line" | null | false;

// A small menu at the pointer, for right-click and "more" buttons.
export function popMenu(x: number, y: number, items: Item[]) {
  document.querySelector(".pop")?.remove();
  const el = h("div", { class: "menu pop", role: "menu" }, ...items.filter((i): i is Exclude<Item, null | false> => !!i).map((i) => i === "line" ? h("div", { class: "menu-line" })
    : h("button", { class: `mi ${i.bad ? "bad" : ""}`, role: "menuitem", disabled: !!i.off, onclick: () => { close(); i.run(); } }, h("span", null, i.label), i.hint ? h("kbd", null, i.hint) : null)));
  const close = () => { el.remove(); document.removeEventListener("pointerdown", away, true); document.removeEventListener("keydown", key, true); };
  const away = (e: Event) => { if (!el.contains(e.target as Node)) close(); };
  const key = (e: KeyboardEvent) => {
    const all = [...el.querySelectorAll<HTMLButtonElement>(".mi:not(:disabled)")], i = all.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape") close();
    else if (e.key === "ArrowDown") all[(i + 1) % all.length]?.focus();
    else if (e.key === "ArrowUp") all[(i - 1 + all.length) % all.length]?.focus();
    else return;
    e.preventDefault(); e.stopPropagation();
  };
  document.body.append(el);
  const r = el.getBoundingClientRect();
  el.style.left = `${Math.max(6, Math.min(x, innerWidth - r.width - 6))}px`;
  el.style.top = `${Math.max(6, Math.min(y, innerHeight - r.height - 6))}px`;
  document.addEventListener("pointerdown", away, true);
  document.addEventListener("keydown", key, true);
}

export function ask(title: string, value: string, done: (v: string) => void) {
  const input = h("input", { value, maxLength: 80, "aria-label": title });
  const d = h("dialog", { class: "song-dialog ask", "aria-label": title }, h("form", { method: "dialog", onsubmit: () => { const v = input.value.trim(); if (v) done(v); } }, h("h2", null, title), h("div", { class: "song-line" }, input, h("button", { class: "btn primary" }, "OK"))));
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
  input.select();
}
