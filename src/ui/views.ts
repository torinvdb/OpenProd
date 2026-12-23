import type { View } from "./app.ts";
import type { IconName } from "./dom.ts";

export const VIEW_INFO: Record<View, { label: string; icon: IconName; group: string; about: string }> = {
  arrange: { label: "Arrange", icon: "arrange", group: "Make", about: "The timeline: record, place and edit clips from start to end" },
  session: { label: "Session", icon: "grid", group: "Make", about: "The clip grid: launch loops and try ideas" },
  sound: { label: "Sound Design", icon: "synth", group: "Make", about: "Build a synth or sampler sound" },
  code: { label: "Code", icon: "code", group: "Make", about: "Write patterns as code" },
  mix: { label: "Mixer", icon: "mixer", group: "Finish", about: "Balance tracks, effects and sends" },
  master: { label: "Master", icon: "master", group: "Finish", about: "Make the finished song loud and even" },
  dj: { label: "DJ", icon: "disc", group: "Perform", about: "Mix finished songs on two or four decks" },
};
