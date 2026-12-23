# Decks, sync and mixing

The DJ view (key 5) has two or four decks, a mixer, a sampler and the library. Decks play through the studio's master bus, so you can DJ over a running session or record everything together.

![Two synced decks in the middle of an auto mix](media/dj-mix.png)

## Two or four decks

Choose **4 decks** next to **Record mix** to add decks C and D. OpenProd remembers the choice. To go back to two, stop C and D first.

With four decks, each mixer channel has a switch for the crossfader: **A**, **THRU** or **B**. A deck on THRU is not affected by the crossfader. Decks A and C start on side A, B and D on side B.

## Load and play

- Use the deck buttons (**A**, **B**, and **C**, **D** with four decks) on a library row, drag the row onto a deck, or double-click it to load the free deck.
- The needle button plays and pauses. **CUE** returns to the cue point; hold it to preview from there.
- The waveforms show lows, mids and highs in different colors. The overview shows the whole track.
- Drag the jog wheel to scratch or nudge. Scroll over it to bend the tempo. **-** and **+** nudge too.

OpenProd mixdowns and masters carry a private tag in WAV, AIFF and FLAC. It stores the project tempo, the grid origin and a key estimate from arranged synth notes when enough pitches are present. The DJ API reports `keySource` as `score-tag` for that estimate or `audio` for a new audio analysis. A tag records the estimate, not a guarantee of the musical key. Older exports and files with missing or invalid tags still use audio analysis. A loud tuned kick can mislead it.

## Tempo and sync

| Control | What it does |
| --- | --- |
| Tempo fader | Changes the tempo |
| KEY | Key lock: keeps the musical key when the tempo changes |
| SYNC | Sync lock: match the master deck's tempo and stay on its beat. Tap again to release |
| MASTER | Makes this deck the one synced decks follow |
| Beat sync | Match tempo and beat once, without locking |
| Auto sync (mixer) | A deck that starts while another plays locks to it on the beat |
| Studio | Set the studio tempo from this deck and start the studio on its next beat |

Sync lock corrects drift every 40 ms, so two locked decks stay within a few milliseconds of each other for a whole track.

## Hot cues, loops and jumps

- **8 hot cues** per deck, each with its own color. Tap an empty pad to set it, tap a set pad to jump. During playback a jump lands on the beat. Hot cues are saved with the track.
- **Delete** mode (or Shift-click) clears hot cues.
- **Beat loops** of 1, 2, 4, 8 or 16 beats, snapped to the grid. **Beat jump** moves 4 beats back or forward.
- **Q** (snap) keeps cues and loops on the beat grid.

## EQ, filter and effects

- 3-band EQ per deck with full kills (turn a band all the way down).
- One-knob filter: left is low-pass, right is high-pass, with a resonance control.
- Beat-synced effects: **Echo, Reverb, Flanger, Phaser, Gate, Crush**. Pick one, set the beat length and the amount, then switch it on.
- **Gain** sets the input level.

## Crossfader

The crossfader has a smooth curve for blends and a sharp curve for cuts.

## Headphones and hardware mixers

Press **Set up headphones** under the crossfader. The button shows the current setup once it is done.

1. If you see **Show my audio devices**, press it and allow the microphone. Browsers hide the names of audio outputs until then. Nothing is recorded.
2. Choose your mixer, controller or sound card as the **Main output**.
3. Pick who does the mixing:

| Choice | Use it for | What happens |
| --- | --- | --- |
| Mix on screen | DJ controllers, sound cards, a second pair of headphones, a splitter cable | OpenProd mixes. Pick where the headphones are, often channels 3 and 4, then press the headphone button on a deck to hear it |
| Mix on my mixer | Mixers with a USB sound card and a channel for each deck | Each deck leaves on its own pair of channels: A on 1 and 2, B on 3 and 4, C on 5 and 6, D on 7 and 8. You can change them. Set those mixer channels to USB and use the faders, EQ and CUE buttons on the mixer |

