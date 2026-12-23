// Headphones and hardware mixers: which way each part of the DJ setup leaves the computer.
import type { Target } from "../io/output.ts";
import { app } from "./app.ts";
import { button, h, select, toast } from "./dom.ts";
import { DECKS, type Deck } from "../dj/deck.ts";

const STORE = "openprod-dj-out";
const SPLIT = "split"; // main in the left ear, headphones in the right
type Prefs = { mixer: boolean; phones: Target; decks: Target[]; studio: Target; mix: number; level: number };
const prefs: Prefs = { mixer: false, phones: "off", decks: [], studio: "ch:0", mix: 0, level: 0.8 };
try { Object.assign(prefs, JSON.parse(localStorage.getItem(STORE) ?? "{}")); } catch { /* start fresh */ }
// One pair of channels per deck, in order, like the channels on a mixer.
prefs.decks = DECKS.map((_, i) => prefs.decks[i] ?? `ch:${i * 2}`);
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(prefs)); } catch { /* lasts until the page closes */ } };

let decks: Deck[] = [];
const direct = new Map<Deck, AudioNode>(); // each deck on its way to a hardware mixer
let cueSide: GainNode, mainSide: GainNode, phones: GainNode;

function level() {
  const t = app.ctx.currentTime;
  cueSide.gain.setTargetAtTime(Math.cos((prefs.mix * Math.PI) / 2), t, 0.01);
  mainSide.gain.setTargetAtTime(Math.sin((prefs.mix * Math.PI) / 2), t, 0.01);
  phones.gain.setTargetAtTime(prefs.level, t, 0.01);
}

// The master limiter holds the main mix back. The headphones and the direct outputs wait as long, so beats line up.
function late(from: AudioNode) {
  const d = app.ctx.createDelay(0.1);
  d.delayTime.value = app.engine.masterDelay;
  from.connect(d);
  return d;
}

