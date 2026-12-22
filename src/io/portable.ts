import { library } from "../dj/library.ts";
import { clipsOf, uid, type Project } from "../core/project.ts";
import { parseProject } from "./songs.ts";

function references(p: Project, map: (id: string) => string) {
  for (const t of p.tracks) {
    const i = t.instrument;
    for (const c of clipsOf(t)) if (c.audio) { c.audio.s = map(c.audio.s); for (const k of c.audio.takes ?? []) k.s = map(k.s); }
    if (i.type === "drums") for (const pad of i.params.pads) if (pad.sample) pad.sample = map(pad.sample);
    if (i.type === "sampler") {
      if (i.params.sample) i.params.sample = map(i.params.sample);
      for (const z of i.params.zones ?? []) z.s = map(z.s);
    }
  }
}

export async function portable(project: Project) {
  const p = structuredClone(project);
  const ids = new Set<string>();
  references(p, id => { if (!id.startsWith("factory:")) ids.add(id); return id; });
  const assets = [];
  for (const id of ids) {
    const blob = await library.audio("sample:" + id);
    if (!blob) throw new Error("Missing local sample: " + id);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    let text = "";
    for (let i = 0; i < bytes.length; i += 16384) text += String.fromCharCode(...bytes.subarray(i, i + 16384));
    assets.push({ id, data: btoa(text) });
  }
  return JSON.stringify(assets.length ? { ...p, assets } : p);
}

export async function unpack(raw: string, ctx: AudioContext) {
  const p = parseProject(raw) as Project & { assets?: {id: string; data: string}[] };
  const assets = p.assets ?? [];
  delete p.assets;
  const remap = new Map<string, string>();
  const files = new Map<string, Blob>();
  for (const { id, data } of assets) {
    if (typeof id !== "string" || id.startsWith("factory:") || remap.has(id)) throw new Error("Invalid sample ID");
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const key = uid("local");
    await ctx.decodeAudioData(bytes.buffer.slice(0));
    files.set(key, new Blob([bytes]));
    remap.set(id, key);
  }
  const missing = new Set<string>();
  references(p, id => {
    if (!id.startsWith("factory:") && !remap.has(id)) missing.add(id);
    return remap.get(id) ?? id;
  });
  for (const id of missing) if (!await library.audio("sample:" + id)) throw new Error("Missing local sample: " + id);
  await library.putSamples(files);
  return p;
}