**Test** plays three beeps through one output, so you can find which channel it is on the mixer.

With **Mix on screen**, two knobs set the headphone level and the blend between the cued deck and the main mix. Headphones on the same device as the main output stay in time with it. A second device has its own delay, so it can be slightly late.

With **Mix on my mixer**, the on-screen crossfader and channel faders do not change what you hear, and **Auto mix** and **Record mix** are off because the mix happens outside the computer. If the mixer is unplugged, the decks go back to the mix on screen.

A 4-channel mixer needs 8 USB channels to take four decks. If the mixer has fewer, use two decks, or put two decks on the same pair. Until every deck has a connected output, all of them are mixed on screen.

### The mixer shows only 2 channels

The browser can only use the channels the system offers.

- **Mac.** Open Audio MIDI Setup, select the mixer, press **Configure Speakers** and choose a layout with enough channels, such as Quadraphonic for 4. Then reload OpenProd.
- **Windows.** Install the maker's driver. Many drivers list each pair of channels as its own device. Choose one as the main output and pick the other in the headphone or deck list. If the driver only offers ASIO, a browser cannot reach the extra channels.
- **Linux.** Choose the multichannel or Pro Audio profile in the sound settings. With PulseAudio, Chrome goes by the default number of channels of the sound server, not of the mixer: set `default-sample-channels` in `daemon.conf`. If decks come out on the wrong pair, find the right one with **Test**.
- **Mixer settings.** Some mixers have a USB setting that switches between 2 channels and more.

Chrome and Edge can switch the main output in the app. In other browsers, choose the mixer in the system's sound settings.

## Auto mix

**Auto mix** blends from the playing deck into a loaded one on the other side of the crossfader, like a DJ would. With several decks playing it starts from the master deck.

1. The other deck locks to the playing one. A 32-bar blend starts at the next eight-bar boundary. Shorter blends use four-bar boundaries.
2. Over the first quarter, the crossfader moves to the middle and the new track comes in without bass and with soft highs.
3. The low end trades places over four beats centred on the halfway point.
4. Over the last part, the old track is filtered out with a rising high-pass and the crossfader finishes the move.

Choose 8, 16 or 32 bars next to the button. **Cancel** stops the transition where it is.

## Sampler pads

Eight pads under the decks play one-shots (kicks, claps, risers, impacts). With **Quantize** on they start on the next beat of the playing deck.

## Record your mix

Press **Record mix**. Everything you hear is recorded, including the studio and the sampler. Press it again to stop, then **Save** to download it in the chosen audio format or **To library** to add it to the library.

## Controllers

Turning a knob or fader on the controller moves the same control on screen. Pads and knobs you have not mapped do nothing in the DJ view.

Every deck function has a Mixxx-style control name, so MIDI controllers work through MIDI learn or an imported Mixxx mapping. See [Integrations](integrations.md#dj-controllers-and-midi-hardware).

### Import during playback

Bulk audio imports wait for the decks, Studio transport and DJ recording to stop. The current file operation can finish. Queued batches then run one at a time. Loading a prepared deck still decodes the local file. The library uses cached waveforms without requiring analysis on load.

### Desktop rekordbox XML

Use **Import USB or folder** with local audio and a desktop collection XML, or select the folder first and then **Import Rekordbox XML**. OpenProd compares the final folder and filename components, preferring the longest unique match. A loose file can match by name only when both sides are unique. Ties and conflicting rows are skipped. Paths never open a file. Reimport older duplicate names as a folder to provide their relative paths.

An imported key controls the displayed key and compatible tracks. The audio estimate stays visible in details. Manual corrections take precedence. OpenProd keeps up to 4,096 ordered tempo anchors per track for XML exchange, including their times, BPM, meter and beat numbers. Deck playback, sync and snapping use the first tempo and a fixed grid. Manual grid changes replace the exported anchors with one grid. The collection exchange uses desktop XML. It does not implement OneLibrary or write a proprietary player database.
