import "./styles.css";
import "./simple.css";
import "./songs.css";
import "./bench.css";
import "./looks.css";
import { soundDesign } from "./ui/bench.ts";
import { songBar } from "./ui/songBar.ts";
import { beatProject, isBeat } from "./ui/beat.ts";
import { beatView, choices, chooseMode, modeButton, narrowBeat, simple, type Route } from "./ui/simple.ts";
import { reducedMotion, syncRecords } from "./motion.ts";
import { NAME, wordmark } from "./brand.ts";
import { app, type View } from "./ui/app.ts";
import { SONGS, run } from "./songs/index.ts";
import { api } from "./api.ts";
import { finishSong, guide, guideCard, startGuide } from "./ui/guide.ts";
import { button, h, icon, toast } from "./ui/dom.ts";
import { sessionView } from "./ui/session.ts";
import { arrangeView } from "./ui/arrange.ts";
import { clipEditor } from "./ui/editor.ts";
import { deviceView } from "./ui/devices.ts";
import { mixerView } from "./ui/mixer.ts";
import { codeView } from "./ui/code.ts";
import { anyDeckPlaying, djView } from "./ui/dj.ts";
import { introArm, needle, recordEl, ringText } from "./record.ts";
import { attachEngine, vizPanel } from "./ui/viz.ts";
import { masterView } from "./ui/master.ts";
import { bridge, fileMenu, openFile, saveFile, settingsPanel } from "./ui/files.ts";
import { Controls } from "./core/controls.ts";
import { browser, browserView, toggleBrowser } from "./ui/browser.ts";
import { applyTheme } from "./ui/theme.ts";
import { themePanel } from "./ui/themeEditor.ts";
import { keyboardDock, keys as kbd, noteOff, noteOn, setSustain, toggleKeys, allNotesOff } from "./ui/keyboard.ts";

const VIEWS: [View, string, string][] = [
  ["session", "Session", "1"], ["arrange", "Arrange", "2"], ["code", "Code", "3"], ["mix", "Mixer", "4"], ["dj", "DJ", "5"], ["master", "Master", "6"], ["sound", "Sound Design", "7"],
];
let settingsOpen = false;
let themeOpen = false;
let vizOpen = false;
let detailH = Number(localStorage.getItem("openprod-detail-h")) || 300;

