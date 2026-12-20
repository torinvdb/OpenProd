import { groupIds, type GroupId } from "../core/project.ts";
import { app } from "./app.ts";
import { button, select, fader, h, knob, peakDb } from "./dom.ts";
import { tc, safeHue } from "./theme.ts";

const dbFmt = (v: number) => (v <= -59.5 ? "-inf" : `${v > 0 ? "+" : ""}${v.toFixed(1)}`);

export function meter(get: () => number[], cls = ""): HTMLCanvasElement {
  const c = h("canvas", { class: `meter ${cls}` }) as HTMLCanvasElement;
  const hold = [-120, -120];
  const draw = () => {
    if (!c.isConnected) return;
    const w = c.clientWidth, hh = c.clientHeight, dpr = devicePixelRatio || 1;
    if (c.width !== w * dpr) { c.width = w * dpr; c.height = hh * dpr; }
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    const vals = get();
    const horiz = w > hh;
    const bw = (horiz ? hh : w) / vals.length;
    vals.forEach((db, i) => {
      hold[i] = Math.max(db, (hold[i] ?? -120) - 0.6);
      if (horiz) {
        const x = (d: number) => w * Math.max(0, (d + 60) / 66);
        const gh = g.createLinearGradient(0, 0, w, 0);
        gh.addColorStop(0, tc("meterLo")); gh.addColorStop(0.8, tc("meterMid")); gh.addColorStop(0.92, tc("meterHi"));
        g.fillStyle = gh;
        g.fillRect(0, i * bw + 0.5, x(db), bw - 1);
        g.fillStyle = hold[i] > -0.1 ? tc("meterHi") : tc("muted");
        g.fillRect(x(hold[i]), i * bw + 0.5, 2, bw - 1);
        return;
      }
      const y = (d: number) => hh * (1 - Math.max(0, (d + 60) / 66));
      const grad = g.createLinearGradient(0, hh, 0, 0);
      grad.addColorStop(0, tc("meterLo")); grad.addColorStop(0.8, tc("meterMid")); grad.addColorStop(0.92, tc("meterHi"));
      g.fillStyle = grad;
      g.fillRect(i * bw + 1, y(db), bw - 2, hh - y(db));
      g.fillStyle = hold[i] > -0.1 ? tc("meterHi") : tc("muted");
      g.fillRect(i * bw + 1, y(hold[i]), bw - 2, 2);
    });
    requestAnimationFrame(draw);
  };
  requestAnimationFrame(draw);
  return c;
}

