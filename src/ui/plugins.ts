import { PluginHost, type Slot } from "../core/plugins.ts";
import { newTrack, uid, type PluginRef, type Track } from "../core/project.ts";
import { app } from "./app.ts";
import { button, h, icon, toast } from "./dom.ts";

// Plugins are programs from other websites, and a program that runs here can read and change everything OpenProd
// keeps in this browser. So a site is asked about once, by name, and a song can never load one on its own.
const SITES = "openprod-plugin-sites", LIST = "openprod-plugins";
type Known = { url: string; name: string; instrument: boolean };
const read = <T>(k: string): T[] => { try { const v = JSON.parse(localStorage.getItem(k) ?? "[]"); return Array.isArray(v) ? v : []; } catch { return []; } };
export const sites = () => read<string>(SITES);
const origin = (url: string) => { try { return new URL(url).origin; } catch { return ""; } };
const host = (url: string) => { try { return new URL(url).host; } catch { return url; } };
export const trusted = (url: string) => !!origin(url) && sites().includes(origin(url));
const trust = (url: string) => localStorage.setItem(SITES, JSON.stringify([...new Set([...sites(), origin(url)])]));
export function distrust(site: string) { localStorage.setItem(SITES, JSON.stringify(sites().filter((s) => s !== site))); }

const CDN = "https://cdn.jsdelivr.net/npm/burns-audio-wam@0.2.54/dist/plugins/";
const EXAMPLES: (Known & { about: string })[] = [
  { name: "Simple Distortion", url: `${CDN}distortion/index.js`, instrument: false, about: "Effect" },
  { name: "Delay", url: `${CDN}delay/index.js`, instrument: false, about: "Effect" },
  { name: "Reverb", url: `${CDN}reverb/index.js`, instrument: false, about: "Effect" },
  { name: "Synth-101", url: `${CDN}synth101/index.js`, instrument: true, about: "Instrument" },
];

// Settings are read back from open plugins every few seconds, because plugins do not say when a knob moves.
export function attachPlugins() {
  app.engine.plugins = new PluginHost(app.ctx, trusted);
  app.engine.plugins.onReady = (s) => {
    app.engine.pluginReady();
    const name = s.wam?.descriptor?.name ?? s.wam?.name;
    if (name && s.ref.name !== name) { s.ref.name = name; app.changed({ render: false }); }
    app.render();
  };
  setInterval(() => void keepPlugins(), 3000);
}
let busy = false;
export async function keepPlugins() {
  const eng = app.engine.plugins;
  if (!eng?.slots.size || busy) return;
  busy = true;
  try {
    let moved = false;
    for (const id of eng.slots.keys()) if (await Promise.race([eng.keep(id), new Promise<boolean>((r) => setTimeout(r, 500, false))])) moved = true;
    if (moved) app.changed({ render: false });
  } catch { /* a plugin that cannot say keeps its last settings */ }
  busy = false;
}

const refs = (p = app.project) => p.tracks.flatMap((t) => [...(t.instrument.type === "plugin" ? [{ id: t.id, ref: t.instrument.params }] : []), ...t.fx.flatMap((f) => (f.plugin ? [{ id: f.id, ref: f.plugin }] : []))]);
export const prunePlugins = () => app.engine.plugins?.prune(new Set(refs().map((r) => r.id)));

export function pluginPanel(t: Track, id: string, ref: PluginRef, instrument = false): HTMLElement {
  const s = app.engine.plugins?.slots.get(id), body = pluginBody(t, id, ref, s);
  if (!instrument) return body;
  return h("section", { class: "device plugin-device", style: `--hue:${t.hue}` }, h("header", null, h("span", null, icon("plugin"), " ", ref.name)), h("div", { class: "dbody" }, body));
}

function pluginBody(t: Track, id: string, ref: PluginRef, s?: Slot): HTMLElement {
  if (!trusted(ref.url)) return h("div", { class: "stack plugin-ask" },
    h("strong", null, `${ref.name} is off`),
    h("p", { class: "muted sm" }, "This song uses a plugin from ", h("b", null, host(ref.url)), ". A plugin can read and change everything OpenProd keeps in this browser. Turn it on only if you trust that site. Until then the sound passes by it."),
    button(`Trust ${host(ref.url)} and turn it on`, () => { trust(ref.url); app.changed({ rebuild: true }); }, { class: "sm" }));
  if (s?.error) return h("div", { class: "stack plugin-ask" }, h("strong", null, `${ref.name} did not load`), h("p", { class: "muted sm" }, s.error), button("Try again", () => { app.engine.plugins!.remove(id); app.changed({ rebuild: t }); }, { class: "sm" }));
  if (!s?.wam) return h("p", { class: "muted sm" }, `Loading ${ref.name} from ${host(ref.url)}...`);
  return gui(s);
}