function transport() {
  const eng = app.engine, p = app.project;
  // Refresh clip needles when a queued scene actually enters, including a queued stop.
  const pending = app.view === "session" ? p.tracks.map(t => eng.slot(t.id)).filter(s => s.queued !== null) : [];
  const pos = h("span", { class: "lcd pos", title: "Position: bar . beat . sixteenth" }, "1. 1. 1");
  const tick = () => {
    if (!pos.isConnected) return;
    if (pending.some(s => s.queued === null)) { app.render(); return; }
    const b = eng.beat;
    pos.textContent = `${Math.floor(b / 4) + 1}. ${Math.floor(b % 4) + 1}. ${Math.floor((b % 1) * 4) + 1}`;
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const bpm = h("input", { class: "lcd bpm", type: "number", min: 20, max: 300, step: 0.01, value: p.bpm.toFixed(2), title: "Tempo (BPM). Scroll or type" }) as HTMLInputElement;
  bpm.addEventListener("change", () => { const v = Math.min(300, Math.max(20, Number(bpm.value) || 120)); app.checkpoint(); app.engine.setTempo(v); app.changed(); });
  bpm.addEventListener("wheel", (e) => { e.preventDefault(); app.engine.setTempo(Math.min(300, Math.max(20, Math.round(p.bpm) - Math.sign(e.deltaY)))); app.changed(); }, { passive: false });
  let taps: number[] = [];
  return [
    h("div", { class: "tgroup" },
      button("Tap", () => {
        const now = performance.now();
        taps = taps.filter((t) => now - t < 2500).concat(now);
        if (taps.length >= 3) { const v = Math.round((60000 / ((taps[taps.length - 1] - taps[0]) / (taps.length - 1))) * 100) / 100; app.engine.setTempo(v); app.changed(); }
      }, { class: "xs", title: "Tap tempo" }),
      bpm,
      h("span", { class: "lcd sig", title: "Time signature" }, `${p.sig[0]} / ${p.sig[1]}`),
      button(icon("metro"), () => { eng.metronome = !eng.metronome; app.render(); }, { class: `xs ${eng.metronome ? "on" : ""}`, title: "Metronome" }),
      h("label", { class: "swing", title: "Swing on 16th notes" }, h("span", { class: "dim xs" }, "Swing"),
        h("input", { type: "range", min: 0, max: 0.8, step: 0.01, value: p.swing, oninput: (e: Event) => { p.swing = Number((e.target as HTMLInputElement).value); app.changed({ render: false }); } }))),
    h("div", { class: "tgroup transport" },
      pos,
      button(needle(eng.playing), () => app.play(), { class: `tbtn play ${eng.playing ? "on" : ""}`, title: "Play (Space)", id: "[Transport].play" }),
      button(icon("stop"), () => app.stop(), { class: "tbtn", title: "Stop (Space). Press twice to go to the start", id: "[Transport].stop" }),
      button(icon("loop"), () => { if (eng.loop) eng.loop = null; else eng.loop = [0, Math.max(4, Math.min(app.arrangementBeats(), 32))]; app.render(); }, { class: `tbtn ${eng.loop ? "on" : ""}`, title: "Loop the arrangement" })),
  ];
}

function shell(): HTMLElement {
  const compatible = isBeat(app.project);
  if (simple.active && compatible && app.view === "session") {
    return h("div", { class: "simple-shell" },
      beatView(() => { themeOpen = true; app.render(); }),
      themeOpen ? themePanel(() => { themeOpen = false; app.render(); }) : null);
  }
  simple.active = false;
  const nav = h("nav", { class: "views", "aria-label": "Workspaces" }, ...VIEWS.map(([v, label, key]) => h("button", { class: `tab ${app.view === v ? "on" : ""}`, title: `${label} (${key})`, onclick: () => { app.view = v; app.rememberView(); app.render(); } }, label)));
  const top = h("header", { class: "top" },
    h("div", { class: "tgroup brandgroup" },
      h("div", { class: "brand", title: `${NAME}: free, open source music studio` }, wordmark(app.engine.playing || anyDeckPlaying(), true)),
      button(icon("folder"), (e) => { (e.currentTarget as HTMLElement).parentElement!.append(fileMenu()); }, { class: "xs ghost", title: "Open, save and export" }),
      compatible ? modeButton() : null),
    songBar(), nav,
    h("div", { class: "tgroup top-right" },
      button(icon("palette"), () => { themeOpen = true; app.render(); }, { class: "xs ghost", title: "Appearance and themes" }),
      button(icon("gear"), () => { settingsOpen = true; app.render(); }, { class: "xs ghost", title: "MIDI, audio, OSC and other apps" })));

  top.append(h("div", { class: "control-row", role: "group", "aria-label": "Playback and workspace controls" },
    ...transport(),
    h("div", { class: "tgroup workspace-tools" },
      button(icon("wave"), () => { vizOpen = true; app.render(); }, { class: `xs ghost ${vizOpen ? "on" : ""}`, title: "Visualizer (V)" }),
      button(icon("piano"), () => toggleKeys(), { class: `xs ghost ${kbd.open ? "on" : ""}`, title: "Keyboard: play and record notes" }),
      button(icon("side"), () => toggleBrowser(), { class: `xs ghost ${browser.open ? "on" : ""}`, title: "Sound browser (B)" }),
      button(icon("undo"), () => app.undo(), { class: "xs ghost", title: "Undo (Ctrl+Z)" }),
      button(icon("redo"), () => app.redo(), { class: "xs ghost", title: "Redo (Ctrl+Shift+Z)" }),
    )));
  let center: HTMLElement;
  if (app.view === "session" || app.view === "arrange") {
    const tabs = h("div", { class: "detail-tabs" },
      h("button", { class: `tab ${app.detail === "device" ? "on" : ""}`, onclick: () => { app.detail = "device"; app.render(); } }, app.track ? app.track.name : "Device"),
      h("button", { class: `tab ${app.detail === "clip" ? "on" : ""}`, onclick: () => { app.detail = "clip"; app.render(); } }, "Clip"),
      h("span", { class: "grow" }),
      app.track ? button("Delete track", () => {
        if (!confirm(`Delete ${app.track!.name}?`)) return;
        app.checkpoint();
        app.project.tracks = app.project.tracks.filter((t) => t.id !== app.selTrack);
        app.selTrack = app.project.tracks[0]?.id ?? "";
        app.changed({ rebuild: true });
      }, { class: "xs ghost" }) : null);
    const handle = h("div", { class: "split-handle", title: "Drag to resize" });
    handle.addEventListener("pointerdown", (e) => {
      handle.setPointerCapture(e.pointerId);
      const y0 = e.clientY, h0 = detailH, main = handle.parentElement as HTMLElement;
      const move = (ev: PointerEvent) => { detailH = Math.max(140, Math.min(innerHeight - 220, h0 - (ev.clientY - y0))); main.style.setProperty("--detail-h", `${detailH}px`); };
      handle.addEventListener("pointermove", move);
      handle.addEventListener("pointerup", () => { handle.removeEventListener("pointermove", move); localStorage.setItem("openprod-detail-h", String(detailH)); }, { once: true });
    });
    center = h("main", { class: "split", style: `--detail-h:${detailH}px` }, app.view === "session" ? sessionView() : arrangeView(), handle,
      h("section", { class: "detail" }, tabs, app.detail === "clip" ? clipEditor() : deviceView()));
  } else {
    center = h("main", { class: `view-${app.view}-wrap` }, app.view === "sound" ? soundDesign() : app.view === "code" ? codeView() : app.view === "mix" ? mixerView() : app.view === "dj" ? djView() : masterView());
  }
  const showBrowser = browser.open && app.view !== "dj" && app.view !== "master";
  const showKeys = kbd.open && app.view !== "dj" && app.view !== "master";
  return h("div", { class: `app ${app.engine.playing || anyDeckPlaying() ? "playing-any" : ""}` }, top,
    h("div", { class: `work ${showBrowser ? "with-browser" : ""}` }, showBrowser ? browserView() : null, center),
    showKeys ? keyboardDock() : null,
    statusBar(),
    settingsOpen ? settingsPanel(() => { settingsOpen = false; app.render(); }) : null,
    themeOpen ? themePanel(() => { themeOpen = false; app.render(); }) : null,
    vizOpen ? vizPanel(() => { vizOpen = false; app.render(); }) : null,
    guideCard());
}

function statusBar() {
  const ctx = app.ctx;
  const lat = Math.round(((ctx.baseLatency || 0) + ((ctx as AudioContext & { outputLatency?: number }).outputLatency || 0)) * 1000);
  const t = app.track;
  return h("footer", { class: "status" },
    h("span", null, t ? `${t.name}: ${t.code !== undefined ? "code" : t.instrument.type === "sampler" && t.instrument.params.name ? t.instrument.params.name : t.instrument.type}` : ""),
    h("span", { class: "grow" }),
    app.midi.inputs.length ? h("span", null, icon("midi"), ` ${app.midi.inputs.length} MIDI in`) : null,
    h("span", null, `${(ctx.sampleRate / 1000).toFixed(1)} kHz`),
    lat ? h("span", null, `${lat} ms`) : null,
    h("span", { class: `dot ${app.engine.playing ? "on" : ""}` }));
}

function render() {
  const root = document.getElementById("app")!;
  // Keep the scroll position of panels that survive a re-render.
  const keep = [...root.querySelectorAll<HTMLElement>(".scroll, .arr-scroll, .roll-wrap, .beat-page, .view-sound-wrap, .devices, .lib, .br-items, .lib-list")].map((e) => [e.className, e.scrollLeft, e.scrollTop] as const);
  const active = document.activeElement as HTMLTextAreaElement | null;
  const focused = active?.matches("button.play:focus-visible, .transport button:focus-visible, .beat-page button, .mode-btn") ? active.dataset.control : null;
  const caret = active?.classList.contains("code-in") ? [active.selectionStart, active.selectionEnd] : null;
  Controls.unregister("[");
  root.replaceChildren(shell());
  syncRecords(root);
  if (focused) root.querySelector<HTMLElement>(`[data-control="${CSS.escape(focused)}"]`)?.focus({ preventScroll: true });
  if (caret) {
    const ta = root.querySelector<HTMLTextAreaElement>(".code-in");
    if (ta) { ta.focus(); ta.setSelectionRange(caret[0], caret[1]); }
  }
  for (const [cls, l, t] of keep) {
    const e = root.querySelector<HTMLElement>(`[class="${cls}"]`);
    if (e) { e.scrollLeft = l; e.scrollTop = t; }
  }
}

// Computer keyboard as a piano for the selected track: A W S E D F T G Y H U J K, Z and X for octave.
const PIANO = "awsedftgyhujkolp;";
const held = new Map<string, number>();
function keys(e: KeyboardEvent) {
  const tgt = e.target as HTMLElement;
  if (tgt.closest("input, textarea, select, dialog, [contenteditable]")) return;
  if (e.key === " " && tgt.closest(".song-bar button, .mode-btn")) return;
  if (e.key === " " && tgt.closest(".modal button, .views button, .bench button")) return;
  if (simple.active && e.key === " " && tgt.closest("button")) return;
  if (e.key === " ") { e.preventDefault(); app.toggle(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") { e.preventDefault(); e.shiftKey ? app.redo() : app.undo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") { e.preventDefault(); app.redo(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") { e.preventDefault(); saveFile(); return; }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "o") { e.preventDefault(); openFile(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (simple.active) return;
  const v = VIEWS.find(([, , k]) => k === e.key);
  if (v) { app.view = v[0]; app.render(); return; }
  if (e.key === "Escape" && vizOpen) { vizOpen = false; app.render(); return; }
  if (e.key === "v") { vizOpen = !vizOpen; app.render(); return; }
  if (e.key === "b" && app.view !== "dj") { toggleBrowser(); return; }
  if (app.view === "dj") return;
  if (e.key === "z") { app.octave = Math.max(0, app.octave - 1); kbd.octave = Math.max(0, app.octave - 1); app.render(); toast(`Keyboard octave ${app.octave}`); return; }
  if (e.key === "x") { app.octave = Math.min(8, app.octave + 1); kbd.octave = Math.min(7, app.octave - 1); app.render(); toast(`Keyboard octave ${app.octave}`); return; }
  if (e.key === "Tab" && kbd.open) { e.preventDefault(); setSustain(true); return; }
  const i = PIANO.indexOf(e.key.toLowerCase());
  if (i >= 0 && !e.repeat && !held.has(e.key.toLowerCase())) {
    const t = app.track;
    const pitch = t?.instrument.type === "drums" ? 36 + i : (app.octave + 1) * 12 + i;
    held.set(e.key.toLowerCase(), pitch);
    noteOn(pitch, kbd.vel);
  }
}
function keysUp(e: KeyboardEvent) {
  if (e.key === "Tab") { setSustain(false); return; }
  const k = e.key.toLowerCase(), p = held.get(k);
  if (p !== undefined) { held.delete(k); noteOff(p); }
}

async function start() {
  applyTheme();
  const root = document.getElementById("app")!;
  const stage = h("div", { class: "intro-stage" }, recordEl({ id: "intro" }));
  stage.dataset.turn = "intro";
  stage.append(introArm());
  matchMedia("(prefers-reduced-motion: reduce)").addEventListener("change", () => syncRecords(root));
  const open = async (route: Route, e: MouseEvent) => {
    const startButton = e.currentTarget as HTMLButtonElement;
    const intro = startButton.closest(".intro")!;
    if (intro.hasAttribute("aria-busy")) return;
    intro.setAttribute("aria-busy", "true");
    startButton.disabled = true;
    intro.classList.add("dropping");
    const setDrop = (on: boolean) => {
      for (const el of intro.querySelectorAll("[data-turn], .needle")) el.classList.toggle("is-playing", on);
      syncRecords(root);
    };
    setDrop(true);
    try {
      // Unlock Web Audio in the user gesture. Opening the studio does not play a song.
      const wait = reducedMotion() || route !== "studio" ? 0 : 950;
      await Promise.all([app.boot(), new Promise(r => setTimeout(r, wait))]);
    } catch (e) {
      setDrop(false);
      intro.classList.remove("dropping");
      intro.removeAttribute("aria-busy");
      startButton.disabled = false;
      toast(`Audio could not start: ${e instanceof Error ? e.message : e}`, "error");
      return;
    }
    // Check again after boot in case another tab saved a project during startup.
    const fresh = !app.songId && app.status !== "Save failed";
    if (route === "beat" && fresh) app.setProject(beatProject());
    if ((route === "beat" || route === "resume") && isBeat(app.project)) {
      chooseMode(true);
      if (route === "beat" && fresh) {
        app.save();
        app.play(0);
      }
    } else if (route === "guide" && fresh) startGuide(SONGS[0]);
    else if (route === "dj") app.view = "dj";
    else if (route === "sound") {
      const synth = app.project.tracks.find(t => t.instrument.type === "synth" && !t.code);
      if (synth) {
        app.selTrack = synth.id;
        app.detail = "device";
        app.view = "sound";
        kbd.open = true;
      }
    } else if (isBeat(app.project)) {
      chooseMode(false);
      app.engine.launchScene(0);
    }
    if (route === "studio" && app.songId) app.recallView();
    if (isBeat(app.project)) app.selClip = app.project.tracks[0].slots[0]!.id;
    app.on(render);
    narrowBeat.addEventListener("change", () => { if (simple.active) render(); });
    attachEngine();
    // Handy for scripting from the browser console: openprod.engine, openprod.project, ...
    (window as unknown as { openprod: typeof app }).openprod = app;
    Object.assign(window, { openprodApi: api, openprodSongs: { SONGS, run, startGuide, finishSong, guide } });
    bridge.onStatus = () => app.render();
    // OSC: /openprod/play, /openprod/stop, /openprod/tempo <bpm>, /openprod/scene <n>. Beats go back out as /openprod/beat.
    bridge.onMessage = (address, a) => {
      if (address === "/openprod/play") app.play();
      else if (address === "/openprod/stop") app.stop();
      else if (address === "/openprod/tempo" && Number(a[0]) >= 20) { app.engine.setTempo(Number(a[0])); app.render(); }
      else if (address === "/openprod/scene") { app.engine.launchScene(Math.max(0, Number(a[0]) - 1)); if (!app.engine.playing) app.play(); }
    };
    let lastBeat = -1;
    const beatOut = () => {
      if (bridge.status === "on" && app.engine.playing) {
        const b = Math.floor(app.engine.beat);
        if (b !== lastBeat) { lastBeat = b; bridge.send("/openprod/beat", b, (b % 4) + 1, app.project.bpm); }
      }
      requestAnimationFrame(beatOut);
    };
    requestAnimationFrame(beatOut);
    render();
    document.addEventListener("keydown", keys);
    document.addEventListener("keyup", keysUp);
    addEventListener("blur", () => { held.clear(); allNotesOff(); });
    app.onMidiNote = (pitch, vel, on) => (on ? noteOn(pitch, vel) : noteOff(pitch));
    app.onMidiCC = (cc, v) => { if (cc === 64) setSustain(v >= 0.5); else if (cc === 123) allNotesOff(); };
    app.midi.onChange = () => app.render();
    // Ask for MIDI quietly when the browser already granted it.
    navigator.permissions?.query({ name: "midi" as PermissionName }).then((s) => { if (s.state === "granted") app.midi.init(); }).catch(() => {});
  };
  root.replaceChildren(h("div", { class: "intro welcome" },
    stage, h("span", { class: "static-label" }, ringText),
    h("div", { class: "intro-name" }, wordmark(), h("h1", null, "Produce it. Mix it. Master it. Play it. Your way.")),
    choices(open),
    button(h("span", null, needle(false), "Start the studio"), e => open("studio", e), { class: "big studio-entry" })));
  syncRecords(root);
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("./sw.js").catch(() => {});
}

start();
