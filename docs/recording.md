# Recording voice and instruments

![A recorded vocal with its pitch line](media/recording.png)

## Record a take

1. Choose **Record a song** on the first screen, or **+ Track > Audio** in Arrange.
2. Pick the input in the panel below. Press **Check the level** and allow the microphone. Aim for the meter to stay out of the red at your loudest.
3. Wear headphones. Turn on **Hear myself** only with headphones, because speakers feed back into the microphone.
4. Press **R**. One bar of clicks counts you in, then the red block grows on the track. Press **Space** to stop.

The recording starts at the bar where the playhead is. It is stored as 24 bit audio on this device.

## Takes

Turn on the loop (Ctrl+L, or drag across the ruler) and record. Every pass becomes a take. Recording again over the same place adds to its takes.

## Build one part from the best takes

The clip editor shows a lane for each take under the waveform.

- Drag across a lane to use that stretch of the take. The parts that play are outlined, and joined with a short crossfade.
- Click a part of a lane to use it for that part only.
- Click the name of a take to use all of it. The pencil shows a take in Warp and Notes without changing what plays.

![Three takes combined into one](media/takes.png)

## Line up with the song

Sound needs time to leave the computer and come back. OpenProd moves each take back by the delay the browser reports. For an exact value, open the gear, go to **Recording** and choose **Measure the delay** with the microphone near the speaker. It plays five short clicks. Do this again when you change the audio device. Bluetooth headphones add a long delay, so use a cable when you record.

## Edit the audio

Select a block and open **Clip**. The recorded file never changes, so every setting can be undone.

| Setting | What it does |
| --- | --- |
| Gain, Fade in, Fade out | Level and edges of the clip. Fades can also be dragged on the block |
| Follow the tempo | Stretches the audio when the song tempo changes and keeps the pitch |
| Follow like tape | Speeds up or slows down with the pitch |
| Keep its own speed | Leaves the audio alone |
| Fit to the clip | Sets the original tempo so the audio lasts exactly the length of the clip |
| Transpose | Up to an octave up or down without a change of speed |
| Reverse | Plays it backwards |

In **Move**, drag the waveform to slide the audio inside the clip.

## Fix the timing: Warp

Choose **Warp** above the waveform.

1. Click a moment, such as the start of a word or a hit. This pins it with a marker. Small triangles show where OpenProd hears a new sound.
2. Drag the marker to the beat where it belongs. The audio on both sides stretches to fit and keeps its pitch. Hold Shift to move it freely.
3. Right-click a marker to remove it.

**Tighten the timing** does this for every note or hit at once. Pick the nearest 1/4, 1/8 or 1/16. **Halfway** keeps some of the feel.

## Fix the pitch: Notes

Choose **Notes** above the waveform. Every sung or played note shows as a block.

- Drag a block up or down. It lands on the key of the song. Hold Shift to place it freely.
- Click a block for exact values. **Straighten** takes out drift and vibrato.
- **Move all onto the key** centers every note at once.
- Right-click a block to put it back.

![Notes of a vocal, moved one by one](media/notes.png)

## Vocal tuning

Turn on **Vocal tuning** and set the key of the song. The thin line is the pitch you sang and the thick line is the pitch after tuning. **Amount** sets how far each note moves toward the key. **Speed** goes from slow, which keeps slides and vibrato, to hard, which locks to the note. It works on one voice or one single-note instrument at a time, not on chords or a full mix. To set single notes by hand, use **Notes**. Notes you moved win over the automatic tuning.

## Import audio

Drop audio files on the timeline. A tempo in the file name, such as `loop 120bpm.wav`, makes the clip follow the song. Longer files without a tempo keep their own speed.

## Tuner

Search for **Tuner** (Ctrl+K). Play one string or sing one note. It shows the note and how far off it is.

## Effects for a start

An empty track offers effect chains in its device panel: **Lead vocal**, **Backing vocals**, **Acoustic guitar**, **Electric guitar** and more. They are ordinary effects that you can change.
