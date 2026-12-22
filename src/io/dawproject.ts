// DAWproject (https://github.com/bitwig/dawproject, MIT) export and import.
// Opens in Bitwig Studio, Studio One, Cubase, Cubasis, VST Live and n-Track, and in Reaper through converters.
import { clipOf, defaultSynth, newClip, newTrack, type Note, type Project } from "../core/project.ts";
import { dbToGain } from "../core/util.ts";
import { played } from "../core/midi-fx.ts";
import { barAt, barStart, timeMap, validSig } from "../core/time.ts";
import { NAME } from "../brand.ts";
import { unzip, zip } from "./zip.ts";

const esc = (s: string) => s.replace(/[<>&"]/g, (c) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" })[c]!);
export function hueToHex(h: number, sat = 0.6, light = 0.55) {
  const a = sat * Math.min(light, 1 - light);
  const f = (n: number) => {
    const k = (n + h / 30) % 12;
    return Math.round(255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return `#${[f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, "0")).join("")}`;
}

export type Stem = { trackId: string; wav: Uint8Array; seconds: number; sampleRate: number };

export function exportDawproject(p: Project, stems: Stem[] = []): Uint8Array {
  let id = 0;
  const nid = () => `id${id++}`;
  const masterId = "master";
  const notesXml = (notes: Note[], from = 0, until = Infinity) =>
    notes.filter((n) => n.t >= from && n.t < until)
      .map((n) => `<Note time="${(n.t - from).toFixed(6)}" duration="${n.d.toFixed(6)}" channel="0" key="${n.p}" vel="${n.v.toFixed(6)}" rel="0.5"/>`).join("");
  const trackIds = new Map<string, string>();
  const tracks = p.tracks.map((t) => {
    const tid = nid();
    trackIds.set(t.id, tid);
    const audio = stems.some((s) => s.trackId === t.id);
    return `<Track contentType="${audio ? "audio notes" : "notes"}" loaded="true" id="${tid}" name="${esc(t.name)}" color="${hueToHex(t.hue)}">
      <Channel audioChannels="2" destination="${masterId}" role="regular" solo="${t.solo}" id="${nid()}">
        <Mute value="${t.mute}" id="${nid()}" name="Mute"/>
        <Pan max="1.0" min="0.0" unit="normalized" value="${((t.pan + 1) / 2).toFixed(6)}" id="${nid()}" name="Pan"/>
        <Volume max="2.0" min="0.0" unit="linear" value="${dbToGain(t.vol).toFixed(6)}" id="${nid()}" name="Volume"/>
      </Channel>
    </Track>`;
  });
  const lanes = p.tracks.map((t) => {
    const clips = t.lane.map((pl) => {
      const c = clipOf(t, pl.clip);
      if (!c) return "";
      // Unroll looped clips so every importer sees the same notes.
      const notes = played(t.noteFx, p.key, c, pl);
      return `<Clip time="${pl.start}" duration="${pl.len}" playStart="0.0" name="${esc(c.name)}"><Notes id="${nid()}">${notesXml(notes)}</Notes></Clip>`;
    }).join("");
    const stem = stems.find((s) => s.trackId === t.id);
    const audioClip = stem ? `<Clip time="0.0" duration="${timeMap(p).beat(stem.seconds).toFixed(6)}" playStart="0.0" name="${esc(t.name)} (audio)">
      <Audio channels="2" duration="${stem.seconds.toFixed(6)}" sampleRate="${stem.sampleRate}" id="${nid()}"><File path="audio/${esc(t.name)}.wav"/></Audio></Clip>` : "";
    return `<Lanes track="${trackIds.get(t.id)}" id="${nid()}"><Clips id="${nid()}">${clips}${audioClip}</Clips></Lanes>`;
  }).join("");
  const scenes = p.scenes.map((name, si) => `<Scene id="${nid()}" name="${esc(name)}"><Lanes id="${nid()}">${p.tracks.map((t) => {
    const c = t.slots[si];
    return `<ClipSlot track="${trackIds.get(t.id)}" hasStop="true" id="${nid()}">${c ? `<Clip time="0.0" duration="${c.len}" playStart="0.0" loopStart="0.0" loopEnd="${c.len}" name="${esc(c.name)}"><Notes id="${nid()}">${notesXml(c.notes)}</Notes></Clip>` : ""}</ClipSlot>`;
  }).join("")}</Lanes></Scene>`).join("");

  const tempoId = nid(), sigId = nid(), changes = [...(p.tempo?.some((t) => t.beat === 0) ? [] : [{ beat: 0, bpm: p.bpm }]), ...(p.tempo ?? [])];
  const marks = p.markers?.length ? `<Markers id="${nid()}">${p.markers.map((m) => `<Marker time="${m.beat}" name="${esc(m.name)}"/>`).join("")}</Markers>` : "";
  const tempoLane = p.tempo?.length ? `<TempoAutomation unit="bpm" id="${nid()}"><Target parameter="${tempoId}"/>${changes.map((t) => `<RealPoint time="${t.beat}" value="${t.bpm.toFixed(6)}" interpolation="${t.glide ? "linear" : "hold"}"/>`).join("")}</TempoAutomation>` : "";
  const sigLane = p.sigs?.length ? `<TimeSignatureAutomation id="${nid()}"><Target parameter="${sigId}"/>${[{ bar: 0, sig: p.sig }, ...p.sigs].map((c) => `<TimeSignaturePoint time="${barStart(p, c.bar)}" numerator="${c.sig[0]}" denominator="${c.sig[1]}"/>`).join("")}</TimeSignatureAutomation>` : "";

  const xml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Project version="1.0">
  <Application name="${NAME}" version="0.1"/>
  <Transport>
    <Tempo max="666.0" min="20.0" unit="bpm" value="${p.bpm.toFixed(6)}" id="${tempoId}" name="Tempo"/>
    <TimeSignature denominator="${p.sig[1]}" numerator="${p.sig[0]}" id="${sigId}"/>
  </Transport>
  <Structure>
    ${tracks.join("\n    ")}
    <Track contentType="audio notes" loaded="true" id="${nid()}" name="Master">
      <Channel audioChannels="2" role="master" solo="false" id="${masterId}">
        <Volume max="2.0" min="0.0" unit="linear" value="${dbToGain(p.master.vol).toFixed(6)}" id="${nid()}" name="Volume"/>
      </Channel>
    </Track>
  </Structure>
  <Arrangement id="${nid()}"><Lanes timeUnit="beats" id="${nid()}">${lanes}</Lanes>${marks}${tempoLane}${sigLane}</Arrangement>
  <Scenes>${scenes}</Scenes>
</Project>`;
  const meta = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<MetaData><Title>${esc(p.name)}</Title><Comment>Made with ${NAME}</Comment></MetaData>`;
  const files: Record<string, Uint8Array | string> = { "project.xml": xml, "metadata.xml": meta };
  for (const s of stems) {
    const t = p.tracks.find((x) => x.id === s.trackId);
    if (t) files[`audio/${t.name}.wav`] = s.wav;
  }
  return zip(files);
}

// Imports note clips, tempo and mixer settings. Plugins and audio clips are listed but not loaded.
export async function importDawproject(buf: Uint8Array, base: Project): Promise<{ project: Project; skipped: string[] }> {
  const files = await unzip(buf);
  const xml = files.get("project.xml");
  if (!xml) throw new Error("project.xml is missing");
  const doc = new DOMParser().parseFromString(new TextDecoder().decode(xml), "application/xml");
  const p: Project = { ...base, tracks: [], scenes: ["1", "2", "3", "4"] };
  const tempo = doc.querySelector("Transport > Tempo")?.getAttribute("value");
  if (tempo) p.bpm = Math.round(Number(tempo) * 100) / 100;
  const attr = (e: Element, n: string) => Number(e.getAttribute(n));
  const meter = doc.querySelector("Transport > TimeSignature"), first = meter && [attr(meter, "numerator"), attr(meter, "denominator")];
  p.sig = validSig(first) ? first : [4, 4];
  delete p.sigs; delete p.tempo; delete p.markers;
  const tempi = Array.from(doc.querySelectorAll("Arrangement > TempoAutomation > RealPoint")).map((e) => ({ beat: attr(e, "time"), bpm: attr(e, "value"), ...(e.getAttribute("interpolation") === "linear" ? { glide: true } : {}) })).filter((t) => t.beat >= 0 && t.bpm > 4).sort((a, b) => a.beat - b.beat);
  if (tempi[0]?.beat === 0) p.bpm = Math.round(tempi[0].bpm * 100) / 100;
  if (tempi.some((t) => t.beat > 0)) p.tempo = tempi.filter((t) => t.beat > 0 || t.glide);
  for (const e of Array.from(doc.querySelectorAll("Arrangement > TimeSignatureAutomation > TimeSignaturePoint"))) {
    const sig = [attr(e, "numerator"), attr(e, "denominator")], at = attr(e, "time");
    if (!validSig(sig)) continue;
    if (at <= 0) { p.sig = sig; continue; }
    const b = barAt(p, at);
    if (at - b.start < 1e-3) (p.sigs ??= []).push({ bar: b.bar, sig });
  }
  const flags = Array.from(doc.querySelectorAll("Arrangement > Markers > Marker")).map((e) => ({ beat: attr(e, "time"), name: e.getAttribute("name") ?? "Marker" }));
  if (flags.length) p.markers = flags;
  const skipped: string[] = [];
  const byId = new Map<string, ReturnType<typeof newTrack>>();
  let hue = 0;
  for (const tr of Array.from(doc.querySelectorAll("Structure Track"))) {
    const ch = tr.querySelector(":scope > Channel");
    if (ch?.getAttribute("role") === "master") continue;
    const t = newTrack(tr.getAttribute("name") ?? "Track", { type: "synth", params: defaultSynth() }, (hue += 47) % 360, p.scenes.length);
    const vol = Number(ch?.querySelector(":scope > Volume")?.getAttribute("value") ?? 1);
    t.vol = Math.max(-60, Math.round(20 * Math.log10(Math.max(vol, 1e-4)) * 10) / 10);
    t.pan = Number(ch?.querySelector(":scope > Pan")?.getAttribute("value") ?? 0.5) * 2 - 1;
    t.mute = ch?.querySelector(":scope > Mute")?.getAttribute("value") === "true";
    for (const dev of Array.from(ch?.querySelectorAll("Devices > *") ?? [])) skipped.push(`${t.name}: ${dev.getAttribute("deviceName") ?? dev.tagName}`);
    byId.set(tr.getAttribute("id") ?? "", t);
    p.tracks.push(t);
  }
  for (const lane of Array.from(doc.querySelectorAll("Arrangement Lanes[track]"))) {
    const t = byId.get(lane.getAttribute("track") ?? "");
    if (!t) continue;
    for (const clip of Array.from(lane.querySelectorAll(":scope > Clips > Clip"))) {
      const notesEl = clip.querySelector("Notes");
      if (!notesEl) { if (clip.querySelector("Audio")) skipped.push(`${t.name}: audio clip`); continue; }
      const notes: Note[] = Array.from(notesEl.querySelectorAll("Note")).map((n) => ({
        t: Number(n.getAttribute("time")), d: Number(n.getAttribute("duration")), p: Number(n.getAttribute("key")), v: Number(n.getAttribute("vel") ?? 0.8),
      }));
      const start = Number(clip.getAttribute("time") ?? 0), len = Number(clip.getAttribute("duration") ?? 4);
      const c = newClip(clip.getAttribute("name") ?? t.name, len, t.hue, notes);
      const free = t.slots.findIndex((s) => !s);
      if (free >= 0) t.slots[free] = c; else { t.slots.push(c); }
      t.lane.push({ clip: c.id, start, len });
    }
  }
  const maxSlots = Math.max(p.scenes.length, ...p.tracks.map((t) => t.slots.length));
  while (p.scenes.length < maxSlots) p.scenes.push(String(p.scenes.length + 1));
  for (const t of p.tracks) while (t.slots.length < maxSlots) t.slots.push(null);
  return { project: p, skipped };
}
