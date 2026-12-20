# OpenProd

<p align="center"><img src="public/icon.svg" width="140" alt="OpenProd record logo"></p>

A free, open source music studio that runs in your browser. Make beats, design sounds, live code patterns, DJ two decks and master the result, all in one place, on a laptop, tablet or phone.

![OpenProd tour](docs/media/openprod-tour.gif)

[Watch the tour with sound](docs/media/openprod-tour.mp4)

**[Docs](https://torinvdb.github.io/OpenProd/docs/)** · **[Open the studio](https://torinvdb.github.io/OpenProd/)**

- **Session and arrangement.** Launch clips and scenes in time like a live set, then lay them out on a timeline with automation lanes for filter sweeps, volume, sends and synth settings.
- **Example songs you can watch being made.** "Night Drive" (progressive techno that builds 64 bars into a hard drop) and "Second Sun" (melodic techno) are written as code. Open them finished, or rebuild them one step at a time with a note on each step.
- **Play it.** An on-screen keyboard with touch velocity, your computer keyboard, or any MIDI keyboard. Notes are held until you let go, the sustain pedal works, and Record writes what you play into a clip. Notes light up the keys, the clips and a visualizer.
- **Sound design.** A two-oscillator synth with unison, FM, sub, noise, filter envelope and LFO and 28 presets; a 16-pad drum machine with seven kits; a multisample sampler with velocity layers and SFZ import; eight effects per track.
- **Sound library.** 34 drum hits and 15 instruments made by OpenProd itself, plus 78 instruments and 328 one-shots from the Versilian Community Sample Library. All of it is CC0: use it in anything, no credit needed. See [Sounds](docs/sounds.md).
- **Live coding.** A compact pattern language (mini-notation, euclidean rhythms, scales, `every`, `sometimes`, `off`, `jux` and more) that plays in time with everything else and goes through the same mixer.
- **Mixer.** Faders, pan, two send effects, a filter per channel, meters, glue compressor and limiter on the master.
- **Mastering.** Match the tone and loudness of a reference track, or hit a loudness target (streaming, Apple Music, club). LUFS and true-peak readings.
- **DJ.** Two decks with jog wheels, key lock, sync lock that keeps decks on the beat, a master deck, auto sync and auto mix (a phrase-aligned blend with the bass swapped halfway and the old track filtered out). Eight colored hot cues per track, beat loops and jumps, EQ with kills, a resonant filter, beat-synced effects, a sampler, headphone cueing and a mix recorder.
- **Library, playlists and USB.** Tracks are analysed for BPM, beat grid, key (Camelot) and loudness on import. Playlists, folder and USB import (with M3U, Serato crates and Rekordbox XML on the stick), and USB export with Rekordbox XML, Traktor NML, Serato crates and M3U so other DJ software can read it.
- **Formats.** WAV, AIFF and FLAC (16 or 24 bit) out; WAV, AIFF, FLAC, MP3, AAC, Ogg and Opus in. Stems, MIDI files and DAWproject for other DAWs.
- **Works with your other gear and software.** MIDI in and out, MIDI clock in and out, MIDI learn, Mixxx controller mappings, DAWproject, Rekordbox, Traktor, Serato and OSC. See [Integrations](docs/integrations.md).
- **Looks the way you want.** A tempered glass look or flat panels, 43 themes, every color editable, themes as shareable files, and a visualizer with four modes.
- **Accessible.** Color-blind safe palettes for decks, cues and meters, reduced motion, strong focus rings, full keyboard use and labeled controls.
- **Scriptable and agent friendly.** `window.openprodApi` drives everything from code. `npx openprod render` and `npx openprod mix` work headless. `AGENTS.md` and Claude Code skills let AI agents write, render and mix tracks. See [Scripting](docs/scripting.md) and [Agents](docs/agents.md).

Everything runs on your device. There are no accounts, no uploads and no tracking. The whole app is about 100 KB of JavaScript (gzipped) with no runtime dependencies. Library instruments download only when you load one, then stay cached for offline use.

| Intro | Session and keyboard |
| --- | --- |
| ![Intro](docs/media/intro.png) | ![Session](docs/media/session.png) |
| **Synth** | **Solid style** |
| ![Synth](docs/media/synth.png) | ![DJ in the solid style](docs/media/dj-solid.png) |
| **Live code** | **DJ** |
| ![Code](docs/media/code.png) | ![DJ](docs/media/dj.png) |
| **Sampler with a library instrument** | **Themes** |
| ![Instrument](docs/media/instrument.png) | ![Themes](docs/media/themes.png) |
| **Master** | **Daylight theme** |
| ![Master](docs/media/master.png) | ![Daylight](docs/media/daylight.png) |

![Phone](docs/media/phone.png)

## Run it

**In the browser.** Open the hosted site (GitHub Pages, see below). On a phone, use "Add to Home Screen" to install it as an app that works offline.

**On your computer**, with Node.js 20 or newer:

```sh
npx github:torinvdb/OpenProd
```

This builds the studio once and opens it at http://localhost:5170.

**From a clone:**

```sh
git clone https://github.com/torinvdb/OpenProd
cd openprod
npm install
npm run dev        # development server with hot reload
npm run build      # production build of the studio and docs in dist/
npx openprod       # serve dist/ on http://localhost:5170
npx openprod doctor
npm run sounds     # export the factory sounds as WAV + SFZ to dist/sounds
node scripts/icons.mjs   # regenerate public/icon.svg from the record mark
```

**With Docker:**

```sh
docker build -t openprod .
docker run --rm -p 5170:5170 openprod
```

### Command line

```
npx openprod                 serve the studio and open it
npx openprod --port 8080     pick another port
npx openprod --host          also listen on your network
npx openprod render <song>   render a song or project to WAV, AIFF or FLAC (optionally mastered)
npx openprod mix <a> <b>     record an auto mix from track a into track b
npx openprod bridge          relay OSC to and from the studio
npx openprod doctor          check the setup
```

### Publishing the site

`.github/workflows/pages.yml` builds and publishes the studio and the docs (at `/docs/`) to GitHub Pages on every push to `main`. In the repository settings, set **Pages > Source** to **GitHub Actions** once. Browsers only allow audio worklets and MIDI on https or localhost, so Pages (or any https host) is the way to reach phones and tablets.

## Browser support

| Browser | Status |
| --- | --- |
| Chrome, Edge, Brave, Opera, Arc (desktop and Android) | Everything, including MIDI |
| Firefox | Everything; MIDI asks for permission through a site add-on prompt |
| Safari (macOS, iPhone, iPad) | Everything except Web MIDI, which Safari does not offer |

## Keys

| Key | Action |
| --- | --- |
| Space | Play / stop |
| B | Show or hide the sound browser |
| V | Visualizer |
| Tab (hold) | Sustain, while the keyboard is open |
| 1 to 6 | Session, Arrange, Code, Mixer, DJ, Master |
| A W S E D F T G Y H U J K | Play the selected track like a piano |
| Z / X | Keyboard octave down / up |
| Ctrl+Z, Ctrl+Shift+Z | Undo, redo |
| Ctrl+S, Ctrl+O | Save, open |
| Ctrl+Enter, Ctrl+. | Run, stop code (in the code editor) |

Knobs: drag up and down, scroll, use the arrow keys, Shift for fine control, double-click to reset.

## Live coding in 30 seconds

```js
stack(
  s("bd*4"),
  s("~ cp ~ cp"),
  s("hh*8").gain("0.6 0.3").degradeBy(0.2)
).every(4, fast(2))
```

```js
n("0 2 4 <6 7>").scale("A3:minor").off(0.25, (p) => p.add(7).gain(0.4))
```

One cycle is one bar. Code tracks are ordinary tracks: they have a mixer strip, effects and sends, and they render into exports. The full list of functions is in the editor's reference panel and in [docs/live-coding.md](docs/live-coding.md).

## Project layout

```
src/core       engine, instruments, effects, automation, project model, controller registry
src/songs      example songs written as code, step by step
src/api.ts     window.openprodApi, the scripting surface
src/pattern    pattern engine and the live coding API
src/dj         deck player, track analysis (tempo, grid, key, loudness, waveform), library, USB and DJ formats
src/master     FFT, loudness (BS.1770), limiter, reference matching
src/io         MIDI, MIDI files, WAV, AIFF, FLAC, ZIP, DAWproject, OSC bridge client
src/sounds     factory sound generators, presets, library catalog, SFZ parser
src/ui         views, widgets, keyboard and themes (plain DOM, no framework)
src/record.ts  the record mark, drawn from code (logo, intro, icons)
public         deck audio worklet, service worker, icons, library catalog
bin            command line (serve, render, mix, OSC bridge, doctor)
scripts        docs site builder, sound export, library catalog, icons
test           node:test suites (pattern language, DSP, file formats, bridge)
docs           the user guide (published at /docs/), design notes, media
.claude        skills for AI coding agents (see AGENTS.md)
```

`npm test` runs the test suite. `docs/design.md` explains the architecture and the choices behind it.

## License

MIT. OpenProd was written from scratch. It studies ideas from openDAW, Surge, Strudel, TidalCycles, Mixxx and Matchering, which are GPL or AGPL licensed, but contains none of their code. See [docs/design.md](docs/design.md#prior-art).

## Rebuild the trailer

The [Satin handoff](scripts/promo/satin/README.md) covers the editable Night Glass score, procedural turntable, local app capture, short proof and full 48-second review render.
