import { NAME, wordmark } from "../brand.ts";
import { needle } from "../record.ts";
import { app, type View } from "./app.ts";
import { action, focusArea, keyOf, showKey } from "./actions.ts";
import { arrangeView, trackItems } from "./arrange.ts";
import { isBeat } from "./beat.ts";
import { soundDesign } from "./bench.ts";
import { browser, browserView } from "./browser.ts";
import { codeView } from "./code.ts";
import { customizePanel, customizeTab, type Tab } from "./customize.ts";
import { deviceView } from "./devices.ts";
import { anyDeckPlaying, djView } from "./dj.ts";
import { button, h, icon, select } from "./dom.ts";
import { ROOTS, clipEditor } from "./editor.ts";
import { fileMenu, settingsPanel } from "./files.ts";
import { guideCard } from "./guide.ts";
import { keyboardDock, keys as kbd } from "./keyboard.ts";
import { layout, setLayout } from "./layout.ts";
import { masterView } from "./master.ts";
import { popMenu } from "./menu.ts";
import { mixerView } from "./mixer.ts";
import { openPalette } from "./palette.ts";
import { rec, recPrefs, saveRecPrefs, toggleRecord } from "./recording.ts";
import { SCALES, SCALE_LABEL } from "../core/scales.ts";
import { sessionView } from "./session.ts";
import { beatView, modeButton, simple } from "./simple.ts";
import { songBar } from "./songBar.ts";
import { seek, view as timeline } from "./arrange.ts";
import { toggleLoop } from "./studio.ts";
import { sigItems, sigNow } from "./tempo.ts";
import { openTogether, others, sharing } from "./together.ts";
import { position } from "../core/time.ts";
import { themePanel } from "./themeEditor.ts";
import { VIEW_INFO } from "./views.ts";
import { vizPanel } from "./viz.ts";

type Sheet = "settings" | "theme" | "viz" | "customize";
let sheet: Sheet | null = null;
const close = () => { sheet = null; app.render(); };
export const bar = {
  toggle(s: Sheet) { sheet = sheet === s ? null : s; app.render(); },
  customize(t: Tab) { customizeTab(t); sheet = "customize"; app.render(); },
  closeTop() { if (!sheet) return false; close(); return true; },
};
const size = { bottom: Number(localStorage.getItem("openprod-detail-h")) || 320, right: Number(localStorage.getItem("openprod-detail-w")) || 460 };

