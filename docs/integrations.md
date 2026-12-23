# Integrations

OpenProd talks to other music software and hardware through open formats and protocols. Everything here works from the browser; the OSC bridge is an optional local helper.

## DAWs

| Target | How |
| --- | --- |
| Bitwig Studio, Studio One, Cubase, Cubasis, VST Live, n-Track | File > Export > DAWproject. Tracks, colours, volume, pan, mute, solo, every clip with its notes, scenes, and the arrangement. "DAWproject with audio" also embeds rendered stems. Validated against the official `Project.xsd`. |
| Reaper | DAWproject through [ProjectConverter](https://github.com/git-moss/ProjectConverter), or stems and MIDI |
| Ableton Live, FL Studio, Logic Pro, Pro Tools, GarageBand | Export stems (one 24-bit WAV per track, all the same length so they line up at bar 1) and a MIDI file of the arrangement |
| Any DAW, live | Add a MIDI out track and route it through a virtual MIDI port (IAC Driver on macOS, loopMIDI on Windows, ALSA on Linux). Send MIDI clock from Connections so the DAW follows OpenProd's tempo and transport, or tick "Follow incoming MIDI clock" to follow the DAW. |

Import: `.dawproject` (notes, tempo changes, time signatures, markers, mixer; plugins and audio clips are listed but not loaded) and `.mid` files.

## DJ software

| Target | How |
| --- | --- |
| Rekordbox | DJ view > Rekordbox XML. BPM, beat grid start, key, hot cues (with colours), memory cues and loops. In Rekordbox: Preferences > Advanced > rekordbox xml, then pick the file. |
| Traktor | DJ view > Traktor NML. BPM, grid marker, key, hot cues and loops. |
| Serato, Engine DJ, VirtualDJ, Mixxx, djay | Rekordbox XML (most of them import it directly or with their own converter) or the M3U playlist. |
| Back into OpenProd | DJ view > Import Rekordbox XML updates BPM, grid, key and cues for tracks you already imported, matched by file name. |

Set **Music folder** to where the files live on your computer before exporting, because other apps need real file paths and browsers do not reveal them.

## DJ controllers and MIDI hardware

- **MIDI learn.** Connections > MIDI learn, click any knob, fader or button, move a control on your device. Press and let go of a button; move a knob or fader a little. Bindings are saved in the browser. Learning a control again replaces its old binding.
- **What it reads.** Notes, control changes, pitch bend, 14-bit faders and endless knobs. Buttons that send on and off by turns, like CUE on many DJ mixers, are recognized. Mapped buttons light up on controllers that take their own message back.
- **Mixer audio.** MIDI only carries the controls. To send sound to a mixer or its headphones, see [Headphones and hardware mixers](dj.md#headphones-and-hardware-mixers).
- **Mixxx mappings.** Connections > Import Mixxx mapping and pick a `.midi.xml` file. OpenProd's DJ controls use Mixxx's names (`[Channel1].play`, `[Channel1].cue_default`, `[EqualizerRack1_[Channel1]_Effect1].parameter1`, `[Master].crossfader` and so on), so the plain controls in most of Mixxx's 300+ mappings work as they are. `[Channel3]` and `[Channel4]` are decks C and D and work once four decks are on. Controls that Mixxx drives from JavaScript (jog wheels on many controllers, LEDs, shift layers) are skipped and can be learned instead.
- **Hardware synths and drum machines.** MIDI out tracks play them; MIDI clock out keeps them in time.
- **Keyboards and pads.** MIDI notes play the selected track with velocity and are held until note off. Sustain pedal (CC 64) and all notes off (CC 123) work. With Record on in the keyboard panel, what you play is written into the playing clip.
- **DJ control ids.** Besides the Mixxx names, decks answer to `sync_enabled` (sync lock), `sync_leader` (master deck), `quantize` (snap), `hotcue_N_clear`, `fx_toggle`, `orientation_left`, `orientation_center`, `orientation_right` (crossfader side, with four decks) and `[EffectRack1_EffectUnitN].mix`, so controller mappings can reach the new sync and effect features.

## OSC

Run the bridge next to the studio:

```sh
npx openprod bridge --osc-in 9000 --osc-out 127.0.0.1:9001
```

Then Connections > Connect to bridge.

| Address | Direction | Meaning |
| --- | --- | --- |
| `/openprod/control/<control id> <0..1>` | in | Move any control, for example `/openprod/control/[Channel1].volume 0.8` |
| `/openprod/play`, `/openprod/stop` | in | Transport |
| `/openprod/tempo <bpm>` | in | Set the tempo |
| `/openprod/scene <n>` | in | Launch scene n (from 1) |
| `/openprod/beat <beat> <beat in bar> <bpm>` | out | Sent on every beat while playing, for visuals (TouchDesigner, Resolume, Max) |

The bridge listens on 127.0.0.1 and only accepts connections from localhost pages unless you pass `--any-origin`.

## Not yet

- **Ableton Link.** Browsers cannot open the UDP sockets Link needs. Planned through the bridge.
- **Plugins (VST, AU, CLAP).** Browsers cannot load native plugins. OpenProd runs browser plugins instead (Web Audio Modules 2). See [Plugins](plugins.md).
- **Serato crates and cue points in file tags.** Use Rekordbox XML or M3U for now.
- **HID controllers** (some Native Instruments and Pioneer units) need WebHID support and per-device code.
