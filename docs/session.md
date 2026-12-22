# Session: clips and scenes

The session view is a grid. Each column is a track, each row is a scene, and each cell holds a clip: a loop of notes.

![Session view](media/session.png)

## Clips

| Action | How |
| --- | --- |
| Launch a clip | Click the needle on the clip, or double-click the clip. It starts on the next bar |
| Stop a clip | Click its needle again |
| Stop a track | Click the square at the bottom of its column. **Stop clips** stops them all |
| Make a clip | Click an empty cell. A 1 bar clip is created and opens in the editor |
| Edit a clip | Click it. The note editor opens below |
| Rename | Type in the name box at the top of the editor |

## Scenes

The column on the right lists scenes. Click a scene's needle to launch every clip in that row at once. **+ Scene** adds a row. Use scenes for song sections (intro, build, drop) and play them like a live set.

## Tracks

Use **+ Audio**, **+ Synth**, **+ Drums**, **+ Sampler**, **+ Code** or **+ MIDI out** above the grid. Each track has a mixer strip under its clips: sends A (reverb) and B (delay), pan, fader, a meter, solo, and the track number button, which turns the track off and on.

## The note editor

- **Pencil** draws and moves notes. **Arrow** selects with a box. Shift-click adds to the selection.
- Drag a note's end to resize it. Right-click or Delete removes it. Arrow keys move the selection, with Shift for an octave.
- **Grid** sets the snap, with triplets. Hold Shift to move freely.
- **Key** shades the notes of the song's key. **Stay in key** keeps new and moved notes on it.
- **Chord** draws a whole chord with one click.
- The strip below sets velocity. Drag across it to draw a curve.
- **Quantize** moves notes to the grid. **More** has humanize, legato, octaves, reverse, double and MIDI export.
- Drum tracks show one row per pad. Drag to paint hits.

## Quantized launch

Clips and scenes launch on the next bar line, so everything stays in time. While nothing plays, launching a clip arms it to start with the transport.

Audio clips in the grid loop in time with the song. Drop a loop on a cell to add one.
