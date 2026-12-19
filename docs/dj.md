# Decks, sync and mixing

The DJ view (key 5) has two decks, a mixer, a sampler and the library. Decks play through the studio's master bus, so you can DJ over a running session or record everything together.

![Two synced decks in the middle of an auto mix](media/dj-mix.png)

## Load and play

- Use the **A** and **B** buttons on a library row, drag the row onto a deck, or double-click it to load the free deck.
- The needle button plays and pauses. **CUE** returns to the cue point; hold it to preview from there.
- The waveforms show lows, mids and highs in different colors. The overview shows the whole track.
- Drag the jog wheel to scratch or nudge. Scroll over it to bend the tempo. **-** and **+** nudge too.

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

## Crossfader and headphones

The crossfader has a smooth curve for blends and a sharp curve for cuts. The headphone button on each channel sends that deck to your headphones: to a second audio output when your browser lets you pick one, or to one ear in split mode.

## Auto mix

**Auto mix** blends from the playing deck into the other one like a DJ would:

1. The other deck locks to the playing one and starts on the next 16-beat phrase.
2. Over the first quarter, the crossfader moves to the middle and the new track comes in without bass and with soft highs.
3. Halfway, the bass swaps: the old track loses its low end and the new one gets it.
4. Over the last part, the old track is filtered out with a rising high-pass and the crossfader finishes the move.

Choose 8, 16 or 32 bars next to the button. **Cancel** stops the transition where it is.

## Sampler pads

Eight pads under the decks play one-shots (kicks, claps, risers, impacts). With **Quantize** on they start on the next beat of the playing deck.

## Record your mix

Press **Record mix**. Everything you hear is recorded, including the studio and the sampler. Press it again to stop, then **Save** to download it in the chosen audio format or **To library** to add it to the library.

## Controllers

Every deck function has a Mixxx-style control name, so MIDI controllers work through MIDI learn or an imported Mixxx mapping. See [Integrations](integrations.md#dj-controllers-and-midi-hardware).