function transport() {
  const eng = app.engine, p = app.project;
  // Refresh clip needles when a queued scene actually enters, including a queued stop.
  const pending = app.view === "session" ? p.tracks.map((t) => eng.slot(t.id)).filter((s) => s.queued !== null) : [];
  const bpm = h("input", { class: "bpm", type: "number", min: 20, max: 300, step: 0.01, value: String(Math.round(eng.bpm * 100) / 100), title: "Tempo in beats per minute. Type, or scroll over it", "aria-label": "Tempo" }) as HTMLInputElement;
  const pos = h("span", { class: "pos", title: "Position: bar, beat, sixteenth" }), time = h("span", { class: "clock" });
  const show = () => {
    const b = eng.beat, count = b < eng.countIn && eng.playing;
    pos.textContent = count ? `-${Math.ceil(eng.countIn - b)}` : position(eng.mode === "arrange" ? p : { sig: p.sig }, Math.max(0, b)).join(".");
    pos.classList.toggle("count", count);
    const s = Math.max(0, eng.time.sec(Math.max(0, b)));
    // The number follows the song when its tempo changes.
    if (p.tempo?.length && document.activeElement !== bpm) { const v = String(Math.round(eng.bpm * 10) / 10); if (bpm.value !== v) bpm.value = v; }
    time.textContent = `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;
  };
  const tick = () => {
    if (!pos.isConnected) return;
    if (pending.some((s) => s.queued === null)) { app.render(); return; }
    show();
    requestAnimationFrame(tick);
  };
  show();
  requestAnimationFrame(tick);
  const setBpm = (v: number, undo = true) => { if (undo) app.checkpoint(); eng.setTempo(Math.min(300, Math.max(20, v))); app.changed(); };
  bpm.addEventListener("change", () => setBpm(Number(bpm.value) || 120));
  bpm.addEventListener("wheel", (e) => { e.preventDefault(); setBpm(Math.round(eng.bpm) - Math.sign(e.deltaY), false); }, { passive: false });
  const keyName = p.key && p.key.scale !== "chromatic" ? `${ROOTS[p.key.root]} ${p.key.scale === "minor" ? "min" : p.key.scale === "major" ? "maj" : SCALE_LABEL[p.key.scale].slice(0, 6)}` : "Key";
  return h("div", { class: "transport", role: "group", "aria-label": "Playback" },
    button(icon("start"), () => seek(0), { class: "tbtn ghost", title: `Go to the start (${showKey(keyOf("start"))})` }),
    button(needle(eng.playing), () => (eng.playing ? app.stop() : app.play()), { class: `tbtn play ${eng.playing ? "on" : ""}`, title: "Play (Space)", id: "[Transport].play" }),
    button(icon("stop"), () => app.stop(), { class: "tbtn ghost", title: "Stop (Space). Press twice to go to the start", id: "[Transport].stop" }),
    button(icon("rec"), toggleRecord, { class: `tbtn recbtn ${rec.on ? "on" : ""} ${rec.busy ? "disabled" : ""}`, title: `Record on the selected track (${showKey(keyOf("record"))})`, id: "[Transport].record" }),
    h("div", { class: "lcdbox" }, h("div", { class: "lcd-pos" }, pos, time),
      h("label", { class: "lcd-bpm" }, bpm, h("span", null, "BPM")),
      h("button", { class: "lcd-key lcd-sig", title: "Time signature. Right-click a bar on the ruler to change it partway", onclick: (e: MouseEvent) => { const s = sigNow(), r = (e.currentTarget as HTMLElement).getBoundingClientRect(); popMenu(r.left, r.bottom + 6, sigItems(s.bar, s.sig)); } }, sigNow().sig.join("/")),
      h("button", { class: "lcd-key", title: "The key of the song. Guides the note editor, chords and vocal tuning", onclick: (e: MouseEvent) => keyMenu(e) }, keyName)),
    button(icon("loop"), toggleLoop, { class: `tbtn ghost ${eng.loop ? "on" : ""}`, title: `Loop (${showKey(keyOf("loop"))}). Drag on the ruler to choose where`, id: "[Transport].loop" }),
    button(icon("metro"), () => { eng.metronome = !eng.metronome; app.render(); }, { class: `tbtn ghost ${eng.metronome ? "on" : ""}`, title: `Metronome (${showKey(keyOf("metronome"))})` }),
    button(icon("down"), (e) => tempoMenu(e), { class: "tbtn ghost slim", title: "Tap tempo, swing and count-in" }));
}

function float(e: MouseEvent, cls: string, ...kids: Node[]) {
  document.querySelector(".float")?.remove();
  const r = (e.currentTarget as HTMLElement).getBoundingClientRect(), el = h("div", { class: `menu float ${cls}` }, ...kids);
  document.body.append(el);
  el.style.left = `${Math.min(innerWidth - el.offsetWidth - 8, Math.max(8, r.left - 40))}px`; el.style.top = `${r.bottom + 6}px`;
  const away = (ev: Event) => { if (!el.contains(ev.target as Node)) { el.remove(); document.removeEventListener("pointerdown", away, true); } };
  document.addEventListener("pointerdown", away, true);
  return el;
}

function keyMenu(e: MouseEvent) {
  const p = app.project, k = p.key ?? { root: 0, scale: "minor" };
  const set = (v: Partial<typeof k>) => { app.checkpoint(); Object.assign(k, v); p.key = { ...k }; app.changed({ audio: true }); };
  float(e, "key-menu", h("div", { class: "glabel" }, "Key of the song"),
    h("div", { class: "root-grid" }, ...ROOTS.map((r, i) => button(r, (ev) => { set({ root: i }); (ev.currentTarget as HTMLElement).parentElement!.querySelectorAll(".btn").forEach((b, n) => b.classList.toggle("on", n === i)); }, { class: `sm ${p.key && i === k.root ? "on" : ""}` }))),
    select(k.scale, Object.keys(SCALES).map((s) => [s, SCALE_LABEL[s]] as [string, string]), (v) => set({ scale: v })),
    h("p", { class: "muted xs" }, "Shades the right notes in the editor, builds chords that fit and gives vocal tuning its target."));
}

function tempoMenu(e: MouseEvent) {
  const p = app.project;
  let taps: number[] = [];
  float(e, "tempo-menu",
    button("Tap the tempo", () => {
      const now = performance.now();
      taps = taps.filter((t) => now - t < 2500).concat(now);
      if (taps.length >= 3) { app.engine.setTempo(Math.round((60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1))) * 10) / 10); app.changed(); }
    }, { class: "big-tap" }),
    h("label", null, "Swing", h("input", { type: "range", min: 0, max: 0.8, step: 0.01, value: p.swing, oninput: (ev: Event) => { p.swing = Number((ev.target as HTMLInputElement).value); app.changed({ render: false }); } })),
    h("label", null, "Count-in", select(String(recPrefs.count), [["0", "None"], ["1", "1 bar"], ["2", "2 bars"]], (v) => { recPrefs.count = Number(v); saveRecPrefs(); })),
    h("label", null, h("input", { type: "checkbox", checked: timeline.follow, onchange: (ev: Event) => { timeline.follow = (ev.target as HTMLInputElement).checked; } }), "Timeline follows the playhead"));
}

function nav() {
  let group = "";
  const go = (v: View) => { app.view = v; app.rememberView(); app.render(); };
  const shown = layout.views.includes(app.view) ? layout.views : [...layout.views, app.view];
  return h("nav", { class: `views ${layout.labels ? "" : "icons-only"}`, "aria-label": "Workspaces" }, ...shown.flatMap((v) => {
    const i = VIEW_INFO[v], k = keyOf(`view-${v}`), head = i.group !== group && layout.nav === "side" ? h("div", { class: "rail-group", "aria-hidden": "true" }, (group = i.group)) : null;
    return [head, h("button", { class: `tab ${app.view === v ? "on" : ""}`, title: `${i.label}${k ? ` (${showKey(k)})` : ""}`, "data-tip": i.about, "aria-current": app.view === v ? "page" : undefined, onclick: () => go(v) }, icon(i.icon), h("span", null, i.label))];
  }).filter((x): x is HTMLDivElement | HTMLButtonElement => !!x));
}

function tools() {
  return h("div", { class: "tools-row", role: "toolbar", "aria-label": "Tools" }, ...layout.tools.flatMap((id) => {
    const a = action(id);
    return a ? [button(icon(a.icon ?? "right"), a.run, { class: `tbtn ghost ${a.on?.() ? "on" : ""}`, title: a.label + (keyOf(id) ? ` (${showKey(keyOf(id))})` : "") })] : [];
  }));
}

export function shell(): HTMLElement {
  const compatible = isBeat(app.project);
  if (simple.active && compatible && app.view === "session")
    return h("div", { class: "simple-shell" }, beatView(() => { sheet = "theme"; app.render(); }), sheet === "theme" ? themePanel(close) : null);
  simple.active = false;
  const side = layout.nav === "side";
  const top = h("header", { class: "top" },
    h("div", { class: "brandgroup" },
      h("div", { class: "brand", title: `${NAME}: free, open source music studio` }, wordmark(app.engine.playing || anyDeckPlaying(), true)),
      button(icon("folder"), (e) => { (e.currentTarget as HTMLElement).parentElement!.append(fileMenu()); }, { class: "tbtn ghost", title: "Open, save and export" }),
      compatible ? modeButton() : null),
    songBar(), transport(),
    h("div", { class: "top-right" }, tools(),
      h("button", { class: "searchbtn", title: `Find any command, sound or effect (${showKey(keyOf("search"))})`, onclick: () => openPalette() }, icon("search"), h("span", null, "Search"), h("kbd", null, showKey(keyOf("search")))),
      button(h("span", null, icon("people"), sharing() ? String(others().length + 1) : ""), () => openTogether(), { class: `tbtn ghost ${sharing() ? "on" : ""}`, title: "Work together" }),
      button(icon("layout"), () => bar.customize("workspace"), { class: "tbtn ghost", title: "Customize the workspace" }),
      button(icon("palette"), () => bar.toggle("theme"), { class: "tbtn ghost", title: "Appearance and themes" }),
      button(icon("gear"), () => bar.toggle("settings"), { class: "tbtn ghost", title: "MIDI, audio, OSC and other apps" })));
  const showBrowser = browser.open && app.view !== "dj" && app.view !== "master";
  const showKeys = kbd.open && app.view !== "dj" && app.view !== "master";
  return h("div", { class: `app nav-${layout.nav} ${app.engine.playing || anyDeckPlaying() ? "playing-any" : ""} ${rec.on ? "recording" : ""}` }, top,
    side ? null : nav(),
    h("div", { class: "body" }, side ? h("div", { class: "rail" }, nav()) : null,
      h("div", { class: `work ${showBrowser ? `with-browser sounds-${layout.sounds}` : ""}` }, showBrowser ? browserView() : null, center())),
    showKeys ? keyboardDock() : null,
    layout.hints ? statusBar() : null,
    sheet === "settings" ? settingsPanel(close) : null,
    sheet === "theme" ? themePanel(close) : null,
    sheet === "viz" ? vizPanel(close) : null,
    sheet === "customize" ? customizePanel(close, () => { sheet = "theme"; app.render(); }) : null,
    guideCard());
}

function center(): HTMLElement {
  if (app.view !== "session" && app.view !== "arrange")
    return h("main", { class: `view-${app.view}-wrap` }, app.view === "sound" ? soundDesign() : app.view === "code" ? codeView() : app.view === "mix" ? mixerView() : app.view === "dj" ? djView() : masterView());
  const main = app.view === "session" ? sessionView() : arrangeView(), t = app.track;
  if (!layout.editor) return h("main", { class: "split closed" }, main, h("button", { class: "open-ed", onclick: () => { setLayout({ editor: true }); app.render(); } }, icon("up"), h("span", null, t ? `Edit ${t.name}` : "Editor")));
  const tab = (d: "device" | "clip", ic: "sliders" | "piano", label: string) => h("button", { class: `tab ${app.detail === d ? "on" : ""}`, onclick: () => { app.detail = d; if (d === "clip") focusArea("roll"); app.render(); } }, icon(ic), label);
  const tabs = h("div", { class: "detail-tabs" },
    tab("device", "sliders", t ? t.name : "Device"), tab("clip", "piano", "Clip"), h("span", { class: "grow" }),
    t ? button(icon("more"), (e) => { const r = (e.currentTarget as HTMLElement).getBoundingClientRect(); popMenu(r.left - 140, r.bottom + 4, trackItems(t)); }, { class: "xs ghost", title: "Rename, duplicate or delete the track" }) : null,
    button(icon(layout.dock === "bottom" ? "side" : "layout"), () => { setLayout({ dock: layout.dock === "bottom" ? "right" : "bottom" }); app.render(); }, { class: "xs ghost turn", title: layout.dock === "bottom" ? "Move the editor to the right" : "Move the editor below" }),
    button(icon("down"), () => { setLayout({ editor: false }); app.render(); }, { class: "xs ghost", title: `Hide the editor (${showKey(keyOf("editor"))})` }));
  const right = layout.dock === "right";
  const handle = h("div", { class: "split-handle", title: "Drag to resize", role: "separator" });
  handle.addEventListener("pointerdown", (e) => {
    handle.setPointerCapture(e.pointerId);
    const at = right ? e.clientX : e.clientY, was = size[layout.dock], box = handle.parentElement as HTMLElement;
    const move = (ev: PointerEvent) => {
      const v = was - ((right ? ev.clientX : ev.clientY) - at);
      size[layout.dock] = Math.max(right ? 300 : 150, Math.min((right ? box.clientWidth : box.clientHeight) - (right ? 320 : 150), v));
      box.style.setProperty(right ? "--detail-w" : "--detail-h", `${size[layout.dock]}px`);
    };
    handle.addEventListener("pointermove", move);
    handle.addEventListener("pointerup", () => { handle.removeEventListener("pointermove", move); localStorage.setItem(right ? "openprod-detail-w" : "openprod-detail-h", String(size[layout.dock])); }, { once: true });
  });
  return h("main", { class: `split dock-${layout.dock}`, style: `--detail-h:${size.bottom}px;--detail-w:${size.right}px` }, main, handle, h("section", { class: "detail" }, tabs, app.detail === "clip" ? clipEditor() : deviceView()));
}

function statusBar() {
  const ctx = app.ctx, lat = Math.round(((ctx.baseLatency || 0) + ((ctx as AudioContext & { outputLatency?: number }).outputLatency || 0)) * 1000);
  return h("footer", { class: "status" }, h("span", { class: "hint-line", "aria-hidden": "true" }), h("span", { class: "grow" }),
    app.midi.inputs.length ? h("span", null, icon("midi"), ` ${app.midi.inputs.length} MIDI in`) : null,
    h("span", null, `${(ctx.sampleRate / 1000).toFixed(1)} kHz`), lat ? h("span", { title: "Delay between playing a note and hearing it" }, `${lat} ms`) : null,
    h("span", { class: `dot ${app.engine.playing ? "on" : ""}` }));
}

// The line at the bottom says what the pointer or the keyboard focus is on.
export function hints() {
  const say = (e: Event) => {
    const line = document.querySelector(".hint-line"), el = (e.target as Element).closest?.<HTMLElement>("[data-tip], [title]");
    if (!line) return;
    const name = el?.getAttribute("title") ?? el?.textContent ?? "", tip = el?.dataset.tip;
    line.textContent = el && el.getAttribute("title") !== "" ? (tip && name && name !== tip ? `${name.split(" (")[0].trim()}: ${tip}` : tip ?? name) : "";
  };
  document.addEventListener("pointerover", say);
  document.addEventListener("focusin", say);
}
