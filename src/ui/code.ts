import { barLen } from "../core/time.ts";
import { needle } from "../record.ts";
import { app } from "./app.ts";
import { tc } from "./theme.ts";
import { button, h, icon, select } from "./dom.ts";
import { addTrack } from "./session.ts";
import { defaultDrums, defaultSynth, type Track } from "../core/project.ts";
import { parseNote } from "../core/util.ts";
import type { Value } from "../pattern/pattern.ts";

const EXAMPLES: [string, string, "synth" | "drums"][] = [
  ["Four on the floor", `stack(\n  s("bd*4"),\n  s("~ cp ~ cp"),\n  s("[~ hh]*4").gain(0.6),\n  s("hh*16").gain(0.25).degradeBy(0.4)\n)`, "drums"],
  ["Euclid groove", `stack(\n  s("bd(3,8)"),\n  s("sd(2,8,2)"),\n  s("hh(7,16)").gain(0.5),\n  s("<perc rim>(5,16,3)").gain(0.4)\n).every(4, fast(2))`, "drums"],
  ["Broken beat", `s("bd ~ [~ bd] ~, ~ sd ~ [sd sd], hh*8")\n  .sometimes(ply(2))\n  .gain(0.9)`, "drums"],
  ["Minor arp", `n("<0 2 4 6>*4, <-7 -5>/2")\n  .scale("A2:minor")\n  .add(7)\n  .cutoff(sine.range(400, 4000))`, "synth"],
  ["Chord stabs", `note("<[a3,c4,e4] [f3,a3,c4] [g3,b3,d4] [e3,g3,b3]>")\n  .struct("~ x ~ x ~ ~ x ~")\n  .release(0.15)`, "synth"],
  ["Acid line", `n("0 0 12 0 3 0 7 10")\n  .scale("C2:minor")\n  .fast(2)\n  .cutoff("<400 800 1600 3200>")\n  .resonance(16)\n  .legato(0.5)`, "synth"],
  ["Melody", `n("0 [2 4] <3 5> [~ 7] 6 <4 [5 4]> 2 ~")\n  .scale("D4:dorian")\n  .off(0.25, (p) => p.add(2).gain(0.4))`, "synth"],
];

const REFERENCE = [
  ["Mini-notation", `"a b c" sequence  "[a b]" group  "<a b>" one per cycle  "a*2" faster  "a/2" slower  "~" rest  "a?" maybe  "a!3" repeat  "a@3" longer  "a(3,8)" euclid  "a, b" together`],
  ["Sources", `s("bd sd")  note("c4 e4")  n("0 2 4").scale("C:minor")  stack(a, b)  cat(a, b)  seq(a, b)`],
  ["Time", `.fast(2) .slow(2) .rev() .every(4, rev) .iter(4) .ply(2) .off(0.25, fn) .chunk(4, fn) .palindrome() .late(0.1)`],
  ["Chance", `.sometimes(fn) .often(fn) .rarely(fn) .degradeBy(0.3) .struct("x ~ x x") .mask("1 0 1 1") .euclid(3, 8)`],
  ["Sound", `.gain(0.8) .pan(0.3) .cutoff(1200) .resonance(8) .attack(0.01) .release(0.3) .legato(0.5) .speed(2) .decay(0.5) .tune(-2)`],
  ["Notes", `.scale("A:minor") .add(7) .transpose(12) .arp("up")  signals: sine saw rand .range(lo, hi)`],
  ["Drums", `bd sd cp hh oh lt mt ht rim cb cr rd sh tb perc fx`],
];

const TOKENS = /(\/\/[^\n]*)|("(?:[^"\\\n]|\\.)*"?|'(?:[^'\\\n]|\\.)*'?|`[^`]*`?)|(\b\d+(?:\.\d+)?\b)|(\.[a-zA-Z_]\w*)(?=\()/g;
const escHtml = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);

