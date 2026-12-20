import { uid, type SamplerParams, type Track, type Zone } from "../core/project.ts";
import { noteName } from "../core/util.ts";
import { app } from "./app.ts";
import { button, h, pickFile, select } from "./dom.ts";

const selected = new WeakMap<SamplerParams, number>();
export function layers(track: Track, p: SamplerParams) {
  const zones = p.zones ?? [];
  const index = Math.min(selected.get(p) ?? 0, zones.length - 1);
  const z = zones[index];
  const msg = h("span", { role: "status" });
  function update(list: Zone[], active: number) {
    app.checkpoint();
    p.layered = true;
    p.zones = list;
    delete p.sample;
    selected.set(p, active);
    app.attachSamples();
    app.changed();
  }
  const single = (s: string, name: string): Zone => ({
    s, name, root: p.root, lo: 0, hi: 127, vlo: 0, vhi: 1,
    start: 0, end: 1, loop: false, gain: 1, seamMs: 0,
  });
  const add = button("Add layer", async () => {
    const [file] = await pickFile("audio/*");
    if (!file) return;
    const id = uid("s");
    try { await app.addSample(file, id); }
    catch { msg.textContent = "Could not decode or store this sample."; return; }
    if (!add.isConnected) return;
    const list = [...zones];
    if (!list.length && p.sample) list.push({ ...single(p.sample, "Original"), start: p.start ?? 0,
      end: p.end ?? 1, loop: p.loop, seamMs: p.seamMs ?? 0 });
    list.push({ ...single(id, file.name), gain: list.length ? 0.5 : 1 });
    update(list, list.length - 1);
  });
  const box = h("section", { class: "matrix layers" }, h("div", { class: "bench-line" },
    h("h2", null, "Sample layers"), z && !p.layered
      ? button("Edit as layers", () => update(zones.map(row => ({ ...row })), 0)) : add), msg);
  if (!z || !p.layered) {
    box.append(h("small", null, z ? "Editing enables overlapping layers. Unmapped notes become silent."
      : "Add a recording to map it across the keys. Overlapping ranges play together."));
    return box;
  }
  const picker = select(String(index), zones.map((row, i) => [String(i), (i + 1) + ". " + (row.name ?? row.s)]),
    id => { selected.set(p, Number(id)); app.render(); });
  picker.setAttribute("aria-label", "Sample layer");
  const remove = button("Remove layer", () => update(zones.filter(row => row !== z), 0));
  remove.disabled = zones.length === 1;
  function field(key: "root"|"lo"|"hi"|"vlo"|"vhi"|"gain"|"start"|"end"|"seamMs", label: string, max: number, scale = 1) {
    const value = () => z[key] ?? (key === "gain" || key === "end" ? 1 : 0);
    const display = () => Number((value() * scale).toFixed(4));
    const input = h("input", { type: "number", min: 0, max, step: scale === 1 ? 1 : "any", value: display(), "aria-label": label });
    input.onchange = () => {
      const n = input.valueAsNumber / scale;
      const next = { ...z, [key]: n };
      if (!Number.isFinite(n) || !input.checkValidity() || next.lo > next.hi || next.vlo > next.vhi ||
          (next.start ?? 0) >= (next.end ?? 1) || (next.start ?? 0) > 0.99) {
        input.value = String(display());
        msg.textContent = "Check the range. The previous value was kept.";
        return;
      }
      app.checkpoint();
      z[key] = n;
      app.changed();
    };
    return h("label", null, label, input);
  }
  const loop = z.loop ?? p.loop;
  box.append(h("div", { class: "bench-line" }, picker, remove,
    button(loop ? "Stop looping" : "Loop layer", () => { app.checkpoint(); z.loop = !loop; app.changed(); }),
    button("Hear overlap", () => app.engine.audition(track.id, Math.min(z.hi, Math.max(z.lo,z.root)), (z.vlo + z.vhi) / 2, 1.3))),
    h("div", { class: "zone-grid" },
      field("root", "Root note", 127), field("lo", "Lowest key", 127), field("hi", "Highest key", 127),
      field("vlo", "Velocity min %", 100, 100), field("vhi", "Velocity max %", 100, 100), field("gain", "Level %", 200, 100),
      field("start", "Start %", 99, 100), field("end", "End %", 100, 100), loop && field("seamMs", "Smooth ms", 30)),
    h("small", null, noteName(z.lo) + " to " + noteName(z.hi) + " · Root " + noteName(z.root) +
      " · All matching layers play. Gaps are silent."));
  return box;
}