// The plugin draws its own controls. They are kept, so a redraw of the studio does not reset them.
const guis = new WeakMap<object, HTMLElement>();
function gui(s: Slot) {
  const wam = s.wam!, hit = guis.get(wam);
  if (hit) return hit;
  const box = h("div", { class: "plugin-gui" });
  guis.set(wam, box);
  void Promise.resolve(wam.createGui?.()).then((el) => { if (el) box.append(el); else box.append(h("p", { class: "muted sm" }, "This plugin has no controls to show.")); }, (e) => box.append(h("p", { class: "muted sm" }, `Its controls did not open: ${e instanceof Error ? e.message : e}`)));
  // Typing in a plugin is not a shortcut of the studio.
  for (const k of ["keydown", "keyup"]) box.addEventListener(k, (e) => { if ((e.target as HTMLElement).matches?.("input, textarea, [contenteditable]")) e.stopPropagation(); });
  return box;
}

// A new effect at the end of a track, or a new track that plays an instrument.
export function insertPlugin(k: Known, t = app.track) {
  app.checkpoint();
  const ref: PluginRef = { url: k.url, name: k.name };
  if (k.instrument) {
    const p = app.project, n = newTrack(k.name, { type: "plugin", params: ref }, (p.tracks.length * 67 + 20) % 360, p.scenes.length);
    p.tracks.push(n);
    app.selTrack = n.id;
    app.changed({ rebuild: n });
  } else if (t) {
    t.fx.push({ id: uid("f"), type: "plugin", on: true, p: {}, plugin: ref });
    app.changed({ rebuild: t });
  }
  app.detail = "device";
  app.render();
}

export function pluginDialog() {
  const url = h("input", { type: "url", placeholder: "https://example.com/plugin/index.js", "aria-label": "Address of the plugin" }), kind = h("select", { class: "sel", "aria-label": "Kind" }, h("option", { value: "fx" }, "Effect"), h("option", { value: "inst" }, "Instrument"));
  const say = h("p", { role: "alert" }), d = h("dialog", { class: "song-dialog plugin-dialog", "aria-label": "Plugins" });
  const add = (k: Known) => {
    if (!k.instrument && !app.track) { say.textContent = "Select a track first."; return; }
    if (!trusted(k.url)) {
      say.replaceChildren(h("span", null, "A plugin is a program from ", h("b", null, host(k.url)), ". It can read and change everything OpenProd keeps in this browser. Add it only if you trust that site. "),
        button(`Trust ${host(k.url)} and add ${k.name}`, () => { trust(k.url); add(k); }, { class: "sm primary" }));
      return;
    }
    localStorage.setItem(LIST, JSON.stringify([k, ...read<Known>(LIST).filter((x) => x.url !== k.url)].slice(0, 60)));
    d.close();
    insertPlugin({ url: k.url, name: k.name, instrument: k.instrument });
  };
  const go = async () => {
    const v = url.value.trim();
    if (!/^https:\/\/|^http:\/\/(localhost|127\.0\.0\.1)/.test(v)) { say.textContent = "Paste the full address of the plugin's index.js. It starts with https://"; return; }
    add({ url: v, name: decodeURIComponent(v.replace(/\/[^/]*$/, "").split("/").pop() || "Plugin"), instrument: kind.value === "inst" });
  };
  url.onkeydown = (e) => { if (e.key === "Enter") void go(); };
  const mine = read<Known>(LIST).filter((k) => typeof k?.url === "string" && !EXAMPLES.some((e) => e.url === k.url)), row = (k: Known, about: string) => h("button", { class: "mi", onclick: () => add(k) }, h("span", null, icon(k.instrument ? "synth" : "plugin"), " ", k.name), h("span", { class: "muted xs" }, about));
  d.append(h("div", { class: "song-line" }, h("h2", null, "Plugins"), button(icon("x"), () => d.close(), { title: "Close" })),
    h("p", { class: "muted sm" }, "OpenProd runs plugins made for browsers, called Web Audio Modules 2. VST, AU and AAX files cannot run in any browser."),
    say,
    ...(mine.length ? [h("h3", null, "Used before"), h("div", { class: "plug-list" }, ...mine.map((k) => row(k, host(k.url))))] : []),
    h("h3", null, "Free ones to try"), h("div", { class: "plug-list" }, ...EXAMPLES.map((k) => row(k, k.about))),
    h("h3", null, "From an address"), h("div", { class: "song-line" }, url, kind, button("Add", go, { class: "primary" })),
    sites().length ? h("details", null, h("summary", null, "Sites you trust"), ...sites().map((s) => h("div", { class: "song-line" }, h("span", null, host(s)), button("Stop trusting", (e) => { distrust(s); (e.currentTarget as HTMLElement).parentElement!.remove(); app.engine.plugins?.prune(new Set()); app.changed({ rebuild: true }); toast(`${host(s)} is no longer trusted. Reload the page to clear what already ran.`); }, { class: "xs ghost" })))) : h("span"));
  d.onclose = () => d.remove();
  document.body.append(d);
  d.showModal();
}