// One pass over the source so markup from one rule is never matched by another.
function highlight(src: string) {
  let out = "", last = 0;
  for (const m of src.matchAll(TOKENS)) {
    out += escHtml(src.slice(last, m.index));
    const cls = m[1] ? "c" : m[2] ? "s" : m[3] ? "n" : "f";
    out += cls === "f" ? `.<i class="f">${escHtml(m[0].slice(1))}</i>` : `<i class="${cls}">${escHtml(m[0])}</i>`;
    last = m.index! + m[0].length;
  }
  return out + escHtml(src.slice(last)) + "\n";
}

export function codeView(): HTMLElement {
  const codeTracks = app.project.tracks.filter((t) => t.code !== undefined);
  if (!codeTracks.length) {
    const start = (i?: number) => {
      addTrack("code");
      const t = app.track, ex = EXAMPLES[i ?? -1];
      if (t && ex) { t.code = ex[1]; t.instrument = ex[2] === "drums" ? { type: "drums", params: defaultDrums() } : { type: "synth", params: defaultSynth() }; app.compile(t); app.changed({ rebuild: t }); }
      app.view = "code"; app.render();
    };
    return h("div", { class: "code-start" }, h("h2", null, "Write music as text"), h("p", { class: "muted" }, "A pattern is one short line. It plays in time with the rest of the song and changes the moment you run it."),
      h("div", { class: "code-cards" }, ...EXAMPLES.map(([name, src], i) => { const pre = h("pre", { class: "code-hl" }); pre.innerHTML = highlight(src); return h("button", { class: "code-card", onclick: () => start(i) }, h("strong", null, name), pre); })),
      button("Add a code track", () => start(), { class: "primary" }));
  }
  const t = codeTracks.find((x) => x.id === app.selTrack) ?? codeTracks[0];
  app.selTrack = t.id;
  const ta = h("textarea", { class: "code-in", spellcheck: false, value: t.code ?? "" }) as HTMLTextAreaElement;
  const pre = h("pre", { class: "code-hl", "aria-hidden": "true" });
  pre.innerHTML = highlight(ta.value);
  const err = h("div", { class: "code-err" }, app.codeErrors.get(t.id) ?? "");
  const running = app.engine.patterns.has(t.id);

  const run = () => {
    t.code = ta.value;
    app.holdCode(t.code, false);
    app.compile(t);
    err.textContent = app.codeErrors.get(t.id) ?? "";
    ed.classList.toggle("bad", app.codeErrors.has(t.id));
    ed.classList.remove("flash"); void ed.offsetWidth; ed.classList.add("flash");
    if (!app.codeErrors.has(t.id) && !app.engine.playing) app.play();
    app.changed({ render: false });
    status.textContent = app.engine.patterns.has(t.id) ? "running" : "stopped";
  };
  const stop = () => { app.engine.patterns.delete(t.id); status.textContent = "stopped"; };
  ta.addEventListener("input", () => { pre.innerHTML = highlight(ta.value); if (t.code !== undefined && app.isHeld(t.code)) app.holdCode(ta.value); t.code = ta.value; app.changed({ render: false }); });
  ta.addEventListener("scroll", () => { pre.scrollTop = ta.scrollTop; pre.scrollLeft = ta.scrollLeft; });
  ta.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); run(); }
    if ((e.ctrlKey || e.metaKey) && e.key === ".") { e.preventDefault(); stop(); }
    if (e.key === "Tab") { e.preventDefault(); ta.setRangeText("  ", ta.selectionStart, ta.selectionEnd, "end"); pre.innerHTML = highlight(ta.value); }
    e.stopPropagation();
  });
  const ed = h("div", { class: `code-ed ${app.codeErrors.has(t.id) ? "bad" : ""}` }, pre, ta);
  const status = h("span", { class: "muted sm" }, running ? "running" : "stopped");

  const instType = t.instrument.type === "drums" ? "drums" : "synth";
  const setInst = (v: "synth" | "drums") => {
    app.checkpoint();
    t.instrument = v === "drums" ? { type: "drums", params: defaultDrums() } : { type: "synth", params: defaultSynth() };
    app.changed({ rebuild: t });
  };

  const vis = h("canvas", { class: "pat-vis" }) as HTMLCanvasElement;
  drawPattern(vis, t);

  return h("div", { class: "view-code" },
    h("div", { class: "code-main" },
      h("div", { class: "toolbar" },
        codeTracks.length > 1 ? select(t.id, codeTracks.map((x) => [x.id, x.name] as [string, string]), (v) => { app.selTrack = v; app.render(); }) : h("strong", null, t.name),
        h("label", null, "Plays ", select(instType, [["synth", "Synth"], ["drums", "Drum machine"]], setInst)),
        button(h("span", null, needle(false), "Run"), run, { class: "sm primary", title: "Ctrl+Enter" }),
        button(h("span", null, icon("stop"), "Stop"), stop, { class: "sm", title: "Ctrl+." }),
        status,
        button(h("span", null, icon("plus"), "Code track"), () => { addTrack("code"); app.view = "code"; app.render(); }, { class: "sm ghost" }),
        select("", [["", "Examples"], ...EXAMPLES.map(([n], i) => [String(i), n] as [string, string])], (v) => {
          if (v === "") return;
          const [, src, kind] = EXAMPLES[Number(v)];
          app.checkpoint();
          t.code = src;
          if (kind !== instType) t.instrument = kind === "drums" ? { type: "drums", params: defaultDrums() } : { type: "synth", params: defaultSynth() };
          app.compile(t);
          app.changed({ rebuild: t });
          if (!app.codeErrors.has(t.id) && !app.engine.playing) app.play();
        })),
      ed, err, vis),
    h("aside", { class: "code-ref" }, h("h3", null, "Reference"), ...REFERENCE.map(([k, v]) => h("div", null, h("div", { class: "glabel" }, k), h("code", null, v))),
      h("p", { class: "muted sm" }, "One cycle is one bar. Code tracks go through the mixer like any other track, so effects, sends and recording all apply.")));
}

