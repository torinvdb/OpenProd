import { h, icon, type IconName } from "./dom.ts";
import { allActions, keyOf, match, showKey } from "./actions.ts";
import { allSounds } from "./browser.ts";
import { CHAINS, addEffect, applyChain } from "./devices.ts";
import { FX_ABOUT, FX_LABEL } from "../core/fx-spec.ts";
import type { FxType } from "../core/project.ts";
import { app } from "./app.ts";
import { readBook } from "../io/songs.ts";

type Hit = { label: string; group: string; hint?: string; icon?: IconName; run: () => void; text: string };

function everything(): Hit[] {
  const t = app.track, on = t ? `on ${t.name}` : "";
  const list: Hit[] = allActions().map((a) => ({ label: a.label, group: a.group, hint: showKey(keyOf(a.id)), icon: a.icon, run: a.run, text: `${a.label} ${a.group} ${a.hint ?? ""}` }));
  if (t) {
    for (const f of Object.keys(FX_LABEL) as FxType[]) list.push({ label: `Add ${FX_LABEL[f]}`, group: "Effects", hint: on, icon: f, run: () => addEffect(t, f), text: `add effect ${FX_LABEL[f]} ${FX_ABOUT[f]}` });
    for (const c of CHAINS) list.push({ label: `${c.name} chain`, group: "Effect chains", hint: on, icon: "sliders", run: () => applyChain(t, c.name), text: `chain preset ${c.name} ${c.for}` });
  }
  for (const s of allSounds()) list.push({ label: s.name, group: s.section === "drums" ? "Drum kits" : s.section === "sounds" ? "Synth sounds" : "Instruments", hint: s.group, icon: s.section === "drums" ? "drums" : s.section === "sounds" ? "synth" : "piano", run: () => s.load(false), text: `${s.name} ${s.group} sound instrument` });
  for (const x of app.project.tracks) list.push({ label: x.name, group: "Go to track", icon: "arrange", run: () => { app.selTrack = x.id; app.render(); }, text: `track ${x.name}` });
  try { for (const s of readBook().songs) if (s.id !== app.songId) list.push({ label: s.project.name, group: "Open song", icon: "note", run: () => { app.setProject(structuredClone(s.project), true, s.id); }, text: `open song ${s.project.name}` }); } catch { /* the library has its own message */ }
  return list;
}

// One box that finds any command, sound, effect, track or song.
export function openPalette(start = "") {
  document.querySelector(".palette")?.remove();
  const hits = everything(), list = h("div", { class: "pal-list", role: "listbox", id: "pal-list" });
  let shown: Hit[] = [], at = 0;
  const input = h("input", { value: start, placeholder: "Find a command, sound, effect, track or song", "aria-label": "Search everything", role: "combobox", "aria-controls": "pal-list", autocomplete: "off", spellcheck: false });
  const go = (x?: Hit) => { d.close(); x?.run(); };
  const mark = () => { [...list.querySelectorAll<HTMLElement>(".pal-hit")].forEach((e, i) => { e.classList.toggle("on", i === at); e.setAttribute("aria-selected", String(i === at)); if (i === at) e.scrollIntoView({ block: "nearest" }); }); };
  const fill = () => {
    const q = input.value.trim();
    shown = q ? hits.map((x) => ({ x, s: Math.max(match(q, x.label) * 1.5, match(q, x.text)) })).filter((r) => r.s > 0).sort((a, b) => b.s - a.s).slice(0, 40).map((r) => r.x) : hits.filter((x) => ["Record and play", "Go to", "Tracks"].includes(x.group)).slice(0, 24);
    at = 0;
    list.replaceChildren(...shown.map((x, i) => h("button", { class: "pal-hit", role: "option", tabIndex: -1, onclick: () => go(x), onpointermove: () => { if (at !== i) { at = i; mark(); } } }, icon(x.icon ?? "right"), h("span", null, x.label), h("em", null, x.group), x.hint ? h("kbd", null, x.hint) : null)));
    if (!shown.length) list.append(h("p", { class: "muted" }, `Nothing matches "${q}".`));
    mark();
  };
  input.addEventListener("input", fill);
  input.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); at = (at + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % Math.max(1, shown.length); mark(); }
    else if (e.key === "Enter") { e.preventDefault(); go(shown[at]); }
  });
  const d = h("dialog", { class: "palette", "aria-label": "Search everything" }, h("div", { class: "pal-top" }, icon("search"), input, h("kbd", null, "Esc")), list);
  d.addEventListener("pointerdown", (e) => { if (e.target === d) d.close(); });
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
  fill();
  input.focus();
}
