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

Use **+ Synth**, **+ Drums**, **+ Sampler**, **+ Code** or **+ MIDI out** above the grid. Each track has a mixer strip under its clips: sends A (reverb) and B (delay), pan, fader, a meter, solo, and the track number button, which turns the track off and on.

## The note editor

- **Piano roll** for synths and samplers. Click to draw, drag to move, drag the end to resize, right-click or Delete to remove.
- **Drum steps** for drum tracks, one row per pad.
- **Length** sets the loop length. **Grid** sets the snap. **Quantize** snaps notes to the grid.
- **-12, -1, +1, +12** transpose. **x2** doubles the clip. **Clear** empties it. **MIDI file** exports the clip.

## Quantized launch

Clips and scenes launch on the next bar line, so everything stays in time. While nothing plays, launching a clip arms it to start with the transport.