function drawPattern(c: HTMLCanvasElement, t: Track) {
  const draw = () => {
    if (!c.isConnected) return;
    const pat = app.engine.patterns.get(t.id);
    const dpr = devicePixelRatio || 1, w = c.clientWidth, hh = c.clientHeight;
    if (c.width !== w * dpr) { c.width = w * dpr; c.height = hh * dpr; }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    const now = app.engine.playing ? app.engine.beat / barLen(app.project.sig) : 0;
    const from = Math.floor(now), span = 2;
    g.fillStyle = tc("bg3");
    for (let k = 0; k <= span * 4; k++) g.fillRect((k / (span * 4)) * w, 0, 1, hh);
    if (pat) {
      let evs: { b: number; e: number; v: Value }[] = [];
      try { evs = pat.onsets(from, from + span); } catch { /* shown as an error elsewhere */ }
      const keyOf = (v: Value) => (v.note !== undefined ? parseNote(v.note as string) : v.n !== undefined ? 60 + Number(v.n) : String(v.s ?? "").length * 7);
      const ks = evs.map((e) => keyOf(e.v));
      const lo = Math.min(...ks), hi = Math.max(...ks), range = Math.max(1, hi - lo);
      evs.forEach((e, i) => {
        const x = ((e.b - from) / span) * w, ww = Math.max(2, ((e.e - e.b) / span) * w - 2);
        const y = hh - 10 - ((ks[i] - lo) / range) * (hh - 24);
        const active = now >= e.b && now < e.e;
        g.fillStyle = active ? tc("text") : `hsl(${t.hue} 70% ${50 + Number(e.v.gain ?? 0.8) * 15}%)`;
        g.fillRect(x, y - 4, ww, 8);
      });
    }
    g.fillStyle = tc("text");
    g.fillRect(((now - from) / span) * w, 0, 2, hh);
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
}
