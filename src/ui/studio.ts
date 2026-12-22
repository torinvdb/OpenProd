import { app, type View } from "./app.ts";
import { toast } from "./dom.ts";
import { addActions, edit, type Edit } from "./actions.ts";
import { VIEW_INFO } from "./views.ts";
import { layout, setLayout, WORKSPACES } from "./layout.ts";
import { useWorkspace } from "./customize.ts";
import { bar } from "./shell.ts";
import { exportProject, openFile, saveFile } from "./files.ts";
import { browser, toggleBrowser } from "./browser.ts";
import { keys as kbd, toggleKeys } from "./keyboard.ts";
import { openPalette } from "./palette.ts";
import { addTrack, type TrackType } from "./session.ts";
import { deleteTrack, duplicateTrack, picked, seek, toggleAutomation, toggleTempo } from "./arrange.ts";
import { recPrefs, rec, saveRecPrefs, toggleRecord } from "./recording.ts";
import { pluginDialog } from "./plugins.ts";
import { openTogether, sharing } from "./together.ts";
import { openTuner } from "./tuner.ts";
import { barAt, barStart } from "../core/time.ts";
import { openHistory } from "./history.ts";

const VIEW_KEYS: Record<View, string> = { session: "1", arrange: "2", code: "3", mix: "4", dj: "5", master: "6", sound: "7" };

export function toggleLoop() {
  const eng = app.engine, blocks = [...picked];
  if (eng.loop) eng.loop = null;
  else if (blocks.length) eng.loop = [Math.min(...blocks.map((b) => b.start)), Math.max(...blocks.map((b) => b.start + b.len))];
  else { const p = app.project, b = barAt(p, Math.max(0, eng.beat)); eng.loop = [b.start, barStart(p, b.bar + 4)]; }
  eng.resync();
  app.render();
}

const octave = (d: number) => { app.octave = Math.min(8, Math.max(0, app.octave + d)); kbd.octave = Math.min(7, Math.max(0, app.octave - 1)); app.render(); toast(`Keyboard octave ${app.octave}`); };

