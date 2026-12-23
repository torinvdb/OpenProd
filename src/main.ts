import "./styles.css";
import "./simple.css";
import "./songs.css";
import "./bench.css";
import "./looks.css";
import "./layout.css";
import { beatProject, isBeat } from "./ui/beat.ts";
import { choices, chooseMode, narrowBeat, simple, type Route } from "./ui/simple.ts";
import { reducedMotion, syncRecords } from "./motion.ts";
import { wordmark } from "./brand.ts";
import { app } from "./ui/app.ts";
import { SONGS, run } from "./songs/index.ts";
import { api } from "./api.ts";
import { finishSong, guide, startGuide } from "./ui/guide.ts";
import { button, h, paint, toast } from "./ui/dom.ts";
import { introArm, needle, recordEl, ringText } from "./record.ts";
import { attachEngine } from "./ui/viz.ts";
import { bridge } from "./ui/files.ts";
import { Controls } from "./core/controls.ts";
import { applyTheme } from "./ui/theme.ts";
import { keys as kbd, noteOff, noteOn, setSustain, allNotesOff } from "./ui/keyboard.ts";
import { clearAreas, comboOf, findKey } from "./ui/actions.ts";
import { hints, shell } from "./ui/shell.ts";
import { studioActions } from "./ui/studio.ts";
import { finishRecord } from "./ui/recording.ts";
import { addTrack } from "./ui/session.ts";
import { demoProject } from "./core/project.ts";
import { position } from "./core/time.ts";
import { openBook } from "./io/songs.ts";
import { layout } from "./ui/layout.ts";
import { joinFromLink } from "./ui/together.ts";

function render() {
  const root = document.getElementById("app")!;
  // Keep the scroll position of panels that survive a re-render.
  const keep = [...root.querySelectorAll<HTMLElement>(".scroll, .arr-scroll, .rail, .audio-side, .cz-body, .sheet, .mixer, .beat-page, .view-sound-wrap, .devices, .lib, .br-items, .lib-list")].map((e) => [e.className, e.scrollLeft, e.scrollTop] as const);
  const active = document.activeElement as HTMLTextAreaElement | null;
  const focused = active?.matches("button.play:focus-visible, .transport button:focus-visible, .beat-page button, .mode-btn") ? active.dataset.control : null;
  const caret = active?.classList.contains("code-in") ? [active.selectionStart, active.selectionEnd] : null;
  Controls.unregister("[");
  clearAreas();
  root.replaceChildren(shell());
  syncRecords(root);
  paint();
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
  if (tgt.closest("input:not([type=range]):not([type=checkbox]), textarea, select, dialog, [contenteditable]")) return;
  if (e.key === " " && tgt.closest(".song-bar button, .mode-btn, .modal button, .views button, .bench button")) return;
  if (simple.active && e.key === " " && tgt.closest("button")) return;
  const combo = comboOf(e), a = findKey(combo);
  if (a && (!simple.active || combo.startsWith("mod+") || combo === "space")) { if (e.repeat && a.bare) return; e.preventDefault(); a.run(); return; }
  if (e.ctrlKey || e.metaKey || e.altKey || simple.active || app.view === "dj") return;
  if (e.key === "Tab" && kbd.open) { e.preventDefault(); setSustain(true); return; }
  const i = PIANO.indexOf(e.key.toLowerCase());
  if (i >= 0 && !e.repeat && !held.has(e.key.toLowerCase())) {
    const pitch = app.track?.instrument.type === "drums" ? 36 + i : (app.octave + 1) * 12 + i;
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
  await openBook().catch(() => { /* the save state says so once the studio opens */ });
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
    if (route === "record") {
      app.setProject({ ...demoProject(), name: "New song", tracks: [], scenes: ["1", "2", "3", "4"] });
      addTrack("audio", false);
      app.view = "arrange";
    } else if (route === "studio" && fresh) { app.view = layout.views[0]; if (app.view === "arrange") app.engine.mode = "arrange"; }
    studioActions();
    app.onStop = () => void finishRecord();
    hints();
    app.on(render);
    narrowBeat.addEventListener("change", () => { if (simple.active) render(); });
    attachEngine();
    joinFromLink();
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
        const b = Math.floor(app.engine.beat), n = position(app.project, Math.max(0, b))[1];
        if (b !== lastBeat) { lastBeat = b; bridge.send("/openprod/beat", b, n, app.engine.bpm); }
      }
      requestAnimationFrame(beatOut);
    };
    requestAnimationFrame(beatOut);
    render();
    document.addEventListener("keydown", keys);
    document.addEventListener("keyup", keysUp);
    addEventListener("blur", () => { held.clear(); allNotesOff(); });
    // While you DJ, an unmapped pad or knob on the mixer must not play the studio's synth.
    app.onMidiNote = (pitch, vel, on) => { if (!on) noteOff(pitch); else if (app.view !== "dj") noteOn(pitch, vel); };
    app.onMidiCC = (cc, v) => { if (cc === 64) setSustain(v >= 0.5 && app.view !== "dj"); else if (cc === 123) allNotesOff(); };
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
