# The interface

![Session view with the keyboard open](media/session.png)

## First run

**Record a song** adds an audio track and opens the timeline, ready for a voice or an instrument. See [Recording](recording.md).

**Make a beat** starts a one-bar loop. Tap a sound to hear it, or tap a step to add or remove a hit. Use Undo to reverse an edit. On smaller screens, pick Beat 1 through Beat 4 to reach all 16 steps. With a keyboard, use the arrow keys to move between steps and Space to toggle the focused step.

**Studio** opens the same project with all editing tools. **Simple** takes you back while the loop fits the four drum rows. More complex projects stay in Studio. A saved loop reopens in your last mode after you choose to continue, with playback stopped.

**Produce a track** opens the guided build of Night Drive. **Engineer sounds** opens Sound Design. **DJ** opens the decks for loading local tracks.

![Four-track Simple mode](media/beat.png)

[See the phone layout](media/phone.png). **Start the studio** opens the full workspace directly.

## Generate music

Open **Songs → Generate music**. Choose Deep house, Boom bap, Drum and bass or Downtempo. Choose **Beat** for four bars of drums, **Loop** to add bass, chords and a hook, or **Song** for a 32-bar arrangement with a breakdown and return.

Set the tempo, key, scale, tone, swing, density and snare feel. Tap the numbered steps to draw a one-bar kick pattern. Enter a new name and choose **Save genre** to keep those settings in this browser. **Randomize** changes the seed while keeping the settings. Reuse the seed and settings to repeat the notes. Synthesized noise can differ between renders.

Choose a full mix, a part or a single hit in **Preview / WAV**. **Preview loop**, **Download WAV** and **Save to Samples** use the same audio. A hit plays the first note of a part for up to one second. A loop lasts four bars. For a song this is the theme. **Create new project** opens editable clips in a separate song. The project file carries its settings and seed. Use arrangement export for the complete track.

In another project open the Studio sound browser and select **Samples → Generated**. Click to audition, use plus for a new sampler, or select a drum pad and load with the arrow. Trigger the sampler at MIDI note 60 for the recorded pitch and tempo. Hold the note for the full loop. Audio stays in this browser at its original BPM. Saving a sample does not change the current song.

## Appearance

Open the palette in Simple or Studio. Tempered Glass remains the default. Studio Linen uses warm light surfaces and softer type. Signal Terminal uses dark opaque panels, compact spacing and a monospaced font. Change the font, text size and density in Layout. Your browser remembers the choice independently of song files.

## Sound Design

For a sampler, open **All controls** and choose **Add layer**. Set root pitch and inclusive key and velocity ranges. **Hear overlap** plays the selected range near its root at the middle velocity. Existing SFZ patches use first match and nearest root until **Edit as layers** enables additive overlap with silent gaps. Loop smoothing uses each layer’s trim points. Use **Export project** to include local recordings.

In **Mixer**, use the output under a track name to route to Drums, Bass or Music. Stop playback to change routing or the group insert. Each group has a meter, fader, mute, solo and a choice of drive or EQ presets. Solo includes all selected tracks and group members. Mute takes priority. Sends follow group level before the insert. Existing return tails ring out. Solo a group for an isolated mix export through the master.

Choose **Engineer sounds** on the first screen or **Sound Design** in Studio. **New synth** starts with a sine wave on a new track. **Audition** plays the MIDI note shown. Watch the waveform and peak level. The large curves show the filter and the envelopes, and follow the knobs under them. Use **Additive harmonics** to set the first eight partials of oscillator one. Return to the waveform selector for a conventional oscillator. **All controls** reveals tuning, voices, glide, the filter envelope and modulation.

In **All controls**, choose **Two-frame wavetable** to edit eight harmonics per frame. **Morph to B** blends the two shapes. Use **Add route** to choose a source, destination and signed amount. Try a sine LFO at +30% on stereo pan, then audition with headphones. The sine and triangle LFOs share a rate. Velocity follows playing strength. Key position runs from two octaves below middle C to two above.

