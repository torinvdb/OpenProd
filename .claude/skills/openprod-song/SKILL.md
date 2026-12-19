---
name: openprod-song
description: Write a new song for OpenProd as code (drums, bass, chords, arrangement, automation), render it and check its levels. Use when asked to make, compose or produce a track in OpenProd.
---

# Write a song in OpenProd

Songs are TypeScript files in `src/songs/`. Each is a list of steps; each step adds one part to the project. The guided build in the app plays these steps back, so write them in the order a producer would work.

## Steps

1. Read `src/songs/build.ts` (helpers) and `src/songs/nightDrive.ts` (a full example).
2. Pick tempo, key and structure first. Write them in the file's top comment. Use 8, 16 or 32 bar sections. For DJ use, keep 16 bars of drums at the start and the end.
3. Create `src/songs/<camelName>.ts` exporting a `Song`:
   - `start()` returns `emptySong(name, bpm, scenes)`.
   - One step per part: `drumTrack` / `synthTrack`, then `clip(track, scene, name, beats, notes)`.
   - Drums: `steps(pad, "x...x...x...x...", vel)`, one character per 16th. Pads: bd sd cp hh oh lt mt ht rim cb cr rd sh tb perc fx. Factory samples by id (see `HITS` in `src/sounds/factory.ts`).
   - Melodies: `line("41 - 44 . 48", vel)`, MIDI numbers per 16th, `-` holds, `.` rests. Chords: `chord(beat, length, [pitches])`.
   - An "Arrange" step with `place(track, clipName, fromBar, toBar)` (bars from 1, end exclusive).
   - An "Automate" step with `automate(track, target, [[bar, value], ...])`. Targets and ranges: `src/core/automation.ts`.
   - A last step that sets `p.master`.
   - Give each step a `title`, a one or two sentence `say` in plain words, and the `view` that shows it.
4. Add the song to `SONGS` in `src/songs/index.ts`.
5. Check: `npx tsc --noEmit`.
6. Render and measure:

   ```sh
   npm run build
   npx openprod render <song-id> -o /tmp/<song-id>.wav
   ```

   Aim for -14 to -10 LUFS before mastering and a true peak below -1 dBTP. If you have ffmpeg, check each section:

   ```sh
   ffmpeg -i /tmp/<song-id>.wav -af ebur128 -f null - 2>&1 | grep -A8 Summary
   ```

7. Fix balance with track `vol` (dB) rather than synth gain. Kick and bass carry the low end; keep pads and leads out of it with an EQ low cut (`fx(track, "eq", {...lowCut: 150})`).
8. Render mastered: `npx openprod render <song-id> --master -9` (club) or `-14` (streaming).

## Musical defaults that work

- Techno and house: kick on every beat, bass on the off 16ths or off beats so it never hits with the kick, clap or snare on 2 and 4, open hat on the off beat.
- Builds: filter automation on the music (`filter` from 0 to 0.5), a snare roll that doubles in speed every 4 bars, a noise track with volume automation, a beat of silence before the drop.
- Keep every part in the song's key. Neighbouring Camelot keys mix well in DJ sets.