// Every command, with its default key. Names here show in the search, the shortcut list and the toolbar picker.
export function studioActions() {
  const eng = app.engine, notDj = (f: () => void) => () => { if (app.view !== "dj") f(); };
  addActions(
    { id: "play", label: "Play or stop", group: "Record and play", icon: "play", keys: "space", bare: true, run: () => app.toggle(), on: () => eng.playing },
    { id: "record", label: "Record", group: "Record and play", icon: "rec", keys: "r", bare: true, run: notDj(toggleRecord), on: () => rec.on, hint: "microphone audio midi take" },
    { id: "start", label: "Go to the start", group: "Record and play", icon: "start", keys: "home", run: () => seek(0) },
    { id: "loop", label: "Loop on or off", group: "Record and play", icon: "loop", keys: "mod+l", run: toggleLoop, on: () => !!eng.loop, hint: "cycle repeat" },
    { id: "metronome", label: "Metronome", group: "Record and play", icon: "metro", keys: "m", bare: true, run: () => { eng.metronome = !eng.metronome; app.render(); }, on: () => eng.metronome, hint: "click" },
    { id: "count", label: "Count in before recording", group: "Record and play", icon: "clock", run: () => { recPrefs.count = recPrefs.count ? 0 : 1; saveRecPrefs(); toast(recPrefs.count ? "One bar of clicks before recording" : "Recording starts at once"); app.render(); }, on: () => recPrefs.count > 0 },
    { id: "tuner", label: "Tuner", group: "Record and play", icon: "tuner", run: () => void openTuner(), hint: "guitar pitch tune instrument" },
    ...(Object.keys(VIEW_INFO) as View[]).map((v) => ({ id: `view-${v}`, label: VIEW_INFO[v].label, group: "Go to", icon: VIEW_INFO[v].icon, keys: VIEW_KEYS[v], bare: true, run: () => { app.view = v; app.rememberView(); app.render(); }, on: () => app.view === v, hint: VIEW_INFO[v].about })),
    ...([["audio", "Add audio track", "mic"], ["synth", "Add synth track", "synth"], ["drums", "Add drum track", "drums"], ["sampler", "Add sampler track", "sample"], ["code", "Add code track", "code"], ["midi", "Add MIDI out track", "midi"]] as [TrackType, string, "mic"][]).map(([k, label, icon]) => ({ id: `add-${k}`, label, group: "Tracks", icon, run: () => addTrack(k), hint: "new" })),
    { id: "dup-track", label: "Duplicate track", group: "Tracks", icon: "copy", run: () => { if (app.track) duplicateTrack(app.track); } },
    { id: "del-track", label: "Delete track", group: "Tracks", icon: "trash", run: () => { const t = app.track; if (t && confirm(`Delete ${t.name}? You can undo it.`)) deleteTrack(t); } },
    { id: "mute", label: "Mute track", group: "Tracks", keys: "shift+m", run: () => { const t = app.track; if (t) { t.mute = !t.mute; app.changed({ mix: true }); } }, on: () => !!app.track?.mute },
    { id: "solo", label: "Solo track", group: "Tracks", keys: "shift+s", run: () => { const t = app.track; if (t) { t.solo = !t.solo; app.changed({ mix: true }); } }, on: () => !!app.track?.solo },
    { id: "automation", label: "Show automation", group: "Tracks", icon: "sliders", keys: "shift+a", run: () => toggleAutomation() },
    { id: "tempo-lane", label: "Tempo and time signature changes", group: "Tracks", icon: "metro", run: () => { app.view = "arrange"; toggleTempo(); }, hint: "bpm ritardando accelerando meter" },
    { id: "plugin", label: "Add a plugin", group: "Tracks", icon: "plugin", run: pluginDialog, hint: "vst au wam web audio module effect instrument" },
    { id: "undo", label: "Undo", group: "Edit", icon: "undo", keys: "mod+z", run: () => app.undo() },
    { id: "redo", label: "Redo", group: "Edit", icon: "redo", keys: "mod+shift+z", run: () => app.redo() },
    ...([["copy", "Copy", "mod+c", "copy"], ["cut", "Cut", "mod+x", "cut"], ["paste", "Paste", "mod+v"], ["duplicate", "Duplicate", "mod+d", "copy"], ["split", "Split at the playhead", "mod+e", "cut"], ["all", "Select all", "mod+a"], ["delete", "Delete", "delete", "trash"]] as [Edit, string, string, "cut"?][]).map(([id, label, keys, icon]) => ({ id, label, group: "Edit", keys, icon, run: () => { edit(id); } })),
    { id: "none", label: "Clear the selection", group: "Edit", keys: "escape", run: () => { if (!bar.closeTop()) edit("none"); } },
    { id: "search", label: "Search everything", group: "Workspace", icon: "search", keys: "mod+k", run: () => openPalette() },
    { id: "sounds", label: "Sound browser", group: "Workspace", icon: "side", keys: "b", bare: true, run: notDj(() => toggleBrowser()), on: () => browser.open, hint: "library samples presets instruments" },
    { id: "keys", label: "Keyboard", group: "Workspace", icon: "piano", keys: "mod+p", run: toggleKeys, on: () => kbd.open, hint: "piano play and record notes" },
    { id: "editor", label: "Editor panel", group: "Workspace", icon: "layout", keys: "mod+j", run: () => { setLayout({ editor: !layout.editor }); app.render(); }, on: () => layout.editor },
    { id: "visualizer", label: "Visualizer", group: "Workspace", icon: "wave", keys: "v", bare: true, run: () => bar.toggle("viz") },
    { id: "customize", label: "Customize the workspace", group: "Workspace", icon: "layout", keys: "mod+,", run: () => bar.customize("workspace"), hint: "layout panels toolbar" },
    { id: "shortcuts", label: "Keyboard shortcuts", group: "Workspace", icon: "keyboard", keys: "?", run: () => bar.customize("keys"), hint: "keys help" },
    { id: "theme", label: "Themes and accessibility", group: "Workspace", icon: "palette", run: () => bar.toggle("theme"), hint: "colors dark light size contrast" },
    ...WORKSPACES.map((w) => ({ id: `ws-${w.name}`, label: `${w.name} workspace`, group: "Workspace", run: () => useWorkspace(w.name), hint: w.about })),
    { id: "octave-down", label: "Keyboard octave down", group: "Keyboard", keys: "z", bare: true, run: notDj(() => octave(-1)) },
    { id: "octave-up", label: "Keyboard octave up", group: "Keyboard", keys: "x", bare: true, run: notDj(() => octave(1)) },
    { id: "save", label: "Save", group: "Song", icon: "save", keys: "mod+s", run: saveFile },
    { id: "open", label: "Open a file", group: "Song", icon: "folder", keys: "mod+o", run: () => void openFile() },
    { id: "together", label: "Work together", group: "Song", icon: "people", run: () => openTogether(), on: sharing, hint: "collaborate share live invite join friend" },
    { id: "history", label: "Earlier versions", group: "Song", icon: "clock", run: () => void openHistory(), hint: "history restore backup" },
    { id: "export", label: "Export the project", group: "Song", icon: "export", run: () => void exportProject() },
    { id: "settings", label: "Audio, MIDI and other apps", group: "Song", icon: "gear", run: () => bar.toggle("settings"), hint: "settings microphone latency output controller" },
  );
}
