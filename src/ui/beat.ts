import { defaultDrums, demoProject, newClip, newTrack, type Project } from "../core/project.ts";

// Split the existing demo beat into single-pad tracks. Leave a tom row for the first edit.
export const rows = [
  { name: "Kick", pitch: 36, hue: 164, velocity: 0.95 },
  { name: "Snare", pitch: 37, hue: 25, velocity: 0.85 },
  { name: "Hi-hat", pitch: 39, hue: 207, velocity: 0.6 },
  { name: "Tom", pitch: 41, hue: 267, velocity: 0.7 },
];

export function beatProject(): Project {
  const project = demoProject();
  const source = project.tracks[0].slots[1]!;
  const tracks = rows.map(({ name, pitch, hue }) => {
    const t = newTrack(name, { type: "drums", params: defaultDrums() }, hue, 1);
    const c = newClip(name, 4, hue, source.notes.filter(n => n.p === pitch));
    t.slots[0] = c;
    t.lane.push({ clip: c.id, start: 0, len: 4 });
    return t;
  });
  return { ...project, name: "First beat", scenes: ["Beat"], arrangeLen: 1, tracks };
}

// Never trim or remap a more complex Studio project to make it fit.
export function isBeat(p: Project) {
  return p.scenes.length === 1 && p.sig[0] === 4 && p.sig[1] === 4 && p.tracks.length === rows.length &&
    p.tracks.every((track, i) => {
      const c = track.slots[0];
      return track.instrument.type === "drums" && !track.code && c?.len === 4 &&
        c.notes.every(n => n.p === rows[i].pitch && n.t >= 0 && n.t < 4 && Number.isInteger(n.t * 4)) &&
        new Set(c.notes.map(n => n.t)).size === c.notes.length;
    });
}
