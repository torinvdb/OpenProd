# Arrangement and automation

The arrangement is the timeline view of your song. Clips from the session are placed on lanes, one lane per track.

![Arrangement with automation lanes](media/arrange.png)

## Place and edit clips

| Action | How |
| --- | --- |
| New clip, or place the selected one | Double-click an empty spot on a lane |
| Move, also to another track | Drag a block |
| Trim or repeat | Drag its left or right edge. Clips loop to fill the block |
| Select several | Shift-click, or drag a box over an empty area |
| Split | Ctrl+E at the playhead, or right-click a block and split there |
| Duplicate | Ctrl+D repeats the selection after itself |
| Copy and paste | Ctrl+C, then Ctrl+V at the playhead |
| Fade audio | Drag the dots at the top corners of a block |
| Delete | Delete, or Alt-click a block |
| Zoom | Ctrl + scroll. **Fit** shows the whole song |
| Lay out every scene | **Capture scenes** places each scene for 8 bars, in order |

**Snap** sets the grid for moves and trims. Hold Shift while you drag to move freely. A block that lands on another one replaces what is under it.

## Play the timeline

Press play in this view. If the clip grid was playing, a button offers to switch over. Click the ruler to move the playhead, drag across it to set a loop, and double-click it to add a marker with a name. Right-click a marker to rename or remove it.

Drag a track's header to change the order. Right-click it to duplicate, delete or recolor the track.

## Automation

Automation changes a setting over time: open a filter over 16 bars, fade a pad in, throw a vocal into the reverb on the last beat.

1. Press **A** on a track's header, or Shift+A. An automation lane opens under it.
2. Pick what to automate from the menu on the left.
3. Click in the lane to add a point. Higher is more. Drag points to move them. They follow **Snap**. Hold Shift to place them freely.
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
| Effects | The range of the knob | Most settings of the effects on the track, such as the mix of a reverb or the frequency of a filter |

A lane header with automation shows a small accent line on its **A** button.

Automation plays when the arrangement plays and in every export (mixdown, stems, mastering). In session mode it is ignored, so you can jam without it.

### Example: a classic techno build

- **Kick** filter: 0 until the build, then jump to -0.6 and rise back to 0 over 4 bars.
- **Acid** cutoff: from 200 Hz up to 900 Hz across the build, then reset at the drop.
- **Noise** track volume: from -30 dB up to 0 dB, then -60 dB on the last beat before the drop.

The Night Drive example song does exactly this. Open it from the folder menu and press **A** on its lanes to see.