export const djOut = {
  cue: null as unknown as GainNode, // where the decks send when their headphone button is on

  // Builds the headphone bus.
  setup() {
    const ctx = app.ctx;
    this.cue = ctx.createGain();
    cueSide = ctx.createGain(); mainSide = ctx.createGain(); phones = ctx.createGain();
    late(this.cue).connect(cueSide).connect(phones);
    app.engine.master.out.connect(mainSide).connect(phones);
    level();
    app.out.on(() => { this.route(); app.render(); });
    app.out.onError = (m) => toast(m, "error");
  },

  // The decks in use.
  use(list: Deck[]) {
    for (const d of decks) if (!list.includes(d)) app.out.feed(`deck${d.index}`, direct.get(d)!, "off");
    decks = list;
    for (const d of decks) if (!direct.has(d)) direct.set(d, late(d.fxOut));
    this.route();
  },

  route() {
    const hw = this.hardware, split = !hw && prefs.phones === SPLIT;
    decks.forEach((d, i) => {
      d.toMix(!hw);
      app.out.feed(`deck${i}`, direct.get(d)!, hw ? prefs.decks[i] : "off");
    });
    app.out.feed("main", app.engine.master.out, hw ? prefs.studio : split ? "left" : "ch:0");
    app.out.feed("phones", phones, hw ? "off" : split ? "right" : prefs.phones);
  },

  // A hardware mixer does the mixing. Without it plugged in, the mix goes back to the screen so the decks are never silent.
  get hardware() { return prefs.mixer && decks.every((_, i) => app.out.available(prefs.decks[i])); },
  get ready() { return this.hardware || prefs.phones === SPLIT || app.out.available(prefs.phones); },
  get on() { return !prefs.mixer && prefs.phones !== "off"; },
  get mix() { return prefs.mix; }, set mix(v: number) { prefs.mix = v; level(); save(); },
  get level() { return prefs.level; }, set level(v: number) { prefs.level = v; level(); save(); },

  get label() {
    if (prefs.mixer) return this.hardware ? "Mixing on your mixer" : "Mixer not connected";
    if (prefs.phones === "off") return "Set up headphones";
    return this.ready ? "Headphones on" : "Headphones not connected";
  },

  open() {
    const body = h("div", { class: "outs" });
    const d = h("dialog", { class: "song-dialog", "aria-label": "Headphones and outputs" },
      h("div", { class: "song-line" }, h("h2", null, "Headphones and outputs"), button("Close", () => d.close())), body);
    const draw = () => body.replaceChildren(...form());
    const set = (p: Partial<Prefs>) => { Object.assign(prefs, p); save(); this.route(); draw(); app.render(); };
    const place = (label: string, value: Target, pick: (t: Target) => void, extra: [Target, string][] = []) => {
      const list = [...extra, ...app.out.targets()];
      if (!list.some(([t]) => t === value)) list.push([value, "Not connected right now"]);
      const s = select(value, list, pick);
      s.setAttribute("aria-label", label);
      return h("label", { class: "out-row" }, h("span", null, label), s,
        button("Test", () => app.out.test(value === SPLIT ? "right" : value), { class: "sm", title: `Play three beeps through ${label}` }));
    };
    const form = (): Node[] => {
      const n = app.out.channels, choice = (mixer: boolean, title: string, about: string) =>
        h("button", { class: `btn out-choice ${prefs.mixer === mixer ? "on" : ""}`, "aria-pressed": String(prefs.mixer === mixer), onclick: () => set({ mixer }) }, h("b", null, title), h("small", null, about));
      return [
        mainOutput(),
        h("p", { class: "muted sm" }, n > 2 ? `This output has ${n} channels.`
          : "This output has 2 channels. If your mixer or controller has more, choose it above. If it is chosen and still shows 2, see the DJ guide."),
        h("div", { class: "out-choices" },
          choice(false, "Mix on screen", "For DJ controllers and sound cards. OpenProd mixes and sends the headphone channel."),
          choice(true, "Mix on my mixer", "Each deck gets its own channel. Use the faders, EQ and CUE buttons on the mixer.")),
        ...(prefs.mixer ? [
          ...decks.map((_, i) => place(`Deck ${DECKS[i]}`, prefs.decks[i], (v) => set({ decks: prefs.decks.map((x, k) => (k === i ? v : x)) }))),
          place("Studio and sampler", prefs.studio, (v) => set({ studio: v }), [["off", "Off"]]),
          h("p", { class: "muted sm" }, this.hardware ? "Set these channels on the mixer to USB. The crossfader, channel faders and headphone buttons on screen are not used."
            : `The decks are mixed on screen until every deck here has a connected output.${decks.length * 2 > n ? ` ${decks.length} decks need ${decks.length * 2} channels, and the main output has ${n}.` : ""}`),
        ] : [
          place("Headphones", prefs.phones, (v) => set({ phones: v }), [["off", "Off"], [SPLIT, "Splitter cable: main left, headphones right"]]),
          h("p", { class: "muted sm" }, "DJ controllers usually have the headphone jack on channels 3 and 4. Then press the headphone button on a deck to hear it before it goes to the speakers."),
        ]),
      ];
    };
    draw();
    const off = app.out.on(draw);
    d.onclose = () => { off(); d.remove(); };
    document.body.append(d);
    d.showModal();
  },
};

// The main output device, and a way to make the browser show the devices.
export function mainOutput(): HTMLElement {
  const out = app.out, fail = (e: unknown) => toast(e instanceof Error ? e.message : String(e), "error");
  const show = async () => { try { const id = await out.ask(); if (id && out.canPickMain) await out.setMain(id); } catch (e) { fail(e); } };
  const row = (...kids: Node[]) => h("div", { class: "out-row" }, h("span", null, "Main output"), ...kids);
  if (!out.named) return row(button("Show my audio devices", show, { class: "sm", title: "The browser asks for the microphone first, because it hides device names until then. Nothing is recorded" }));
  if (!out.canPickMain) return row(h("span", { class: "muted sm" }, "This browser plays through the system default output. Choose the device in your system's sound settings."));
  const list: [string, string][] = [["", "System default"], ...out.devices.map((d): [string, string] => [d.id, d.name])];
  if (!list.some(([id]) => id === out.main)) list.push([out.main, "Not connected right now"]);
  const s = select(out.main, list, (id) => out.setMain(id).catch(fail));
  s.setAttribute("aria-label", "Main output");
  return row(s);
}
