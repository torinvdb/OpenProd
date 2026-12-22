import { app } from "./app.ts";
import { button, h, icon, toast } from "./dom.ts";
import { audioIn } from "./recording.ts";
import { detect } from "../core/pitch.ts";
import { noteName } from "../core/util.ts";

// A chromatic tuner on the audio input.
export async function openTuner() {
  const mic = audioIn(), was = mic.open;
  try { await mic.start(app.track?.instrument.type === "audio" ? app.track.instrument.params.input : ""); } catch (e) { toast(e instanceof Error ? e.message : String(e), "error"); return; }
  const name = h("strong", null, "-"), info = h("span", { class: "muted" }, "Play one note"), pin = h("i"), dial = h("div", { class: "tuner-dial" }, h("b"), pin);
  const d = h("dialog", { class: "song-dialog tuner", "aria-label": "Tuner" }, h("div", { class: "song-line" }, h("h2", null, "Tuner"), button(icon("x"), () => d.close(), { class: "ghost", title: "Close" })), name, dial, info);
  const buf = new Float32Array(mic.meter!.fftSize);
  let smooth = NaN;
  const tick = () => {
    if (!d.open || !mic.meter) return;
    setTimeout(tick, 60);
    mic.meter.getFloatTimeDomainData(buf);
    const hz = [...detect(buf, app.ctx.sampleRate).f0].filter(Boolean).sort((a, b) => a - b), f = hz[hz.length >> 1];
    if (!f) return;
    const m = 69 + 12 * Math.log2(f / 440);
    smooth = Math.abs(m - smooth) < 0.6 ? smooth * 0.7 + m * 0.3 : m;
    const near = Math.round(smooth), off = Math.round((smooth - near) * 100);
    name.textContent = noteName(near);
    pin.style.left = `${50 + off}%`;
    d.classList.toggle("good", Math.abs(off) <= 4);
    info.textContent = Math.abs(off) <= 4 ? "In tune" : off < 0 ? `${-off} cents flat. Tune up` : `${off} cents sharp. Tune down`;
  };
  d.onclose = () => { d.remove(); if (!was) mic.close(); };
  document.body.append(d);
  d.showModal();
  tick();
}