Up to six routes share the remaining depth per destination. Full depth spans two octaves of cutoff, one semitone of pitch or the full pan range in either direction. Depth and morph glide during held notes. New partials, routing assignments and sampler edits take effect on the next note.

For a looping single sample, try **Loop smoothing** if the trim points click. Start with a few milliseconds. Smoothing blends the ends on a copy and keeps the original loop length. Too much can soften attacks.

**New drums** adds playable pads. **New sampler** accepts a local sample. Set its root note, trim start and end, then turn looping on if needed. Pick loop points that sound smooth together. Use the browser for mapped SFZ instruments.

**Patch library** saves the instrument and its ordered effects locally. Choose a patch, stop playback, then select **Use on track** to replace the instrument and effects while keeping the notes. Undo reverses the replacement. Use **Songs > Export project** to carry the sounds used by the song.

## The studio screen

![The timeline, sound browser and editor](media/arrange.png)

| Part | Use |
| --- | --- |
| Record logo | Spins while anything plays |
| Folder | Open, save, example songs, export (mixdown, stems, MIDI, DAWproject), earlier versions |
| Songs, title and Save | Open the library, rename the current song and store it |
| Start, needle, stop, record | Go to the start, play, stop, and record on the selected track |
| Position, tempo, key | Type a tempo or scroll over it. The key guides the note editor, chords and vocal tuning |
| Loop, metronome, arrow | Loop, clicks, and tap tempo, swing and count-in |
| Tools | The buttons you choose. Undo, redo, sounds, keyboard and visualizer at first |
| Search | Every command, sound, effect, track and song (Ctrl+K) |
| Layout, palette, gear | Workspaces and shortcuts, themes, audio and MIDI |

The line at the bottom says what the pointer is over. Pressing Stop fades active drums and samples over 8 ms. Queued drum and sampler notes stay silent.

## Views

| View | Key | For |
| --- | --- | --- |
| Arrange | 2 | The timeline: record, place and edit clips, automation |
| Session | 1 | Clips and scenes in a grid, a mixer strip under each track |
| Sound Design | 7 | Instruments, modulation, effects and saved patches |
| Code | 3 | Live coding tracks |
| Mixer | 4 | All channels, effects, sends and the master bus |
| Master | 6 | Mastering and loudness |
| DJ | 5 | Two or four decks, mixer, sampler and the library |

## The editor

In Session and Arrange, the lower part shows the selected track. The tab with the track's name shows its instrument and effects. **Clip** is the note editor or, for recordings, the audio editor. Drag the line to resize it, move it to the right side with the button at its corner, or hide it with Ctrl+J.

## Make it yours

![Workspaces, views and panels](media/customize.png)

Press the layout button or Ctrl+comma.

- **Workspace.** Start from Producer, Songwriter, Beatmaker, Sound designer, Live and DJ, or Focus. Then choose which views show and in what order, where the views, editor and sound browser sit, and how tall tracks are. **Save as a workspace** keeps your version. **Export** and **Import** carry it, with its shortcuts and theme, to another device.
- **Top bar.** Add any command as a button and drag to change the order.
- **Shortcuts.** Click a key and press a new one. A key that is already used moves to the new command.
- **Look.** Themes, or open every color, the font, the text size and the density.

Nothing here changes your songs.

## Sound browser

Press **B**. It lists synth presets, drum kits, instruments (ours and the Versilian library), samples and effects. Click to preview, double-click or use the buttons to load onto the selected track. The **Target** shows which track it loads onto.

## Saving

![Song library with the current project, save options and generator](media/songs.png)

Choose **Songs** to open a project on this device. Click its title to rename it. **Duplicate** keeps the original open. **Save as** opens the copy under the name you enter. **New** saves your current song first. The library reads the project saved by older versions and retains the old copy.

**Edited** means changes are waiting to be stored. **Autosaved** means the current version is stored locally. **Save** (Ctrl+S) writes it immediately and shows **Saved**. Later edits update the same song. If you see **Save failed**, export a file before you leave. Local storage depends on browser, profile, site address and available space. There is no cloud sync.

