import { app } from "./app.ts";
import { button, h, icon, knob, select } from "./dom.ts";
import type { Clip, Track } from "../core/project.ts";
import { fadeAt, speedOf } from "../core/clip-audio.ts";
import { dbToGain, noteName } from "../core/util.ts";
import { SCALE_LABEL, SCALES } from "../core/scales.ts";
import { detect, plan } from "../core/pitch.ts";
import { drawWave } from "./wave.ts";
import { safeHue } from "./theme.ts";
import { ROOTS } from "./editor.ts";

const sec = (v: number) => (v < 1 ? `${Math.round(v * 1000)} ms` : `${v.toFixed(2)} s`);
let showPitch = new Map<string, ReturnType<typeof detect>>();

// Recorded audio: the waveform, its takes, and what is done to it. The file itself never changes.
export function audioEditor(t: Track, clip: Clip): HTMLElement {
  const a = clip.audio!, p = app.project, buf = app.samples.get(a.s), hue = safeHue(clip.color);
  const cv = h("canvas", { class: "wave-main" }), box = h("div", { class: "wave-box" }, cv);
  const apply = (render = true) => app.changed({ audio: true, render });
  const live = (label: string, value: number, min: number, max: number, set: (v: number) => void, o: Partial<Parameters<typeof knob>[0]> = {}) => {
    let started = false, timer = 0;
    return knob({ label, value, min, max, ...o, onInput: (v) => { if (!started) { app.checkpoint(); started = true; } set(v); draw(); clearTimeout(timer); timer = window.setTimeout(() => { started = false; apply(false); }, 220); } });
  };
  const len = () => clip.len * app.engine.spb;
  const span = () => { const s = speedOf(a, p.bpm); return [a.off, a.off + len() * s]; };
  const draw = () => {
    const w = box.clientWidth, hh = box.clientHeight, dpr = devicePixelRatio || 1;
    if (!w || !hh) return;
    cv.width = w * dpr; cv.height = hh * dpr;
    const g = cv.getContext("2d")!, css = getComputedStyle(document.documentElement);
    g.scale(dpr, dpr);
    for (let b = 0; b <= clip.len; b++) { g.fillStyle = css.getPropertyValue("--text"); g.globalAlpha = b % 4 ? 0.06 : 0.16; g.fillRect((b / clip.len) * w, 0, 1, hh); }
    g.globalAlpha = 1;
    if (!buf) { g.fillStyle = css.getPropertyValue("--muted"); g.fillText("This audio is missing from this device.", 16, 24); return; }
    let [f, e] = span();
    if (a.reverse) { f = buf.duration - f; e = buf.duration - e; }
    g.fillStyle = `hsl(${hue} 78% 66%)`;
    // Behind the pitch lines the waveform steps back.
    g.globalAlpha = a.tune ? 0.38 : 1;
    drawWave(g, buf, f, e, 0, 6, w, hh - 12, dbToGain(a.gain), (k) => fadeAt(a, k * len(), len()));
    g.globalAlpha = 1;
    // The sung or played pitch, over the notes it is pulled to.
    const tr = a.tune && showPitch.get(a.s);
    if (tr) {
      const midi = (hz: number) => 69 + 12 * Math.log2(hz / 440), all = [...tr.f0].filter(Boolean).map(midi).sort((x, y) => x - y);
      const lo = (all[Math.floor(all.length * 0.03)] ?? 48) - 2, hi = (all[Math.floor(all.length * 0.97)] ?? 72) + 2, Y = (m: number) => hh - 10 - ((m - lo) / (hi - lo)) * (hh - 20);
      const steps = SCALES[p.key?.scale ?? "chromatic"], root = p.key?.root ?? 0;
      g.font = `10px ${css.getPropertyValue("--font")}`;
      let above = Infinity;
      for (let m = Math.ceil(lo); m <= hi; m++) if (steps.includes((((m - root) % 12) + 12) % 12)) { g.fillStyle = css.getPropertyValue("--text"); g.globalAlpha = 0.12; g.fillRect(0, Y(m), w, 1); if (above - Y(m) < 11) continue; above = Y(m); g.globalAlpha = 0.7; g.fillText(noteName(m), 4, Y(m) - 2); }
      // Thin line: as recorded. Thick line: after tuning.
      const fix = plan(tr, { ...a.tune!, root, scale: p.key?.scale ?? "chromatic" });
      const line = (tuned: boolean) => {
        g.beginPath();
        let last = 0;
        for (let x = 0; x < w; x++) {
          const i = Math.round((f + ((e - f) * x) / w) / tr.hop), hz = tr.f0[i];
          if (!hz) { last = 0; continue; }
          const y = Y(midi(hz) + (tuned ? fix[i] : 0));
          last && Math.abs(Math.log2(hz / last)) < 0.2 ? g.lineTo(x, y) : g.moveTo(x, y);
          last = hz;
        }
        g.stroke();
      };
      g.lineJoin = g.lineCap = "round";
      g.strokeStyle = css.getPropertyValue("--text"); g.globalAlpha = 0.55; g.lineWidth = 1.25; line(false);
      g.strokeStyle = css.getPropertyValue("--accent"); g.globalAlpha = 1; g.lineWidth = 2.5; line(true);
    }
  };
  // Drag the waveform to slip the audio inside the clip.
  cv.addEventListener("pointerdown", (e) => {
    cv.setPointerCapture(e.pointerId);
    const x0 = e.clientX, o0 = a.off, k = (len() * speedOf(a, p.bpm)) / box.clientWidth;
    let moved = false;
    cv.onpointermove = (ev) => { if (!moved) { if (Math.abs(ev.clientX - x0) < 3) return; moved = true; app.checkpoint(); } a.off = Math.min(buf ? buf.duration - 0.05 : 1e9, o0 - (ev.clientX - x0) * k); draw(); };
    cv.onpointerup = () => { cv.onpointermove = null; if (moved) apply(false); };
  });

  const takes = a.takes ?? [], key = p.key ?? { root: 0, scale: "chromatic" };
  const learn = () => { if (a.tune && buf && !showPitch.has(a.s)) { const x = buf.getChannelData(0); setTimeout(() => { showPitch = new Map([[a.s, detect(x, buf.sampleRate)]]); draw(); }, 30); } };
  learn();
  const side = h("div", { class: "audio-side" },
    takes.length > 1 ? h("section", null, h("div", { class: "glabel" }, "Takes"), h("div", { class: "takes" }, ...takes.map((k, i) => {
      const on = k.s === a.s && Math.abs(k.off - a.off) < 1e-3;
      return h("div", { class: `take ${on ? "on" : ""}` }, h("button", { onclick: () => { app.checkpoint(); a.s = k.s; a.off = k.off; apply(); }, "aria-pressed": String(on) }, h("b", null, k.name), takeWave(k.s, k.off, len() * speedOf(a, p.bpm))),
        button(icon("x"), () => { app.checkpoint(); a.takes!.splice(i, 1); if (on && a.takes![0]) Object.assign(a, { s: a.takes![0].s, off: a.takes![0].off }); apply(); }, { class: "xs ghost", title: `Remove ${k.name}` }));
    }))) : null,
    h("section", null, h("div", { class: "glabel" }, "Level and fades"), h("div", { class: "krow" },
      live("Gain", a.gain, -24, 24, (v) => { a.gain = v; }, { bipolar: true, def: 0, fmt: (v) => `${v > 0 ? "+" : ""}${v.toFixed(1)}` }),
      live("Fade in", a.fadeIn, 0, Math.min(8, len()), (v) => { a.fadeIn = v; }, { fmt: sec, def: 0.005 }),
      live("Fade out", a.fadeOut, 0, Math.min(8, len()), (v) => { a.fadeOut = v; }, { fmt: sec, def: 0.01 }))),
    h("section", null, h("div", { class: "glabel" }, "Vocal tuning"),
      h("div", { class: "row gap" },
        button(h("span", null, icon("tuner"), a.tune ? "On" : "Off"), () => { app.checkpoint(); a.tune = a.tune ? undefined : { amount: 0.7, speed: 0.35 }; apply(); }, { class: `sm ${a.tune ? "on" : ""}`, title: "Pull a single voice or instrument toward the key. Not for chords or full mixes" }),
        a.tune ? h("span", { class: "row" }, select(String(key.root), ROOTS.map((r, i) => [String(i), r] as [string, string]), (v) => { app.checkpoint(); p.key = { ...key, root: Number(v) }; apply(); }, "xs"),
          select(key.scale, Object.keys(SCALES).map((k) => [k, SCALE_LABEL[k]] as [string, string]), (v) => { app.checkpoint(); p.key = { ...key, scale: v }; apply(); }, "xs")) : h("span", { class: "muted sm" }, "Gentle correction toward the key of the song.")),
      a.tune ? h("div", { class: "krow" },
        live("Amount", a.tune.amount, 0, 1, (v) => { a.tune!.amount = v; }, { fmt: (v) => `${Math.round(v * 100)}%`, def: 0.7 }),
        live("Speed", 1 - a.tune.speed, 0, 1, (v) => { a.tune!.speed = Math.round((1 - v) * 100) / 100; }, { fmt: (v) => (v > 0.95 ? "Hard" : v > 0.6 ? "Fast" : v > 0.3 ? "Natural" : "Slow"), def: 0.65 })) : null),
    h("section", null, h("div", { class: "glabel" }, "Time and pitch"),
      h("div", { class: "row gap" },
        select(a.warp, [["stretch", "Follow the tempo"], ["repitch", "Follow like tape"], ["off", "Keep its own speed"]], (v) => { app.checkpoint(); a.warp = v; if (v !== "off") a.bpm ??= p.bpm; apply(); }),
        a.warp === "off" ? null : h("label", null, "Recorded at ", h("input", { type: "number", class: "num-in", min: 30, max: 300, step: 0.1, value: (a.bpm ?? p.bpm).toFixed(1), "aria-label": "Original tempo", onchange: (e: Event) => { const v = Number((e.target as HTMLInputElement).value); if (v >= 30 && v <= 300) { app.checkpoint(); a.bpm = v; apply(); } } }), " BPM"),
        buf ? button("Fit to the clip", () => { app.checkpoint(); const s = buf.duration - Math.max(0, a.off); a.warp = "stretch"; a.bpm = Math.min(300, Math.max(30, (clip.len * 60) / s)); apply(); }, { class: "sm ghost", title: `Stretch the audio so it lasts exactly ${clip.len} beats` }) : null),
      h("div", { class: "krow" },
        live("Transpose", a.semis ?? 0, -12, 12, (v) => { a.semis = v || undefined; }, { step: 1, bipolar: true, def: 0, fmt: (v) => `${v > 0 ? "+" : ""}${v}` }),
        button(h("span", null, icon("undo"), "Reverse"), () => { app.checkpoint(); a.reverse = !a.reverse || undefined; apply(); }, { class: `sm ${a.reverse ? "on" : ""}` }))));
  const el = h("div", { class: "editor audio-ed" },
    h("div", { class: "toolbar" }, icon("wave"),
      h("input", { class: "name-in", value: clip.name, "aria-label": "Clip name", onchange: (e: Event) => { app.checkpoint(); clip.name = (e.target as HTMLInputElement).value; app.changed(); } }),
      h("span", { class: "muted sm" }, buf ? `${sec(buf.duration)}, ${buf.numberOfChannels > 1 ? "stereo" : "mono"}, ${(buf.sampleRate / 1000).toFixed(1)} kHz` : "Missing"),
      app.clips.working ? h("span", { class: "working" }, "Working on the audio...") : null,
      h("span", { class: "grow" }), h("span", { class: "muted sm hint" }, "Drag the waveform to slide the audio inside the clip")),
    h("div", { class: "audio-body" }, h("div", { class: "wave-col" }, box), side));
  const head = h("div", { class: "playhead" });
  box.append(head);
  const obs = new ResizeObserver(draw);
  requestAnimationFrame(() => obs.observe(box));
  const tick = () => {
    if (!el.isConnected) { obs.disconnect(); return; }
    requestAnimationFrame(tick);
    const b = app.engine.beat, pl = app.engine.mode === "arrange" ? t.lane.find((x) => x.clip === clip.id && b >= x.start && b < x.start + x.len) : null;
    head.style.display = pl ? "block" : "none";
    if (pl) head.style.transform = `translateX(${(((b - pl.start + (pl.off ?? 0)) % clip.len) / clip.len) * box.clientWidth}px)`;
  };
  requestAnimationFrame(tick);
  return el;
}

function takeWave(s: string, off: number, len: number) {
  const c = h("canvas", { width: 220, height: 26 }), b = app.samples.get(s);
  requestAnimationFrame(() => { if (!b) return; const g = c.getContext("2d")!; g.fillStyle = getComputedStyle(c).color; drawWave(g, b, off, off + len, 0, 0, 220, 26); });
  return c;
}
