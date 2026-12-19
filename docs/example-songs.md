# Example songs

OpenProd ships with two complete tracks written as code. You can open them finished, or rebuild them one step at a time with a short note on each step. They are a fast way to learn the studio and a starting point for your own tracks.

| Song | Style | Key, tempo | Length |
| --- | --- | --- | --- |
| Night Drive | Progressive techno that builds for 64 bars and drops hard | F minor (4A), 128 BPM | 112 bars, 3:30 |
| Second Sun | Melodic techno with long DJ intro and outro | C minor (5A), 128 BPM | 96 bars, 3:00 |

The two keys sit next to each other on the Camelot wheel, so they mix in key.

## Guided build

![A step of the guided build, with the automation lanes open](media/guide.png)

1. Open the folder menu.
2. Choose **Build "Night Drive" step by step**.
3. A card appears at the bottom right. Press **Listen** to hear the current step, **Next step** to add the next part and **Back** to undo it.

Each step switches to the view that shows it best: the piano roll for a drum pattern, the synth for a sound, the arrangement for the timeline and automation, and Master for the final step. The steps for Night Drive:

| Step | What it adds |
| --- | --- |
| 1 | Empty project at 128 BPM with eight scenes |
| 2 | Kick: four on the floor with the 909 style kick, plus a distorted layer for the drop |
| 3 | Hats, claps, ride and shaker patterns |
| 4 | Rolling bass on the three 16ths between kicks |
| 5 | Acid line: mono saw, high resonance, glide and accents |
| 6 | Breakdown chords: F minor, D flat, A flat, E flat |
| 7 | Drop stabs and a lead hook |
| 8 | Build: snare roll from quarters to 32nds, riser, noise sweep |
| 9 | Arrangement: 112 bars from intro to DJ friendly outro |
| 10 | Automation: filters opening, the kick coming back filtered, the sweep rising |
| 11 | Master bus settings, ready for mastering |

## Open a finished song

Choose **Open "Night Drive"** from the folder menu. It loads the full arrangement. Press **Space** to play it from the start.

## Render a song without opening the studio

```sh
npm install --no-save playwright-core
npx openprod render night-drive --master -9 -o night-drive.wav
```

See [Command line](cli.md).

## Write your own song as code

Songs live in `src/songs/`. Each one is a list of steps, and each step changes the project. The helpers in `src/songs/build.ts` keep it short:

```ts
import { automate, clip, drumTrack, emptySong, place, steps, synthTrack, type Song } from "./build.ts";

export const mySong: Song = {
  id: "my-song", name: "My Song", about: "Four bars of house.",
  start: () => emptySong("My Song", 124, ["Main"]),
  steps: [
    { title: "Beat", say: "Kick and clap.", apply(p) {
      const d = drumTrack(p, "Drums", 20, { bd: "kick-909", cp: "clap" });
      clip(d, 0, "Beat", 4, [...steps("bd", "x...x...x...x..."), ...steps("cp", "....x.......x...")]);
      place(d, "Beat", 1, 9);
    } },
    { title: "Bass", say: "Off beat bass with a filter sweep.", view: "arrange", apply(p) {
      const b = synthTrack(p, "Bass", 200, { wave1: "sawtooth", cutoff: 400, mono: true });
      clip(b, 0, "Bass", 4, [0.5, 1.5, 2.5, 3.5].map((t) => ({ t, d: 0.4, p: 36, v: 0.8 })));
      place(b, "Bass", 1, 9);
      automate(b, "cutoff", [[1, 200], [9, 2000]]);
    } },
  ],
};
```

Add it to `SONGS` in `src/songs/index.ts` and it shows up in the folder menu. `steps()` takes one character per 16th (`x` hit, `X` accent, `.` rest). `line()` takes MIDI note numbers per 16th, with `-` to hold and `.` to rest.
