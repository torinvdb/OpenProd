# OpenProd trailer overhaul

Follow a single sound from the instant the needle lands to the moment someone plays the finished track to a room. A first-time viewer should hear what changed and see the gesture that changed it. End on the working studio, with enough time to recognize the product and understand that it is open source.

## Start with a working cut

Use [Rebuild Satin](README.md) for prerequisites and exact commands. The source baseline came from [PR 2](https://github.com/torinvdb/OpenProd/pull/2). Start a new take alongside Satin. Preserve its score, lossless take, timing, capture recipe and verification checks so each review can compare both cuts.

1. Build the app, then run `bash scripts/promo/satin/run.sh plan` and `bash scripts/promo/satin/run.sh proof`. Watch the decoded 12-second proof with sound. Check the landing and first filter action at full speed and frame by frame.
2. Run `bash scripts/promo/satin/run.sh full` for the 48-second reference. Open `node_modules/satin-full/Night-Glass.openprod` in Studio to inspect the 22-bar edit. The original 15-bar score is in the source subfolder. Changing a project alone leaves the soundtrack fixture unchanged.
3. Read the [beat and camera manifest](timeline.json). Regenerate the [current app screens](../../../docs/marketing.md) if controls change. Use them for framing. Record every action from the running app with [plates.mjs](plates.mjs) and [studio.mjs](studio.mjs) or a new capture pass.

The reference is 1280 × 720 at 60 fps. Frame numbers start at zero and exclude the end frame. These are the stable viewing windows inside the transitions.

| Frames | Current action | Next edit |
| --- | --- | --- |
| 0 to 240 | Cue and spin up | Keep the spindle planted. Let the tip approach in profile. |
| 240 to 405 | Contact and groove chase | Match direction and speed as the camera drops into the groove. |
| 405 to 648 | Synth filter | Audition one patch in Sound Design. Let the viewer hear it open. |
| 780 to 1050 | Drum steps | Tap a hit, hear the next pass and keep the pattern when switching to Studio. |
| 1200 to 1470 | Bass level | Show the group or track driving the meter and hear the balance change. |
| 1620 to 1890 | Mastering action | Hold long enough to read the measured result. |
| 2040 to 2310 | Deck A seeks | Capture a genuine two-deck transfer for the new cut. |
| 2580 to 2880 | Arrangement and mixer | Leave the last five seconds clear of titles. |

The existing wave and step cursor are graphics. The controls come from Chromium, sampled at a lower cadence than the output. The ending combines two playback passes aligned by beat. A seek on one deck does not demonstrate a mix. Mark composites, time jumps and illustrative overlays in the new shot list.

## Direct the new take

**Needle to wave.** Retain the volumetric model in [lathe.cpp](lathe.cpp). Show the pivot, shaped arm, separate headshell, fasteners, leads and cartridge. The cantilever should emerge from a recessed opening with daylight along its exposed length. Only the diamond touches the spiral. Check side, front three-quarter and underside views while raised, landing and tracking. Keep the platter rotating around its fixed spindle. Use brushed metal, rubber, fine vinyl grooves and a thin contact shadow under grazing light. Avoid crawling texture or a broad glow. No reference photos are included or required.

**Contact is the cue.** The first intentional synth note, first visible waveform and one small spark coincide at frame 240, 4.000 s, sample 176400 at 44.1 kHz. Before that, keep the music and music visualization silent. Verify the decoded MP4. Keep cue timing in the film without adding latency to the app.

**Travel with the sound.** Push in once beside the tip. Let the groove tangent become the path of the sampled waveform. Follow from just behind its leading edge with real depth and near-field parallax. Carry momentum through the join. Ease into a thin curved glass rim around the next tool, let focus settle and hold the camera still. Release the trace from the same edge. Keep the controls at full contrast during the action. Avoid sideways wipes, moving screenshots, flash cuts and loops of decorative motion. Use [path.mjs](path.mjs) and [screen.mjs](screen.mjs) for the rail and reveal.

**Leave time for the music.** Allow four to six readable seconds per main action, plus travel. Show the initial state, the gesture and the result. Give the longer cut more bars if the story needs room. Keep the groove at its natural speed. Night Glass is a review candidate with 20 ms phrase joins. For a finished soundtrack, approve the arrangement and render a continuous take. Check the bass and kick in mono and on a small speaker, listen for exposed pings or harsh cymbals, and check true peak, clicks and transitions. Derive the trace and spectrum from the audio actually heard.

## Show the updated product

Use the [interface guide](../../../docs/interface.md) and [graphics](../../../docs/marketing.md) and [icon sheet](../../../docs/media/ui-icons.svg) as a shot list. Pick one continuous path for a short edit. Save additional demonstrations for the longer cut.

1. Establish the record and the four choices in order. **Make a beat** uses keys, **Produce a track** uses MIDI blocks, **Engineer sounds** uses a waveform and **DJ** uses headphones. Keep the real names and subtext visible.
2. Start in **Engineer sounds**. Audition a new synth, change the filter or a signed modulation amount and recall the saved patch on the motif. Use the real waveform. Match the audible change to the gesture.
3. Add rhythm in **Make a beat**. Show a tap and the same notes after switching from Simple to Studio. For the longer edit, generate a seeded loop, **Save to Samples** and load it from **Samples → Generated** in another song. Show the song title and save state when crossing projects.
4. In **Produce a track**, let a layer enter on the next phrase. Show the melody on the timeline and draw one automation move. Identify any change from the demo project to the soundtrack project in the shot log.
5. Let the drop land in Mixer. Show the bass balance, then Master and its loudness result. Keep any comparisons level matched. Show the real open source repository and how to run the app. Demonstrate offline use only after testing it.
6. Feed local renders into DJ. Show the cue, then the bass exchange. A 32-bar mix at 128 BPM takes 60 seconds. Use a clearly selected excerpt or allow the full time. Check that the incoming downbeat meets the outgoing cue. Avoid implying licensed streaming or hardware support.
7. Resolve to the wide Studio playback. Give the line a brief centered reveal as the wave passes, then hold the glyphs steady. Clear the type before the unobstructed finish.

Use the [record wordmark](../../../public/wordmark-dark.svg) and the app accent against low-contrast graphite. The intro reads “Make, play, mix, and master music your way”. The inner ring reads “Make it. Play it. Mix it. Master it.” The proposed close is “Make it. Play it. Mix it. Master it. Your way.” Keep the open source message separate from the line. Check both at phone size.

## Review before release

- Deliver one short contact-to-groove proof and one complete arrival, action and exit. Inspect normal-speed playback and adjacent frames around each join. Check clearance, spark position, trace continuity, readable dwell, legibility, clipping, dropped or blank frames and audible sync.
- For the next review, provide the source commit, capture commands, shot and beat manifest, score, audio reference, contact still and one 60 fps MP4 under 20 MiB. Rebuild twice and compare timing, control values and decoded audio. Live capture cadence, fonts and reverb can change pixels or samples.
- For a longer film, 64 bars of 4/4 give eight eight-bar phrases. Share the last phrase with the end card. At 128 BPM the music alone is 120 seconds. At the current 120 BPM it is 128 seconds. Add any silent cue to the runtime. Agree on the music and duration before locking the edit.
- After approval, frame the real controls for 1080p and 4K, then recompose 30 s and 15 s vertical versions at 1080 × 1920. Keep the review export out of the README and Pages hero until the final film and poster are approved.
