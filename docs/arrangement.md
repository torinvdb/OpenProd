# Arrangement and automation

The arrangement is the timeline view of your song. Clips from the session are placed on lanes, one lane per track.

![Arrangement with automation lanes](media/arrange.png)

## Place and edit clips

| Action | How |
| --- | --- |
| Place the selected clip | Double-click an empty spot on a lane. It snaps to the bar |
| Move | Drag a block |
| Resize | Drag its right edge. The clip loops to fill the block |
| Delete | Alt-click or right-click a block |
| Zoom | Ctrl + scroll (Cmd + scroll on a Mac) |
| Lay out every scene | **Capture scenes** places each scene for 8 bars, in order |

## Play the arrangement

Press **Play arrangement**. The session grid stops driving playback until you press **Back to session**. Click the ruler to move the playhead. Drag across the ruler to set a loop; **Clear loop** removes it.

## Automation

Automation changes a setting over time: open a filter over 16 bars, fade a pad in, throw a vocal into the reverb on the last beat.

1. Press **A** on a lane's header. An automation lane opens under it.
2. Pick what to automate from the menu on the left.
3. Click in the lane to add a point. Higher is more. Drag points to move them. Hold Shift while clicking for quarter-beat steps.
4. Alt-click or right-click a point to delete it. **Clear** removes the whole lane.

Values are drawn as straight lines between points. Before the first point and after the last one, the nearest point holds.

| Target | Range | Notes |
| --- | --- | --- |
| Volume | -60 to +6 dB | Relative to the track fader, so 0 dB means "as mixed" |
| Filter | -1 to 1 | A DJ style filter on the track: below 0 a low-pass closes, above 0 a high-pass opens, 0 is off |
| Synth cutoff | 40 Hz to 18 kHz | Applied to each new note, ideal for acid lines and builds |
| Synth resonance | 0.1 to 24 | Applied to each new note |
| Pan | -1 (left) to 1 (right) | |
| Reverb send | 0 to 1 | Send A |
| Delay send | 0 to 1 | Send B |

A lane header with automation shows a small accent line on its **A** button.

Automation plays when the arrangement plays and in every export (mixdown, stems, mastering). In session mode it is ignored, so you can jam without it.

### Example: a classic techno build

- **Kick** filter: 0 until the build, then jump to -0.6 and rise back to 0 over 4 bars.
- **Acid** cutoff: from 200 Hz up to 900 Hz across the build, then reset at the drop.
- **Noise** track volume: from -30 dB up to 0 dB, then -60 dB on the last beat before the drop.

The Night Drive example song does exactly this. Open it from the folder menu and press **A** on its lanes to see.