export function mixerView(): HTMLElement {
  const p = app.project, eng = app.engine;
  const lock = (el: HTMLSelectElement, label: string) => {
    el.setAttribute("aria-label", label);
    el.title = eng.playing ? "Stop playback to change routing or inserts" : label;
    el.disabled = eng.playing;
    return el;
  };
  const buses = groupIds.flatMap(id => {
    const bus = p.groups?.[id], node = eng.groups.get(id);
    if (!bus || !node) return [];
    const db = h("div", { class: "db" }, dbFmt(bus.vol));
    const insert = select(bus.insert, [["Off","Off"],["Warm","Warm drive"],["Bright","Bright EQ"],["Dark","Dark EQ"]], v => {
      if (eng.playing) return;
      app.checkpoint();
      bus.insert = v;
      app.changed({ rebuild: true });
    }, "bus-select");
    const toggle = (k: "mute" | "solo") => {
      const b = button(k === "mute" ? "M" : "S", () => {
        app.checkpoint(); bus[k] = !bus[k]; app.changed({ mix: true });
      }, { class: "xs" + (bus[k] ? " on" : ""), title: k + " " + id });
      b.setAttribute("aria-label", k + " " + id + " group");
      b.setAttribute("aria-pressed", String(bus[k]));
      return b;
    };
    return [h("div", { class: "strip subgroup" },
      h("div", { class: "sname" }, id), h("small", null, "Group insert"), lock(insert, id + " insert"),
      h("small", null, eng.playing ? "Stop to edit routing" : "Level includes sends"),
      h("div", { class: "fader-row" }, fader({ value: bus.vol, min: -60, max: 6, def: 0, label: id + " group level",
        onInput: v => { bus.vol = v; db.textContent = dbFmt(v); app.changed({ mix: true, render: false }); } }),
        meter(() => [peakDb(node.meter)])), db, h("div", { class: "row" }, toggle("mute"), toggle("solo")))];
  });
  const strips = p.tracks.map((t) => {
    const ch = eng.channels.get(t.id)!;
    const id = (k: string) => `[${t.name}].${k}`;
    const dbEl = h("div", { class: "db" }, dbFmt(t.vol));
    return h("div", { class: `strip ${t.id === app.selTrack ? "sel" : ""}`, style: `--hue:${safeHue(t.hue)}` },
      h("div", { class: "sname", onclick: () => { app.selTrack = t.id; app.render(); } }, t.name),
      lock(select<GroupId | "">(t.group ?? "", [["", "Master"], ...groupIds.map(id => [id, id] as [GroupId, string])], id => {
        if (eng.playing) return;
        app.checkpoint();
        if (id) {
          t.group = id;
          (p.groups ??= {})[id] ??= { vol: 0, mute: false, solo: false, insert: "Off" };
        } else delete t.group;
        app.changed({ rebuild: true });
      }, "bus-select"), t.name + " output"),
      knob({ label: "Send A", size: "s", value: t.sendA, min: 0, max: 1, id: id("send_a"), fmt: (v) => `${Math.round(v * 100)}`, onInput: (v) => { t.sendA = v; app.changed({ mix: true, render: false }); } }),
      knob({ label: "Send B", size: "s", value: t.sendB, min: 0, max: 1, id: id("send_b"), fmt: (v) => `${Math.round(v * 100)}`, onInput: (v) => { t.sendB = v; app.changed({ mix: true, render: false }); } }),
      knob({ label: "Pan", size: "s", value: t.pan, min: -1, max: 1, bipolar: true, def: 0, id: id("pan"), fmt: (v) => (Math.abs(v) < 0.02 ? "C" : v < 0 ? `L${Math.round(-v * 100)}` : `R${Math.round(v * 100)}`), onInput: (v) => { t.pan = v; app.changed({ mix: true, render: false }); } }),
      h("div", { class: "fader-row" },
        fader({ value: t.vol, min: -60, max: 6, def: 0, id: id("volume"), label: `${t.name} volume`, onInput: (v) => { t.vol = v; dbEl.textContent = dbFmt(v); app.changed({ mix: true, render: false }); } }),
        meter(() => [peakDb(ch.meter)])),
      dbEl,
      h("div", { class: "row" },
        button("M", () => { t.mute = !t.mute; app.changed({ mix: true }); }, { class: `xs ${t.mute ? "on warn" : ""}`, title: "Mute", id: id("mute") }),
        button("S", () => { t.solo = !t.solo; app.changed({ mix: true }); }, { class: `xs ${t.solo ? "on" : ""}`, title: "Solo", id: id("solo") })),
    );
  });

  const m = p.master;
  const master = h("div", { class: "strip master" },
    h("div", { class: "sname" }, "Master"),
    knob({ label: "Glue", size: "s", value: m.glue, min: 0, max: 1, id: "[Master].glue", fmt: (v) => `${Math.round(v * 100)}%`, onInput: (v) => { m.glue = v; app.changed({ mix: true, render: false }); } }),
    knob({ label: "Low", size: "s", value: m.eqLow, min: -12, max: 12, bipolar: true, def: 0, fmt: (v) => `${v.toFixed(1)}`, onInput: (v) => { m.eqLow = v; app.changed({ mix: true, render: false }); } }),
    knob({ label: "High", size: "s", value: m.eqHigh, min: -12, max: 12, bipolar: true, def: 0, fmt: (v) => `${v.toFixed(1)}`, onInput: (v) => { m.eqHigh = v; app.changed({ mix: true, render: false }); } }),
    h("div", { class: "fader-row" },
      fader({ value: m.vol, min: -60, max: 6, def: 0, id: "[Master].volume", label: "Master volume", onInput: (v) => { m.vol = v; app.changed({ mix: true, render: false }); } }),
      meter(() => [peakDb(eng.master.meterL), peakDb(eng.master.meterR)])),
    knob({ label: "Ceiling", size: "s", value: m.ceiling, min: -6, max: 0, fmt: (v) => `${v.toFixed(1)}dB`, onInput: (v) => { m.ceiling = v; app.changed({ mix: true, render: false }); } }),
    h("div", { class: "db reduction" }, "GR ", h("span", null, "0.0")),
  );
  const gr = master.querySelector(".reduction span")!;
  const tick = () => {
    if (!master.isConnected) return;
    gr.textContent = (eng.master.limiter.reduction + eng.master.glue.reduction).toFixed(1);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
  const returns = h("div", { class: "strip ret" }, h("div", { class: "sname" }, "A Reverb"), h("p", { class: "muted xs" }, "Send A"), h("div", { class: "sname" }, "B Delay"), h("p", { class: "muted xs" }, "Send B, tempo synced"));
  return h("div", { class: "mixer" }, h("div", { class: "strips" }, ...strips, ...buses, returns, master));
}
