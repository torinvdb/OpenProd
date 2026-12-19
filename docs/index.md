# OpenProd

OpenProd is a free, open source music studio that runs in your browser. One app covers the whole path: design a sound, write a track, arrange and automate it, master it, then DJ it next to other music. It works on a laptop, a tablet or a phone, with nothing to install and no account.

![The session view](media/session.png)

## What you can do

| Area | What it covers | Page |
| --- | --- | --- |
| Write | Clips and scenes, piano roll, drum steps, on-screen and MIDI keyboards | [Session](session.md), [Playing and recording](keyboard.md) |
| Arrange | Timeline, loops, automation lanes for filters, volume, sends and synth settings | [Arrangement](arrangement.md) |
| Sound design | Synth, drum machine, sampler, CC0 sound library, SFZ import | [Instruments](instruments.md) |
| Mix | Faders, pan, sends, eight effects per track, master bus | [Mixer](mixer.md) |
| Live code | A pattern language in the spirit of TidalCycles | [Live coding](live-coding.md) |
| Master | Loudness targets or match a reference track | [Mastering](mastering.md) |
| Export | WAV, AIFF, FLAC, stems, MIDI, DAWproject | [Export](export.md) |
| DJ | Two decks, sync lock, hot cues, loops, beat FX, auto mix, mix recording | [DJ](dj.md) |
| Library | Analysis (BPM, grid, key, loudness), playlists, USB sticks, Rekordbox, Traktor, Serato | [Library](library.md) |
| Connect | MIDI, clock, controllers, OSC, DAWs and DJ software | [Integrations](integrations.md) |
| Automate | Scripting API, command line rendering, skills for AI agents | [Scripting](scripting.md), [Agents](agents.md) |

## Quick start

1. Open the studio and press **Start the studio**.
2. Press **Space** to play the demo project, or open the folder menu and pick **Build "Night Drive" step by step** to watch a techno track come together.
3. Click a clip to edit its notes below. Press **B** for the sound browser.
4. When you are done, open the folder menu and choose **Mixdown**, or go to **Master** to finish the track.

To run it on your own computer instead:

```sh
npx github:torinvdb/OpenProd
```

See [Install and run](install.md) for every option.

## Privacy

Everything runs on your device. Projects, the DJ library and settings live in your browser's storage. Nothing is uploaded, there is no tracking, and library instruments are fetched from a public CDN only when you load one.

## License

MIT. OpenProd is written from scratch. It studies ideas from openDAW, Surge, Strudel, TidalCycles, Mixxx and Matchering but contains none of their code. See [Design and prior art](design.md).
