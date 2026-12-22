# Example songs

OpenProd ships with three complete tracks written as code. You can open them finished, or rebuild them one step at a time with a short note on each step. They are a fast way to learn the studio and a starting point for your own tracks.

| Song | Style | Key, tempo | Length |
| --- | --- | --- | --- |
| Night Drive | Dark progressive tech house with a plucked call and response | F minor (4A), 128 BPM | 128 bars, 4:00 |
| Second Sun | Bright progressive tech house with syncopated keys and a rising refrain | C minor (5A), 128 BPM | 128 bars, 4:00 |
| Low Water | Acoustic folk: fingerpicked and strummed steel-string guitars, bass, foot stomp, room for a singer | D major (10B), 84 BPM | 34 bars, 1:39 |

Night Drive and Second Sun are built for DJ sets. Their keys sit next to each other on the Camelot wheel. Both tracks start and finish with 32 bars of drums. For a manual blend, align bar 97 of Night Drive with bar 1 of Second Sun. Move the bass across after 16 bars. At 128 BPM the blend lasts 60 seconds. The exported audio includes another two seconds for effect tails.

In each arrangement, start at bar 53 to hear four bars of the theme, an eight-bar breakdown and the return at bar 65. Night Drive answers the pluck an octave up. Second Sun uses a rising mallet fill to bring the melody back. The authored keys above are useful when the DJ analyzer guesses a different key.

Low Water is a song to sing over. Each verse line gets two bars and starts on a downbeat: bars 5, 7, 9 and 11, then 21, 23, 25 and 27. The verse chords are D and A, Bm, D, G, Em, A, G, D. All three guitars use the Steel Acoustic Guitar from the factory sounds, with an Upright Bass and the Folk and Hands percussion.

## Guided build

![The guided build with the Acid piano roll open](media/guide.png)

1. Open the folder menu.
2. Choose **Build "Night Drive" step by step**.
3. Press **Listen** to start the drums. Pressing it again keeps the beat running. Use the top bar to stop.
4. Press **Next step** to add a layer. During playback, it enters at the next eight-bar phrase and fades up over one bar. If you tap ahead, layers line up on successive phrases. **Back** revisits an explanation without undoing edits or removing layers.
5. **Finish build** keeps your loop playing and opens the timeline. Choose **Play arrangement** to start the finished song from the beginning.

Each step switches to the view that shows it best: the piano roll for a drum pattern, the synth for a sound, the arrangement for the timeline and automation, and Master for the final step. The steps for Night Drive:

| Step | What it adds |
| --- | --- |
| 1 | Empty project at 128 BPM with eight scenes |
| 2 | Short F kick, a pitch sweep that ends before the first bass pickup |
| 3 | Soft brushes, shuffled ticks, dry claps and a short room sound |
| 4 | Rounded bass with pickups between kicks |
| 5 | A plucked question and two answers |
| 6 | Four lower chords for the breakdown |
| 7 | Hand drums to the left and a higher reply to the right |
| 8 | A rising snare rhythm followed by a one-beat rest |
| 9 | Arrangement with a drum intro and outro |
| 10 | Filters, delay throws and changes in stereo position |
| 11 | Light compression on the master |

## Open a finished song

Choose **Open "Night Drive"** from the folder menu. It loads the full arrangement. Press **Space** to play it from the start.

## Render a song without opening the studio

```sh
npm install --no-save --ignore-scripts playwright-core@1.62.1
node bin/openprod.mjs render night-drive --master -12 -o night-drive.wav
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
