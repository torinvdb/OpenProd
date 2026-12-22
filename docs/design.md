# Design

OpenProd is one studio for the whole path from a sound to a finished, mastered track and a DJ set. It runs in any modern browser, installs as an app on phones, and keeps everything on the device.

## Goals

1. **One tool, not five.** Producing, sound design, live coding, DJing and mastering share one clock, one mixer and one project.
2. **Runs anywhere.** No install, no plugin formats, no GPU. Native Web Audio nodes do the heavy lifting, so it runs on a mid-range phone.
3. **Small and dependency free.** The entry script is about 175 KB gzipped. TypeScript and Vite build the studio with no runtime packages.
4. **Plays well with others.** Every common exchange format we can support from a browser: MIDI, clock, DAWproject, stems, DJ library XML, OSC.
5. **Clear UI.** Dark, flat, one accent colour, real labels, keyboard and touch friendly.

## Prior art

These projects were studied for ideas. All are copyleft (GPL or AGPL), so OpenProd contains none of their code; it is MIT licensed and written from scratch.

| Project | License | What we learned | How OpenProd does it |
| --- | --- | --- | --- |
| [openDAW](https://github.com/andremichelle/openDAW) | AGPL-3.0 | A serious browser DAW is possible; Rust/WASM engine, box graph model, DAWproject, privacy stance | Much smaller scope per feature; native Web Audio nodes instead of a WASM engine; plain JSON project |
| [Surge XT](https://github.com/surge-synthesizer/surge) | GPL-3.0 | Many oscillator types, two filter units, rich modulation, scene layering | Two oscillators with unison, FM, sub and noise; filter and amp envelopes; LFO; presets |
| [Strudel](https://codeberg.org/uzu/strudel) | AGPL-3.0 | Mini-notation and pattern functions in JavaScript, in the browser | Own pattern engine (`src/pattern`) with mini-notation, euclid, alternation, `every`, `off`, `chunk`, scales |
| [TidalCycles](https://codeberg.org/uzu/tidal) | GPL-3.0 | Patterns as functions of time spans; cycles; structure comes from the left | Same core idea: a pattern is a query from a time span to events, one cycle per bar |
| [Mixxx](https://github.com/mixxxdj/mixxx) | GPL-2.0+ | Deck controls, sync, key lock, EQ kills, quick effect, controller mappings keyed by `[Group].key` | Same control naming, so plain Mixxx MIDI mappings load directly |
| [Matchering](https://github.com/sergree/matchering) | GPL-3.0 | Reference mastering: match mid/side spectra and RMS of the loudest passages, then limit | Own implementation in `src/master/match.ts`, plus BS.1770 loudness targets |
| [diy-synths](https://github.com/Atarity/diy-synths) | list | Open hardware: drum machines, grooveboxes, MIDI controllers | MIDI out tracks and clock out drive any of them |

Industry tools set the bar for workflow: Ableton Live (session view, scenes, quantized launch), Bitwig (modulation everywhere, DAWproject), Rekordbox and Serato (hot cues, beat grids, key notation), iZotope Ozone (reference matching, loudness targets).

## Architecture

```
UI (plain DOM, src/ui)  ->  Project (JSON)  ->  Engine (src/core/engine.ts)
                                                  |  lookahead scheduler (worker timer, 25 ms tick, 120 ms ahead)
                                                  |  clips, arrangement, live code patterns -> instruments
                                                  v
   instruments -> track FX chain -> pan -> fader -> sends A/B -> master (EQ, glue, limiter) -> output
                                                        DJ decks (AudioWorklet) -> DJ bus ---^
```

- **Clock.** One transport in beats. Session clips launch on the next bar. Live code patterns are queried per scheduler tick (one cycle is four beats). DJ decks can push their tempo and next downbeat into the transport ("Studio" button), and the transport can follow or send MIDI clock.
- **Instruments.** Built from native nodes per voice (oscillators, biquads, gains), which browsers run in optimised C++ on the audio thread. No per-sample JavaScript except in the DJ deck worklet.
- **Recording.** A worklet copies the input as raw samples. Each take is shifted by the reported or measured round trip, so it lines up with what the player heard.
- **Audio clips.** `src/core/clip-audio.ts` describes a clip as an edit of a file that never changes: slice, stretch, transpose, tune, reverse, gain and fades. `clip.worker.ts` does the slow part once and the result is cached. Stretching is overlap-add with a search for the best match (WSOLA). Tuning finds the pitch with YIN and moves it with pitch-synchronous overlap-add, which keeps the character of the voice.
- **Ducker and gate.** `public/fx-processor.js` follows the level of the source track. A guard stops two tracks from ducking each other in a circle.
- **Commands.** `src/ui/actions.ts` lists every command once. The keyboard, the search and the top bar all read that list.
- **Workspace.** `src/ui/layout.ts` holds the layout. It is stored on its own, apart from songs and themes.
- **DJ decks.** An AudioWorklet per deck reads the decoded track with variable speed, loops sample-accurately, scratches from the jog, and does key lock with a two-tap granular pitch shifter. Analysis (tempo, grid, key, waveform) runs in a Web Worker.
- **Mastering.** Runs offline in a Web Worker: mid/side split, average spectra of the loudest half of 3 second pieces, a smoothed 1/6 octave correction curve, a linear-phase FIR, level match, then a look-ahead limiter iterated until loudness and true peak are on target.
- **Project.** Plain JSON, saved to local storage continuously and to `.openprod` files on demand. Samples and DJ audio live in IndexedDB.
- **Sounds.** Factory sounds are generated from code with a fixed seed (`src/sounds/factory.ts`), so they cost no download. Library instruments are multisample zones (root, key range, velocity range) fetched on demand and cached in IndexedDB. The sampler picks the exact zone, else the nearest root inside the velocity range, and repitches it. See [sounds.md](sounds.md).
- **Themes.** Every color and size is a CSS variable set from a theme object (`src/ui/theme.ts`). Canvas views read the same values, so a theme changes waveforms, meters and jog wheels too. Imported themes are sanitized: only known keys, only colors and numbers in range.
- **Playing notes.** `src/ui/keyboard.ts` is the one path for the on-screen keys, the computer keyboard and MIDI input. Synth and sampler notes are held (`Engine.noteOn` and `noteOff`) and end with the instrument's own release. Recording writes into the clip the track is playing, or starts a 4 bar clip on the current bar.
- **DJ sync.** A locked deck follows the master deck (or the other playing deck, or the studio clock). Every 40 ms it matches the tempo exactly and corrects phase with a short rate bend when it drifts by more than about 3 ms; a jump larger than a quarter beat is fixed with a seek. Positions are extrapolated from the audio thread's last report so the comparison is not stale.
- **Brand.** `src/brand.ts` draws the wordmark and icons. `src/record.ts` draws the turntable controls. The visual clock in `src/motion.ts` carries arm position and platter speed across renders. It follows playback without changing audio scheduling.
- **Automation.** Lanes hold `[beat, value]` points. While the arrangement plays (and in every offline render) the scheduler writes linear ramps to the channel's AudioParams in quarter-beat steps, skipping flat stretches. Synth cutoff and resonance are applied per note. Offline renders schedule in 16-beat chunks with `OfflineAudioContext.suspend`, because building a whole song's automation timeline up front is slow.
- **Example songs.** `src/songs` builds projects from code, one step per part. The guided build replays the steps and switches to the view that shows each one. The same songs are rendered by the CLI and checked by tests.
- **Formats.** WAV, AIFF and FLAC are encoded in `src/io/audio.ts` (FLAC with fixed predictors and Rice coding, no library). DJ exchange formats (Rekordbox XML, Traktor NML, Serato crates, M3U) are in `src/dj/library.ts`; the USB layout is in `src/dj/usb.ts`.
- **Scripting.** `src/api.ts` is the stable surface for scripts and agents. The CLI drives it through a headless Chrome, so a command line render is the same code path as an export in the app.
- **Controls.** Every knob, fader and button can register a control id. MIDI learn, Mixxx mappings and OSC all go through the same registry (`src/core/controls.ts`).

## What is deliberately simple

- Audio clips have one tempo. There are no warp markers inside a clip.
- A take is chosen for a whole block. Split the block to combine takes.
- Vocal tuning follows the key. Single notes cannot be drawn by hand yet.
- One time signature (4/4) and one tempo per song.
- Songs live in local storage, which browsers limit to about 5 MB. Audio is kept apart in IndexedDB and does not count toward it.
- Key lock uses a simple granular shifter. It is fine for moderate tempo changes and gets grainy past about 10 percent.
- Key detection uses a chroma profile match. It gets clear tonal music right but can land on the relative major or the fifth when a tuned kick, acid resonance or noise sweeps dominate (the original 0.3 Night Drive render read as 7B instead of 4A).
- No plugin hosting yet. WebCLAP and WAM 2 are the candidates.
- Ableton Link needs a native helper (browsers cannot open UDP sockets). MIDI clock covers sync today.

## Roadmap

1. Tempo changes and other time signatures.
2. Warp markers, note-by-note tuning, and modulators (LFO and envelope followers routable to any knob).
3. Wavetable and FM operators in the synth; per-voice modulation matrix.
4. Better key lock (phase vocoder), four decks.
5. WebCLAP and WAM 2 plugin hosting.
6. Ableton Link through the local bridge.
7. Collaboration over WebRTC, peer to peer, no server.