Use **Songs > Export project** for a portable `.openprod` file and **Import project** (Ctrl+O) to bring it into another browser. Exports include local sample data and the patch parameters used by tracks. Factory sounds use their identifiers and require a compatible OpenProd version. Older files without embedded samples need their original sample cache. Large files need enough memory to encode and decode their audio. The DJ collection, MIDI hardware and unused presets stay on the original device.


### Earlier versions

Open the folder menu and choose **Earlier versions**. OpenProd keeps copies of a song while you work, and every time you press Save. Open one to go back to it. Undo returns to where you were.

### Record motion

Start the studio opens the workspace without playing a song. The arm lifts, swings over the lead-in, lowers and settles as the record spins up. Stop lifts the arm back to its rest while the disc coasts. Play, deck and clip commands keep their normal audio timing. They never wait for the animation.

Choose **Reduce motion** in the theme editor or turn it on in your system settings to show only the resting and playing positions.

## DJ track details

Select a library title for embedded tags, playback format, levels, grid and cue information. A source rate can differ from the browser playback rate. File averages include metadata. Missing tags stay unknown and filenames can supply display titles. Key fit is a profile correlation. The pulse score is a heuristic. A silent clip uses a 120 BPM placeholder.

Correct the BPM, first beat in seconds or Camelot key with decks paused. Half and Double adjust the draft. Save corrections to keep them through reanalysis. Reload the deck to cue from a revised grid. Tempo changes need manual attention because playback uses one grid. Reanalyze older tracks to cache a waveform. Local imports are limited to 128 MiB and analysis to 20 minutes, eight channels and 60 million frames.

## Local connections and exchange

Open a DJ library title and expand **Local adapter preview**. Choose whether the preview may read that track's title, artist, BPM and key or its cue times. Each box starts unchecked. Uncheck to revoke access. Disconnect or close the panel to end the session. No audio, storage keys or account tokens go through this preview.

The version 1 adapter accepts one track per session. The only bundled provider is local and read-only. It accepts ten metadata reads and five cue reads per session, with a one-second timeout per request. The cue result contains up to 128 entries. File transfer, streaming, playlist access, cue writes and tempo sync each require separate future capabilities. No external code is loaded. Future account integrations would require a separate trusted token boundary.

In a deck, set a beat loop and select an empty hot cue to remember its start and end. Select that pad to play the loop again. Import XML after importing the local audio. OpenProd uses [folder-aware matching](dj.md#desktop-rekordbox-xml), preserves manual corrections and keeps occupied cue slots. Multiple tempo anchors survive XML exchange. Deck playback uses a fixed tempo. XML location strings never open files. Collection files are limited to 4 MiB. Use M3U8 for playlist membership.

| Destination | Available here | Verification or remaining gate |
| --- | --- | --- |
| Local adapter | Offline metadata and cue preview | Tested consent, cancellation, quota and disconnect. Trusted built-in code only |
| [AlphaTheta rekordbox](https://rekordbox.com/en/support/developer/) | Collection XML, tempo, key, hot cues and loops | Generated fixture imported and exported in OpenProd. Vendor application and player hardware untested |
| [FL Studio](https://www.image-line.com/fl-studio-learning/fl-studio-online-manual/html/fformats_save_export.htm) | WAV, stems and Standard MIDI File | OpenProd exports checked locally. FLP and native session exchange unavailable |
| [Ableton Link](https://help.ableton.com/hc/en-us/articles/209776125-Link-features-and-functions-FAQ) | Planned tempo and phase sync | No Link implementation or project conversion |
| [SoundCloud](https://developers.soundcloud.com/docs/api/) | Unavailable | Requires registration, OAuth boundary, permitted use and separate DJ playback rights |
| [Beatport](https://partnerportal.beatport.com/hc/en-us/articles/17275088682772-Beatport-Integrations-Program) | Unavailable | Licensed DJ playback needs partner approval, SDK and eligible subscription. Metadata access alone is insufficient |

The links are reference material. No external service is connected. No protected streaming, recording or export path is provided.
